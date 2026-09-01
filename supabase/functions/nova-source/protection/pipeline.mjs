import { Language, Parser } from "web-tree-sitter";
import { BuildRandom, sha256Hex } from "./random.mjs";
import { PASS_CATALOG, analyzeSymbols, rangesForAnnotated, renameFunctionLocals, transformLiterals, walk } from "./transforms.mjs";
import { virtualizeAnnotatedFunctions } from "./vm.mjs";

export { PASS_CATALOG } from "./transforms.mjs";
export { compileFunction, verifyIR } from "./vm.mjs";

let parserPromise;

function assetPath(name) {
  const url = new URL(`../${name}`, import.meta.url);
  let path = decodeURIComponent(url.pathname);
  if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1);
  if (url.protocol === "file:") return path;
  if (typeof Deno !== "undefined") return url.href;
  return path;
}

export async function getParser() {
  if (!parserPromise) parserPromise = (async () => {
    await Parser.init({ locateFile: () => assetPath("tree-sitter.wasm") });
    const language = await Language.load(assetPath("tree-sitter-luau.wasm"));
    const parser = new Parser();
    parser.setLanguage(language);
    return parser;
  })();
  return parserPromise;
}

export async function parseLuau(source) {
  const parser = await getParser();
  const tree = parser.parse(source);
  const errors = [];
  walk(tree.rootNode, (node) => {
    if (node.type === "ERROR" || node.isMissing) errors.push({ type: node.type, start: node.startPosition, end: node.endPosition, text: source.slice(node.startIndex, Math.min(node.endIndex, node.startIndex + 120)) });
  });
  if (tree.rootNode.hasError || errors.length) {
    tree.delete();
    const error = new Error("LUAU_PARSE_FAILED");
    error.details = errors;
    throw error;
  }
  return tree;
}

export async function protectLuau(source, { maxPasses = 36, seed } = {}) {
  if (typeof source !== "string" || !source.length || new TextEncoder().encode(source).byteLength > 1_048_576) throw new Error("PROTECTION_INPUT_LIMIT_EXCEEDED");
  const started = performance.now();
  const rng = await BuildRandom.create(seed);
  const inputTree = await parseLuau(source);
  const analysis = analyzeSymbols(inputTree, source);
  const renamed = renameFunctionLocals(inputTree, source, rng);
  inputTree.delete();

  // Reparse after identifier edits so every later source range belongs to the
  // exact current source. This prevents stale offsets from corrupting scripts.
  const renamedTree = await parseLuau(renamed.source);
  renamedTree.delete();
  const virtualized = await virtualizeAnnotatedFunctions(renamed.source, parseLuau, rng);
  const protectedTree = await parseLuau(virtualized.source);
  const excludedRanges = rangesForAnnotated(protectedTree, virtualized.source);
  const transformed = transformLiterals(protectedTree, virtualized.source, rng, excludedRanges);
  protectedTree.delete();
  const outputTree = await parseLuau(transformed.source);
  outputTree.delete();
  const elapsedMs = Math.round(performance.now() - started);
  if (elapsedMs > 12_000) throw new Error("PROTECTION_TIME_LIMIT_EXCEEDED");

  const availablePasses = PASS_CATALOG.slice(0, Math.max(0, Math.min(maxPasses, PASS_CATALOG.length))).map((pass) => pass.name);
  const applied = new Set(["parse-validation", "scope-graph", "symbol-binding", "output-parse-validation", "build-seed-commitment"]);
  if (renamed.renamed.some((item) => item.kind === "local")) applied.add("local-identifier-renaming");
  if (renamed.renamed.some((item) => item.kind === "parameter")) applied.add("parameter-renaming");
  if (transformed.applied.includes("numeric-rewrite")) applied.add("decimal-additive-splitting");
  if (transformed.applied.includes("string-layout")) applied.add("string-byte-escaping");
  if (transformed.applied.includes("boolean-rewrite")) applied.add("boolean-negation-rewrite");
  if (transformed.applied.includes("nil-rewrite")) applied.add("nil-expression-rewrite");
  if (virtualized.regions) {
    ["constant-pool-permutation", "constant-tag-randomization", "constant-number-masking", "constant-string-xor-layout", "ir-lowering", "ir-stack-verification", "ir-superinstruction-fusion", "slot-remapping", "opcode-permutation", "opcode-mask-randomization", "operand-mask-randomization", "handler-order-randomization", "handler-polymorphism", "helper-layout-randomization", "section-layout-randomization", "region-isolation"].forEach((name) => applied.add(name));
    for (const config of virtualized.configurations) {
      applied.add(`instruction-${config.instructionLayout}-layout`);
      applied.add(`dispatcher-${config.dispatcherTemplate}-template`);
    }
  }
  return {
    source: transformed.source,
    manifest: {
      pipeline: "nova-luau-2",
      parser: "tree-sitter-luau-1.2.0",
      irVersion: 2,
      vmVerifier: "nova-stack-verifier-2",
      formatVersion: 2,
      seedCommitment: rng.commitment,
      inputHash: await sha256Hex(source),
      outputHash: await sha256Hex(transformed.source),
      passes: [...applied].filter((name) => availablePasses.includes(name) || name.startsWith("instruction-") || name.startsWith("dispatcher-")),
      passCatalog: PASS_CATALOG.map((pass) => pass.name),
      scopes: analysis.scopes.length,
      symbols: analysis.symbols.length,
      renamedSymbols: renamed.renamed.length,
      vmRegions: virtualized.regions,
      virtualizedFunctions: virtualized.functions,
      regionConfigurations: virtualized.configurations,
      elapsedMs,
    },
  };
}
