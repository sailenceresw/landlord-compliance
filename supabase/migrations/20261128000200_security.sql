-- Row-level security, audit triggers and the few RPCs that need to cross
-- tenancy boundaries safely.
--
-- Rule of thumb: a user sees a row if they are a member of the organisation
-- that owns it, or if they are the landlord the row belongs to (invited
-- landlord login). Helper functions are SECURITY DEFINER so policies can
-- look across tables without recursing into each other's RLS.

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------

create function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.organisation_id = p_org and m.user_id = auth.uid()
  );
$$;

create function public.can_access_landlord(p_landlord uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.landlords l
    where l.id = p_landlord
      and (public.is_org_member(l.organisation_id) or l.user_id = auth.uid())
  );
$$;

create function public.can_access_property(p_property uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.properties p
    where p.id = p_property and public.can_access_landlord(p.landlord_id)
  );
$$;

create function public.property_org(p_property uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.organisation_id
  from public.properties p join public.landlords l on l.id = p.landlord_id
  where p.id = p_property;
$$;

create function public.landlord_org(p_landlord uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select organisation_id from public.landlords where id = p_landlord;
$$;

-- Storage paths are '<property_id>/<file>'. A malformed first segment must
-- deny access, not raise.
create function public.try_uuid(p text) returns uuid
language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.regions          enable row level security;
alter table public.organisations    enable row level security;
alter table public.memberships      enable row level security;
alter table public.landlords        enable row level security;
alter table public.landlord_invites enable row level security;
alter table public.properties       enable row level security;
alter table public.certificates     enable row level security;
alter table public.transactions     enable row level security;
alter table public.reminders        enable row level security;
alter table public.audit_log        enable row level security;

create policy regions_read on public.regions
  for select to anon, authenticated using (true);

create policy organisations_read on public.organisations
  for select to authenticated using (public.is_org_member(id));
create policy organisations_update on public.organisations
  for update to authenticated
  using (exists (select 1 from public.memberships m
                 where m.organisation_id = id and m.user_id = auth.uid() and m.role = 'owner'));

create policy memberships_read on public.memberships
  for select to authenticated using (public.is_org_member(organisation_id));

create policy landlords_read on public.landlords
  for select to authenticated
  using (public.is_org_member(organisation_id) or user_id = auth.uid());
create policy landlords_insert on public.landlords
  for insert to authenticated with check (public.is_org_member(organisation_id));
create policy landlords_update on public.landlords
  for update to authenticated
  using (public.is_org_member(organisation_id) or user_id = auth.uid());
create policy landlords_delete on public.landlords
  for delete to authenticated using (public.is_org_member(organisation_id));

-- Ownership columns are never client-writable; accept_invite() sets user_id.
revoke update on public.landlords from authenticated;
grant update (full_name, email, phone, correspondence_address, is_company,
              company_number, registration_status)
  on public.landlords to authenticated;
-- Billing columns change only through the Stripe webhook (service role).
revoke update on public.organisations from authenticated;
grant update (name) on public.organisations to authenticated;

create policy invites_all on public.landlord_invites
  for all to authenticated
  using (public.is_org_member(public.landlord_org(landlord_id)))
  with check (public.is_org_member(public.landlord_org(landlord_id)));

create policy properties_all on public.properties
  for all to authenticated
  using (public.can_access_landlord(landlord_id))
  with check (public.can_access_landlord(landlord_id));

create policy certificates_all on public.certificates
  for all to authenticated
  using (public.can_access_property(property_id))
  with check (public.can_access_property(property_id));

create policy transactions_all on public.transactions
  for all to authenticated
  using (public.can_access_property(property_id))
  with check (public.can_access_property(property_id));

create policy reminders_read on public.reminders
  for select to authenticated using (public.is_org_member(organisation_id));
create policy reminders_insert on public.reminders
  for insert to authenticated with check (public.is_org_member(organisation_id));
create policy reminders_update on public.reminders
  for update to authenticated using (public.is_org_member(organisation_id));

-- Audit rows are written only by triggers and log_event(); clients can read.
create policy audit_read on public.audit_log
  for select to authenticated using (public.is_org_member(organisation_id));
revoke insert, update, delete on public.audit_log from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------

create function public.audit_row() returns trigger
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
          (rec->>'id')::uuid, changes);
  return null;
end $$;

create trigger audit_organisations after insert or update or delete on public.organisations
  for each row execute function public.audit_row();
create trigger audit_landlords after insert or update or delete on public.landlords
  for each row execute function public.audit_row();
create trigger audit_properties after insert or update or delete on public.properties
  for each row execute function public.audit_row();
create trigger audit_certificates after insert or update or delete on public.certificates
  for each row execute function public.audit_row();
create trigger audit_transactions after insert or update or delete on public.transactions
  for each row execute function public.audit_row();

-- Explicit events that are not row changes: document viewed, data pack
-- downloaded, chase email sent.
create function public.log_event(p_action text, p_table text, p_record uuid, p_detail jsonb default null)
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
  values (org, auth.uid(), auth.jwt()->>'email', p_action, p_table, p_record, p_detail);
end $$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Creates an organisation with the caller as owner. A landlord account also
-- gets a landlord record for the caller, so a self-serve landlord can start
-- adding properties straight away.
create function public.create_organisation(p_name text, p_type public.organisation_type)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  org uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.organisations (name, type) values (p_name, p_type) returning id into org;
  insert into public.memberships (organisation_id, user_id, role) values (org, auth.uid(), 'owner');
  if p_type = 'landlord' then
    insert into public.landlords (organisation_id, user_id, full_name, email)
    values (org, auth.uid(), p_name, auth.jwt()->>'email');
  end if;
  return org;
end $$;

-- An invited landlord links their login to the landlord record an agent made.
create function public.accept_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  inv public.landlord_invites;
begin
  select * into inv from public.landlord_invites where token = p_token for update;
  if inv is null or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'invite not valid' using errcode = '22023';
  end if;
  if lower(inv.email) <> lower(coalesce(auth.jwt()->>'email', '')) then
    raise exception 'invite was sent to a different email' using errcode = '42501';
  end if;
  update public.landlords set user_id = auth.uid() where id = inv.landlord_id;
  update public.landlord_invites set accepted_at = now() where token = p_token;
  return inv.landlord_id;
end $$;

revoke execute on function public.create_organisation(text, public.organisation_type) from anon;
revoke execute on function public.accept_invite(uuid) from anon;
revoke execute on function public.log_event(text, text, uuid, jsonb) from anon;
