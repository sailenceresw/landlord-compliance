-- Data minimisation for the audit trail.
--
-- The audit log has no foreign keys on purpose, so it outlives deleted
-- records and is kept for up to 6 years. It used to copy whole rows,
-- which kept landlords' names, contact details and addresses long after
-- the records were deleted. It now keeps which fields changed, who changed
-- them and when, and the values that prove compliance (statuses, dates,
-- amounts, registration numbers), but replaces personal details with a
-- marker.

create function public.audit_redact(p_detail jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when p_detail is null or jsonb_typeof(p_detail) <> 'object' then p_detail
    else (
      select coalesce(jsonb_object_agg(
               key,
               case when key = any (array[
                 'full_name', 'email', 'phone', 'correspondence_address',
                 'address_line1', 'address_line2',
                 'file_name', 'description', 'to'
               ]) and value <> 'null'::jsonb
               then to_jsonb('[redacted]'::text)
               else value end), '{}'::jsonb)
      from jsonb_each(p_detail)
    )
  end;
$$;

revoke execute on function public.audit_redact(jsonb) from public, anon, authenticated;

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec     jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  before  jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  org     uuid;
  changes jsonb;
begin
  org := case tg_table_name
    when 'organisations' then (rec->>'id')::uuid
    when 'landlords'     then (rec->>'organisation_id')::uuid
    when 'properties'    then public.landlord_org((rec->>'landlord_id')::uuid)
    else public.property_org((rec->>'property_id')::uuid)
  end;

  -- Keep the log small and free of model output: store changed columns only.
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into changes
    from jsonb_each(rec - 'ai_json' - 'updated_at')
    where before->key is distinct from value;
    if changes = '{}'::jsonb then
      return null;
    end if;
  elsif tg_op = 'INSERT' then
    changes := rec - 'ai_json';
  else
    changes := jsonb_build_object('id', rec->'id');
  end if;

  insert into public.audit_log (organisation_id, actor, actor_email, action, record_table, record_id, detail)
  values (org, auth.uid(), auth.jwt()->>'email', lower(tg_op) || ':' || tg_table_name, tg_table_name,
          (rec->>'id')::uuid, public.audit_redact(changes));
  return null;
end $$;

create or replace function public.log_event(p_action text, p_table text, p_record uuid, p_detail jsonb default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  org uuid;
begin
  org := case p_table
    when 'landlords'  then public.landlord_org(p_record)
    when 'properties' then public.property_org(p_record)
    when 'certificates' then (select public.property_org(c.property_id) from public.certificates c where c.id = p_record)
    when 'transactions' then (select public.property_org(t.property_id) from public.transactions t where t.id = p_record)
    else null
  end;
  if org is null then
    raise exception 'unknown record' using errcode = '42501';
  end if;
  if not coalesce(case p_table
    when 'landlords'    then public.can_access_landlord(p_record)
    when 'properties'   then public.can_access_property(p_record)
    when 'certificates' then (select public.can_access_property(c.property_id) from public.certificates c where c.id = p_record)
    when 'transactions' then (select public.can_access_property(t.property_id) from public.transactions t where t.id = p_record)
  end, false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.audit_log (organisation_id, actor, actor_email, action, record_table, record_id, detail)
  values (org, auth.uid(), auth.jwt()->>'email', p_action, p_table, p_record, public.audit_redact(p_detail));
end $$;

-- "create or replace" keeps existing grants, but restate them so this file
-- is correct on its own.
revoke execute on function public.audit_row() from public, anon, authenticated;
revoke execute on function public.log_event(text, text, uuid, jsonb) from public, anon;
grant execute on function public.log_event(text, text, uuid, jsonb) to authenticated;

-- Redact what is already there.
update public.audit_log set detail = public.audit_redact(detail) where detail is not null;
