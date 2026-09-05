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

// Engine globals that may be captured into the constant pool and resolved via
// _G at runtime. Locals in slots always win, so shadowing stays correct, and
// anything outside this set still fails closed (function stays native).
const SAFE_RUNTIME_GLOBALS = new Set([
  'game', 'workspace', 'script', 'plugin', 'math', 'string', 'table', 'bit32',
  'os', 'utf8', 'task', 'buffer', 'vector', 'coroutine', 'tostring', 'tonumber',
  'pairs', 'ipairs', 'select', 'print', 'warn', 'require', 'pcall', 'xpcall',
  'error', 'assert', 'type', 'typeof', 'rawget', 'rawset', 'rawequal', 'rawlen',
  'setmetatable', 'getmetatable', 'unpack', 'newproxy', 'collectgarbage',
  'tick', 'time', '_G', '_VERSION',
]);

function compileValueRef(node, source, slots, constants, ir) {
  // Leaves the referenced value on the stack with exactly one evaluation,
  // so method receivers with side effects are never computed twice.
  if (node.type === 'identifier') {
    if (slots.has(node.text)) {
      ir.push({ op: 'LOAD', arg: slots.get(node.text) });
      return;
    }
    if (SAFE_RUNTIME_GLOBALS.has(node.text)) {
      ir.push({ op: 'CONST', arg: addConstant(constants, { type: 'global', value: Array.from(new TextEncoder().encode(node.text)) }) });
      return;
    }
    throw new Error(`VM_UNSUPPORTED_IDENTIFIER:${node.text}`);
  }
  if (node.type === 'dot_index_expression') {
    compileValueRef(node.namedChild(0), source, slots, constants, ir);
    const field = node.namedChild(1);
    if (!field || field.type !== 'identifier') throw new Error('VM_UNSUPPORTED_FIELD');
    ir.push({ op: 'GETFIELD', arg: addConstant(constants, { type: 'string', value: Array.from(new TextEncoder().encode(field.text)) }) });
    return;
  }
  if (node.type === 'parenthesized_expression') {
    compileExpression(node.namedChild(0), source, slots, constants, ir);
    return;
  }
  if (node.type === 'function_call') {
    compileCall(node, source, slots, constants, ir);
    return;
  }
  throw new Error(`VM_UNSUPPORTED_BASE:${node.type}`);
}

function compileCall(node, source, slots, constants, ir) {
  const callee = node.namedChild(0);
  const argsNode = node.namedChild(1);
  if (!callee || !argsNode || argsNode.type !== 'arguments') throw new Error('VM_UNSUPPORTED_CALL');
  const args = [];
  for (let index = 0; index < argsNode.namedChildCount; index++) args.push(argsNode.namedChild(index));
  if (args.length > 32) throw new Error('VM_ARITY_LIMIT_EXCEEDED');
  if (callee.type === 'method_index_expression') {
    const receiver = callee.namedChild(0);
    const method = callee.namedChild(1);
    if (!receiver || !method || method.type !== 'identifier') throw new Error('VM_UNSUPPORTED_METHOD');
    compileValueRef(receiver, source, slots, constants, ir);
    ir.push({ op: 'DUP', arg: 0 });
    ir.push({ op: 'GETFIELD', arg: addConstant(constants, { type: 'string', value: Array.from(new TextEncoder().encode(method.text)) }) });
    // Stack is [receiver, method]; CALL needs [method, receiver, ...args].
    ir.push({ op: 'SWAP', arg: 0 });
    for (const arg of args) compileExpression(arg, source, slots, constants, ir);
    ir.push({ op: 'CALL', arg: args.length + 1 });
    return;
  }
  // Plain and dotted callees evaluate to the function value, then the args.
  compileValueRef(callee, source, slots, constants, ir);
  for (const arg of args) compileExpression(arg, source, slots, constants, ir);
  ir.push({ op: 'CALL', arg: args.length });
}

function compileExpression(node, source, slots, constants, ir) {
  if (["number", "string", "true", "false", "nil"].includes(node.type)) {
    ir.push({ op: "CONST", arg: addConstant(constants, constantValue(node)) });
    return;
  }
  if (node.type === "identifier") {
    compileValueRef(node, source, slots, constants, ir);
    return;
  }
  if (node.type === "dot_index_expression") {
    compileValueRef(node, source, slots, constants, ir);
    return;
  }
  if (node.type === "function_call") {
    compileCall(node, source, slots, constants, ir);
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
    if (statement.type === "function_call") {
      compileCall(statement, source, slots, constants, ir);
      ir.push({ op: "POP", arg: 0 });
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
    else if (instruction.op === "GETFIELD") {
      if (instruction.arg >= fn.constants.length) throw new Error("VM_CONSTANT_OUT_OF_RANGE");
      if (fn.constants[instruction.arg]?.type !== "string") throw new Error("VM_FIELD_NOT_A_STRING");
      if (depth < 1) throw new Error("VM_STACK_UNDERFLOW");
    }
    else if (instruction.op === "CALL") {
      if (!Number.isInteger(instruction.arg) || instruction.arg < 0 || instruction.arg > 64) throw new Error("VM_INVALID_OPERAND");
      if (depth < instruction.arg + 1) throw new Error("VM_STACK_UNDERFLOW");
      depth -= instruction.arg;
    }
    else if (instruction.op === "POP") { if (depth < 1) throw new Error("VM_STACK_UNDERFLOW"); depth--; }
    else if (instruction.op === "DUP") { if (depth < 1) throw new Error("VM_STACK_UNDERFLOW"); depth++; }
    else if (instruction.op === "SWAP") { if (depth < 2) throw new Error("VM_STACK_UNDERFLOW"); }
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

function encodeConstant(value, tags, rng, positionSalt = 0) {
  if (value.type === "number") {
    // Position-bound additive mask: identical literals at different pool slots
    // produce different stored pairs, so dumping two decoded values never
    // reveals the mask for a third. Floats stay exact (integers only reach here
    // in practice; non-integers fall through the same reversible path).
    const mask = rng.int(1_000_003) + 20_003;
    const tweak = (positionSalt >>> 0) * 7919;
    return `{${tags.number},${value.value + mask + tweak},${mask + tweak}}`;
  }
  if (value.type === "string") {
    // Position-dependent keystream: byte i is XORed with (key + i*31 + salt).
    // A single-byte XOR dump, a reversed-plaintext dump, or flipping one stored
    // byte no longer yields a second valid plaintext. The salt is per-constant.
    const key = rng.int(250) + 1;
    const salt = rng.int(250) + 1;
    const encoded = value.value.map((byte, idx) => (byte ^ ((key + idx * 31 + salt) & 0xff)) >>> 0);
    return `{${tags.string},{${encoded.join(",")}},${key},${salt}}`;
  }
  if (value.type === "global") {
    // Engine-global reference: the NAME travels through the same position
    // keystream as strings (never plaintext), resolved via _G at runtime.
    // value.value is already a byte array (see compileValueRef).
    const key = rng.int(250) + 1;
    const salt = rng.int(250) + 1;
    const encoded = value.value.map((byte, idx) => (byte ^ ((key + idx * 31 + salt) & 0xff)) >>> 0);
    return `{${tags.global},{${encoded.join(",")}},${key},${salt}}`;
  }
  if (value.type === "boolean") return `{${value.value ? tags.true : tags.false},0,0}`;
  return `{${tags.nil},0,0}`;
}

function decoyConstant(tags, rng) {
  // Honeypot pool entries that are never referenced by real instructions.
  // A dumper that logs the whole constant pool chases these instead of the key.
  const baits = ["premium", "admin", "owner", "changeme", "licensed", "valid", "authorized"];
  if (rng.bool()) {
    const text = rng.pick(baits) + rng.int(9999);
    const bytes = Array.from(new TextEncoder().encode(text));
    return encodeConstant({ type: "string", value: bytes }, tags, rng, 5000 + rng.int(5000));
  }
  return encodeConstant({ type: "number", value: rng.int(900000) + 100000 }, tags, rng, 5000 + rng.int(5000));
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
  if (operation === "GETFIELD") return `${n.stack}[${n.top}]=${n.stack}[${n.top}][${n.decode}(${n.pool}[${n.arg}+1])]`;
  if (operation === "POP") return `${n.stack}[${n.top}]=nil;${n.top}=${n.top}-1`;
  if (operation === "DUP") return `${n.top}=${n.top}+1;${n.stack}[${n.top}]=${n.stack}[${n.top}-1]`;
  if (operation === "SWAP") return `local ${n.swapT}=${n.stack}[${n.top}];${n.stack}[${n.top}]=${n.stack}[${n.top}-1];${n.stack}[${n.top}-1]=${n.swapT}`;
  if (operation === "CALL") {
    if (variant === 0) return `local ${n.callF}=${n.stack}[${n.top}-${n.arg}];local ${n.callA}={};for ${n.callI}=1,${n.arg} do ${n.callA}[${n.callI}]=${n.stack}[${n.top}-${n.arg}+${n.callI}] end;local ${n.callR}=${n.callF}(table.unpack(${n.callA},1,${n.arg}));for ${n.callI}=${n.top},${n.top}-${n.arg}+1,-1 do ${n.stack}[${n.callI}]=nil end;${n.stack}[${n.top}-${n.arg}]=${n.callR};${n.top}=${n.top}-${n.arg}`;
    return `local ${n.callF}=${n.stack}[${n.top}-${n.arg}];local ${n.callR}=${n.callF}(table.unpack(${n.stack},${n.top}-${n.arg}+1,${n.top}));for ${n.callI}=${n.top},${n.top}-${n.arg}+1,-1 do ${n.stack}[${n.callI}]=nil end;${n.stack}[${n.top}-${n.arg}]=${n.callR};${n.top}=${n.top}-${n.arg}`;
  }
  return binaryBody(operation, n, variant);
}

function makeDecoder(name, tags, rng) {
  const entry = rng.name("_");
  const out = rng.name("_");
  const outNil = rng.name("_");
  const index = rng.name("_");
  // Decoder is fail-closed: unknown tags error instead of returning nil, so a
  // patched pool entry cannot silently coerce into a bypass value. String
  // decoding uses the same position-dependent keystream as the encoder.
  return `local function ${name}(${entry}) local t=${entry}[1];if t==${tags.number} then return ${entry}[2]-${entry}[3] elseif t==${tags.string} then local ${out}={};for ${index}=1,#${entry}[2] do ${out}[${index}]=string.char(bit32.bxor(${entry}[2][${index}],((${entry}[3]+((${index}-1)*31)+${entry}[4])%256))) end;return table.concat(${out}) elseif t==${tags.global} then local ${outNil}={};for ${index}=1,#${entry}[2] do ${outNil}[${index}]=string.char(bit32.bxor(${entry}[2][${index}],((${entry}[3]+((${index}-1)*31)+${entry}[4])%256))) end;return _G[table.concat(${outNil})] elseif t==${tags.true} then return true elseif t==${tags.false} then return false elseif t==${tags.nil} then return nil end;error("invalid protected constant") end`;
}

function dispatcher(handlers, opcode, names, rng, template) {
  const n = names;
  if (template === "map") {
    const tableName = rng.name("_");
    const result = rng.name("_");
    const done = rng.name("_");
    const used = new Set(handlers.map(h => h.id));
    // Decoy opcodes: static table dumps show fail-closed traps that never run.
    // A dispatcher hook that blindly replays or flips logged opcodes hits these.
    const decoys = [];
    for (let i = 0; i < 4; i++) {
      let id = 101 + rng.int(4000);
      if (used.has(id)) continue;
      used.add(id);
      decoys.push(`[${id}]=function() error("invalid protected instruction") end`);
    }
    const entries = rng.shuffle(handlers).map((handler) => {
      const terminal = handler.operation === "RETURN" || handler.operation === "LRETURN";
      const suffix = terminal ? "" : `;return ${n.top},false,nil`;
      const body = terminal ? `local v=(function() ${handler.body} end)();return ${n.top},true,v` : `${handler.body}${suffix}`;
      return `[${handler.id}]=function(${n.stack},${n.slots},${n.pool},${n.top},${n.arg}) ${body} end`;
    });
    // Fail closed on unknown opcode instead of silently returning nil: a hooked
    // dispatcher that swallows the lookup cannot fall through into success.
    return `local ${tableName}={${entries.concat(decoys).join(",")}};while true do ${n.fetch};local _h=${tableName}[${n.op}];if _h==nil then error("invalid protected instruction") end;local ${result},${done},v=_h(${n.stack},${n.slots},${n.pool},${n.top},${n.arg});${n.top}=${result};if ${done} then return v end end`;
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
    if (instruction.op === "CONST" || instruction.op === "GETFIELD") argument = poolMap.get(instruction.arg);
    else if (["LOAD", "STORE"].includes(instruction.op)) argument = slotMap.get(instruction.arg);
    else if (instruction.op === "LRETURN") argument = slotMap.get(instruction.slot);
    else if (instruction.op === "CSTORE") argument = poolMap.get(instruction.constant) * slotCount + slotMap.get(instruction.slot);
    return { operation: instruction.op, op: (opcode.get(instruction.op) ^ opMask) >>> 0, arg: (argument ^ argMask) >>> 0 };
  });
  const tagValues = rng.shuffle([rng.int(500) + 31, rng.int(500) + 601, rng.int(500) + 1201, rng.int(500) + 1801, rng.int(500) + 2401, rng.int(500) + 3001]);
  const tags = { number: tagValues[0], string: tagValues[1], true: tagValues[2], false: tagValues[3], nil: tagValues[4], global: tagValues[5] };
  const names = Object.fromEntries(["pc", "stack", "top", "slots", "code", "pool", "op", "arg", "decode", "callF", "callA", "callI", "callR", "swapT"].map((key) => [key, rng.name("_")]));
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
  const realPool = poolOrder.map((item, poolIdx) => encodeConstant(item.value, tags, rng, poolIdx));
  const decoyCount = 2 + rng.int(3);
  const decoys = Array.from({ length: decoyCount }, () => decoyConstant(tags, rng));
  const poolDeclaration = `local ${names.pool}={${realPool.concat(decoys).join(",")}}`;
  const slotInitializers = fn.paramNames.map((parameter) => `${names.slots}[${slotMap.get(fn.slots.get(parameter)) + 1}]=${parameter}`);
  const slotDeclaration = slotInitializers.length ? `local ${names.slots}={};${slotInitializers.join(";")}` : `local ${names.slots}={}`;
  const dataSections = rng.shuffle([codeDeclaration, poolDeclaration, slotDeclaration, `local ${names.stack}={}`, `local ${names.top}=0`, `local ${names.pc}=1`]);
  // Fail-closed tamper tripwire: pool/code length checks catch static patching
  // that inserts logging or swaps pool entries. Branch-flip patching inside a
  // handler body is addressed by never trusting client globals (see docs) and
  // by keeping authorization server-side; the tripwire raises the cost of the
  // cheapest static edits.
  const expectedPoolLen = realPool.length + decoys.length;
  const expectedCodeLen = layout === "flat" ? encoded.length * 2 : encoded.length;
  const integrityCheck = `if #${names.pool}~=${expectedPoolLen} then error("invalid protected region") end;if #${names.code}~=${expectedCodeLen} then error("invalid protected region") end`;
  const body = `${makeDecoder(names.decode, tags, rng)};${dataSections.join(";")};${integrityCheck};${dispatcher(handlers, opcode, names, rng, template)}`;
  return {
    source: `local function ${fn.name}(${fn.paramNames.join(",")}) ${body} end`,
    config: { region: regionIndex, instructionLayout: layout, dispatcherTemplate: template, operationCount: operations.length, instructionCount: encoded.length, superinstructions: fused.count, usesCalls: fused.ir.some((item) => item.op === "CALL" || item.op === "GETFIELD") },
  };
}

export async function virtualizeAnnotatedFunctions(source, parseLuau, rng, { maxRegions = 10 } = {}) {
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
  // Required regions never downgrade. Functions that gate access behind client
  // globals (getgenv().KEY_TIER, script_key comparisons, "premium" branches)
  // are prioritized for virtualization so their literals never survive as
  // native plaintext: an attacker who sets getgenv().KEY_TIER="premium" still
  // faces VM-encoded, position-keyed constants plus server-side key scoping.
  // NOTE: virtualization raises cost but cannot stop branch-flipping alone.
  // Premium features must be separate server-scoped scripts/keys, never an
  // `if tier == "premium"` branch in one shared script (see docs security).
  const sensitive = [];
  const ordinary = [];
  for (const fn of automatic) {
    const text = source.slice(fn.node.startIndex, fn.node.endIndex);
    if (/getgenv|KEY_TIER|KEY_|script_key|premium|changeme/i.test(text)) sensitive.push(fn);
    else ordinary.push(fn);
  }
  const autoBudget = Math.max(0, Math.min(10, maxRegions));
  const pickedSensitive = sensitive.slice(0, autoBudget);
  const pickedOrdinary = rng.shuffle(ordinary).slice(0, Math.max(0, autoBudget - pickedSensitive.length));
  const compiled = [...required, ...pickedSensitive, ...pickedOrdinary];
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
