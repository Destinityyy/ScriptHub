import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PASS_CATALOG, parseLuau, protectLuau } from '../supabase/functions/nova-source/protection/pipeline.mjs';

const luau = join(tmpdir(), 'nova-luau-0734', 'luau.exe');
function execute(source) {
  const directory = mkdtempSync(join(tmpdir(), 'nova-pipeline-'));
  const path = join(directory, 'program.luau');
  try { writeFileSync(path, source, 'utf8'); return execFileSync(luau, [path], { encoding: 'utf8', timeout: 5000 }).trim(); }
  finally { rmSync(directory, { recursive: true, force: true }); }
}

test('pipeline exposes more than thirty concrete semantics-preserving passes', () => {
  assert.ok(PASS_CATALOG.length >= 30);
  assert.equal(new Set(PASS_CATALOG.map(pass => pass.name)).size, PASS_CATALOG.length);
});

test('real Luau parser accepts Luau types and rejects malformed source', async () => {
  const tree = await parseLuau('local value: number = 42\nprint(value)');
  assert.equal(tree.rootNode.hasError, false);
  tree.delete();
  await assert.rejects(() => parseLuau('local function broken('), /LUAU_PARSE_FAILED/);
});

test('annotated function is compiled into a genuine randomized VM region', { skip: !existsSync(luau) }, async () => {
  const source = '--!nova-vm\nlocal function calculate(x: number, y: number)\n local total=x+y\n return total*2\nend\nprint(calculate(4,5))';
  const first = await protectLuau(source, { maxPasses: 14 });
  const second = await protectLuau(source, { maxPasses: 14 });
  assert.equal(first.manifest.vmRegions, 1);
  assert.deepEqual(first.manifest.virtualizedFunctions, ['calculate']);
  assert.notEqual(first.source, second.source);
  assert.equal(execute(first.source), '18');
  assert.equal(execute(second.source), '18');
  assert.doesNotMatch(first.source, /local total\s*=\s*x\s*\+\s*y/);
});

test('hybrid pipeline leaves native code callable while preserving behavior', { skip: !existsSync(luau) }, async () => {
  const source = 'local title="Nova"\nlocal enabled=true\nlocal count=7\nprint(title,enabled,count+5)';
  const expected = execute(source);
  for (let index=0; index<12; index++) {
    const result = await protectLuau(source, { maxPasses: 24 });
    assert.equal(execute(result.source), expected);
    assert.equal(result.manifest.vmRegions, 0);
  }
});

test('verifier-safe local functions are automatically selected for VM protection', { skip: !existsSync(luau) }, async () => {
  const source = 'local function ordinaryUpload(a,b)\n local result=a+b\n return result*5\nend\nprint(ordinaryUpload(2,6))';
  const build = await protectLuau(source);
  assert.equal(build.manifest.vmRegions, 1);
  assert.deepEqual(build.manifest.virtualizedFunctions, ['ordinaryUpload']);
  assert.match(build.source, /--!nova-generated-region/);
  assert.doesNotMatch(build.source, /local result\s*=\s*a\s*\+\s*b/);
  assert.equal(execute(build.source), execute(source));
});

test('unsupported VM statements fail closed instead of producing fake virtualization', async () => {
  const source = '--!nova-vm\nlocal function looped(x)\n while x>0 do x-=1 end\n return x\nend';
  await assert.rejects(() => protectLuau(source), /VM_UNSUPPORTED_STATEMENT/);
});

test('randomized arithmetic fuzz corpus stays semantically equivalent', { skip: !existsSync(luau) }, async () => {
  let seed = 0x51a7c0de;
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
  for (let index=0; index<40; index++) {
    const a=next()%500,b=(next()%49)+1,c=(next()%25)+1;
    const source=`local a=${a}\nlocal b=${b}\nlocal c=${c}\nprint((a+b)*c-b)`;
    const protectedBuild=await protectLuau(source,{maxPasses:30});
    assert.equal(execute(protectedBuild.source),execute(source),`fuzz case ${index}`);
  }
});

test('fixed build seeds are reproducible without exposing the seed or plaintext VM constants', { skip: !existsSync(luau) }, async () => {
  const seed = new Uint8Array(32).fill(0x67);
  const source = '--!nova-vm\nlocal function protectedValue(token, x)\n local hidden="ultra-secret-license-value"\n local amount=13371337\n return hidden..token..(amount+x)\nend\nprint(protectedValue("ok",2))';
  const first = await protectLuau(source, { seed });
  const second = await protectLuau(source, { seed });
  assert.equal(first.source, second.source);
  assert.equal(first.manifest.seedCommitment, second.manifest.seedCommitment);
  assert.notEqual(first.manifest.seedCommitment, Buffer.from(seed).toString('hex'));
  assert.doesNotMatch(first.source, /ultra-secret-license-value|13371337/);
  assert.equal(execute(first.source), execute(source));
});

test('identical source produces diverse build formats and artifacts', async () => {
  const source = '--!nova-vm\nlocal function calculate(x,y)\n local total=x+y\n total=total*3\n return total\nend\nreturn calculate(4,5)';
  const builds = await Promise.all(Array.from({ length: 10 }, () => protectLuau(source)));
  assert.equal(new Set(builds.map(build => build.manifest.outputHash)).size, builds.length);
  assert.ok(new Set(builds.map(build => build.manifest.regionConfigurations[0].instructionLayout)).size > 1);
  assert.ok(new Set(builds.map(build => build.manifest.regionConfigurations[0].dispatcherTemplate)).size > 1);
  assert.ok(builds.every(build => build.manifest.pipeline === 'nova-luau-2' && build.manifest.formatVersion === 2));
});

test('multiple annotated regions use independently generated VM configurations', { skip: !existsSync(luau) }, async () => {
  const source = '--!nova-vm\nlocal function left(x)\n local value=x+7\n return value*2\nend\n--!nova-vm\nlocal function right(y)\n local value=y-3\n value=value*4\n return value\nend\nprint(left(5),right(9))';
  const expected = execute(source);
  for (let index = 0; index < 8; index++) {
    const build = await protectLuau(source);
    assert.equal(build.manifest.vmRegions, 2);
    assert.equal(build.manifest.regionConfigurations.length, 2);
    assert.equal(execute(build.source), expected);
  }
});

test('protection remains within configured size and time limits', async () => {
  const source = '--!nova-vm\nlocal function compact(a,b)\n local c=a+b\n return c*9\nend\nreturn compact(2,4)';
  const build = await protectLuau(source);
  assert.ok(build.source.length < source.length * 250);
  assert.ok(build.manifest.elapsedMs < 12_000);
});
