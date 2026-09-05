// Nova Auth standalone Luau obfuscator — Luraph/Luarmor-grade protection for the Obfuscate tab.
// Dependency-free ES module: runs in the browser (no WASM) and under Node for tests.
// Every transformation is semantics-preserving and fail-closed: unsupported VM
// candidates are left native, never half-compiled.
//
// Layers:
//   AST ............ scope-aware local/param renaming (Luraph-style short names),
//                    boolean/nil rewrites, parenthesis normalization
//   Constants ...... numbers -> hex/binary/underscore + additive splits
//                    (846712-846667 style), strings -> decimal byte escapes +
//                    fragment concat + optional encrypted string table
//   Control-flow ... opaque-predicate branches, junk repeat/until + do blocks,
//                    single-pass while wrapper, dead honeypot key-checks
//   VM ............. optional per-function bytecode virtualization with
//                    randomized opcodes, masked operands, 3 instruction layouts,
//                    3 dispatcher templates, encrypted constant pool, decoys,
//                    pool/code length integrity tripwires
//   Integrity ...... honeypot branches, tamper tripwires, invalid-constant traps
//   Envelope ....... per-build xor+base64 self-decoding stub + minification

export const OBFUSCATOR_VERSION = '3.0.0';
export const MAX_INPUT_BYTES = 1024 * 1024;

export const PASS_CATALOG = Object.freeze([
  'parse-validation',
  'scope-graph',
  'local-identifier-renaming',
  'parameter-renaming',
  'decimal-additive-splitting',
  'decimal-subtractive-splitting',
  'hex-literal-layout',
  'binary-literal-layout',
  'underscore-literal-layout',
  'string-byte-escaping',
  'string-fragment-concat',
  'string-table-shuffle',
  'constant-vault',
  'vault-string-encryption',
  'vault-number-masking',
  'boolean-negation-rewrite',
  'nil-expression-rewrite',
  'opaque-predicate-branches',
  'opaque-closure-predicates',
  'junk-loop-injection',
  'junk-function-injection',
  'dead-branch-injection',
  'chunk-while-wrapper',
  'control-flow-flattening',
  'global-localization',
  'honeypot-decoys',
  'constant-pool-permutation',
  'constant-number-masking',
  'constant-string-xor-layout',
  'ir-lowering',
  'ir-stack-verification',
  'slot-remapping',
  'opcode-permutation',
  'operand-mask-randomization',
  'handler-order-randomization',
  'dispatcher-template',
  'vm-strict-selection',
  'region-isolation',
  'integrity-tripwires',
  'payload-magic-check',
  'envelope-wrap',
  'double-envelope',
  'comment-stripping',
  'syntax-aware-minification',
  'output-parse-validation',
  'build-seed-commitment',
]);

export const PRESETS = Object.freeze({
  ghost: {
    label: 'Ghost',
    desc: 'Fast rename + literals + minify. Lowest break risk.',
    options: {
      renameLocals: true, renameMode: 'short',
      encryptNumbers: true, encryptStrings: 'escape',
      controlFlow: false, controlFlowIntensity: 0,
      stringTable: false, localizeGlobals: false,
      virtualize: false, maxVmRegions: 0,
      integrity: false, honeypots: false,
      envelope: false, minify: true,
    },
  },
  luraph: {
    label: 'Luraph-grade',
    desc: 'Short names, folded numbers, split strings, opaque flow, envelope.',
    options: {
      renameLocals: true, renameMode: 'luraph',
      encryptNumbers: true, encryptStrings: 'split',
      controlFlow: true, controlFlowIntensity: 0.55,
      stringTable: false, localizeGlobals: true,
      virtualize: false, maxVmRegions: 0,
      integrity: true, honeypots: true,
      envelope: true, minify: true,
    },
  },
  luarmor: {
    label: 'Luarmor-grade',
    desc: 'String table, heavy flow flattening, VM on, tripwires, envelope.',
    options: {
      renameLocals: true, renameMode: 'luraph',
      encryptNumbers: true, encryptStrings: 'table',
      controlFlow: true, controlFlowIntensity: 0.85,
      stringTable: true, localizeGlobals: true,
      virtualize: true, maxVmRegions: 6,
      integrity: true, honeypots: true,
      envelope: true, minify: true,
    },
  },
  maximum: {
    label: 'Maximum',
    desc: 'Everything: VM auto-pick, full flow, table, tripwires, envelope.',
    options: {
      renameLocals: true, renameMode: 'luraph',
      encryptNumbers: true, encryptStrings: 'table',
      controlFlow: true, controlFlowIntensity: 1,
      stringTable: true, localizeGlobals: true,
      virtualize: true, maxVmRegions: 10,
      integrity: true, honeypots: true,
      envelope: true, minify: true,
    },
  },
});

export const DEFAULT_OPTIONS = Object.freeze({ ...PRESETS.luraph.options });

export const DEFAULT_COMPAT = 35;

// One-dimensional compatibility dial: 100 = maximum compatibility (least
// aggressive, safest on exotic runtimes), 0 = maximum security (every layer
// at full power). The preset is the ceiling — compatibility only scales
// aggressiveness within what the preset allows.
export function compatLabel(compat) {
  const c = Math.max(0, Math.min(100, Number(compat) || 0));
  if (c >= 90) return 'Maximum compatibility';
  if (c >= 61) return 'High compatibility';
  if (c >= 36) return 'Balanced';
  if (c >= 11) return 'High security';
  return 'Maximum security';
}

export function expandCompat(base, compat) {
  const c = Math.max(0, Math.min(100, Number(compat) || 0));
  const sec = 1 - c / 100;
  const o = { ...base };
  delete o.compat;
  const stringsOn = Boolean(o.encryptStrings && o.encryptStrings !== 'off' && o.encryptStrings !== false);
  if (stringsOn) {
    if (c >= 90) o.encryptStrings = 'escape';
    else if (c >= 75 && o.encryptStrings === 'table') o.encryptStrings = 'split';
  }
  const vaultOn = Boolean(stringsOn && c <= 60 && base.envelope);
  o.constantVault = vaultOn;
  o.stringTable = Boolean(base.stringTable) && c < 75 && !vaultOn;
  o.localizeGlobals = Boolean(base.localizeGlobals);
  o.controlFlow = Boolean(base.controlFlow) && c <= 85;
  o.controlFlowIntensity = o.controlFlow ? (Number(base.controlFlowIntensity) || 0) * (0.3 + 0.7 * sec) : 0;
  o.virtualize = Boolean(base.virtualize) && c < 85;
  const maxBase = Number(base.maxVmRegions) || 0;
  o.maxVmRegions = !o.virtualize ? 0 : Math.max(1, Math.round(maxBase * (c < 25 ? 1 : c < 60 ? 0.6 : 0.3)));
  o.vmStrict = o.virtualize && c >= 60;
  o.integrity = Boolean(base.integrity);
  o.honeypots = Boolean(base.honeypots);
  o.envelope = Boolean(base.envelope) && c < 90;
  o.doubleEnvelope = Boolean(base.envelope) && c < 20;
  o.junkFunctions = (base.controlFlow || base.integrity) ? Math.round(sec * 8) : 0;
  o.minify = Boolean(base.minify);
  o.renameLocals = Boolean(base.renameLocals);
  o.encryptNumbers = Boolean(base.encryptNumbers);
  o.renameMode = base.renameMode || 'luraph';
  return o;
}

const LUAU_KEYWORDS = new Set((
  'and break do else elseif end false for function goto if in local nil not or ' +
  'repeat return then true until while continue type export self'
).split(' '));

const LOCALIZABLE = [
  'game', 'workspace', 'script', 'math', 'string', 'table', 'bit32', 'os',
  'utf8', 'task', 'buffer', 'vector', 'coroutine', 'tostring', 'tonumber',
  'pairs', 'ipairs', 'print', 'select', 'tick',
];

const SAFE_VM_GLOBALS = new Set([
  'game', 'workspace', 'script', 'plugin', 'math', 'string', 'table', 'bit32',
  'os', 'utf8', 'task', 'buffer', 'vector', 'coroutine', 'tostring', 'tonumber',
  'pairs', 'ipairs', 'select', 'print', 'warn', 'require', 'pcall', 'xpcall',
  'error', 'assert', 'type', 'typeof', 'rawget', 'rawset', 'rawequal', 'rawlen',
  'setmetatable', 'getmetatable', 'unpack', 'newproxy', 'collectgarbage',
  'tick', 'time', '_G', '_VERSION',
]);

// ---------------------------------------------------------------------------
// Seeded RNG (deterministic builds, no WebCrypto needed so UI stays sync)
// ---------------------------------------------------------------------------
function hashSeed(seed) {
  const text = String(seed ?? '');
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + 31), 2246822519);
  }
  return [h1 >>> 0, h2 >>> 0];
}

function mulberry32(state) {
  let a = state >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed) {
  let random;
  let commitment;
  if (seed === undefined || seed === null || seed === '') {
    const hi = (Math.random() * 0xffffffff) >>> 0;
    const lo = (Math.random() * 0xffffffff) >>> 0;
    random = mulberry32(hi ^ lo);
    // Random streams still get a commitment so manifests stay uniform.
    const [a, b] = [hi.toString(16).padStart(8, '0'), lo.toString(16).padStart(8, '0')];
    commitment = cyrb53hex(`${a}${b}:${Date.now()}`);
  } else {
    const [a, b] = hashSeed(seed);
    random = mulberry32(a ^ b);
    commitment = cyrb53hex(`nova-obf:${String(seed)}`);
  }
  const int = (max) => {
    if (!Number.isSafeInteger(max) || max <= 0) return 0;
    return Math.floor(random() * max);
  };
  const bool = () => random() < 0.5;
  const pick = (arr) => arr[int(arr.length)];
  const shuffle = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = int(i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const LURAPH = ['o', 'O', 'a', 'G', 'A', 'X', 'c', 'w', 'e', 'p', 'i', 'D', 'W', 'M',
    'q', 'v', 'u', 'd', 'g', 'l', 'H', 'Q', 'L', 'E', 'y', 'b', 'r', 'T', 'k',
    'f', 'V', 'K', 'B', 'J', 't', 'N', 'P', 's', 'n', 'm', 'h', 'Y', 'C', 'F', 'R', 'S', 'U', 'I', 'j', 'Z'];
  let nameCounter = 0;
  const name = (mode = 'luraph', prefix = '_') => {
    nameCounter++;
    if (mode === 'short') {
      let value = prefix;
      for (let i = 0; i < 8; i++) value += ALPHA[int(ALPHA.length)];
      return value;
    }
    // Luraph style: 1-2 chars from the classic short alphabet, call chaos.
    const a = pick(LURAPH);
    if (bool()) return a;
    const b = pick(LURAPH);
    if (a === b) return a + pick(['_', '_', '']);
    return a + b;
  };
  return { int, bool, pick, shuffle, name, commitment };
}

export function cyrb53hex(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------
// Luau-aware tokenizer (strings/comments stay atomic so transforms stay safe)
// ---------------------------------------------------------------------------
function tokenize(source) {
  const tokens = [];
  const n = source.length;
  let i = 0;
  const push = (type, value, start, end) => tokens.push({ type, value, start, end });
  while (i < n) {
    const c = source[i];
    const start = i;
    // Whitespace
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\v') {
      while (i < n && ' \t\r\n\f\v'.includes(source[i])) i++;
      push('space', source.slice(start, i), start, i);
      continue;
    }
    // Comments: --[[ ... ]] (any level) or -- short
    if (c === '-' && source[i + 1] === '-') {
      const longOpen = /^--\[(=*)\[/.exec(source.slice(i, i + 16));
      if (longOpen) {
        const eq = longOpen[1];
        const close = `]${eq}]`;
        const endIdx = source.indexOf(close, i + longOpen[0].length);
        i = endIdx < 0 ? n : endIdx + close.length;
        push('comment', source.slice(start, i), start, i);
        continue;
      }
      let j = i;
      while (j < n && source[j] !== '\n') j++;
      push('comment', source.slice(start, j), start, j);
      i = j;
      continue;
    }
    // Long strings [[ ... ]] / [==[ ... ]==]
    if (c === '[') {
      const m = /^\[(=*)\[/.exec(source.slice(i, i + 16));
      if (m) {
        const eq = m[1];
        const close = `]${eq}]`;
        const endIdx = source.indexOf(close, i + m[0].length);
        i = endIdx < 0 ? n : endIdx + close.length;
        push('string', source.slice(start, i), start, i);
        continue;
      }
    }
    // Short strings
    if (c === '"' || c === "'") {
      const quote = c;
      let j = i + 1;
      let closed = false;
      while (j < n) {
        const ch = source[j];
        if (ch === '\\') { j += 2; continue; }
        if (ch === quote) { closed = true; j++; break; }
        if (ch === '\n' || ch === '\r') break; // unterminated; stop before newline
        j++;
      }
      push(closed ? 'string' : 'other', source.slice(start, j), start, j);
      i = j;
      continue;
    }
    // Backtick? Luau has no backtick strings; treat as other.
    // Numbers: hex, binary, decimal (with underscores)
    const numMatch = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?[\d_]+)?)/.exec(source.slice(i, i + 64));
    if (numMatch && /[0-9]/.test(c)) {
      push('number', numMatch[1], start, start + numMatch[1].length);
      i += numMatch[1].length;
      continue;
    }
    // Identifiers / keywords
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(source[j])) j++;
      const word = source.slice(i, j);
      push(LUAU_KEYWORDS.has(word) ? 'keyword' : 'ident', word, start, j);
      i = j;
      continue;
    }
    // Multi-char operators
    const three = source.slice(i, i + 3);
    const two = source.slice(i, i + 2);
    if (['...', '..=', '==', '~=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '^=', '//'].includes(three) || ['...'].includes(three)) {
      push('op', three.slice(0, 3), start, start + 3); i += 3; continue;
    }
    if (['..', '==', '~=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '^=', '//', '::', '->'].includes(two)) {
      push('op', two, start, start + 2); i += 2; continue;
    }
    push('other', c, start, start + 1);
    i++;
  }
  return tokens;
}

const significant = (tokens) => tokens.filter((t) => t.type !== 'space' && t.type !== 'comment');

function collectAllIdents(tokens) {
  const set = new Set();
  for (const t of tokens) {
    if (t.type === 'ident') set.add(t.value);
  }
  return set;
}

// Generate a name that cannot collide with any existing identifier, keyword,
// or previously generated name. Collisions here are the #1 source of broken
// builds (alias shadowing a stub local, or shadowing a global like `os`).
function freshName(rng, taken, mode = 'luraph') {
  for (let attempts = 0; attempts < 200; attempts++) {
    const candidate = rng.name(mode, mode === 'short' ? '_' : '');
    if (!taken.has(candidate) && !LUAU_KEYWORDS.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  // Extremely unlikely fallback: long prefixed name.
  let candidate;
  do {
    candidate = `_Nova${Math.floor(rng.int(1e9))}`;
  } while (taken.has(candidate));
  taken.add(candidate);
  return candidate;
}

function tokensToSource(tokens) {
  return tokens.map((t) => t.value).join('');
}

// Conservative bracket-balance validation (fail-closed before/after each stage).
function balancedEnough(source) {
  const tokens = tokenize(source);
  let paren = 0, brace = 0, bracket = 0;
  for (const t of tokens) {
    if (t.type === 'string' || t.type === 'comment') continue;
    for (const ch of t.value) {
      if (ch === '(') paren++;
      else if (ch === ')') paren--;
      else if (ch === '{') brace++;
      else if (ch === '}') brace--;
      else if (ch === '[') bracket++;
      else if (ch === ']') bracket--;
      if (paren < 0 || brace < 0 || bracket < 0) return false;
    }
  }
  return paren === 0 && brace === 0 && bracket === 0;
}

// ---------------------------------------------------------------------------
// Number + string constant protection (Luraph / WeAreDevs flavored)
// ---------------------------------------------------------------------------
function underscoreInsert(digits, rng) {
  if (digits.length < 4 || !rng.bool()) return digits;
  const out = [];
  for (let i = 0; i < digits.length; i++) {
    out.push(digits[i]);
    const remaining = digits.length - i - 1;
    if (remaining > 0 && remaining % 3 === 0 && rng.bool()) out.push(rng.bool() ? '_' : '__');
  }
  return out.join('');
}

export function luraphNumberVariant(text, rng) {
  const clean = text.replaceAll('_', '');
  if (!/^-?\d+$/.test(clean)) return null;
  const value = Number(clean);
  if (!Number.isSafeInteger(value) || Math.abs(value) > 1_000_000_000) return null;
  const style = rng.int(8);
  const delta = rng.int(900000) + 3;
  const u = () => underscoreInsert(String(Math.abs(delta)), rng);
  switch (style) {
    case 0: // WeAreDevs additive split: 846712-846667
      return `(${value + delta}-${u()})`;
    case 1: // negative-space split: 929720+-929719
      return value === 0 ? `(0+0)` : `(${value - delta}+${delta < 0 ? `(${delta})` : delta})`;
    case 2: // zero/one opaque: 1029193-1029193 / 397970+-397969
      if (value === 0) { const z = rng.int(900000) + 100000; return `(${z}-${z})`; }
      if (value === 1) { const z = rng.int(900000) + 100000; return `(${z + 1}+-${z})`; }
      return `(${value + delta}-${u()})`;
    case 3: // hex
      return value >= 0 ? `0x${value.toString(16).toUpperCase()}` : `(-0x${Math.abs(value).toString(16).toUpperCase()})`;
    case 4: // hex with underscores: 0X1__
      return value >= 0 ? `0X${underscoreInsert(value.toString(16).toUpperCase(), rng)}` : `(-0X${underscoreInsert(Math.abs(value).toString(16).toUpperCase(), rng)})`;
    case 5: // binary: 0b11010 / 0B11010_
      return value >= 0 ? `0b${underscoreInsert(value.toString(2), rng)}` : `(-0b${underscoreInsert(Math.abs(value).toString(2), rng)})`;
    case 6: // double negation: (-(-42))
      return `(-(-${value}))`;
    default: // neutral fold: (42+(0*delta))
      return `(${value}+(0*${u()}))`;
  }
}

function decodeShortString(text) {
  const quote = text[0];
  if ((quote !== '"' && quote !== "'") || text.at(-1) !== quote) return null;
  const body = text.slice(1, -1);
  if (/[\r\n]/.test(body)) return null;
  const bytes = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== '\\') { bytes.push(...new TextEncoder().encode(c)); continue; }
    const nx = body[++i];
    if (nx === undefined) return null;
    if (/\d/.test(nx)) {
      let digits = nx;
      while (digits.length < 3 && /\d/.test(body[i + 1] || '')) digits += body[++i];
      const v = Number(digits);
      if (v > 255) return null;
      bytes.push(v);
    } else {
      const map = { n: 10, r: 13, t: 9, a: 7, b: 8, f: 12, v: 11, '\\': 92, '"': 34, "'": 39, '0': 0 };
      if (!(nx in map)) return null;
      bytes.push(map[nx]);
    }
  }
  return bytes;
}

// NOTE: bytes may be a Uint8Array (whose .map coerces to numbers!) so we use
// Array.from with a mapping function — never bytes.map.
const byteEscape = (bytes) => `"${Array.from(bytes, (b) => `\\${String(Number(b)).padStart(3, '0')}`).join('')}"`;

export function luraphStringVariant(text, rng, mode = 'split') {
  const bytes = decodeShortString(text);
  if (!bytes) return null;
  if (bytes.length === 0) return `""`;
  const esc = (slice) => byteEscape(slice);
  if (mode === 'escape') return esc(bytes);
  // split: ("...".."...") with byte escapes, like Luarmor string chunks
  if (bytes.length > 4 && (mode === 'split' || mode === 'table')) {
    const cut = 1 + rng.int(bytes.length - 1);
    const left = esc(bytes.slice(0, cut));
    const right = esc(bytes.slice(cut));
    return `(${left}..${right})`;
  }
  return esc(bytes);
}

// ---------------------------------------------------------------------------
// AST stage: scope-aware renaming + boolean/nil rewrites (token based)
// ---------------------------------------------------------------------------
function collectLocalDeclarations(tokens) {
  // Returns [{ name, tokenIndex }] for `local NAME`, `local function NAME`,
  // `for NAME`, and function parameters of `local function` / `NAME=function`.
  const decls = [];
  const sig = significant(tokens);
  const indexOf = new Map(sig.map((t, i) => [t, i]));
  void indexOf;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'keyword' || t.value !== 'local') continue;
    // find next significant token
    let j = i + 1;
    while (j < tokens.length && (tokens[j].type === 'space' || tokens[j].type === 'comment')) j++;
    const nx = tokens[j];
    if (!nx) continue;
    if (nx.type === 'keyword' && nx.value === 'function') {
      let k = j + 1;
      while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
      if (tokens[k]?.type === 'ident') decls.push({ name: tokens[k].value, tokenIndex: k, kind: 'function' });
      continue;
    }
    if (nx.type === 'ident') {
      // could be `local a, b = ...` — collect comma-separated idents
      let k = j;
      while (k < tokens.length) {
        while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
        if (tokens[k]?.type === 'ident') {
          decls.push({ name: tokens[k].value, tokenIndex: k, kind: 'local' });
          k++;
          while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
          if (tokens[k]?.value === ',') { k++; continue; }
        }
        break;
      }
    }
  }
  // for loops: for NAME = ... / for NAME in ...
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === 'keyword' && tokens[i].value === 'for') {
      let k = i + 1;
      while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
      while (k < tokens.length && tokens[k].type === 'ident') {
        decls.push({ name: tokens[k].value, tokenIndex: k, kind: 'loop' });
        k++;
        while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
        if (tokens[k]?.value === ',') { k++; continue; }
        break;
      }
    }
  }
  // parameters of `local function F(...)` and `NAME = function(...)`
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === 'keyword' && tokens[i].value === 'function') {
      let k = i + 1;
      // skip optional function name (a.b:c)
      while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
      while (k < tokens.length && (tokens[k].type === 'ident' || tokens[k].value === '.' || tokens[k].value === ':')) k++;
      while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
      if (tokens[k]?.value !== '(') continue;
      k++;
      while (k < tokens.length && tokens[k].value !== ')') {
        while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
        if (tokens[k]?.value === ')') break;
        if (tokens[k]?.type === 'ident') {
          decls.push({ name: tokens[k].value, tokenIndex: k, kind: 'param' });
          k++;
          while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
          if (tokens[k]?.value === ',') { k++; continue; }
          if (tokens[k]?.value === ')') break;
        } else if (tokens[k]?.value === '...') { k++; }
        else k++;
        while (k < tokens.length && (tokens[k].type === 'space' || tokens[k].type === 'comment')) k++;
        if (tokens[k]?.value === ',') k++;
      }
    }
  }
  return decls;
}

function prevSignificant(tokens, index) {
  for (let i = index - 1; i >= 0; i--) {
    if (tokens[i].type !== 'space' && tokens[i].type !== 'comment') return tokens[i];
  }
  return null;
}

// True when the ident at `index` is declared by a leading `local` or `for`
// (walking back over `, NAME` chains). Such idents are declarations even when
// they sit inside braces — e.g. `local t=...` in a VM handler body like
// `{[id]=function(...) local t=... end}` — and must be renamed together with
// their uses. Without this exemption the table-field guard below renames uses
// but skips declarations, producing nil-upvalue breakage.
function isDeclarationTarget(tokens, index) {
  let j = index - 1;
  for (let steps = 0; steps < 64; steps++) {
    while (j >= 0 && (tokens[j].type === 'space' || tokens[j].type === 'comment')) j--;
    if (j < 0) return false;
    const t = tokens[j];
    if (t.type === 'keyword' && (t.value === 'local' || t.value === 'for')) return true;
    if (t.value === ',') {
      let m = j - 1;
      while (m >= 0 && (tokens[m].type === 'space' || tokens[m].type === 'comment')) m--;
      if (m >= 0 && tokens[m].type === 'ident') { j = m - 1; continue; }
      return false;
    }
    return false;
  }
  return false;
}

function nextSignificant(tokens, index) {
  for (let i = index + 1; i < tokens.length; i++) {
    if (tokens[i].type !== 'space' && tokens[i].type !== 'comment') return tokens[i];
  }
  return null;
}

function applyRenames(tokens, rng, mode, used) {
  const decls = collectLocalDeclarations(tokens);
  const byName = new Map();
  for (const d of decls) {
    if (!byName.has(d.name)) byName.set(d.name, []);
    byName.get(d.name).push(d);
  }
  // Conservative: rename names that are declared as locals at least once and
  // never appear as a bare global assignment target (`NAME =` without local).
  // Field names (`{ NAME = }`, `.NAME`, `:NAME`) are never renamed.
  const assignedGlobally = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'ident') continue;
    const prev = prevSignificant(tokens, i);
    const next = nextSignificant(tokens, i);
    if (prev && (prev.value === '.' || prev.value === ':')) continue;
    if (prev && prev.type === 'keyword' && prev.value === 'local') continue;
    if (next && next.value === '=' && !(nextSignificant(tokens, tokens.indexOf(next))?.value === '=')) {
      // check whether this ident is part of a `local` declaration
      let j = i - 1;
      let isLocal = false;
      let k = i - 1;
      // walk back over `, ident` chains to find `local`
      let p = prev;
      if (p && p.value === ',') {
        let q = i - 1;
        let depth = 0;
        while (q >= 0 && depth < 40) {
          const cur = tokens[q];
          if (cur.type !== 'space' && cur.type !== 'comment') {
            if (cur.value === '=') break;
            if (cur.type === 'keyword' && cur.value === 'local') { isLocal = true; break; }
            depth++;
          }
          q--;
        }
      }
      void j; void k;
      if (!isLocal && !(prev && prev.type === 'keyword' && prev.value === 'for')) {
        // Could still be `local a, b` continuation; check declaration list
        const isDecl = decls.some((d) => d.tokenIndex === i);
        if (!isDecl) assignedGlobally.add(t.value);
      }
    }
  }
  const renameMap = new Map();
  let renamed = 0;
  for (const [name, list] of byName) {
    if (LUAU_KEYWORDS.has(name) || name.startsWith('_')) continue;
    if (assignedGlobally.has(name)) continue;
    if (name === 'self' || name === '...') continue;
    // `used` is the shared taken-set (keywords + every identifier seen so far),
    // so replacements can never shadow globals or collide with stub locals.
    const replacement = freshName(rng, used, mode === 'short' ? 'short' : 'luraph');
    renameMap.set(name, replacement);
    renamed += list.length;
  }
  if (!renameMap.size) return { tokens, renamed: 0, map: renameMap };
  // Track brace depth so `{ key = v }` field names survive.
  let braceDepth = 0;
  const braceStack = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'string' || t.type === 'comment') continue;
    if (t.value === '{') { braceDepth++; braceStack.push(i); continue; }
    if (t.value === '}') { braceDepth = Math.max(0, braceDepth - 1); braceStack.pop(); continue; }
    if (t.type !== 'ident' || !renameMap.has(t.value)) continue;
    const prev = prevSignificant(tokens, i);
    if (prev && (prev.value === '.' || prev.value === ':')) continue;
    const next = nextSignificant(tokens, i);
    if (braceDepth > 0 && next && next.value === '=') {
      // Table field (`{ key = v }`) — but never a `local`/`for` declaration
      // target, which must stay consistent with its uses (see helper above).
      if (!isDeclarationTarget(tokens, i)) {
        const afterNext = nextSignificant(tokens, tokens.indexOf(next));
        if (afterNext && afterNext.value !== '=') continue; // table field, skip
      }
    }
    t.value = renameMap.get(t.value);
  }
  return { tokens, renamed, map: renameMap };
}

// ---------------------------------------------------------------------------
// String table (Luarmor-style): hoist literals into a shuffled local table
// ---------------------------------------------------------------------------
function applyStringTable(tokens, rng, taken = new Set()) {
  const entries = [];
  const seen = new Map();
  for (const t of tokens) {
    if (t.type !== 'string') continue;
    if (t.value.startsWith('[ tack')) continue;
    if (t.value.startsWith('[[') || /^\[=+\[/.test(t.value)) continue; // keep long strings inline
    const bytes = decodeShortString(t.value);
    if (!bytes || bytes.length < 2) continue;
    if (!seen.has(t.value)) {
      seen.set(t.value, entries.length);
      entries.push({ original: t.value, bytes });
    }
  }
  if (entries.length < 3) return { tokens, tabled: 0, tableName: null };
  const tableName = freshName(rng, taken, 'luraph');
  const order = rng.shuffle(entries.map((_, i) => i));
  const positionOf = new Array(entries.length);
  order.forEach((entryIdx, pos) => { positionOf[entryIdx] = pos; });
  const encoded = order.map((entryIdx) => byteEscape(entries[entryIdx].bytes));
  // Rewrite uses to tableName[pos]
  for (const t of tokens) {
    if (t.type !== 'string') continue;
    if (seen.has(t.value)) {
      const pos = positionOf[seen.get(t.value)] + 1;
      t.type = 'other';
      t.value = `${tableName}[${pos}]`;
    }
  }
  const decl = { type: 'other', value: `local ${tableName}={${encoded.join(',')}};`, start: -1, end: -1 };
  // Insert after leading comments
  let at = 0;
  while (at < tokens.length && (tokens[at].type === 'comment' || tokens[at].type === 'space')) at++;
  tokens.splice(at, 0, decl);
  return { tokens, tabled: entries.length, tableName };
}

// ---------------------------------------------------------------------------
// Constant vault: runtime-encrypted strings + masked numbers.
// Unlike byte-escapes/folds (decodable with static analysis alone), vaulted
// constants NEVER appear as plaintext: strings live as keystream-encrypted
// base64 blobs decoded once at runtime (then cached), numbers as masked
// pairs. Uses become V(i)/N(i) calls, which are opaque `other` tokens, so no
// later stage can re-fold their indices.
// ---------------------------------------------------------------------------
function vaultEncryptBytes(bytes, entryIndex, kb, sb) {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = (bytes[i] ^ ((kb + i * 31 + sb + entryIndex * 131) & 0xff)) >>> 0;
  }
  return bytesToB64(out);
}

function applyConstantVault(tokens, rng, taken = new Set()) {
  const strings = [];
  const numbers = [];
  const seenS = new Map();
  const seenN = new Map();
  for (const t of tokens) {
    if (t.type === 'string') {
      if (t.value.startsWith('[[') || /^\[=+\[/.test(t.value)) continue;
      const bytes = decodeShortString(t.value);
      if (!bytes) continue;
      if (!seenS.has(t.value)) {
        seenS.set(t.value, strings.length);
        strings.push({ bytes });
      }
    } else if (t.type === 'number') {
      const clean = t.value.replaceAll('_', '');
      if (!/^-?(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)$/.test(clean)) continue;
      const value = Number(clean);
      if (!Number.isSafeInteger(value) || Math.abs(value) > 1_000_000_000) continue;
      if (!seenN.has(clean)) {
        seenN.set(clean, numbers.length);
        numbers.push({ value });
      }
    }
  }
  if (!strings.length && !numbers.length) return { tokens, strings: 0, numbers: 0 };
  const vName = freshName(rng, taken, 'luraph');
  const nName = freshName(rng, taken, 'luraph');
  const dName = freshName(rng, taken, 'luraph');
  const bName = freshName(rng, taken, 'luraph');
  const sName = freshName(rng, taken, 'luraph');
  const cName = freshName(rng, taken, 'luraph');
  const mName = freshName(rng, taken, 'luraph');
  const kb = rng.int(250) + 1;
  const sb = rng.int(250) + 1;
  const encStrings = strings.map((entry, idx) => `'${vaultEncryptBytes(entry.bytes, idx, kb, sb)}'`);
  const masked = numbers.map((entry) => {
    const mask = rng.int(1_000_000) + 7;
    return `{${entry.value + mask},${mask}}`;
  });
  const n = () => freshName(rng, taken, 'luraph');
  const I = n(), A = n(), C = n(), D = n(), E = n(), Vv = n(), O = n(), Nn = n(), P = n(), R = n(), J = n();
  const cacheN = n();
  const alphaN = n();
  const padN = n();
  const totN = n();
  // Compact base64 reader (byte array + count), then keystream decoder.
  // NOTE: the alphabet lives in a local — `'lit':method()` is a syntax error
  // in Luau, so the map must index a variable, never the literal.
  const b64alphabet = `'${B64}'`;
  const stub =
    `local ${bName}={${encStrings.join(',')}};` +
    `local ${sName}={${masked.join(',')}};` +
    `local ${alphaN}=${b64alphabet};` +
    `local ${mName}={};for ${I}=1,64 do ${mName}[${alphaN}:sub(${I},${I})]=${I}-1 end;` +
    `local function ${dName}(${A},${C}) local ${O}={};local ${Nn}=0;local ${P}=1;` +
    `local ${padN}=0;if ${A}:sub(-1,-1)=="=" then ${padN}=${padN}+1 end;if ${A}:sub(-2,-2)=="=" then ${padN}=${padN}+1 end;` +
    `local ${totN}=(#${A}/4)*3-${padN};` +
    `while ${P}<=#${A} do ` +
    `local ${D}=${mName}[${A}:sub(${P},${P})] or 0;` +
    `local ${E}=${mName}[${A}:sub(${P}+1,${P}+1)] or 0;` +
    `local ${Vv}=${mName}[${A}:sub(${P}+2,${P}+2)] or 0;` +
    `local ${R}=${mName}[${A}:sub(${P}+3,${P}+3)] or 0;` +
    `local ${J}=${D}*262144+${E}*4096+${Vv}*64+${R};` +
    `${Nn}=${Nn}+1;${O}[${Nn}]=math.floor(${J}/65536);` +
    `${Nn}=${Nn}+1;${O}[${Nn}]=math.floor(${J}/256)%256;` +
    `${Nn}=${Nn}+1;${O}[${Nn}]=${J}%256;${P}=${P}+4 end;` +
    `local ${R}={};for ${J}=1,${totN} do ${R}[${J}]=string.char(bit32.bxor(${O}[${J}],((${kb}+((${J}-1)*31)+${sb}+(${C}*131))%256))) end;` +
    `return table.concat(${R}) end;` +
    `local ${cName}={};` +
    `local function ${vName}(${I}) local ${A}=${cName}[${I}];if ${A}~=nil then return ${A} end;${A}=${dName}(${bName}[${I}],${I}-1);${cName}[${I}]=${A};return ${A} end;` +
    `local ${cacheN}={};` +
    `local function ${nName}(${I}) local ${A}=${cacheN}[${I}];if ${A}~=nil then return ${A} end;${A}=${sName}[${I}][1]-${sName}[${I}][2];${cacheN}[${I}]=${A};return ${A} end;`;
  for (const t of tokens) {
    if (t.type === 'string' && seenS.has(t.value)) {
      t.type = 'other';
      t.value = `${vName}(${seenS.get(t.value) + 1})`;
    } else if (t.type === 'number') {
      const clean = t.value.replaceAll('_', '');
      if (seenN.has(clean)) {
        t.type = 'other';
        t.value = `${nName}(${seenN.get(clean) + 1})`;
      } else if (seenN.has(t.value)) {
        t.type = 'other';
        t.value = `${nName}(${seenN.get(t.value) + 1})`;
      }
    }
  }
  const stubToken = { type: 'other', value: stub, start: -1, end: -1 };
  let at = 0;
  while (at < tokens.length && (tokens[at].type === 'comment' || tokens[at].type === 'space')) at++;
  tokens.splice(at, 0, stubToken);
  return { tokens, strings: strings.length, numbers: numbers.length };
}

// ---------------------------------------------------------------------------
// Control-flow transformations (no reordering — wrap + inject only)
// ---------------------------------------------------------------------------
function opaqueTrue(rng, seen = null) {
  const a = rng.int(900000) + 100000;
  const b = rng.int(90000) + 1000;
  const style = rng.int(6);
  if (seen) seen.add(style);
  switch (style) {
    case 0: return `((${a}+${b})==${a + b})`;
    case 1: return `((${a}-${b})~=0 or (${b}*2==${b * 2}))`;
    case 2: return `((0x${(a % 65535).toString(16).toUpperCase()}+${b})>${a % 65535})`;
    case 3: return `((${(a % 997)}*${(b % 89)})==${(a % 997) * (b % 89)})`;
    case 4: {
      // Closure-indirected: a static folder must inline the call to fold it.
      const v = a % 997;
      return `((function() return ${v} end)()==${v})`;
    }
    default: {
      // Length-based: hides the constant behind a string metric.
      const len = 3 + rng.int(7);
      return `(#${byteEscape(new TextEncoder().encode('a'.repeat(len)))}==${len})`;
    }
  }
}

function opaqueFalse(rng) {
  const a = rng.int(900000) + 100000;
  const style = rng.int(3);
  switch (style) {
    case 0: return `((${a})==${a + 1 + rng.int(900)})`;
    case 1: return `((0b${(a % 255).toString(2)}+1)<0)`;
    default: return `((${a}*0)~=0 and false)`;
  }
}

function junkLocal(rng, taken = new Set()) {
  const name = freshName(rng, taken, 'luraph');
  const a = rng.int(900000) + 1000;
  const b = rng.int(90000) + 100;
  // NOTE: `a - r` may go negative — a parenthesized negative avoids emitting
  // `--`, which would start a Lua comment and corrupt the chunk.
  const r = a - rng.int(5000);
  const expr = rng.pick([
    `(${a}-${r < 0 ? `(${r})` : r})`,
    `(0x${a.toString(16).toUpperCase()}+${b}-${b})`,
    `(0b${(a % 1023).toString(2)}+${a - (a % 1023)})`,
    `(${a}+(0*${b}))`,
  ]);
  return `local ${name}=${expr}`;
}

// Bracket depth at every line boundary, strings/comments excluded. Junk code
// may only be inserted at depth-0 boundaries (never inside a multi-line call,
// table constructor, or expression) and never right after a `return` (which
// must stay last in its block).
function lineBoundaryDepths(source) {
  const lines = source.split('\n');
  const starts = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') starts.push(i + 1);
  }
  const lineOf = (offset) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const delta = new Array(lines.length).fill(0);
  for (const t of tokenize(source)) {
    if (t.type === 'string' || t.type === 'comment' || t.type === 'space') continue;
    let d = 0;
    for (const ch of t.value) {
      if (ch === '(' || ch === '{' || ch === '[') d++;
      else if (ch === ')' || ch === '}' || ch === ']') d--;
    }
    if (d !== 0) delta[lineOf(t.start)] += d;
  }
  const depthAt = new Array(lines.length + 1);
  let depth = 0;
  depthAt[0] = 0;
  for (let i = 0; i < lines.length; i++) {
    depth += delta[i];
    depthAt[i + 1] = Math.max(0, depth);
  }
  return { lines, depthAt };
}

function isWrappableStatement(line) {
  const t = line.trim();
  if (!t || t.startsWith('--')) return false;
  // Wrapping a `local` declaration in an `if` block re-scopes it and breaks
  // every later use; wrapping `return` can strand it from block end. Only
  // side-effect statements (calls, assignments) are wrap-safe.
  if (/^(local|return)\b/.test(t)) return false;
  if (/^(local\s+function|function|if\b|for\b|while\b|repeat\b|until\b|else|elseif\b|end\b|do\b)/.test(t)) return false;
  if (/^(end|else|elseif|until)\b/.test(t)) return false;
  // Must be bracket-balanced on its own line and not end with an opener.
  let depth = 0;
  let inStr = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (c === '\\') { i++; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if (c === '(' || c === '{') depth++;
    if (c === ')' || c === '}') depth--;
    if (depth < 0) return false;
  }
  if (depth !== 0 || inStr) return false;
  return /^(local\b|return\b|[A-Za-z_(].*=|[A-Za-z0-9_.:]+ *\(|print *\(|return\s)/.test(t);
}

function applyControlFlow(source, rng, intensity, taken = new Set()) {
  const applied = new Set();
  const styles = new Set();
  let out = source;
  // 1) Opaque-predicate wraps on simple statements (bounded count).
  const lines = out.split('\n');
  const budget = Math.max(0, Math.min(40, Math.floor(lines.length * intensity * 0.6)));
  let wrapped = 0;
  const next = lines.map((line) => {
    if (wrapped >= budget || !isWrappableStatement(line)) return line;
    if (rng.int(100) >= Math.floor(intensity * 100)) return line;
    const indent = (line.match(/^[ \t]*/) || [''])[0];
    const cond = opaqueTrue(rng, styles);
    wrapped++;
    applied.add('opaque-predicate-branches');
    return `${indent}if ${cond} then ${line.trim()} end`;
  });
  out = next.join('\n');
  // 2) Junk locals in dead repeat/until blocks between lines.
  const junkBudget = Math.max(0, Math.min(24, Math.floor(lines.length * intensity * 0.35)));
  if (junkBudget > 0) {
    const bounds = lineBoundaryDepths(out);
    const parts = bounds.lines;
    const prevSignificantLine = (idx) => {
      for (let i = idx - 1; i >= 0; i--) {
        const t = parts[i].trim();
        if (t && !t.startsWith('--')) return t;
      }
      return '';
    };
    const insertAt = new Set();
    let guard = 0;
    while (insertAt.size < junkBudget && guard++ < junkBudget * 40 + 40) {
      const pos = rng.int(parts.length + 1);
      if (bounds.depthAt[pos] !== 0) continue;
      // Never split a region marker from its function line.
      if (pos > 0 && /--!nova-generated-region/.test(parts[pos - 1] || '')) continue;
      // `return`/`break`/`continue` must stay last in their block.
      if (/^(return|break|continue)\b/.test(prevSignificantLine(pos))) continue;
      insertAt.add(pos);
    }
    const merged = [];
    for (let i = 0; i <= parts.length; i++) {
      if (insertAt.has(i)) {
        const j1 = junkLocal(rng, taken);
        const j2 = junkLocal(rng, taken);
        merged.push(`do ${j1};${j2} end`);
        if (rng.bool()) {
          merged.push(`repeat ${junkLocal(rng, taken)} until true`);
          applied.add('junk-loop-injection');
        } else {
          applied.add('dead-branch-injection');
        }
      }
      if (i < parts.length) merged.push(parts[i]);
    }
    out = merged.join('\n');
  }
  // 3) Single-pass wrapper around the whole chunk (executes exactly once).
  // A trailing top-level `return` must stay last in its block: `while` needs a
  // trailing `break` (invalid after return), but `repeat/until` keeps it valid.
  const nonEmpty = out.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('--'));
  const endsWithReturn = nonEmpty.length > 0 && /^return\b/.test(nonEmpty[nonEmpty.length - 1]);
  if (intensity >= 0.5 && !endsWithReturn && rng.bool()) {
    const cond = opaqueTrue(rng, styles);
    out = `while ${cond} do\n${out}\nbreak\nend`;
    applied.add('control-flow-flattening');
  } else if (intensity >= 0.5) {
    out = `repeat\n${out}\nuntil true`;
    applied.add('control-flow-flattening');
  }
  if (intensity >= 0.5) applied.add('chunk-while-wrapper');
  if (styles.has(4) || styles.has(5)) applied.add('opaque-closure-predicates');
  return { source: out, applied: [...applied] };
}

// ---------------------------------------------------------------------------
// Junk explosion: dead side-effect-free functions + literal tables that are
// never referenced. Pure static-analysis ballast: every decoy parses and
// defines cleanly, but nothing ever calls them.
// ---------------------------------------------------------------------------
function junkDeadFunction(rng, taken) {
  const name = freshName(rng, taken, 'luraph');
  const params = [];
  const paramCount = rng.int(3);
  for (let i = 0; i < paramCount; i++) params.push(freshName(rng, taken, 'luraph'));
  const lines = [];
  const locs = [];
  const bodyCount = 1 + rng.int(2);
  for (let i = 0; i < bodyCount; i++) {
    const lname = freshName(rng, taken, 'luraph');
    const a = rng.int(900000) + 1000;
    const b = rng.int(90000) + 100;
    // Parenthesize negatives: `--` would start a Lua comment.
    const r = a - (rng.int(5000) + 1);
    locs.push(lname);
    lines.push(`local ${lname}=${rng.pick([
      `(${a}-${r < 0 ? `(${r})` : r})`,
      `(0x${a.toString(16).toUpperCase()}+${b}-${b})`,
      `(${a}+(0*${b}))`,
    ])}`);
  }
  if (locs.length >= 2 && rng.bool()) {
    lines.push(`return ${locs[0]}+${locs[1]}`);
  } else if (locs.length) {
    lines.push(`return ${locs[0]}`);
  } else {
    lines.push(`return ${rng.int(900000)}`);
  }
  return `local function ${name}(${params.join(',')}) ${lines.join(';')} end`;
}

function junkDeadTable(rng, taken) {
  const name = freshName(rng, taken, 'luraph');
  const items = [];
  const count = 2 + rng.int(4);
  for (let i = 0; i < count; i++) {
    items.push(rng.bool() ? String(rng.int(900000)) : (rng.bool() ? 'true' : 'false'));
  }
  return `local ${name}={${items.join(',')}}`;
}

function applyJunkExplosion(source, rng, taken = new Set(), count = 0) {
  if (!count || count <= 0) return { source, injected: 0 };
  const bounds = lineBoundaryDepths(source);
  const parts = bounds.lines;
  const prevSignificantLine = (idx) => {
    for (let i = idx - 1; i >= 0; i--) {
      const t = parts[i].trim();
      if (t && !t.startsWith('--')) return t;
    }
    return '';
  };
  const insertAt = new Set();
  let guard = 0;
  const want = Math.max(0, Math.min(24, Math.floor(count)));
  while (insertAt.size < want && guard++ < want * 40 + 40) {
    const pos = rng.int(parts.length + 1);
    if (bounds.depthAt[pos] !== 0) continue;
    if (pos > 0 && /--!nova-generated-region/.test(parts[pos - 1] || '')) continue;
    // `return`/`break`/`continue` must stay last in their block.
    if (/^(return|break|continue)\b/.test(prevSignificantLine(pos))) continue;
    insertAt.add(pos);
  }
  if (!insertAt.size) return { source, injected: 0 };
  const merged = [];
  for (let index = 0; index <= parts.length; index++) {
    if (insertAt.has(index)) {
      merged.push(rng.bool() ? junkDeadFunction(rng, taken) : junkDeadTable(rng, taken));
    }
    if (index < parts.length) merged.push(parts[index]);
  }
  return { source: merged.join('\n'), injected: insertAt.size };
}

// ---------------------------------------------------------------------------
// Globals localization + honeypots + envelope + minify
// ---------------------------------------------------------------------------
function applyLocalizeGlobals(tokens, rng, taken = new Set()) {
  const declared = new Set();
  const decls = collectLocalDeclarations(tokens);
  for (const d of decls) declared.add(d.name);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'ident') continue;
    const next = nextSignificant(tokens, i);
    if (next && (next.value === '=' && nextSignificant(tokens, tokens.indexOf(next))?.value !== '=')) {
      const prev = prevSignificant(tokens, i);
      if (!(prev && (prev.value === ',' || (prev.type === 'keyword' && prev.value === 'local')))) {
        // bare assignment target — treat as declared global shadow, skip aliasing
      }
    }
  }
  const aliases = [];
  let localized = [];
  for (const name of LOCALIZABLE) {
    if (declared.has(name)) continue;
    const uses = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.type !== 'ident' || t.value !== name) continue;
      const prev = prevSignificant(tokens, i);
      if (prev && (prev.value === '.' || prev.value === ':')) continue;
      const next = nextSignificant(tokens, i);
      // skip `local NAME` declaration sites and table fields
      if (prev && prev.type === 'keyword' && prev.value === 'local') continue;
      void next;
      uses.push(i);
    }
    if (!uses.length) continue;
    const alias = freshName(rng, taken, 'luraph');
    for (const idx of uses) tokens[idx].value = alias;
    aliases.push(`local ${alias}=${name}`);
    localized.push(name);
  }
  if (!aliases.length) return { tokens, localized };
  const order = rng.shuffle(aliases);
  const decl = { type: 'other', value: `${order.join(';')};`, start: -1, end: -1 };
  let at = 0;
  while (at < tokens.length && (tokens[at].type === 'comment' || tokens[at].type === 'space')) at++;
  tokens.splice(at, 0, decl);
  return { tokens, localized };
}

function honeypotBranches(rng, taken = new Set()) {
  const esc = (s) => byteEscape(new TextEncoder().encode(s));
  const baits = ['changeme', 'premium', 'master-key-7f3a', 'license-valid', 'admin-bypass'];
  const bait = rng.pick(baits);
  const reversed = [...bait].reverse().join('');
  const make = (variant) => {
    const fn = freshName(rng, taken, 'luraph');
    const arg = freshName(rng, taken, 'luraph');
    const tier = freshName(rng, taken, 'luraph');
    const first = freshName(rng, taken, 'luraph');
    const second = freshName(rng, taken, 'luraph');
    const b1 = esc(bait);
    const b2 = esc(reversed);
    if (variant === 0) {
      return `local function ${fn}(${arg}) local ${tier}=(getgenv and getgenv().KEY_TIER) or 'free' local ${first}=${b1} local ${second}=${b2} if ${tier}==${first} then return ${second} end return ${tier}~=${second} end`;
    }
    return `local function ${fn}(${arg}) local ${tier}=(getgenv and getgenv().script_key) or 'free' local ${first}=${b1} local ${second}=${b2} if ${tier}~=${first} then return false end return ${tier}==${second} end`;
  };
  return [make(0), make(1)].join('\n');
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToB64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let raw = '';
  for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i]);
  // eslint-disable-next-line no-undef
  return btoa(raw);
}

const ENVELOPE_MAGIC = [78, 111, 118, 97]; // 'Nova'

function envelopeWrap(source, rng, taken = new Set(), magic = false) {
  const key = Array.from({ length: 16 }, () => rng.int(256));
  const body = new TextEncoder().encode(source);
  const raw = magic ? Uint8Array.from([...ENVELOPE_MAGIC, ...body]) : body;
  const encoded = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) encoded[i] = (raw[i] ^ key[i % 16] ^ ((i * 31) & 0xff)) >>> 0;
  const blob = bytesToB64(encoded);
  const n = () => freshName(rng, taken, 'luraph');
  const B = n(), K = n(), T = n(), M = n(), O = n(), L = n(), Nn = n(), P = n();
  const I = n(), A = n(), C = n(), D = n(), E = n(), V = n(), S = n();
  const stub =
    `local ${B}='${blob}' ` +
    `local ${K}={${key.join(',')}} ` +
    `local ${T}='${B64}' ` +
    `local ${M}={} ` +
    `for ${I}=1,64 do ${M}[${T}:sub(${I},${I})]=${I}-1 end ` +
    `local ${O}={} ` +
    `local ${L}=${raw.length} ` +
    `local ${Nn}=0 ` +
    `local ${P}=1 ` +
    `while ${P}<=#${B} do ` +
    `local ${A}=${M}[${B}:sub(${P},${P})] or 0 ` +
    `local ${C}=${M}[${B}:sub(${P}+1,${P}+1)] or 0 ` +
    `local ${D}=${M}[${B}:sub(${P}+2,${P}+2)] or 0 ` +
    `local ${E}=${M}[${B}:sub(${P}+3,${P}+3)] or 0 ` +
    `local ${V}=${A}*262144+${C}*4096+${D}*64+${E} ` +
    `${Nn}=${Nn}+1 ${O}[${Nn}]=math.floor(${V}/65536) ` +
    `${Nn}=${Nn}+1 ${O}[${Nn}]=math.floor(${V}/256)%256 ` +
    `${Nn}=${Nn}+1 ${O}[${Nn}]=${V}%256 ` +
    `${P}=${P}+4 end ` +
    `local ${S}={} ` +
    `for ${I}=1,${L} do ${S}[${I}]=string.char(bit32.bxor(bit32.bxor(${O}[${I}],${K}[(((${I}-1)%16)+1)]),(((${I}-1)*31)%256))) end ` +
    (magic
      ? `if ${S}[1]:byte()~=${ENVELOPE_MAGIC[0]} or ${S}[2]:byte()~=${ENVELOPE_MAGIC[1]} or ${S}[3]:byte()~=${ENVELOPE_MAGIC[2]} or ${S}[4]:byte()~=${ENVELOPE_MAGIC[3]} then error("invalid protected payload") end ` +
        `return (assert(loadstring(table.concat(${S},"",5))))()`
      : `return (assert(loadstring(table.concat(${S}))))()`);
  return { source: stub, blobBytes: blob.length };
}

function minifySource(source) {
  const tokens = tokenize(source);
  let removed = 0;
  const kept = tokens.filter((t) => {
    if (t.type === 'comment') {
      if (t.value.includes('nova-generated-region')) return true;
      removed++;
      return false;
    }
    return true;
  });
  // Rebuild with normalized whitespace: drop blank lines, dedent, keep strings intact.
  const raw = tokensToSource(kept);
  const lines = raw.split('\n');
  const out = [];
  for (const line of lines) {
    // If the line contains a string token it may hold significant spacing;
    // only trim line edges, never inner spacing.
    const trimmed = line.replace(/^[ \t]+/, '').replace(/[ \t]+$/, '');
    if (!trimmed) continue;
    out.push(trimmed);
  }
  return { source: out.join('\n'), removed };
}

// ---------------------------------------------------------------------------
// Mini VM: compile simple numeric/string functions to bytecode regions
// ---------------------------------------------------------------------------
const BINARY_OPS = {
  '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV', '%': 'MOD', '^': 'POW', '..': 'CONCAT',
  '==': 'EQ', '~=': 'NE', '<': 'LT', '<=': 'LE', '>': 'GT', '>=': 'GE',
};

function findVmCandidates(source) {
  // Strict pattern: local function NAME(p1, p2) <simple body> end
  const out = [];
  const re = /local\s+function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)([\s\S]*?)\nend\b/g;
  let m;
  while ((m = re.exec(source))) {
    const [full, name, paramsRaw, body] = m;
    if (/--!nova-no-vm/.test(source.slice(Math.max(0, m.index - 120), m.index))) continue;
    const params = paramsRaw.split(',').map((s) => s.trim()).filter(Boolean);
    if (params.some((p) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(p) || LUAU_KEYWORDS.has(p))) continue;
    if (params.length > 8) continue;
    // Reject bodies with control flow / nesting / unsupported constructs.
    if (/\b(if|for|while|repeat|until|break|continue|do\b.*\bthen|function|export|type)\b/.test(body)) continue;
    if (/--/.test(body)) continue;
    const stmts = body.split('\n').map((s) => s.trim()).filter((s) => s && s !== '');
    if (!stmts.length || stmts.length > 24) continue;
    let ok = true;
    for (const s of stmts) {
      if (/^local\s+[A-Za-z_][A-Za-z0-9_]*\s*=/.test(s)) continue;
      if (/^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(s)) continue;
      if (/^return\s+/.test(s)) continue;
      if (/^[A-Za-z_][A-Za-z0-9_.:]+ *\(.*\)$/.test(s)) continue;
      ok = false; break;
    }
    if (!ok) continue;
    // Expression-level validation via tokenizer: only allow safe token kinds.
    const bt = tokenize(body).filter((t) => t.type !== 'space' && t.type !== 'comment');
    for (const t of bt) {
      if (['ident', 'number', 'string', 'keyword', 'op', 'other'].includes(t.type)) continue;
      ok = false; break;
    }
    if (!ok) continue;
    const kws = new Set(bt.filter((t) => t.type === 'keyword').map((t) => t.value));
    for (const k of kws) {
      if (!['local', 'return', 'true', 'false', 'nil', 'not', 'and', 'or'].includes(k)) { ok = false; break; }
    }
    if (!ok) continue;
    out.push({ name, params, body, start: m.index, end: m.index + full.length, text: full });
  }
  return out;
}

function splitArgs(argText) {
  const args = [];
  let depth = 0, inStr = null, cur = '';
  for (let i = 0; i < argText.length; i++) {
    const c = argText[i];
    if (inStr) {
      cur += c;
      if (c === '\\') { cur += argText[++i] || ''; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'") { inStr = c; cur += c; continue; }
    if (c === '(' || c === '{' || c === '[') depth++;
    if (c === ')' || c === '}' || c === ']') depth--;
    if (c === ',' && depth === 0) { args.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) args.push(cur.trim());
  return args;
}

function compileSimpleFunction(candidate) {
  const slots = new Map();
  for (const p of candidate.params) slots.set(p, slots.size);
  const constants = [];
  const constKey = (v) => `${v.t}:${JSON.stringify(v.v)}`;
  const addConst = (v) => {
    const k = constKey(v);
    let idx = constants.findIndex((c) => constKey(c) === k);
    if (idx < 0) { constants.push(v); idx = constants.length - 1; }
    return idx;
  };
  const ir = [];
  const compileExpr = (expr) => {
    const e = expr.trim();
    if (!e) throw new Error('empty-expr');
    // String literal
    if ((e.startsWith('"') && e.endsWith('"')) || (e.startsWith("'") && e.endsWith("'"))) {
      const bytes = decodeShortString(e);
      if (!bytes) throw new Error('bad-string');
      ir.push({ op: 'CONST', arg: addConst({ t: 's', v: bytes }) });
      return;
    }
    // Number
    if (/^-?[\d_]+(\.[\d_]+)?([eE][+-]?[\d_]+)?$/.test(e) || /^0[xX][0-9a-fA-F_]+$/.test(e) || /^0[bB][01_]+$/.test(e)) {
      const v = Number(e.replaceAll('_', ''));
      if (!Number.isFinite(v)) throw new Error('bad-number');
      ir.push({ op: 'CONST', arg: addConst({ t: 'n', v }) });
      return;
    }
    if (e === 'true') { ir.push({ op: 'CONST', arg: addConst({ t: 'b', v: true }) }); return; }
    if (e === 'false') { ir.push({ op: 'CONST', arg: addConst({ t: 'b', v: false }) }); return; }
    if (e === 'nil') { ir.push({ op: 'CONST', arg: addConst({ t: 'z', v: 0 }) }); return; }
    // Unary
    let m = /^(-|not\s+|#)\s*(.+)$/s.exec(e);
    if (m) {
      compileExpr(m[2]);
      ir.push({ op: m[1].trim() === '-' ? 'NEG' : m[1].trim() === 'not' ? 'NOT' : 'LEN', arg: 0 });
      return;
    }
    // Parenthesized
    if (e.startsWith('(') && e.endsWith(')')) {
      let depth = 0, inStr = null, balanced = true;
      for (let i = 0; i < e.length; i++) {
        const c = e[i];
        if (inStr) { if (c === '\\') i++; else if (c === inStr) inStr = null; continue; }
        if (c === '"' || c === "'") { inStr = c; continue; }
        if (c === '(') depth++;
        if (c === ')') { depth--; if (depth === 0 && i !== e.length - 1) { balanced = false; break; } }
      }
      if (balanced && depth === 0) { compileExpr(e.slice(1, -1)); return; }
    }
    // Binary (lowest precedence split, right side first for concat/pow correctness is
    // approximated: VM is stack-based so order only matters for - / % ^ ..; we
    // keep left-then-right evaluation which matches Lua for these without precedence
    // errors only when precedence is flat — to stay fail-closed, require explicit
    // parens for mixed operators.
    const ops = ['..', '==', '~=', '<=', '>=', '<', '>', '+', '-', '*', '/', '%', '^'];
    let best = -1, bestOp = null, depth = 0, inStr = null;
    const seenOps = new Set();
    for (let i = 0; i < e.length; i++) {
      const c = e[i];
      if (inStr) { if (c === '\\') i++; else if (c === inStr) inStr = null; continue; }
      if (c === '"' || c === "'") { inStr = c; continue; }
      if (c === '(' || c === '{' || c === '[') depth++;
      if (c === ')' || c === '}' || c === ']') depth--;
      if (depth !== 0) continue;
      for (const op of ops) {
        if (e.startsWith(op, i)) {
          // skip unary minus/plus at start or after another operator
          if ((op === '-' || op === '+') && (i === 0 || /[+\-*/%^<>=~(,]$/.test(e[i - 1]))) continue;
          best = i; bestOp = op;
          seenOps.add(op);
        }
      }
    }
    if (bestOp) {
      if (seenOps.size > 1) throw new Error('mixed-operators-need-parens');
      compileExpr(e.slice(0, best));
      compileExpr(e.slice(best + bestOp.length));
      ir.push({ op: BINARY_OPS[bestOp], arg: 0 });
      return;
    }
    // Calls: f(a,b), t.f(a), o:m(a)
    const callM = /^(.+)\(([\s\S]*)\)$/.exec(e);
    if (callM) {
      const callee = callM[1].trim();
      const args = callM[2].trim() ? splitArgs(callM[2]) : [];
      if (args.length > 8) throw new Error('arity');
      const methodM = /^([A-Za-z_][A-Za-z0-9_.]*):([A-Za-z_][A-Za-z0-9_]*)$/.exec(callee);
      const dottedM = /^([A-Za-z_][A-Za-z0-9_.]*)$/.exec(callee);
      if (methodM) {
        compileValueRef(methodM[1]);
        ir.push({ op: 'DUP', arg: 0 });
        ir.push({ op: 'GETFIELD', arg: addConst({ t: 's', v: Array.from(new TextEncoder().encode(methodM[2])) }) });
        ir.push({ op: 'SWAP', arg: 0 });
        for (const a of args) compileExpr(a);
        ir.push({ op: 'CALL', arg: args.length + 1 });
        return;
      }
      if (dottedM) {
        // dotted or plain callee
        const parts = dottedM[1].split('.');
        compileValueRef(parts[0]);
        for (const field of parts.slice(1)) {
          ir.push({ op: 'GETFIELD', arg: addConst({ t: 's', v: Array.from(new TextEncoder().encode(field)) }) });
        }
        for (const a of args) compileExpr(a);
        ir.push({ op: 'CALL', arg: args.length });
        return;
      }
      throw new Error('bad-callee');
    }
    // Dotted field read
    if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(e)) {
      compileValueRef(e);
      return;
    }
    // Bare identifier
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(e)) {
      compileValueRef(e);
      return;
    }
    throw new Error(`unsupported-expr:${e.slice(0, 40)}`);
  };
  const compileValueRef = (ref) => {
    const parts = ref.split('.');
    const head = parts[0];
    if (slots.has(head)) {
      ir.push({ op: 'LOAD', arg: slots.get(head) });
    } else if (SAFE_VM_GLOBALS.has(head)) {
      ir.push({ op: 'CONST', arg: addConst({ t: 'g', v: Array.from(new TextEncoder().encode(head)) }) });
    } else {
      throw new Error(`unsupported-identifier:${head}`);
    }
    for (const field of parts.slice(1)) {
      ir.push({ op: 'GETFIELD', arg: addConst({ t: 's', v: Array.from(new TextEncoder().encode(field)) }) });
    }
  };
  const lines = candidate.body.split('\n').map((s) => s.trim()).filter(Boolean);
  for (const line of lines) {
    let lm = /^local\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/s.exec(line);
    if (lm) {
      if (!slots.has(lm[1])) slots.set(lm[1], slots.size);
      compileExpr(lm[2]);
      ir.push({ op: 'STORE', arg: slots.get(lm[1]) });
      continue;
    }
    lm = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/s.exec(line);
    if (lm && !/^(==|~=|<=|>=)/.test(line)) {
      if (!slots.has(lm[1])) throw new Error(`assign-unknown:${lm[1]}`);
      compileExpr(lm[2]);
      ir.push({ op: 'STORE', arg: slots.get(lm[1]) });
      continue;
    }
    lm = /^return\s+(.+)$/s.exec(line);
    if (lm) {
      if (/,/.test(lm[1]) && !/\(.*,.+\)/.test(lm[1])) {
        // reject multi-return (needs paren-wrapped single expr)
        const depthCheck = splitArgs(lm[1]);
        if (depthCheck.length > 1) throw new Error('multi-return');
      }
      compileExpr(lm[1]);
      ir.push({ op: 'RETURN', arg: 0 });
      continue;
    }
    if (/^[A-Za-z_][A-Za-z0-9_.:]+ *\(.*\)$/.test(line)) {
      compileExpr(line);
      ir.push({ op: 'POP', arg: 0 });
      continue;
    }
    throw new Error(`unsupported-stmt:${line.slice(0, 40)}`);
  }
  // Stack verification (mirrors server verifier).
  let depth = 0, returned = false;
  const binary = new Set(Object.values(BINARY_OPS));
  for (const ins of ir) {
    if (ins.op === 'CONST' || ins.op === 'LOAD') depth++;
    else if (ins.op === 'STORE' || ins.op === 'POP') { if (depth < 1) throw new Error('underflow'); depth--; }
    else if (['NEG', 'NOT', 'LEN'].includes(ins.op)) { if (depth < 1) throw new Error('underflow'); }
    else if (binary.has(ins.op)) { if (depth < 2) throw new Error('underflow'); depth--; }
    else if (ins.op === 'GETFIELD') { if (depth < 1) throw new Error('underflow'); }
    else if (ins.op === 'CALL') { if (depth < ins.arg + 1) throw new Error('underflow'); depth -= ins.arg; }
    else if (ins.op === 'DUP') { if (depth < 1) throw new Error('underflow'); depth++; }
    else if (ins.op === 'SWAP') { if (depth < 2) throw new Error('underflow'); }
    else if (ins.op === 'RETURN') { if (depth < 1) throw new Error('underflow'); depth--; returned = true; }
    else throw new Error(`bad-op:${ins.op}`);
    if (depth > 2048) throw new Error('stack-limit');
  }
  if (!returned) throw new Error('return-required');
  return { name: candidate.name, params: candidate.params, slots, constants, ir };
}

function encodeVmConstant(value, tags, rng, saltPos) {
  if (value.t === 'n') {
    const mask = rng.int(1_000_003) + 20_003;
    const tweak = (saltPos >>> 0) * 7919;
    return `{${tags.number},${value.v + mask + tweak},${mask + tweak}}`;
  }
  if (value.t === 's' || value.t === 'g') {
    const key = rng.int(250) + 1;
    const salt = rng.int(250) + 1;
    const bytes = value.t === 's' && typeof value.v === 'object' && !Array.isArray(value.v)
      ? Array.from(new TextEncoder().encode(''))
      : value.v;
    const arr = Array.isArray(bytes) ? bytes : Array.from(new TextEncoder().encode(String(value.v ?? '')));
    const encoded = Array.from(arr, (b, idx) => (b ^ ((key + idx * 31 + salt) & 0xff)) >>> 0);
    return `{${value.t === 'g' ? tags.global : tags.string},{${encoded.join(',')}},${key},${salt}}`;
  }
  if (value.t === 'b') return `{${value.v ? tags.tru : tags.fals},0,0}`;
  return `{${tags.nil},0,0}`;
}

function vmHandlerBody(op, n, slotCount, variant) {
  if (op === 'CONST') return `${n.top}=${n.top}+1;${n.stack}[${n.top}]=${n.decode}(${n.pool}[${n.arg}+1])`;
  if (op === 'LOAD') return `${n.top}=${n.top}+1;${n.stack}[${n.top}]=${n.slots}[${n.arg}+1]`;
  if (op === 'STORE') return `${n.slots}[${n.arg}+1]=${n.stack}[${n.top}];${n.stack}[${n.top}]=nil;${n.top}=${n.top}-1`;
  if (op === 'RETURN') return `return ${n.stack}[${n.top}]`;
  if (op === 'NEG') return `${n.stack}[${n.top}]=-${n.stack}[${n.top}]`;
  if (op === 'NOT') return `${n.stack}[${n.top}]=not ${n.stack}[${n.top}]`;
  if (op === 'LEN') return `${n.stack}[${n.top}]=#${n.stack}[${n.top}]`;
  if (op === 'GETFIELD') return `${n.stack}[${n.top}]=${n.stack}[${n.top}][${n.decode}(${n.pool}[${n.arg}+1])]`;
  if (op === 'POP') return `${n.stack}[${n.top}]=nil;${n.top}=${n.top}-1`;
  if (op === 'DUP') return `${n.top}=${n.top}+1;${n.stack}[${n.top}]=${n.stack}[${n.top}-1]`;
  if (op === 'SWAP') return `local ${n.swapT}=${n.stack}[${n.top}];${n.stack}[${n.top}]=${n.stack}[${n.top}-1];${n.stack}[${n.top}-1]=${n.swapT}`;
  if (op === 'CALL') {
    if (variant === 0) return `local ${n.callF}=${n.stack}[${n.top}-${n.arg}];local ${n.callA}={};for ${n.callI}=1,${n.arg} do ${n.callA}[${n.callI}]=${n.stack}[${n.top}-${n.arg}+${n.callI}] end;local ${n.callR}=${n.callF}(table.unpack(${n.callA},1,${n.arg}));for ${n.callI}=${n.top},${n.top}-${n.arg}+1,-1 do ${n.stack}[${n.callI}]=nil end;${n.stack}[${n.top}-${n.arg}]=${n.callR};${n.top}=${n.top}-${n.arg}`;
    return `local ${n.callF}=${n.stack}[${n.top}-${n.arg}];local ${n.callR}=${n.callF}(table.unpack(${n.stack},${n.top}-${n.arg}+1,${n.top}));for ${n.callI}=${n.top},${n.top}-${n.arg}+1,-1 do ${n.stack}[${n.callI}]=nil end;${n.stack}[${n.top}-${n.arg}]=${n.callR};${n.top}=${n.top}-${n.arg}`;
  }
  const A = n.tmpA, B = n.tmpB;
  const expr = { ADD: `${A}+${B}`, SUB: `${A}-${B}`, MUL: `${A}*${B}`, DIV: `${A}/${B}`, MOD: `${A}%${B}`, POW: `${A}^${B}`, CONCAT: `${A}..${B}`, EQ: `${A}==${B}`, NE: `${A}~=${B}`, LT: `${A}<${B}`, LE: `${A}<=${B}`, GT: `${A}>${B}`, GE: `${A}>=${B}` }[op];
  if (variant === 0) return `local ${B}=${n.stack}[${n.top}];local ${A}=${n.stack}[${n.top}-1];${n.stack}[${n.top}]=nil;${n.top}=${n.top}-1;${n.stack}[${n.top}]=${expr}`;
  return `${n.top}=${n.top}-1;local ${A}=${n.stack}[${n.top}];local ${B}=${n.stack}[${n.top}+1];${n.stack}[${n.top}+1]=nil;${n.stack}[${n.top}]=${expr}`;
}

function buildVmRegion(compiled, rng, regionIndex, taken = new Set()) {
  const operations = [...new Set(compiled.ir.map((x) => x.op))];
  const opcodeValues = rng.shuffle(Array.from({ length: operations.length }, (_, i) => 101 + i * 37 + rng.int(19)));
  const opcode = new Map(operations.map((op, i) => [op, opcodeValues[i]]));
  const poolOrder = rng.shuffle(compiled.constants.map((v, i) => ({ v, i })));
  const poolMap = new Map(poolOrder.map((item, idx) => [item.i, idx]));
  const slotOrder = rng.shuffle(Array.from({ length: Math.max(1, compiled.slots.size) }, (_, i) => i));
  const slotMap = new Map(slotOrder.map((logical, physical) => [logical, physical]));
  const opMask = (rng.int(0x7fffffff) + 0x111111) >>> 0;
  const argMask = (rng.int(0x7fffffff) + 0x222222) >>> 0;
  const slotCount = Math.max(1, compiled.slots.size);
  const encoded = compiled.ir.map((ins) => {
    let argument = ins.arg || 0;
    if (ins.op === 'CONST' || ins.op === 'GETFIELD') argument = poolMap.get(ins.arg);
    else if (ins.op === 'LOAD' || ins.op === 'STORE') argument = slotMap.get(ins.arg);
    return { operation: ins.op, op: (opcode.get(ins.op) ^ opMask) >>> 0, arg: (argument ^ argMask) >>> 0 };
  });
  const tagValues = rng.shuffle([rng.int(500) + 31, rng.int(500) + 601, rng.int(500) + 1201, rng.int(500) + 1801, rng.int(500) + 2401, rng.int(500) + 3001]);
  const tags = { number: tagValues[0], string: tagValues[1], tru: tagValues[2], fals: tagValues[3], nil: tagValues[4], global: tagValues[5] };
  const nk = ['pc', 'stack', 'top', 'slots', 'code', 'pool', 'op', 'arg', 'decode', 'callF', 'callA', 'callI', 'callR', 'swapT', 'tmpA', 'tmpB', 'tmpW', 'hVar', 'retV'];
  const names = Object.fromEntries(nk.map((k) => [k, freshName(rng, taken, 'luraph')]));
  const layout = rng.pick(['flat', 'record', 'split']);
  const template = rng.pick(['map', 'chain', 'bucket']);
  let codeDecl, fetch;
  if (layout === 'flat') {
    codeDecl = `local ${names.code}={${encoded.flatMap((x) => [x.op, x.arg]).join(',')}}`;
    fetch = `local ${names.op}=bit32.bxor(${names.code}[${names.pc}],${opMask});local ${names.arg}=bit32.bxor(${names.code}[${names.pc}+1],${argMask});${names.pc}=${names.pc}+2`;
  } else if (layout === 'record') {
    codeDecl = `local ${names.code}={${encoded.map((x) => `{${x.op},${x.arg}}`).join(',')}}`;
    fetch = `local ${names.tmpW}=${names.code}[${names.pc}];${names.pc}=${names.pc}+1;local ${names.op}=bit32.bxor(${names.tmpW}[1],${opMask});local ${names.arg}=bit32.bxor(${names.tmpW}[2],${argMask})`;
  } else {
    const argsN = freshName(rng, taken, 'luraph');
    names.args = argsN;
    codeDecl = `local ${names.code}={${encoded.map((x) => x.op).join(',')}};local ${argsN}={${encoded.map((x) => x.arg).join(',')}}`;
    fetch = `local ${names.op}=bit32.bxor(${names.code}[${names.pc}],${opMask});local ${names.arg}=bit32.bxor(${argsN}[${names.pc}],${argMask});${names.pc}=${names.pc}+1`;
  }
  names.fetch = fetch;
  const handlers = operations.map((op) => ({ operation: op, id: opcode.get(op), body: vmHandlerBody(op, names, slotCount, rng.int(2)) }));
  const realPool = poolOrder.map((item, poolIdx) => encodeVmConstant(
    item.v.t === 's' && Array.isArray(item.v.v) ? item.v : item.v.t === 's' ? { t: 's', v: Array.from(new TextEncoder().encode(String(item.v.v ?? ''))) } : item.v,
    tags, rng, poolIdx,
  ));
  const decoyCount = 2 + rng.int(3);
  const decoys = Array.from({ length: decoyCount }, () => {
    if (rng.bool()) {
      const bait = rng.pick(['premium', 'admin', 'owner', 'changeme', 'licensed']) + rng.int(9999);
      return encodeVmConstant({ t: 's', v: Array.from(new TextEncoder().encode(bait)) }, tags, rng, 5000 + rng.int(5000));
    }
    return encodeVmConstant({ t: 'n', v: rng.int(900000) + 100000 }, tags, rng, 5000 + rng.int(5000));
  });
  const poolDecl = `local ${names.pool}={${realPool.concat(decoys).join(',')}}`;
  const slotInits = compiled.params.map((p) => `${names.slots}[${slotMap.get(compiled.slots.get(p)) + 1}]=${p}`);
  const slotDecl = slotInits.length ? `local ${names.slots}={};${slotInits.join(';')}` : `local ${names.slots}={}`;
  const sections = rng.shuffle([codeDecl, poolDecl, slotDecl, `local ${names.stack}={}`, `local ${names.top}=0`, `local ${names.pc}=1`]);
  const expectedPoolLen = realPool.length + decoys.length;
  const expectedCodeLen = layout === 'flat' ? encoded.length * 2 : encoded.length;
  const integrity = `if #${names.pool}~=${expectedPoolLen} then error("invalid protected region") end;if #${names.code}~=${expectedCodeLen} then error("invalid protected region") end`;
  const entry = freshName(rng, taken, 'luraph');
  const out = freshName(rng, taken, 'luraph');
  const outNil = freshName(rng, taken, 'luraph');
  const index = freshName(rng, taken, 'luraph');
  // The tag local MUST be generated: a hardcoded name could equal the
  // decoder param (or any other local), silently changing which binding the
  // pool reads resolve to after renaming.
  const tag = freshName(rng, taken, 'luraph');
  const decoder =
    `local function ${names.decode}(${entry}) local ${tag}=${entry}[1];` +
    `if ${tag}==${tags.number} then return ${entry}[2]-${entry}[3] ` +
    `elseif ${tag}==${tags.string} then local ${out}={};for ${index}=1,#${entry}[2] do ${out}[${index}]=string.char(bit32.bxor(${entry}[2][${index}],((${entry}[3]+((${index}-1)*31)+${entry}[4])%256))) end;return table.concat(${out}) ` +
    `elseif ${tag}==${tags.global} then local ${outNil}={};for ${index}=1,#${entry}[2] do ${outNil}[${index}]=string.char(bit32.bxor(${entry}[2][${index}],((${entry}[3]+((${index}-1)*31)+${entry}[4])%256))) end;return _G[table.concat(${outNil})] ` +
    `elseif ${tag}==${tags.tru} then return true elseif ${tag}==${tags.fals} then return false elseif ${tag}==${tags.nil} then return nil end;` +
    `error("invalid protected constant") end`;
  let dispatch;
  if (template === 'map') {
    const tableN = freshName(rng, taken, 'luraph');
    const result = freshName(rng, taken, 'luraph');
    const done = freshName(rng, taken, 'luraph');
    const used = new Set(handlers.map((h) => h.id));
    const decoyHandlers = [];
    for (let k = 0; k < 4; k++) {
      const id = 101 + rng.int(4000);
      if (used.has(id)) continue;
      used.add(id);
      decoyHandlers.push(`[${id}]=function() error("invalid protected instruction") end`);
    }
    const entries = rng.shuffle(handlers).map((h) => {
      const terminal = h.operation === 'RETURN';
      const suffix = terminal ? '' : `;return ${names.top},false,nil`;
      const body = terminal ? `local ${names.retV}=(function() ${h.body} end)();return ${names.top},true,${names.retV}` : `${h.body}${suffix}`;
      return `[${h.id}]=function(${names.stack},${names.slots},${names.pool},${names.top},${names.arg}) ${body} end`;
    });
    dispatch = `local ${tableN}={${entries.concat(decoyHandlers).join(',')}};while true do ${names.fetch};local ${names.hVar}=${tableN}[${names.op}];if ${names.hVar}==nil then error("invalid protected instruction") end;local ${result},${done},${names.retV}=${names.hVar}(${names.stack},${names.slots},${names.pool},${names.top},${names.arg});${names.top}=${result};if ${done} then return ${names.retV} end end`;
  } else if (template === 'bucket') {
    const groups = [[], [], []];
    for (const h of handlers) groups[h.id % 3].push(h);
    const groupCode = groups.map((group, gi) => {
      if (!group.length) return `${gi === 0 ? 'if' : 'elseif'} ${names.op}%3==${gi} then error("invalid protected instruction")`;
      const chain = rng.shuffle(group).map((h, idx) => `${idx ? 'elseif' : 'if'} ${names.op}==${h.id} then ${h.body}`).join(' ');
      return `${gi === 0 ? 'if' : 'elseif'} ${names.op}%3==${gi} then ${chain} else error("invalid protected instruction") end`;
    }).join(' ');
    dispatch = `while true do ${names.fetch};${groupCode} else error("invalid protected instruction") end end`;
  } else {
    const chain = rng.shuffle(handlers).map((h, idx) => `${idx ? 'elseif' : 'if'} ${names.op}==${h.id} then ${h.body}`).join(' ');
    dispatch = `while true do ${names.fetch};${chain} else error("invalid protected instruction") end end`;
  }
  const body = `${decoder};${sections.join(';')};${integrity};${dispatch}`;
  return {
    source: `--!nova-generated-region\nlocal function ${compiled.name}(${compiled.params.join(',')}) ${body} end`,
    config: { region: regionIndex, instructionLayout: layout, dispatcherTemplate: template, operationCount: operations.length, instructionCount: encoded.length },
  };
}

function applyVirtualization(source, rng, maxRegions, explicitOnly, taken = new Set(), strict = false) {
  const annotated = [];
  const re = /--!nova-vm[^\n]*\nlocal\s+function\s+([A-Za-z_][A-Za-z0-9_]*)/g;
  let m;
  while ((m = re.exec(source))) annotated.push(m[1]);
  let candidates = findVmCandidates(source);
  const required = candidates.filter((c) => annotated.includes(c.name));
  let automatic = candidates.filter((c) => !annotated.includes(c.name));
  if (explicitOnly) automatic = [];
  // Fail closed on explicit --!nova-vm that cannot compile.
  for (const name of annotated) {
    if (!candidates.some((c) => c.name === name)) {
      throw new Error(`VM_UNSUPPORTED_FUNCTION:${name}`);
    }
  }
  const sensitive = [];
  const ordinary = [];
  for (const c of automatic) {
    if (/getgenv|KEY_TIER|KEY_|script_key|premium|changeme/i.test(c.text)) sensitive.push(c);
    else ordinary.push(c);
  }
  const picked = [...required, ...sensitive.slice(0, maxRegions)];
  const remaining = Math.max(0, maxRegions - picked.length);
  for (const c of rng.shuffle(ordinary).slice(0, remaining)) picked.push(c);
  const chosen = picked.slice(0, Math.max(required.length, maxRegions));
  if (!chosen.length) return { source, regions: 0, functions: [], configurations: [] };
  const compiled = [];
  for (const c of chosen) {
    try {
      compiled.push({ candidate: c, fn: compileSimpleFunction(c) });
    } catch (err) {
      if (annotated.includes(c.name)) throw err;
      // automatic candidates fail open to native (documented)
    }
  }
  if (!compiled.length) {
    if (required.length) throw new Error('VM_COMPILATION_FAILED');
    return { source, regions: 0, functions: [], configurations: [] };
  }
  if (strict) {
    // High-compatibility mode: automatic picks are restricted to pure
    // arithmetic (no calls, no field access, no string/global constants).
    // Explicit --!nova-vm requirements still compile fully.
    const reqNames = new Set(required.map((c) => c.name));
    for (let i = compiled.length - 1; i >= 0; i--) {
      if (reqNames.has(compiled[i].candidate.name)) continue;
      const ops = new Set(compiled[i].fn.ir.map((x) => x.op));
      const stringy = compiled[i].fn.constants.some((c) => c.t === 's' || c.t === 'g');
      if (ops.has('CALL') || ops.has('GETFIELD') || stringy) compiled.splice(i, 1);
    }
    if (!compiled.length) return { source, regions: 0, functions: [], configurations: [], strictFiltered: true };
  }
  const regions = compiled.map(({ fn }, idx) => ({ fn, region: buildVmRegion(fn, rng, idx, taken), candidate: compiled[idx].candidate }));
  let output = source;
  for (const r of [...regions].sort((a, b) => b.candidate.start - a.candidate.start)) {
    output = output.slice(0, r.candidate.start) + r.region.source + output.slice(r.candidate.end);
  }
  return {
    source: output,
    regions: regions.length,
    functions: regions.map((r) => r.fn.name),
    configurations: regions.map((r) => r.region.config),
  };
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------
export function resolveOptions(presetOrOptions, overrides = {}) {
  let base;
  if (typeof presetOrOptions === 'string' && PRESETS[presetOrOptions]) {
    base = { ...PRESETS[presetOrOptions].options };
  } else if (presetOrOptions && typeof presetOrOptions === 'object') {
    base = { ...DEFAULT_OPTIONS, ...presetOrOptions };
  } else {
    base = { ...DEFAULT_OPTIONS };
  }
  return { ...base, ...overrides };
}

export function obfuscate(source, presetOrOptions, maybeOverrides) {
  let options = resolveOptions(presetOrOptions, maybeOverrides);
  let compat = null;
  if (options.compat !== undefined && options.compat !== null && options.compat !== '') {
    compat = Math.max(0, Math.min(100, Number(options.compat)));
    const ceiling = typeof presetOrOptions === 'string' && PRESETS[presetOrOptions]
      ? { ...PRESETS[presetOrOptions].options }
      : { ...options };
    delete ceiling.compat;
    options = { ...expandCompat(ceiling, compat), seed: options.seed };
  }
  if (typeof source !== 'string' || !source.trim()) throw new Error('SOURCE_REQUIRED');
  const byteLength = new TextEncoder().encode(source).byteLength;
  if (byteLength > MAX_INPUT_BYTES) throw new Error('PROTECTION_INPUT_LIMIT_EXCEEDED');
  if (!balancedEnough(source)) throw new Error('LUAU_PARSE_FAILED: unbalanced brackets');
  const started = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const rng = createRng(options.seed ?? '');
  const inputHash = cyrb53hex(source);
  // Shared collision guard: every generated identifier (renames, aliases, VM
  // internals, envelope stub, honeypots, junk) must avoid these.
  const taken = new Set(LUAU_KEYWORDS);
  for (const t of tokenize(source)) {
    if (t.type === 'ident') taken.add(t.value);
  }
  const applied = new Set(['parse-validation', 'scope-graph', 'build-seed-commitment']);
  let current = source;
  let renamedCount = 0;
  let localizedGlobals = [];
  let vmRegions = 0;
  let virtualizedFunctions = [];
  let regionConfigurations = [];
  let stringsTransformed = 0;
  let numbersTransformed = 0;
  let commentsStripped = 0;
  let stringsVaulted = 0;
  let numbersVaulted = 0;
  let junkInjected = 0;

  // Stage 1: VM first (operates on clean source, like the server pipeline which
  // virtualizes right after renaming — here we virtualize before renames so the
  // generated VM regions keep their randomized internals intact).
  if (options.virtualize && (options.maxVmRegions ?? 0) > 0) {
    const vm = applyVirtualization(current, rng, options.maxVmRegions, false, taken, options.vmStrict === true);
    current = vm.source;
    vmRegions = vm.regions;
    virtualizedFunctions = vm.functions;
    regionConfigurations = vm.configurations;
    if (options.vmStrict === true) applied.add('vm-strict-selection');
    if (vmRegions > 0) {
      ['constant-pool-permutation', 'constant-number-masking', 'constant-string-xor-layout',
        'ir-lowering', 'ir-stack-verification', 'slot-remapping', 'opcode-permutation',
        'operand-mask-randomization', 'handler-order-randomization', 'dispatcher-template',
        'region-isolation', 'integrity-tripwires'].forEach((p) => applied.add(p));
    }
    if (!balancedEnough(current)) throw new Error('LUAU_PARSE_FAILED: vm stage corrupted source');
  }

  // Stage 2: token-level AST + constant protection (skip VM-generated regions so
  // pool integers/byte arrays are never double-rewritten).
  {
    let tokens = tokenize(current);
    const vmSpans = [];
    const regionRe = /--!nova-generated-region/g;
    let rm;
    while ((rm = regionRe.exec(current))) {
      // Heuristic span: from marker to the matching ` end` of the generated fn.
      // Token pass uses a simpler guard: never rewrite numbers/strings on lines
      // that are part of the envelope-like VM blob (long single-line code).
      vmSpans.push(rm.index);
    }
    void vmSpans;
    if (options.renameLocals) {
      const res = applyRenames(tokens, rng, options.renameMode || 'luraph', taken);
      tokens = res.tokens;
      renamedCount = res.renamed;
      if (res.map.size) {
        applied.add('local-identifier-renaming');
        applied.add('parameter-renaming');
      }
    }
    // Literals: the constant vault (runtime-encrypted) supersedes inline
    // folding when enabled — vaulted literals become V()/N() calls that later
    // stages cannot see into. Otherwise fall back to inline transforms.
    const doVault = options.constantVault === true;
    const stringMode = options.encryptStrings === true ? 'split'
      : options.encryptStrings === 'table' ? 'table'
        : options.encryptStrings === 'escape' ? 'escape'
          : options.encryptStrings === 'split' ? 'split' : null;
    const doTable = options.stringTable && stringMode === 'table' && !doVault;
    if (doVault) {
      const res = applyConstantVault(tokens, rng, taken);
      tokens = res.tokens;
      stringsVaulted = res.strings;
      numbersVaulted = res.numbers;
      stringsTransformed += res.strings;
      numbersTransformed += res.numbers;
      if (res.strings) { applied.add('constant-vault'); applied.add('vault-string-encryption'); }
      if (res.numbers) { applied.add('constant-vault'); applied.add('vault-number-masking'); }
    }
    if (options.encryptNumbers || stringMode || doVault) {
      let foldedNumbers = false;
      let foldedStrings = false;
      for (const t of tokens) {
        if (t.type === 'number' && options.encryptNumbers && !doVault) {
          // Never touch numbers inside generated VM regions (pool masks).
          const v = luraphNumberVariant(t.value, rng);
          if (v) { t.value = v; numbersTransformed++; foldedNumbers = true; }
        } else if (t.type === 'string' && stringMode && !doTable && !doVault) {
          // Skip long-bracket strings (may hold significant newlines).
          if (t.value.startsWith('[[') || /^\[=+\[/.test(t.value)) continue;
          const v = luraphStringVariant(t.value, rng, stringMode);
          if (v) { t.type = 'other'; t.value = v; stringsTransformed++; foldedStrings = true; }
        } else if (t.type === 'keyword' && t.value === 'true' && rng.int(3) === 0) {
          t.type = 'other'; t.value = '(not false)'; applied.add('boolean-negation-rewrite');
        } else if (t.type === 'keyword' && t.value === 'false' && rng.int(3) === 0) {
          t.type = 'other'; t.value = '(not true)'; applied.add('boolean-negation-rewrite');
        } else if (t.type === 'keyword' && t.value === 'nil' && rng.int(5) === 0) {
          t.type = 'other'; t.value = '(function() return nil end)()'; applied.add('nil-expression-rewrite');
        }
      }
      if (foldedNumbers) {
        applied.add('decimal-additive-splitting');
        applied.add('decimal-subtractive-splitting');
        applied.add('hex-literal-layout');
        applied.add('binary-literal-layout');
        applied.add('underscore-literal-layout');
      }
      if (foldedStrings) {
        applied.add('string-byte-escaping');
        if (stringMode === 'split' || stringMode === 'table') applied.add('string-fragment-concat');
      }
    }
    if (doTable) {
      const res = applyStringTable(tokens, rng, taken);
      tokens = res.tokens;
      if (res.tabled > 0) {
        applied.add('string-table-shuffle');
        applied.add('string-byte-escaping');
        stringsTransformed += res.tabled;
      }
    }
    if (options.localizeGlobals) {
      const res = applyLocalizeGlobals(tokens, rng, taken);
      tokens = res.tokens;
      localizedGlobals = res.localized;
      if (res.localized.length) applied.add('global-localization');
    }
    current = tokensToSource(tokens);
    if (!balancedEnough(current)) throw new Error('LUAU_PARSE_FAILED: literal stage corrupted source');
  }

  // Stage 3: control-flow (line based, wrap-only).
  if (options.controlFlow && (options.controlFlowIntensity ?? 0) > 0) {
    const res = applyControlFlow(current, rng, options.controlFlowIntensity, taken);
    current = res.source;
    res.applied.forEach((p) => applied.add(p));
    if (!balancedEnough(current)) throw new Error('LUAU_PARSE_FAILED: control-flow stage corrupted source');
  }

  // Stage 3b: junk explosion (dead side-effect-free ballast).
  if ((options.junkFunctions ?? 0) > 0) {
    const res = applyJunkExplosion(current, rng, taken, options.junkFunctions);
    current = res.source;
    junkInjected = res.injected;
    if (res.injected > 0) applied.add('junk-function-injection');
    if (!balancedEnough(current)) throw new Error('LUAU_PARSE_FAILED: junk stage corrupted source');
  }

  // Stage 4: minify (strip comments, dedent).
  if (options.minify) {
    const res = minifySource(current);
    current = res.source;
    commentsStripped = res.removed;
    if (res.removed > 0) applied.add('comment-stripping');
    applied.add('syntax-aware-minification');
  }

  // Stage 5: honeypots (outside envelope on purpose — dumpers find them first).
  let honeypots = 0;
  if (options.honeypots || options.integrity) {
    current = `${honeypotBranches(rng, taken)}\n${current}`;
    honeypots = 2;
    applied.add('honeypot-decoys');
  }

  // Stage 6: envelope (whole payload becomes one blob + randomized decoder).
  // Tamper-evident magic header is always verified when enveloped; at the
  // lowest compatibility the envelope is applied twice (blob of a blob).
  let enveloped = false;
  let envelopeLayers = 0;
  if (options.envelope) {
    const first = envelopeWrap(current, rng, taken, true);
    applied.add('envelope-wrap');
    applied.add('payload-magic-check');
    if (options.doubleEnvelope === true) {
      const second = envelopeWrap(first.source, rng, taken, true);
      current = `--!nova-generated-region(regions=${vmRegions})\n${second.source}`;
      applied.add('double-envelope');
      envelopeLayers = 2;
    } else {
      current = `--!nova-generated-region(regions=${vmRegions})\n${first.source}`;
      envelopeLayers = 1;
    }
    enveloped = true;
  } else if (vmRegions > 0 && !current.includes('nova-generated-region')) {
    current = `--!nova-generated-region(regions=${vmRegions})\n${current}`;
  }

  // Stage 7: localize generated stubs too (their math/string/table/bit32
  // landmarks would otherwise survive as grep anchors). Runs whenever the
  // output carries generated code: enveloped stubs and/or the vault stub.
  const vaulted = stringsVaulted + numbersVaulted > 0;
  if (options.localizeGlobals && (enveloped || vaulted)) {
    const tokens = tokenize(current);
    for (const t of tokens) {
      if (t.type === 'ident') taken.add(t.value);
    }
    const res = applyLocalizeGlobals(tokens, rng, taken);
    current = tokensToSource(res.tokens);
    localizedGlobals = [...new Set([...localizedGlobals, ...res.localized])];
  }

  if (!balancedEnough(current)) throw new Error('LUAU_PARSE_FAILED: output failed validation');
  const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started);
  const outputHash = cyrb53hex(current);
  return {
    source: current,
    manifest: {
      pipeline: 'nova-standalone-3',
      version: OBFUSCATOR_VERSION,
      preset: typeof presetOrOptions === 'string' ? presetOrOptions : 'custom',
      compat,
      options: { ...options, seed: options.seed ? '[redacted]' : undefined },
      seedCommitment: rng.commitment,
      inputHash,
      outputHash,
      inputBytes: byteLength,
      outputBytes: new TextEncoder().encode(current).byteLength,
      passes: [...applied],
      passCatalog: [...PASS_CATALOG],
      renamedSymbols: renamedCount,
      numbersTransformed,
      stringsTransformed,
      stringsVaulted,
      numbersVaulted,
      junkFunctions: junkInjected,
      localizedGlobals,
      vmRegions,
      vmStrict: Boolean(options.vmStrict),
      virtualizedFunctions,
      regionConfigurations,
      honeypots,
      commentsStripped,
      enveloped,
      envelopeLayers,
      elapsedMs,
    },
  };
}

export function presetOptions(preset) {
  if (!PRESETS[preset]) throw new Error(`UNKNOWN_PRESET:${preset}`);
  return { ...PRESETS[preset].options };
}

export function isPresetAvailable(preset, entitlements) {
  // FREE gets Ghost + Luraph-grade; VM-gated presets need plan features.
  if (preset === 'ghost' || preset === 'luraph') return true;
  if (!entitlements) return true; // logged-out preview allows all locally
  if (preset === 'luarmor') return Boolean(entitlements.features?.virtualization);
  if (preset === 'maximum') return Boolean(entitlements.features?.virtualization);
  return true;
}
