-- Lock down public API access after the profiles table data exposure.
-- Public keys are expected to be public. Sensitive data must be protected here.

begin;

alter table public.profiles
  add column if not exists last_seen timestamptz;

update public.owner_config
set config = jsonb_set(
  config,
  '{featureFlags,maintenanceMode}',
  coalesce(config #> '{featureFlags,maintenanceMode}', 'false'::jsonb),
  true
)
where id = 'default';

alter table public.profiles enable row level security;
alter table public.scripts enable row level security;
alter table public.comments enable row level security;
alter table public.executors enable row level security;
alter table public.reports enable row level security;
alter table public.audit_logs enable row level security;
alter table public.banned_users enable row level security;
alter table public.deleted_scripts enable row level security;
alter table public.owner_config enable row level security;
alter table public.notifications enable row level security;
alter table public.script_views enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'profiles', 'scripts', 'comments', 'executors', 'reports',
        'audit_logs', 'banned_users', 'deleted_scripts', 'owner_config',
        'notifications', 'script_views'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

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

create or replace function public.set_user_rank(target_username text, new_rank text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_manage_site_config() then
    raise exception 'insufficient_privilege';
  end if;

  if new_rank not in ('User', 'Trial Staff', 'Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner') then
    raise exception 'invalid_rank';
  end if;

  update public.profiles
  set rank = new_rank
  where username = target_username
    and id <> (select auth.uid());

  return found;
end;
$$;

create or replace function public.set_user_verified(target_username text, verified_value boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_moderate_users() then
    raise exception 'insufficient_privilege';
  end if;

  update public.profiles
  set verified = verified_value
  where username = target_username
    and id <> (select auth.uid());

  return found;
end;
$$;

create or replace function public.increment_script_view(p_script_id text, p_viewer_key text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_rows integer;
  allowed_viewer text;
begin
  allowed_viewer := coalesce(public.current_username(), 'guest:anonymous');

  if p_viewer_key <> 'guest:anonymous' and p_viewer_key <> allowed_viewer then
    raise exception 'invalid_viewer';
  end if;

  insert into public.script_views (script_id, viewer_key)
  values (p_script_id, p_viewer_key)
  on conflict do nothing;

  get diagnostics inserted_rows = row_count;

  if inserted_rows = 1 then
    update public.scripts
    set views = coalesce(views, 0) + 1
    where id = p_script_id;
    return true;
  end if;

  return false;
end;
$$;

create or replace function public.toggle_script_reaction(p_script_id text, p_reaction text)
returns public.scripts
language plpgsql
security definer
set search_path = public
as $$
declare
  actor text;
  updated_script public.scripts;
begin
  actor := public.current_username();
  if actor is null then
    raise exception 'authentication_required';
  end if;

  if p_reaction = 'like' then
    update public.scripts
    set
      dislikes = coalesce(dislikes, '[]'::jsonb) - actor,
      likes = case
        when coalesce(likes, '[]'::jsonb) ? actor then coalesce(likes, '[]'::jsonb) - actor
        else coalesce(likes, '[]'::jsonb) || to_jsonb(actor)
      end
    where id = p_script_id
    returning * into updated_script;
  elsif p_reaction = 'dislike' then
    update public.scripts
    set
      likes = coalesce(likes, '[]'::jsonb) - actor,
      dislikes = case
        when coalesce(dislikes, '[]'::jsonb) ? actor then coalesce(dislikes, '[]'::jsonb) - actor
        else coalesce(dislikes, '[]'::jsonb) || to_jsonb(actor)
      end
    where id = p_script_id
    returning * into updated_script;
  elsif p_reaction = 'favorite' then
    update public.scripts
    set favorites = case
      when coalesce(favorites, '[]'::jsonb) ? actor then coalesce(favorites, '[]'::jsonb) - actor
      else coalesce(favorites, '[]'::jsonb) || to_jsonb(actor)
    end
    where id = p_script_id
    returning * into updated_script;
  else
    raise exception 'invalid_reaction';
  end if;

  return updated_script;
end;
$$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from anon, authenticated;

grant usage on schema public to anon, authenticated;
grant usage, select on sequence public.executors_id_seq to anon, authenticated;

grant execute on function public.is_staff() to anon, authenticated;
grant execute on function public.can_moderate_users() to authenticated;
grant execute on function public.can_manage_site_config() to authenticated;
grant execute on function public.can_mark_verified_script() to authenticated;
grant execute on function public.current_username() to authenticated;
grant execute on function public.get_my_profile() to authenticated;
grant execute on function public.get_public_site_config() to anon, authenticated;
grant execute on function public.set_user_rank(text, text) to authenticated;
grant execute on function public.set_user_verified(text, boolean) to authenticated;
grant execute on function public.increment_script_view(text, text) to anon, authenticated;
grant execute on function public.toggle_script_reaction(text, text) to authenticated;

-- Profiles: public profile columns only. Email and Discord/internal fields are not selectable.
grant select (id, username, bio, rank, verified, avatar_url, join_date, join_date_display, last_username_change, followers, following, last_seen)
  on public.profiles to anon, authenticated;
grant insert (id, username, bio, avatar_url, join_date, join_date_display)
  on public.profiles to authenticated;
grant update (username, bio, avatar_url, discord_linked, discord_username, last_username_change, followers, following, last_seen)
  on public.profiles to authenticated;

create policy "profiles_public_read_safe_columns" on public.profiles
  for select
  to anon, authenticated
  using (true);

create policy "profiles_insert_own" on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own_non_privileged_columns" on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Scripts remain public content. Writes are owner/staff; low-risk counters/reactions are column-grant limited.
grant select (id, title, description, code, uploader, views, likes, dislikes, favorites, thumbnail_url,
  roblox_game_id, roblox_thumbnail_url, supported_games, key_system, key_link, script_type, game_name,
  verified_script, changelog, edited_at, edited_by, created_at)
  on public.scripts to anon, authenticated;
grant insert (id, title, description, code, uploader, views, likes, dislikes, favorites, thumbnail_url,
  roblox_game_id, roblox_thumbnail_url, supported_games, key_system, key_link, script_type, game_name,
  verified_script, changelog, edited_at, edited_by, created_at)
  on public.scripts to authenticated;
grant update (title, description, code, thumbnail_url, roblox_game_id, roblox_thumbnail_url, supported_games,
  key_system, key_link, script_type, game_name, verified_script, changelog, edited_at, edited_by)
  on public.scripts to authenticated;
grant delete on public.scripts to authenticated;

create policy "scripts_public_read" on public.scripts
  for select
  to anon, authenticated
  using (true);

create policy "scripts_insert_own" on public.scripts
  for insert
  to authenticated
  with check (
    public.current_username() = uploader
    and (coalesce(verified_script, false) = false or public.can_mark_verified_script())
  );

create policy "scripts_update_owner_or_staff" on public.scripts
  for update
  to authenticated
  using (public.current_username() = uploader or public.is_staff())
  with check (
    (public.current_username() = uploader or public.is_staff())
    and (coalesce(verified_script, false) = false or public.can_mark_verified_script() or public.is_staff())
  );

create policy "scripts_delete_owner_or_staff" on public.scripts
  for delete
  to authenticated
  using (public.current_username() = uploader or public.is_staff());

grant select (id, script_id, username, content, likes, dislikes, replies, created_at) on public.comments to anon, authenticated;
grant insert (id, script_id, username, content, likes, dislikes, replies, created_at) on public.comments to authenticated;
grant update (content, likes, dislikes, replies) on public.comments to authenticated;
grant delete on public.comments to authenticated;

create policy "comments_public_read" on public.comments for select to anon, authenticated using (true);
create policy "comments_insert_own" on public.comments for insert to authenticated with check (public.current_username() = username);
create policy "comments_update_own_or_staff" on public.comments for update to authenticated
  using (public.current_username() = username or public.is_staff())
  with check (public.current_username() = username or public.is_staff());
create policy "comments_delete_own_or_staff" on public.comments for delete to authenticated
  using (public.current_username() = username or public.is_staff());

grant select (id, name, status, version, unc, level, description, download_url, icon) on public.executors to anon, authenticated;
grant insert, update, delete on public.executors to authenticated;
create policy "executors_public_read" on public.executors for select to anon, authenticated using (true);
create policy "executors_staff_write" on public.executors for all to authenticated using (public.is_staff()) with check (public.is_staff());

grant select (id, script_id, script_title, reported_by, reason, status, created_at) on public.reports to authenticated;
grant insert (id, script_id, script_title, reported_by, reason, status, created_at) on public.reports to authenticated;
grant update (status) on public.reports to authenticated;
grant delete on public.reports to authenticated;
create policy "reports_staff_read" on public.reports for select to authenticated using (public.is_staff());
create policy "reports_insert_own" on public.reports for insert to authenticated with check (public.current_username() = reported_by);
create policy "reports_staff_update" on public.reports for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "reports_staff_delete" on public.reports for delete to authenticated using (public.is_staff());

grant select (id, action, target, actor, created_at) on public.audit_logs to authenticated;
grant insert (id, action, target, actor, created_at) on public.audit_logs to authenticated;
create policy "audit_logs_staff_read" on public.audit_logs for select to authenticated using (public.is_staff());
create policy "audit_logs_insert_self_or_staff" on public.audit_logs for insert to authenticated
  with check (public.current_username() = actor or public.is_staff());

grant select (username) on public.banned_users to anon, authenticated;
grant insert (username, reason, banned_by, created_at), update (reason, banned_by), delete on public.banned_users to authenticated;
create policy "banned_usernames_public_read" on public.banned_users for select to anon, authenticated using (true);
create policy "banned_staff_modify" on public.banned_users for all to authenticated using (public.can_moderate_users()) with check (public.can_moderate_users());

grant select (id, data, deleted_at, deleted_by, delete_reason) on public.deleted_scripts to authenticated;
grant insert (id, data, deleted_at, deleted_by, delete_reason), delete on public.deleted_scripts to authenticated;
create policy "deleted_scripts_staff_read" on public.deleted_scripts for select to authenticated using (public.is_staff());
create policy "deleted_scripts_staff_insert" on public.deleted_scripts for insert to authenticated with check (public.is_staff());
create policy "deleted_scripts_staff_delete" on public.deleted_scripts for delete to authenticated using (public.is_staff());

grant select (id, config) on public.owner_config to authenticated;
grant insert (id, config), update (config) on public.owner_config to authenticated;
create policy "owner_config_owner_read" on public.owner_config for select to authenticated using (public.can_manage_site_config());
create policy "owner_config_owner_insert" on public.owner_config for insert to authenticated with check (public.can_manage_site_config());
create policy "owner_config_owner_update" on public.owner_config for update to authenticated using (public.can_manage_site_config()) with check (public.can_manage_site_config());

grant select (id, username, type, sender, script_id, script_title, comment_content, reason, read, created_at) on public.notifications to authenticated;
grant insert (id, username, type, sender, script_id, script_title, comment_content, reason, read, created_at) on public.notifications to authenticated;
grant update (read) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;
create policy "notifications_read_own" on public.notifications for select to authenticated using (public.current_username() = username);
create policy "notifications_insert_authenticated_sender" on public.notifications for insert to authenticated
  with check (sender is null or public.current_username() = sender or public.is_staff());
create policy "notifications_update_own" on public.notifications for update to authenticated
  using (public.current_username() = username)
  with check (public.current_username() = username);
create policy "notifications_delete_own" on public.notifications for delete to authenticated using (public.current_username() = username);

grant select (script_id, viewer_key) on public.script_views to anon, authenticated;
grant insert (script_id, viewer_key), update (viewer_key) on public.script_views to anon, authenticated;
create policy "script_views_read_own_or_guest" on public.script_views
  for select
  to anon, authenticated
  using (viewer_key = 'guest:anonymous' or viewer_key = public.current_username());
create policy "script_views_insert_own_or_guest" on public.script_views
  for insert
  to anon, authenticated
  with check (viewer_key = 'guest:anonymous' or viewer_key = public.current_username());
create policy "script_views_update_own_or_guest" on public.script_views
  for update
  to anon, authenticated
  using (viewer_key = 'guest:anonymous' or viewer_key = public.current_username())
  with check (viewer_key = 'guest:anonymous' or viewer_key = public.current_username());

commit;
