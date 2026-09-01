begin;

-- Nova Auth exposes one protection profile: the strongest available mode.
update public.nova_scripts
set protection_profile = 'MAXIMUM'
where protection_profile <> 'MAXIMUM';

alter table public.nova_scripts
  add constraint nova_scripts_single_protection_profile
  check (protection_profile = 'MAXIMUM');

alter table public.nova_scripts
  alter column protection_profile set default 'MAXIMUM';

update public.nova_plan_definitions
set features = jsonb_set(features, '{protectionProfiles}', '["MAXIMUM"]'::jsonb, true);

commit;
