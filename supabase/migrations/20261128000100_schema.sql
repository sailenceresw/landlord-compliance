-- Core schema for the landlord compliance app.
--
-- Tenancy model: an organisation (letting agent, accountant or a landlord's
-- own account) owns landlords; landlords own properties; properties own
-- certificates and transactions. Every row is reachable from exactly one
-- organisation, which is what the row-level security policies key off.

create type organisation_type as enum ('agent', 'accountant', 'landlord');
create type member_role as enum ('owner', 'staff');
create type registration_status as enum ('not_started', 'in_progress', 'ready', 'registered');
create type certificate_type as enum ('gas_safety', 'eicr', 'epc', 'other');
create type certificate_status as enum ('pending_review', 'confirmed', 'rejected');
create type transaction_kind as enum ('income', 'expense');

-- Regional rollout of the Register your rental property service.
-- Dates live in data, not code, because the regulations were still in draft
-- when this was written and may move.
create table public.regions (
  id          text primary key,              -- slug, e.g. 'west-midlands'
  name        text not null unique,          -- matches postcodes.io "region"
  opens_on    date not null,
  deadline    date not null,
  check (deadline > opens_on)
);

create table public.organisations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  type        organisation_type not null,
  plan        text not null default 'free',
  stripe_customer_id text unique,
  created_at  timestamptz not null default now()
);

create table public.memberships (
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  role            member_role not null default 'staff',
  created_at      timestamptz not null default now(),
  primary key (organisation_id, user_id)
);
create index memberships_user_idx on public.memberships(user_id);

create table public.landlords (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  -- Set when the landlord accepts an invite and gets their own login.
  user_id         uuid references auth.users(id) on delete set null,
  full_name       text not null check (length(trim(full_name)) > 0),
  email           text,
  phone           text,
  correspondence_address text,
  is_company      boolean not null default false,
  company_number  text,
  registration_status registration_status not null default 'not_started',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index landlords_org_idx on public.landlords(organisation_id);
create index landlords_user_idx on public.landlords(user_id);

create table public.landlord_invites (
  token       uuid primary key default gen_random_uuid(),
  landlord_id uuid not null references public.landlords(id) on delete cascade,
  email       text not null,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  accepted_at timestamptz,
  expires_at  timestamptz not null default now() + interval '14 days'
);

create table public.properties (
  id              uuid primary key default gen_random_uuid(),
  landlord_id     uuid not null references public.landlords(id) on delete cascade,
  address_line1   text not null,
  address_line2   text,
  town            text,
  postcode        text not null,
  region_id       text references public.regions(id),
  property_type   text,                 -- house, flat, hmo, ...
  bedrooms        smallint check (bedrooms is null or bedrooms between 0 and 50),
  has_gas         boolean not null default true,
  is_hmo          boolean not null default false,
  tenancy_type    text,                 -- assured periodic, licence, ...
  tenancy_start   date,
  registration_status registration_status not null default 'not_started',
  registration_number text,
  registered_on   date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index properties_landlord_idx on public.properties(landlord_id);

create table public.certificates (
  id              uuid primary key default gen_random_uuid(),
  property_id     uuid not null references public.properties(id) on delete cascade,
  type            certificate_type not null default 'other',
  status          certificate_status not null default 'pending_review',
  issued_on       date,
  expires_on      date,
  certificate_number text,
  epc_rating      text check (epc_rating is null or epc_rating ~ '^[A-G]$'),
  file_path       text not null,        -- private storage object; original always kept
  file_name       text,
  ai_json         jsonb,                -- raw model suggestion, never trusted directly
  confirmed_by    uuid references auth.users(id) on delete set null,
  confirmed_at    timestamptz,
  created_at      timestamptz not null default now(),
  check (status <> 'confirmed' or (confirmed_by is not null and confirmed_at is not null))
);
create index certificates_property_idx on public.certificates(property_id);
create index certificates_expiry_idx on public.certificates(expires_on) where status = 'confirmed';

create table public.transactions (
  id              uuid primary key default gen_random_uuid(),
  property_id     uuid not null references public.properties(id) on delete cascade,
  kind            transaction_kind not null,
  occurred_on     date not null,
  amount_pence    integer not null check (amount_pence > 0),
  category        text not null,
  description     text,
  tax_quarter     text not null,        -- e.g. '2027-28 Q1', computed in app
  receipt_path    text,
  ai_json         jsonb,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index transactions_property_quarter_idx on public.transactions(property_id, tax_quarter);

create table public.reminders (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  target_type     text not null check (target_type in ('certificate', 'property', 'landlord')),
  target_id       uuid not null,
  type            text not null,        -- e.g. 'certificate_expiry_30', 'registration_deadline_14', 'chase'
  due_on          date not null,
  recipient       text,
  sent_at         timestamptz,
  error           text,
  created_at      timestamptz not null default now(),
  -- The daily job may run more than once; this keeps it idempotent.
  unique (target_type, target_id, type, due_on)
);
create index reminders_org_idx on public.reminders(organisation_id, created_at desc);

create table public.audit_log (
  id              bigint generated always as identity primary key,
  -- No foreign key on purpose: the audit trail must outlive deleted records.
  organisation_id uuid,
  actor           uuid,                 -- auth.uid() at the time; null for system jobs
  actor_email     text,                 -- copied so the log stays readable after a user is deleted
  action          text not null,        -- 'insert:properties', 'email.chase', ...
  record_table    text,
  record_id       uuid,
  detail          jsonb,
  created_at      timestamptz not null default now()
);
create index audit_log_org_idx on public.audit_log(organisation_id, created_at desc);

-- Keep updated_at honest.
create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger landlords_touch before update on public.landlords
  for each row execute function public.touch_updated_at();
create trigger properties_touch before update on public.properties
  for each row execute function public.touch_updated_at();
