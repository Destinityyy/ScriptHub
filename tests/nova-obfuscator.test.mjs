import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OBFUSCATOR_VERSION, PASS_CATALOG, PRESETS, compatLabel, DEFAULT_COMPAT, expandCompat, isPresetAvailable, obfuscate, resolveOptions } from '../novaauth/obfuscator.js';

const luau = join(tmpdir(), 'nova-luau-0734', 'luau.exe');
const hasLuau = existsSync(luau);

function execute(source) {
  const directory = mkdtempSync(join(tmpdir(), 'nova-obf-'));
  const path = join(directory, 'program.luau');
  try {
    writeFileSync(path, source, 'utf8');
    return execFileSync(luau, [path], { encoding: 'utf8', timeout: 15000 }).trim();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const hello = 'print("hello world!")';
const funcy = 'local function calculate(x, y)\n local total = x + y\n return total * 2\nend\nprint(calculate(4, 5))';

test('engine exposes versioned presets and a large pass catalog', () => {
  assert.match(OBFUSCATOR_VERSION, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(Object.keys(PRESETS), ['ghost', 'luraph', 'luarmor', 'maximum']);
  assert.ok(PASS_CATALOG.length >= 30);
  assert.equal(new Set(PASS_CATALOG).size, PASS_CATALOG.length);
  for (const [name, preset] of Object.entries(PRESETS)) {
    assert.ok(preset.label && preset.desc && preset.options, name);
  }
});

test('plan gating keeps VM presets behind virtualization', () => {
  assert.equal(isPresetAvailable('ghost', { features: {} }), true);
  assert.equal(isPresetAvailable('luraph', { features: {} }), true);
  assert.equal(isPresetAvailable('luarmor', { features: { virtualization: false } }), false);
  assert.equal(isPresetAvailable('luarmor', { features: { virtualization: true } }), true);
  assert.equal(isPresetAvailable('maximum', { features: { virtualization: true } }), true);
});

test('every preset removes plaintext and stays deterministic with a seed', () => {
  const src = 'local hidden = "ultra-secret-license-value"\nlocal amount = 13371337\nprint(hidden, amount + 1)';
  for (const preset of Object.keys(PRESETS)) {
    const first = obfuscate(src, preset, { seed: 'regression-seed' });
    const second = obfuscate(src, preset, { seed: 'regression-seed' });
    assert.equal(first.source, second.source, `${preset} deterministic`);
    assert.equal(first.manifest.seedCommitment, second.manifest.seedCommitment);
    assert.notEqual(first.manifest.seedCommitment, 'regression-seed');
    assert.doesNotMatch(first.source, /ultra-secret-license-value|13371337/);
    assert.ok(first.manifest.passes.length >= 5, `${preset} applies passes`);
  }
});

test('identical input yields diverse artifacts across builds', () => {
  const builds = Array.from({ length: 6 }, (_, i) => obfuscate(funcy, 'maximum', { seed: 'diverse-' + i }));
  assert.equal(new Set(builds.map((b) => b.source)).size, 6);
});

test('explicit --!nova-vm annotation is honored; unsupported fails closed', async () => {
  const src = '--!nova-vm\nlocal function calc(x, y)\n local t = x + y\n return t * 3\nend\nprint(calc(2, 4))';
  const build = await obfuscate(src, 'luraph', { seed: 'annotated', virtualize: true, maxVmRegions: 4 });
  assert.equal(build.manifest.vmRegions, 1);
  assert.deepEqual(build.manifest.virtualizedFunctions, ['calc']);
  await assert.rejects(
    async () => obfuscate('--!nova-vm\nlocal function looped(x)\n while x > 0 do x = x - 1 end\n return x\nend', 'maximum', { seed: 'bad' }),
    /VM_UNSUPPORTED|VM_|mixed-operators|unsupported/i,
  );
});

test('empty and oversized inputs are rejected', () => {
  assert.throws(() => obfuscate('   ', 'ghost'), /SOURCE_REQUIRED/);
  assert.throws(() => obfuscate('local x = ' + '1'.repeat(2 * 1024 * 1024), 'ghost'), /PROTECTION_INPUT_LIMIT_EXCEEDED/);
});

test('obfuscated programs execute identically to source', { skip: !hasLuau }, () => {
  const cases = [
    hello,
    'local a = 41\nlocal b = 1\nprint(a + b)',
    funcy,
    'local who = "Nova"\nlocal n = 3\nprint(who .. "-" .. (n * 7))',
    'local t = { alpha = 1, beta = 2 }\nprint(t.alpha + t.beta)',
    'local s = 0\nfor i = 1, 10 do s = s + i end\nprint(s)',
    'local function sum(...)\n local t = {...}\n local s = 0\n for _, v in ipairs(t) do s = s + v end\n return s\nend\nprint(sum(1,2,3))',
    'local x = 40 + 2\nreturn x',
  ];
  for (const src of cases) {
    const expected = execute(src);
    for (const preset of Object.keys(PRESETS)) {
      const result = obfuscate(src, preset, { seed: `exec-${preset}-${expected.length}` });
      assert.equal(execute(result.source), expected, `${preset}: ${src.slice(0, 40)}`);
    }
  }
});

test('randomized arithmetic fuzz corpus stays equivalent', { skip: !hasLuau }, () => {
  let seed = 0x51a7c0de;
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
  for (let index = 0; index < 20; index++) {
    const a = next() % 500, b = (next() % 49) + 1, c = (next() % 25) + 1;
    const source = `local a=${a}\nlocal b=${b}\nlocal c=${c}\nprint((a+b)*c-b)`;
    const expected = execute(source);
    for (const preset of ['luraph', 'maximum']) {
      const build = obfuscate(source, preset, { seed: `fuzz-${index}-${preset}` });
      assert.equal(execute(build.source), expected, `fuzz ${index}/${preset}`);
    }
  }
});

test('virtualized functions execute identically across layouts', { skip: !hasLuau }, () => {
  const src = 'local function left(x)\n local value = x + 7\n return value * 2\nend\nprint(left(5))';
  const expected = execute(src);
  let sawRegions = 0;
  for (let index = 0; index < 10; index++) {
    const build = obfuscate(src, 'maximum', { seed: `layouts-${index}` });
    assert.equal(execute(build.source), expected, `layout run ${index}`);
    sawRegions = Math.max(sawRegions, build.manifest.vmRegions);
  }
  assert.ok(sawRegions >= 1, 'at least one run virtualized the function');
});

test('resolveOptions merges preset defaults with overrides', () => {
  const opts = resolveOptions('ghost', { virtualize: true, maxVmRegions: 3 });
  assert.equal(opts.renameLocals, true);
  assert.equal(opts.virtualize, true);
  assert.equal(opts.maxVmRegions, 3);
  assert.equal(resolveOptions('nope').renameLocals, true);
});

test('novaauth app wires the Obfuscate tab and auto-obfuscation toggles', () => {
  const app = readFileSync(new URL('../novaauth/app.js', import.meta.url), 'utf8');
  for (const marker of [
    'function obfuscatorPage()',
    'obfRunLocal',
    'obfRunServer',
    'data-obf-preset',
    'data-obf-compat',
    'effectiveObfOpts',
    'expandCompat',
    'Auto-obfuscate on save',
    'Auto-publish verified builds',
    'auto-obfuscate',
    'obf-send-form',
    "action: 'obfuscate'",
    'Protect via server',
  ]) {
    assert.ok(app.includes(marker), `app.js contains ${marker}`);
  }
  const css = readFileSync(new URL('../novaauth/style.css', import.meta.url), 'utf8');
  for (const marker of ['.obf-presets', '.obf-compat-panel', '.obf-layers', '.obf-editors', '.obf-stat-grid']) {
    assert.ok(css.includes(marker), `style.css contains ${marker}`);
  }
  assert.ok(!app.includes('data-obf-opt'), 'per-layer toggles are gone');
});

test('compatibility dial scales layers within the preset ceiling', () => {
  assert.equal(DEFAULT_COMPAT, 35);
  assert.equal(compatLabel(0), 'Maximum security');
  assert.equal(compatLabel(100), 'Maximum compatibility');
  for (const preset of Object.keys(PRESETS)) {
    const max = expandCompat(PRESETS[preset].options, 0);
    const min = expandCompat(PRESETS[preset].options, 100);
    // Ghost never gains VM/vault/envelope: preset is the ceiling.
    if (preset === 'ghost') {
      assert.equal(max.virtualize, false);
      assert.equal(max.constantVault, false);
      assert.equal(max.envelope, false);
      assert.equal(max.controlFlow, false);
    } else {
      // High-security end enables the heavy layers the preset allows.
      if (PRESETS[preset].options.virtualize) {
        assert.equal(max.virtualize, true);
        assert.ok(max.maxVmRegions >= 1);
      }
      if (PRESETS[preset].options.envelope) {
        assert.equal(max.constantVault, true);
        assert.equal(max.doubleEnvelope, true);
        assert.equal(max.envelope, true);
      }
      assert.ok((max.junkFunctions ?? 0) >= (min.junkFunctions ?? 0));
    }
    // Max-compatibility end sheds runtime-dependent layers everywhere.
    assert.equal(min.virtualize, false);
    assert.equal(min.constantVault, false);
    assert.equal(min.doubleEnvelope, false);
    assert.equal(min.envelope, false);
    assert.equal(min.controlFlow, false);
    assert.equal(min.junkFunctions, 0);
  }
});

test('compat builds execute identically and hide all plaintext', { skip: !hasLuau }, () => {
  const src = 'local greeting = "hello world!"\nlocal count = 7\nprint(greeting, count + 5)';
  const expected = execute(src);
  for (const preset of Object.keys(PRESETS)) {
    for (const compat of [0, 35, 100]) {
      const build = obfuscate(src, preset, { compat, seed: `compat-${preset}-${compat}` });
      assert.equal(execute(build.source), expected, `${preset}@${compat}`);
      assert.doesNotMatch(build.source, /hello world!/);
      const stripped = build.source.replaceAll('--!nova-generated-region', '');
      assert.ok(!stripped.includes('--'), `${preset}@${compat} has no stray comments`);
    }
  }
});

test('constant vault round-trips strings and numbers at runtime', { skip: !hasLuau }, () => {
  const src = 'local who = "Nova"\nlocal n = 3\nprint(who .. "-" .. (n * 7))';
  const expected = execute(src);
  const build = obfuscate(src, 'maximum', { compat: 10, seed: 'vault-rt' });
  assert.ok((build.manifest.stringsVaulted ?? 0) > 0, 'strings were vaulted');
  assert.ok((build.manifest.numbersVaulted ?? 0) > 0, 'numbers were vaulted');
  assert.equal(execute(build.source), expected);
  assert.doesNotMatch(build.source, /Nova/);
});

test('double envelope and magic check survive execution', { skip: !hasLuau }, () => {
  const build = obfuscate(hello, 'maximum', { compat: 0, seed: 'dbl-env' });
  assert.equal(build.manifest.envelopeLayers, 2);
  assert.ok(build.manifest.passes.includes('double-envelope'));
  assert.ok(build.manifest.passes.includes('payload-magic-check'));
  assert.equal(execute(build.source), execute(hello));
});

test('strict VM mode only auto-picks pure arithmetic', { skip: !hasLuau }, () => {
  const src = 'local function pure(x)\n local y = x + 1\n return y * 2\nend\nlocal function chatty(who)\n return ("hi-" .. who)\nend\nprint(pure(4), chatty("nova"))';
  const expected = execute(src);
  const build = obfuscate(src, 'maximum', { compat: 70, seed: 'strict-vm' });
  assert.equal(build.manifest.vmStrict, true);
  assert.deepEqual(build.manifest.virtualizedFunctions, ['pure']);
  assert.equal(execute(build.source), expected);
});
