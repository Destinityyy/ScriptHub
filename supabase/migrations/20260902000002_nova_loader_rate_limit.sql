begin;

-- Challenge velocity caps: guessing keys or spraying challenges burns budget
-- fast, while legitimate use (one loader run = one challenge) never comes
-- close. The function body is otherwise identical to the delivery-policy
-- version; only the two capped counts are added before the challenge insert.
create index if not exists nova_challenges_device_created_idx
  on public.nova_loader_challenges(device_hash, created_at desc);
create index if not exists nova_challenges_script_created_idx
  on public.nova_loader_challenges(script_id, created_at desc);

create or replace function public.nova_begin_loader_challenge(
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

  if v_device_hash is not null then
    select count(*) into v_count from public.nova_loader_challenges c where c.device_hash=v_device_hash and c.created_at>now()-interval '10 minutes';
    if v_count>=30 then raise exception 'RATE_LIMITED'; end if;
  end if;
  select count(*) into v_count from public.nova_loader_challenges c where c.script_id=v_script.id and c.created_at>now()-interval '10 minutes';
  if v_count>=300 then raise exception 'RATE_LIMITED'; end if;

  insert into public.nova_loader_challenges(project_id,script_id,build_id,license_key_id,secret_hash,device_hash,game_id,expires_at)
  values(v_script.project_id,v_script.id,v_build.id,v_key.id,decode(p_secret_hash_hex,'hex'),v_device_hash,p_game_id,now()+interval '45 seconds')
  returning * into v_row;
  return query select v_row.id,v_build.id,v_row.expires_at;
end;
$$;

commit;
