-- Cover every letting compliance item, not just gas, EICR and EPC.
--
-- New documents (uploaded files with a renewal cycle): HMO licence, fire
-- risk assessment, legionella risk assessment, deposit protection.
-- New checks (a dated record a person makes; no file): smoke and carbon
-- monoxide alarms, right to rent, Renters' Rights Act information given.
-- Checks deliberately store no file, so tenants' ID documents never land here.

alter type public.certificate_type add value if not exists 'hmo_licence';
alter type public.certificate_type add value if not exists 'fire_risk_assessment';
alter type public.certificate_type add value if not exists 'legionella_risk_assessment';
alter type public.certificate_type add value if not exists 'deposit_protection';
alter type public.certificate_type add value if not exists 'smoke_co_alarms';
alter type public.certificate_type add value if not exists 'right_to_rent';
alter type public.certificate_type add value if not exists 'tenant_information';

-- Documents still need their file; checks have none.
alter table public.certificates alter column file_path drop not null;
alter table public.certificates add constraint certificates_file_matches_kind check (
  case when type::text in ('smoke_co_alarms', 'right_to_rent', 'tenant_information')
       then file_path is null
       else file_path is not null
  end
);

-- Deposit protection only applies when a deposit is taken.
alter table public.properties add column has_deposit boolean not null default true;
