-- Regional rollout of the Register your rental property service (England).
-- Source: GOV.UK Housing Hub schedule, as reported by Bevan Brittan and RICS
-- (checked 27 Nov 2026). Region names match postcodes.io's "region" field.
-- Re-check legislation.gov.uk before relying on these dates.
insert into public.regions (id, name, opens_on, deadline) values
  ('west-midlands',        'West Midlands',            '2026-12-15', '2027-03-14'),
  ('east-of-england',      'East of England',          '2027-01-15', '2027-04-14'),
  ('east-midlands',        'East Midlands',            '2027-02-15', '2027-05-14'),
  ('south-east',           'South East',               '2027-03-15', '2027-06-14'),
  ('yorkshire-and-humber', 'Yorkshire and The Humber', '2027-04-15', '2027-07-14'),
  ('north-west',           'North West',               '2027-05-15', '2027-08-14'),
  ('north-east',           'North East',               '2027-06-15', '2027-09-14'),
  ('london',               'London',                   '2027-07-15', '2027-10-14'),
  ('south-west',           'South West',               '2027-08-15', '2027-11-14')
on conflict (id) do update
  set name = excluded.name, opens_on = excluded.opens_on, deadline = excluded.deadline;
