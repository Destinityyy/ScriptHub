import { Language, Parser } from "web-tree-sitter";
import { BuildRandom, sha256Hex } from "./random.mjs";
import { PASS_CATALOG, analyzeSymbols, controlFlowHarden, envelopeWrap, honeypotBranches, localizeGlobals, minifySource, rangesForAnnotated, renameFunctionLocals, transformLiterals, walk } from "./transforms.mjs";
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

export async function protectLuau(source, { maxPasses = 36, seed, options = {} } = {}) {
  if (typeof source !== "string" || !source.length || new TextEncoder().encode(source).byteLength > 1_048_576) throw new Error("PROTECTION_INPUT_LIMIT_EXCEEDED");
  const started = performance.now();
  const rng = await BuildRandom.create(seed);
  // Optional stages (all default on — existing callers pass no options).
  // `virtualize:false` honors plans without VM / per-script opt-out.
  const wantVirtualization = options.virtualize !== false && (options.maxVmRegions ?? 10) > 0;
  const wantControlFlow = options.controlFlow !== false;
  const wantEnvelope = options.envelope !== false;
  const wantHoneypots = options.honeypots !== false;
  const intensity = Math.max(0, Math.min(1, options.intensity ?? 0.8));
  const inputTree = await parseLuau(source);
  const analysis = analyzeSymbols(inputTree, source);
  const renamed = renameFunctionLocals(inputTree, source, rng);
  inputTree.delete();

  // Reparse after identifier edits so every later source range belongs to the
  // exact current source. This prevents stale offsets from corrupting scripts.
  const renamedTree = await parseLuau(renamed.source);
  renamedTree.delete();
  // Optional virtualization: off leaves (and strips) `--!nova-vm` markers so
  // functions stay native. Required regions never downgrade when enabled.
  const vmInput = wantVirtualization ? renamed.source : renamed.source.replace(/--!nova-vm[^\n]*\n?/g, "");
  const virtualized = wantVirtualization
    ? await virtualizeAnnotatedFunctions(vmInput, parseLuau, rng, { maxRegions: options.maxVmRegions ?? 10 })
    : { source: vmInput, regions: 0, functions: [], configurations: [] };
  const protectedTree = await parseLuau(virtualized.source);
  const excludedRanges = rangesForAnnotated(protectedTree, virtualized.source);
  const transformed = transformLiterals(protectedTree, virtualized.source, rng, excludedRanges);
  protectedTree.delete();
  // Late hardening stages: globals lose their landmarks, comments and
  // indentation are stripped, control flow is flattened with opaque
  // predicates and junk injection, and the whole payload is sealed inside a
  // per-build randomized envelope. Dead honeypot key-checks stay OUTSIDE the
  // envelope on purpose: static dumpers find them first and waste their time
  // flipping branches in code that never runs.
  const locTree = await parseLuau(transformed.source);
  const localized = localizeGlobals(locTree, transformed.source, rng);
  locTree.delete();
  const minified = await minifySource(localized.source, parseLuau);
  let flowed = minified.source;
  let flowApplied = [];
  if (wantControlFlow) {
    const flow = await controlFlowHarden(minified.source, parseLuau, rng, intensity);
    flowed = flow.source;
    flowApplied = flow.applied;
  }
  const honeypots = wantHoneypots ? honeypotBranches(rng) : "";
  const enveloped = wantEnvelope ? envelopeWrap(flowed, rng) : { source: flowed };
  // Summary marker stays outside the envelope: the per-region markers are
  // sealed inside the blob by design, but owners and tests still get a
  // grep-able proof of how many VM regions a build carries.
  const composed = wantHoneypots
    ? `${honeypots}\n--!nova-generated-region(regions=${virtualized.regions})\n${enveloped.source}`
    : `--!nova-generated-region(regions=${virtualized.regions})\n${enveloped.source}`;
  // The envelope stub is generated code with its own math/string/table/bit32
  // landmarks; localize it together with everything else so no engine-global
  // name survives anywhere in the artifact.
  const finalTree = await parseLuau(composed);
  const finalLocalized = localizeGlobals(finalTree, composed, rng);
  finalTree.delete();
  const finalSource = finalLocalized.source;
  const localizedAll = [...new Set([...localized.localized, ...finalLocalized.localized])];
  const outputTree = await parseLuau(finalSource);
  outputTree.delete();
  const elapsedMs = Math.round(performance.now() - started);
  if (elapsedMs > 12_000) throw new Error("PROTECTION_TIME_LIMIT_EXCEEDED");

  const availablePasses = PASS_CATALOG.slice(0, Math.max(0, Math.min(maxPasses, PASS_CATALOG.length))).map((pass) => pass.name);
  const applied = new Set(["parse-validation", "scope-graph", "symbol-binding", "output-parse-validation", "build-seed-commitment"]);
  if (renamed.renamed.some((item) => item.kind === "local")) applied.add("local-identifier-renaming");
  if (renamed.renamed.some((item) => item.kind === "parameter")) applied.add("parameter-renaming");
  if (transformed.applied.includes("numeric-rewrite")) applied.add("decimal-additive-splitting");
  for (const name of transformed.applied) {
    if (PASS_CATALOG.some((pass) => pass.name === name)) applied.add(name);
  }
  if (transformed.applied.includes("string-layout")) applied.add("string-byte-escaping");
  if (transformed.applied.includes("boolean-rewrite")) applied.add("boolean-negation-rewrite");
  if (transformed.applied.includes("nil-rewrite")) applied.add("nil-expression-rewrite");
  if (localized.localized.length) applied.add("global-localization");
  if (minified.removed > 0) {
    applied.add("comment-stripping");
    applied.add("syntax-aware-minification");
  }
  for (const name of flowApplied) applied.add(name);
  if (wantHoneypots) applied.add("honeypot-decoys");
  if (wantEnvelope) applied.add("envelope-wrap");
  if (virtualized.configurations.some((config) => config.usesCalls)) applied.add("call-and-field-virtualization");
  if (virtualized.regions) {
    ["constant-pool-permutation", "constant-tag-randomization", "constant-number-masking", "constant-string-xor-layout", "ir-lowering", "ir-stack-verification", "ir-superinstruction-fusion", "slot-remapping", "opcode-permutation", "opcode-mask-randomization", "operand-mask-randomization", "handler-order-randomization", "handler-polymorphism", "helper-layout-randomization", "section-layout-randomization", "region-isolation"].forEach((name) => applied.add(name));
    for (const config of virtualized.configurations) {
      applied.add(`instruction-${config.instructionLayout}-layout`);
      applied.add(`dispatcher-${config.dispatcherTemplate}-template`);
    }
  }
  return {
    source: finalSource,
    manifest: {
      pipeline: "nova-luau-2",
      parser: "tree-sitter-luau-1.2.0",
      irVersion: 2,
      vmVerifier: "nova-stack-verifier-2",
      formatVersion: 2,
      envelope: wantEnvelope ? "xor-b64-envelope-v1" : "none",
      seedCommitment: rng.commitment,
      inputHash: await sha256Hex(source),
      outputHash: await sha256Hex(finalSource),
      localizedGlobals: localizedAll,
      honeypots: wantHoneypots ? 2 : 0,
      commentsStripped: minified.removed,
      controlFlow: flowApplied,
      protectionOptions: {
        virtualize: wantVirtualization,
        maxVmRegions: options.maxVmRegions ?? 10,
        controlFlow: wantControlFlow,
        envelope: wantEnvelope,
        honeypots: wantHoneypots,
        intensity,
      },
      passes: [...applied].filter((name) => availablePasses.includes(name) || name.startsWith("instruction-") || name.startsWith("dispatcher-") || ["global-localization", "comment-stripping", "honeypot-decoys", "envelope-wrap", "call-and-field-virtualization", "syntax-aware-minification", "opaque-predicate-branches", "junk-loop-injection", "dead-branch-injection", "control-flow-flattening", "chunk-while-wrapper", "luraph-numeric-folding", "binary-literal-layout", "underscore-literal-layout"].includes(name)),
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
