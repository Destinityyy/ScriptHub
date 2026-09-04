export const PASS_CATALOG = [
  "parse-validation", "scope-graph", "symbol-binding", "local-identifier-renaming",
  "parameter-renaming", "decimal-additive-splitting", "decimal-subtractive-splitting",
  "decimal-double-negation", "decimal-hex-representation", "decimal-neutral-folding",
  "string-byte-escaping", "string-fragment-layout", "boolean-negation-rewrite",
  "nil-expression-rewrite", "parenthesis-normalization", "constant-pool-permutation",
  "constant-tag-randomization", "constant-number-masking", "constant-string-xor-layout",
  "ir-lowering", "ir-stack-verification", "ir-superinstruction-fusion",
  "slot-remapping", "opcode-permutation", "opcode-mask-randomization",
  "operand-mask-randomization", "instruction-flat-layout", "instruction-record-layout",
  "instruction-split-layout", "handler-order-randomization", "handler-polymorphism",
  "dispatcher-map-template", "dispatcher-chain-template", "dispatcher-bucket-template",
  "helper-layout-randomization", "section-layout-randomization", "region-isolation",
  "global-localization", "comment-stripping", "honeypot-decoys", "envelope-wrap",
  "call-and-field-virtualization",
  "syntax-aware-minification", "output-parse-validation", "build-seed-commitment",
  "manifest-authentication",
].map((name) => ({ name }));

export function walk(node, visit) {
  visit(node);
  for (let index = 0; index < node.namedChildCount; index++) walk(node.namedChild(index), visit);
}

export function named(node, type) {
  const values = [];
  walk(node, (item) => { if (item.type === type) values.push(item); });
  return values;
}

export function child(node, type) {
  for (let index = 0; index < node.namedChildCount; index++) {
    const item = node.namedChild(index);
    if (item.type === type) return item;
  }
  return null;
}

export function annotatedFunctions(tree, source) {
  return named(tree.rootNode, "function_declaration").filter((node) =>
    /--!nova-(?:vm|generated-region)$/.test(source.slice(Math.max(0, node.startIndex - 200), node.startIndex).trimEnd()));
}

export function analyzeSymbols(tree, source) {
  const scopes = [{ id: 0, type: "chunk", start: 0, end: source.length, parent: null }];
  const symbols = [];
  function visit(node, scope) {
    let current = scope;
    if (node !== tree.rootNode && ["function_declaration", "function_definition", "block", "for_statement", "while_statement", "repeat_statement"].includes(node.type)) {
      current = { id: scopes.length, type: node.type, start: node.startIndex, end: node.endIndex, parent: scope.id };
      scopes.push(current);
    }
    if (node.type === "identifier") symbols.push({ name: node.text, scope: current.id, start: node.startIndex });
    for (let index = 0; index < node.namedChildCount; index++) visit(node.namedChild(index), current);
  }
  visit(tree.rootNode, scopes[0]);
  return { scopes, symbols };
}

function applyPatches(source, patches) {
  const ordered = [...patches].sort((a, b) => b.start - a.start || b.end - a.end);
  let cursor = source.length;
  let output = "";
  for (const patch of ordered) {
    if (patch.end > cursor) continue;
    output = source.slice(patch.end, cursor) + output;
    output = patch.value + output;
    cursor = patch.start;
  }
  return source.slice(0, cursor) + output;
}

function safeIdentifierUse(node, source) {
  let index = node.startIndex - 1;
  while (index >= 0 && /\s/.test(source[index])) index--;
  // A single dot/colon denotes a property or method name. Two dots are the
  // Luau concatenation operator, so the identifier after them is still a
  // lexical variable reference and must be renamed.
  if (source[index] === ":" || (source[index] === "." && source[index - 1] !== ".")) return false;
  const parent = node.parent;
  if (!parent) return true;
  if (parent.type === "method_index_expression") {
    // Only the receiver (first child) is a variable reference; the method
    // name after the colon must never be renamed.
    let firstStart = Infinity;
    let firstEnd = -1;
    for (let index = 0; index < parent.namedChildCount; index++) {
      const sibling = parent.namedChild(index);
      if (sibling.startIndex < firstStart) {
        firstStart = sibling.startIndex;
        firstEnd = sibling.endIndex;
      }
    }
    return node.startIndex === firstStart && node.endIndex === firstEnd;
  }
  if (["field", "field_expression"].includes(parent.type)) return false;
  return true;
}

export function renameFunctionLocals(tree, source, rng) {
  const patches = [];
  const renamed = [];
  // Rename unshadowed chunk locals as well. A name is skipped if any nested
  // declaration reuses it, which keeps this conservative across closures.
  const allDeclarations = [];
  for (const declaration of named(tree.rootNode, "variable_declaration")) {
    const assignment = child(declaration, "assignment_statement");
    const list = assignment && child(assignment, "variable_list");
    if (!list) continue;
    for (let index = 0; index < list.namedChildCount; index++) {
      const id = list.namedChild(index);
      if (id.type === "identifier") allDeclarations.push({ name: id.text, start: id.startIndex, end: id.endIndex, visible: declaration.endIndex, root: declaration.parent?.type === "chunk" });
    }
  }
  for (const parameter of named(tree.rootNode, "parameter")) {
    const id = child(parameter, "identifier");
    if (id) allDeclarations.push({ name: id.text, start: id.startIndex, end: id.endIndex, visible: parameter.endIndex, root: false });
  }
  for (const fn of named(tree.rootNode, "function_declaration")) {
    const id = child(fn, "identifier");
    if (id) allDeclarations.push({ name: id.text, start: id.startIndex, end: id.endIndex, visible: fn.startIndex, root: false });
  }
  const rootDeclarations = allDeclarations.filter((item) => item.root && allDeclarations.filter((other) => other.name === item.name).length === 1);
  for (const declaration of rootDeclarations) {
    const replacement = rng.name("_");
    patches.push({ start: declaration.start, end: declaration.end, value: replacement });
    renamed.push({ from: declaration.name, to: replacement, kind: "local" });
    for (const id of named(tree.rootNode, "identifier")) {
      if (id.startIndex === declaration.start || id.text !== declaration.name || id.startIndex < declaration.visible || !safeIdentifierUse(id, source)) continue;
      patches.push({ start: id.startIndex, end: id.endIndex, value: replacement });
    }
  }
  for (const fn of named(tree.rootNode, "function_declaration")) {
    const nested = named(fn, "function_declaration");
    if (nested.length !== 1) continue;
    const functionName = child(fn, "identifier");
    const declarations = [];
    const parameters = child(fn, "parameters");
    if (parameters) {
      for (const parameter of named(parameters, "parameter")) {
        const id = child(parameter, "identifier");
        if (id) declarations.push({ name: id.text, start: id.startIndex, end: id.endIndex, visible: fn.startIndex, kind: "parameter" });
      }
    }
    for (const declaration of named(fn, "variable_declaration")) {
      const assignment = child(declaration, "assignment_statement");
      const list = assignment && child(assignment, "variable_list");
      if (!list) continue;
      for (let index = 0; index < list.namedChildCount; index++) {
        const id = list.namedChild(index);
        if (id.type === "identifier") declarations.push({ name: id.text, start: id.startIndex, end: id.endIndex, visible: declaration.endIndex, kind: "local" });
      }
    }
    const duplicates = new Set(declarations.filter((item, index) => declarations.findIndex((other) => other.name === item.name) !== index).map((item) => item.name));
    const active = declarations.filter((item) => !duplicates.has(item.name));
    for (const declaration of active) {
      declaration.replacement = rng.name("_");
      patches.push({ start: declaration.start, end: declaration.end, value: declaration.replacement });
      renamed.push({ from: declaration.name, to: declaration.replacement, kind: declaration.kind });
    }
    for (const id of named(fn, "identifier")) {
      if (functionName && id.startIndex === functionName.startIndex) continue;
      if (active.some((item) => item.start === id.startIndex && item.end === id.endIndex)) continue;
      if (!safeIdentifierUse(id, source)) continue;
      const matches = active.filter((item) => item.name === id.text && id.startIndex >= item.visible).sort((a, b) => b.visible - a.visible);
      if (matches[0]) patches.push({ start: id.startIndex, end: id.endIndex, value: matches[0].replacement });
    }
  }
  return { source: applyPatches(source, patches), renamed };
}

function inRanges(node, ranges) { return ranges.some((range) => node.startIndex >= range.start && node.endIndex <= range.end); }

function integerVariant(text, rng) {
  if (!/^-?\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isSafeInteger(value) || Math.abs(value) > 1_000_000_000) return null;
  const delta = rng.int(997) + 3;
  return rng.pick([
    `(${value + delta}-${delta})`,
    `(${value - delta}+${delta})`,
    `(-(-${value}))`,
    value >= 0 ? `0x${value.toString(16)}` : `(-0x${Math.abs(value).toString(16)})`,
    `(${value}+(0*${delta}))`,
  ]);
}

function stringVariant(text, rng) {
  const quote = text[0];
  if ((quote !== '"' && quote !== "'") || text.at(-1) !== quote) return null;
  const body = text.slice(1, -1);
  if (body.includes("\\") || body.includes("\n") || body.includes("\r")) return null;
  const bytes = new TextEncoder().encode(body);
  const escaped = (slice) => `"${Array.from(slice, (byte) => `\\${String(byte).padStart(3, "0")}`).join("")}"`;
  if (bytes.length > 5 && rng.bool()) {
    const cut = 1 + rng.int(bytes.length - 1);
    return `(${escaped(bytes.slice(0, cut))}..${escaped(bytes.slice(cut))})`;
  }
  return escaped(bytes);
}

export function transformLiterals(tree, source, rng, excludedRanges = []) {
  const patches = [];
  const applied = new Set();
  walk(tree.rootNode, (node) => {
    if (inRanges(node, excludedRanges)) return;
    let value = null;
    if (node.type === "number") {
      value = integerVariant(node.text, rng);
      if (value) applied.add("numeric-rewrite");
    } else if (node.type === "string") {
      value = stringVariant(node.text, rng);
      if (value) applied.add("string-layout");
    } else if (node.type === "true") {
      value = "(not false)"; applied.add("boolean-rewrite");
    } else if (node.type === "false") {
      value = "(not true)"; applied.add("boolean-rewrite");
    } else if (node.type === "nil" && rng.int(4) === 0) {
      value = "(function() return nil end)()"; applied.add("nil-rewrite");
    }
    if (value !== null) patches.push({ start: node.startIndex, end: node.endIndex, value });
  });
  return { source: applyPatches(source, patches), applied: [...applied] };
}

export function rangesForAnnotated(tree, source) {
  return annotatedFunctions(tree, source).map((node) => ({ start: node.startIndex, end: node.endIndex }));
}

const LOCALIZABLE_GLOBALS = [
  'game', 'workspace', 'script', 'math', 'string', 'table', 'bit32', 'os',
  'utf8', 'task', 'buffer', 'vector', 'coroutine', 'tostring', 'tonumber',
  'pairs', 'ipairs', 'print', 'select', 'tick',
];

export function localizeGlobals(tree, source, rng) {
  // Cache engine globals in random locals so static dumps never contain
  // `game.HttpGet`, `string.char`, `bit32.bxor` landmarks. A name is aliased
  // only when it is never declared or assigned anywhere in the chunk, so
  // shadowing can never change semantics.
  const declared = new Set();
  for (const declaration of named(tree.rootNode, 'variable_declaration')) {
    const assignment = child(declaration, 'assignment_statement');
    const list = assignment && child(assignment, 'variable_list');
    if (!list) continue;
    for (let index = 0; index < list.namedChildCount; index++) {
      const id = list.namedChild(index);
      if (id.type === 'identifier') declared.add(id.text);
    }
  }
  for (const parameter of named(tree.rootNode, 'parameter')) {
    const id = child(parameter, 'identifier');
    if (id) declared.add(id.text);
  }
  for (const fn of named(tree.rootNode, 'function_declaration')) {
    const id = child(fn, 'identifier');
    if (id && id.text) declared.add(id.text);
  }
  for (const assignment of named(tree.rootNode, 'assignment_statement')) {
    const list = child(assignment, 'variable_list');
    if (!list) continue;
    for (let index = 0; index < list.namedChildCount; index++) {
      const target = list.namedChild(index);
      if (target.type === 'identifier') declared.add(target.text);
    }
  }
  const patches = [];
  const header = [];
  const localized = [];
  for (const name of LOCALIZABLE_GLOBALS) {
    if (declared.has(name)) continue;
    const uses = named(tree.rootNode, 'identifier').filter((node) => node.text === name && safeIdentifierUse(node, source));
    if (!uses.length) continue;
    const alias = rng.name('_');
    for (const use of uses) patches.push({ start: use.startIndex, end: use.endIndex, value: alias });
    header.push(`local ${alias}=${name}`);
    localized.push(name);
  }
  const order = rng.shuffle(header.map((_, index) => index));
  const head = order.map((index) => header[index]).join(';');
  const patched = applyPatches(source, patches);
  return { source: head ? `${head};${patched}` : patched, localized };
}

export async function minifySource(source, parseLuau) {
  // Exact, tree-guided minification. Comments are removed by node range (never
  // by text search, so `--` inside strings survives), except the generated
  // region marker the pipeline re-validates. Lines are de-indented only when
  // they do not intersect a string literal, so long-bracket content is kept
  // byte-identical. Whitespace is otherwise insignificant in Luau.
  const commentTree = await parseLuau(source);
  const drops = [];
  walk(commentTree.rootNode, (node) => {
    if (node.type === 'comment' && !node.text.includes('nova-generated-region')) {
      drops.push({ start: node.startIndex, end: node.endIndex, value: '' });
    }
  });
  commentTree.delete();
  const stripped = applyPatches(source, drops);
  const stringTree = await parseLuau(stripped);
  const stringRanges = [];
  walk(stringTree.rootNode, (node) => {
    if (node.type === 'string') stringRanges.push({ start: node.startIndex, end: node.endIndex });
  });
  stringTree.delete();
  const out = [];
  let offset = 0;
  for (const rawLine of stripped.split('\n')) {
    const lineStart = offset;
    const lineEnd = offset + rawLine.length;
    offset = lineEnd + 1;
    const inString = stringRanges.some((range) => range.start < lineEnd && range.end > lineStart);
    if (inString) {
      out.push(rawLine);
      continue;
    }
    const trimmed = rawLine.replace(/[ \t]+$/g, '').replace(/^[ \t]+/, '');
    if (!trimmed) continue;
    out.push(trimmed);
  }
  return { source: out.join('\n'), removed: drops.length };
}

function luaByteEscape(text) {
  return '"' + Array.from(new TextEncoder().encode(text), (byte) => '\\' + String(byte).padStart(3, '0')).join('') + '"';
}

export function honeypotBranches(rng) {
  // Dead decoy key-checks that mimic exactly what credential thieves grep for:
  // a getgenv tier comparison against a "changeme"-style secret plus its
  // reversed twin. They are never called, so flipping their branch (the classic
  // crackme move) achieves nothing — while the real authorization already
  // happened server-side before a single byte was delivered.
  const baits = ['changeme', 'premium', 'master-key-7f3a', 'license-valid', 'admin-bypass'];
  const bait = rng.pick(baits);
  const reversed = [...bait].reverse().join('');
  const make = (variant) => {
    const fn = rng.name('_');
    const arg = rng.name('_');
    const tier = rng.name('_');
    const first = rng.name('_');
    const second = rng.name('_');
    const b1 = luaByteEscape(bait);
    const b2 = luaByteEscape(reversed);
    if (variant === 0) {
      return `local function ${fn}(${arg}) local ${tier}=(getgenv and getgenv().KEY_TIER) or 'free' local ${first}=${b1} local ${second}=${b2} if ${tier}==${first} then return ${second} end return ${tier}~=${second} end`;
    }
    return `local function ${fn}(${arg}) local ${tier}=(getgenv and getgenv().script_key) or 'free' local ${first}=${b1} local ${second}=${b2} if ${tier}~=${first} then return false end return ${tier}==${second} end`;
  };
  return [make(0), make(1)].join('\n');
}

const ENVELOPE_B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToB64(bytes) {
  let raw = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    raw += String.fromCharCode.apply(null, Array.from(bytes.subarray(index, index + 0x8000)));
  }
  return btoa(raw);
}

export function envelopeWrap(source, rng) {
  // Outer self-decoding envelope: the delivered artifact carries no readable
  // code at all — one base64 blob plus a per-build randomized decoder. Static
  // analysis must execute the stub to see anything, and execution is exactly
  // what the one-time server session gates. The key is fresh per build with a
  // position-dependent keystream, so no two builds share a single byte pattern.
  const key = Array.from(rng.take(16));
  const raw = new TextEncoder().encode(source);
  const encoded = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index++) {
    encoded[index] = (raw[index] ^ key[index % 16] ^ ((index * 31) & 0xff)) >>> 0;
  }
  const blob = bytesToB64(encoded);
  const B = rng.name('_');
  const K = rng.name('_');
  const T = rng.name('_');
  const M = rng.name('_');
  const O = rng.name('_');
  const L = rng.name('_');
  const N = rng.name('_');
  const P = rng.name('_');
  const I = rng.name('_');
  const A = rng.name('_');
  const C = rng.name('_');
  const D = rng.name('_');
  const E = rng.name('_');
  const V = rng.name('_');
  const S = rng.name('_');
  const stub = `local ${B}='${blob}' ` +
    `local ${K}={${key.join(',')}} ` +
    `local ${T}='${ENVELOPE_B64}' ` +
    `local ${M}={} ` +
    `for ${I}=1,64 do ${M}[${T}:sub(${I},${I})]=${I}-1 end ` +
    `local ${O}={} ` +
    `local ${L}=${raw.length} ` +
    `local ${N}=0 ` +
    `local ${P}=1 ` +
    `while ${P}<=#${B} do ` +
    `local ${A}=${M}[${B}:sub(${P},${P})] or 0 ` +
    `local ${C}=${M}[${B}:sub(${P}+1,${P}+1)] or 0 ` +
    `local ${D}=${M}[${B}:sub(${P}+2,${P}+2)] or 0 ` +
    `local ${E}=${M}[${B}:sub(${P}+3,${P}+3)] or 0 ` +
    `local ${V}=${A}*262144+${C}*4096+${D}*64+${E} ` +
    `${N}=${N}+1 ${O}[${N}]=math.floor(${V}/65536) ` +
    `${N}=${N}+1 ${O}[${N}]=math.floor(${V}/256)%256 ` +
    `${N}=${N}+1 ${O}[${N}]=${V}%256 ` +
    `${P}=${P}+4 end ` +
    `local ${S}={} ` +
    `for ${I}=1,${L} do ${S}[${I}]=string.char(bit32.bxor(bit32.bxor(${O}[${I}],${K}[(((${I}-1)%16)+1)]),(((${I}-1)*31)%256))) end ` +
    `return (assert(loadstring(table.concat(${S}))))()`;
  return { source: stub, encodedBytes: blob.length };
}
