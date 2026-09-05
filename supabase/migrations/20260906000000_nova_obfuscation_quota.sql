-- RbxCrypt switch: per-tier manual obfuscation quotas + usage tracking.
-- Auto-obfuscation for scripts/loaders is unlimited; only the Obfuscate tab
-- consumes quota via nova-source `obfuscate` action.

-- 1. Add `obfuscations` to plan limits (FREE 5, BASIC 25, PREMIUM 100, PRO 500, ENTERPRISE unlimited).
update public.nova_plan_definitions set limits = limits || '{"obfuscations": 5}'::jsonb, updated_at = now() where plan = 'FREE';
update public.nova_plan_definitions set limits = limits || '{"obfuscations": 25}'::jsonb, updated_at = now() where plan = 'BASIC';
update public.nova_plan_definitions set limits = limits || '{"obfuscations": 100}'::jsonb, updated_at = now() where plan = 'PREMIUM';
update public.nova_plan_definitions set limits = limits || '{"obfuscations": 500}'::jsonb, updated_at = now() where plan = 'PRO';
update public.nova_plan_definitions set limits = limits || '{"obfuscations": -1}'::jsonb, updated_at = now() where plan = 'ENTERPRISE';

-- 2. Usage log: one row per manual Obfuscate-tab run.
create table if not exists public.nova_obfuscation_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.nova_profiles(id) on delete cascade,
  source_size integer not null default 0 check (source_size >= 0),
  created_at timestamptz not null default now()
);

create index if not exists nova_obfuscation_usage_user_time_idx on public.nova_obfuscation_usage (user_id, created_at desc);

alter table public.nova_obfuscation_usage enable row level security;
revoke all on public.nova_obfuscation_usage from anon, authenticated;

-- Service-role only: edge function reads/writes via supabaseAdmin.
-- Authenticated users get their counts through the `obfuscation-quota` action,
-- never by direct table access.

-- 3. Helper: quota snapshot for the caller (used by future RPC callers; the
-- edge function currently computes this directly so old clients keep working).
create or replace function public.nova_get_obfuscation_usage()
returns table (plan public.nova_plan, used bigint, "limit" integer, remaining integer)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_plan public.nova_plan;
  v_limit integer;
  v_used bigint;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  select p.plan into v_plan from public.nova_profiles p where p.id = v_user_id;
  if not found then
    raise exception 'Nova Auth profile not found';
  end if;
  select coalesce((d.limits ->> 'obfuscations')::integer, 5) into v_limit
  from public.nova_plan_definitions d where d.plan = v_plan;
  select count(*) into v_used from public.nova_obfuscation_usage u where u.user_id = v_user_id;
  return query select v_plan, v_used, v_limit,
    case when v_limit = -1 then -1 else greatest(0, v_limit - v_used::integer) end;
end;
$$;

revoke all on function public.nova_get_obfuscation_usage() from public;
grant execute on function public.nova_get_obfuscation_usage() to authenticated;
