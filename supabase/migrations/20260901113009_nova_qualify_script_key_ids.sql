begin;

create or replace function public.nova_generate_script_key(
  p_project_id uuid, p_script_ids uuid[] default '{}', p_duration_seconds integer default null,
  p_max_devices integer default null, p_max_executions integer default null,
  p_discord_id text default null, p_note text default ''
)
returns table (id uuid, script_key text, key_prefix text, expires_at timestamptz, created_at timestamptz)
language plpgsql security definer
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
  select np.owner_id into v_owner_id from public.nova_projects as np where np.id=p_project_id and np.deleted_at is null;
  select coalesce((d.limits->>'keys')::integer,0) into v_limit from public.nova_profiles as prof join public.nova_plan_definitions as d on d.plan=prof.plan where prof.id=v_owner_id;
  select count(*) into v_count from public.nova_script_license_keys as k join public.nova_projects as np on np.id=k.project_id where np.owner_id=v_owner_id and np.deleted_at is null and k.deleted_at is null and k.enabled and not k.revoked and (k.expires_at is null or k.expires_at > now());
  if v_limit <> -1 and v_count >= v_limit then raise exception 'SCRIPT_KEY_LIMIT_REACHED'; end if;
  select coalesce(array_agg(distinct requested_id),'{}'::uuid[]) into v_scripts from unnest(coalesce(p_script_ids,'{}'::uuid[])) as requested(requested_id);
  if cardinality(v_scripts) > 0 and (select count(*) from public.nova_scripts as s where s.project_id=p_project_id and s.id=any(v_scripts) and s.deleted_at is null) <> cardinality(v_scripts) then raise exception 'INVALID_SCRIPT_SCOPE'; end if;
  v_key := private.nova_generate_script_license_secret();
  insert into public.nova_script_license_keys(project_id,key_prefix,secret_hash,expires_at,max_devices,max_executions,discord_id,note,created_by)
  values(p_project_id,substring(v_key from 1 for 21),extensions.digest(v_key,'sha256'),case when p_duration_seconds is null then null else now() + make_interval(secs=>p_duration_seconds) end,p_max_devices,p_max_executions,nullif(trim(p_discord_id),''),trim(coalesce(p_note,'')),auth.uid()) returning * into v_row;
  insert into public.nova_script_license_access(license_key_id,script_id) select v_row.id,scoped_id from unnest(v_scripts) as scoped(scoped_id) on conflict do nothing;
  perform private.nova_record_audit(auth.uid(),'SCRIPT_KEY_CREATED','script_license_key',v_row.id,jsonb_build_object('project_id',p_project_id,'scripts',cardinality(v_scripts)));
  return query select v_row.id,v_key,v_row.key_prefix,v_row.expires_at,v_row.created_at;
end;
$$;

create or replace function public.nova_update_script_key(p_key_id uuid, p_action text, p_expires_at timestamptz default null)
returns table (id uuid, enabled boolean, revoked boolean, expires_at timestamptz, deleted_at timestamptz)
language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare v_key public.nova_script_license_keys; v_action text := upper(trim(coalesce(p_action,'')));
begin
  select k.* into v_key from public.nova_script_license_keys as k where k.id=p_key_id and k.deleted_at is null for update;
  if not found then raise exception 'SCRIPT_KEY_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_key.project_id, array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if v_action='REVOKE' then update public.nova_script_license_keys set revoked=true,enabled=false where nova_script_license_keys.id=p_key_id;
  elsif v_action='DISABLE' then update public.nova_script_license_keys set enabled=false where nova_script_license_keys.id=p_key_id;
  elsif v_action='ENABLE' then update public.nova_script_license_keys set enabled=true where nova_script_license_keys.id=p_key_id;
  elsif v_action='EXTEND' then if p_expires_at is null or p_expires_at <= now() then raise exception 'INVALID_KEY_EXPIRY'; end if; update public.nova_script_license_keys set expires_at=p_expires_at where nova_script_license_keys.id=p_key_id;
  elsif v_action='RESET_DEVICES' then raise exception 'DEVICE_BINDING_NOT_AVAILABLE';
  elsif v_action='DELETE' then update public.nova_script_license_keys set deleted_at=now(),enabled=false where nova_script_license_keys.id=p_key_id;
  else raise exception 'INVALID_KEY_ACTION'; end if;
  select k.* into v_key from public.nova_script_license_keys as k where k.id=p_key_id;
  perform private.nova_record_audit(auth.uid(),case when v_action='REVOKE' then 'SCRIPT_KEY_REVOKED' when v_action='DISABLE' then 'SCRIPT_KEY_DISABLED' else 'SCRIPT_KEY_UPDATED' end,'script_license_key',p_key_id,jsonb_build_object('action',v_action));
  return query select v_key.id,v_key.enabled,v_key.revoked,v_key.expires_at,v_key.deleted_at;
end;
$$;

revoke all on function public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text), public.nova_update_script_key(uuid,text,timestamptz) from public, anon;
grant execute on function public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text), public.nova_update_script_key(uuid,text,timestamptz) to authenticated;

commit;
