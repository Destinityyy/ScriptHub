import { createClient, hasSupabaseConfig } from '../src/utils/supabase/client.js';
import { appUrl } from './config.js';

export const supabase = createClient();
export { hasSupabaseConfig };

export async function getNovaProfile() {
  const { data, error } = await supabase.rpc('nova_get_my_profile');
  if (error) throw error;
  return data;
}

export async function getNovaEntitlements() {
  const { data, error } = await supabase.rpc('nova_get_my_entitlements');
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

export async function signUp({ displayName, email, password }) {
  return supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      emailRedirectTo: appUrl('verify-email'),
    },
  });
}

export async function signIn({ email, password }) {
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signInWithDiscord() {
  return supabase.auth.signInWithOAuth({
    provider: 'discord',
    options: { redirectTo: appUrl('oauth/callback') },
  });
}

export async function linkDiscordIdentity() {
  return supabase.auth.linkIdentity({ provider: 'discord', options: { redirectTo: appUrl('oauth/callback') } });
}

export async function sendPasswordReset(email) {
  return supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl('reset-password') });
}

export async function updatePassword(password) {
  return supabase.auth.updateUser({ password });
}

export async function resendVerification(email) {
  return supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: appUrl('verify-email') } });
}

export async function updateProfilePreferences(values) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('You must be signed in.');
  const { error } = await supabase.from('nova_profiles').update(values).eq('id', user.id);
  if (error) throw error;
}

export async function redeemPlanKey(key) {
  const { data, error } = await supabase.rpc('nova_redeem_plan_activation_key', {
    p_activation_key: key,
    p_request_metadata: { source: 'novaauth-settings' },
  });
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

export async function listMyRedemptions() {
  const { data, error } = await supabase
    .from('nova_plan_redemptions')
    .select('id, plan, previous_plan, activated_at, expires_at')
    .order('activated_at', { ascending: false })
    .limit(8);
  if (error) throw error;
  return data || [];
}

export async function generatePlanKeys(input) {
  const { data, error } = await supabase.rpc('nova_admin_generate_plan_keys', {
    p_plan: input.plan,
    p_duration_days: input.durationDays,
    p_quantity: input.quantity,
    p_max_redemptions: input.maxRedemptions,
    p_key_expires_at: input.keyExpiresAt || null,
    p_note: input.note || null,
  });
  if (error) throw error;
  return data || [];
}

export async function listPlanKeys() {
  const { data, error } = await supabase.rpc('nova_admin_list_plan_keys');
  if (error) throw error;
  return data || [];
}

async function rpc(name, params = {}) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return data;
}

const row = value => Array.isArray(value) ? value[0] : value;

export async function listProjects() { return (await rpc('nova_list_projects')) || []; }
export async function getWorkspaceStats() { return row(await rpc('nova_get_workspace_stats')); }
export async function getProject(projectId) { return row(await rpc('nova_get_project', { p_project_id: projectId })); }
export async function createProject(name, description) { return row(await rpc('nova_create_project', { p_name: name, p_description: description || '' })); }
export async function updateProject(projectId, input) { return row(await rpc('nova_update_project', { p_project_id: projectId, p_name: input.name, p_description: input.description || '', p_enabled: input.enabled })); }
export async function deleteProject(projectId) { return rpc('nova_delete_project', { p_project_id: projectId }); }
export async function listProjectScripts(projectId) { return (await rpc('nova_list_project_scripts', { p_project_id: projectId })) || []; }
export async function getScript(scriptId) { return row(await rpc('nova_get_script', { p_script_id: scriptId })); }
export async function updateScript(scriptId, input) { return row(await rpc('nova_update_script', { p_script_id: scriptId, p_name: input.name, p_description: input.description || '', p_enabled: input.enabled, p_protection_profile: input.protectionProfile, p_licensing_mode: input.licensingMode, p_auto_protect: input.autoProtect, p_auto_publish: input.autoPublish })); }
export async function deleteScript(scriptId) { return rpc('nova_delete_script', { p_script_id: scriptId }); }
export async function listScriptVersions(scriptId) { return (await rpc('nova_list_script_versions', { p_script_id: scriptId })) || []; }
export async function listProjectScriptKeys(projectId) { return (await rpc('nova_list_project_script_keys', { p_project_id: projectId })) || []; }
export async function generateScriptKey(projectId, input) { return row(await rpc('nova_generate_script_key', { p_project_id: projectId, p_script_ids: input.scriptIds || [], p_duration_seconds: input.durationSeconds, p_max_devices: input.maxDevices, p_max_executions: input.maxExecutions, p_discord_id: input.discordId || null, p_note: input.note || '' })); }
export async function updateScriptKey(keyId, action, expiresAt = null) { return row(await rpc('nova_update_script_key', { p_key_id: keyId, p_action: action, p_expires_at: expiresAt })); }
export async function getScriptDelivery(scriptId) { return row(await rpc('nova_get_script_delivery', { p_script_id: scriptId })); }
export async function updateScriptDelivery(scriptId, input) { return row(await rpc('nova_update_script_delivery', { p_script_id: scriptId, p_enabled: input.enabled, p_require_key: input.requireKey, p_killswitch: input.killswitch, p_allowed_game_ids: input.allowedGameIds || [] })); }
export async function listScriptBuilds(scriptId) { return (await rpc('nova_list_script_builds', { p_script_id: scriptId })) || []; }
export async function publishBuild(buildId) { return row(await rpc('nova_publish_build', { p_build_id: buildId })); }
export async function revokeBuild(buildId) { return rpc('nova_revoke_build', { p_build_id: buildId }); }
export async function getProjectAnalytics(projectId) { return (await rpc('nova_get_project_analytics', { p_project_id: projectId })) || []; }
export async function getProjectWebhooks(projectId) { return row(await rpc('nova_get_project_webhooks', { p_project_id: projectId })); }
export async function updateProjectWebhooks(projectId, input) { return row(await rpc('nova_update_project_webhooks', { p_project_id: projectId, p_enabled: input.enabled, p_logs_webhook_url: input.logsUrl || null, p_alert_webhook_url: input.alertUrl || null })); }
export async function listProjectMembers(projectId) { return (await rpc('nova_list_project_members', { p_project_id: projectId })) || []; }
export async function inviteProjectMember(projectId, email, role) { return row(await rpc('nova_invite_project_member_by_email', { p_project_id: projectId, p_email: email, p_role: role })); }
export async function updateProjectMemberRole(projectId, userId, role) { return row(await rpc('nova_update_project_member_role', { p_project_id: projectId, p_user_id: userId, p_role: role })); }
export async function removeProjectMember(projectId, userId) { return rpc('nova_remove_project_member', { p_project_id: projectId, p_user_id: userId }); }
export async function getProjectLoader(projectId) { return row(await rpc('nova_get_project_loader', { p_project_id: projectId })); }
export async function updateProjectLoader(projectId, input) { return row(await rpc('nova_update_project_loader', { p_project_id: projectId, p_universal_script_id: input.universalScriptId || null, p_enabled: input.enabled, p_killswitch: input.killswitch })); }
export async function updateScriptRouting(scriptId, input) { return row(await rpc('nova_update_script_routing', { p_script_id: scriptId, p_game_id: input.gameId || null, p_is_universal: Boolean(input.isUniversal) })); }
export async function getRewardGateway(projectId) { return row(await rpc('nova_get_reward_gateway', { p_project_id: projectId })); }
export async function saveRewardGateway(projectId, input) { return row(await rpc('nova_save_reward_gateway', {
  p_project_id: projectId,
  p_enabled: input.enabled,
  p_title: input.title,
  p_brand_label: input.brandLabel,
  p_logo_url: input.logoUrl || null,
  p_background_url: input.backgroundUrl || null,
  p_accent_color: input.accentColor,
  p_background_shade: input.backgroundShade,
  p_key_duration_hours: input.keyDurationHours,
  p_max_keys_per_visitor: input.maxKeysPerVisitor,
  p_cooldown_hours: input.cooldownHours,
  p_max_key_time_hours: input.maxKeyTimeHours,
  p_allow_extensions: input.allowExtensions,
  p_block_bypass_attempts: input.blockBypassAttempts,
  p_allow_reset: input.allowReset,
  p_country_blocks: input.countryBlocks || [],
  p_script_ids: input.scriptIds || [],
})); }
export async function listRewardSteps(gatewayId) { return (await rpc('nova_list_reward_steps', { p_gateway_id: gatewayId })) || []; }
export async function rewardAdminOperation(input) {
  const { data, error } = await supabase.functions.invoke('nova-reward', { body: input });
  if (error) {
    let message = error.message || 'Reward operation failed.';
    try { const response = error.context?.clone ? error.context.clone() : error.context; const body = response ? await response.json() : null; if (body?.error) message = body.error; } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function sourceOperation(input) {
  const { data, error } = await supabase.functions.invoke('nova-source', { body: input });
  if (error) {
    let message = error.message || 'Source operation failed.';
    try {
      const response = error.context?.clone ? error.context.clone() : error.context;
      const body = response ? await response.json() : null;
      if (body?.error) message = body.error;
      if (body?.code) message = `${message} (${body.code})`;
    } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
