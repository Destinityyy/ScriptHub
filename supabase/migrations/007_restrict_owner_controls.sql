-- Restrict the most powerful admin controls to the Owner role only.
-- This does not delete or modify any user data.

begin;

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
      and rank = 'Owner'
  );
$$;

grant execute on function public.can_manage_site_config() to authenticated;

commit;
