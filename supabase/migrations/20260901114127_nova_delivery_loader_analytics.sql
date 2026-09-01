begin;

alter table public.nova_scripts
  add column if not exists loader_slug text not null default ('loader-' || replace(gen_random_uuid()::text, '-', '')),
  add column if not exists loader_enabled boolean not null default true,
  add column if not exists loader_require_key boolean not null default true;

create unique index if not exists nova_scripts_loader_slug_idx on public.nova_scripts(loader_slug);

create table if not exists public.nova_loader_devices (
  id uuid primary key default gen_random_uuid(),
  license_key_id uuid not null references public.nova_script_license_keys(id) on delete cascade,
  script_id uuid not null references public.nova_scripts(id) on delete cascade,
  device_hash bytea not null check (octet_length(device_hash) = 32),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (license_key_id, script_id, device_hash)
);

create table if not exists public.nova_loader_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nova_projects(id) on delete cascade,
  script_id uuid not null references public.nova_scripts(id) on delete cascade,
  license_key_id uuid references public.nova_script_license_keys(id) on delete set null,
  event_type text not null check (event_type in ('SUCCESS','FAILED')),
  reason text,
  device_hash bytea check (device_hash is null or octet_length(device_hash) = 32),
  created_at timestamptz not null default now()
);

create index if not exists nova_loader_events_project_created_idx on public.nova_loader_events(project_id, created_at desc);
create index if not exists nova_loader_devices_key_script_idx on public.nova_loader_devices(license_key_id, script_id);

alter table public.nova_loader_devices enable row level security;
alter table public.nova_loader_events enable row level security;
revoke all on public.nova_loader_devices, public.nova_loader_events from anon, authenticated;

create or replace function public.nova_get_script_delivery(p_script_id uuid)
returns table (script_id uuid, loader_slug text, loader_enabled boolean, loader_require_key boolean, licensing_mode public.nova_licensing_mode, latest_version integer)
language plpgsql stable security definer set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id from public.nova_scripts as s where s.id=p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query select s.id,s.loader_slug,s.loader_enabled,s.loader_require_key,s.licensing_mode,coalesce((select max(v.version_number) from public.nova_script_versions as v where v.script_id=s.id),0)
  from public.nova_scripts as s where s.id=p_script_id and s.deleted_at is null;
end;
$$;

create or replace function public.nova_update_script_delivery(p_script_id uuid, p_enabled boolean, p_require_key boolean)
returns table (script_id uuid, loader_slug text, loader_enabled boolean, loader_require_key boolean)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id from public.nova_scripts as s where s.id=p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  update public.nova_scripts as s set loader_enabled=coalesce(p_enabled,s.loader_enabled), loader_require_key=coalesce(p_require_key,s.loader_require_key) where s.id=p_script_id;
  return query select s.id,s.loader_slug,s.loader_enabled,s.loader_require_key from public.nova_scripts as s where s.id=p_script_id;
end;
$$;

create or replace function public.nova_get_project_analytics(p_project_id uuid)
returns table (period_date date, requests bigint, successes bigint, failures bigint, active_devices bigint)
language plpgsql stable security definer set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  select d.period_date, coalesce(count(e.id),0)::bigint,
    coalesce(count(e.id) filter (where e.event_type='SUCCESS'),0)::bigint,
    coalesce(count(e.id) filter (where e.event_type='FAILED'),0)::bigint,
    (select count(distinct ld.device_hash)::bigint from public.nova_loader_devices as ld join public.nova_scripts as ds on ds.id=ld.script_id where ds.project_id=p_project_id and ld.last_seen_at >= d.period_date::timestamptz)
  from generate_series(current_date - 13, current_date, interval '1 day') as d(period_date)
  left join public.nova_loader_events as e on e.project_id=p_project_id and e.created_at >= d.period_date::timestamptz and e.created_at < (d.period_date + 1)::timestamptz
  group by d.period_date order by d.period_date;
end;
$$;

create or replace function public.nova_validate_loader_request(
  p_loader_slug text, p_key text default null, p_discord_id text default null, p_device_id text default null
)
returns table (script_id uuid, project_id uuid, script_name text, licensing_mode public.nova_licensing_mode, version_id uuid, version_number integer, storage_path text, encrypted_storage_key text, license_key_id uuid)
language plpgsql security definer set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_script public.nova_scripts; v_key public.nova_script_license_keys; v_version public.nova_script_versions; v_access_count integer; v_device_hash bytea; v_device_count integer; v_new_count integer;
begin
  select s.* into v_script from public.nova_scripts as s where s.loader_slug=trim(p_loader_slug) and s.enabled and s.loader_enabled and s.deleted_at is null;
  if not found then raise exception 'LOADER_NOT_FOUND'; end if;
  if v_script.loader_require_key or v_script.licensing_mode <> 'KEYLESS' then
    if p_key is null or char_length(trim(p_key)) < 16 then raise exception 'KEY_REQUIRED'; end if;
    select k.* into v_key from public.nova_script_license_keys as k where k.secret_hash=extensions.digest(trim(p_key),'sha256') and k.project_id=v_script.project_id and k.enabled and not k.revoked and k.deleted_at is null and (k.expires_at is null or k.expires_at > now());
    if not found then raise exception 'INVALID_OR_EXPIRED_KEY'; end if;
    if not exists (select 1 from public.nova_script_license_access as a where a.license_key_id=v_key.id) and not exists (select 1 from public.nova_script_license_access as a where a.license_key_id=v_key.id and a.script_id=v_script.id) then
      raise exception 'KEY_NOT_SCOPED_TO_SCRIPT';
    end if;
    if v_key.discord_id is not null and (p_discord_id is null or p_discord_id <> v_key.discord_id) then raise exception 'DISCORD_ID_REQUIRED'; end if;
    if p_device_id is not null and trim(p_device_id) <> '' then
      v_device_hash := extensions.digest(trim(p_device_id),'sha256');
      if v_key.max_devices is not null and not exists (select 1 from public.nova_loader_devices as d where d.license_key_id=v_key.id and d.script_id=v_script.id and d.device_hash=v_device_hash) then
        select count(*) into v_device_count from public.nova_loader_devices as d where d.license_key_id=v_key.id and d.script_id=v_script.id;
        if v_device_count >= v_key.max_devices then raise exception 'DEVICE_LIMIT_REACHED'; end if;
      end if;
      insert into public.nova_loader_devices(license_key_id,script_id,device_hash) values(v_key.id,v_script.id,v_device_hash) on conflict (license_key_id,script_id,device_hash) do update set last_seen_at=now();
    end if;
    update public.nova_script_license_keys as k set execution_count=k.execution_count+1 where k.id=v_key.id and (k.max_executions is null or k.execution_count < k.max_executions) returning k.execution_count into v_new_count;
    if not found then raise exception 'EXECUTION_LIMIT_REACHED'; end if;
  end if;
  select sv.* into v_version from public.nova_script_versions as sv where sv.script_id=v_script.id order by sv.version_number desc limit 1;
  if not found then raise exception 'SOURCE_VERSION_NOT_FOUND'; end if;
  insert into public.nova_loader_events(project_id,script_id,license_key_id,event_type,device_hash) values(v_script.project_id,v_script.id,v_key.id,'SUCCESS',v_device_hash);
  return query select v_script.id,v_script.project_id,v_script.name,v_script.licensing_mode,v_version.id,v_version.version_number,v_version.storage_path,v_version.encrypted_storage_key,v_key.id;
end;
$$;

revoke all on function public.nova_get_script_delivery(uuid), public.nova_update_script_delivery(uuid,boolean,boolean), public.nova_get_project_analytics(uuid), public.nova_validate_loader_request(text,text,text,text) from public, anon;
grant execute on function public.nova_get_script_delivery(uuid), public.nova_update_script_delivery(uuid,boolean,boolean), public.nova_get_project_analytics(uuid) to authenticated;
grant execute on function public.nova_validate_loader_request(text,text,text,text) to service_role;

commit;
