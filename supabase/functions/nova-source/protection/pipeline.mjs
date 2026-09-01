import { Language, Parser } from "web-tree-sitter";

const encoder = new TextEncoder();
let parserPromise;

function assetPath(name) {
  const url = new URL(`../${name}`, import.meta.url);
  let path = decodeURIComponent(url.pathname);
  if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1);
  // Supabase's Edge compiler/runtime expects a filesystem path for local
  // file:// assets. Passing the URL string makes it concatenate the scheme
  // onto the temporary runtime directory (file:/var/tmp/...), which cannot
  // be read by web-tree-sitter.
  if (url.protocol === "file:") return path;
  if (typeof Deno !== "undefined") return url.href;
  return path;
}

export async function getParser() {
  if (!parserPromise) parserPromise = (async () => {
    await Parser.init({ locateFile: () => assetPath("tree-sitter.wasm") });
    const language = await Language.load(assetPath("tree-sitter-luau.wasm"));
    const parser = new Parser(); parser.setLanguage(language); return parser;
  })();
  return parserPromise;
}

function walk(node, visit) { visit(node); for (let i=0;i<node.namedChildCount;i++) walk(node.namedChild(i),visit); }
function named(node, type) { const found=[]; walk(node,item=>{if(item.type===type)found.push(item);}); return found; }
function child(node, type) { for(let i=0;i<node.namedChildCount;i++){const item=node.namedChild(i);if(item.type===type)return item;} return null; }
function randomInt(max) { if (max<=0) return 0; const bytes=crypto.getRandomValues(new Uint32Array(1)); return bytes[0]%max; }
function shuffle(values) { const copy=[...values]; for(let i=copy.length-1;i>0;i--){const j=randomInt(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];} return copy; }
function randomName() { return `_n${Array.from(crypto.getRandomValues(new Uint8Array(7)),v=>v.toString(36).padStart(2,"0")).join("")}`; }
async function sha256Hex(value) { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",typeof value==="string"?encoder.encode(value):value)),byte=>byte.toString(16).padStart(2,"0")).join(""); }

export async function parseLuau(source) {
  const parser=await getParser(); const tree=parser.parse(source); const errors=[];
  walk(tree.rootNode,node=>{if(node.type==="ERROR"||node.isMissing)errors.push({type:node.type,start:node.startPosition,end:node.endPosition,text:source.slice(node.startIndex,Math.min(node.endIndex,node.startIndex+120))});});
  if(tree.rootNode.hasError||errors.length){tree.delete();const error=new Error("LUAU_PARSE_FAILED");error.details=errors;throw error;}
  return tree;
}

export function analyzeSymbols(tree, source) {
  const scopes=[]; const symbols=[]; const root={id:0,type:"chunk",start:0,end:source.length,parent:null}; scopes.push(root);
  function visit(node,scope){let current=scope;if(["function_declaration","function_definition","block","for_statement","while_statement","repeat_statement"].includes(node.type)&&node!==tree.rootNode){current={id:scopes.length,type:node.type,start:node.startIndex,end:node.endIndex,parent:scope.id};scopes.push(current);}
    if(node.type==="variable_declaration"){const list=child(child(node,"assignment_statement")||node,"variable_list");if(list)named(list,"identifier").forEach(id=>symbols.push({name:id.text,kind:"local",scope:current.id,start:id.startIndex,end:id.endIndex}));}
    if(node.type==="function_declaration"){const id=child(node,"identifier");if(id)symbols.push({name:id.text,kind:source.slice(node.startIndex,id.startIndex).includes("local")?"local-function":"function",scope:scope.id,start:id.startIndex,end:id.endIndex});const parameters=child(node,"parameters");if(parameters)named(parameters,"parameter").forEach(parameter=>{const id=child(parameter,"identifier");if(id)symbols.push({name:id.text,kind:"parameter",scope:current.id,start:id.startIndex,end:id.endIndex});});}
    for(let i=0;i<node.namedChildCount;i++)visit(node.namedChild(i),current);
  }
  visit(tree.rootNode,root); return {scopes,symbols};
}

const numeric = [
  ["numeric-add-zero",t=>`((${t})+0)`],["numeric-sub-zero",t=>`((${t})-0)`],["numeric-mul-one",t=>`((${t})*1)`],["numeric-div-one",t=>`((${t})/1)`],
  ["numeric-double-negate",t=>`(-(-(${t})))`],["numeric-add-folded-zero",t=>`((${t})+(1-1))`],["numeric-sub-folded-zero",t=>`((${t})-(1-1))`],
  ["numeric-parentheses-1",t=>`(${t})`],["numeric-parentheses-2",t=>`((${t}))`],["numeric-parentheses-3",t=>`(((${t})))`],
  ["numeric-zero-left",t=>`(0+(${t}))`],["numeric-one-product",t=>`(1*(${t}))`]
];
const strings = [
  ["string-empty-suffix",t=>`((${t}).."")`],["string-empty-prefix",t=>`(""..(${t}))`],["string-parentheses-1",t=>`(${t})`],["string-parentheses-2",t=>`((${t}))`],
  ["string-empty-double-suffix",t=>`(((${t}).."").."")`],["string-empty-double-prefix",t=>`(""..(""..(${t})))`],["string-balanced-empty",t=>`((""..(${t})).."")`],["string-nested-balanced",t=>`(""..(((${t}).."")))`]
];
const booleans = [
  ["boolean-true-negation",()=>"(not false)","true"],["boolean-false-negation",()=>"(not true)","false"],
  ["boolean-true-equality",()=>"(true==true)","true"],["boolean-false-equality",()=>"(true==false)","false"],
  ["boolean-true-double-negation",t=>`(not not (${t}))`,"true"],["boolean-false-double-negation",t=>`(not not (${t}))`,"false"],
  ["boolean-true-parentheses",t=>`((${t}))`,"true"],["boolean-false-parentheses",t=>`((${t}))`,"false"]
];
const nils = [["nil-parentheses-1",t=>`(${t})`],["nil-parentheses-2",t=>`((${t}))`],["nil-parentheses-3",t=>`(((${t})))`],["nil-parentheses-4",t=>`((((${t}))))`]];
const identifiers = [["expression-parentheses-1",t=>`(${t})`],["expression-parentheses-2",t=>`((${t}))`],["expression-parentheses-3",t=>`(((${t})))`],["expression-parentheses-4",t=>`((((${t}))))`],["expression-parentheses-5",t=>`(((((${t})))))`],["expression-parentheses-6",t=>`((((((${t}))))))`]];
export const PASS_CATALOG=[...numeric.map(v=>({...v,node:"number"})),...strings.map(v=>({...v,node:"string"})),...booleans.map(v=>({...v,node:v[2]})),...nils.map(v=>({...v,node:"nil"})),...identifiers.map(v=>({...v,node:"identifier"}))].map(item=>({name:item[0]||item.name,format:item[1]||item.format,node:item.node}));

function expressionIdentifier(node) { return node.parent && ["binary_expression","unary_expression","expression_list","arguments","parenthesized_expression"].includes(node.parent.type); }
function replace(source,node,value){return source.slice(0,node.startIndex)+value+source.slice(node.endIndex);}
export async function transformLuau(source,{maxPasses=36}={}) {
  let output=source; const applied=[];
  for(const pass of shuffle(PASS_CATALOG).slice(0,Math.min(maxPasses,PASS_CATALOG.length))){const tree=await parseLuau(output);let candidates=named(tree.rootNode,pass.node);if(pass.node==="identifier")candidates=candidates.filter(expressionIdentifier);candidates=shuffle(candidates);let changed=false;for(const node of candidates){const value=pass.format(node.text);if(!value)continue;const candidate=replace(output,node,value);try{const check=await parseLuau(candidate);check.delete();output=candidate;applied.push(pass.name);changed=true;break;}catch{} }tree.delete();if(!changed)continue;}
  return {source:output,applied,available:PASS_CATALOG.map(pass=>pass.name)};
}

const BINARY={"+":"ADD","-":"SUB","*":"MUL","/":"DIV","%":"MOD","^":"POW","..":"CONCAT","==":"EQ","~=":"NE","<":"LT","<=":"LE",">":"GT",">=":"GE"};
function operatorOf(node,source){const left=node.namedChild(0),right=node.namedChild(1);return source.slice(left.endIndex,right.startIndex).trim();}
function compileExpression(node,source,slots,constants,ir){
  if(node.type==="number"||node.type==="string"||node.type==="true"||node.type==="false"||node.type==="nil"){let index=constants.indexOf(node.text);if(index<0){constants.push(node.text);index=constants.length-1;}ir.push(["CONST",index]);return;}
  if(node.type==="identifier"){if(!slots.has(node.text))throw new Error(`VM_UNSUPPORTED_IDENTIFIER:${node.text}`);ir.push(["LOAD",slots.get(node.text)]);return;}
  if(node.type==="parenthesized_expression"){compileExpression(node.namedChild(0),source,slots,constants,ir);return;}
  if(node.type==="unary_expression"){const value=node.namedChild(node.namedChildCount-1);const op=source.slice(node.startIndex,value.startIndex).trim();compileExpression(value,source,slots,constants,ir);if(op==="-")ir.push(["NEG",0]);else if(op==="not")ir.push(["NOT",0]);else if(op==="#")ir.push(["LEN",0]);else throw new Error(`VM_UNSUPPORTED_UNARY:${op}`);return;}
  if(node.type==="binary_expression"){const left=node.namedChild(0),right=node.namedChild(1),op=operatorOf(node,source);if(!BINARY[op])throw new Error(`VM_UNSUPPORTED_BINARY:${op}`);compileExpression(left,source,slots,constants,ir);compileExpression(right,source,slots,constants,ir);ir.push([BINARY[op],0]);return;}
  throw new Error(`VM_UNSUPPORTED_EXPRESSION:${node.type}`);
}
function compileFunction(node,source){
  const name=child(node,"identifier")?.text;if(!name)throw new Error("VM_FUNCTION_NAME_REQUIRED");const parameters=child(node,"parameters");const body=child(node,"block");if(!body)throw new Error("VM_FUNCTION_BODY_REQUIRED");
  const slots=new Map();const paramNames=[];if(parameters)named(parameters,"parameter").forEach(parameter=>{const id=child(parameter,"identifier");if(id&&!slots.has(id.text)){slots.set(id.text,slots.size);paramNames.push(id.text);}});
  const constants=[];const ir=[];
  for(let i=0;i<body.namedChildCount;i++){const statement=body.namedChild(i);if(statement.type==="variable_declaration"){const assignment=child(statement,"assignment_statement");const list=assignment&&child(assignment,"variable_list"),values=assignment&&child(assignment,"expression_list");if(!list||!values||list.namedChildCount!==1||values.namedChildCount!==1)throw new Error("VM_UNSUPPORTED_LOCAL_DECLARATION");const id=list.namedChild(0);if(id.type!=="identifier")throw new Error("VM_UNSUPPORTED_LOCAL_TARGET");if(!slots.has(id.text))slots.set(id.text,slots.size);compileExpression(values.namedChild(0),source,slots,constants,ir);ir.push(["STORE",slots.get(id.text)]);continue;}
    if(statement.type==="return_statement"){const values=child(statement,"expression_list");if(!values||values.namedChildCount!==1)throw new Error("VM_REQUIRES_SINGLE_RETURN");compileExpression(values.namedChild(0),source,slots,constants,ir);ir.push(["RETURN",0]);continue;}throw new Error(`VM_UNSUPPORTED_STATEMENT:${statement.type}`);}
  if(!ir.some(item=>item[0]==="RETURN"))throw new Error("VM_RETURN_REQUIRED");const compiled={name,paramNames,slots,constants,ir,node};verifyIR(compiled);return compiled;
}
function verifyIR(fn){
  if(fn.ir.length>16384)throw new Error("VM_INSTRUCTION_LIMIT_EXCEEDED");if(fn.constants.length>4096)throw new Error("VM_CONSTANT_LIMIT_EXCEEDED");if(fn.slots.size>1024)throw new Error("VM_SLOT_LIMIT_EXCEEDED");
  let depth=0;let returned=false;for(const [operation,operand] of fn.ir){if(!Number.isInteger(operand)||operand<0)throw new Error("VM_INVALID_OPERAND");if(operation==="CONST"){if(operand>=fn.constants.length)throw new Error("VM_CONSTANT_OUT_OF_RANGE");depth++;}else if(operation==="LOAD"){if(operand>=fn.slots.size)throw new Error("VM_SLOT_OUT_OF_RANGE");depth++;}else if(operation==="STORE"){if(depth<1||operand>=fn.slots.size)throw new Error("VM_STACK_UNDERFLOW");depth--;}else if(["NEG","NOT","LEN"].includes(operation)){if(depth<1)throw new Error("VM_STACK_UNDERFLOW");}else if(Object.values(BINARY).includes(operation)){if(depth<2)throw new Error("VM_STACK_UNDERFLOW");depth--;}else if(operation==="RETURN"){if(depth<1)throw new Error("VM_STACK_UNDERFLOW");depth--;returned=true;}else throw new Error(`VM_INVALID_OPCODE:${operation}`);if(depth>2048)throw new Error("VM_STACK_LIMIT_EXCEEDED");}if(!returned)throw new Error("VM_RETURN_REQUIRED");return true;
}
function literal(text){if(text==="true"||text==="false"||text==="nil"||/^[-+]?\d/.test(text)||text.startsWith('"')||text.startsWith("'"))return text;throw new Error("VM_UNSUPPORTED_CONSTANT");}
function vmRegion(fn){
  const operations=shuffle([...new Set(fn.ir.map(item=>item[0]))]);const opcode=new Map(operations.map((name,index)=>[name,11+index*7+randomInt(5)]));const constOrder=shuffle(fn.constants.map((value,index)=>({value,index})));const constMap=new Map(constOrder.map((item,index)=>[item.index,index]));const encoded=[];for(const [name,operand] of fn.ir){encoded.push(opcode.get(name),name==="CONST"?constMap.get(operand):operand);}
  const pc=randomName(),stack=randomName(),top=randomName(),slots=randomName(),code=randomName(),pool=randomName(),op=randomName(),arg=randomName();const handlers=[];
  const binary={ADD:"a+b",SUB:"a-b",MUL:"a*b",DIV:"a/b",MOD:"a%b",POW:"a^b",CONCAT:"a..b",EQ:"a==b",NE:"a~=b",LT:"a<b",LE:"a<=b",GT:"a>b",GE:"a>=b"};
  for(const name of operations){const id=opcode.get(name);let body="";if(name==="CONST")body=`${top}=${top}+1;${stack}[${top}]=${pool}[${arg}+1]`;else if(name==="LOAD")body=`${top}=${top}+1;${stack}[${top}]=${slots}[${arg}+1]`;else if(name==="STORE")body=`${slots}[${arg}+1]=${stack}[${top}];${stack}[${top}]=nil;${top}=${top}-1`;else if(name==="RETURN")body=`return ${stack}[${top}]`;else if(name==="NEG")body=`${stack}[${top}]=-${stack}[${top}]`;else if(name==="NOT")body=`${stack}[${top}]=not ${stack}[${top}]`;else if(name==="LEN")body=`${stack}[${top}]=#${stack}[${top}]`;else{body=`local b=${stack}[${top}];local a=${stack}[${top}-1];${stack}[${top}]=nil;${top}=${top}-1;${stack}[${top}]=${binary[name]}`;}handlers.push({id,body});}
  const dispatch=randomInt(2)===0?`local h={${shuffle(handlers).map(h=>`[${h.id}]=function(${stack},${slots},${pool},${top},${arg}) ${h.body.startsWith("return ")?`return ${stack}[${top}],true`:`${h.body};return ${top},false`} end`).join(",")}};while true do local ${op}=${code}[${pc}];local ${arg}=${code}[${pc}+1];${pc}=${pc}+2;local r,d=h[${op}](${stack},${slots},${pool},${top},${arg});if d then return r end;${top}=r end`:`while true do local ${op}=${code}[${pc}];local ${arg}=${code}[${pc}+1];${pc}=${pc}+2;${shuffle(handlers).map((h,i)=>`${i?"elseif":"if"} ${op}==${h.id} then ${h.body}`).join(" ")} else error("invalid protected instruction") end end`;
  return `local function ${fn.name}(${fn.paramNames.join(",")}) local ${code}={${encoded.join(",")}};local ${pool}={${constOrder.map(item=>literal(item.value)).join(",")}};local ${slots}={${fn.paramNames.join(",")}};local ${stack}={};local ${top}=0;local ${pc}=1;${dispatch} end`;
}

export async function virtualizeAnnotatedFunctions(source) {
  const tree=await parseLuau(source);const functions=named(tree.rootNode,"function_declaration").filter(node=>source.slice(Math.max(0,node.startIndex-80),node.startIndex).trimEnd().endsWith("--!nova-vm"));if(!functions.length){tree.delete();return{source,regions:0,functions:[]};}
  const compiled=functions.map(node=>compileFunction(node,source));let output=source;for(const fn of [...compiled].sort((a,b)=>b.node.startIndex-a.node.startIndex))output=output.slice(0,fn.node.startIndex)+vmRegion(fn)+output.slice(fn.node.endIndex);tree.delete();const check=await parseLuau(output);check.delete();return{source:output,regions:compiled.length,functions:compiled.map(fn=>fn.name)};
}

export async function protectLuau(source,{maxPasses=36}={}) {
  if(typeof source!=="string"||source.length>1048576)throw new Error("PROTECTION_INPUT_LIMIT_EXCEEDED");const started=performance.now();const inputTree=await parseLuau(source);const analysis=analyzeSymbols(inputTree,source);inputTree.delete();const transformed=await transformLuau(source,{maxPasses});const virtualized=await virtualizeAnnotatedFunctions(transformed.source);const outputTree=await parseLuau(virtualized.source);outputTree.delete();const elapsedMs=Math.round(performance.now()-started);if(elapsedMs>12000)throw new Error("PROTECTION_TIME_LIMIT_EXCEEDED");return{source:virtualized.source,manifest:{pipeline:"nova-luau-1",parser:"tree-sitter-luau-1.2.0",irVersion:1,vmVerifier:"nova-stack-verifier-1",formatVersion:1,inputHash:await sha256Hex(source),outputHash:await sha256Hex(virtualized.source),passes:transformed.applied,passCatalog:transformed.available,scopes:analysis.scopes.length,symbols:analysis.symbols.length,vmRegions:virtualized.regions,virtualizedFunctions:virtualized.functions,elapsedMs}};
}
