begin;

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
  select s.* into v_script
  from public.nova_scripts as s
  where s.id = p_script_id and s.deleted_at is null
  for update;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_script.project_id);
  if p_restored_from is not null and not exists (
    select 1 from public.nova_script_versions as source_version
    where source_version.id = p_restored_from and source_version.script_id = p_script_id
  ) then raise exception 'VERSION_NOT_FOUND'; end if;
  select coalesce(max(version_number),0)+1 into v_version
  from public.nova_script_versions as existing_version
  where existing_version.script_id = p_script_id;
  insert into public.nova_script_versions(script_id,version_number,storage_path,encrypted_storage_key,source_hash,source_size,created_by)
  values(p_script_id,v_version,p_storage_path,p_encrypted_storage_key,v_hash,p_source_size,auth.uid())
  returning * into v_row;
  perform private.nova_record_audit(auth.uid(),case when p_restored_from is null then 'SCRIPT_VERSION_CREATED' else 'SCRIPT_VERSION_RESTORED' end,'script_version',v_row.id,jsonb_build_object('script_id',p_script_id,'version_number',v_version,'restored_from',p_restored_from));
  return query select v_row.id,v_row.version_number,v_row.created_at;
end;
$$;

commit;
