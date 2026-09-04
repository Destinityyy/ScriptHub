import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const loader = await readFile(new URL('../supabase/functions/nova-loader/index.ts', import.meta.url), 'utf8');
const app = await readFile(new URL('../novaauth/app.js', import.meta.url), 'utf8');

function stubBody() {
  const start = loader.indexOf('function staticStub(');
  const end = loader.indexOf('function luaBootstrap(');
  assert.ok(start > -1 && end > start);
  return loader.slice(start, end);
}

test('copied loader carries no key and no concatenation', () => {
  const stub = stubBody();
  assert.match(stub, /script_key/);
  assert.match(stub, /getgenv\(\)\.script_key/);
  assert.match(stub, /tostring\(game\.GameId\)/);
  assert.match(stub, /game:HttpGet\(_u\)/);
  assert.match(stub, /loadstring\(_r\)/);
  assert.match(stub, /return _f\(\)/);
});

test('static stub performs no validation and touches no database', () => {
  const stub = stubBody();
  assert.doesNotMatch(stub, /rpcRow|supabaseAdmin|nova_begin_loader_challenge/);
});

test('bare slug serves the stub while keyed URLs start challenges', () => {
  assert.match(loader, /if \(parts\.length === 1 && !url\.searchParams\.has\("game_id"\)\)/);
  assert.match(loader, /return response\(staticStub\(slug\)\)/);
  const stubAt = loader.indexOf('return response(staticStub(slug))');
  const challengeAt = loader.indexOf('"nova_begin_loader_challenge"');
  assert.ok(stubAt > -1 && challengeAt > stubAt);
});

test('stub re-entry always lands in the challenge flow, never loops', () => {
  const stub = stubBody();
  assert.match(stub, /\(_k ~= "" and "\/" \.\. _k or ""\)/);
  assert.match(stub, /"\?game_id="/);
  assert.doesNotMatch(stub, /\/\/" \.\. _k/);
});

test('dashboard copies the clean two-line loader', () => {
  assert.ok(app.includes('script_key = "keyhere"\\nloadstring(game:HttpGet("${url}"))()'));
  assert.doesNotMatch(app, /\.\. script_key \.\./);
});

test('docs and API describe the static bootstrap', () => {
  assert.match(app, /static two-line command/);
  assert.match(app, /\/novaauth\/loader\/:id\.lua<\/h2><p>Returns a static bootstrap/);
});
