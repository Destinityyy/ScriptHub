-- Repair migration: restores the exact privilege state stripped when the full
-- schema was replayed against the live database (002's broad revokes ran without
-- their matching restores), re-applies the Discord-aware profile trigger (v2),
-- and qualifies the two remaining ambiguous RETURNS TABLE functions.
--
-- Section 1 is generated: every GRANT/REVOKE privilege statement from every
-- migration, in original file order, so last-writer-wins matches intent.
-- Sections 2-3 re-apply single-object definitions idempotently.

begin;

-- ================= Section 1: privilege restoration =================
-- from 0015_supabase_helpers.sql
DO $$
BEGIN
  grant execute on function public.is_staff() to anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 0015_supabase_helpers.sql
DO $$
BEGIN
  grant execute on function public.can_moderate_users() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 0015_supabase_helpers.sql
DO $$
BEGIN
  grant execute on function public.can_manage_site_config() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 0015_supabase_helpers.sql
DO $$
BEGIN
  grant execute on function public.can_mark_verified_script() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 0015_supabase_helpers.sql
DO $$
BEGIN
  grant execute on function public.current_username() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 0015_supabase_helpers.sql
DO $$
BEGIN
  grant execute on function public.get_my_profile() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 0015_supabase_helpers.sql
DO $$
BEGIN
  grant execute on function public.get_public_site_config() to anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 001_scripthub_schema.sql
grant usage on schema public to anon, authenticated;

-- from 001_scripthub_schema.sql
grant all on all tables in schema public to anon, authenticated;

-- from 001_scripthub_schema.sql
grant all on all sequences in schema public to anon, authenticated;

-- from 001_scripthub_schema.sql
DO $$
BEGIN
  grant execute on function public.is_staff() to anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
revoke all on all tables in schema public from anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
revoke all on all sequences in schema public from anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
revoke execute on all functions in schema public from anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant usage on schema public to anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant usage, select on sequence public.executors_id_seq to anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.is_staff() to anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.can_moderate_users() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.can_manage_site_config() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.can_mark_verified_script() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.current_username() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.get_my_profile() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.get_public_site_config() to anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.set_user_rank(text, text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.set_user_verified(text, boolean) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.increment_script_view(text, text) to anon, authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
DO $$
BEGIN
  grant execute on function public.toggle_script_reaction(text, text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, username, bio, rank, verified, avatar_url, join_date, join_date_display, last_username_change, followers, following, last_seen)
  on public.profiles to anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (id, username, bio, avatar_url, join_date, join_date_display)
  on public.profiles to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant update (username, bio, avatar_url, discord_linked, discord_username, last_username_change, followers, following, last_seen)
  on public.profiles to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, title, description, code, uploader, views, likes, dislikes, favorites, thumbnail_url,
  roblox_game_id, roblox_thumbnail_url, supported_games, key_system, key_link, script_type, game_name,
  verified_script, changelog, edited_at, edited_by, created_at)
  on public.scripts to anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (id, title, description, code, uploader, views, likes, dislikes, favorites, thumbnail_url,
  roblox_game_id, roblox_thumbnail_url, supported_games, key_system, key_link, script_type, game_name,
  verified_script, changelog, edited_at, edited_by, created_at)
  on public.scripts to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant update (title, description, code, thumbnail_url, roblox_game_id, roblox_thumbnail_url, supported_games,
  key_system, key_link, script_type, game_name, verified_script, changelog, edited_at, edited_by)
  on public.scripts to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant delete on public.scripts to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, script_id, username, content, likes, dislikes, replies, created_at) on public.comments to anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (id, script_id, username, content, likes, dislikes, replies, created_at) on public.comments to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant update (content, likes, dislikes, replies) on public.comments to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant delete on public.comments to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, name, status, version, unc, level, description, download_url, icon) on public.executors to anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert, update, delete on public.executors to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, script_id, script_title, reported_by, reason, status, created_at) on public.reports to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (id, script_id, script_title, reported_by, reason, status, created_at) on public.reports to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant update (status) on public.reports to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant delete on public.reports to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, action, target, actor, created_at) on public.audit_logs to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (id, action, target, actor, created_at) on public.audit_logs to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (username) on public.banned_users to anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (username, reason, banned_by, created_at), update (reason, banned_by), delete on public.banned_users to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, data, deleted_at, deleted_by, delete_reason) on public.deleted_scripts to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (id, data, deleted_at, deleted_by, delete_reason), delete on public.deleted_scripts to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, config) on public.owner_config to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (id, config), update (config) on public.owner_config to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (id, username, type, sender, script_id, script_title, comment_content, reason, read, created_at) on public.notifications to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (id, username, type, sender, script_id, script_title, comment_content, reason, read, created_at) on public.notifications to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant update (read) on public.notifications to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant delete on public.notifications to authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant select (script_id, viewer_key) on public.script_views to anon, authenticated;

-- from 002_lock_down_rls_and_profiles.sql
grant insert (script_id, viewer_key), update (viewer_key) on public.script_views to anon, authenticated;

-- from 0031_follow_helpers.sql
DO $$
BEGIN
  grant execute on function public.toggle_follow(text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 003_fix_rls_policies.sql
DO $$
BEGIN
  grant execute on function public.upsert_script to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 004_remove_public_profile_emails.sql
grant select (id, username, bio, rank, verified, avatar_url, join_date, join_date_display, last_username_change, followers, following, last_seen)
  on public.profiles to anon, authenticated;

-- from 004_remove_public_profile_emails.sql
grant insert (id, username, bio, avatar_url, join_date, join_date_display)
  on public.profiles to authenticated;

-- from 004_remove_public_profile_emails.sql
grant update (username, bio, avatar_url, discord_linked, discord_username, last_username_change, followers, following, last_seen)
  on public.profiles to authenticated;

-- from 005_enforce_upload_cooldown.sql
DO $$
BEGIN
  grant execute on function public.can_current_user_upload() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 006_set_maintenance_mode_rpc.sql
DO $$
BEGIN
  grant execute on function public.set_maintenance_mode(boolean) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 007_restrict_owner_controls.sql
DO $$
BEGIN
  grant execute on function public.can_manage_site_config() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 008_fix_staff_script_edit.sql
DO $$
BEGIN
  grant execute on function public.upsert_script to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 009_add_profile_update_rpc.sql
DO $$
BEGIN
  grant execute on function public.update_my_profile(text, text, text, boolean, text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_plan_definitions from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_profiles from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_sessions from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_oauth_accounts from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_email_verifications from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_password_reset_tokens from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_plan_activation_keys from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_plan_redemptions from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
revoke all on public.nova_audit_logs from anon, authenticated;

-- from 20260831195235_nova_auth_foundation.sql
grant select on public.nova_plan_definitions to authenticated;

-- from 20260831195235_nova_auth_foundation.sql
grant select, update (display_name, theme_preference) on public.nova_profiles to authenticated;

-- from 20260831195235_nova_auth_foundation.sql
grant select on public.nova_sessions, public.nova_oauth_accounts, public.nova_email_verifications, public.nova_password_reset_tokens, public.nova_plan_redemptions to authenticated;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function private.nova_touch_updated_at() from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function private.sync_nova_profile_from_auth() from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function private.nova_is_super_admin(uuid) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function private.nova_record_audit(uuid, text, text, uuid, jsonb) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function private.nova_generate_activation_secret(public.nova_plan) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function public.nova_get_my_profile() from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function public.nova_get_my_entitlements() from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function public.nova_redeem_plan_activation_key(text, jsonb) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function public.nova_admin_generate_plan_keys(public.nova_plan, integer, integer, integer, timestamptz, text) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  revoke all on function public.nova_admin_list_plan_keys() from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  grant execute on function public.nova_get_my_profile() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  grant execute on function public.nova_get_my_entitlements() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  grant execute on function public.nova_redeem_plan_activation_key(text, jsonb) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  grant execute on function public.nova_admin_generate_plan_keys(public.nova_plan, integer, integer, integer, timestamptz, text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260831195235_nova_auth_foundation.sql
DO $$
BEGIN
  grant execute on function public.nova_admin_list_plan_keys() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  revoke all on function public.nova_get_my_profile() from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  revoke all on function public.nova_get_my_entitlements() from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  revoke all on function public.nova_redeem_plan_activation_key(text, jsonb) from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  revoke all on function public.nova_admin_generate_plan_keys(public.nova_plan, integer, integer, integer, timestamptz, text) from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  revoke all on function public.nova_admin_list_plan_keys() from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  grant execute on function public.nova_get_my_profile() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  grant execute on function public.nova_get_my_entitlements() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  grant execute on function public.nova_redeem_plan_activation_key(text, jsonb) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  grant execute on function public.nova_admin_generate_plan_keys(public.nova_plan, integer, integer, integer, timestamptz, text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901102249_harden_nova_rpc_grants.sql
DO $$
BEGIN
  grant execute on function public.nova_admin_list_plan_keys() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901103007_nova_projects_scripts_keys.sql
revoke all on public.nova_projects, public.nova_project_members, public.nova_scripts, public.nova_script_versions, public.nova_script_license_keys, public.nova_script_license_access from anon, authenticated;

-- from 20260901103007_nova_projects_scripts_keys.sql
DO $$
BEGIN
  revoke all on function private.nova_project_role(uuid, uuid) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901103007_nova_projects_scripts_keys.sql
DO $$
BEGIN
  revoke all on function public.nova_create_project(text, text) from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901103007_nova_projects_scripts_keys.sql
DO $$
BEGIN
  revoke all on function public.nova_list_projects() from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901103007_nova_projects_scripts_keys.sql
DO $$
BEGIN
  grant execute on function public.nova_create_project(text, text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901103007_nova_projects_scripts_keys.sql
DO $$
BEGIN
  grant execute on function public.nova_list_projects() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901104553_nova_project_operations.sql
DO $$
BEGIN
  revoke all on function private.nova_require_project_role(uuid, public.nova_project_role[]) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901104553_nova_project_operations.sql
DO $$
BEGIN
  revoke all on function private.nova_project_owner(uuid) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901104553_nova_project_operations.sql
DO $$
BEGIN
  revoke all on function private.nova_project_plan_limits(uuid) from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901104553_nova_project_operations.sql
DO $$
BEGIN
  revoke all on function private.nova_generate_script_license_secret() from public;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901104553_nova_project_operations.sql
DO $$
BEGIN
  revoke all on function public.nova_get_project(uuid), public.nova_update_project(uuid,text,text,boolean), public.nova_delete_project(uuid), public.nova_list_project_scripts(uuid), public.nova_get_script(uuid), public.nova_create_script(uuid,text,text,public.nova_protection_profile,public.nova_licensing_mode), public.nova_update_script(uuid,text,text,boolean,public.nova_protection_profile,public.nova_licensing_mode,boolean,boolean), public.nova_delete_script(uuid), public.nova_create_script_version(uuid,text,text,text,integer,uuid), public.nova_list_script_versions(uuid), public.nova_get_script_version_source(uuid,uuid), public.nova_list_project_script_keys(uuid), public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text), public.nova_update_script_key(uuid,text,timestamptz) from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901104553_nova_project_operations.sql
DO $$
BEGIN
  grant execute on function public.nova_get_project(uuid), public.nova_update_project(uuid,text,text,boolean), public.nova_delete_project(uuid), public.nova_list_project_scripts(uuid), public.nova_get_script(uuid), public.nova_create_script(uuid,text,text,public.nova_protection_profile,public.nova_licensing_mode), public.nova_update_script(uuid,text,text,boolean,public.nova_protection_profile,public.nova_licensing_mode,boolean,boolean), public.nova_delete_script(uuid), public.nova_create_script_version(uuid,text,text,text,integer,uuid), public.nova_list_script_versions(uuid), public.nova_get_script_version_source(uuid,uuid), public.nova_list_project_script_keys(uuid), public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text), public.nova_update_script_key(uuid,text,timestamptz) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901105818_nova_workspace_stats.sql
DO $$
BEGIN
  revoke all on function public.nova_get_workspace_stats() from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901105818_nova_workspace_stats.sql
DO $$
BEGIN
  grant execute on function public.nova_get_workspace_stats() to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901112745_nova_qualify_script_version_ids.sql
DO $$
BEGIN
  revoke all on function public.nova_create_script(uuid,text,text,public.nova_protection_profile,public.nova_licensing_mode), public.nova_create_script_version(uuid,text,text,text,integer,uuid) from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901112745_nova_qualify_script_version_ids.sql
DO $$
BEGIN
  grant execute on function public.nova_create_script(uuid,text,text,public.nova_protection_profile,public.nova_licensing_mode), public.nova_create_script_version(uuid,text,text,text,integer,uuid) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901113009_nova_qualify_script_key_ids.sql
DO $$
BEGIN
  revoke all on function public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text), public.nova_update_script_key(uuid,text,timestamptz) from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901113009_nova_qualify_script_key_ids.sql
DO $$
BEGIN
  grant execute on function public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text), public.nova_update_script_key(uuid,text,timestamptz) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901114127_nova_delivery_loader_analytics.sql
revoke all on public.nova_loader_devices, public.nova_loader_events from anon, authenticated;

-- from 20260901114127_nova_delivery_loader_analytics.sql
DO $$
BEGIN
  revoke all on function public.nova_get_script_delivery(uuid), public.nova_update_script_delivery(uuid,boolean,boolean), public.nova_get_project_analytics(uuid), public.nova_validate_loader_request(text,text,text,text) from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901114127_nova_delivery_loader_analytics.sql
DO $$
BEGIN
  grant execute on function public.nova_get_script_delivery(uuid), public.nova_update_script_delivery(uuid,boolean,boolean), public.nova_get_project_analytics(uuid) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901114127_nova_delivery_loader_analytics.sql
DO $$
BEGIN
  grant execute on function public.nova_validate_loader_request(text,text,text,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901122009_nova_secure_build_sessions.sql
revoke all on public.nova_builds, public.nova_loader_challenges, public.nova_execution_sessions from anon, authenticated;

-- from 20260901122009_nova_secure_build_sessions.sql
DO $$
BEGIN
  revoke all on function public.nova_list_script_builds(uuid),public.nova_record_protected_build(uuid,uuid,text,text,integer,jsonb,text,text,integer),public.nova_publish_build(uuid),public.nova_revoke_build(uuid),public.nova_begin_loader_challenge(text,text,text,bigint,text),public.nova_exchange_loader_challenge(uuid,text,text),public.nova_consume_execution_session(uuid,text) from public,anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901122009_nova_secure_build_sessions.sql
DO $$
BEGIN
  grant execute on function public.nova_list_script_builds(uuid),public.nova_publish_build(uuid),public.nova_revoke_build(uuid) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901122009_nova_secure_build_sessions.sql
DO $$
BEGIN
  grant execute on function public.nova_record_protected_build(uuid,uuid,text,text,integer,jsonb,text,text,integer) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901122009_nova_secure_build_sessions.sql
DO $$
BEGIN
  grant execute on function public.nova_begin_loader_challenge(text,text,text,bigint,text),public.nova_exchange_loader_challenge(uuid,text,text),public.nova_consume_execution_session(uuid,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901122832_nova_delivery_policy_controls.sql
DO $$
BEGIN
  revoke all on function public.nova_get_script_delivery(uuid),public.nova_update_script_delivery(uuid,boolean,boolean,boolean,bigint[]),public.nova_begin_loader_challenge(text,text,text,text,bigint,text) from public,anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901122832_nova_delivery_policy_controls.sql
DO $$
BEGIN
  grant execute on function public.nova_get_script_delivery(uuid),public.nova_update_script_delivery(uuid,boolean,boolean,boolean,bigint[]) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901122832_nova_delivery_policy_controls.sql
DO $$
BEGIN
  grant execute on function public.nova_begin_loader_challenge(text,text,text,text,bigint,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901123334_nova_lock_loader_service_rpcs.sql
DO $$
BEGIN
  revoke all on function public.nova_record_protected_build(uuid,uuid,text,text,integer,jsonb,text,text,integer) from public,anon,authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901123334_nova_lock_loader_service_rpcs.sql
DO $$
BEGIN
  revoke all on function public.nova_begin_loader_challenge(text,text,text,text,bigint,text) from public,anon,authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901123334_nova_lock_loader_service_rpcs.sql
DO $$
BEGIN
  revoke all on function public.nova_exchange_loader_challenge(uuid,text,text) from public,anon,authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901123334_nova_lock_loader_service_rpcs.sql
DO $$
BEGIN
  revoke all on function public.nova_consume_execution_session(uuid,text) from public,anon,authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901123334_nova_lock_loader_service_rpcs.sql
DO $$
BEGIN
  grant execute on function public.nova_record_protected_build(uuid,uuid,text,text,integer,jsonb,text,text,integer) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901123334_nova_lock_loader_service_rpcs.sql
DO $$
BEGIN
  grant execute on function public.nova_begin_loader_challenge(text,text,text,text,bigint,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901123334_nova_lock_loader_service_rpcs.sql
DO $$
BEGIN
  grant execute on function public.nova_exchange_loader_challenge(uuid,text,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901123334_nova_lock_loader_service_rpcs.sql
DO $$
BEGIN
  grant execute on function public.nova_consume_execution_session(uuid,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901124711_nova_fix_duration_math_and_expand_plans.sql
DO $$
BEGIN
  revoke all on function public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text) from public,anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901124711_nova_fix_duration_math_and_expand_plans.sql
DO $$
BEGIN
  grant execute on function public.nova_generate_script_key(uuid,uuid[],integer,integer,integer,text,text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901125042_nova_rewards_foundation.sql
revoke all on public.nova_reward_gateways,public.nova_reward_steps,public.nova_reward_visits,public.nova_reward_completions,public.nova_reward_issuances from anon,authenticated;

-- from 20260901125042_nova_rewards_foundation.sql
DO $$
BEGIN
  revoke all on function public.nova_get_reward_gateway(uuid),public.nova_save_reward_gateway(uuid,boolean,text,text,text,text,text,integer,integer,integer,integer,integer,boolean,boolean,boolean,text[],uuid[]),public.nova_list_reward_steps(uuid) from public,anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901125042_nova_rewards_foundation.sql
DO $$
BEGIN
  grant execute on function public.nova_get_reward_gateway(uuid),public.nova_save_reward_gateway(uuid,boolean,text,text,text,text,text,integer,integer,integer,integer,integer,boolean,boolean,boolean,text[],uuid[]),public.nova_list_reward_steps(uuid) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901125042_nova_rewards_foundation.sql
DO $$
BEGIN
  revoke all on function public.nova_service_save_reward_step(uuid,uuid,uuid,integer,text,text,text,text,text,boolean),public.nova_service_delete_reward_step(uuid,uuid),public.nova_service_get_reward_public(text),public.nova_service_begin_reward_visit(text,text,text,text,text),public.nova_service_get_reward_step(uuid,uuid),public.nova_service_complete_reward_step(uuid,uuid,text),public.nova_service_issue_reward_key(uuid,text) from public,anon,authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901125042_nova_rewards_foundation.sql
DO $$
BEGIN
  grant execute on function public.nova_service_save_reward_step(uuid,uuid,uuid,integer,text,text,text,text,text,boolean),public.nova_service_delete_reward_step(uuid,uuid),public.nova_service_get_reward_public(text),public.nova_service_begin_reward_visit(text,text,text,text,text),public.nova_service_get_reward_step(uuid,uuid),public.nova_service_complete_reward_step(uuid,uuid,text),public.nova_service_issue_reward_key(uuid,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901130526_nova_protected_build_service_actor.sql
DO $$
BEGIN
  revoke all on function public.nova_service_record_protected_build(uuid,uuid,uuid,text,text,integer,jsonb,text,text,integer) from public,anon,authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901130526_nova_protected_build_service_actor.sql
DO $$
BEGIN
  grant execute on function public.nova_service_record_protected_build(uuid,uuid,uuid,text,text,integer,jsonb,text,text,integer) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901131413_nova_reward_fk_indexes.sql
DO $$
BEGIN
  revoke all on function public.nova_service_extend_reward_key(uuid,text,text) from public,anon,authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901131413_nova_reward_fk_indexes.sql
DO $$
BEGIN
  grant execute on function public.nova_service_extend_reward_key(uuid,text,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901131630_nova_project_webhooks.sql
DO $$
BEGIN
  revoke all on function public.nova_get_project_webhooks(uuid),public.nova_update_project_webhooks(uuid,boolean,text,text) from public,anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901131630_nova_project_webhooks.sql
DO $$
BEGIN
  grant execute on function public.nova_get_project_webhooks(uuid),public.nova_update_project_webhooks(uuid,boolean,text,text) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901132327_nova_reward_plan_key_quota.sql
DO $$
BEGIN
  revoke all on function public.nova_service_issue_reward_key(uuid,text) from public,anon,authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901132327_nova_reward_plan_key_quota.sql
DO $$
BEGIN
  grant execute on function public.nova_service_issue_reward_key(uuid,text) to service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901132738_nova_fix_project_analytics_timestamp_math.sql
DO $$
BEGIN
  revoke all on function public.nova_get_project_analytics(uuid) from public, anon;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- from 20260901132738_nova_fix_project_analytics_timestamp_math.sql
DO $$
BEGIN
  grant execute on function public.nova_get_project_analytics(uuid) to authenticated;
EXCEPTION WHEN undefined_function THEN NULL;
END
$$;

-- ================= Section 2: Discord-aware profile trigger (v2) =================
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

drop trigger if exists on_nova_auth_user_changed on auth.users;
create trigger on_nova_auth_user_changed
  after insert or update of email, email_confirmed_at, raw_user_meta_data on auth.users
  for each row execute function private.sync_nova_profile_from_auth();;

-- ================= Section 3: qualify ambiguous OUT-param references =================
create or replace function public.nova_update_script(
  p_script_id uuid, p_name text, p_description text, p_enabled boolean,
  p_protection_profile public.nova_protection_profile, p_licensing_mode public.nova_licensing_mode,
  p_auto_protect boolean, p_auto_publish boolean
)
returns table (id uuid, project_id uuid, name text, description text, enabled boolean, protection_profile public.nova_protection_profile, licensing_mode public.nova_licensing_mode, auto_protect boolean, auto_publish boolean, updated_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_project_id uuid; v_features jsonb; v_script public.nova_scripts;
begin
  select s.project_id into v_project_id from public.nova_scripts as s where s.id=p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id);
  if char_length(trim(coalesce(p_name,''))) not between 2 and 100 then raise exception 'INVALID_SCRIPT_NAME'; end if;
  if char_length(coalesce(p_description,'')) > 2000 then raise exception 'INVALID_SCRIPT_DESCRIPTION'; end if;
  select d.features into v_features from public.nova_projects p join public.nova_profiles np on np.id=p.owner_id join public.nova_plan_definitions d on d.plan=np.plan where p.id=v_project_id;
  if not coalesce(v_features->'protectionProfiles','[]'::jsonb) ? p_protection_profile::text then raise exception 'PROTECTION_PROFILE_NOT_ENTITLED'; end if;
  if p_licensing_mode = 'KEYLESS' and not coalesce((v_features->>'keyless')::boolean,false) then raise exception 'KEYLESS_NOT_ENTITLED'; end if;
  update public.nova_scripts as s set name=trim(p_name),description=trim(coalesce(p_description,'')),enabled=coalesce(p_enabled,s.enabled),protection_profile=p_protection_profile,licensing_mode=p_licensing_mode,auto_protect=coalesce(p_auto_protect,false),auto_publish=coalesce(p_auto_publish,false)
  where s.id=p_script_id and s.deleted_at is null returning * into v_script;
  perform private.nova_record_audit(auth.uid(), case when v_script.enabled then 'SCRIPT_UPDATED' else 'SCRIPT_DISABLED' end, 'script',v_script.id,jsonb_build_object('name',v_script.name));
  return query select v_script.id,v_script.project_id,v_script.name,v_script.description,v_script.enabled,v_script.protection_profile,v_script.licensing_mode,v_script.auto_protect,v_script.auto_publish,v_script.updated_at;
end;
$$;

create or replace function public.nova_update_project(p_project_id uuid, p_name text, p_description text, p_enabled boolean)
returns table (id uuid, name text, slug text, description text, enabled boolean, updated_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare v_project public.nova_projects;
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  if char_length(trim(coalesce(p_name,''))) not between 2 and 80 then raise exception 'INVALID_PROJECT_NAME'; end if;
  if char_length(coalesce(p_description,'')) > 1000 then raise exception 'INVALID_PROJECT_DESCRIPTION'; end if;
  update public.nova_projects as p
  set name = trim(p_name), description = trim(coalesce(p_description,'')), enabled = coalesce(p_enabled, p.enabled)
  where p.id = p_project_id and p.deleted_at is null
  returning * into v_project;
  perform private.nova_record_audit(auth.uid(), case when v_project.enabled then 'PROJECT_UPDATED' else 'PROJECT_DISABLED' end, 'project', v_project.id, jsonb_build_object('name',v_project.name));
  return query select v_project.id, v_project.name, v_project.slug, v_project.description, v_project.enabled, v_project.updated_at;
end;
$$;

commit;
