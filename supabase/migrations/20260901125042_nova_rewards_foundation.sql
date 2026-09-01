begin;

create table public.nova_reward_gateways (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.nova_projects(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{7,63}$'),
  enabled boolean not null default true,
  title text not null default 'Rewards' check (char_length(title) between 2 and 80),
  brand_label text not null default 'Nova Auth Rewards' check (char_length(brand_label) between 2 and 80),
  logo_url text check (logo_url is null or char_length(logo_url) <= 1000),
  background_url text check (background_url is null or char_length(background_url) <= 1000),
  accent_color text not null default '#6d4aff' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  background_shade integer not null default 62 check (background_shade between 0 and 95),
  key_duration_hours integer not null default 24 check (key_duration_hours between 1 and 8760),
  max_keys_per_visitor integer not null default 1 check (max_keys_per_visitor between 1 and 20),
  cooldown_hours integer not null default 24 check (cooldown_hours between 0 and 8760),
  max_key_time_hours integer not null default 720 check (max_key_time_hours between 0 and 87600),
  allow_extensions boolean not null default false,
  block_bypass_attempts boolean not null default true,
  allow_reset boolean not null default false,
  country_blocks text[] not null default '{}',
  script_ids uuid[] not null default '{}',
  created_by uuid not null references public.nova_profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.nova_reward_steps (
  id uuid primary key default gen_random_uuid(),
  gateway_id uuid not null references public.nova_reward_gateways(id) on delete cascade,
  position integer not null check (position between 1 and 20),
  name text not null check (char_length(name) between 2 and 80),
  provider text not null check (provider in ('LINKVERTISE','WORKINK','LOOTLABS')),
  provider_url text not null check (provider_url ~ '^https://'),
  credential_ciphertext text,
  callback_secret_hash bytea,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gateway_id, position)
);

create table public.nova_reward_visits (
  id uuid primary key default gen_random_uuid(),
  gateway_id uuid not null references public.nova_reward_gateways(id) on delete cascade,
  browser_hash bytea not null check (octet_length(browser_hash)=32),
  ip_hash bytea not null check (octet_length(ip_hash)=32),
  user_agent_hash bytea not null check (octet_length(user_agent_hash)=32),
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  status text not null default 'ACTIVE' check (status in ('ACTIVE','COMPLETED','ISSUED','BLOCKED','EXPIRED')),
  blocked_until timestamptz,
  expires_at timestamptz not null default (now()+interval '2 hours'),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.nova_reward_completions (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.nova_reward_visits(id) on delete cascade,
  step_id uuid not null references public.nova_reward_steps(id) on delete cascade,
  provider_reference_hash bytea not null check (octet_length(provider_reference_hash)=32),
  completed_at timestamptz not null default now(),
  unique (visit_id, step_id),
  unique (step_id, provider_reference_hash)
);

create table public.nova_reward_issuances (
  id uuid primary key default gen_random_uuid(),
  gateway_id uuid not null references public.nova_reward_gateways(id) on delete cascade,
  visit_id uuid not null unique references public.nova_reward_visits(id) on delete restrict,
  browser_hash bytea not null check (octet_length(browser_hash)=32),
  license_key_id uuid not null references public.nova_script_license_keys(id) on delete restrict,
  key_ciphertext text,
  expires_at timestamptz not null,
  issued_at timestamptz not null default now()
);

create index nova_reward_steps_gateway_idx on public.nova_reward_steps(gateway_id,position) where enabled;
create index nova_reward_visits_browser_idx on public.nova_reward_visits(gateway_id,browser_hash,created_at desc);
create index nova_reward_issuances_browser_idx on public.nova_reward_issuances(gateway_id,browser_hash,issued_at desc);

create trigger nova_reward_gateways_touch before update on public.nova_reward_gateways for each row execute function private.nova_touch_updated_at();
create trigger nova_reward_steps_touch before update on public.nova_reward_steps for each row execute function private.nova_touch_updated_at();

alter table public.nova_reward_gateways enable row level security;
alter table public.nova_reward_steps enable row level security;
alter table public.nova_reward_visits enable row level security;
alter table public.nova_reward_completions enable row level security;
alter table public.nova_reward_issuances enable row level security;

revoke all on public.nova_reward_gateways,public.nova_reward_steps,public.nova_reward_visits,public.nova_reward_completions,public.nova_reward_issuances from anon,authenticated;

create or replace function public.nova_get_reward_gateway(p_project_id uuid)
returns table (
  id uuid, project_id uuid, slug text, enabled boolean, title text, brand_label text,
  logo_url text, background_url text, accent_color text, background_shade integer,
  key_duration_hours integer, max_keys_per_visitor integer, cooldown_hours integer,
  max_key_time_hours integer, allow_extensions boolean, block_bypass_attempts boolean,
  allow_reset boolean, country_blocks text[], script_ids uuid[], created_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer set search_path=pg_catalog,public,private
as $$
begin
  perform private.nova_require_project_role(p_project_id,array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query select g.id,g.project_id,g.slug,g.enabled,g.title,g.brand_label,g.logo_url,g.background_url,g.accent_color,g.background_shade,g.key_duration_hours,g.max_keys_per_visitor,g.cooldown_hours,g.max_key_time_hours,g.allow_extensions,g.block_bypass_attempts,g.allow_reset,g.country_blocks,g.script_ids,g.created_at,g.updated_at from public.nova_reward_gateways g where g.project_id=p_project_id;
end; $$;

create or replace function public.nova_save_reward_gateway(
  p_project_id uuid,p_enabled boolean,p_title text,p_brand_label text,p_logo_url text,p_background_url text,
  p_accent_color text,p_background_shade integer,p_key_duration_hours integer,p_max_keys_per_visitor integer,
  p_cooldown_hours integer,p_max_key_time_hours integer,p_allow_extensions boolean,p_block_bypass_attempts boolean,
  p_allow_reset boolean,p_country_blocks text[],p_script_ids uuid[]
)
returns table (id uuid,slug text,updated_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_gateway public.nova_reward_gateways; v_limit integer; v_owner uuid; v_count integer; v_countries text[]; v_scripts uuid[];
begin
  perform private.nova_require_project_role(p_project_id,array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if char_length(trim(coalesce(p_title,''))) not between 2 and 80 or char_length(trim(coalesce(p_brand_label,''))) not between 2 and 80 then raise exception 'INVALID_REWARD_BRANDING'; end if;
  if p_accent_color !~ '^#[0-9A-Fa-f]{6}$' or p_background_shade not between 0 and 95 then raise exception 'INVALID_REWARD_APPEARANCE'; end if;
  if p_key_duration_hours not between 1 and 8760 or p_max_keys_per_visitor not between 1 and 20 or p_cooldown_hours not between 0 and 8760 or p_max_key_time_hours not between 0 and 87600 then raise exception 'INVALID_REWARD_RULES'; end if;
  select coalesce(array_agg(distinct upper(trim(code))) filter(where trim(code)<>''),'{}'::text[]) into v_countries from unnest(coalesce(p_country_blocks,'{}'::text[])) codes(code);
  if exists(select 1 from unnest(v_countries) code where code !~ '^[A-Z]{2}$') then raise exception 'INVALID_COUNTRY_BLOCK'; end if;
  select coalesce(array_agg(distinct script_id),'{}'::uuid[]) into v_scripts from unnest(coalesce(p_script_ids,'{}'::uuid[])) requested(script_id);
  if cardinality(v_scripts)>0 and (select count(*) from public.nova_scripts s where s.project_id=p_project_id and s.id=any(v_scripts) and s.deleted_at is null)<>cardinality(v_scripts) then raise exception 'INVALID_SCRIPT_SCOPE'; end if;
  if not exists(select 1 from public.nova_reward_gateways where project_id=p_project_id) then
    select p.owner_id into v_owner from public.nova_projects p where p.id=p_project_id;
    select coalesce((d.limits->>'rewardLinks')::integer,0) into v_limit from public.nova_profiles prof join public.nova_plan_definitions d on d.plan=prof.plan where prof.id=v_owner;
    select count(*) into v_count from public.nova_reward_gateways g join public.nova_projects p on p.id=g.project_id where p.owner_id=v_owner;
    if v_limit=0 or (v_limit<>-1 and v_count>=v_limit) then raise exception 'REWARD_LINK_LIMIT_REACHED'; end if;
  end if;
  insert into public.nova_reward_gateways(project_id,slug,enabled,title,brand_label,logo_url,background_url,accent_color,background_shade,key_duration_hours,max_keys_per_visitor,cooldown_hours,max_key_time_hours,allow_extensions,block_bypass_attempts,allow_reset,country_blocks,script_ids,created_by)
  values(p_project_id,'reward-'||substr(replace(gen_random_uuid()::text,'-',''),1,24),coalesce(p_enabled,true),trim(p_title),trim(p_brand_label),nullif(trim(coalesce(p_logo_url,'')),''),nullif(trim(coalesce(p_background_url,'')),''),lower(p_accent_color),p_background_shade,p_key_duration_hours,p_max_keys_per_visitor,p_cooldown_hours,p_max_key_time_hours,p_allow_extensions,p_block_bypass_attempts,p_allow_reset,v_countries,v_scripts,auth.uid())
  on conflict(project_id) do update set enabled=excluded.enabled,title=excluded.title,brand_label=excluded.brand_label,logo_url=excluded.logo_url,background_url=excluded.background_url,accent_color=excluded.accent_color,background_shade=excluded.background_shade,key_duration_hours=excluded.key_duration_hours,max_keys_per_visitor=excluded.max_keys_per_visitor,cooldown_hours=excluded.cooldown_hours,max_key_time_hours=excluded.max_key_time_hours,allow_extensions=excluded.allow_extensions,block_bypass_attempts=excluded.block_bypass_attempts,allow_reset=excluded.allow_reset,country_blocks=excluded.country_blocks,script_ids=excluded.script_ids
  returning * into v_gateway;
  perform private.nova_record_audit(auth.uid(),'REWARD_GATEWAY_SAVED','reward_gateway',v_gateway.id,jsonb_build_object('project_id',p_project_id));
  return query select v_gateway.id,v_gateway.slug,v_gateway.updated_at;
end; $$;

create or replace function public.nova_list_reward_steps(p_gateway_id uuid)
returns table(id uuid,step_position integer,name text,provider text,provider_url text,credential_configured boolean,enabled boolean,updated_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public,private
as $$
declare v_project uuid;
begin
  select g.project_id into v_project from public.nova_reward_gateways g where g.id=p_gateway_id;
  if not found then raise exception 'REWARD_GATEWAY_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project,array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query select s.id,s.position,s.name,s.provider,s.provider_url,s.credential_ciphertext is not null,s.enabled,s.updated_at from public.nova_reward_steps s where s.gateway_id=p_gateway_id order by s.position;
end; $$;

create or replace function public.nova_service_save_reward_step(
  p_actor_id uuid,p_gateway_id uuid,p_step_id uuid,p_position integer,p_name text,p_provider text,p_provider_url text,
  p_credential_ciphertext text,p_callback_secret_hash_hex text,p_enabled boolean
)
returns table(id uuid,step_position integer,updated_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_project uuid; v_step public.nova_reward_steps; v_provider text:=upper(trim(coalesce(p_provider,''))); v_callback_hash bytea;
begin
  select g.project_id into v_project from public.nova_reward_gateways g where g.id=p_gateway_id;
  if not found then raise exception 'REWARD_GATEWAY_NOT_FOUND'; end if;
  if private.nova_project_role(v_project,p_actor_id) not in ('OWNER','ADMIN','DEVELOPER') then raise exception 'PROJECT_ACCESS_DENIED'; end if;
  if p_position not between 1 and 20 or char_length(trim(coalesce(p_name,''))) not between 2 and 80 or v_provider not in ('LINKVERTISE','WORKINK','LOOTLABS') or coalesce(p_provider_url,'') !~ '^https://' then raise exception 'INVALID_REWARD_STEP'; end if;
  if p_callback_secret_hash_hex is not null then begin v_callback_hash:=decode(p_callback_secret_hash_hex,'hex'); exception when others then raise exception 'INVALID_CALLBACK_SECRET'; end; if octet_length(v_callback_hash)<>32 then raise exception 'INVALID_CALLBACK_SECRET'; end if; end if;
  if p_step_id is null then
    insert into public.nova_reward_steps(gateway_id,position,name,provider,provider_url,credential_ciphertext,callback_secret_hash,enabled)
    values(p_gateway_id,p_position,trim(p_name),v_provider,trim(p_provider_url),p_credential_ciphertext,v_callback_hash,coalesce(p_enabled,true)) returning * into v_step;
  else
    update public.nova_reward_steps s set position=p_position,name=trim(p_name),provider=v_provider,provider_url=trim(p_provider_url),credential_ciphertext=coalesce(p_credential_ciphertext,s.credential_ciphertext),callback_secret_hash=coalesce(v_callback_hash,s.callback_secret_hash),enabled=coalesce(p_enabled,true)
    where s.id=p_step_id and s.gateway_id=p_gateway_id returning * into v_step;
    if not found then raise exception 'REWARD_STEP_NOT_FOUND'; end if;
  end if;
  perform private.nova_record_audit(p_actor_id,'REWARD_STEP_SAVED','reward_step',v_step.id,jsonb_build_object('gateway_id',p_gateway_id,'provider',v_provider));
  return query select v_step.id,v_step.position,v_step.updated_at;
end; $$;

create or replace function public.nova_service_delete_reward_step(p_actor_id uuid,p_step_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public,private
as $$
declare v_project uuid;
begin
  select g.project_id into v_project from public.nova_reward_steps s join public.nova_reward_gateways g on g.id=s.gateway_id where s.id=p_step_id;
  if not found then raise exception 'REWARD_STEP_NOT_FOUND'; end if;
  if private.nova_project_role(v_project,p_actor_id) not in ('OWNER','ADMIN','DEVELOPER') then raise exception 'PROJECT_ACCESS_DENIED'; end if;
  delete from public.nova_reward_steps where id=p_step_id;
  perform private.nova_record_audit(p_actor_id,'REWARD_STEP_DELETED','reward_step',p_step_id,'{}'::jsonb);
end; $$;

create or replace function public.nova_service_get_reward_public(p_slug text)
returns jsonb language sql stable security definer set search_path=pg_catalog,public
as $$
select jsonb_build_object(
  'gateway',jsonb_build_object('id',g.id,'slug',g.slug,'title',g.title,'brandLabel',g.brand_label,'logoUrl',g.logo_url,'backgroundUrl',g.background_url,'accentColor',g.accent_color,'backgroundShade',g.background_shade,'keyDurationHours',g.key_duration_hours),
  'project',jsonb_build_object('name',p.name),
  'steps',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'position',s.position,'name',s.name,'provider',s.provider) order by s.position) from public.nova_reward_steps s where s.gateway_id=g.id and s.enabled),'[]'::jsonb)
) from public.nova_reward_gateways g join public.nova_projects p on p.id=g.project_id where g.slug=p_slug and g.enabled and p.enabled and p.deleted_at is null;
$$;

create or replace function public.nova_service_begin_reward_visit(p_slug text,p_browser_hash_hex text,p_ip_hash_hex text,p_user_agent_hash_hex text,p_country text)
returns table(visit_id uuid,gateway_id uuid,first_step_id uuid)
language plpgsql security definer set search_path=pg_catalog,public,extensions
as $$
declare v_gateway public.nova_reward_gateways; v_visit public.nova_reward_visits; v_browser bytea; v_ip bytea; v_ua bytea;
begin
  begin v_browser:=decode(p_browser_hash_hex,'hex'); v_ip:=decode(p_ip_hash_hex,'hex'); v_ua:=decode(p_user_agent_hash_hex,'hex'); exception when others then raise exception 'INVALID_VISITOR'; end;
  if octet_length(v_browser)<>32 or octet_length(v_ip)<>32 or octet_length(v_ua)<>32 then raise exception 'INVALID_VISITOR'; end if;
  select * into v_gateway from public.nova_reward_gateways g where g.slug=p_slug and g.enabled;
  if not found then raise exception 'REWARD_NOT_FOUND'; end if;
  if upper(coalesce(p_country,''))=any(v_gateway.country_blocks) then raise exception 'COUNTRY_BLOCKED'; end if;
  if exists(select 1 from public.nova_reward_visits v where v.gateway_id=v_gateway.id and v.browser_hash=v_browser and v.blocked_until>now()) then raise exception 'VISITOR_BLOCKED'; end if;
  insert into public.nova_reward_visits(gateway_id,browser_hash,ip_hash,user_agent_hash,country)
  values(v_gateway.id,v_browser,v_ip,v_ua,nullif(upper(trim(coalesce(p_country,''))),'')) returning * into v_visit;
  return query select v_visit.id,v_gateway.id,(select s.id from public.nova_reward_steps s where s.gateway_id=v_gateway.id and s.enabled order by s.position limit 1);
end; $$;

create or replace function public.nova_service_get_reward_step(p_visit_id uuid,p_step_id uuid)
returns table(provider text,provider_url text,credential_ciphertext text,callback_secret_hash_hex text,step_position integer)
language plpgsql stable security definer set search_path=pg_catalog,public
as $$
declare v_visit public.nova_reward_visits;
begin
  select * into v_visit from public.nova_reward_visits where id=p_visit_id and status='ACTIVE' and expires_at>now();
  if not found then raise exception 'REWARD_VISIT_INVALID'; end if;
  return query select s.provider,s.provider_url,s.credential_ciphertext,case when s.callback_secret_hash is null then null else encode(s.callback_secret_hash,'hex') end,s.position from public.nova_reward_steps s where s.id=p_step_id and s.gateway_id=v_visit.gateway_id and s.enabled;
  if not found then raise exception 'REWARD_STEP_NOT_FOUND'; end if;
end; $$;

create or replace function public.nova_service_complete_reward_step(p_visit_id uuid,p_step_id uuid,p_provider_reference_hash_hex text)
returns table(next_step_id uuid,all_complete boolean)
language plpgsql security definer set search_path=pg_catalog,public,extensions
as $$
declare v_visit public.nova_reward_visits; v_step public.nova_reward_steps; v_ref bytea; v_next uuid; v_missing integer;
begin
  begin v_ref:=decode(p_provider_reference_hash_hex,'hex'); exception when others then raise exception 'INVALID_PROVIDER_REFERENCE'; end;
  if octet_length(v_ref)<>32 then raise exception 'INVALID_PROVIDER_REFERENCE'; end if;
  select * into v_visit from public.nova_reward_visits where id=p_visit_id and status='ACTIVE' and expires_at>now() for update;
  if not found then raise exception 'REWARD_VISIT_INVALID'; end if;
  select * into v_step from public.nova_reward_steps where id=p_step_id and gateway_id=v_visit.gateway_id and enabled;
  if not found then raise exception 'REWARD_STEP_NOT_FOUND'; end if;
  if exists(select 1 from public.nova_reward_steps prior where prior.gateway_id=v_visit.gateway_id and prior.enabled and prior.position<v_step.position and not exists(select 1 from public.nova_reward_completions c where c.visit_id=v_visit.id and c.step_id=prior.id)) then raise exception 'REWARD_STEPS_OUT_OF_ORDER'; end if;
  insert into public.nova_reward_completions(visit_id,step_id,provider_reference_hash) values(v_visit.id,v_step.id,v_ref) on conflict(visit_id,step_id) do nothing;
  select s.id into v_next from public.nova_reward_steps s where s.gateway_id=v_visit.gateway_id and s.enabled and s.position>v_step.position and not exists(select 1 from public.nova_reward_completions c where c.visit_id=v_visit.id and c.step_id=s.id) order by s.position limit 1;
  select count(*) into v_missing from public.nova_reward_steps s where s.gateway_id=v_visit.gateway_id and s.enabled and not exists(select 1 from public.nova_reward_completions c where c.visit_id=v_visit.id and c.step_id=s.id);
  if v_missing=0 then update public.nova_reward_visits set status='COMPLETED',completed_at=now() where id=v_visit.id; end if;
  return query select v_next,v_missing=0;
end; $$;

create or replace function public.nova_service_issue_reward_key(p_visit_id uuid,p_key_ciphertext text)
returns table(license_key_id uuid,script_key text,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_visit public.nova_reward_visits; v_gateway public.nova_reward_gateways; v_key text; v_row public.nova_script_license_keys; v_expiry timestamptz; v_recent integer;
begin
  select * into v_visit from public.nova_reward_visits where id=p_visit_id and status='COMPLETED' and expires_at>now() for update;
  if not found then raise exception 'REWARD_NOT_COMPLETED'; end if;
  select * into v_gateway from public.nova_reward_gateways where id=v_visit.gateway_id and enabled for update;
  if cardinality(v_gateway.script_ids)=0 then raise exception 'REWARD_SCRIPT_SCOPE_EMPTY'; end if;
  select count(*) into v_recent from public.nova_reward_issuances i where i.gateway_id=v_gateway.id and i.browser_hash=v_visit.browser_hash and i.issued_at>now()-(v_gateway.cooldown_hours*interval '1 hour');
  if v_gateway.cooldown_hours>0 and v_recent>0 then raise exception 'REWARD_COOLDOWN_ACTIVE'; end if;
  if (select count(*) from public.nova_reward_issuances i join public.nova_script_license_keys k on k.id=i.license_key_id where i.gateway_id=v_gateway.id and i.browser_hash=v_visit.browser_hash and k.enabled and not k.revoked and k.expires_at>now())>=v_gateway.max_keys_per_visitor then raise exception 'REWARD_KEY_LIMIT_REACHED'; end if;
  v_expiry:=now()+(v_gateway.key_duration_hours*interval '1 hour');
  if v_gateway.max_key_time_hours>0 then v_expiry:=least(v_expiry,now()+(v_gateway.max_key_time_hours*interval '1 hour')); end if;
  v_key:=private.nova_generate_script_license_secret();
  insert into public.nova_script_license_keys(project_id,key_prefix,secret_hash,expires_at,max_devices,note,created_by)
  values(v_gateway.project_id,substring(v_key from 1 for 21),extensions.digest(v_key,'sha256'),v_expiry,1,'Reward gateway temporary access',v_gateway.created_by) returning * into v_row;
  insert into public.nova_script_license_access(license_key_id,script_id) select v_row.id,script_id from unnest(v_gateway.script_ids) scoped(script_id);
  insert into public.nova_reward_issuances(gateway_id,visit_id,browser_hash,license_key_id,key_ciphertext,expires_at) values(v_gateway.id,v_visit.id,v_visit.browser_hash,v_row.id,p_key_ciphertext,v_expiry);
  update public.nova_reward_visits set status='ISSUED' where id=v_visit.id;
  return query select v_row.id,v_key,v_expiry;
end; $$;

revoke all on function public.nova_get_reward_gateway(uuid),public.nova_save_reward_gateway(uuid,boolean,text,text,text,text,text,integer,integer,integer,integer,integer,boolean,boolean,boolean,text[],uuid[]),public.nova_list_reward_steps(uuid) from public,anon;
grant execute on function public.nova_get_reward_gateway(uuid),public.nova_save_reward_gateway(uuid,boolean,text,text,text,text,text,integer,integer,integer,integer,integer,boolean,boolean,boolean,text[],uuid[]),public.nova_list_reward_steps(uuid) to authenticated;

revoke all on function public.nova_service_save_reward_step(uuid,uuid,uuid,integer,text,text,text,text,text,boolean),public.nova_service_delete_reward_step(uuid,uuid),public.nova_service_get_reward_public(text),public.nova_service_begin_reward_visit(text,text,text,text,text),public.nova_service_get_reward_step(uuid,uuid),public.nova_service_complete_reward_step(uuid,uuid,text),public.nova_service_issue_reward_key(uuid,text) from public,anon,authenticated;
grant execute on function public.nova_service_save_reward_step(uuid,uuid,uuid,integer,text,text,text,text,text,boolean),public.nova_service_delete_reward_step(uuid,uuid),public.nova_service_get_reward_public(text),public.nova_service_begin_reward_visit(text,text,text,text,text),public.nova_service_get_reward_step(uuid,uuid),public.nova_service_complete_reward_step(uuid,uuid,text),public.nova_service_issue_reward_key(uuid,text) to service_role;

commit;
