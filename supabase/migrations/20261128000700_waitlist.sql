-- Pilot and waitlist sign-ups from the public home page.
--
-- The December go signal is 3 letting agents agreeing to a pilot and 5
-- landlords on a waitlist, so this records who signed up, as what, and
-- whether they want a pilot. Visitors can add themselves but nobody can read
-- the list through the API; the team reads it in the Supabase dashboard.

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
  created_at     timestamptz not null default now()
);

-- One sign-up per email address, whatever its case.
create unique index waitlist_email_key on public.waitlist (lower(email));

alter table public.waitlist enable row level security;

create policy waitlist_insert on public.waitlist
  for insert to anon, authenticated with check (true);

-- Insert only, and only the visitor-supplied columns: no reading the list,
-- no editing other sign-ups, no back-dating created_at.
revoke all on public.waitlist from anon, authenticated;
grant insert (email, name, role, organisation, portfolio_size, wants_pilot, note)
  on public.waitlist to anon, authenticated;
