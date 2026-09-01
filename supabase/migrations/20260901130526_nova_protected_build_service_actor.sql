begin;

create or replace function public.nova_service_record_protected_build(
  p_actor_id uuid,p_script_id uuid,p_source_version_id uuid,p_artifact_storage_path text,p_artifact_hash_hex text,p_artifact_size integer,
  p_manifest jsonb,p_manifest_hash_hex text,p_manifest_signature_hex text,p_format_version integer default 1
)
returns table (id uuid,build_number integer,status text,created_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_project_id uuid; v_number integer; v_row public.nova_builds; v_artifact_hash bytea; v_manifest_hash bytea; v_signature bytea;
begin
  select s.project_id into v_project_id from public.nova_scripts s where s.id=p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  if private.nova_project_role(v_project_id,p_actor_id) not in ('OWNER','ADMIN','DEVELOPER') then raise exception 'PROJECT_ACCESS_DENIED'; end if;
  if not exists(select 1 from public.nova_script_versions v where v.id=p_source_version_id and v.script_id=p_script_id) then raise exception 'VERSION_NOT_FOUND'; end if;
  if p_artifact_size not between 1 and 4194304 then raise exception 'INVALID_ARTIFACT_SIZE'; end if;
  if char_length(coalesce(p_artifact_storage_path,'')) not between 10 and 500 then raise exception 'INVALID_ARTIFACT_PATH'; end if;
  begin v_artifact_hash:=decode(p_artifact_hash_hex,'hex'); v_manifest_hash:=decode(p_manifest_hash_hex,'hex'); v_signature:=decode(p_manifest_signature_hex,'hex'); exception when others then raise exception 'INVALID_BUILD_INTEGRITY_DATA'; end;
  if octet_length(v_artifact_hash)<>32 or octet_length(v_manifest_hash)<>32 or octet_length(v_signature)<>32 then raise exception 'INVALID_BUILD_INTEGRITY_DATA'; end if;
  if p_format_version not between 1 and 1000 then raise exception 'INVALID_BUILD_FORMAT'; end if;
  select coalesce(max(b.build_number),0)+1 into v_number from public.nova_builds b where b.script_id=p_script_id;
  insert into public.nova_builds(script_id,source_version_id,build_number,format_version,artifact_storage_path,artifact_hash,artifact_size,manifest,manifest_hash,manifest_signature,created_by)
  values(p_script_id,p_source_version_id,v_number,p_format_version,p_artifact_storage_path,v_artifact_hash,p_artifact_size,p_manifest,v_manifest_hash,v_signature,p_actor_id) returning * into v_row;
  perform private.nova_record_audit(p_actor_id,'PROTECTED_BUILD_CREATED','build',v_row.id,jsonb_build_object('script_id',p_script_id,'source_version_id',p_source_version_id,'format_version',p_format_version));
  return query select v_row.id,v_row.build_number,v_row.status,v_row.created_at;
end; $$;

revoke all on function public.nova_service_record_protected_build(uuid,uuid,uuid,text,text,integer,jsonb,text,text,integer) from public,anon,authenticated;
grant execute on function public.nova_service_record_protected_build(uuid,uuid,uuid,text,text,integer,jsonb,text,text,integer) to service_role;

commit;
