#!/usr/bin/env node
// Checks the tool contract in tools/: the structure in tools/*.json and the wording in
// tools/text/*.md. Reports which wording is still missing, text over the length limits,
// non-English text, and names in the wording that do not exist (tools, parameters,
// question ids, preset and capability ids, error codes).
// Usage: node scripts/check-tools.mjs [--strict] [--missing]
//   --strict   missing wording is an error (use before a release)
//   --missing  list every missing heading instead of a count per file
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LIMITS,
  OVER_LISTED_BYTES,
  SERVER_SECTIONS,
  TEXT_FILES,
  TOOL_SECTIONS,
  OPTIONAL_TOOL_SECTIONS,
  OPTIONAL_HINT_SUBSECTIONS,
  TOOL_VERBS,
  allEnumValues,
  allNames,
  allTools,
  buildContract,
  describedAt,
  hasWording,
  isPlaceholder,
  keywordPaths,
  levelOf,
  listedBytes,
  loadContract,
  localListed,
  propertyPaths,
  registryIds,
  resolveRefs,
} from './lib/contract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STRICT = process.argv.includes('--strict');
const LIST_MISSING = process.argv.includes('--missing');

const errors = [];
const warnings = [];
const missing = new Map();
let written = 0;
let expected = 0;
const fail = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const noteMissing = (file, what) => {
  if (!missing.has(file)) missing.set(file, []);
  missing.get(file).push(what);
};

// Unreleased tools are held to the same rules as released ones, so the checks run on both.
const c = loadContract(ROOT);
const listed = allTools(c.index);
const { contract, problems, ids } = buildContract(c, { tools: listed });
problems.forEach(fail);

// ---------------------------------------------------------------- structure

const TOOL_NAME = new RegExp(`^(${TOOL_VERBS.join('|')})(_[a-z]+)+$`);
const CALLERS = new Set(['main', 'worker', 'any']);
// Input schemas stay plain: no combinators or conditionals at any depth, counting what a $ref
// pulls in. Clients turn tool inputs into the narrower schema dialects their models accept, and a
// client that cannot convert one may drop the whole tool. Output schemas may use them.
const INPUT_FORBIDDEN = ['oneOf', 'anyOf', 'allOf', 'not', 'if', 'then', 'else', 'dependentSchemas'];
const HINTS = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'];
const codes = {
  errors: new Set(Object.keys(c.messages.errors)),
  notices: new Set(Object.keys(c.messages.notices)),
  hints: new Set(Object.keys(c.messages.hints)),
};
const used = { errors: new Set(), notices: new Set(), hints: new Set() };

if (new Set(listed).size !== listed.length) fail('tools/index.json: a tool is listed twice');
for (const f of c.strayFiles) fail(`tools/${f}: not listed in tools/index.json`);
for (const name of listed) {
  const src = c.tools.get(name);
  const where = `tools/${name}.json`;
  if (!TOOL_NAME.test(name)) fail(`${where}: a tool name is a verb (${TOOL_VERBS.join(', ')}) and an object, in snake_case`);
  if (!src) continue;
  if (src.name !== name) fail(`${where}: "name" must be ${name}`);
  if (!CALLERS.has(src.caller)) fail(`${where}: "caller" must be one of main, worker, any`);
  for (const k of ['spends_credits', 'slow', 'always_load']) if (typeof src[k] !== 'boolean') fail(`${where}: "${k}" must be true or false`);
  if (src.text_only !== undefined && src.text_only !== true) fail(`${where}: "text_only" is either true or left out`);
  if (src.asks_user !== undefined && !(src.asks_user === true && src.spends_credits)) {
    fail(`${where}: "asks_user" is either true or left out, and is for tools that spend credits`);
  }
  if (src.text_after !== undefined && !(src.text_only && Array.isArray(src.text_after) && src.text_after.length)) {
    fail(`${where}: "text_after" is a list of result fields and needs "text_only"`);
  }
  if (src.listed_depth !== undefined && !(Number.isInteger(src.listed_depth) && src.listed_depth > 0)) {
    fail(`${where}: "listed_depth" is the number of parameter levels with wording, or left out`);
  }
  if (src.listed_also !== undefined && !(src.listed_depth && Array.isArray(src.listed_also) && src.listed_also.length)) {
    fail(`${where}: "listed_also" is a list of parameters below "listed_depth" that keep a line of wording`);
  }
  if (src.max_result_chars !== undefined && !(Number.isInteger(src.max_result_chars) && src.max_result_chars > 0 && src.max_result_chars <= LIMITS.resultChars)) {
    fail(`${where}: "max_result_chars" must be an integer up to ${LIMITS.resultChars}`);
  }
  for (const h of HINTS) if (typeof src.annotations?.[h] !== 'boolean') fail(`${where}: annotations.${h} must be true or false`);
  const a = src.annotations ?? {};
  if (a.readOnlyHint && src.spends_credits) fail(`${where}: a read-only tool cannot spend credits`);
  if (a.readOnlyHint && a.destructiveHint) fail(`${where}: a read-only tool cannot be destructive`);
  if (src.spends_credits && a.readOnlyHint !== false) fail(`${where}: a tool that spends credits must set readOnlyHint to false`);

  const input = src.input ?? {};
  if (input.type !== 'object') fail(`${where}: input must be an object schema`);
  if ('$ref' in input) fail(`${where}: input must not be a "$ref" at the top level; some clients reject it`);
  if (input.additionalProperties !== false) fail(`${where}: input must set "additionalProperties": false`);
  const resolved = resolveRefs(JSON.parse(JSON.stringify(input)), c.shared.$defs, [], where);
  for (const { keyword, path } of keywordPaths(resolved, INPUT_FORBIDDEN)) {
    fail(`${where}: input must not use "${keyword}" ${path ? `at ${path}` : 'at the top level'} (counting what a $ref pulls in); some clients reject it`);
  }
  for (const path of propertyPaths(resolved)) {
    const leaf = path.split('.').pop();
    if (leaf === 'limit') {
      const node = resolved.properties?.limit;
      if (!node || node.type !== 'integer' || node.default === undefined || node.maximum === undefined || node.default > node.maximum || node.minimum < 1) {
        fail(`${where}: "limit" must be an integer with a minimum of 1, a default and a maximum`);
      }
    }
  }
  for (const [kind, key] of [['errors', 'errors'], ['errors', 'item_errors'], ['errors', 'background_errors'], ['notices', 'notices'], ['hints', 'hints']]) {
    for (const code of src[key] ?? []) {
      if (!codes[kind].has(code)) fail(`${where}: unknown ${kind.slice(0, -1)} code ${code}`);
      used[kind].add(code);
    }
  }
}
for (const [code, h] of Object.entries(c.messages.hints)) {
  if (h.tool !== null && !listed.includes(h.tool)) fail(`tools/messages.json: hint ${code} names unknown tool ${h.tool}`);
}
for (const kind of ['errors', 'notices', 'hints']) {
  for (const code of codes[kind]) if (!used[kind].has(code)) warn(`tools/messages.json: ${kind.slice(0, -1)} ${code} is not used by any tool`);
}
for (const kind of ['errors', 'notices', 'hints']) {
  for (const code of codes[kind]) if (!/^[A-Z][A-Z0-9_]*$/.test(code)) fail(`tools/messages.json: code ${code} must be UPPER_SNAKE_CASE`);
}

// Every "required" name must be a property of the same object (or of the variant root).
function checkRequired(node, where, rootProps = {}) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((n) => checkRequired(n, where, rootProps));
    return;
  }
  if (Array.isArray(node.required)) {
    for (const r of node.required) {
      if (!(r in (node.properties ?? {})) && !(r in rootProps)) fail(`${where}: "${r}" is required but not defined`);
    }
  }
  for (const [k, v] of Object.entries(node)) {
    if (k === 'oneOf') checkRequired(v, where, { ...rootProps, ...(node.properties ?? {}) });
    else if (v && typeof v === 'object') checkRequired(v, where, {});
  }
}
// Some hosts refuse a tool whose parameters hold an object that names no field, or a list that does not
// say what it lists.
function checkOpenShapes(node, where) {
  const types = [node.type].flat();
  if (types.includes('object') && !Object.keys(node.properties ?? {}).length) fail(`${where}: an object that names no field; some clients reject it`);
  if (types.includes('array') && !node.items?.type) fail(`${where}: a list that does not say what it lists; some clients reject it`);
  for (const [name, child] of Object.entries(node.properties ?? {})) checkOpenShapes(child, `${where}.${name}`);
  if (node.items) checkOpenShapes(node.items, `${where}[]`);
}
for (const { definition: d, contract: k } of contract.tools) {
  const listed = k.listed_input ?? d.inputSchema;
  if (Object.keys(listed.properties ?? {}).length) checkOpenShapes(listed, `${d.name} input`);
  if (k.listed_input) {
    const [all, shown] = [d.inputSchema, k.listed_input].map((schema) => propertyPaths(schema).join('\n'));
    if (all !== shown) fail(`${d.name}: the listed parameters are not the ones calls are checked against`);
  }
  if (!OVER_LISTED_BYTES.has(d.name)) {
    for (const [server, schema] of [['', listed], [' on a self-hosted server', localListed(listed, k.local_parameters)]]) {
      const bytes = listedBytes(schema);
      if (bytes > LIMITS.listedParamBytes) warn(`${d.name}: its parameters come to ${bytes} bytes${server}, over ${LIMITS.listedParamBytes}, so Codex shows them without any description; say less there, or say it in the guide of the tool`);
    }
  }
  checkRequired(d.inputSchema, `${d.name} input`);
  checkRequired(d.outputSchema, `${d.name} output`);
  if (k.background_result) checkRequired(k.background_result, `${d.name} background result`);
}
for (const key of Object.keys(contract.schemas)) checkRequired(contract.schemas[key], `schemas.${key}`);

// The parameters query_data_source takes per item are exactly the parameter names the registry defines.
{
  const items = contract.tools.find((t) => t.definition.name === 'query_data_source')?.definition.inputSchema.properties.items?.items;
  const fields = new Set(Object.keys(items?.properties ?? {}));
  for (const p of ids.params) if (!fields.has(p)) fail(`tools/query_data_source.json: items lack the registry parameter "${p}"`);
  for (const f of fields) if (!ids.params.includes(f)) fail(`tools/query_data_source.json: item field "${f}" is not a registry parameter`);
}

// ---------------------------------------------------------------- what a server lists

// Rules for the tools servers list: their names and values are fixed once published. An unreleased
// tool has to meet them when it is released.
{
  const { contract: released } = buildContract(c);
  const unreleased = c.index.unreleased ?? [];
  const codeValues = new Set([...codes.errors, ...codes.notices, ...codes.hints, ...listed]);
  for (const { definition: d, contract: k } of released.tools) {
    const where = `tools/${d.name}.json`;
    const fields = new Set([...allNames(d.inputSchema), ...allNames(d.outputSchema), ...allNames(k.background_result)]);
    if (fields.has('host')) fail(`${where}: a field named "host" can mean a website or the agent's own environment; use "site", "rival_site" or "host_capabilities"`);
    if (d.inputSchema.properties?.action && !d.inputSchema.required?.includes('action')) {
      fail(`${where}: a tool that does different things by "action" must require it`);
    }
    for (const value of [...allEnumValues(d.outputSchema), ...allEnumValues(k.background_result)]) {
      if (codeValues.has(value)) fail(`${where}: the result lists "${value}" in an enum; leave codes and tool names open, a client may check results against an older list`);
    }
  }
  if ('host' in (c.registry.params ?? {})) fail('registry/registry.json: name the parameter "rival_site", not "host"');
  const mentions = (value, where) => {
    if (typeof value === 'string') {
      for (const name of unreleased) if (new RegExp(`\\b${name}\\b`).test(value)) fail(`${where}: names ${name}, which no server lists yet`);
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) mentions(child, `${where} ${child?.definition?.name ?? child?.code ?? key}`);
    }
  };
  mentions(released, 'contract:');
}

// ---------------------------------------------------------------- names the wording may mention

const known = new Set([
  ...listed,
  ...codes.errors,
  ...codes.notices,
  ...codes.hints,
  ...ids.units,
  ...ids.questions,
  ...ids.allPresets,
  ...ids.capabilities,
  ...ids.views,
  ...ids.chapters,
  'quick',
  'deep',
]);
for (const t of contract.tools) {
  allNames(t.definition.inputSchema, known);
  allNames(t.definition.outputSchema, known);
  allEnumValues(t.definition.inputSchema, known);
  allEnumValues(t.definition.outputSchema, known);
  if (t.contract.background_result) allNames(t.contract.background_result, known);
}
for (const e of contract.errors) {
  allNames(e.data, known);
  allEnumValues(e.data, known);
}
for (const key of Object.keys(contract.schemas)) allNames(contract.schemas[key], known);
const paramPaths = new Map(contract.tools.map((t) => [t.definition.name, propertyPaths(t.definition.inputSchema)]));
const allParamPaths = new Set([...paramPaths.values()].flat());
for (const p of allParamPaths) known.add(p);

const NON_ENGLISH = [
  [0x3000, 0x303f],
  [0x3040, 0x30ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xac00, 0xd7af],
  [0xff00, 0xffef],
];
const hasNonEnglish = (s) => [...s].some((ch) => NON_ENGLISH.some(([lo, hi]) => ch.codePointAt(0) >= lo && ch.codePointAt(0) <= hi));

function checkNames(body, where) {
  for (const m of body.matchAll(/`([^`\n]+)`/g)) {
    const raw = m[1].trim();
    if (/[\s/=:{}[\]"'(),<>]/.test(raw) || /^[0-9.\-+]+$/.test(raw) || ['true', 'false', 'null'].includes(raw)) continue;
    const token = raw.replace(/@(quick|deep)$/, '');
    if (known.has(token)) continue;
    const q = /^([a-z][a-z_]*)\.(\*|[a-z][a-z_]*)$/.exec(token);
    if (q && q[2] === '*' && ids.units.includes(q[1])) continue;
    if (/^@?(1|2)$/.test(token) || /@(1|2)$/.test(raw)) {
      fail(`${where}: "${raw}" uses a numeric level; write @quick or @deep`);
    } else if (/^[A-Z][A-Z0-9_]+$/.test(token)) {
      fail(`${where}: "${raw}" is not an error, notice or next-step code`);
    } else if (TOOL_NAME.test(token)) {
      fail(`${where}: "${raw}" is not a tool`);
    } else if (q) {
      fail(`${where}: "${raw}" is not a question id or a parameter`);
    } else if (/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(token)) {
      fail(`${where}: "${raw}" is not a mode, focus, view or chapter id`);
    } else {
      warn(`${where}: "${raw}" is not a name the contract knows`);
    }
  }
}

const sentences = (s) => s.split(/(?<=[.!?])\s+/).filter((x) => /[A-Za-z]/.test(x));

// Checks one piece of wording. Returns true when it is written.
function checkText(body, where, { hard, soft, file, label }) {
  expected += 1;
  if (isPlaceholder(body)) {
    noteMissing(file, label);
    return false;
  }
  written += 1;
  if (hasNonEnglish(body)) fail(`${where}: non-English characters`);
  if (hard && body.length > hard) fail(`${where}: ${body.length} characters, over the limit of ${hard}`);
  else if (soft && body.length > soft) warn(`${where}: ${body.length} characters, over the guideline of ${soft}`);
  checkNames(body, where);
  return true;
}

// ---------------------------------------------------------------- wording files

const docs = [
  ['server', c.text.server, 'Server'],
  ['shared', c.text.shared, 'Shared parameters'],
  ['errors', c.text.errors, 'Errors'],
  ['notices', c.text.notices, 'Notices'],
  ['hints', c.text.hints, 'Next steps'],
];
for (const [, doc, h1] of docs) {
  const file = `tools/text/${doc.file}`;
  if (!doc.exists) {
    fail(`${file}: missing; run npm run scaffold-text`);
    continue;
  }
  if (doc.h1 !== h1) fail(`${file}: the first heading must be "# ${h1}"`);
  for (const d of doc.duplicates) fail(`${file}: duplicate heading ${d}`);
}
for (const [name, doc] of c.text.tools) {
  const file = `tools/text/${name}.md`;
  if (!doc.exists) {
    fail(`${file}: missing; run npm run scaffold-text`);
    continue;
  }
  if (doc.h1 !== name) fail(`${file}: the first heading must be "# ${name}"`);
  for (const d of doc.duplicates) fail(`${file}: duplicate heading ${d}`);
}
for (const f of c.text.strayFiles) fail(`tools/text/${f}: no tool or message list uses this file`);

// Server
{
  const doc = c.text.server;
  const file = 'tools/text/server.md';
  for (const k of doc.sections.keys()) if (!SERVER_SECTIONS.includes(k)) fail(`${file}: unknown section "${k}"`);
  checkText(doc.sections.get('Title')?.body, `${file} Title`, { hard: LIMITS.title, file, label: 'Title' });
  checkText(doc.sections.get('Instructions')?.body, `${file} Instructions`, { hard: LIMITS.instructions, file, label: 'Instructions' });
  checkText(doc.sections.get('Local instructions')?.body, `${file} Local instructions`, { hard: LIMITS.instructions, file, label: 'Local instructions' });
  for (const k of ['Instructions', 'Local instructions']) {
    const first = (doc.sections.get(k)?.body ?? '').trim().split('\n')[0];
    if (first.length > LIMITS.instructionsFirstLine) fail(`${file} ${k}: the first line has ${first.length} characters, over the limit of ${LIMITS.instructionsFirstLine}; it has to say on its own when to use the server`);
  }
  checkText(doc.sections.get('Guide without the skill')?.body, `${file} Guide without the skill`, { hard: LIMITS.guide, file, label: 'Guide without the skill' });
}

// Messages
for (const [key, doc] of [['errors', c.text.errors], ['notices', c.text.notices], ['hints', c.text.hints]]) {
  const file = `tools/text/${TEXT_FILES[key]}`;
  for (const k of doc.sections.keys()) if (!codes[key].has(k)) fail(`${file}: "${k}" is not a ${key.slice(0, -1)} code`);
  const allowedSubs = key === 'hints' ? OPTIONAL_HINT_SUBSECTIONS : [];
  for (const code of codes[key]) {
    checkText(doc.sections.get(code)?.body, `${file} ${code}`, { hard: LIMITS.messageHard, soft: LIMITS.messageWarn, file, label: code });
    for (const [sub, body] of doc.sections.get(code)?.subs ?? []) {
      if (!allowedSubs.includes(sub)) fail(`${file} ${code}: unknown subsection "${sub}"`);
      else checkText(body, `${file} ${code} ${sub}`, { hard: LIMITS.messageHard, soft: LIMITS.messageWarn, file, label: `${code} ${sub}` });
    }
  }
}

// Shared parameters: one description used by every tool that has the parameter and does not
// write its own. Counted once here.
{
  const file = 'tools/text/shared.md';
  for (const [path, s] of c.text.shared.sections) {
    if (!allParamPaths.has(path)) fail(`${file}: "${path}" is not a parameter of any tool`);
    else checkText(s.body, `${file} ${path}`, { hard: LIMITS.paramHard, soft: LIMITS.paramWarn, file, label: path });
  }
}

// Tools
for (const { definition: d } of contract.tools) {
  const name = d.name;
  const doc = c.text.tools.get(name);
  const file = `tools/text/${name}.md`;
  for (const k of doc.sections.keys()) if (!TOOL_SECTIONS.includes(k) && !OPTIONAL_TOOL_SECTIONS.includes(k)) fail(`${file}: unknown section "${k}"`);
  checkText(doc.sections.get('Title')?.body, `${file} Title`, { hard: LIMITS.title, file, label: 'Title' });
  for (const label of ['Description', 'Local description']) {
    if (label === 'Local description' && !doc.sections.has(label)) continue;
    const description = doc.sections.get(label)?.body;
    if (checkText(description, `${file} ${label}`, { hard: LIMITS.description, soft: LIMITS.descriptionWarn, file, label })) {
      const s = sentences(description);
      if (s.length < 3) warn(`${file} ${label}: ${s.length} sentence(s); write at least three or four`);
      if (!/Quiet Winners/.test(s[0] ?? '')) warn(`${file} ${label}: the first sentence should name Quiet Winners`);
    }
  }
  const paths = paramPaths.get(name);
  for (const [p, body] of doc.sections.get('Local parameters')?.subs ?? []) {
    if (!paths.includes(p)) fail(`${file} Local parameters: "${p}" is not a parameter of ${name}`);
    else checkText(body, `${file} Local parameters ${p}`, { hard: LIMITS.paramHard, soft: LIMITS.paramWarn, file, label: `Local parameters ${p}` });
  }
  const own = doc.sections.get('Parameters')?.subs ?? new Map();
  for (const p of own.keys()) if (!paths.includes(p)) fail(`${file}: "${p}" is not a parameter of ${name}`);
  const src = c.tools.get(name);
  const depth = src?.listed_depth;
  for (const p of src?.listed_also ?? []) if (!paths.includes(p) || levelOf(p) <= depth) fail(`tools/${name}.json: "listed_also" names "${p}", which is not a parameter below level ${depth}`);
  if (depth) {
    for (const [section, subs] of [['Parameters', own], ['Local parameters', doc.sections.get('Local parameters')?.subs ?? new Map()]]) {
      for (const [p, body] of subs) {
        if (!hasWording(src, p)) warn(`${file} ${section}: "${p}" is below level ${depth}, where servers list no wording; say it in the guide of the tool`);
        else if (sentences(body).length > LIMITS.listedParamSentences) warn(`${file} ${section} ${p}: over ${LIMITS.listedParamSentences} sentences; say how to write it well in the guide of the tool`);
      }
    }
  }
  for (const p of paths) {
    if (!hasWording(src, p)) continue;
    const ownBody = own.get(p);
    const hasShared = c.text.shared.sections.has(p);
    let elsewhere = ownBody === undefined && !hasShared ? describedAt(c.text, name, p) : null;
    if (elsewhere?.includes('#')) {
      const [tool, there] = elsewhere.split('#');
      if (!paramPaths.get(tool)?.includes(there) || isPlaceholder(c.text.tools.get(tool).sections.get('Parameters')?.subs.get(there))) {
        fail(`${file}: ${p} is said to repeat ${there} of ${tool}, which has no wording; write it`);
      }
      continue;
    }
    if (elsewhere) {
      // It may repeat a parameter that repeats another in turn; somewhere it has to be written.
      for (let hops = 0; hops < 5 && elsewhere && paths.includes(elsewhere) && !own.has(elsewhere); hops += 1) elsewhere = describedAt(c.text, name, elsewhere);
      if (!elsewhere || !own.has(elsewhere)) fail(`${file}: ${p} is said to repeat another parameter that has no wording; write it`);
      continue;
    }
    if (ownBody !== undefined && !isPlaceholder(ownBody)) {
      checkText(ownBody, `${file} ${p}`, { hard: LIMITS.paramHard, soft: LIMITS.paramWarn, file, label: p });
    } else if (!hasShared) {
      checkText(ownBody, `${file} ${p}`, { hard: LIMITS.paramHard, soft: LIMITS.paramWarn, file, label: p });
    }
    // Otherwise the shared description applies; it is counted once under shared.md.
  }
}

// ---------------------------------------------------------------- report

for (const w of warnings) console.log(`warning: ${w}`);
const missingCount = [...missing.values()].reduce((n, l) => n + l.length, 0);
if (missingCount) {
  console.log(`Wording: ${written} of ${expected} pieces written; ${missingCount} still missing.`);
  for (const [file, list] of missing) {
    console.log(LIST_MISSING ? `  ${file}: ${[...new Set(list)].join(', ')}` : `  ${file}: ${list.length} missing`);
  }
  if (STRICT) fail(`${missingCount} piece(s) of wording are missing`);
} else {
  console.log(`Wording: all ${expected} pieces written.`);
}
if (errors.length) {
  for (const e of errors) console.error(e);
  console.error(`Tool check failed: ${errors.length} problem(s).`);
  process.exit(1);
}
const released = buildContract(c).contract;
console.log(`Tool check passed: ${released.tools.length} tools, ${released.errors.length} error codes, ${released.notices.length} notices, ${released.hints.length} next steps; ${listed.length - released.tools.length} unreleased tools.`);
