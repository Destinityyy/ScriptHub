begin;

alter table public.nova_scripts
  add column if not exists delivery_killswitch boolean not null default false,
  add column if not exists allowed_game_ids bigint[] not null default '{}';

create table public.nova_builds (
  id uuid primary key default gen_random_uuid(),
  script_id uuid not null references public.nova_scripts(id) on delete cascade,
  source_version_id uuid not null references public.nova_script_versions(id) on delete restrict,
  build_number integer not null check (build_number > 0),
  format_version integer not null default 1 check (format_version > 0),
  status text not null default 'READY' check (status in ('READY','PUBLISHED','SUPERSEDED','REVOKED')),
  artifact_storage_path text not null unique,
  artifact_hash bytea not null check (octet_length(artifact_hash) = 32),
  artifact_size integer not null check (artifact_size between 1 and 4194304),
  manifest jsonb not null,
  manifest_hash bytea not null check (octet_length(manifest_hash) = 32),
  manifest_signature bytea not null check (octet_length(manifest_signature) >= 32),
  created_by uuid not null references public.nova_profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  revoked_at timestamptz,
  unique (script_id, build_number)
);

alter table public.nova_scripts
  add constraint nova_scripts_published_build_fk foreign key (published_build_id) references public.nova_builds(id) on delete set null;

create table public.nova_loader_challenges (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nova_projects(id) on delete cascade,
  script_id uuid not null references public.nova_scripts(id) on delete cascade,
  build_id uuid not null references public.nova_builds(id) on delete cascade,
  license_key_id uuid references public.nova_script_license_keys(id) on delete set null,
  secret_hash bytea not null check (octet_length(secret_hash) = 32),
  device_hash bytea check (device_hash is null or octet_length(device_hash) = 32),
  game_id bigint,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.nova_execution_sessions (
  id uuid primary key default gen_random_uuid(),
  token_id uuid not null unique default gen_random_uuid(),
  challenge_id uuid not null unique references public.nova_loader_challenges(id) on delete cascade,
  project_id uuid not null references public.nova_projects(id) on delete cascade,
  script_id uuid not null references public.nova_scripts(id) on delete cascade,
  build_id uuid not null references public.nova_builds(id) on delete cascade,
  license_key_id uuid references public.nova_script_license_keys(id) on delete set null,
  token_hash bytea not null check (octet_length(token_hash) = 32),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index nova_builds_script_created_idx on public.nova_builds(script_id, created_at desc);
create index nova_challenges_expiry_idx on public.nova_loader_challenges(expires_at) where used_at is null;
create index nova_sessions_expiry_idx on public.nova_execution_sessions(expires_at) where consumed_at is null;

insert into storage.buckets (id,name,public) values ('nova-protected-builds','nova-protected-builds',false)
on conflict (id) do update set public=false;

alter table public.nova_builds enable row level security;
alter table public.nova_loader_challenges enable row level security;
alter table public.nova_execution_sessions enable row level security;
revoke all on public.nova_builds, public.nova_loader_challenges, public.nova_execution_sessions from anon, authenticated;

create or replace function public.nova_list_script_builds(p_script_id uuid)
returns table (id uuid, build_number integer, format_version integer, status text, artifact_size integer, manifest jsonb, created_at timestamptz, published_at timestamptz, revoked_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public,private
as $$
declare v_project_id uuid;
begin
  select s.project_id into v_project_id from public.nova_scripts s where s.id=p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id,array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query select b.id,b.build_number,b.format_version,b.status,b.artifact_size,b.manifest,b.created_at,b.published_at,b.revoked_at from public.nova_builds b where b.script_id=p_script_id order by b.build_number desc;
end;
$$;

create or replace function public.nova_record_protected_build(
  p_script_id uuid,p_source_version_id uuid,p_artifact_storage_path text,p_artifact_hash_hex text,p_artifact_size integer,
  p_manifest jsonb,p_manifest_hash_hex text,p_manifest_signature_hex text,p_format_version integer default 1
)
returns table (id uuid,build_number integer,status text,created_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_project_id uuid; v_number integer; v_row public.nova_builds;
begin
  select s.project_id into v_project_id from public.nova_scripts s where s.id=p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id,array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if not exists(select 1 from public.nova_script_versions v where v.id=p_source_version_id and v.script_id=p_script_id) then raise exception 'VERSION_NOT_FOUND'; end if;
  if p_artifact_size not between 1 and 4194304 then raise exception 'INVALID_ARTIFACT_SIZE'; end if;
  select coalesce(max(b.build_number),0)+1 into v_number from public.nova_builds b where b.script_id=p_script_id;
  insert into public.nova_builds(script_id,source_version_id,build_number,format_version,artifact_storage_path,artifact_hash,artifact_size,manifest,manifest_hash,manifest_signature,created_by)
  values(p_script_id,p_source_version_id,v_number,p_format_version,p_artifact_storage_path,decode(p_artifact_hash_hex,'hex'),p_artifact_size,p_manifest,decode(p_manifest_hash_hex,'hex'),decode(p_manifest_signature_hex,'hex'),auth.uid()) returning * into v_row;
  return query select v_row.id,v_row.build_number,v_row.status,v_row.created_at;
end;
$$;

create or replace function public.nova_publish_build(p_build_id uuid)
returns table (id uuid,build_number integer,status text,published_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private
as $$
declare v_build public.nova_builds; v_project_id uuid;
begin
  select b.* into v_build from public.nova_builds b where b.id=p_build_id and b.status<>'REVOKED' for update;
  if not found then raise exception 'BUILD_NOT_FOUND'; end if;
  select s.project_id into v_project_id from public.nova_scripts s where s.id=v_build.script_id and s.deleted_at is null;
  perform private.nova_require_project_role(v_project_id,array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  update public.nova_builds b set status='SUPERSEDED' where b.script_id=v_build.script_id and b.status='PUBLISHED' and b.id<>p_build_id;
  update public.nova_builds b set status='PUBLISHED',published_at=now() where b.id=p_build_id returning * into v_build;
  update public.nova_scripts s set published_build_id=p_build_id where s.id=v_build.script_id;
  perform private.nova_record_audit(auth.uid(),'BUILD_PUBLISHED','build',p_build_id,jsonb_build_object('script_id',v_build.script_id,'build_number',v_build.build_number));
  return query select v_build.id,v_build.build_number,v_build.status,v_build.published_at;
end;
$$;

create or replace function public.nova_revoke_build(p_build_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public,private
as $$
declare v_script_id uuid; v_project_id uuid;
begin
  select b.script_id into v_script_id from public.nova_builds b where b.id=p_build_id;
  if not found then raise exception 'BUILD_NOT_FOUND'; end if;
  select s.project_id into v_project_id from public.nova_scripts s where s.id=v_script_id;
  perform private.nova_require_project_role(v_project_id,array['OWNER','ADMIN']::public.nova_project_role[]);
  update public.nova_builds b set status='REVOKED',revoked_at=now() where b.id=p_build_id;
  update public.nova_scripts s set published_build_id=null where s.id=v_script_id and s.published_build_id=p_build_id;
end;
$$;

create or replace function public.nova_begin_loader_challenge(p_loader_slug text,p_key text,p_device_id text,p_game_id bigint,p_secret_hash_hex text)
returns table (challenge_id uuid,build_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_script public.nova_scripts; v_key public.nova_script_license_keys; v_build public.nova_builds; v_device_hash bytea; v_count integer; v_row public.nova_loader_challenges;
begin
  select s.* into v_script from public.nova_scripts s join public.nova_projects p on p.id=s.project_id where s.loader_slug=trim(p_loader_slug) and s.enabled and s.loader_enabled and not s.delivery_killswitch and s.deleted_at is null and p.enabled and p.deleted_at is null;
  if not found then raise exception 'LOADER_NOT_FOUND'; end if;
  if cardinality(v_script.allowed_game_ids)>0 and (p_game_id is null or not p_game_id=any(v_script.allowed_game_ids)) then raise exception 'GAME_NOT_ALLOWED'; end if;
  select b.* into v_build from public.nova_builds b where b.id=v_script.published_build_id and b.script_id=v_script.id and b.status='PUBLISHED';
  if not found then raise exception 'BUILD_NOT_PUBLISHED'; end if;
  if v_script.loader_require_key or v_script.licensing_mode<>'KEYLESS' then
    if p_key is null or char_length(trim(p_key))<16 then raise exception 'KEY_REQUIRED'; end if;
    select k.* into v_key from public.nova_script_license_keys k where k.secret_hash=extensions.digest(trim(p_key),'sha256') and k.project_id=v_script.project_id and k.enabled and not k.revoked and k.deleted_at is null and (k.expires_at is null or k.expires_at>now());
    if not found then raise exception 'INVALID_OR_EXPIRED_KEY'; end if;
    if exists(select 1 from public.nova_script_license_access a where a.license_key_id=v_key.id) and not exists(select 1 from public.nova_script_license_access a where a.license_key_id=v_key.id and a.script_id=v_script.id) then raise exception 'KEY_NOT_SCOPED_TO_SCRIPT'; end if;
    if p_device_id is not null and trim(p_device_id)<>'' then
      v_device_hash:=extensions.digest(trim(p_device_id),'sha256');
      if v_key.max_devices is not null and not exists(select 1 from public.nova_loader_devices d where d.license_key_id=v_key.id and d.script_id=v_script.id and d.device_hash=v_device_hash) then
        select count(*) into v_count from public.nova_loader_devices d where d.license_key_id=v_key.id and d.script_id=v_script.id;
        if v_count>=v_key.max_devices then raise exception 'DEVICE_LIMIT_REACHED'; end if;
      end if;
      insert into public.nova_loader_devices(license_key_id,script_id,device_hash) values(v_key.id,v_script.id,v_device_hash) on conflict(license_key_id,script_id,device_hash) do update set last_seen_at=now();
    end if;
  end if;
  insert into public.nova_loader_challenges(project_id,script_id,build_id,license_key_id,secret_hash,device_hash,game_id,expires_at)
  values(v_script.project_id,v_script.id,v_build.id,v_key.id,decode(p_secret_hash_hex,'hex'),v_device_hash,p_game_id,now()+interval '45 seconds') returning * into v_row;
  return query select v_row.id,v_build.id,v_row.expires_at;
end;
$$;

create or replace function public.nova_exchange_loader_challenge(p_challenge_id uuid,p_challenge_secret text,p_session_token_hash_hex text)
returns table (session_id uuid,token_id uuid,build_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_challenge public.nova_loader_challenges; v_session public.nova_execution_sessions;
begin
  select c.* into v_challenge from public.nova_loader_challenges c where c.id=p_challenge_id for update;
  if not found or v_challenge.used_at is not null or v_challenge.expires_at<=now() then raise exception 'CHALLENGE_INVALID_OR_EXPIRED'; end if;
  if v_challenge.secret_hash<>extensions.digest(p_challenge_secret,'sha256') then raise exception 'CHALLENGE_INVALID_OR_EXPIRED'; end if;
  update public.nova_loader_challenges c set used_at=now() where c.id=p_challenge_id;
  insert into public.nova_execution_sessions(challenge_id,project_id,script_id,build_id,license_key_id,token_hash,expires_at)
  values(v_challenge.id,v_challenge.project_id,v_challenge.script_id,v_challenge.build_id,v_challenge.license_key_id,decode(p_session_token_hash_hex,'hex'),now()+interval '90 seconds') returning * into v_session;
  return query select v_session.id,v_session.token_id,v_session.build_id,v_session.expires_at;
end;
$$;

create or replace function public.nova_consume_execution_session(p_session_id uuid,p_session_token text)
returns table (project_id uuid,script_id uuid,build_id uuid,token_id uuid,artifact_storage_path text,artifact_hash_hex text,manifest jsonb,manifest_hash_hex text,manifest_signature_hex text,format_version integer)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_session public.nova_execution_sessions; v_build public.nova_builds; v_key public.nova_script_license_keys; v_count integer;
begin
  select s.* into v_session from public.nova_execution_sessions s where s.id=p_session_id for update;
  if not found or v_session.consumed_at is not null or v_session.expires_at<=now() or v_session.token_hash<>extensions.digest(p_session_token,'sha256') then raise exception 'SESSION_INVALID_OR_REPLAYED'; end if;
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

revoke all on function public.nova_list_script_builds(uuid),public.nova_record_protected_build(uuid,uuid,text,text,integer,jsonb,text,text,integer),public.nova_publish_build(uuid),public.nova_revoke_build(uuid),public.nova_begin_loader_challenge(text,text,text,bigint,text),public.nova_exchange_loader_challenge(uuid,text,text),public.nova_consume_execution_session(uuid,text) from public,anon;
grant execute on function public.nova_list_script_builds(uuid),public.nova_publish_build(uuid),public.nova_revoke_build(uuid) to authenticated;
grant execute on function public.nova_record_protected_build(uuid,uuid,text,text,integer,jsonb,text,text,integer) to authenticated;
grant execute on function public.nova_begin_loader_challenge(text,text,text,bigint,text),public.nova_exchange_loader_challenge(uuid,text,text),public.nova_consume_execution_session(uuid,text) to service_role;

commit;
