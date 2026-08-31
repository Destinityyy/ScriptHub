-- Dedicated maintenance-mode setter so the toggle persists reliably.

begin;

create or replace function public.set_maintenance_mode(enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_manage_site_config() then
    raise exception 'insufficient_privilege';
  end if;

  update public.owner_config
  set config = jsonb_set(
    coalesce(config, '{}'::jsonb),
    '{featureFlags,maintenanceMode}',
    to_jsonb(enabled),
    true
  )
  where id = 'default';

  if not found then
    insert into public.owner_config (id, config)
    values (
      'default',
      jsonb_build_object(
        'featureFlags',
        jsonb_build_object('maintenanceMode', enabled)
      )
    );
  end if;

  return true;
end;
$$;

grant execute on function public.set_maintenance_mode(boolean) to authenticated;

commit;
