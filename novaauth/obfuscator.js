// Nova Auth obfuscation — rbxcrypt.cc backed.
// All protection goes through https://rbxcrypt.cc/api/obfuscate with the
// workspace API key. There are no local presets, no compat dial, no toggles.
// Frontend calls the Supabase edge function (nova-source `obfuscate` action)
// so the key stays server-side and per-tier quotas can be enforced.
// This module is only a thin client + response normalizer.

export const OBFUSCATOR_VERSION = '4.0.0-rbxcrypt';
export const MAX_INPUT_BYTES = 1024 * 1024;

export const RBXCRYPT_API_URL = 'https://rbxcrypt.cc/api/obfuscate';
// Workspace key (server is source of truth via RBXCRYPT_API_KEY env).
// Kept here only as a fallback for signed-out direct calls.
export const RBXCRYPT_API_KEY = '13jdw071vxrimtou9m41mbz6sl';

// Deprecated stubs — kept so old imports don't crash during migration.
// The UI no longer exposes presets/passes/compat.
export const PASS_CATALOG = Object.freeze(['rbxcrypt-obfuscation']);
export const PRESETS = Object.freeze({
  rbxcrypt: { label: 'RbxCrypt', desc: 'Server-side obfuscation via rbxcrypt.cc.', options: {} },
});
export const DEFAULT_OPTIONS = Object.freeze({});
export const DEFAULT_COMPAT = 0;
export function compatLabel() { return 'RbxCrypt protection'; }
export function expandCompat(base) { return { ...(base || {}) }; }
export function presetOptions() { return {}; }
export function resolveOptions() { return {}; }
export function isPresetAvailable() { return true; }
export function createRng() { throw new Error('LOCAL_OBFUSCATOR_REMOVED'); }
export function cyrb53hex() { return ''; }
export function luraphNumberVariant() { return null; }
export function luraphStringVariant() { return null; }

function extractObfuscated(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const candidates = [
    payload.obfuscated,
    payload.obfuscatedCode,
    payload.obfuscated_code,
    payload.code,
    payload.result,
    payload.data,
    payload.output,
    payload.script,
  ];
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) return value;
  }
  // Some APIs nest: { data: { code } }
  if (payload.data && typeof payload.data === 'object') {
    return extractObfuscated(payload.data);
  }
  return null;
}

export async function obfuscateViaRbxCrypt(source, { apiKey = RBXCRYPT_API_KEY, signal } = {}) {
  if (typeof source !== 'string' || !source.trim()) throw new Error('SOURCE_REQUIRED');
  const byteLength = new TextEncoder().encode(source).byteLength;
  if (byteLength > MAX_INPUT_BYTES) throw new Error('PROTECTION_INPUT_LIMIT_EXCEEDED');
  let response;
  try {
    response = await fetch(RBXCRYPT_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: source, apiKey }),
      signal,
    });
  } catch (error) {
    throw new Error(`RBXCRYPT_REQUEST_FAILED: ${error.message || 'network error'}`);
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    const text = await response.text().catch(() => '');
    if (!response.ok) throw new Error(`RBXCRYPT_FAILED: HTTP ${response.status}`);
    if (text && text.trim()) return { source: text, manifest: { pipeline: 'rbxcrypt', raw: true } };
    throw new Error('RBXCRYPT_BAD_RESPONSE');
  }
  if (!response.ok) {
    const message = payload?.error || payload?.message || `HTTP ${response.status}`;
    throw new Error(`RBXCRYPT_FAILED: ${message}`);
  }
  if (payload?.error) throw new Error(`RBXCRYPT_FAILED: ${payload.error}`);
  const obfuscated = extractObfuscated(payload);
  if (!obfuscated) throw new Error('RBXCRYPT_BAD_RESPONSE: no obfuscated code in response');
  return {
    source: obfuscated,
    manifest: {
      pipeline: 'rbxcrypt',
      version: OBFUSCATOR_VERSION,
      inputBytes: byteLength,
      outputBytes: new TextEncoder().encode(obfuscated).byteLength,
      raw: payload,
    },
  };
}

// Back-compat: old code called `obfuscate(source, preset)` synchronously.
// Now it always goes through rbxcrypt (async). Throw a clear error if used
// synchronously so callers migrate to `obfuscateViaRbxCrypt` or the server.
export function obfuscate() {
  throw new Error('LOCAL_OBFUSCATOR_REMOVED: use obfuscateViaRbxCrypt() or the server obfuscate action');
}
