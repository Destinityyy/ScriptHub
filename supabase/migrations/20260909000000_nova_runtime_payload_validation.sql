begin;

-- Runtime payload validation: the delivered Lua payload phones home at
-- runtime to confirm the session is still authorized.  This catches
-- revoked keys, superseded builds, killswitch flips, and execution
-- limit exhaustion *after* the payload was already delivered.
--
-- Returns a single row with { valid, build_id, expires_at } so the
-- client bootstrap can decide whether to execute the real script.

create or replace function public.nova_validate_runtime_session(
  p_session_id uuid
)
returns table (valid boolean, build_id uuid, expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare
  v_session   public.nova_execution_sessions;
  v_build     public.nova_builds;
  v_script    public.nova_scripts;
  v_key       public.nova_script_license_keys;
  v_valid     boolean := false;
begin
  -- 1. Session must exist, have been consumed (delivered), and not expired.
  select s.* into v_session
    from public.nova_execution_sessions s
   where s.id = p_session_id;

  if not found then
    return query select false::boolean, null::uuid, null::timestamptz;
    return;
  end if;

  if v_session.consumed_at is null then
    return query select false::boolean, v_session.build_id, v_session.expires_at;
    return;
  end if;

  if v_session.expires_at <= now() then
    return query select false::boolean, v_session.build_id, v_session.expires_at;
    return;
  end if;

  -- 2. Build must still be published and not killed.
  select b.* into v_build
    from public.nova_builds b
   where b.id = v_session.build_id
     and b.status = 'PUBLISHED';

  if not found then
    return query select false::boolean, v_session.build_id, v_session.expires_at;
    return;
  end if;

  -- 3. Script must still be enabled with loader on and killswitch off.
  select sc.* into v_script
    from public.nova_scripts sc
   where sc.id = v_session.script_id
     and sc.enabled
     and sc.loader_enabled
     and not sc.delivery_killswitch
     and sc.published_build_id = v_build.id
     and sc.deleted_at is null;

  if not found then
    return query select false::boolean, v_session.build_id, v_session.expires_at;
    return;
  end if;

  -- 4. If the session used a license key, verify it is still active
  --    and has not hit its execution limit.
  if v_session.license_key_id is not null then
    select k.* into v_key
      from public.nova_script_license_keys k
     where k.id = v_session.license_key_id
       and k.enabled
       and not k.revoked
       and k.deleted_at is null
       and (k.expires_at is null or k.expires_at > now());

    if not found then
      return query select false::boolean, v_session.build_id, v_session.expires_at;
      return;
    end if;

    if v_key.max_executions is not null
       and v_key.execution_count >= v_key.max_executions then
      return query select false::boolean, v_session.build_id, v_session.expires_at;
      return;
    end if;
  end if;

  -- 5. All checks passed.
  return query select true::boolean, v_session.build_id, v_session.expires_at;
end;
$$;

revoke all on function public.nova_validate_runtime_session(uuid) from public, anon, authenticated;
grant execute on function public.nova_validate_runtime_session(uuid) to service_role;

commit;
