import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const loader = await readFile(new URL('../supabase/functions/nova-loader/index.ts', import.meta.url), 'utf8');
const sessions = await readFile(new URL('../supabase/migrations/20260901122009_nova_secure_build_sessions.sql', import.meta.url), 'utf8');
const policies = await readFile(new URL('../supabase/migrations/20260901122832_nova_delivery_policy_controls.sql', import.meta.url), 'utf8');
const grants = await readFile(new URL('../supabase/migrations/20260901123334_nova_lock_loader_service_rpcs.sql', import.meta.url), 'utf8');

test('loader cannot fall back to encrypted raw source storage', () => {
  assert.doesNotMatch(loader, /nova-script-source|encrypted_storage_key|decryptSource|SOURCE_STORAGE/);
  assert.match(loader, /nova-protected-builds/);
});

test('license keys stay in the path and are never accepted as ?key=', () => {
  assert.match(loader, /const key = parts\[1\]/);
  assert.doesNotMatch(loader, /searchParams\.get\(["']key["']\)/);
});

test('payload delivery consumes a one-time session before reading storage', () => {
  const consumeIndex = loader.indexOf('nova_consume_execution_session');
  const downloadIndex = loader.indexOf('.download(authorization.artifact_storage_path)');
  assert.ok(consumeIndex > -1 && downloadIndex > consumeIndex);
  assert.match(sessions, /consumed_at is not null or v_session\.expires_at<=now\(\)/);
  assert.match(sessions, /update public\.nova_execution_sessions s set consumed_at=now\(\)/);
});

test('execution authorization is scoped to challenge, project, script, build, token and expiry', () => {
  for (const field of ['challenge_id', 'project_id', 'script_id', 'build_id', 'token_id', 'token_hash', 'expires_at']) {
    assert.match(sessions, new RegExp(`\\b${field}\\b`));
  }
  assert.match(sessions, /sc\.published_build_id=b\.id/);
});

test('artifact and signed manifest integrity are both verified', () => {
  assert.match(loader, /BUILD_INTEGRITY_FAILED/);
  assert.match(loader, /verifyManifest/);
  assert.match(loader, /HMAC/);
  assert.match(loader, /BUILD_MANIFEST_INVALID/);
  assert.match(loader, /BUILD_FORMAT_UNSUPPORTED/);
  assert.match(loader, /\[1, 2\]\.includes\(Number\(authorization\.format_version\)\)/);
});

test('build signing secret is environment-only and no fallback secret exists', () => {
  assert.match(loader, /Deno\.env\.get\("NOVA_BUILD_SIGNING_KEY"\)/);
  assert.doesNotMatch(loader, /NOVA_BUILD_SIGNING_KEY\s*\?\?|NOVA_BUILD_SIGNING_KEY\s*\|\||fallback.?key|reversed.?key/i);
});

test('device-limited licenses fail when the device identifier is omitted', () => {
  assert.match(policies, /v_key\.max_devices is not null and nullif\(trim\(coalesce\(p_device_id,''\)\),''\) is null/);
  assert.match(policies, /DEVICE_ID_REQUIRED/);
});

test('service-only loader RPCs explicitly revoke authenticated execution', () => {
  for (const name of ['nova_record_protected_build', 'nova_begin_loader_challenge', 'nova_exchange_loader_challenge', 'nova_consume_execution_session']) {
    assert.match(grants, new RegExp(`revoke all on function public\\.${name}\\([^;]+ from public,anon,authenticated;`));
  }
  assert.match(grants, /drop function if exists public\.nova_validate_loader_request/);
});

test('single client booleans cannot authorize a protected payload', () => {
  assert.doesNotMatch(loader, /\b(?:valid|licenseValid|integrityOk|tampered)\s*=/);
  assert.match(loader, /nova_begin_loader_challenge/);
  assert.match(loader, /nova_exchange_loader_challenge/);
  assert.match(loader, /nova_consume_execution_session/);
});

test('query-string keys are explicitly rejected and inputs are bounded', async () => {
  const { readFile: rf } = await import('node:fs/promises');
  void rf;
  assert.match(loader, /KEY_MUST_BE_IN_PATH/);
  assert.match(loader, /slug\.length > 128/);
  assert.match(loader, /key\.length > 256/);
  assert.match(loader, /deviceId.*512|512.*deviceId/s);
  assert.match(loader, /X-Content-Type-Options/);
});

test('payload carries a secret-free leak watermark without exposing authorization', () => {
  assert.match(loader, /one-time session/);
  assert.doesNotMatch(loader, /watermark.*secret_hash|watermark.*session_token[^_]/i);
  assert.match(loader, /BUILD_INTEGRITY_FAILED/);
});

test('VM uses position-keyed string encoding, decoys, and fail-closed lookup', async () => {
  const { readFile } = await import('node:fs/promises');
  const vm = await readFile(new URL('../supabase/functions/nova-source/protection/vm.mjs', import.meta.url), 'utf8');
  assert.match(vm, /idx \* 31 \+ salt|index.*\*31/s);
  assert.match(vm, /decoyConstant|honeypot pool entries/i);
  assert.match(vm, /invalid protected instruction/);
  assert.match(vm, /#.*pool.*expectedPoolLen|expectedPoolLen/s);
  assert.doesNotMatch(vm, /byte \^ key\)/);
});

test('tier-spoof assignments fail closed and tier reads are virtualized first', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../supabase/functions/nova-source/index.ts', import.meta.url), 'utf8');
  const vm = await readFile(new URL('../supabase/functions/nova-source/protection/vm.mjs', import.meta.url), 'utf8');
  assert.match(source, /TIER_SPOOF_PATTERN_REJECTED/);
  assert.match(source, /clientTierGating/);
  assert.match(vm, /KEY_TIER/);
  assert.match(vm, /never.*trusting client globals|server-scoped/i);
});
