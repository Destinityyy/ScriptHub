-- Fix staff script editing: allow staff to upsert/edit scripts owned by other users.
-- Previously, the insert branch of upsert_script raised uploader_mismatch when a staff
-- member edited a script whose row was not found in the local lookup (race condition) or
-- when the on-conflict path was reached via an insert attempt.  The insert branch now also
-- permits staff users to proceed even when p_uploader != v_current_username.

begin;

drop function if exists public.upsert_script(
  text, text, text, text, text, integer, jsonb, jsonb, jsonb, text, text, text, jsonb, boolean, text, text, text, boolean, text, timestamptz, text, timestamptz
);

create function public.upsert_script(
  p_id text,
  p_title text,
  p_description text,
  p_code text,
  p_uploader text,
  p_views integer default 0,
  p_likes jsonb default '[]'::jsonb,
  p_dislikes jsonb default '[]'::jsonb,
  p_favorites jsonb default '[]'::jsonb,
  p_thumbnail_url text default null,
  p_roblox_game_id text default null,
  p_roblox_thumbnail_url text default null,
  p_supported_games jsonb default '[]'::jsonb,
  p_key_system boolean default false,
  p_key_link text default null,
  p_script_type text default 'Universal',
  p_game_name text default null,
  p_verified_script boolean default false,
  p_changelog text default null,
  p_edited_at timestamptz default null,
  p_edited_by text default null,
  p_created_at timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_username text;
  v_is_staff boolean;
  v_existing_script public.scripts;
  v_can_mark_verified boolean;
begin
  -- Get current user info
  select username into v_current_username
  from public.profiles
  where id = auth.uid();

  -- Check if user is staff
  v_is_staff := public.is_staff();

  -- Check if user can mark verified
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
    and (verified = true or rank in ('Trial Staff', 'Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner'))
  ) into v_can_mark_verified;

  -- Must be authenticated
  if v_current_username is null then
    raise exception 'authentication_required';
  end if;

  -- Check if this is an update (script already exists in DB)
  select * into v_existing_script
  from public.scripts
  where id = p_id;

  if v_existing_script is not null then
    -- Update path: owner or staff may edit
    if v_existing_script.uploader != v_current_username and not v_is_staff then
      raise exception 'permission_denied';
    end if;

    -- Verified-script badge permission check
    if coalesce(p_verified_script, false) = true and not v_can_mark_verified and not v_is_staff then
      raise exception 'cannot_mark_verified';
    end if;
  else
    -- Insert path: uploader must match current user, OR the actor is staff
    if p_uploader != v_current_username and not v_is_staff then
      raise exception 'uploader_mismatch';
    end if;

    -- Verified-script badge permission check
    if coalesce(p_verified_script, false) = true and not v_can_mark_verified then
      raise exception 'cannot_mark_verified';
    end if;
  end if;

  -- Perform upsert
  insert into public.scripts (
    id, title, description, code, uploader, views, likes, dislikes, favorites,
    thumbnail_url, roblox_game_id, roblox_thumbnail_url, supported_games,
    key_system, key_link, script_type, game_name, verified_script, changelog,
    edited_at, edited_by, created_at
  ) values (
    p_id, p_title, p_description, p_code, p_uploader, p_views, p_likes, p_dislikes, p_favorites,
    p_thumbnail_url, p_roblox_game_id, p_roblox_thumbnail_url, p_supported_games,
    p_key_system, p_key_link, p_script_type, p_game_name, p_verified_script, p_changelog,
    p_edited_at, p_edited_by, p_created_at
  )
  on conflict (id) do update set
    title = excluded.title,
    description = excluded.description,
    code = excluded.code,
    uploader = excluded.uploader,
    views = excluded.views,
    likes = excluded.likes,
    dislikes = excluded.dislikes,
    favorites = excluded.favorites,
    thumbnail_url = excluded.thumbnail_url,
    roblox_game_id = excluded.roblox_game_id,
    roblox_thumbnail_url = excluded.roblox_thumbnail_url,
    supported_games = excluded.supported_games,
    key_system = excluded.key_system,
    key_link = excluded.key_link,
    script_type = excluded.script_type,
    game_name = excluded.game_name,
    verified_script = excluded.verified_script,
    changelog = excluded.changelog,
    edited_at = excluded.edited_at,
    edited_by = excluded.edited_by,
    created_at = excluded.created_at;

end;
$$;

-- Grant execute on the updated function
grant execute on function public.upsert_script to authenticated;

commit;
