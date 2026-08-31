-- RPC to securely update user profile data
-- This avoids RLS issues with direct table updates while maintaining security
create or replace function public.update_my_profile(
  new_username text default null,
  new_bio text default null,
  new_avatar_url text default null,
  new_discord_linked boolean default null,
  new_discord_username text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid;
begin
  current_user_id := auth.uid();
  
  if current_user_id is null then
    raise exception 'authentication_required';
  end if;

  -- Update the profile
  update public.profiles
  set
    username = coalesce(new_username, username),
    bio = coalesce(new_bio, bio),
    avatar_url = coalesce(new_avatar_url, avatar_url),
    discord_linked = case when new_discord_linked is null then discord_linked else new_discord_linked end,
    discord_username = case when new_discord_username is null then discord_username else new_discord_username end,
    last_seen = now()
  where id = current_user_id;
end;
$$;

grant execute on function public.update_my_profile(text, text, text, boolean, text) to authenticated;
