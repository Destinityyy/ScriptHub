begin;

create or replace function public.nova_get_script_version_source(p_script_id uuid, p_version_id uuid)
returns table (id uuid, storage_path text, encrypted_storage_key text, source_hash_hex text, source_size integer)
language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id
  from public.nova_scripts as s
  where s.id = p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id);
  perform private.nova_record_audit(auth.uid(),'SCRIPT_SOURCE_VIEWED','script_version',p_version_id,jsonb_build_object('script_id',p_script_id));
  return query
  select v.id, v.storage_path, v.encrypted_storage_key, encode(v.source_hash,'hex'), v.source_size
  from public.nova_script_versions as v
  where v.id = p_version_id and v.script_id = p_script_id;
  if not found then raise exception 'VERSION_NOT_FOUND'; end if;
end;
$$;

commit;
