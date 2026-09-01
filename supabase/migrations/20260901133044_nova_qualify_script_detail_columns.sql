begin;

create or replace function public.nova_get_script(p_script_id uuid)
returns table (
  id uuid, project_id uuid, name text, description text, enabled boolean,
  protection_profile public.nova_protection_profile, licensing_mode public.nova_licensing_mode,
  auto_protect boolean, auto_publish boolean, latest_version integer,
  created_at timestamptz, updated_at timestamptz
)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id
  from public.nova_scripts as s
  where s.id = p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select s.id, s.project_id, s.name, s.description, s.enabled, s.protection_profile, s.licensing_mode,
    s.auto_protect, s.auto_publish,
    coalesce((select max(v.version_number) from public.nova_script_versions as v where v.script_id=s.id),0),
    s.created_at, s.updated_at
  from public.nova_scripts as s
  where s.id = p_script_id and s.deleted_at is null;
end;
$$;

create or replace function public.nova_list_script_versions(p_script_id uuid)
returns table (id uuid, version_number integer, source_hash_hex text, source_size integer, created_by uuid, created_by_name text, created_at timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id
  from public.nova_scripts as s
  where s.id = p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select v.id, v.version_number, encode(v.source_hash,'hex'), v.source_size, v.created_by, p.display_name, v.created_at
  from public.nova_script_versions as v
  join public.nova_profiles as p on p.id = v.created_by
  where v.script_id = p_script_id
  order by v.version_number desc;
end;
$$;

create or replace function public.nova_list_script_builds(p_script_id uuid)
returns table (id uuid, build_number integer, format_version integer, status text, artifact_size integer, manifest jsonb, created_at timestamptz, published_at timestamptz, revoked_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public,private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id
  from public.nova_scripts as s
  where s.id = p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id,array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select b.id,b.build_number,b.format_version,b.status,b.artifact_size,b.manifest,b.created_at,b.published_at,b.revoked_at
  from public.nova_builds as b
  where b.script_id=p_script_id
  order by b.build_number desc;
end;
$$;

commit;
