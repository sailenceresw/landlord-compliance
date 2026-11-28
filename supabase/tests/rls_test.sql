-- Row-level security tests. Run with scripts/test-db.sh.
-- Each block acts as a user by setting the JWT claims Supabase would set,
-- then asserts what that user can and cannot see or change.

\set ON_ERROR_STOP on

create or replace function pg_temp.act_as(p_sub uuid, p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_sub, 'email', p_email)::text, false);
$$;

create or replace function pg_temp.assert(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then
    raise exception 'FAIL: %', p_msg;
  end if;
  raise notice 'ok: %', p_msg;
end $$;

-- Users: two agents at different agencies, one landlord they invite, one outsider.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@agency-a.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@agency-b.test'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@landlord.test'),
  ('00000000-0000-0000-0000-00000000000d', 'dave@outsider.test');

set role authenticated;

-- Alice sets up Agency A with one landlord and one property.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a', 'alice@agency-a.test');
select public.create_organisation('Agency A', 'agent') as org_a \gset
insert into public.landlords (organisation_id, full_name, email)
  values (:'org_a', 'Carol Landlord', 'carol@landlord.test') returning id as landlord_c \gset
insert into public.properties (landlord_id, address_line1, postcode, region_id)
  values (:'landlord_c', '1 High Street', 'B1 1AA', 'west-midlands') returning id as prop_1 \gset
insert into public.certificates (property_id, type, file_path)
  values (:'prop_1', 'gas_safety', :'prop_1' || '/gas.pdf') returning id as cert_1 \gset
insert into public.landlord_invites (landlord_id, email)
  values (:'landlord_c', 'carol@landlord.test') returning token as invite \gset
insert into storage.objects (bucket_id, name) values ('documents', :'prop_1' || '/gas.pdf');

select pg_temp.assert((select count(*) from public.landlords) = 1, 'alice sees her landlord');

-- Checks (alarms, right to rent, tenant information) are dated records with no
-- file; documents must have one.
insert into public.certificates (property_id, type, status, issued_on, confirmed_by, confirmed_at)
  values (:'prop_1', 'smoke_co_alarms', 'confirmed', '2027-01-01', '00000000-0000-0000-0000-00000000000a', now())
  returning id as check_1 \gset
select pg_temp.assert((select file_path is null and type = 'smoke_co_alarms' from public.certificates where id = :'check_1'),
                      'a check can be recorded without a file');
select set_config('test.prop_1', :'prop_1', false);
do $$ begin
  insert into public.certificates (property_id, type, file_path)
    values (current_setting('test.prop_1')::uuid, 'gas_safety', null);
  raise exception 'FAIL: a document was saved without its file';
exception when check_violation then
  raise notice 'ok: documents need a file';
end $$;
do $$ begin
  insert into public.certificates (property_id, type, file_path)
    values (current_setting('test.prop_1')::uuid, 'right_to_rent', current_setting('test.prop_1') || '/passport.jpg');
  raise exception 'FAIL: a right to rent check stored a file';
exception when check_violation then
  raise notice 'ok: right to rent checks never store files';
end $$;

-- Owners can rename their organisation but cannot grant themselves a paid plan.
update public.organisations set name = 'Agency A Lettings' where id = :'org_a';
do $$ begin
  update public.organisations set plan = 'paid';
  raise exception 'FAIL: plan was client-writable';
exception when insufficient_privilege then
  raise notice 'ok: billing plan is not client-writable';
end $$;
select pg_temp.assert((select count(*) from public.audit_log where action = 'insert:properties') = 1,
                      'property insert is audited');
-- The audit log outlives deleted records, so it must not keep personal details.
select pg_temp.assert((select count(*) from public.audit_log
                       where detail::text like '%Carol Landlord%' or detail::text like '%carol@landlord.test%'
                          or detail::text like '%1 High Street%') = 0,
                      'audit log keeps no landlord names, emails or street addresses');
select pg_temp.assert((select detail->>'full_name' = '[redacted]' and detail->>'registration_status' = 'not_started'
                       from public.audit_log where action = 'insert:landlords'),
                      'audit log marks personal fields and keeps compliance fields');

-- Bob runs Agency B and must see none of Agency A's data.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', 'bob@agency-b.test');
select public.create_organisation('Agency B', 'agent') as org_b \gset
select pg_temp.assert((select count(*) from public.landlords) = 0, 'bob cannot see agency A landlords');
select pg_temp.assert((select count(*) from public.properties) = 0, 'bob cannot see agency A properties');
select pg_temp.assert((select count(*) from public.certificates) = 0, 'bob cannot see agency A certificates');
select pg_temp.assert((select count(*) from public.audit_log) = 1, 'bob sees only his own audit rows');
select pg_temp.assert((select count(*) from storage.objects) = 0, 'bob cannot see agency A files');

do $$ begin
  insert into public.properties (landlord_id, address_line1, postcode)
    values ((select id from public.landlords limit 1), 'x', 'x');
  raise exception 'FAIL: insert with null landlord should fail';
exception when not_null_violation or insufficient_privilege then
  raise notice 'ok: bob cannot attach properties to a landlord he cannot see';
end $$;

-- Bob cannot write into Alice's organisation by guessing its id.
select set_config('test.org_a', :'org_a', false);
do $$ begin
  insert into public.landlords (organisation_id, full_name)
    values (current_setting('test.org_a')::uuid, 'Intruder');
  raise exception 'FAIL: cross-tenant insert succeeded';
exception when insufficient_privilege then
  raise notice 'ok: bob cannot insert into agency A';
end $$;

-- Bob cannot write to the audit log directly.
do $$ begin
  insert into public.audit_log (action) values ('forged');
  raise exception 'FAIL: direct audit insert succeeded';
exception when insufficient_privilege then
  raise notice 'ok: audit log is append-only via triggers';
end $$;

-- Dave (outsider) cannot accept Carol's invite.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d', 'dave@outsider.test');
select set_config('test.invite', :'invite', false);
do $$ begin
  perform public.accept_invite(current_setting('test.invite')::uuid);
  raise exception 'FAIL: wrong email accepted the invite';
exception when insufficient_privilege then
  raise notice 'ok: invite is bound to its email';
end $$;

-- Carol accepts and then sees her own landlord record and property only.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c', 'carol@landlord.test');
select pg_temp.assert((select count(*) from public.properties) = 0, 'carol sees nothing before accepting');
select public.accept_invite(:'invite');
select pg_temp.assert((select count(*) from public.landlords) = 1, 'carol sees her landlord record');
select pg_temp.assert((select count(*) from public.properties) = 1, 'carol sees her property');
select pg_temp.assert((select count(*) from storage.objects) = 1, 'carol can read her property files');

-- Carol can update her own contact details but cannot move herself to another org.
update public.landlords set phone = '07000 000000' where id = :'landlord_c';
select pg_temp.assert((select phone from public.landlords where id = :'landlord_c') = '07000 000000',
                      'carol can update her phone');
do $$ begin
  update public.landlords set organisation_id = gen_random_uuid();
  raise exception 'FAIL: ownership column was writable';
exception when insufficient_privilege then
  raise notice 'ok: organisation_id is not client-writable';
end $$;

-- Explicit events.
select public.log_event('document.viewed', 'certificates', :'cert_1', '{"via":"test"}');
select pg_temp.assert((select count(*) from public.audit_log where action = 'document.viewed') = 0,
                      'carol is not an org member so cannot read the org audit log');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a', 'alice@agency-a.test');
select pg_temp.assert((select count(*) from public.audit_log where action = 'document.viewed') = 1,
                      'alice sees the document view in her audit log');
select pg_temp.assert((select count(*) from public.audit_log where action = 'update:landlords') >= 1,
                      'landlord updates are audited');
select pg_temp.assert((select bool_and(detail->>'phone' = '[redacted]') from public.audit_log
                       where action = 'update:landlords' and detail ? 'phone'),
                      'a phone change is logged without the number');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', 'bob@agency-b.test');
select set_config('test.cert', :'cert_1', false);
do $$ begin
  perform public.log_event('document.viewed', 'certificates', current_setting('test.cert')::uuid);
  raise exception 'FAIL: bob logged an event on agency A data';
exception when insufficient_privilege then
  raise notice 'ok: log_event checks access';
end $$;

-- Anonymous users can read region dates (used on the public postcode checker) and nothing else.
reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
select pg_temp.assert((select count(*) from public.regions) = 9, 'anon can read the nine regions');
select pg_temp.assert((select count(*) from public.landlords) = 0, 'anon sees no landlords');

-- Every function in public is exposed at /rest/v1/rpc/<name>. Signed-out
-- visitors must not be able to call any of them.
select set_config('test.prop', :'prop_1', false);
do $$ begin
  perform public.property_org(current_setting('test.prop')::uuid);
  raise exception 'FAIL: anon called property_org';
exception when insufficient_privilege then
  raise notice 'ok: anon cannot call property_org';
end $$;
do $$ begin
  perform public.create_organisation('Anon Org', 'agent');
  raise exception 'FAIL: anon called create_organisation';
exception when insufficient_privilege then
  raise notice 'ok: anon cannot call create_organisation';
end $$;
do $$ begin
  perform public.is_org_member(gen_random_uuid());
  raise exception 'FAIL: anon called is_org_member';
exception when insufficient_privilege then
  raise notice 'ok: anon cannot call access helpers';
end $$;

-- The waitlist is closed to the public API: only the website's server writes
-- to it (through join_waitlist as service_role), so the honeypot and rate
-- limit cannot be bypassed with the public key.
do $$ begin
  insert into public.waitlist (email, name, role) values ('spam@bot.test', 'Spam', 'agent');
  raise exception 'FAIL: anon inserted into the waitlist directly';
exception when insufficient_privilege then
  raise notice 'ok: anon cannot write to the waitlist directly';
end $$;
do $$ begin
  perform count(*) from public.waitlist;
  raise exception 'FAIL: anon read the waitlist';
exception when insufficient_privilege then
  raise notice 'ok: anon cannot read the waitlist';
end $$;
do $$ begin
  perform public.join_waitlist('spam@bot.test', 'Spam', 'agent', null, null, false, null, null);
  raise exception 'FAIL: anon called join_waitlist';
exception when insufficient_privilege then
  raise notice 'ok: anon cannot call join_waitlist';
end $$;

-- Signed-in users can call the app RPCs but not the internal lookups, which
-- would reveal which organisation owns any property id they know.
reset role;
set role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b', 'bob@agency-b.test');
do $$ begin
  perform public.property_org(current_setting('test.prop')::uuid);
  raise exception 'FAIL: signed-in user called property_org';
exception when insufficient_privilege then
  raise notice 'ok: property_org is internal only';
end $$;
do $$ begin
  perform count(*) from public.waitlist;
  raise exception 'FAIL: signed-in user read the waitlist';
exception when insufficient_privilege then
  raise notice 'ok: signed-in users cannot read the waitlist';
end $$;

-- The website's server joins people up through join_waitlist.
reset role;
set role service_role;
select pg_temp.assert(public.join_waitlist('Pat@Lettings.test', 'Pat Agent', 'agent', null, 120, false, null, 'ip-a') = 'joined',
                      'the server can add a waitlist sign-up');
-- Coming back to ask for a pilot updates the same row; blank answers keep old ones.
select pg_temp.assert(public.join_waitlist('pat@LETTINGS.test', 'Pat Agent', 'agent', 'Pat Lettings', null, true, null, 'ip-a') = 'updated',
                      'a repeat sign-up is reported as updated, not joined');
select public.join_waitlist('pat@lettings.test', 'Pat Agent', 'agent', null, null, false, null, 'ip-a');
select pg_temp.assert((select count(*) = 1 and bool_and(wants_pilot) and min(portfolio_size) = 120
                              and min(organisation) = 'Pat Lettings' and min(email) = 'pat@lettings.test'
                       from public.waitlist where lower(email) = 'pat@lettings.test'),
                      'a repeat sign-up merges into one row and keeps a pilot request');
-- At most 5 new sign-ups an hour from one address; known emails can still update.
select public.join_waitlist('n' || i || '@spam.test', 'N', 'landlord', null, null, false, null, 'ip-b')
  from generate_series(1, 5) i;
select pg_temp.assert(public.join_waitlist('n6@spam.test', 'N', 'landlord', null, null, false, null, 'ip-b') = 'throttled',
                      'a sixth new sign-up from one address in an hour is throttled');
select pg_temp.assert(public.join_waitlist('n1@spam.test', 'N', 'landlord', null, null, true, null, 'ip-b') = 'updated',
                      'a throttled address can still update an existing sign-up');
do $$ begin
  perform public.join_waitlist('x@y.test', 'X', 'tenant', null, null, false, null, null);
  raise exception 'FAIL: unknown waitlist role accepted';
exception when check_violation then
  raise notice 'ok: waitlist role is checked';
end $$;

reset role;
\echo 'All RLS tests passed'
