begin;

drop function if exists public.nova_get_script_delivery(uuid);
create function public.nova_get_script_delivery(p_script_id uuid)
returns table (
  script_id uuid,
  loader_slug text,
  loader_enabled boolean,
  loader_require_key boolean,
  licensing_mode public.nova_licensing_mode,
  delivery_killswitch boolean,
  allowed_game_ids bigint[],
  latest_version integer,
  published_build_id uuid,
  published_build_number integer
)
language plpgsql stable security definer set search_path=pg_catalog,public,private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id from public.nova_scripts s where s.id=p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id,array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select s.id,s.loader_slug,s.loader_enabled,s.loader_require_key,s.licensing_mode,s.delivery_killswitch,s.allowed_game_ids,
    coalesce((select max(v.version_number) from public.nova_script_versions v where v.script_id=s.id),0),
    s.published_build_id,
    (select b.build_number from public.nova_builds b where b.id=s.published_build_id)
  from public.nova_scripts s where s.id=p_script_id and s.deleted_at is null;
end;
$$;

drop function if exists public.nova_update_script_delivery(uuid,boolean,boolean);
create function public.nova_update_script_delivery(
  p_script_id uuid,
  p_enabled boolean,
  p_require_key boolean,
  p_killswitch boolean,
  p_allowed_game_ids bigint[]
)
returns table (
  script_id uuid,
  loader_slug text,
  loader_enabled boolean,
  loader_require_key boolean,
  delivery_killswitch boolean,
  allowed_game_ids bigint[]
)
language plpgsql security definer set search_path=pg_catalog,public,private
as $$
declare v_project_id uuid; v_games bigint[];
begin
  select s.project_id into v_project_id from public.nova_scripts s where s.id=p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id,array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  select coalesce(array_agg(distinct game_id order by game_id),'{}'::bigint[]) into v_games
  from unnest(coalesce(p_allowed_game_ids,'{}'::bigint[])) as u(game_id) where game_id>0;
  if cardinality(v_games)>100 then raise exception 'TOO_MANY_GAME_RESTRICTIONS'; end if;
  update public.nova_scripts s
  set loader_enabled=coalesce(p_enabled,s.loader_enabled),
      loader_require_key=coalesce(p_require_key,s.loader_require_key),
      delivery_killswitch=coalesce(p_killswitch,s.delivery_killswitch),
      allowed_game_ids=v_games
  where s.id=p_script_id;
  return query select s.id,s.loader_slug,s.loader_enabled,s.loader_require_key,s.delivery_killswitch,s.allowed_game_ids
  from public.nova_scripts s where s.id=p_script_id;
end;
$$;

drop function if exists public.nova_begin_loader_challenge(text,text,text,bigint,text);
create function public.nova_begin_loader_challenge(
  p_loader_slug text,
  p_key text,
  p_discord_id text,
  p_device_id text,
  p_game_id bigint,
  p_secret_hash_hex text
)
returns table (challenge_id uuid,build_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare
  v_script public.nova_scripts;
  v_key public.nova_script_license_keys;
  v_build public.nova_builds;
  v_device_hash bytea;
  v_count integer;
  v_row public.nova_loader_challenges;
  v_requires_key boolean;
begin
  select s.* into v_script
  from public.nova_scripts s join public.nova_projects p on p.id=s.project_id
  where s.loader_slug=trim(p_loader_slug) and s.enabled and s.loader_enabled and not s.delivery_killswitch
    and s.deleted_at is null and p.enabled and p.deleted_at is null;
  if not found then raise exception 'LOADER_NOT_FOUND'; end if;

  if cardinality(v_script.allowed_game_ids)>0 and (p_game_id is null or not p_game_id=any(v_script.allowed_game_ids)) then
    raise exception 'GAME_NOT_ALLOWED';
  end if;
  select b.* into v_build from public.nova_builds b
  where b.id=v_script.published_build_id and b.script_id=v_script.id and b.status='PUBLISHED';
  if not found then raise exception 'BUILD_NOT_PUBLISHED'; end if;

  v_requires_key := v_script.licensing_mode='KEY_REQUIRED'
    or (v_script.licensing_mode='HYBRID' and v_script.loader_require_key);
  if v_requires_key or nullif(trim(coalesce(p_key,'')),'') is not null then
    if p_key is null or char_length(trim(p_key))<16 then raise exception 'KEY_REQUIRED'; end if;
    select k.* into v_key from public.nova_script_license_keys k
    where k.secret_hash=extensions.digest(trim(p_key),'sha256') and k.project_id=v_script.project_id
      and k.enabled and not k.revoked and k.deleted_at is null and (k.expires_at is null or k.expires_at>now());
    if not found then raise exception 'INVALID_OR_EXPIRED_KEY'; end if;
    if exists(select 1 from public.nova_script_license_access a where a.license_key_id=v_key.id)
      and not exists(select 1 from public.nova_script_license_access a where a.license_key_id=v_key.id and a.script_id=v_script.id)
    then raise exception 'KEY_NOT_SCOPED_TO_SCRIPT'; end if;
    if v_key.discord_id is not null and (p_discord_id is null or trim(p_discord_id)<>v_key.discord_id) then
      raise exception 'DISCORD_ID_REQUIRED';
    end if;
    if v_key.max_devices is not null and nullif(trim(coalesce(p_device_id,'')),'') is null then
      raise exception 'DEVICE_ID_REQUIRED';
    end if;
    if nullif(trim(coalesce(p_device_id,'')),'') is not null then
      v_device_hash:=extensions.digest(trim(p_device_id),'sha256');
      if v_key.max_devices is not null
        and not exists(select 1 from public.nova_loader_devices d where d.license_key_id=v_key.id and d.script_id=v_script.id and d.device_hash=v_device_hash)
      then
        select count(*) into v_count from public.nova_loader_devices d where d.license_key_id=v_key.id and d.script_id=v_script.id;
        if v_count>=v_key.max_devices then raise exception 'DEVICE_LIMIT_REACHED'; end if;
      end if;
      insert into public.nova_loader_devices(license_key_id,script_id,device_hash)
      values(v_key.id,v_script.id,v_device_hash)
      on conflict(license_key_id,script_id,device_hash) do update set last_seen_at=now();
    end if;
  end if;

  insert into public.nova_loader_challenges(project_id,script_id,build_id,license_key_id,secret_hash,device_hash,game_id,expires_at)
  values(v_script.project_id,v_script.id,v_build.id,v_key.id,decode(p_secret_hash_hex,'hex'),v_device_hash,p_game_id,now()+interval '45 seconds')
  returning * into v_row;
  return query select v_row.id,v_build.id,v_row.expires_at;
end;
$$;

revoke all on function public.nova_get_script_delivery(uuid),public.nova_update_script_delivery(uuid,boolean,boolean,boolean,bigint[]),public.nova_begin_loader_challenge(text,text,text,text,bigint,text) from public,anon;
grant execute on function public.nova_get_script_delivery(uuid),public.nova_update_script_delivery(uuid,boolean,boolean,boolean,bigint[]) to authenticated;
grant execute on function public.nova_begin_loader_challenge(text,text,text,text,bigint,text) to service_role;

commit;
