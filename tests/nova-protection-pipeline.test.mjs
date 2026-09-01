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
