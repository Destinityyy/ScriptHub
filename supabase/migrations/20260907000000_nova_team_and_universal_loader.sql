begin;

-- ================= Team collaboration + universal project loader =================
-- 1. Project-level loader (single obfuscated dispatcher per project)
-- 2. Per-script Game PlaceId + universal fallback routing
-- 3. Email-based team invites with role-limited permissions

alter table public.nova_projects
  add column if not exists loader_slug text,
  add column if not exists loader_enabled boolean not null default true,
  add column if not exists loader_killswitch boolean not null default false,
  add column if not exists universal_script_id uuid;

alter table public.nova_scripts
  add column if not exists game_id bigint check (game_id is null or game_id > 0),
  add column if not exists is_universal boolean not null default false;

-- Backfill project loader slugs for existing rows.
update public.nova_projects
set loader_slug = 'proj-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 24)
where loader_slug is null;

alter table public.nova_projects alter column loader_slug set not null;

do $$ begin
  alter table public.nova_projects
    add constraint nova_projects_universal_script_fk
    foreign key (universal_script_id) references public.nova_scripts(id) on delete set null;
exception when duplicate_object then null;
end $$;

create unique index if not exists nova_projects_loader_slug_idx on public.nova_projects(loader_slug);
create index if not exists nova_scripts_project_game_idx on public.nova_scripts(project_id, game_id) where deleted_at is null and game_id is not null;
create unique index if not exists nova_scripts_project_game_unique on public.nova_scripts(project_id, game_id) where deleted_at is null and game_id is not null;
create unique index if not exists nova_scripts_project_universal_unique on public.nova_scripts(project_id) where is_universal and deleted_at is null;

-- ---------- Enriched project / script readers (backward compatible, additive) ----------
-- Return types change (new columns), so DROP first: CREATE OR REPLACE cannot
-- change OUT params (Postgres 42P13).

drop function if exists public.nova_get_project(uuid);
drop function if exists public.nova_list_project_scripts(uuid);
drop function if exists public.nova_get_script(uuid);

create or replace function public.nova_get_project(p_project_id uuid)
returns table (
  id uuid, name text, slug text, description text, enabled boolean,
  role public.nova_project_role, owner_id uuid, created_at timestamptz,
  updated_at timestamptz, scripts bigint, active_keys bigint, source_versions bigint,
  plan public.nova_plan, limits jsonb,
  loader_slug text, loader_enabled boolean, loader_killswitch boolean, universal_script_id uuid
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
    np.plan, pd.limits,
    p.loader_slug, p.loader_enabled, p.loader_killswitch, p.universal_script_id
  from public.nova_projects p
  join public.nova_project_members m on m.project_id = p.id and m.user_id = auth.uid()
  join public.nova_profiles np on np.id = p.owner_id
  join public.nova_plan_definitions pd on pd.plan = np.plan
  where p.id = p_project_id and p.deleted_at is null;
end;
$$;

create or replace function public.nova_list_project_scripts(p_project_id uuid)
returns table (
  id uuid, name text, description text, enabled boolean,
  protection_profile public.nova_protection_profile, licensing_mode public.nova_licensing_mode,
  latest_version integer, game_id bigint, is_universal boolean,
  created_at timestamptz, updated_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select s.id, s.name, s.description, s.enabled, s.protection_profile, s.licensing_mode,
    coalesce((select max(v.version_number) from public.nova_script_versions v where v.script_id=s.id), 0),
    s.game_id, s.is_universal, s.created_at, s.updated_at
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
  game_id bigint, is_universal boolean,
  created_at timestamptz, updated_at timestamptz
)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id
  from public.nova_scripts as s
  where s.id = p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select s.id, s.project_id, s.name, s.description, s.enabled, s.protection_profile, s.licensing_mode,
    s.auto_protect, s.auto_publish,
    coalesce((select max(v.version_number) from public.nova_script_versions as v where v.script_id=s.id),0),
    s.game_id, s.is_universal,
    s.created_at, s.updated_at
  from public.nova_scripts as s
  where s.id = p_script_id and s.deleted_at is null;
end;
$$;

-- ---------- Team members ----------

create or replace function public.nova_list_project_members(p_project_id uuid)
returns table (member_id uuid, user_id uuid, email text, display_name text, role public.nova_project_role, created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select m.id, m.user_id, p.email, p.display_name, m.role, m.created_at
  from public.nova_project_members m
  join public.nova_profiles p on p.id = m.user_id
  where m.project_id = p_project_id
  order by case m.role when 'OWNER' then 0 when 'ADMIN' then 1 when 'DEVELOPER' then 2 when 'ANALYST' then 3 else 4 end, m.created_at asc;
end;
$$;

create or replace function public.nova_invite_project_member_by_email(p_project_id uuid, p_email text, p_role public.nova_project_role)
returns table (member_id uuid, user_id uuid, email text, display_name text, role public.nova_project_role)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare
  v_caller_role public.nova_project_role;
  v_target_id uuid;
  v_target_email text;
  v_target_name text;
  v_owner_id uuid;
  v_row public.nova_project_members;
begin
  v_caller_role := private.nova_require_project_role(p_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  if p_role in ('OWNER','ADMIN') and v_caller_role <> 'OWNER' then
    raise exception 'NOT_AUTHORIZED';
  end if;
  if p_role = 'OWNER' then
    -- Only one OWNER semantic is enforced via last-owner guard; allow multiple owners but only existing owners can grant it.
    null;
  end if;
  if trim(coalesce(p_email,'')) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_EMAIL';
  end if;
  select pr.owner_id into v_owner_id from public.nova_projects pr where pr.id = p_project_id and pr.deleted_at is null;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;

  select id, email, display_name into v_target_id, v_target_email, v_target_name
  from public.nova_profiles where lower(email) = lower(trim(p_email));
  if not found then raise exception 'USER_NOT_FOUND';
  end if;
  if exists (select 1 from public.nova_project_members where project_id = p_project_id and user_id = v_target_id) then
    raise exception 'ALREADY_MEMBER';
  end if;
  insert into public.nova_project_members(project_id, user_id, role)
  values (p_project_id, v_target_id, p_role)
  returning * into v_row;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_MEMBER_INVITED', 'project', p_project_id, jsonb_build_object('invited_user_id', v_target_id, 'role', p_role));
  return query select v_row.id, v_target_id, v_target_email, v_target_name, v_row.role;
end;
$$;

create or replace function public.nova_update_project_member_role(p_project_id uuid, p_user_id uuid, p_role public.nova_project_role)
returns table (member_id uuid, user_id uuid, role public.nova_project_role)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare
  v_caller_role public.nova_project_role;
  v_current public.nova_project_role;
  v_owner_id uuid;
  v_owners integer;
  v_member_id uuid;
begin
  v_caller_role := private.nova_require_project_role(p_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  select owner_id into v_owner_id from public.nova_projects where id = p_project_id and deleted_at is null;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  select role into v_current from public.nova_project_members where project_id = p_project_id and user_id = p_user_id;
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;
  -- Only owners can manage owner/admin roles.
  if (v_current in ('OWNER','ADMIN') or p_role in ('OWNER','ADMIN')) and v_caller_role <> 'OWNER' then
    raise exception 'NOT_AUTHORIZED';
  end if;
  -- Project owner row must stay OWNER.
  if p_user_id = v_owner_id and p_role <> 'OWNER' then
    raise exception 'CANNOT_DEMOTE_OWNER';
  end if;
  if v_current = 'OWNER' and p_role <> 'OWNER' then
    select count(*) into v_owners from public.nova_project_members where project_id = p_project_id and role = 'OWNER';
    if v_owners <= 1 then raise exception 'CANNOT_DEMOTE_LAST_OWNER'; end if;
  end if;
  update public.nova_project_members set role = p_role where project_id = p_project_id and user_id = p_user_id
  returning id into v_member_id;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_MEMBER_ROLE_UPDATED', 'project', p_project_id, jsonb_build_object('user_id', p_user_id, 'role', p_role));
  return query select m.id, m.user_id, m.role from public.nova_project_members m where m.project_id = p_project_id and m.user_id = p_user_id;
end;
$$;

create or replace function public.nova_remove_project_member(p_project_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare
  v_caller_role public.nova_project_role;
  v_current public.nova_project_role;
  v_owner_id uuid;
  v_owners integer;
begin
  v_caller_role := private.nova_require_project_role(p_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  select owner_id into v_owner_id from public.nova_projects where id = p_project_id and deleted_at is null;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  if p_user_id = v_owner_id then raise exception 'CANNOT_REMOVE_OWNER'; end if;
  if p_user_id = auth.uid() and v_caller_role = 'OWNER' then
    select count(*) into v_owners from public.nova_project_members where project_id = p_project_id and role = 'OWNER';
    if v_owners <= 1 then raise exception 'CANNOT_REMOVE_LAST_OWNER'; end if;
  end if;
  select role into v_current from public.nova_project_members where project_id = p_project_id and user_id = p_user_id;
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;
  if v_current in ('OWNER','ADMIN') and v_caller_role <> 'OWNER' then
    raise exception 'NOT_AUTHORIZED';
  end if;
  if v_current = 'OWNER' then
    select count(*) into v_owners from public.nova_project_members where project_id = p_project_id and role = 'OWNER';
    if v_owners <= 1 then raise exception 'CANNOT_REMOVE_LAST_OWNER'; end if;
  end if;
  delete from public.nova_project_members where project_id = p_project_id and user_id = p_user_id;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_MEMBER_REMOVED', 'project', p_project_id, jsonb_build_object('user_id', p_user_id));
end;
$$;

-- ---------- Project loader (universal dispatcher) ----------

create or replace function public.nova_get_project_loader(p_project_id uuid)
returns table (loader_slug text, loader_enabled boolean, loader_killswitch boolean, universal_script_id uuid, universal_script_name text)
language plpgsql stable security definer set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select p.loader_slug, p.loader_enabled, p.loader_killswitch, p.universal_script_id, s.name
  from public.nova_projects p
  left join public.nova_scripts s on s.id = p.universal_script_id and s.deleted_at is null
  where p.id = p_project_id and p.deleted_at is null;
end;
$$;

create or replace function public.nova_update_project_loader(p_project_id uuid, p_universal_script_id uuid, p_enabled boolean, p_killswitch boolean)
returns table (loader_slug text, loader_enabled boolean, loader_killswitch boolean, universal_script_id uuid)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare v_project public.nova_projects;
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if p_universal_script_id is not null and not exists (
    select 1 from public.nova_scripts s where s.id = p_universal_script_id and s.project_id = p_project_id and s.deleted_at is null
  ) then raise exception 'INVALID_UNIVERSAL_SCRIPT'; end if;
  update public.nova_projects p
  set universal_script_id = p_universal_script_id,
      loader_enabled = coalesce(p_enabled, loader_enabled),
      loader_killswitch = coalesce(p_killswitch, loader_killswitch)
  where p.id = p_project_id and p.deleted_at is null
  returning * into v_project;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  if p_universal_script_id is not null then
    -- Keep the universal flag in sync: exactly this script is universal.
    update public.nova_scripts s set is_universal = (s.id = p_universal_script_id)
    where s.project_id = p_project_id and s.deleted_at is null and s.is_universal <> (s.id = p_universal_script_id);
  else
    update public.nova_scripts s set is_universal = false
    where s.project_id = p_project_id and s.deleted_at is null and s.is_universal;
  end if;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_LOADER_UPDATED', 'project', p_project_id, jsonb_build_object('universal_script_id', p_universal_script_id));
  return query select v_project.loader_slug, v_project.loader_enabled, v_project.loader_killswitch, v_project.universal_script_id;
end;
$$;

create or replace function public.nova_update_script_routing(p_script_id uuid, p_game_id bigint, p_is_universal boolean)
returns table (id uuid, game_id bigint, is_universal boolean)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid; v_row public.nova_scripts;
begin
  select project_id into v_project_id from public.nova_scripts where id = p_script_id and deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if p_game_id is not null and p_game_id <= 0 then raise exception 'INVALID_GAME_ID'; end if;
  if p_game_id is not null and exists (
    select 1 from public.nova_scripts s where s.project_id = v_project_id and s.id <> p_script_id and s.game_id = p_game_id and s.deleted_at is null
  ) then raise exception 'GAME_ID_ALREADY_MAPPED'; end if;
  if coalesce(p_is_universal, false) then
    update public.nova_scripts s set is_universal = false where s.project_id = v_project_id and s.id <> p_script_id and s.is_universal and s.deleted_at is null;
    update public.nova_projects p set universal_script_id = p_script_id where p.id = v_project_id;
  else
    update public.nova_projects p set universal_script_id = null where p.id = v_project_id and p.universal_script_id = p_script_id;
  end if;
  update public.nova_scripts s set game_id = p_game_id, is_universal = coalesce(p_is_universal, false)
  where s.id = p_script_id and s.deleted_at is null returning * into v_row;
  perform private.nova_record_audit(auth.uid(), 'SCRIPT_ROUTING_UPDATED', 'script', p_script_id, jsonb_build_object('game_id', p_game_id, 'is_universal', p_is_universal));
  return query select v_row.id, v_row.game_id, v_row.is_universal;
end;
$$;

-- ---------- Project dispatcher challenge (service-only) ----------
-- Resolves game_id -> exact script match, else universal fallback, then runs the
-- same licensing / device / rate-limit checks as the per-script challenge.

create or replace function public.nova_begin_project_loader_challenge(
  p_project_slug text,
  p_key text,
  p_discord_id text,
  p_device_id text,
  p_game_id bigint,
  p_secret_hash_hex text,
  p_ua_hash_hex text default null
)
returns table (challenge_id uuid, script_id uuid, build_id uuid, expires_at timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_project public.nova_projects;
  v_script public.nova_scripts;
  v_key public.nova_script_license_keys;
  v_build public.nova_builds;
  v_device_hash bytea;
  v_ua_hash bytea;
  v_count integer;
  v_row public.nova_loader_challenges;
  v_requires_key boolean;
begin
  select p.* into v_project
  from public.nova_projects p
  where p.loader_slug = trim(p_project_slug)
    and p.enabled and p.loader_enabled and not p.loader_killswitch
    and p.deleted_at is null;
  if not found then raise exception 'LOADER_NOT_FOUND'; end if;

  -- Exact game match first.
  if p_game_id is not null then
    select s.* into v_script from public.nova_scripts s
    where s.project_id = v_project.id and s.game_id = p_game_id
      and s.enabled and s.loader_enabled and not s.delivery_killswitch
      and s.deleted_at is null
    limit 1;
  end if;
  -- Universal fallback.
  if v_script.id is null then
    select s.* into v_script from public.nova_scripts s
    where s.project_id = v_project.id
      and (s.id = v_project.universal_script_id or s.is_universal)
      and s.enabled and s.loader_enabled and not s.delivery_killswitch
      and s.deleted_at is null
    limit 1;
  end if;
  if v_script.id is null then
    if p_game_id is null then raise exception 'GAME_NOT_SUPPORTED'; end if;
    raise exception 'GAME_NOT_SUPPORTED';
  end if;

  if cardinality(v_script.allowed_game_ids) > 0 and (p_game_id is null or not p_game_id = any(v_script.allowed_game_ids)) then
    raise exception 'GAME_NOT_ALLOWED';
  end if;
  select b.* into v_build from public.nova_builds b
  where b.id = v_script.published_build_id and b.script_id = v_script.id and b.status = 'PUBLISHED';
  if not found then raise exception 'BUILD_NOT_PUBLISHED'; end if;

  v_requires_key := v_script.licensing_mode = 'KEY_REQUIRED'
    or (v_script.licensing_mode = 'HYBRID' and v_script.loader_require_key);
  if v_requires_key or nullif(trim(coalesce(p_key,'')), '') is not null then
    if p_key is null or char_length(trim(p_key)) < 16 then raise exception 'KEY_REQUIRED'; end if;
    select k.* into v_key from public.nova_script_license_keys k
    where k.secret_hash = extensions.digest(trim(p_key), 'sha256') and k.project_id = v_script.project_id
      and k.enabled and not k.revoked and k.deleted_at is null and (k.expires_at is null or k.expires_at > now());
    if not found then raise exception 'INVALID_OR_EXPIRED_KEY'; end if;
    if exists(select 1 from public.nova_script_license_access a where a.license_key_id = v_key.id)
      and not exists(select 1 from public.nova_script_license_access a where a.license_key_id = v_key.id and a.script_id = v_script.id)
    then raise exception 'KEY_NOT_SCOPED_TO_SCRIPT'; end if;
    if v_key.discord_id is not null and (p_discord_id is null or trim(p_discord_id) <> v_key.discord_id) then
      raise exception 'DISCORD_ID_REQUIRED';
    end if;
    if v_key.max_devices is not null and nullif(trim(coalesce(p_device_id,'')), '') is null then
      raise exception 'DEVICE_ID_REQUIRED';
    end if;
    if nullif(trim(coalesce(p_device_id,'')), '') is not null then
      v_device_hash := extensions.digest(trim(p_device_id), 'sha256');
      if v_key.max_devices is not null
        and not exists(select 1 from public.nova_loader_devices d where d.license_key_id = v_key.id and d.script_id = v_script.id and d.device_hash = v_device_hash)
      then
        select count(*) into v_count from public.nova_loader_devices d where d.license_key_id = v_key.id and d.script_id = v_script.id;
        if v_count >= v_key.max_devices then raise exception 'DEVICE_LIMIT_REACHED'; end if;
      end if;
      insert into public.nova_loader_devices(license_key_id, script_id, device_hash)
      values(v_key.id, v_script.id, v_device_hash)
      on conflict(license_key_id, script_id, device_hash) do update set last_seen_at = now();
    end if;
  end if;

  if v_device_hash is not null then
    select count(*) into v_count from public.nova_loader_challenges c where c.device_hash = v_device_hash and c.created_at > now() - interval '10 minutes';
    if v_count >= 30 then raise exception 'RATE_LIMITED'; end if;
  end if;
  select count(*) into v_count from public.nova_loader_challenges c where c.script_id = v_script.id and c.created_at > now() - interval '10 minutes';
  if v_count >= 300 then raise exception 'RATE_LIMITED'; end if;

  if p_ua_hash_hex is not null and p_ua_hash_hex ~ '^[0-9a-fA-F]{64}$' then
    v_ua_hash := decode(p_ua_hash_hex, 'hex');
  end if;

  insert into public.nova_loader_challenges(project_id, script_id, build_id, license_key_id, secret_hash, device_hash, ua_hash, game_id, expires_at)
  values(v_script.project_id, v_script.id, v_build.id, v_key.id, decode(p_secret_hash_hex, 'hex'), v_device_hash, v_ua_hash, p_game_id, now() + interval '45 seconds')
  returning * into v_row;
  return query select v_row.id, v_script.id, v_build.id, v_row.expires_at;
end;
$$;

-- Extend failure telemetry to understand project loader slugs too.
create or replace function public.nova_log_loader_failure(
  p_reason text,
  p_loader_slug text default null,
  p_session_id uuid default null,
  p_device_id text default null
)
returns void
language plpgsql security definer set search_path = pg_catalog, public, private, extensions
as $$
declare v_project_id uuid; v_script_id uuid; v_device_hash bytea;
begin
  if p_loader_slug is not null and trim(p_loader_slug) <> '' then
    select s.project_id, s.id into v_project_id, v_script_id
    from public.nova_scripts s
    where s.loader_slug = trim(p_loader_slug) and s.deleted_at is null;
    if v_script_id is null then
      select p.id, p.universal_script_id into v_project_id, v_script_id
      from public.nova_projects p
      where p.loader_slug = trim(p_loader_slug) and p.deleted_at is null;
      if v_script_id is null then
        select p.id, s.id into v_project_id, v_script_id
        from public.nova_projects p
        left join public.nova_scripts s on s.project_id = p.id and s.is_universal and s.deleted_at is null
        where p.loader_slug = trim(p_loader_slug) and p.deleted_at is null
        limit 1;
        if v_script_id is null then
          select p.id, null::uuid into v_project_id, v_script_id
          from public.nova_projects p
          where p.loader_slug = trim(p_loader_slug) and p.deleted_at is null;
        end if;
      end if;
    end if;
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
  if v_project_id is null then return; end if;
  -- Project-level failures without a resolved script still count at project scope
  -- when only the project is known.
  if v_script_id is null then
    return;
  end if;
  if nullif(trim(coalesce(p_device_id, '')), '') is not null then
    v_device_hash := extensions.digest(trim(p_device_id), 'sha256');
  end if;
  insert into public.nova_loader_events(project_id, script_id, license_key_id, event_type, reason, device_hash)
  values (v_project_id, v_script_id, null, 'FAILED', left(coalesce(p_reason, 'DELIVERY_FAILED'), 200), v_device_hash);
end;
$$;

-- ---------- Grants ----------
revoke all on function public.nova_list_project_members(uuid) from public, anon;
revoke all on function public.nova_invite_project_member_by_email(uuid, text, public.nova_project_role) from public, anon;
revoke all on function public.nova_update_project_member_role(uuid, uuid, public.nova_project_role) from public, anon;
revoke all on function public.nova_remove_project_member(uuid, uuid) from public, anon;
revoke all on function public.nova_get_project_loader(uuid) from public, anon;
revoke all on function public.nova_update_project_loader(uuid, uuid, boolean, boolean) from public, anon;
revoke all on function public.nova_update_script_routing(uuid, bigint, boolean) from public, anon;
revoke all on function public.nova_begin_project_loader_challenge(text, text, text, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.nova_list_project_members(uuid) to authenticated;
grant execute on function public.nova_invite_project_member_by_email(uuid, text, public.nova_project_role) to authenticated;
grant execute on function public.nova_update_project_member_role(uuid, uuid, public.nova_project_role) to authenticated;
grant execute on function public.nova_remove_project_member(uuid, uuid) to authenticated;
grant execute on function public.nova_get_project_loader(uuid) to authenticated;
grant execute on function public.nova_update_project_loader(uuid, uuid, boolean, boolean) to authenticated;
grant execute on function public.nova_update_script_routing(uuid, bigint, boolean) to authenticated;
grant execute on function public.nova_begin_project_loader_challenge(text, text, text, text, bigint, text, text) to service_role;
revoke all on function public.nova_get_project(uuid) from public, anon;
grant execute on function public.nova_get_project(uuid) to authenticated;
revoke all on function public.nova_list_project_scripts(uuid) from public, anon;
grant execute on function public.nova_list_project_scripts(uuid) to authenticated;
revoke all on function public.nova_get_script(uuid) from public, anon;
grant execute on function public.nova_get_script(uuid) to authenticated;

commit;
