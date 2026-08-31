-- Follow/unfollow helper to update both profiles safely under RLS.
-- This keeps existing data intact and only adds a small SECURITY DEFINER function.

begin;

create or replace function public.toggle_follow(target_username text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_username text;
  target_id uuid;
  actor_id uuid;
  is_following boolean;
begin
  actor_username := public.current_username();
  if actor_username is null then
    raise exception 'authentication_required';
  end if;

  if target_username is null or target_username = actor_username then
    raise exception 'invalid_target';
  end if;

  select id into target_id
  from public.profiles
  where username = target_username;

  select id into actor_id
  from public.profiles
  where username = actor_username;

  if target_id is null or actor_id is null then
    raise exception 'user_not_found';
  end if;

  select coalesce(followers, '[]'::jsonb) ? actor_username
    into is_following
  from public.profiles
  where id = target_id
  for update;

  update public.profiles
  set followers = case
    when is_following then coalesce(followers, '[]'::jsonb) - actor_username
    else coalesce(followers, '[]'::jsonb) || to_jsonb(actor_username)
  end
  where id = target_id;

  update public.profiles
  set following = case
    when is_following then coalesce(following, '[]'::jsonb) - target_username
    else coalesce(following, '[]'::jsonb) || to_jsonb(target_username)
  end
  where id = actor_id;

  return not is_following;
end;
$$;

grant execute on function public.toggle_follow(text) to authenticated;

commit;
