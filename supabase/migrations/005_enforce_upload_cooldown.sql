-- Enforce the 3-hour upload cooldown in Supabase itself.
-- This prevents bypasses from forged client-side timestamps or direct API calls.

begin;

create or replace function public.can_current_user_upload()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = (select auth.uid())
      and (
        coalesce(p.rank, 'User') <> 'User'
        or u.created_at <= now() - interval '3 hours'
      )
  );
$$;

grant execute on function public.can_current_user_upload() to authenticated;

drop policy if exists "scripts_insert_own" on public.scripts;

create policy "scripts_insert_own" on public.scripts
  for insert
  to authenticated
  with check (
    public.current_username() = uploader
    and public.can_current_user_upload()
    and (coalesce(verified_script, false) = false or public.can_mark_verified_script())
  );

commit;
