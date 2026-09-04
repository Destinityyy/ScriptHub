import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseLuau, protectLuau } from '../supabase/functions/nova-source/protection/pipeline.mjs';
import { localizeGlobals, minifySource } from '../supabase/functions/nova-source/protection/transforms.mjs';
import { BuildRandom } from '../supabase/functions/nova-source/protection/random.mjs';

const luau = join(tmpdir(), 'nova-luau-0734', 'luau.exe');
function execute(source) {
  const directory = mkdtempSync(join(tmpdir(), 'nova-harden-'));
  const path = join(directory, 'program.luau');
  try { writeFileSync(path, source, 'utf8'); return execFileSync(luau, [path], { encoding: 'utf8', timeout: 8000 }).trim(); }
  finally { rmSync(directory, { recursive: true, force: true }); }
}

const loader = await readFile(new URL('../supabase/functions/nova-loader/index.ts', import.meta.url), 'utf8');
const rateLimit = await readFile(new URL('../supabase/migrations/20260902000002_nova_loader_rate_limit.sql', import.meta.url), 'utf8');

test('envelope seals all readable code yet executes identically', { skip: !existsSync(luau) }, async () => {
  const source = 'local title = "Nova"\nlocal total = 0\nfor i = 1, 5 do total = total + i end\nprint(title .. ":" .. total)';
  const build = await protectLuau(source);
  assert.equal(build.manifest.envelope, 'xor-b64-envelope-v1');
  assert.match(build.source, /assert\(loadstring\(_[A-Za-z]{12}\.concat/);
  for (const landmark of ['table.concat', 'string.char', 'math.floor', 'bit32.bxor']) {
    assert.doesNotMatch(build.source, new RegExp(landmark.replace('.', '\\.')), `stub landmark leaked: ${landmark}`);
  }
  assert.doesNotMatch(build.source, /local title\s*=\s*"Nova"/);
  assert.doesNotMatch(build.source, /for i = 1, 5/);
  assert.equal(execute(build.source), execute(source));
});

test('key-tier bait never survives as plaintext (honeypots are encoded)', async () => {
  const source = 'local tier = getgenv and getgenv().KEY_TIER or "free"\nif tier == "premium" then print("pro") else print("free") end';
  const build = await protectLuau(source);
  assert.equal(build.manifest.honeypots, 2);
  assert.match(build.source, /getgenv\(\)\.KEY_TIER/);
  // Byte-escaped decoy literals whose decoded values form reverse-twins,
  // exactly the crackme fantasy ("changeme" + its mirror):
  const literals = [...build.source.matchAll(/"((?:\\\d{3})+)"/g)].map((m) =>
    m[1].split('\\').filter(Boolean).map((n) => String.fromCharCode(Number(n))).join('')
  );
  assert.ok(literals.length >= 4, 'expected encoded honeypot literals');
  const reversed = (s) => [...s].reverse().join('');
  assert.ok(
    literals.some((a) => literals.some((b) => b === reversed(a) && a.length >= 6)),
    'expected a reversed-twin decoy pair'
  );
  for (const plain of ['changeme', 'premium', 'license-valid', 'master-key', 'admin-bypass', 'emegnahc', 'muimerp']) {
    assert.doesNotMatch(build.source, new RegExp(plain), `plaintext leak: ${plain}`);
  }
});

test('globals lose their static landmarks without changing behavior', async () => {
  const source = 'local x = game.GameId + math.floor(1.5)\nprint(x)';
  const tree = await parseLuau(source);
  const rng = await BuildRandom.create();
  const localized = localizeGlobals(tree, source, rng);
  tree.delete();
  assert.ok(localized.localized.includes('game'));
  assert.ok(localized.localized.includes('math'));
  assert.match(localized.source, /local _[A-Za-z]{12}=game/);
  assert.doesNotMatch(localized.source, /game\.GameId/);
  assert.doesNotMatch(localized.source, /math\.floor/);
  const check = await parseLuau(localized.source);
  check.delete();
});

test('shadowed globals are never aliased', async () => {
  const source = 'local game = 5\nprint(game)';
  const tree = await parseLuau(source);
  const rng = await BuildRandom.create();
  const localized = localizeGlobals(tree, source, rng);
  tree.delete();
  assert.ok(!localized.localized.includes('game'), 'shadowed game must not be aliased');
  assert.ok(localized.localized.includes('print'), 'genuine global ref still aliased');
  assert.doesNotMatch(localized.source, /=game;/);
  assert.match(localized.source, /local game = 5/);
});

test('minification strips comments but keeps long strings byte-identical', async () => {
  const source = '-- a real comment\nlocal x = 1\nlocal s = [[\n  keep me\n-- keeper\n]]\nprint(x)';
  const minified = await minifySource(source, parseLuau);
  assert.ok(minified.removed >= 1);
  assert.doesNotMatch(minified.source, /a real comment/);
  assert.match(minified.source, /-- keeper/);
  assert.match(minified.source, /^  keep me$/m);
  const check = await parseLuau(minified.source);
  check.delete();
});

test('manifest records every new hardening stage', async () => {
  const source = 'local x = game.GameId or 7\nprint("hi", x)';
  const build = await protectLuau(source);
  assert.deepEqual(build.manifest.honeypots, 2);
  assert.equal(build.manifest.envelope, 'xor-b64-envelope-v1');
  assert.ok(Array.isArray(build.manifest.localizedGlobals));
  assert.ok(build.manifest.commentsStripped >= 0);
  for (const pass of ['global-localization', 'honeypot-decoys', 'envelope-wrap']) {
    assert.ok(build.manifest.passes.includes(pass), `passes missing ${pass}`);
  }
});

test('function calls and field access virtualize and execute identically', { skip: !existsSync(luau) }, async () => {
  const source = '--!nova-vm\nlocal function calc(x, y)\n local t = math.floor(x) + y\n print(t)\n return t * 2\nend\nprint(calc(4.7, 5))';
  const build = await protectLuau(source);
  assert.equal(build.manifest.vmRegions, 1);
  assert.deepEqual(build.manifest.virtualizedFunctions, ['calc']);
  assert.ok(build.manifest.passes.includes('call-and-field-virtualization'));
  assert.doesNotMatch(build.source, /math\.floor/);
  assert.equal(execute(build.source), execute(source));
});

test('method calls on locals virtualize (receiver is renamed, not dropped)', { skip: !existsSync(luau) }, async () => {
  const source = '--!nova-vm\nlocal function shout(s)\n return s:upper()\nend\nprint(shout("hi"))';
  const build = await protectLuau(source);
  assert.equal(build.manifest.vmRegions, 1);
  assert.equal(execute(build.source), 'HI');
  const plain = 'local function m(s)\n return s:upper()\nend\nprint(m("hi"))';
  const native = await protectLuau(plain);
  assert.equal(execute(native.source), 'HI');
});

test('global callees and statement calls virtualize', { skip: !existsSync(luau) }, async () => {
  const source = '--!nova-vm\nlocal function fmt(n)\n return string.format("v%d", n)\nend\nprint(fmt(7))';
  const build = await protectLuau(source);
  assert.equal(build.manifest.vmRegions, 1);
  assert.doesNotMatch(build.source, /string\.format/);
  assert.equal(execute(build.source), execute(source));
});

test('varargs fail closed instead of virtualizing incorrectly', async () => {
  await assert.rejects(
    () => protectLuau('--!nova-vm\nlocal function v(...)\n return ...\nend'),
    /VM_UNSUPPORTED/
  );
});

test('automatic selection caps at ten VM regions', async () => {
  let source = '';
  for (let i = 0; i < 12; i++) source += `local function auto${i}(a)\n local r = a + ${i}\n return r * 2\nend\n`;
  source += 'print(auto0(1))\n';
  const build = await protectLuau(source);
  assert.equal(build.manifest.vmRegions, 10);
  assert.equal(build.manifest.virtualizedFunctions.length, 10);
});

test('dashboard surfaces per-build virtualization info', async () => {
  const app = await readFile(new URL('../novaauth/app.js', import.meta.url), 'utf8');
  assert.match(app, /VM region/);
  assert.match(app, /virtualizedFunctions/);
});

test('loader wraps every payload in a fresh per-request envelope', () => {
  assert.match(loader, /function wrapSessionPayload\(artifactText: string\)/);
  assert.match(loader, /crypto\.getRandomValues\(new Uint8Array\(16\)\)/);
  assert.match(loader, /btoa\(bin\)/);
  assert.match(loader, /assert\(loadstring\(table\.concat/);
  const watermarkAt = loader.indexOf('const watermark');
  const wrapAt = loader.indexOf('wrapSessionPayload(new TextDecoder');
  assert.ok(watermarkAt > -1 && wrapAt > watermarkAt, 'watermark must precede the envelope');
});

test('challenge velocity caps burn spray-and-pray budgets', () => {
  assert.match(rateLimit, /RATE_LIMITED/);
  assert.match(rateLimit, /nova_challenges_device_created_idx/);
  assert.match(rateLimit, /nova_challenges_script_created_idx/);
  assert.match(rateLimit, /interval '10 minutes'/);
  assert.match(rateLimit, /BUILD_NOT_PUBLISHED/);
  assert.match(rateLimit, /interval '45 seconds'/);
});
