import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Regression coverage for the incident where replaying the full schema against
// the live database stripped authenticated/anon privileges (002's broad revokes
// ran without their matching restores), downgraded the profile trigger, and two
// RETURNS TABLE functions kept ambiguous OUT-param references.
const fix = await readFile(
  new URL('../supabase/migrations/20260902000001_restore_access_and_ambiguity.sql', import.meta.url),
  'utf8'
);

test('fix migration restores the sign-in privilege chain', () => {
  for (const stmt of [
    'grant execute on function public.nova_get_my_profile() to authenticated',
    'grant execute on function public.nova_get_my_entitlements() to authenticated',
    'grant execute on function public.nova_list_projects() to authenticated',
    'grant execute on function public.nova_get_workspace_stats() to authenticated',
    'grant select on public.nova_sessions, public.nova_oauth_accounts',
    'grant select, update (display_name, theme_preference) on public.nova_profiles to authenticated',
  ]) {
    assert.ok(fix.includes(stmt), `missing: ${stmt}`);
  }
});

test('fix migration re-locks service-only loader RPCs to service_role', () => {
  assert.match(fix, /grant execute on function public\.nova_consume_execution_session\(uuid,text\) to service_role/);
  assert.match(fix, /revoke all on function public\.nova_consume_execution_session\(uuid,text\) from public,anon,authenticated/);
});

test('stale function signatures cannot abort privilege restoration', () => {
  assert.match(fix, /EXCEPTION WHEN undefined_function THEN NULL/);
});

test('fix migration restores the Discord-aware profile trigger', () => {
  assert.ok(fix.includes('preferred_username'), 'trigger v2 marker missing');
  assert.ok(fix.includes('on_nova_auth_user_changed'), 'trigger wiring missing');
});

test('nova_update_script no longer references bare OUT-param columns', () => {
  const body = fix.slice(fix.indexOf('function public.nova_update_script('));
  assert.match(body, /select s\.project_id into v_project_id from public\.nova_scripts as s where s\.id=p_script_id/);
  assert.match(body, /update public\.nova_scripts as s set/);
  assert.match(body, /enabled=coalesce\(p_enabled,s\.enabled\)/);
  assert.doesNotMatch(body, /select project_id into v_project_id from public\.nova_scripts where id=/);
});

test('nova_update_project no longer references bare OUT-param columns', () => {
  const body = fix.slice(fix.indexOf('function public.nova_update_project('));
  assert.match(body, /update public\.nova_projects as p/);
  assert.match(body, /enabled = coalesce\(p_enabled, p\.enabled\)/);
  assert.match(body, /where p\.id = p_project_id/);
  assert.doesNotMatch(body, /where id = p_project_id and deleted_at is null/);
});
