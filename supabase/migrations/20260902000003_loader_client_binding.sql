begin;

-- Bind the three delivery steps to the same client and record failures.
--
-- 1. Client consistency: the edge loader hashes the caller User-Agent and the
--    database verifies it is unchanged at challenge -> session -> payload.
--    A challenge/session URL lifted to a different machine or tool dies with
--    SESSION_CLIENT_MISMATCH. Fail-open when either side is missing (some
--    executors strip headers), fail-closed on mismatch. A User-Agent is not a
--    secret, so this stops lazy sharing, not targeted header spoofing; the
--    key, HWID, expiry, and one-time-session checks remain the hard gates.
-- 2. Failure telemetry: raises roll back in-DB inserts, so the edge function
--    records FAILED attempts through the service-only RPC below. Previously
--    only SUCCESS was logged and guessing campaigns were invisible.

alter table public.nova_loader_challenges
  add column if not exists ua_hash bytea check (ua_hash is null or octet_length(ua_hash) = 32);

create or replace function public.nova_log_loader_failure(
  p_reason text,
  p_loader_slug text default null,
  p_session_id uuid default null,
  p_device_id text default null
)
returns void
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_project_id uuid; v_script_id uuid; v_device_hash bytea;
begin
  if p_loader_slug is not null and trim(p_loader_slug) <> '' then
    select s.project_id, s.id into v_project_id, v_script_id
    from public.nova_scripts s
    where s.loader_slug = trim(p_loader_slug) and s.deleted_at is null;
  end if;
  if v_script_id is null and p_session_id is not null then
    select c.project_id, c.script_id into v_project_id, v_script_id
    from public.nova_execution_sessions se join public.nova_loader_challenges c on c.id = se.challenge_id
    where se.id = p_session_id;
    if not found then
      select c.project_id, c.script_id into v_project_id, v_script_id
      from public.nova_loader_challenges c where c.id = p_session_id;
    end if;
  end if;
  if v_script_id is null then return; end if;
  if nullif(trim(coalesce(p_device_id, '')), '') is not null then
    v_device_hash := extensions.digest(trim(p_device_id), 'sha256');
  end if;
  insert into public.nova_loader_events(project_id, script_id, license_key_id, event_type, reason, device_hash)
  values (v_project_id, v_script_id, null, 'FAILED', left(coalesce(p_reason, 'DELIVERY_FAILED'), 200), v_device_hash);
end;
$$;

drop function if exists public.nova_exchange_loader_challenge(uuid, text, text);
drop function if exists public.nova_consume_execution_session(uuid, text);
drop function if exists public.nova_begin_loader_challenge(text, text, text, text, bigint, text);

create or replace function public.nova_begin_loader_challenge(
  p_loader_slug text,
  p_key text,
  p_discord_id text,
  p_device_id text,
  p_game_id bigint,
  p_secret_hash_hex text,
  p_ua_hash_hex text default null
)
returns table (challenge_id uuid,build_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare
  v_script public.nova_scripts;
  v_key public.nova_script_license_keys;
  v_build public.nova_builds;
  v_device_hash bytea;
  v_ua_hash bytea;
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

  if p_ua_hash_hex is not null and p_ua_hash_hex ~ '^[0-9a-fA-F]{64}$' then
    v_ua_hash := decode(p_ua_hash_hex, 'hex');
  end if;

  insert into public.nova_loader_challenges(project_id,script_id,build_id,license_key_id,secret_hash,device_hash,ua_hash,game_id,expires_at)
  values(v_script.project_id,v_script.id,v_build.id,v_key.id,decode(p_secret_hash_hex,'hex'),v_device_hash,v_ua_hash,p_game_id,now()+interval '45 seconds')
  returning * into v_row;
  return query select v_row.id,v_build.id,v_row.expires_at;
end;
$$;

create or replace function public.nova_exchange_loader_challenge(p_challenge_id uuid,p_challenge_secret text,p_session_token_hash_hex text,p_ua_hash_hex text default null)
returns table (session_id uuid,token_id uuid,build_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_challenge public.nova_loader_challenges; v_session public.nova_execution_sessions;
begin
  select c.* into v_challenge from public.nova_loader_challenges c where c.id=p_challenge_id for update;
  if not found or v_challenge.used_at is not null or v_challenge.expires_at<=now() then raise exception 'CHALLENGE_INVALID_OR_EXPIRED'; end if;
  if v_challenge.secret_hash<>extensions.digest(p_challenge_secret,'sha256') then raise exception 'CHALLENGE_INVALID_OR_EXPIRED'; end if;
  if v_challenge.ua_hash is not null and p_ua_hash_hex is not null then
    begin
      if v_challenge.ua_hash<>decode(p_ua_hash_hex,'hex') then raise exception 'SESSION_CLIENT_MISMATCH'; end if;
    exception when others then raise exception 'SESSION_CLIENT_MISMATCH';
    end;
  end if;
  update public.nova_loader_challenges c set used_at=now() where c.id=p_challenge_id;
  insert into public.nova_execution_sessions(challenge_id,project_id,script_id,build_id,license_key_id,token_hash,expires_at)
  values(v_challenge.id,v_challenge.project_id,v_challenge.script_id,v_challenge.build_id,v_challenge.license_key_id,decode(p_session_token_hash_hex,'hex'),now()+interval '90 seconds') returning * into v_session;
  return query select v_session.id,v_session.token_id,v_session.build_id,v_session.expires_at;
end;
$$;

create or replace function public.nova_consume_execution_session(p_session_id uuid,p_session_token text,p_ua_hash_hex text default null)
returns table (project_id uuid,script_id uuid,build_id uuid,token_id uuid,artifact_storage_path text,artifact_hash_hex text,manifest jsonb,manifest_hash_hex text,manifest_signature_hex text,format_version integer)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_session public.nova_execution_sessions; v_build public.nova_builds; v_key public.nova_script_license_keys; v_count integer; v_ua bytea;
begin
  select s.* into v_session from public.nova_execution_sessions s where s.id=p_session_id for update;
  if not found or v_session.consumed_at is not null or v_session.expires_at<=now() or v_session.token_hash<>extensions.digest(p_session_token,'sha256') then raise exception 'SESSION_INVALID_OR_REPLAYED'; end if;
  select c.ua_hash into v_ua from public.nova_loader_challenges c where c.id=v_session.challenge_id;
  if v_ua is not null and p_ua_hash_hex is not null then
    begin
      if v_ua<>decode(p_ua_hash_hex,'hex') then raise exception 'SESSION_CLIENT_MISMATCH'; end if;
    exception when others then raise exception 'SESSION_CLIENT_MISMATCH';
    end;
  end if;
  select b.* into v_build from public.nova_builds b join public.nova_scripts sc on sc.id=b.script_id join public.nova_projects p on p.id=sc.project_id where b.id=v_session.build_id and b.status='PUBLISHED' and sc.published_build_id=b.id and sc.enabled and sc.loader_enabled and not sc.delivery_killswitch and sc.deleted_at is null and p.enabled and p.deleted_at is null;
  if not found then raise exception 'BUILD_NOT_AUTHORIZED'; end if;
  if v_session.license_key_id is not null then
    select k.* into v_key from public.nova_script_license_keys k where k.id=v_session.license_key_id and k.enabled and not k.revoked and k.deleted_at is null and (k.expires_at is null or k.expires_at>now()) for update;
    if not found then raise exception 'INVALID_OR_EXPIRED_KEY'; end if;
    update public.nova_script_license_keys k set execution_count=k.execution_count+1 where k.id=v_key.id and (k.max_executions is null or k.execution_count<k.max_executions) returning k.execution_count into v_count;
    if not found then raise exception 'EXECUTION_LIMIT_REACHED'; end if;
  end if;
  update public.nova_execution_sessions s set consumed_at=now() where s.id=p_session_id;
  insert into public.nova_loader_events(project_id,script_id,license_key_id,event_type,device_hash) select v_session.project_id,v_session.script_id,v_session.license_key_id,'SUCCESS',c.device_hash from public.nova_loader_challenges c where c.id=v_session.challenge_id;
  return query select v_session.project_id,v_session.script_id,v_build.id,v_session.token_id,v_build.artifact_storage_path,encode(v_build.artifact_hash,'hex'),v_build.manifest,encode(v_build.manifest_hash,'hex'),encode(v_build.manifest_signature,'hex'),v_build.format_version;
end;
$$;

revoke all on function public.nova_log_loader_failure(text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.nova_log_loader_failure(text,text,uuid,text) to service_role;
revoke all on function public.nova_exchange_loader_challenge(uuid,text,text,text),public.nova_consume_execution_session(uuid,text,text),public.nova_begin_loader_challenge(text,text,text,text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.nova_exchange_loader_challenge(uuid,text,text,text),public.nova_consume_execution_session(uuid,text,text),public.nova_begin_loader_challenge(text,text,text,text,bigint,text,text) to service_role;

commit;
