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
  if (["field", "field_expression", "method_index_expression"].includes(parent.type)) return false;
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
