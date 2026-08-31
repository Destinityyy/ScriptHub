-- Nova Auth is deliberately isolated from the existing ScriptHub schema.
-- Credentials and authenticated sessions remain owned by Supabase Auth. Never copy
-- password hashes into public tables; auth.users is the sole credential store.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

do $$ begin
  create type public.nova_plan as enum ('FREE', 'BASIC', 'PREMIUM', 'PRO', 'ENTERPRISE');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.nova_user_role as enum ('USER', 'SUPER_ADMIN');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.nova_user_status as enum ('ACTIVE', 'SUSPENDED');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.nova_theme as enum ('LIGHT', 'DARK', 'SYSTEM');
exception when duplicate_object then null;
end $$;

create table if not exists public.nova_plan_definitions (
  plan public.nova_plan primary key,
  price_label text not null,
  features jsonb not null default '{}'::jsonb,
  limits jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.nova_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 64),
  email text not null unique,
  email_verified boolean not null default false,
  role public.nova_user_role not null default 'USER',
  status public.nova_user_status not null default 'ACTIVE',
  plan public.nova_plan not null default 'FREE',
  plan_activated_at timestamptz,
  plan_expires_at timestamptz,
  theme_preference public.nova_theme not null default 'SYSTEM',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (plan = 'FREE' or plan_activated_at is not null)
);

create table if not exists public.nova_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.nova_profiles(id) on delete cascade,
  auth_session_id uuid unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  invalidated_at timestamptz,
  user_agent text,
  ip_hash text
);

create table if not exists public.nova_oauth_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.nova_profiles(id) on delete cascade,
  provider text not null,
  provider_account_id text not null,
  provider_email text,
  connected_at timestamptz not null default now(),
  disconnected_at timestamptz,
  unique (provider, provider_account_id)
);

-- Supabase Auth keeps the actual verification and recovery secrets. These tables
-- are tracking records only and never contain plaintext or reusable tokens.
create table if not exists public.nova_email_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.nova_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  provider_reference text
);

create table if not exists public.nova_password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.nova_profiles(id) on delete cascade,
  requested_at timestamptz not null default now(),
  consumed_at timestamptz,
  provider_reference text
);

create table if not exists public.nova_plan_activation_keys (
  id uuid primary key default gen_random_uuid(),
  key_prefix text not null,
  secret_hash bytea not null unique,
  plan public.nova_plan not null check (plan <> 'FREE'),
  duration_days integer check (duration_days is null or duration_days between 1 and 36500),
  created_by uuid references public.nova_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  max_redemptions integer not null default 1 check (max_redemptions between 1 and 100000),
  redemption_count integer not null default 0 check (redemption_count >= 0 and redemption_count <= max_redemptions),
  disabled boolean not null default false,
  revoked boolean not null default false,
  note text check (char_length(note) <= 500)
);

create table if not exists public.nova_plan_redemptions (
  id uuid primary key default gen_random_uuid(),
  activation_key_id uuid not null references public.nova_plan_activation_keys(id) on delete restrict,
  user_id uuid not null references public.nova_profiles(id) on delete cascade,
  plan public.nova_plan not null,
  previous_plan public.nova_plan not null,
  activated_at timestamptz not null default now(),
  expires_at timestamptz,
  request_metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.nova_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.nova_profiles(id) on delete set null,
  action text not null,
  target_type text,
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists nova_sessions_user_id_idx on public.nova_sessions (user_id, created_at desc);
create index if not exists nova_oauth_accounts_user_id_idx on public.nova_oauth_accounts (user_id, connected_at desc);
create index if not exists nova_email_verifications_user_id_idx on public.nova_email_verifications (user_id, created_at desc);
create unique index if not exists nova_email_verifications_user_id_unique on public.nova_email_verifications (user_id);
create index if not exists nova_password_reset_tokens_user_id_idx on public.nova_password_reset_tokens (user_id, requested_at desc);
create index if not exists nova_activation_keys_created_by_idx on public.nova_plan_activation_keys (created_by, created_at desc);
create index if not exists nova_activation_keys_active_idx on public.nova_plan_activation_keys (expires_at)
  where disabled = false and revoked = false;
create index if not exists nova_plan_redemptions_user_id_idx on public.nova_plan_redemptions (user_id, activated_at desc);
create index if not exists nova_plan_redemptions_key_id_idx on public.nova_plan_redemptions (activation_key_id, activated_at desc);
create index if not exists nova_audit_logs_actor_action_time_idx on public.nova_audit_logs (actor_id, action, created_at desc);

insert into public.nova_plan_definitions (plan, price_label, features, limits)
values
  ('FREE', '$0', '{"api":false,"webhooks":false,"rewards":false,"keyless":false,"virtualization":false,"protectionProfiles":["LIGHT"]}', '{"projects":1,"scripts":1,"keys":25}') ,
  ('BASIC', '$15 / month', '{"api":true,"webhooks":true,"rewards":true,"keyless":false,"virtualization":false,"protectionProfiles":["LIGHT","BALANCED"]}', '{"projects":1,"scripts":2,"keys":200}') ,
  ('PREMIUM', '$25 / month', '{"api":true,"webhooks":true,"rewards":true,"keyless":true,"virtualization":true,"protectionProfiles":["LIGHT","BALANCED","STRONG","VIRTUALIZED"]}', '{"projects":3,"scripts":8,"keys":1000}') ,
  ('PRO', '$40 / month', '{"api":true,"webhooks":true,"rewards":true,"keyless":true,"virtualization":true,"advancedVM":true,"protectionProfiles":["LIGHT","BALANCED","STRONG","MAXIMUM","VIRTUALIZED","CUSTOM"]}', '{"projects":6,"scripts":18,"keys":10000}') ,
  ('ENTERPRISE', 'Custom', '{"api":true,"webhooks":true,"rewards":true,"keyless":true,"virtualization":true,"advancedVM":true,"protectionProfiles":["LIGHT","BALANCED","STRONG","MAXIMUM","VIRTUALIZED","CUSTOM"]}', '{"projects":-1,"scripts":-1,"keys":-1}')
on conflict (plan) do update set
  price_label = excluded.price_label,
  features = excluded.features,
  limits = excluded.limits,
  updated_at = now();

create or replace function private.nova_touch_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists nova_profiles_touch_updated_at on public.nova_profiles;
create trigger nova_profiles_touch_updated_at
  before update on public.nova_profiles
  for each row execute function private.nova_touch_updated_at();

-- The super administrator is granted only inside this trusted auth trigger. The
-- browser never supplies a role, and the role still requires a verified account
-- before privileged RPCs can be used.
create or replace function private.sync_nova_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.nova_profiles (id, display_name, email, email_verified, role)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)), 64),
    lower(new.email),
    new.email_confirmed_at is not null,
    case when lower(new.email) = 'tactu1232@gmail.com' then 'SUPER_ADMIN'::public.nova_user_role else 'USER'::public.nova_user_role end
  )
  on conflict (id) do update set
    email = excluded.email,
    email_verified = excluded.email_verified,
    display_name = case
      when public.nova_profiles.display_name is null or public.nova_profiles.display_name = '' then excluded.display_name
      else public.nova_profiles.display_name
    end,
    role = case
      when excluded.email = 'tactu1232@gmail.com' then 'SUPER_ADMIN'::public.nova_user_role
      else public.nova_profiles.role
    end;

  if new.email_confirmed_at is not null then
    insert into public.nova_email_verifications (user_id, verified_at, provider_reference)
    values (new.id, new.email_confirmed_at, 'supabase-auth')
    on conflict do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_nova_auth_user_changed on auth.users;
create trigger on_nova_auth_user_changed
  after insert or update of email, email_confirmed_at, raw_user_meta_data on auth.users
  for each row execute function private.sync_nova_profile_from_auth();

-- Backfill profiles for accounts created before Nova Auth was introduced.
insert into public.nova_profiles (id, display_name, email, email_verified, role)
select
  u.id,
  left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''), split_part(u.email, '@', 1)), 64),
  lower(u.email),
  u.email_confirmed_at is not null,
  case when lower(u.email) = 'tactu1232@gmail.com' then 'SUPER_ADMIN'::public.nova_user_role else 'USER'::public.nova_user_role end
from auth.users u
on conflict (id) do update set
  email = excluded.email,
  email_verified = excluded.email_verified,
  role = case when excluded.email = 'tactu1232@gmail.com' then 'SUPER_ADMIN'::public.nova_user_role else public.nova_profiles.role end;

create or replace function private.nova_is_super_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.nova_profiles
    where id = p_user_id
      and role = 'SUPER_ADMIN'::public.nova_user_role
      and status = 'ACTIVE'::public.nova_user_status
      and email_verified = true
  );
$$;

create or replace function private.nova_record_audit(
  p_actor_id uuid,
  p_action text,
  p_target_type text default null,
  p_target_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = pg_catalog, public
as $$
  insert into public.nova_audit_logs (actor_id, action, target_type, target_id, metadata)
  values (p_actor_id, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb));
$$;

create or replace function private.nova_generate_activation_secret(p_plan public.nova_plan)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_random text := upper(encode(extensions.gen_random_bytes(24), 'hex'));
  v_code text := case p_plan
    when 'BASIC' then 'BASIC'
    when 'PREMIUM' then 'PREM'
    when 'PRO' then 'PRO'
    when 'ENTERPRISE' then 'ENT'
    else 'FREE'
  end;
begin
  return format(
    'NOVA-%s-%s-%s-%s-%s-%s-%s',
    v_code,
    substring(v_random from 1 for 8),
    substring(v_random from 9 for 8),
    substring(v_random from 17 for 8),
    substring(v_random from 25 for 8),
    substring(v_random from 33 for 8),
    substring(v_random from 41 for 8)
  );
end;
$$;

create or replace function public.nova_get_my_profile()
returns public.nova_profiles
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.nova_profiles;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile from public.nova_profiles where id = v_user_id for update;
  if not found then
    raise exception 'Nova Auth profile not found';
  end if;

  if v_profile.plan <> 'FREE'::public.nova_plan
     and v_profile.plan_expires_at is not null
     and v_profile.plan_expires_at <= now() then
    update public.nova_profiles
      set plan = 'FREE'::public.nova_plan,
          plan_activated_at = null
      where id = v_user_id
      returning * into v_profile;
  end if;

  return v_profile;
end;
$$;

create or replace function public.nova_get_my_entitlements()
returns table (plan public.nova_plan, features jsonb, limits jsonb, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_profile public.nova_profiles;
begin
  v_profile := public.nova_get_my_profile();
  return query
    select d.plan, d.features, d.limits, v_profile.plan_expires_at
    from public.nova_plan_definitions d
    where d.plan = v_profile.plan;
end;
$$;

create or replace function public.nova_redeem_plan_activation_key(
  p_activation_key text,
  p_request_metadata jsonb default '{}'::jsonb
)
returns table (success boolean, code text, message text, plan public.nova_plan, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_normalized_key text;
  v_key public.nova_plan_activation_keys;
  v_profile public.nova_profiles;
  v_effective_previous_plan public.nova_plan;
  v_new_expiry timestamptz;
  v_base_expiry timestamptz;
  v_attempts integer;
begin
  if v_user_id is null then
    return query select false, 'AUTH_REQUIRED', 'Sign in before redeeming an activation key.', 'FREE'::public.nova_plan, null::timestamptz;
    return;
  end if;

  v_normalized_key := upper(regexp_replace(trim(coalesce(p_activation_key, '')), '\\s+', '', 'g'));
  if char_length(v_normalized_key) < 20 or char_length(v_normalized_key) > 160 then
    perform private.nova_record_audit(v_user_id, 'plan_redemption_failed', 'plan_activation_key', null, jsonb_build_object('reason', 'invalid_format'));
    return query select false, 'INVALID_KEY', 'That activation key is not valid.', 'FREE'::public.nova_plan, null::timestamptz;
    return;
  end if;

  select count(*) into v_attempts
  from public.nova_audit_logs
  where actor_id = v_user_id
    and action = 'plan_redemption_failed'
    and created_at > now() - interval '15 minutes';

  if v_attempts >= 5 then
    return query select false, 'RATE_LIMITED', 'Too many redemption attempts. Please wait and try again.', 'FREE'::public.nova_plan, null::timestamptz;
    return;
  end if;

  select * into v_key
  from public.nova_plan_activation_keys
  where secret_hash = extensions.digest(v_normalized_key, 'sha256')
  for update;

  if not found then
    perform private.nova_record_audit(v_user_id, 'plan_redemption_failed', 'plan_activation_key', null, jsonb_build_object('reason', 'not_found'));
    return query select false, 'INVALID_KEY', 'That activation key is not valid.', 'FREE'::public.nova_plan, null::timestamptz;
    return;
  end if;

  if v_key.disabled or v_key.revoked or (v_key.expires_at is not null and v_key.expires_at <= now()) or v_key.redemption_count >= v_key.max_redemptions then
    perform private.nova_record_audit(v_user_id, 'plan_redemption_failed', 'plan_activation_key', v_key.id, jsonb_build_object('reason', 'unavailable'));
    return query select false, 'KEY_UNAVAILABLE', 'That activation key cannot be redeemed.', 'FREE'::public.nova_plan, null::timestamptz;
    return;
  end if;

  select * into v_profile from public.nova_profiles where id = v_user_id for update;
  if not found or v_profile.status <> 'ACTIVE'::public.nova_user_status then
    return query select false, 'ACCOUNT_UNAVAILABLE', 'This account cannot redeem activation keys.', 'FREE'::public.nova_plan, null::timestamptz;
    return;
  end if;

  v_effective_previous_plan := case
    when v_profile.plan_expires_at is not null and v_profile.plan_expires_at <= now() then 'FREE'::public.nova_plan
    else v_profile.plan
  end;

  if v_key.duration_days is null then
    v_new_expiry := null;
  elsif v_effective_previous_plan = v_key.plan and v_profile.plan_expires_at > now() then
    v_base_expiry := v_profile.plan_expires_at;
    v_new_expiry := v_base_expiry + make_interval(days => v_key.duration_days);
  else
    v_new_expiry := now() + make_interval(days => v_key.duration_days);
  end if;

  update public.nova_profiles
    set plan = v_key.plan,
        plan_activated_at = now(),
        plan_expires_at = v_new_expiry
    where id = v_user_id;

  update public.nova_plan_activation_keys
    set redemption_count = redemption_count + 1
    where id = v_key.id;

  insert into public.nova_plan_redemptions (
    activation_key_id, user_id, plan, previous_plan, expires_at, request_metadata
  ) values (
    v_key.id, v_user_id, v_key.plan, v_effective_previous_plan, v_new_expiry,
    coalesce(p_request_metadata, '{}'::jsonb)
  );

  perform private.nova_record_audit(v_user_id, 'plan_redeemed', 'plan_activation_key', v_key.id, jsonb_build_object('plan', v_key.plan, 'expires_at', v_new_expiry));

  return query select true, 'REDEEMED', 'Activation key redeemed.', v_key.plan, v_new_expiry;
end;
$$;

create or replace function public.nova_admin_generate_plan_keys(
  p_plan public.nova_plan,
  p_duration_days integer,
  p_quantity integer,
  p_max_redemptions integer default 1,
  p_key_expires_at timestamptz default null,
  p_note text default null
)
returns table (id uuid, activation_key text, plan public.nova_plan, duration_days integer, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_secret text;
  v_id uuid;
  v_i integer;
begin
  if v_user_id is null or not private.nova_is_super_admin(v_user_id) then
    raise exception 'Not authorized';
  end if;
  if p_plan = 'FREE'::public.nova_plan then
    raise exception 'Activation keys cannot grant FREE';
  end if;
  if p_quantity not between 1 and 100 then
    raise exception 'Quantity must be between 1 and 100';
  end if;
  if p_duration_days is not null and p_duration_days not between 1 and 36500 then
    raise exception 'Duration must be between 1 and 36500 days';
  end if;
  if p_max_redemptions not between 1 and 100000 then
    raise exception 'Maximum redemptions must be between 1 and 100000';
  end if;
  if p_key_expires_at is not null and p_key_expires_at <= now() then
    raise exception 'Key expiry must be in the future';
  end if;

  for v_i in 1..p_quantity loop
    v_secret := private.nova_generate_activation_secret(p_plan);
    insert into public.nova_plan_activation_keys (
      key_prefix, secret_hash, plan, duration_days, created_by, expires_at, max_redemptions, note
    ) values (
      left(v_secret, 22), extensions.digest(v_secret, 'sha256'), p_plan, p_duration_days,
      v_user_id, p_key_expires_at, p_max_redemptions, nullif(trim(p_note), '')
    ) returning public.nova_plan_activation_keys.id into v_id;

    id := v_id;
    activation_key := v_secret;
    plan := p_plan;
    duration_days := p_duration_days;
    expires_at := p_key_expires_at;
    return next;
  end loop;

  perform private.nova_record_audit(v_user_id, 'plan_activation_keys_generated', 'plan_activation_key', null, jsonb_build_object('plan', p_plan, 'quantity', p_quantity, 'duration_days', p_duration_days));
end;
$$;

create or replace function public.nova_admin_list_plan_keys()
returns table (
  id uuid, key_prefix text, plan public.nova_plan, duration_days integer, created_at timestamptz,
  expires_at timestamptz, max_redemptions integer, redemption_count integer, disabled boolean, revoked boolean, note text
)
language sql
security definer
stable
set search_path = pg_catalog, public, private
as $$
  select k.id, k.key_prefix, k.plan, k.duration_days, k.created_at, k.expires_at,
    k.max_redemptions, k.redemption_count, k.disabled, k.revoked, k.note
  from public.nova_plan_activation_keys k
  where private.nova_is_super_admin(auth.uid())
  order by k.created_at desc;
$$;

alter table public.nova_plan_definitions enable row level security;
alter table public.nova_profiles enable row level security;
alter table public.nova_sessions enable row level security;
alter table public.nova_oauth_accounts enable row level security;
alter table public.nova_email_verifications enable row level security;
alter table public.nova_password_reset_tokens enable row level security;
alter table public.nova_plan_activation_keys enable row level security;
alter table public.nova_plan_redemptions enable row level security;
alter table public.nova_audit_logs enable row level security;

revoke all on public.nova_plan_definitions from anon, authenticated;
revoke all on public.nova_profiles from anon, authenticated;
revoke all on public.nova_sessions from anon, authenticated;
revoke all on public.nova_oauth_accounts from anon, authenticated;
revoke all on public.nova_email_verifications from anon, authenticated;
revoke all on public.nova_password_reset_tokens from anon, authenticated;
revoke all on public.nova_plan_activation_keys from anon, authenticated;
revoke all on public.nova_plan_redemptions from anon, authenticated;
revoke all on public.nova_audit_logs from anon, authenticated;

grant select on public.nova_plan_definitions to authenticated;
grant select, update (display_name, theme_preference) on public.nova_profiles to authenticated;
grant select on public.nova_sessions, public.nova_oauth_accounts, public.nova_email_verifications, public.nova_password_reset_tokens, public.nova_plan_redemptions to authenticated;

create policy nova_plan_definitions_read on public.nova_plan_definitions for select to authenticated using (true);
create policy nova_profiles_select_own on public.nova_profiles for select to authenticated using ((select auth.uid()) = id);
create policy nova_profiles_update_own_preferences on public.nova_profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
create policy nova_sessions_select_own on public.nova_sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy nova_oauth_accounts_select_own on public.nova_oauth_accounts for select to authenticated using ((select auth.uid()) = user_id);
create policy nova_email_verifications_select_own on public.nova_email_verifications for select to authenticated using ((select auth.uid()) = user_id);
create policy nova_password_reset_tokens_select_own on public.nova_password_reset_tokens for select to authenticated using ((select auth.uid()) = user_id);
create policy nova_plan_redemptions_select_own on public.nova_plan_redemptions for select to authenticated using ((select auth.uid()) = user_id);

revoke all on function private.nova_touch_updated_at() from public;
revoke all on function private.sync_nova_profile_from_auth() from public;
revoke all on function private.nova_is_super_admin(uuid) from public;
revoke all on function private.nova_record_audit(uuid, text, text, uuid, jsonb) from public;
revoke all on function private.nova_generate_activation_secret(public.nova_plan) from public;
revoke all on function public.nova_get_my_profile() from public;
revoke all on function public.nova_get_my_entitlements() from public;
revoke all on function public.nova_redeem_plan_activation_key(text, jsonb) from public;
revoke all on function public.nova_admin_generate_plan_keys(public.nova_plan, integer, integer, integer, timestamptz, text) from public;
revoke all on function public.nova_admin_list_plan_keys() from public;

grant execute on function public.nova_get_my_profile() to authenticated;
grant execute on function public.nova_get_my_entitlements() to authenticated;
grant execute on function public.nova_redeem_plan_activation_key(text, jsonb) to authenticated;
grant execute on function public.nova_admin_generate_plan_keys(public.nova_plan, integer, integer, integer, timestamptz, text) to authenticated;
grant execute on function public.nova_admin_list_plan_keys() to authenticated;
