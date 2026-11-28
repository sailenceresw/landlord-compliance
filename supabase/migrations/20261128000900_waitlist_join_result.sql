-- join_waitlist now says whether a sign-up was new.
--
-- It returned 'ok' for both a new sign-up and an update to an existing one,
-- so the app could not tell them apart and analytics counted repeat
-- submissions as new sign-ups. It now returns 'joined' for a new row,
-- 'updated' for an existing email, and 'throttled' as before. The website
-- still shows everyone the same reply.

create or replace function public.join_waitlist(
  p_email text,
  p_name text,
  p_role text,
  p_organisation text,
  p_portfolio_size integer,
  p_wants_pilot boolean,
  p_note text,
  p_ip_hash text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  inserted boolean;
begin
  if p_ip_hash is not null
     and not exists (select 1 from public.waitlist w where lower(w.email) = lower(p_email))
     and (select count(*) from public.waitlist w
          where w.ip_hash = p_ip_hash and w.created_at > now() - interval '1 hour') >= 5 then
    return 'throttled';
  end if;

  insert into public.waitlist as w (email, name, role, organisation, portfolio_size, wants_pilot, note, ip_hash)
  values (lower(p_email), p_name, p_role, p_organisation, p_portfolio_size, coalesce(p_wants_pilot, false), p_note, p_ip_hash)
  on conflict ((lower(email))) do update set
    name           = excluded.name,
    role           = excluded.role,
    organisation   = coalesce(excluded.organisation, w.organisation),
    portfolio_size = coalesce(excluded.portfolio_size, w.portfolio_size),
    wants_pilot    = w.wants_pilot or excluded.wants_pilot,
    note           = coalesce(excluded.note, w.note),
    updated_at     = now()
  -- xmax is 0 for a freshly inserted row and set when the conflict updated one.
  returning (xmax = 0) into inserted;

  return case when inserted then 'joined' else 'updated' end;
end $$;

revoke execute on function public.join_waitlist(text, text, text, text, integer, boolean, text, text)
  from public, anon, authenticated;
grant execute on function public.join_waitlist(text, text, text, text, integer, boolean, text, text)
  to service_role;
