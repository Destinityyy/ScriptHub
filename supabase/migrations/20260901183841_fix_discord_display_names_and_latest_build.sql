begin;

create or replace function private.sync_nova_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_display_name text;
begin
  -- Discord supplies these fields under slightly different names depending on
  -- whether the account is being created or an identity is being linked.
  v_display_name := left(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'global_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'preferred_username'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    split_part(new.email, '@', 1),
    'Nova user'
  ), 64);

  insert into public.nova_profiles (id, display_name, email, email_verified, role)
  values (
    new.id,
    v_display_name,
    lower(new.email),
    new.email_confirmed_at is not null,
    case when lower(new.email) = 'tactu1232@gmail.com' then 'SUPER_ADMIN'::public.nova_user_role else 'USER'::public.nova_user_role end
  )
  on conflict (id) do update set
    email = excluded.email,
    email_verified = excluded.email_verified,
    display_name = case
      when public.nova_profiles.display_name is null
        or public.nova_profiles.display_name = ''
        or lower(public.nova_profiles.display_name) in ('discord', 'user', 'nova user')
      then excluded.display_name
      else public.nova_profiles.display_name
    end,
    role = case
      when excluded.email = 'tactu1232@gmail.com' then 'SUPER_ADMIN'::public.nova_user_role
      else public.nova_profiles.role
    end;

  return new;
end;
$$;

-- Repair accounts that were created before Discord metadata was handled.
update public.nova_profiles p
set display_name = left(coalesce(
  nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
  nullif(trim(u.raw_user_meta_data ->> 'global_name'), ''),
  nullif(trim(u.raw_user_meta_data ->> 'preferred_username'), ''),
  nullif(trim(u.raw_user_meta_data ->> 'username'), ''),
  split_part(u.email, '@', 1),
  p.display_name
), 64)
from auth.users u
where p.id = u.id
  and lower(p.display_name) in ('discord', 'user', 'nova user')
  and exists (
    select 1
    from auth.identities i
    where i.user_id = u.id and i.provider = 'discord'
  );

commit;
