begin;

-- The project tables are never writable from the browser. These functions are
-- the authorization boundary for the workspace UI and source-storage service.
create or replace function private.nova_require_project_role(
  p_project_id uuid,
  p_allowed_roles public.nova_project_role[] default array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]
)
returns public.nova_project_role
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_user_id uuid := auth.uid();
  v_role public.nova_project_role;
begin
  if v_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  select m.role into v_role
  from public.nova_projects p
  join public.nova_project_members m on m.project_id = p.id
  where p.id = p_project_id
    and p.deleted_at is null
    and m.user_id = v_user_id;
  if not found or not v_role = any(p_allowed_roles) then
    -- Do not disclose whether a project exists to a non-member.
    raise exception 'PROJECT_NOT_FOUND';
  end if;
  return v_role;
end;
$$;

create or replace function private.nova_project_owner(p_project_id uuid)
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$ select owner_id from public.nova_projects where id = p_project_id and deleted_at is null $$;

create or replace function private.nova_project_plan_limits(p_project_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select d.limits
  from public.nova_projects pr
  join public.nova_profiles p on p.id = pr.owner_id
  join public.nova_plan_definitions d on d.plan = p.plan
  where pr.id = p_project_id and pr.deleted_at is null
$$;

create or replace function public.nova_get_project(p_project_id uuid)
returns table (
  id uuid, name text, slug text, description text, enabled boolean,
  role public.nova_project_role, owner_id uuid, created_at timestamptz,
  updated_at timestamptz, scripts bigint, active_keys bigint, source_versions bigint,
  plan public.nova_plan, limits jsonb
)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select p.id, p.name, p.slug, p.description, p.enabled, m.role, p.owner_id,
    p.created_at, p.updated_at,
    (select count(*) from public.nova_scripts s where s.project_id = p.id and s.deleted_at is null),
    (select count(*) from public.nova_script_license_keys k where k.project_id = p.id and k.deleted_at is null and k.enabled and not k.revoked and (k.expires_at is null or k.expires_at > now())),
    (select count(*) from public.nova_script_versions v join public.nova_scripts s on s.id = v.script_id where s.project_id = p.id and s.deleted_at is null),
    np.plan, pd.limits
  from public.nova_projects p
  join public.nova_project_members m on m.project_id = p.id and m.user_id = auth.uid()
  join public.nova_profiles np on np.id = p.owner_id
  join public.nova_plan_definitions pd on pd.plan = np.plan
  where p.id = p_project_id and p.deleted_at is null;
end;
$$;

create or replace function public.nova_update_project(p_project_id uuid, p_name text, p_description text, p_enabled boolean)
returns table (id uuid, name text, slug text, description text, enabled boolean, updated_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_project public.nova_projects;
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  if char_length(trim(coalesce(p_name,''))) not between 2 and 80 then raise exception 'INVALID_PROJECT_NAME'; end if;
  if char_length(coalesce(p_description,'')) > 1000 then raise exception 'INVALID_PROJECT_DESCRIPTION'; end if;
  update public.nova_projects
  set name = trim(p_name), description = trim(coalesce(p_description,'')), enabled = coalesce(p_enabled, enabled)
  where id = p_project_id and deleted_at is null
  returning * into v_project;
  perform private.nova_record_audit(auth.uid(), case when v_project.enabled then 'PROJECT_UPDATED' else 'PROJECT_DISABLED' end, 'project', v_project.id, jsonb_build_object('name',v_project.name));
  return query select v_project.id, v_project.name, v_project.slug, v_project.description, v_project.enabled, v_project.updated_at;
end;
$$;

create or replace function public.nova_delete_project(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER']::public.nova_project_role[]);
  update public.nova_projects set deleted_at = now(), enabled = false where id = p_project_id and deleted_at is null;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_DELETED', 'project', p_project_id, '{}'::jsonb);
end;
$$;

create or replace function public.nova_list_project_scripts(p_project_id uuid)
returns table (
  id uuid, name text, description text, enabled boolean,
  protection_profile public.nova_protection_profile, licensing_mode public.nova_licensing_mode,
  latest_version integer, created_at timestamptz, updated_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select s.id, s.name, s.description, s.enabled, s.protection_profile, s.licensing_mode,
    coalesce((select max(v.version_number) from public.nova_script_versions v where v.script_id=s.id), 0), s.created_at, s.updated_at
  from public.nova_scripts s
  where s.project_id = p_project_id and s.deleted_at is null
  order by s.created_at desc;
end;
$$;

create or replace function public.nova_get_script(p_script_id uuid)
returns table (
  id uuid, project_id uuid, name text, description text, enabled boolean,
  protection_profile public.nova_protection_profile, licensing_mode public.nova_licensing_mode,
  auto_protect boolean, auto_publish boolean, latest_version integer,
  created_at timestamptz, updated_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select project_id into v_project_id from public.nova_scripts where id = p_script_id and deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select s.id, s.project_id, s.name, s.description, s.enabled, s.protection_profile, s.licensing_mode,
    s.auto_protect, s.auto_publish, coalesce((select max(v.version_number) from public.nova_script_versions v where v.script_id=s.id),0),
    s.created_at, s.updated_at
  from public.nova_scripts s where s.id = p_script_id and s.deleted_at is null;
end;
$$;

create or replace function public.nova_create_script(
  p_project_id uuid, p_name text, p_description text default '',
  p_protection_profile public.nova_protection_profile default 'LIGHT',
  p_licensing_mode public.nova_licensing_mode default 'KEY_REQUIRED'
)
returns table (id uuid, project_id uuid, name text, description text, enabled boolean, protection_profile public.nova_protection_profile, licensing_mode public.nova_licensing_mode, created_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_owner_id uuid;
  v_limits jsonb;
  v_features jsonb;
  v_limit integer;
  v_count integer;
  v_script public.nova_scripts;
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
  if not coalesce(v_features->'protectionProfiles','[]'::jsonb) ? p_protection_profile::text then raise exception 'PROTECTION_PROFILE_NOT_ENTITLED'; end if;
  if p_licensing_mode = 'KEYLESS' and not coalesce((v_features->>'keyless')::boolean,false) then raise exception 'KEYLESS_NOT_ENTITLED'; end if;
  insert into public.nova_scripts(project_id,name,description,protection_profile,licensing_mode)
  values(p_project_id,trim(p_name),trim(coalesce(p_description,'')),p_protection_profile,p_licensing_mode)
  returning * into v_script;
  perform private.nova_record_audit(auth.uid(),'SCRIPT_CREATED','script',v_script.id,jsonb_build_object('project_id',p_project_id,'name',v_script.name));
  return query select v_script.id,v_script.project_id,v_script.name,v_script.description,v_script.enabled,v_script.protection_profile,v_script.licensing_mode,v_script.created_at;
end;
$$;

create or replace function public.nova_update_script(
  p_script_id uuid, p_name text, p_description text, p_enabled boolean,
  p_protection_profile public.nova_protection_profile, p_licensing_mode public.nova_licensing_mode,
  p_auto_protect boolean, p_auto_publish boolean
)
returns table (id uuid, project_id uuid, name text, description text, enabled boolean, protection_profile public.nova_protection_profile, licensing_mode public.nova_licensing_mode, auto_protect boolean, auto_publish boolean, updated_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid; v_features jsonb; v_script public.nova_scripts;
begin
  select project_id into v_project_id from public.nova_scripts where id=p_script_id and deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id);
  if char_length(trim(coalesce(p_name,''))) not between 2 and 100 then raise exception 'INVALID_SCRIPT_NAME'; end if;
  if char_length(coalesce(p_description,'')) > 2000 then raise exception 'INVALID_SCRIPT_DESCRIPTION'; end if;
  select d.features into v_features from public.nova_projects p join public.nova_profiles np on np.id=p.owner_id join public.nova_plan_definitions d on d.plan=np.plan where p.id=v_project_id;
  if not coalesce(v_features->'protectionProfiles','[]'::jsonb) ? p_protection_profile::text then raise exception 'PROTECTION_PROFILE_NOT_ENTITLED'; end if;
  if p_licensing_mode = 'KEYLESS' and not coalesce((v_features->>'keyless')::boolean,false) then raise exception 'KEYLESS_NOT_ENTITLED'; end if;
  update public.nova_scripts set name=trim(p_name),description=trim(coalesce(p_description,'')),enabled=coalesce(p_enabled,enabled),protection_profile=p_protection_profile,licensing_mode=p_licensing_mode,auto_protect=coalesce(p_auto_protect,false),auto_publish=coalesce(p_auto_publish,false)
  where id=p_script_id and deleted_at is null returning * into v_script;
  perform private.nova_record_audit(auth.uid(), case when v_script.enabled then 'SCRIPT_UPDATED' else 'SCRIPT_DISABLED' end, 'script',v_script.id,jsonb_build_object('name',v_script.name));
  return query select v_script.id,v_script.project_id,v_script.name,v_script.description,v_script.enabled,v_script.protection_profile,v_script.licensing_mode,v_script.auto_protect,v_script.auto_publish,v_script.updated_at;
end;
$$;

create or replace function public.nova_delete_script(p_script_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select project_id into v_project_id from public.nova_scripts where id=p_script_id and deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  update public.nova_scripts set deleted_at=now(),enabled=false where id=p_script_id and deleted_at is null;
  perform private.nova_record_audit(auth.uid(),'SCRIPT_DELETED','script',p_script_id,'{}'::jsonb);
end;
$$;

create or replace function public.nova_create_script_version(
  p_script_id uuid, p_storage_path text, p_encrypted_storage_key text,
  p_source_hash_hex text, p_source_size integer, p_restored_from uuid default null
)
returns table (id uuid, version_number integer, created_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare v_script public.nova_scripts; v_version integer; v_hash bytea; v_row public.nova_script_versions;
begin
  if char_length(coalesce(p_storage_path,'')) not between 10 and 500 then raise exception 'INVALID_STORAGE_PATH'; end if;
  if char_length(coalesce(p_encrypted_storage_key,'')) not between 20 and 2000 then raise exception 'INVALID_ENCRYPTION_METADATA'; end if;
  if p_source_size not between 1 and 1048576 then raise exception 'INVALID_SOURCE_SIZE'; end if;
  begin v_hash := decode(p_source_hash_hex,'hex'); exception when others then raise exception 'INVALID_SOURCE_HASH'; end;
  if octet_length(v_hash) <> 32 then raise exception 'INVALID_SOURCE_HASH'; end if;
  select * into v_script from public.nova_scripts where id=p_script_id and deleted_at is null for update;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_script.project_id);
  if p_restored_from is not null and not exists (select 1 from public.nova_script_versions where id=p_restored_from and script_id=p_script_id) then raise exception 'VERSION_NOT_FOUND'; end if;
  select coalesce(max(version_number),0)+1 into v_version from public.nova_script_versions where script_id=p_script_id;
  insert into public.nova_script_versions(script_id,version_number,storage_path,encrypted_storage_key,source_hash,source_size,created_by)
  values(p_script_id,v_version,p_storage_path,p_encrypted_storage_key,v_hash,p_source_size,auth.uid()) returning * into v_row;
  perform private.nova_record_audit(auth.uid(),case when p_restored_from is null then 'SCRIPT_VERSION_CREATED' else 'SCRIPT_VERSION_RESTORED' end,'script_version',v_row.id,jsonb_build_object('script_id',p_script_id,'version_number',v_version,'restored_from',p_restored_from));
  return query select v_row.id,v_row.version_number,v_row.created_at;
end;
$$;

create or replace function public.nova_list_script_versions(p_script_id uuid)
returns table (id uuid, version_number integer, source_hash_hex text, source_size integer, created_by uuid, created_by_name text, created_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select project_id into v_project_id from public.nova_scripts where id=p_script_id and deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query select v.id,v.version_number,encode(v.source_hash,'hex'),v.source_size,v.created_by,p.display_name,v.created_at from public.nova_script_versions v join public.nova_profiles p on p.id=v.created_by where v.script_id=p_script_id order by v.version_number desc;
end;
$$;

create or replace function public.nova_get_script_version_source(p_script_id uuid, p_version_id uuid)
returns table (id uuid, storage_path text, encrypted_storage_key text, source_hash_hex text, source_size integer)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select project_id into v_project_id from public.nova_scripts where id=p_script_id and deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id);
  perform private.nova_record_audit(auth.uid(),'SCRIPT_SOURCE_VIEWED','script_version',p_version_id,jsonb_build_object('script_id',p_script_id));
  return query select v.id,v.storage_path,v.encrypted_storage_key,encode(v.source_hash,'hex'),v.source_size from public.nova_script_versions v where v.id=p_version_id and v.script_id=p_script_id;
  if not found then raise exception 'VERSION_NOT_FOUND'; end if;
end;
$$;

create or replace function private.nova_generate_script_license_secret()
returns text
language plpgsql
security definer
set search_path = pg_catalog, extensions
as $$
declare v_random text := upper(encode(extensions.gen_random_bytes(24), 'hex'));
begin
  return format('NOVA-SCR-%s-%s-%s-%s',substring(v_random from 1 for 12),substring(v_random from 13 for 12),substring(v_random from 25 for 12),substring(v_random from 37 for 12));
end;
$$;

create or replace function public.nova_list_project_script_keys(p_project_id uuid)
returns table (id uuid, key_prefix text, enabled boolean, revoked boolean, expires_at timestamptz, max_executions integer, execution_count integer, max_devices integer, discord_id text, note text, scripts uuid[], created_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id);
  return query
  select k.id,k.key_prefix,k.enabled,k.revoked,k.expires_at,k.max_executions,k.execution_count,k.max_devices,k.discord_id,k.note,
    coalesce(array_agg(a.script_id) filter (where a.script_id is not null),'{}'::uuid[]),k.created_at
  from public.nova_script_license_keys k left join public.nova_script_license_access a on a.license_key_id=k.id
  where k.project_id=p_project_id and k.deleted_at is null
  group by k.id order by k.created_at desc;
end;
$$;

create or replace function public.nova_generate_script_key(
  p_project_id uuid, p_script_ids uuid[] default '{}', p_duration_seconds integer default null,
  p_max_devices integer default null, p_max_executions integer default null,
  p_discord_id text default null, p_note text default ''
)
returns table (id uuid, script_key text, key_prefix text, expires_at timestamptz, created_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare v_owner_id uuid; v_limit integer; v_count integer; v_key text; v_row public.nova_script_license_keys; v_scripts uuid[];
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if p_duration_seconds is not null and p_duration_seconds not between 3600 and 3155760000 then raise exception 'INVALID_KEY_DURATION'; end if;
  if p_max_devices is not null and p_max_devices not between 1 and 100000 then raise exception 'INVALID_MAX_DEVICES'; end if;
  if p_max_executions is not null and p_max_executions not between 1 and 100000000 then raise exception 'INVALID_MAX_EXECUTIONS'; end if;
  if p_discord_id is not null and p_discord_id !~ '^[0-9]{17,20}$' then raise exception 'INVALID_DISCORD_ID'; end if;
  if char_length(coalesce(p_note,'')) > 500 then raise exception 'INVALID_KEY_NOTE'; end if;
  select owner_id into v_owner_id from public.nova_projects where id=p_project_id and deleted_at is null;
  select coalesce((d.limits->>'keys')::integer,0) into v_limit from public.nova_profiles p join public.nova_plan_definitions d on d.plan=p.plan where p.id=v_owner_id;
  select count(*) into v_count from public.nova_script_license_keys k join public.nova_projects p on p.id=k.project_id where p.owner_id=v_owner_id and p.deleted_at is null and k.deleted_at is null and k.enabled and not k.revoked and (k.expires_at is null or k.expires_at > now());
  if v_limit <> -1 and v_count >= v_limit then raise exception 'SCRIPT_KEY_LIMIT_REACHED'; end if;
  select coalesce(array_agg(distinct value),'{}'::uuid[]) into v_scripts from unnest(coalesce(p_script_ids,'{}'::uuid[])) as value;
  if cardinality(v_scripts) > 0 and (select count(*) from public.nova_scripts where project_id=p_project_id and id=any(v_scripts) and deleted_at is null) <> cardinality(v_scripts) then raise exception 'INVALID_SCRIPT_SCOPE'; end if;
  v_key := private.nova_generate_script_license_secret();
  insert into public.nova_script_license_keys(project_id,key_prefix,secret_hash,expires_at,max_devices,max_executions,discord_id,note,created_by)
  values(p_project_id,substring(v_key from 1 for 21),extensions.digest(v_key,'sha256'),case when p_duration_seconds is null then null else now() + make_interval(secs=>p_duration_seconds) end,p_max_devices,p_max_executions,nullif(trim(p_discord_id),''),trim(coalesce(p_note,'')),auth.uid()) returning * into v_row;
  insert into public.nova_script_license_access(license_key_id,script_id) select v_row.id,unnest(v_scripts) on conflict do nothing;
  perform private.nova_record_audit(auth.uid(),'SCRIPT_KEY_CREATED','script_license_key',v_row.id,jsonb_build_object('project_id',p_project_id,'scripts',cardinality(v_scripts)));
  return query select v_row.id,v_key,v_row.key_prefix,v_row.expires_at,v_row.created_at;
end;
$$;

create or replace function public.nova_update_script_key(p_key_id uuid, p_action text, p_expires_at timestamptz default null)
returns table (id uuid, enabled boolean, revoked boolean, expires_at timestamptz, deleted_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_key public.nova_script_license_keys; v_action text := upper(trim(coalesce(p_action,'')));
begin
  select * into v_key from public.nova_script_license_keys where id=p_key_id and deleted_at is null for update;
  if not found then raise exception 'SCRIPT_KEY_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_key.project_id, array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if v_action='REVOKE' then update public.nova_script_license_keys set revoked=true,enabled=false where id=p_key_id;
  elsif v_action='DISABLE' then update public.nova_script_license_keys set enabled=false where id=p_key_id;
  elsif v_action='ENABLE' then update public.nova_script_license_keys set enabled=true where id=p_key_id;
  elsif v_action='EXTEND' then if p_expires_at is null or p_expires_at <= now() then raise exception 'INVALID_KEY_EXPIRY'; end if; update public.nova_script_license_keys set expires_at=p_expires_at where id=p_key_id;
  elsif v_action='RESET_DEVICES' then null; -- device binding is introduced with loaders; keeping the command intentionally no-op is unsafe.
    raise exception 'DEVICE_BINDING_NOT_AVAILABLE';
  elsif v_action='DELETE' then update public.nova_script_license_keys set deleted_at=now(),enabled=false where id=p_key_id;
  else raise exception 'INVALID_KEY_ACTION'; end if;
  select * into v_key from public.nova_script_license_keys where id=p_key_id;
  perform private.nova_record_audit(auth.uid(),case when v_action='REVOKE' then 'SCRIPT_KEY_REVOKED' when v_action='DISABLE' then 'SCRIPT_KEY_DISABLED' else 'SCRIPT_KEY_UPDATED' end,'script_license_key',p_key_id,jsonb_build_object('action',v_action));
  return query select v_key.id,v_key.enabled,v_key.revoked,v_key.expires_at,v_key.deleted_at;
end;
$$;

-- A deleted project must be inaccessible even if an application later grants
-- table reads. The RPC layer already checks this; these policies are defense in depth.
drop policy if exists nova_projects_member_read on public.nova_projects;
drop policy if exists nova_members_member_read on public.nova_project_members;
drop policy if exists nova_scripts_member_read on public.nova_scripts;
drop policy if exists nova_versions_source_role_read on public.nova_script_versions;
drop policy if exists nova_license_keys_member_read on public.nova_script_license_keys;
drop policy if exists nova_license_access_member_read on public.nova_script_license_access;
create policy nova_projects_member_read on public.nova_projects for select to authenticated using (deleted_at is null and exists (select 1 from public.nova_project_members m where m.project_id=id and m.user_id=(select auth.uid())));
create policy nova_members_member_read on public.nova_project_members for select to authenticated using (exists (select 1 from public.nova_projects p join public.nova_project_members own on own.project_id=p.id where p.id=project_id and p.deleted_at is null and own.user_id=(select auth.uid())));
create policy nova_scripts_member_read on public.nova_scripts for select to authenticated using (deleted_at is null and exists (select 1 from public.nova_projects p join public.nova_project_members m on m.project_id=p.id where p.id=nova_scripts.project_id and p.deleted_at is null and m.user_id=(select auth.uid())));
create policy nova_versions_source_role_read on public.nova_script_versions for select to authenticated using (exists (select 1 from public.nova_scripts s join public.nova_projects p on p.id=s.project_id join public.nova_project_members m on m.project_id=p.id where s.id=script_id and s.deleted_at is null and p.deleted_at is null and m.user_id=(select auth.uid()) and m.role in ('OWNER','ADMIN','DEVELOPER')));
create policy nova_license_keys_member_read on public.nova_script_license_keys for select to authenticated using (deleted_at is null and exists (select 1 from public.nova_projects p join public.nova_project_members m on m.project_id=p.id where p.id=nova_script_license_keys.project_id and p.deleted_at is null and m.user_id=(select auth.uid())));
create policy nova_license_access_member_read on public.nova_script_license_access for select to authenticated using (exists (select 1 from public.nova_script_license_keys k join public.nova_projects p on p.id=k.project_id join public.nova_project_members m on m.project_id=p.id where k.id=license_key_id and k.deleted_at is null and p.deleted_at is null and m.user_id=(select auth.uid())));

revoke all on function private.nova_require_project_role(uuid, public.nova_project_role[]) from public;
revoke all on function private.nova_project_owner(uuid) from public;
revoke all on function private.nova_project_plan_limits(uuid) from public;
revoke all on function private.nova_generate_script_license_secret() from public;
revoke all on function public.nova_get_project(uuid), public.nova_update_project(uuid,text,text,boolean), public.nova_delete_project(uuid), public.nova_list_project_scripts(uuid), public.nova_get_script(uuid), public.nova_create_script(uuid,text,text,public.nova_protection_profile,public.nova_licensing_mode), public.nova_update_script(uuid,text,text,boolean,public.nova_protection_profile,public.nova_licensing_mode,boolean,boolean), public.nova_delete_script(uuid), public.nova_create_script_version(uuid,text,text,text,integer,uuid), public.nova_list_script_versions(uuid), public.nova_get_script_version_source(uuid,uuid), public.nova_list_project_script_keys(uuid), public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text), public.nova_update_script_key(uuid,text,timestamptz) from public, anon;
grant execute on function public.nova_get_project(uuid), public.nova_update_project(uuid,text,text,boolean), public.nova_delete_project(uuid), public.nova_list_project_scripts(uuid), public.nova_get_script(uuid), public.nova_create_script(uuid,text,text,public.nova_protection_profile,public.nova_licensing_mode), public.nova_update_script(uuid,text,text,boolean,public.nova_protection_profile,public.nova_licensing_mode,boolean,boolean), public.nova_delete_script(uuid), public.nova_create_script_version(uuid,text,text,text,integer,uuid), public.nova_list_script_versions(uuid), public.nova_get_script_version_source(uuid,uuid), public.nova_list_project_script_keys(uuid), public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text), public.nova_update_script_key(uuid,text,timestamptz) to authenticated;

commit;
