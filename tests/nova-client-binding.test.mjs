import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const loader = await readFile(new URL('../supabase/functions/nova-loader/index.ts', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20260902000003_loader_client_binding.sql', import.meta.url), 'utf8');

test('challenge stores the caller fingerprint for later steps', () => {
  assert.match(migration, /ua_hash bytea check \(ua_hash is null or octet_length\(ua_hash\) = 32\)/);
  assert.match(migration, /p_ua_hash_hex text default null/);
  assert.match(migration, /ua_hash,game_id,expires_at/);
});

test('session exchange rejects a changed client without breaking headerless callers', () => {
  assert.match(migration, /if v_challenge\.ua_hash is not null and p_ua_hash_hex is not null then/);
  assert.match(migration, /raise exception 'SESSION_CLIENT_MISMATCH'/);
});

test('payload consume re-verifies the client before touching the artifact', () => {
  const consumeAt = migration.indexOf('function public.nova_consume_execution_session');
  const buildCheckAt = migration.indexOf("raise exception 'BUILD_NOT_AUTHORIZED'");
  const mismatchAt = migration.indexOf("raise exception 'SESSION_CLIENT_MISMATCH'", consumeAt);
  assert.ok(consumeAt > -1 && mismatchAt > consumeAt && mismatchAt < buildCheckAt);
  assert.match(migration, /select c\.ua_hash into v_ua from public\.nova_loader_challenges c where c\.id=v_session\.challenge_id/);
});

test('replaced RPC signatures are dropped and re-locked to the service role', () => {
  for (const sig of [
    'nova_exchange_loader_challenge(uuid, text, text)',
    'nova_consume_execution_session(uuid, text)',
    'nova_begin_loader_challenge(text, text, text, text, bigint, text)',
  ]) {
    assert.ok(migration.includes(`drop function if exists public.${sig};`), `missing drop: ${sig}`);
  }
  assert.match(migration, /grant execute on function public\.nova_exchange_loader_challenge\(uuid,text,text,text\),public\.nova_consume_execution_session\(uuid,text,text\),public\.nova_begin_loader_challenge\(text,text,text,text,bigint,text,text\) to service_role/);
});

test('failure telemetry resolves attribution without ever exposing it', () => {
  assert.match(migration, /create or replace function public\.nova_log_loader_failure/);
  assert.match(migration, /'FAILED', left\(coalesce\(p_reason, 'DELIVERY_FAILED'\), 200\)/);
  assert.match(migration, /grant execute on function public\.nova_log_loader_failure\(text,text,uuid,text\) to service_role/);
  assert.doesNotMatch(migration, /grant execute on function public\.nova_log_loader_failure.*to authenticated/);
});

test('loader threads the fingerprint through all three RPCs', () => {
  const count = (loader.match(/p_ua_hash_hex: uaHashHex/g) || []).length;
  assert.equal(count, 3);
  assert.match(loader, /req\.headers\.get\("user-agent"\)/);
  assert.match(loader, /await sha256Hex\(requestUserAgent\.trim\(\)\)/);
});

test('loader records failures best-effort without touching responses', () => {
  assert.match(loader, /await logDeliveryFailure\(ctx\.supabaseAdmin, req, url, parts, message\)/);
  assert.match(loader, /nova_log_loader_failure/);
  assert.match(loader, /Telemetr/);
  const logAt = loader.indexOf('await logDeliveryFailure');
  const respondAt = loader.indexOf('return errorResponse(error, status)');
  assert.ok(logAt > -1 && respondAt > logAt);
});
