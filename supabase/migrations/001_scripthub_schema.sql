-- ScriptHub shared database schema
-- Run in Supabase Dashboard → SQL Editor, or: npx supabase db push

-- Profiles (linked to Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  bio text default '',
  rank text default 'User' not null,
  verified boolean default false,
  avatar_url text,
  discord_linked boolean default false,
  discord_username text default '',
  join_date timestamptz default now() not null,
  join_date_display text,
  last_username_change timestamptz,
  followers jsonb default '[]'::jsonb,
  following jsonb default '[]'::jsonb,
  last_seen timestamptz,
  created_at timestamptz default now()
);

-- Scripts
create table if not exists public.scripts (
  id text primary key,
  title text not null,
  description text default '',
  code text default '',
  uploader text not null,
  views integer default 0,
  likes jsonb default '[]'::jsonb,
  dislikes jsonb default '[]'::jsonb,
  favorites jsonb default '[]'::jsonb,
  thumbnail_url text,
  roblox_game_id text,
  roblox_thumbnail_url text,
  supported_games jsonb default '[]'::jsonb,
  key_system boolean default false,
  key_link text,
  script_type text default 'Universal',
  game_name text,
  verified_script boolean default false,
  changelog text,
  edited_at timestamptz,
  edited_by text,
  created_at timestamptz default now()
);

-- Comments (replies stored as jsonb)
create table if not exists public.comments (
  id text primary key,
  script_id text not null references public.scripts(id) on delete cascade,
  username text not null,
  content text not null,
  likes jsonb default '[]'::jsonb,
  dislikes jsonb default '[]'::jsonb,
  replies jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

-- Executors
create table if not exists public.executors (
  id serial primary key,
  name text not null,
  status text default 'Updated',
  version text,
  unc text,
  level text,
  description text,
  download_url text,
  icon text
);

-- Reports
create table if not exists public.reports (
  id text primary key,
  script_id text,
  script_title text,
  reported_by text not null,
  reason text,
  status text default 'Pending',
  created_at timestamptz default now()
);

-- Audit logs
create table if not exists public.audit_logs (
  id text primary key,
  action text not null,
  target text,
  actor text,
  created_at timestamptz default now()
);

-- Banned users
create table if not exists public.banned_users (
  username text primary key,
  reason text default 'No reason provided',
  banned_by text,
  created_at timestamptz default now()
);

-- Deleted scripts archive
create table if not exists public.deleted_scripts (
  id text primary key,
  data jsonb not null,
  deleted_at timestamptz default now(),
  deleted_by text,
  delete_reason text
);

-- Owner / site config (single row)
create table if not exists public.owner_config (
  id text primary key default 'default',
  config jsonb not null
);

-- Notifications
create table if not exists public.notifications (
  id text primary key,
  username text not null,
  type text not null,
  sender text,
  script_id text,
  script_title text,
  comment_content text,
  reason text,
  read boolean default false,
  created_at timestamptz default now()
);

-- Script view tracking (one view per user per script)
create table if not exists public.script_views (
  script_id text not null,
  viewer_key text not null,
  primary key (script_id, viewer_key)
);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, username, bio, join_date_display)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'bio', 'Hello, I''m new here!'),
    to_char(now(), 'MM/DD/YYYY')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Seed executors
insert into public.executors (name, status, version, unc, level, description, download_url, icon)
select * from (values
  ('Solara', 'Updated', 'v1.89', '78%', 'Level 3', 'Solara is a lightweight Windows exploit. Features a sleek UI and rapid updates.', 'https://solara-executor.net', '⚡'),
  ('Wave', 'Testing', 'v2.0', '92%', 'Level 8', 'Wave is a premium Level 8 executor offering high compatibility.', 'https://getwave.gg', '🌊'),
  ('Celery', 'Patched', 'v0.9.1', '72%', 'Level 3', 'Celery is a fast and free exploit built with a clean design.', 'https://celery.gg', '🥬'),
  ('Delta', 'Updated', 'v6.1', '85%', 'Level 7', 'Delta is a popular cross-platform executor for both Mobile and Windows.', 'https://delta-executor.com', '🔺')
) as v(name, status, version, unc, level, description, download_url, icon)
where not exists (select 1 from public.executors limit 1);

-- Seed owner config
insert into public.owner_config (id, config)
values ('default', '{
  "featureFlags": {
    "directExecute": true,
    "userSignups": true,
    "commenting": true,
    "scriptUploading": true,
    "maintenanceMode": false,
    "discordVerification": false
  },
  "blacklists": { "words": ["badword1", "scamlink"], "ips": [] },
  "automod": {
    "enabled": true,
    "autoFilterSpam": true,
    "requireVerificationToPostHubs": false,
    "maxScriptsPerDay": 5
  },
  "discordMigrate": {
    "guildId": "123456789012345678",
    "roleMapping": {
      "Trial Staff": "", "Staff": "", "Head Admin": "",
      "Developer": "", "Co-Owner": "", "Owner": ""
    },
    "syncStatus": "Disconnected"
  }
}'::jsonb)
on conflict (id) do nothing;

-- Seed initial audit log
insert into public.audit_logs (id, action, target, actor)
values ('log-init', 'System Seed', 'Shared Supabase database initialized', 'System')
on conflict (id) do nothing;

-- RLS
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

-- Helper: check if current user is staff
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
    and rank in ('Trial Staff', 'Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner')
  );
$$;

-- Profiles policies
create policy "profiles_select" on public.profiles for select using (true);
create policy "profiles_insert" on public.profiles for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update
  to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "profiles_update_staff" on public.profiles for update
  to authenticated using (public.is_staff()) with check (public.is_staff());

-- Scripts policies
create policy "scripts_select" on public.scripts for select using (true);
create policy "scripts_insert" on public.scripts for insert to authenticated
  with check (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = uploader));
create policy "scripts_update" on public.scripts for update to authenticated
  using (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = uploader) or public.is_staff())
  with check (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = uploader) or public.is_staff());
create policy "scripts_delete" on public.scripts for delete to authenticated
  using (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = uploader) or public.is_staff());

-- Comments policies
create policy "comments_select" on public.comments for select using (true);
create policy "comments_insert" on public.comments for insert to authenticated
  with check (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = username));
create policy "comments_update" on public.comments for update to authenticated
  using (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = username) or public.is_staff())
  with check (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = username) or public.is_staff());
create policy "comments_delete" on public.comments for delete to authenticated
  using (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = username) or public.is_staff());

-- Public read tables
create policy "executors_select" on public.executors for select using (true);
create policy "executors_all_staff" on public.executors for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "reports_select" on public.reports for select to authenticated using (public.is_staff());
create policy "reports_insert" on public.reports for insert to authenticated
  with check (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = reported_by));
create policy "reports_update" on public.reports for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "audit_logs_select" on public.audit_logs for select to authenticated using (public.is_staff());
create policy "audit_logs_insert" on public.audit_logs for insert to authenticated
  with check (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = actor) or public.is_staff());

create policy "banned_select" on public.banned_users for select using (true);
create policy "banned_modify" on public.banned_users for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "deleted_select" on public.deleted_scripts for select to authenticated using (public.is_staff());
create policy "deleted_modify" on public.deleted_scripts for all to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "owner_config_select" on public.owner_config for select using (true);
create policy "owner_config_update" on public.owner_config for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "notifications_select" on public.notifications for select to authenticated
  using (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = username));
create policy "notifications_insert" on public.notifications for insert to authenticated
  with check (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = sender));
create policy "notifications_update" on public.notifications for update to authenticated
  using (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = username))
  with check (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = username));
create policy "notifications_delete" on public.notifications for delete to authenticated
  using (exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = username));

create policy "script_views_select" on public.script_views for select using (true);
create policy "script_views_insert" on public.script_views for insert with check (viewer_key = 'guest:anonymous' or (auth.uid() is not null and exists (select 1 from public.profiles where profiles.id = auth.uid() and profiles.username = viewer_key)));

-- Grant API access
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;
grant execute on function public.is_staff() to anon, authenticated;

-- After creating your owner account via Sign Up, promote it:
-- update public.profiles set rank = 'Owner', verified = true where username = 'destinity';
