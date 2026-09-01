begin;

create or replace function public.nova_create_script(
  p_project_id uuid, p_name text, p_description text default '',
  p_protection_profile public.nova_protection_profile default 'MAXIMUM',
  p_licensing_mode public.nova_licensing_mode default 'KEY_REQUIRED'
)
returns table (id uuid, project_id uuid, name text, description text, enabled boolean, protection_profile public.nova_protection_profile, licensing_mode public.nova_licensing_mode, created_at timestamptz)
language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_owner_id uuid; v_limits jsonb; v_features jsonb; v_limit integer; v_count integer; v_script public.nova_scripts;
begin
  perform private.nova_require_project_role(p_project_id);
  if char_length(trim(coalesce(p_name,''))) not between 2 and 100 then raise exception 'INVALID_SCRIPT_NAME'; end if;
  if char_length(coalesce(p_description,'')) > 2000 then raise exception 'INVALID_SCRIPT_DESCRIPTION'; end if;
  select p.owner_id, d.limits, d.features into v_owner_id, v_limits, v_features
  from public.nova_projects p join public.nova_profiles np on np.id=p.owner_id join public.nova_plan_definitions d on d.plan=np.plan
  where p.id=p_project_id and p.deleted_at is null;
  v_limit := coalesce((v_limits->>'scripts')::integer,0);
  select count(*) into v_count from public.nova_scripts s join public.nova_projects p on p.id=s.project_id where p.owner_id=v_owner_id and p.deleted_at is null and s.deleted_at is null;
  if v_limit <> -1 and v_count >= v_limit then raise exception 'SCRIPT_LIMIT_REACHED'; end if;
  if p_protection_profile <> 'MAXIMUM' then raise exception 'PROTECTION_PROFILE_NOT_AVAILABLE'; end if;
  if not coalesce(v_features->'protectionProfiles','[]'::jsonb) ? 'MAXIMUM' then raise exception 'PROTECTION_PROFILE_NOT_ENTITLED'; end if;
  if p_licensing_mode = 'KEYLESS' and not coalesce((v_features->>'keyless')::boolean,false) then raise exception 'KEYLESS_NOT_ENTITLED'; end if;
  insert into public.nova_scripts(project_id,name,description,protection_profile,licensing_mode)
  values(p_project_id,trim(p_name),trim(coalesce(p_description,'')),p_protection_profile,p_licensing_mode) returning * into v_script;
  perform private.nova_record_audit(auth.uid(),'SCRIPT_CREATED','script',v_script.id,jsonb_build_object('project_id',p_project_id,'name',v_script.name));
  return query select v_script.id,v_script.project_id,v_script.name,v_script.description,v_script.enabled,v_script.protection_profile,v_script.licensing_mode,v_script.created_at;
end;
$$;

create or replace function public.nova_create_script_version(
  p_script_id uuid, p_storage_path text, p_encrypted_storage_key text,
  p_source_hash_hex text, p_source_size integer, p_restored_from uuid default null
)
returns table (id uuid, version_number integer, created_at timestamptz)
language plpgsql security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare v_script public.nova_scripts; v_version integer; v_hash bytea; v_row public.nova_script_versions;
begin
  if char_length(coalesce(p_storage_path,'')) not between 10 and 500 then raise exception 'INVALID_STORAGE_PATH'; end if;
  if char_length(coalesce(p_encrypted_storage_key,'')) not between 20 and 2000 then raise exception 'INVALID_ENCRYPTION_METADATA'; end if;
  if p_source_size not between 1 and 1048576 then raise exception 'INVALID_SOURCE_SIZE'; end if;
  begin v_hash := decode(p_source_hash_hex,'hex'); exception when others then raise exception 'INVALID_SOURCE_HASH'; end;
  if octet_length(v_hash) <> 32 then raise exception 'INVALID_SOURCE_HASH'; end if;
  select s.* into v_script from public.nova_scripts as s where s.id=p_script_id and s.deleted_at is null for update;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_script.project_id);
  if p_restored_from is not null and not exists (select 1 from public.nova_script_versions as rv where rv.id=p_restored_from and rv.script_id=p_script_id) then raise exception 'VERSION_NOT_FOUND'; end if;
  select coalesce(max(sv.version_number),0)+1 into v_version from public.nova_script_versions as sv where sv.script_id=p_script_id;
  insert into public.nova_script_versions(script_id,version_number,storage_path,encrypted_storage_key,source_hash,source_size,created_by)
  values(p_script_id,v_version,p_storage_path,p_encrypted_storage_key,v_hash,p_source_size,auth.uid()) returning * into v_row;
  perform private.nova_record_audit(auth.uid(),case when p_restored_from is null then 'SCRIPT_VERSION_CREATED' else 'SCRIPT_VERSION_RESTORED' end,'script_version',v_row.id,jsonb_build_object('script_id',p_script_id,'version_number',v_version,'restored_from',p_restored_from));
  return query select v_row.id,v_row.version_number,v_row.created_at;
end;
$$;

revoke all on function public.nova_create_script(uuid,text,text,public.nova_protection_profile,public.nova_licensing_mode), public.nova_create_script_version(uuid,text,text,text,integer,uuid) from public, anon;
grant execute on function public.nova_create_script(uuid,text,text,public.nova_protection_profile,public.nova_licensing_mode), public.nova_create_script_version(uuid,text,text,text,integer,uuid) to authenticated;

commit;
