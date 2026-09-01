import { annotatedFunctions, child, named } from "./transforms.mjs";

const BINARY = {
  "+": "ADD", "-": "SUB", "*": "MUL", "/": "DIV", "%": "MOD", "^": "POW", "..": "CONCAT",
  "==": "EQ", "~=": "NE", "<": "LT", "<=": "LE", ">": "GT", ">=": "GE",
};

function parseStringLiteral(text) {
  const quote = text[0];
  if ((quote !== '"' && quote !== "'") || text.at(-1) !== quote) throw new Error("VM_UNSUPPORTED_STRING");
  const body = text.slice(1, -1);
  const bytes = [];
  for (let index = 0; index < body.length; index++) {
    const code = body.charCodeAt(index);
    if (code !== 92) {
      bytes.push(...new TextEncoder().encode(body[index]));
      continue;
    }
    const next = body[++index];
    if (next === undefined) throw new Error("VM_UNSUPPORTED_STRING_ESCAPE");
    if (/\d/.test(next)) {
      let digits = next;
      while (digits.length < 3 && /\d/.test(body[index + 1] || "")) digits += body[++index];
      bytes.push(Number(digits));
    } else {
      const escapes = { n: 10, r: 13, t: 9, a: 7, b: 8, f: 12, v: 11, "\\": 92, '"': 34, "'": 39 };
      if (!(next in escapes)) throw new Error("VM_UNSUPPORTED_STRING_ESCAPE");
      bytes.push(escapes[next]);
    }
  }
  return { type: "string", value: bytes };
}

function constantValue(node) {
  if (node.type === "number") {
    const value = Number(node.text.replaceAll("_", ""));
    if (!Number.isFinite(value)) throw new Error("VM_UNSUPPORTED_NUMBER");
    return { type: "number", value };
  }
  if (node.type === "string") return parseStringLiteral(node.text);
  if (node.type === "true") return { type: "boolean", value: true };
  if (node.type === "false") return { type: "boolean", value: false };
  if (node.type === "nil") return { type: "nil", value: null };
  throw new Error(`VM_UNSUPPORTED_CONSTANT:${node.type}`);
}

function constantKey(value) { return `${value.type}:${JSON.stringify(value.value)}`; }

function addConstant(constants, value) {
  const key = constantKey(value);
  let index = constants.findIndex((item) => constantKey(item) === key);
  if (index < 0) { constants.push(value); index = constants.length - 1; }
  return index;
}

function operatorOf(node, source) {
  const left = node.namedChild(0);
  const right = node.namedChild(1);
  return source.slice(left.endIndex, right.startIndex).trim();
}

function compileExpression(node, source, slots, constants, ir) {
  if (["number", "string", "true", "false", "nil"].includes(node.type)) {
    ir.push({ op: "CONST", arg: addConstant(constants, constantValue(node)) });
    return;
  }
  if (node.type === "identifier") {
    if (!slots.has(node.text)) throw new Error(`VM_UNSUPPORTED_IDENTIFIER:${node.text}`);
    ir.push({ op: "LOAD", arg: slots.get(node.text) });
    return;
  }
  if (node.type === "parenthesized_expression") {
    compileExpression(node.namedChild(0), source, slots, constants, ir);
    return;
  }
  if (node.type === "unary_expression") {
    const value = node.namedChild(node.namedChildCount - 1);
    const operation = source.slice(node.startIndex, value.startIndex).trim();
    compileExpression(value, source, slots, constants, ir);
    if (operation === "-") ir.push({ op: "NEG", arg: 0 });
    else if (operation === "not") ir.push({ op: "NOT", arg: 0 });
    else if (operation === "#") ir.push({ op: "LEN", arg: 0 });
    else throw new Error(`VM_UNSUPPORTED_UNARY:${operation}`);
    return;
  }
  if (node.type === "binary_expression") {
    const left = node.namedChild(0);
    const right = node.namedChild(1);
    const operation = BINARY[operatorOf(node, source)];
    if (!operation) throw new Error(`VM_UNSUPPORTED_BINARY:${operatorOf(node, source)}`);
    compileExpression(left, source, slots, constants, ir);
    compileExpression(right, source, slots, constants, ir);
    ir.push({ op: operation, arg: 0 });
    return;
  }
  throw new Error(`VM_UNSUPPORTED_EXPRESSION:${node.type}`);
}

function assignmentParts(statement) {
  const list = child(statement, "variable_list");
  const values = child(statement, "expression_list");
  if (!list || !values || list.namedChildCount !== 1 || values.namedChildCount !== 1) throw new Error("VM_UNSUPPORTED_ASSIGNMENT");
  const target = list.namedChild(0);
  if (target.type !== "identifier") throw new Error("VM_UNSUPPORTED_ASSIGNMENT_TARGET");
  return { target, value: values.namedChild(0) };
}

export function compileFunction(node, source) {
  const name = child(node, "identifier")?.text;
  const parameters = child(node, "parameters");
  const body = child(node, "block");
  if (!name) throw new Error("VM_FUNCTION_NAME_REQUIRED");
  if (!body) throw new Error("VM_FUNCTION_BODY_REQUIRED");
  const slots = new Map();
  const paramNames = [];
  if (parameters) {
    for (const parameter of named(parameters, "parameter")) {
      const id = child(parameter, "identifier");
      if (id && !slots.has(id.text)) { slots.set(id.text, slots.size); paramNames.push(id.text); }
    }
  }
  const constants = [];
  const ir = [];
  for (let index = 0; index < body.namedChildCount; index++) {
    const statement = body.namedChild(index);
    if (statement.type === "comment") continue;
    if (statement.type === "variable_declaration") {
      const assignment = child(statement, "assignment_statement");
      if (!assignment) throw new Error("VM_UNSUPPORTED_LOCAL_DECLARATION");
      const { target, value } = assignmentParts(assignment);
      if (!slots.has(target.text)) slots.set(target.text, slots.size);
      compileExpression(value, source, slots, constants, ir);
      ir.push({ op: "STORE", arg: slots.get(target.text) });
      continue;
    }
    if (statement.type === "assignment_statement") {
      const { target, value } = assignmentParts(statement);
      if (!slots.has(target.text)) throw new Error(`VM_UNSUPPORTED_ASSIGNMENT_TARGET:${target.text}`);
      compileExpression(value, source, slots, constants, ir);
      ir.push({ op: "STORE", arg: slots.get(target.text) });
      continue;
    }
    if (statement.type === "return_statement") {
      const values = child(statement, "expression_list");
      if (!values || values.namedChildCount !== 1) throw new Error("VM_REQUIRES_SINGLE_RETURN");
      compileExpression(values.namedChild(0), source, slots, constants, ir);
      ir.push({ op: "RETURN", arg: 0 });
      continue;
    }
    throw new Error(`VM_UNSUPPORTED_STATEMENT:${statement.type}`);
  }
  const compiled = { name, paramNames, slots, constants, ir, node };
  verifyIR(compiled);
  return compiled;
}

export function verifyIR(fn) {
  if (fn.ir.length > 16_384) throw new Error("VM_INSTRUCTION_LIMIT_EXCEEDED");
  if (fn.constants.length > 4_096) throw new Error("VM_CONSTANT_LIMIT_EXCEEDED");
  if (fn.slots.size > 1_024) throw new Error("VM_SLOT_LIMIT_EXCEEDED");
  let depth = 0;
  let returned = false;
  const binary = new Set(Object.values(BINARY));
  for (const instruction of fn.ir) {
    if (!Number.isInteger(instruction.arg) || instruction.arg < 0) throw new Error("VM_INVALID_OPERAND");
    if (instruction.op === "CONST") { if (instruction.arg >= fn.constants.length) throw new Error("VM_CONSTANT_OUT_OF_RANGE"); depth++; }
    else if (instruction.op === "LOAD") { if (instruction.arg >= fn.slots.size) throw new Error("VM_SLOT_OUT_OF_RANGE"); depth++; }
    else if (instruction.op === "STORE") { if (depth < 1 || instruction.arg >= fn.slots.size) throw new Error("VM_STACK_UNDERFLOW"); depth--; }
    else if (["NEG", "NOT", "LEN"].includes(instruction.op)) { if (depth < 1) throw new Error("VM_STACK_UNDERFLOW"); }
    else if (binary.has(instruction.op)) { if (depth < 2) throw new Error("VM_STACK_UNDERFLOW"); depth--; }
    else if (instruction.op === "RETURN") { if (depth < 1) throw new Error("VM_STACK_UNDERFLOW"); depth--; returned = true; }
    else throw new Error(`VM_INVALID_OPCODE:${instruction.op}`);
    if (depth > 2_048) throw new Error("VM_STACK_LIMIT_EXCEEDED");
  }
  if (!returned) throw new Error("VM_RETURN_REQUIRED");
  return true;
}

function fuseSuperinstructions(ir) {
  const output = [];
  let count = 0;
  for (let index = 0; index < ir.length; index++) {
    const current = ir[index];
    const next = ir[index + 1];
    if (current.op === "CONST" && next?.op === "STORE") {
      output.push({ op: "CSTORE", constant: current.arg, slot: next.arg, arg: 0 }); index++; count++; continue;
    }
    if (current.op === "LOAD" && next?.op === "RETURN") {
      output.push({ op: "LRETURN", slot: current.arg, arg: 0 }); index++; count++; continue;
    }
    output.push(current);
  }
  return { ir: output, count };
}

function encodeConstant(value, tags, rng) {
  if (value.type === "number") {
    const mask = rng.int(1_000_003) + 20_003;
    return `{${tags.number},${value.value + mask},${mask}}`;
  }
  if (value.type === "string") {
    const key = rng.int(250) + 1;
    const encoded = value.value.map((byte) => (byte ^ key) >>> 0);
    return `{${tags.string},{${encoded.join(",")}},${key}}`;
  }
  if (value.type === "boolean") return `{${value.value ? tags.true : tags.false},0,0}`;
  return `{${tags.nil},0,0}`;
}

function binaryBody(operation, names, variant) {
  const expression = { ADD: "a+b", SUB: "a-b", MUL: "a*b", DIV: "a/b", MOD: "a%b", POW: "a^b", CONCAT: "a..b", EQ: "a==b", NE: "a~=b", LT: "a<b", LE: "a<=b", GT: "a>b", GE: "a>=b" }[operation];
  if (variant === 0) return `local b=${names.stack}[${names.top}];local a=${names.stack}[${names.top}-1];${names.stack}[${names.top}]=nil;${names.top}=${names.top}-1;${names.stack}[${names.top}]=${expression}`;
  return `${names.top}=${names.top}-1;local a=${names.stack}[${names.top}];local b=${names.stack}[${names.top}+1];${names.stack}[${names.top}+1]=nil;${names.stack}[${names.top}]=${expression}`;
}

function handlerBody(operation, names, slotCount, variant) {
  const n = names;
  if (operation === "CONST") return `${n.top}=${n.top}+1;${n.stack}[${n.top}]=${n.decode}(${n.pool}[${n.arg}+1])`;
  if (operation === "LOAD") return `${n.top}=${n.top}+1;${n.stack}[${n.top}]=${n.slots}[${n.arg}+1]`;
  if (operation === "STORE") return `${n.slots}[${n.arg}+1]=${n.stack}[${n.top}];${n.stack}[${n.top}]=nil;${n.top}=${n.top}-1`;
  if (operation === "CSTORE") return `local q=math.floor(${n.arg}/${slotCount});local z=${n.arg}%${slotCount};${n.slots}[z+1]=${n.decode}(${n.pool}[q+1])`;
  if (operation === "RETURN") return `return ${n.stack}[${n.top}]`;
  if (operation === "LRETURN") return `return ${n.slots}[${n.arg}+1]`;
  if (operation === "NEG") return `${n.stack}[${n.top}]=-${n.stack}[${n.top}]`;
  if (operation === "NOT") return `${n.stack}[${n.top}]=not ${n.stack}[${n.top}]`;
  if (operation === "LEN") return `${n.stack}[${n.top}]=#${n.stack}[${n.top}]`;
  return binaryBody(operation, n, variant);
}

function makeDecoder(name, tags, rng) {
  const entry = rng.name("_");
  const out = rng.name("_");
  const index = rng.name("_");
  return `local function ${name}(${entry}) local t=${entry}[1];if t==${tags.number} then return ${entry}[2]-${entry}[3] elseif t==${tags.string} then local ${out}={};for ${index}=1,#${entry}[2] do ${out}[${index}]=string.char(bit32.bxor(${entry}[2][${index}],${entry}[3])) end;return table.concat(${out}) elseif t==${tags.true} then return true elseif t==${tags.false} then return false elseif t==${tags.nil} then return nil end;error("invalid protected constant") end`;
}

function dispatcher(handlers, opcode, names, rng, template) {
  const n = names;
  if (template === "map") {
    const tableName = rng.name("_");
    const result = rng.name("_");
    const done = rng.name("_");
    const entries = rng.shuffle(handlers).map((handler) => {
      const terminal = handler.operation === "RETURN" || handler.operation === "LRETURN";
      const suffix = terminal ? "" : `;return ${n.top},false,nil`;
      const body = terminal ? `local v=(function() ${handler.body} end)();return ${n.top},true,v` : `${handler.body}${suffix}`;
      return `[${handler.id}]=function(${n.stack},${n.slots},${n.pool},${n.top},${n.arg}) ${body} end`;
    });
    return `local ${tableName}={${entries.join(",")}};while true do ${n.fetch};local ${result},${done},v=${tableName}[${n.op}](${n.stack},${n.slots},${n.pool},${n.top},${n.arg});${n.top}=${result};if ${done} then return v end end`;
  }
  if (template === "bucket") {
    const groups = [[], [], []];
    for (const handler of handlers) groups[handler.id % 3].push(handler);
    const groupCode = groups.map((group, groupIndex) => {
      if (!group.length) return `${groupIndex === 0 ? "if" : "elseif"} ${n.op}%3==${groupIndex} then error("invalid protected instruction")`;
      const chain = rng.shuffle(group).map((handler, index) => `${index ? "elseif" : "if"} ${n.op}==${handler.id} then ${handler.body}`).join(" ");
      return `${groupIndex === 0 ? "if" : "elseif"} ${n.op}%3==${groupIndex} then ${chain} else error("invalid protected instruction") end`;
    }).join(" ");
    return `while true do ${n.fetch};${groupCode} else error("invalid protected instruction") end end`;
  }
  const chain = rng.shuffle(handlers).map((handler, index) => `${index ? "elseif" : "if"} ${n.op}==${handler.id} then ${handler.body}`).join(" ");
  return `while true do ${n.fetch};${chain} else error("invalid protected instruction") end end`;
}

function buildRegion(fn, rng, regionIndex) {
  const fused = fuseSuperinstructions(fn.ir);
  const operations = [...new Set(fused.ir.map((item) => item.op))];
  const opcodeValues = rng.shuffle(Array.from({ length: operations.length }, (_, index) => 101 + index * 37 + rng.int(19)));
  const opcode = new Map(operations.map((operation, index) => [operation, opcodeValues[index]]));
  const poolOrder = rng.shuffle(fn.constants.map((value, index) => ({ value, index })));
  const poolMap = new Map(poolOrder.map((item, index) => [item.index, index]));
  const slotOrder = rng.shuffle(Array.from({ length: fn.slots.size }, (_, index) => index));
  const slotMap = new Map(slotOrder.map((logical, physical) => [logical, physical]));
  const opMask = rng.u32();
  const argMask = rng.u32();
  const slotCount = Math.max(1, fn.slots.size);
  const encoded = fused.ir.map((instruction) => {
    let argument = instruction.arg || 0;
    if (instruction.op === "CONST") argument = poolMap.get(instruction.arg);
    else if (["LOAD", "STORE"].includes(instruction.op)) argument = slotMap.get(instruction.arg);
    else if (instruction.op === "LRETURN") argument = slotMap.get(instruction.slot);
    else if (instruction.op === "CSTORE") argument = poolMap.get(instruction.constant) * slotCount + slotMap.get(instruction.slot);
    return { operation: instruction.op, op: (opcode.get(instruction.op) ^ opMask) >>> 0, arg: (argument ^ argMask) >>> 0 };
  });
  const tagValues = rng.shuffle([rng.int(500) + 31, rng.int(500) + 601, rng.int(500) + 1201, rng.int(500) + 1801, rng.int(500) + 2401]);
  const tags = { number: tagValues[0], string: tagValues[1], true: tagValues[2], false: tagValues[3], nil: tagValues[4] };
  const names = Object.fromEntries(["pc", "stack", "top", "slots", "code", "pool", "op", "arg", "decode"].map((key) => [key, rng.name("_")]));
  const layout = rng.pick(["flat", "record", "split"]);
  const template = rng.pick(["map", "chain", "bucket"]);
  let codeDeclaration;
  let fetch;
  if (layout === "flat") {
    codeDeclaration = `local ${names.code}={${encoded.flatMap((item) => [item.op, item.arg]).join(",")}}`;
    fetch = `local ${names.op}=bit32.bxor(${names.code}[${names.pc}],${opMask});local ${names.arg}=bit32.bxor(${names.code}[${names.pc}+1],${argMask});${names.pc}=${names.pc}+2`;
  } else if (layout === "record") {
    codeDeclaration = `local ${names.code}={${encoded.map((item) => `{${item.op},${item.arg}}`).join(",")}}`;
    fetch = `local w=${names.code}[${names.pc}];${names.pc}=${names.pc}+1;local ${names.op}=bit32.bxor(w[1],${opMask});local ${names.arg}=bit32.bxor(w[2],${argMask})`;
  } else {
    const args = rng.name("_");
    names.args = args;
    codeDeclaration = `local ${names.code}={${encoded.map((item) => item.op).join(",")}};local ${args}={${encoded.map((item) => item.arg).join(",")}}`;
    fetch = `local ${names.op}=bit32.bxor(${names.code}[${names.pc}],${opMask});local ${names.arg}=bit32.bxor(${args}[${names.pc}],${argMask});${names.pc}=${names.pc}+1`;
  }
  names.fetch = fetch;
  const handlers = operations.map((operation) => ({ operation, id: opcode.get(operation), body: handlerBody(operation, names, slotCount, rng.int(2)) }));
  const poolDeclaration = `local ${names.pool}={${poolOrder.map((item) => encodeConstant(item.value, tags, rng)).join(",")}}`;
  const slotInitializers = fn.paramNames.map((parameter) => `${names.slots}[${slotMap.get(fn.slots.get(parameter)) + 1}]=${parameter}`);
  const dataSections = rng.shuffle([codeDeclaration, poolDeclaration, `local ${names.slots}={};${slotInitializers.join(";")}`, `local ${names.stack}={}`, `local ${names.top}=0`, `local ${names.pc}=1`]);
  const body = `${makeDecoder(names.decode, tags, rng)};${dataSections.join(";")};${dispatcher(handlers, opcode, names, rng, template)}`;
  return {
    source: `local function ${fn.name}(${fn.paramNames.join(",")}) ${body} end`,
    config: { region: regionIndex, instructionLayout: layout, dispatcherTemplate: template, operationCount: operations.length, instructionCount: encoded.length, superinstructions: fused.count },
  };
}

export async function virtualizeAnnotatedFunctions(source, parseLuau, rng) {
  const tree = await parseLuau(source);
  const declarations = named(tree.rootNode, "function_declaration");
  const explicitStarts = new Set(annotatedFunctions(tree, source).map((node) => node.startIndex));
  const required = [];
  const automatic = [];
  for (const node of declarations) {
    const explicit = explicitStarts.has(node.startIndex);
    const isLocal = source.slice(node.startIndex, Math.min(node.endIndex, node.startIndex + 40)).startsWith("local function");
    if (!isLocal) {
      if (explicit) { tree.delete(); throw new Error("VM_REQUIRES_LOCAL_FUNCTION"); }
      continue;
    }
    try {
      const compiledFunction = compileFunction(node, source);
      (explicit ? required : automatic).push(compiledFunction);
    } catch (error) {
      if (explicit) { tree.delete(); throw error; }
    }
  }
  // Required regions never downgrade. Other verifier-safe functions are
  // selected automatically, keeping complex code native for hybrid execution.
  const compiled = [...required, ...rng.shuffle(automatic).slice(0, Math.min(6, automatic.length))];
  if (!compiled.length) { tree.delete(); return { source, regions: 0, functions: [], configurations: [] }; }
  const replacements = compiled.map((fn, index) => ({ fn, region: buildRegion(fn, rng, index) }));
  let output = source;
  for (const replacement of [...replacements].sort((a, b) => b.fn.node.startIndex - a.fn.node.startIndex)) {
    output = output.slice(0, replacement.fn.node.startIndex) + `--!nova-generated-region\n${replacement.region.source}` + output.slice(replacement.fn.node.endIndex);
  }
  tree.delete();
  const check = await parseLuau(output); check.delete();
  return { source: output, regions: replacements.length, functions: replacements.map((item) => item.fn.name), configurations: replacements.map((item) => item.region.config) };
}
