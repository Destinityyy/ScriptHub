-- Helper functions used by the lock-down migration.
-- Safe to run multiple times. Does not delete any data.

begin;

alter table public.profiles
  add column if not exists last_seen timestamptz;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and rank in ('Trial Staff', 'Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner')
  );
$$;

create or replace function public.can_moderate_users()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and rank in ('Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner')
  );
$$;

create or replace function public.can_manage_site_config()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and rank in ('Developer', 'Co-Owner', 'Owner')
  );
$$;

create or replace function public.can_mark_verified_script()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and (verified = true or rank in ('Trial Staff', 'Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner'))
  );
$$;

create or replace function public.current_username()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select username from public.profiles where id = (select auth.uid());
$$;

create or replace function public.get_my_profile()
returns table (
  username text,
  bio text,
  rank text,
  verified boolean,
  avatar_url text,
  discord_linked boolean,
  discord_username text,
  join_date timestamptz,
  join_date_display text,
  last_username_change timestamptz,
  followers jsonb,
  following jsonb,
  last_seen timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.username,
    p.bio,
    p.rank,
    p.verified,
    p.avatar_url,
    p.discord_linked,
    p.discord_username,
    p.join_date,
  p.join_date_display,
  p.last_username_change,
  p.followers,
  p.following,
  p.last_seen
  from public.profiles p
  where p.id = (select auth.uid());
$$;

create or replace function public.get_public_site_config()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'featureFlags',
    coalesce(config->'featureFlags', '{}'::jsonb)
  )
  from public.owner_config
  where id = 'default';
$$;

grant execute on function public.is_staff() to anon, authenticated;
grant execute on function public.can_moderate_users() to authenticated;
grant execute on function public.can_manage_site_config() to authenticated;
grant execute on function public.can_mark_verified_script() to authenticated;
grant execute on function public.current_username() to authenticated;
grant execute on function public.get_my_profile() to authenticated;
grant execute on function public.get_public_site_config() to anon, authenticated;

commit;
