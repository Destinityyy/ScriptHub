begin;

create or replace function public.nova_get_workspace_stats()
returns table (projects bigint, scripts bigint, source_versions bigint, active_script_keys bigint, protected_builds bigint)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with accessible_projects as (
    select p.id from public.nova_projects p join public.nova_project_members m on m.project_id=p.id
    where m.user_id=auth.uid() and p.deleted_at is null
  ), accessible_scripts as (
    select s.id,s.project_id from public.nova_scripts s join accessible_projects p on p.id=s.project_id where s.deleted_at is null
  )
  select
    (select count(*) from accessible_projects),
    (select count(*) from accessible_scripts),
    (select count(*) from public.nova_script_versions v join accessible_scripts s on s.id=v.script_id),
    (select count(*) from public.nova_script_license_keys k join accessible_projects p on p.id=k.project_id where k.deleted_at is null and k.enabled and not k.revoked and (k.expires_at is null or k.expires_at > now())),
    0::bigint
$$;

revoke all on function public.nova_get_workspace_stats() from public, anon;
grant execute on function public.nova_get_workspace_stats() to authenticated;

commit;
