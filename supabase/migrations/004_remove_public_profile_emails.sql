-- Remove email from the public profiles table so API scrapers cannot harvest it.
-- Existing auth users keep their email in Supabase Auth; this only strips the
-- public duplicate copy from profiles.

begin;

alter table public.profiles
  drop column if exists email;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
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

grant select (id, username, bio, rank, verified, avatar_url, join_date, join_date_display, last_username_change, followers, following, last_seen)
  on public.profiles to anon, authenticated;
grant insert (id, username, bio, avatar_url, join_date, join_date_display)
  on public.profiles to authenticated;
grant update (username, bio, avatar_url, discord_linked, discord_username, last_username_change, followers, following, last_seen)
  on public.profiles to authenticated;

commit;
