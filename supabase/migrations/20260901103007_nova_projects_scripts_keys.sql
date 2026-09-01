begin;

create type public.nova_project_role as enum ('OWNER', 'ADMIN', 'DEVELOPER', 'ANALYST', 'SUPPORT');
create type public.nova_licensing_mode as enum ('KEY_REQUIRED', 'KEYLESS', 'HYBRID');
create type public.nova_protection_profile as enum ('LIGHT', 'BALANCED', 'STRONG', 'MAXIMUM', 'VIRTUALIZED', 'CUSTOM');

create table public.nova_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.nova_profiles(id) on delete restrict,
  name text not null check (char_length(name) between 2 and 80),
  slug text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text not null default '' check (char_length(description) <= 1000),
  enabled boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, slug)
);

create table public.nova_project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nova_projects(id) on delete cascade,
  user_id uuid not null references public.nova_profiles(id) on delete cascade,
  role public.nova_project_role not null,
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create table public.nova_scripts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nova_projects(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  description text not null default '' check (char_length(description) <= 2000),
  enabled boolean not null default true,
  protection_profile public.nova_protection_profile not null default 'LIGHT',
  licensing_mode public.nova_licensing_mode not null default 'KEY_REQUIRED',
  auto_protect boolean not null default false,
  auto_publish boolean not null default false,
  published_build_id uuid,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, name)
);

create table public.nova_script_versions (
  id uuid primary key default gen_random_uuid(),
  script_id uuid not null references public.nova_scripts(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  storage_path text not null unique,
  encrypted_storage_key text not null,
  source_hash bytea not null check (octet_length(source_hash) = 32),
  source_size integer not null check (source_size between 1 and 1048576),
  created_by uuid not null references public.nova_profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (script_id, version_number)
);

create table public.nova_script_license_keys (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nova_projects(id) on delete cascade,
  key_prefix text not null,
  secret_hash bytea not null unique check (octet_length(secret_hash) = 32),
  enabled boolean not null default true,
  revoked boolean not null default false,
  expires_at timestamptz,
  max_executions integer check (max_executions is null or max_executions > 0),
  execution_count integer not null default 0 check (execution_count >= 0),
  max_devices integer check (max_devices is null or max_devices > 0),
  discord_id text check (discord_id is null or discord_id ~ '^[0-9]{17,20}$'),
  note text not null default '' check (char_length(note) <= 500),
  created_by uuid not null references public.nova_profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.nova_script_license_access (
  id uuid primary key default gen_random_uuid(),
  license_key_id uuid not null references public.nova_script_license_keys(id) on delete cascade,
  script_id uuid not null references public.nova_scripts(id) on delete cascade,
  unique (license_key_id, script_id)
);

create index nova_projects_owner_active_idx on public.nova_projects (owner_id, created_at desc) where deleted_at is null;
create index nova_project_members_user_project_idx on public.nova_project_members (user_id, project_id);
create index nova_scripts_project_active_idx on public.nova_scripts (project_id, created_at desc) where deleted_at is null;
create index nova_script_versions_script_version_idx on public.nova_script_versions (script_id, version_number desc);
create index nova_license_keys_project_active_idx on public.nova_script_license_keys (project_id, created_at desc) where deleted_at is null;
create index nova_license_access_script_idx on public.nova_script_license_access (script_id, license_key_id);

create trigger nova_projects_touch_updated_at before update on public.nova_projects for each row execute function private.nova_touch_updated_at();
create trigger nova_scripts_touch_updated_at before update on public.nova_scripts for each row execute function private.nova_touch_updated_at();

insert into storage.buckets (id, name, public) values ('nova-script-source', 'nova-script-source', false)
on conflict (id) do update set public = false;

alter table public.nova_projects enable row level security;
alter table public.nova_project_members enable row level security;
alter table public.nova_scripts enable row level security;
alter table public.nova_script_versions enable row level security;
alter table public.nova_script_license_keys enable row level security;
alter table public.nova_script_license_access enable row level security;

revoke all on public.nova_projects, public.nova_project_members, public.nova_scripts, public.nova_script_versions, public.nova_script_license_keys, public.nova_script_license_access from anon, authenticated;

create policy nova_projects_member_read on public.nova_projects for select to authenticated using (
  deleted_at is null and exists (select 1 from public.nova_project_members m where m.project_id = id and m.user_id = (select auth.uid()))
);
create policy nova_members_member_read on public.nova_project_members for select to authenticated using (
  exists (select 1 from public.nova_project_members own where own.project_id = project_id and own.user_id = (select auth.uid()))
);
create policy nova_scripts_member_read on public.nova_scripts for select to authenticated using (
  deleted_at is null and exists (select 1 from public.nova_project_members m where m.project_id = nova_scripts.project_id and m.user_id = (select auth.uid()))
);
create policy nova_versions_source_role_read on public.nova_script_versions for select to authenticated using (
  exists (select 1 from public.nova_scripts s join public.nova_project_members m on m.project_id = s.project_id where s.id = script_id and m.user_id = (select auth.uid()) and m.role in ('OWNER','ADMIN','DEVELOPER'))
);
create policy nova_license_keys_member_read on public.nova_script_license_keys for select to authenticated using (
  deleted_at is null and exists (select 1 from public.nova_project_members m where m.project_id = nova_script_license_keys.project_id and m.user_id = (select auth.uid()))
);
create policy nova_license_access_member_read on public.nova_script_license_access for select to authenticated using (
  exists (select 1 from public.nova_script_license_keys k join public.nova_project_members m on m.project_id = k.project_id where k.id = license_key_id and m.user_id = (select auth.uid()))
);

create or replace function private.nova_project_role(p_project_id uuid, p_user_id uuid default auth.uid())
returns public.nova_project_role
language sql stable security definer set search_path = public, private
as $$ select role from public.nova_project_members where project_id = p_project_id and user_id = p_user_id $$;

create or replace function public.nova_create_project(p_name text, p_description text default '')
returns table (id uuid, name text, slug text, description text, enabled boolean, created_at timestamptz)
language plpgsql security definer set search_path = public, private
as $$
declare v_user uuid := auth.uid(); v_limit integer; v_count integer; v_slug text; v_project public.nova_projects;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if char_length(trim(coalesce(p_name,''))) not between 2 and 80 then raise exception 'INVALID_PROJECT_NAME'; end if;
  select coalesce((d.limits->>'projects')::integer, 0) into v_limit from public.nova_plan_definitions d join public.nova_profiles p on p.plan = d.plan where p.id = v_user;
  select count(*) into v_count from public.nova_projects where owner_id = v_user and deleted_at is null;
  if v_limit <> -1 and v_count >= v_limit then raise exception 'PROJECT_LIMIT_REACHED'; end if;
  v_slug := trim(both '-' from regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g'));
  if v_slug = '' then raise exception 'INVALID_PROJECT_NAME'; end if;
  v_slug := left(v_slug, 52) || '-' || substr(replace(gen_random_uuid()::text,'-',''),1,8);
  insert into public.nova_projects(owner_id,name,slug,description) values(v_user,trim(p_name),v_slug,left(trim(coalesce(p_description,'')),1000)) returning * into v_project;
  insert into public.nova_project_members(project_id,user_id,role) values(v_project.id,v_user,'OWNER');
  perform private.nova_record_audit(v_user,'PROJECT_CREATED','project',v_project.id,jsonb_build_object('name',v_project.name));
  return query select v_project.id,v_project.name,v_project.slug,v_project.description,v_project.enabled,v_project.created_at;
end; $$;

create or replace function public.nova_list_projects()
returns table (id uuid, name text, slug text, description text, enabled boolean, role public.nova_project_role, scripts bigint, created_at timestamptz)
language sql stable security definer set search_path = public, private
as $$ select p.id,p.name,p.slug,p.description,p.enabled,m.role,count(s.id),p.created_at from public.nova_projects p join public.nova_project_members m on m.project_id=p.id left join public.nova_scripts s on s.project_id=p.id and s.deleted_at is null where m.user_id=auth.uid() and p.deleted_at is null group by p.id,m.role order by p.created_at desc $$;

revoke all on function private.nova_project_role(uuid, uuid) from public;
revoke all on function public.nova_create_project(text, text) from public, anon;
revoke all on function public.nova_list_projects() from public, anon;
grant execute on function public.nova_create_project(text, text) to authenticated;
grant execute on function public.nova_list_projects() to authenticated;

commit;
