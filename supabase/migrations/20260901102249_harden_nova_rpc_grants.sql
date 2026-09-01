begin;

-- SECURITY DEFINER functions receive EXECUTE for PUBLIC by default in Postgres.
-- Remove every public/anonymous grant first, then explicitly allow signed-in
-- callers only. Each RPC also performs its own auth/role checks.
revoke all on function public.nova_get_my_profile() from public, anon;
revoke all on function public.nova_get_my_entitlements() from public, anon;
revoke all on function public.nova_redeem_plan_activation_key(text, jsonb) from public, anon;
revoke all on function public.nova_admin_generate_plan_keys(public.nova_plan, integer, integer, integer, timestamptz, text) from public, anon;
revoke all on function public.nova_admin_list_plan_keys() from public, anon;

grant execute on function public.nova_get_my_profile() to authenticated;
grant execute on function public.nova_get_my_entitlements() to authenticated;
grant execute on function public.nova_redeem_plan_activation_key(text, jsonb) to authenticated;
grant execute on function public.nova_admin_generate_plan_keys(public.nova_plan, integer, integer, integer, timestamptz, text) to authenticated;
grant execute on function public.nova_admin_list_plan_keys() to authenticated;

commit;
