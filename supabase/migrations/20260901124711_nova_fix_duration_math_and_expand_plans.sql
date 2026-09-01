begin;

update public.nova_plan_definitions set
  features='{"api":true,"webhooks":false,"rewards":true,"keyless":false,"virtualization":false,"advancedVM":false,"protectionProfiles":["MAXIMUM"]}'::jsonb,
  limits='{"projects":3,"scripts":5,"keys":100,"rewardLinks":1}'::jsonb,
  updated_at=now()
where plan='FREE';

update public.nova_plan_definitions set
  features='{"api":true,"webhooks":true,"rewards":true,"keyless":false,"virtualization":true,"advancedVM":false,"protectionProfiles":["MAXIMUM"]}'::jsonb,
  limits='{"projects":6,"scripts":15,"keys":1000,"rewardLinks":3}'::jsonb,
  updated_at=now()
where plan='BASIC';

update public.nova_plan_definitions set
  features='{"api":true,"webhooks":true,"rewards":true,"keyless":true,"virtualization":true,"advancedVM":false,"protectionProfiles":["MAXIMUM"]}'::jsonb,
  limits='{"projects":15,"scripts":50,"keys":10000,"rewardLinks":10}'::jsonb,
  updated_at=now()
where plan='PREMIUM';

update public.nova_plan_definitions set
  features='{"api":true,"webhooks":true,"rewards":true,"keyless":true,"virtualization":true,"advancedVM":true,"protectionProfiles":["MAXIMUM"]}'::jsonb,
  limits='{"projects":50,"scripts":200,"keys":100000,"rewardLinks":25}'::jsonb,
  updated_at=now()
where plan='PRO';

update public.nova_plan_definitions set
  features='{"api":true,"webhooks":true,"rewards":true,"keyless":true,"virtualization":true,"advancedVM":true,"protectionProfiles":["MAXIMUM"]}'::jsonb,
  limits='{"projects":-1,"scripts":-1,"keys":-1,"rewardLinks":-1}'::jsonb,
  updated_at=now()
where plan='ENTERPRISE';

create or replace function public.nova_generate_script_key(
  p_project_id uuid, p_script_ids uuid[] default '{}', p_duration_seconds integer default null,
  p_max_devices integer default null, p_max_executions integer default null,
  p_discord_id text default null, p_note text default ''
)
returns table (id uuid, script_key text, key_prefix text, expires_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_owner_id uuid; v_limit integer; v_count integer; v_key text; v_row public.nova_script_license_keys; v_scripts uuid[];
begin
  perform private.nova_require_project_role(p_project_id,array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if p_duration_seconds is not null and p_duration_seconds not between 3600 and 3155760000 then raise exception 'INVALID_KEY_DURATION'; end if;
  if p_max_devices is not null and p_max_devices not between 1 and 100000 then raise exception 'INVALID_MAX_DEVICES'; end if;
  if p_max_executions is not null and p_max_executions not between 1 and 100000000 then raise exception 'INVALID_MAX_EXECUTIONS'; end if;
  if nullif(trim(coalesce(p_discord_id,'')),'') is not null and trim(p_discord_id) !~ '^[0-9]{17,20}$' then raise exception 'INVALID_DISCORD_ID'; end if;
  if char_length(coalesce(p_note,''))>500 then raise exception 'INVALID_KEY_NOTE'; end if;
  select np.owner_id into v_owner_id from public.nova_projects np where np.id=p_project_id and np.deleted_at is null;
  select coalesce((d.limits->>'keys')::integer,0) into v_limit from public.nova_profiles prof join public.nova_plan_definitions d on d.plan=prof.plan where prof.id=v_owner_id;
  select count(*) into v_count from public.nova_script_license_keys k join public.nova_projects np on np.id=k.project_id where np.owner_id=v_owner_id and np.deleted_at is null and k.deleted_at is null and k.enabled and not k.revoked and (k.expires_at is null or k.expires_at>now());
  if v_limit<>-1 and v_count>=v_limit then raise exception 'SCRIPT_KEY_LIMIT_REACHED'; end if;
  select coalesce(array_agg(distinct requested_id),'{}'::uuid[]) into v_scripts from unnest(coalesce(p_script_ids,'{}'::uuid[])) requested(requested_id);
  if cardinality(v_scripts)>0 and (select count(*) from public.nova_scripts s where s.project_id=p_project_id and s.id=any(v_scripts) and s.deleted_at is null)<>cardinality(v_scripts) then raise exception 'INVALID_SCRIPT_SCOPE'; end if;
  v_key:=private.nova_generate_script_license_secret();
  insert into public.nova_script_license_keys(project_id,key_prefix,secret_hash,expires_at,max_devices,max_executions,discord_id,note,created_by)
  values(p_project_id,substring(v_key from 1 for 21),extensions.digest(v_key,'sha256'),case when p_duration_seconds is null then null else now()+(p_duration_seconds*interval '1 second') end,p_max_devices,p_max_executions,nullif(trim(coalesce(p_discord_id,'')),''),trim(coalesce(p_note,'')),auth.uid()) returning * into v_row;
  insert into public.nova_script_license_access(license_key_id,script_id) select v_row.id,scoped_id from unnest(v_scripts) scoped(scoped_id) on conflict do nothing;
  perform private.nova_record_audit(auth.uid(),'SCRIPT_KEY_CREATED','script_license_key',v_row.id,jsonb_build_object('project_id',p_project_id,'scripts',cardinality(v_scripts)));
  return query select v_row.id,v_key,v_row.key_prefix,v_row.expires_at,v_row.created_at;
end;
$$;

revoke all on function public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text) from public,anon;
grant execute on function public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text) to authenticated;

commit;
