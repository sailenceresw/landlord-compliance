-- Pilot and waitlist sign-ups from the public home page.
--
-- The December go signal is 3 letting agents agreeing to a pilot and 5
-- landlords on a waitlist, so this records who signed up, as what, and
-- whether they want a pilot.
--
-- The table is closed to the public API: no grants and no policies for anon
-- or authenticated, so nobody can read it, and nobody can write to it except
-- through the website's server, which calls join_waitlist() with the service
-- role. That keeps the honeypot, validation and rate limit impossible to
-- bypass with the public key. The team reads the list in the dashboard.

create table public.waitlist (
  id             uuid primary key default gen_random_uuid(),
  email          text not null check (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name           text not null check (length(trim(name)) between 1 and 120),
  role           text not null check (role in ('agent', 'accountant', 'landlord')),
  organisation   text check (organisation is null or length(organisation) <= 160),
  -- Landlords on the books for agents and accountants; properties for landlords.
  portfolio_size integer check (portfolio_size is null or portfolio_size between 0 and 100000),
  wants_pilot    boolean not null default false,
  note           text check (note is null or length(note) <= 1000),
  -- One-way keyed hash of the sign-up's IP address, only for rate limiting.
  ip_hash        text check (ip_hash is null or length(ip_hash) <= 128),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- One sign-up per email address, whatever its case.
create unique index waitlist_email_key on public.waitlist (lower(email));
create index waitlist_ip_recent_idx on public.waitlist (ip_hash, created_at);

alter table public.waitlist enable row level security;
revoke all on public.waitlist from anon, authenticated;

-- Adds a sign-up, or updates the existing one for that email. Once someone
-- asks for a pilot they stay asked; blank optional answers keep what was
-- there. Returns 'throttled' after 5 new sign-ups from one address in an hour.
create function public.join_waitlist(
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
    updated_at     = now();
  return 'ok';
end $$;

revoke execute on function public.join_waitlist(text, text, text, text, integer, boolean, text, text)
  from public, anon, authenticated;
grant execute on function public.join_waitlist(text, text, text, text, integer, boolean, text, text)
  to service_role;
