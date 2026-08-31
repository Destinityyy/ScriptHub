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
