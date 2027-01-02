// Loads the tool contract: structure from tools/*.json, wording from tools/text/*.md,
// ids from registry/registry.json. Builds the final MCP tool definitions and the
// generated tool reference. Used by scripts/build-tools.mjs and scripts/check-tools.mjs.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const LIMITS = {
  // Keep critical rules inside the first 2,000 characters (OpenClaw cuts at 2,000, older Claude Code at 2,048),
  // and keep the full instructions well under Claude Code's 4,096-character cap.
  instructions: 3500,
  // Codex 0.167 and later shows the model only the first line, cut at 250 characters, until it searches for tools.
  instructionsFirstLine: 250,
  description: 4096,
  descriptionWarn: 2000,
  title: 60,
  paramWarn: 600,
  paramHard: 2000,
  // The most a client may be asked to show of one result through _meta["anthropic/maxResultSizeChars"].
  resultChars: 500000,
  messageWarn: 240,
  messageHard: 600,
  guide: 1200,
  // One reply of get_tool_guide, the same line the playbook tools keep to (PLAYBOOK_ANSWER_CHARS in packages/core).
  toolGuide: 44850,
  // A parameter of a tool with "listed_depth" says what to send, in a line or two; how to write it well is in the guide.
  listedParamSentences: 2,
  // Codex takes every description out of a tool's parameters when they are larger than this, in bytes.
  listedParamBytes: 5000,
};

// Tools whose parameters stay over LIMITS.listedParamBytes even in short: for them Codex gets the names,
// types and values alone, and the guide of the tool or the skill says the rest.
export const OVER_LISTED_BYTES = new Set(['save_my_playbook', 'update_my_playbook', 'verify_my_playbook', 'save_teardown_report']);

export const TEXT_FILES = {
  server: 'server.md',
  shared: 'shared.md',
  errors: 'errors.md',
  notices: 'notices.md',
  hints: 'hints.md',
};

export const SERVER_SECTIONS = ['Title', 'Instructions', 'Local instructions', 'Guide without the skill'];
export const TOOL_SECTIONS = ['Title', 'Description', 'Parameters'];
// Sections a tool's text may add. On a self-hosted server, "Local description" replaces the
// description and each "### <path>" under "Local parameters" replaces that parameter's description.
export const OPTIONAL_TOOL_SECTIONS = ['Local description', 'Local parameters'];
// Subsections a next-step message may add. "Local" replaces the message on a self-hosted server.
export const OPTIONAL_HINT_SUBSECTIONS = ['Local'];

// Verbs a tool name may start with. Each verb has one meaning across the tool set.
export const TOOL_VERBS = ['search', 'send', 'get', 'buy', 'lookup', 'plan', 'confirm', 'prepare', 'query', 'quote', 'record', 'run', 'save', 'request', 'update', 'verify'];

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

// Every tool that has a definition: the ones servers list ("tools" in tools/index.json) and the ones
// no server lists yet ("unreleased"). An unreleased tool is checked like the others, but it stays out
// of contract/, docs/tools.md and the npm package, so its names and parameters can still change.
// Releasing it means moving its name to "tools".
export const allTools = (index) => [...index.tools, ...(index.unreleased ?? [])];

// ---------------------------------------------------------------- loading

export function loadContract(root) {
  const dir = join(root, 'tools');
  const index = readJson(join(dir, 'index.json'));
  const shared = readJson(join(dir, 'shared.json'));
  const messages = readJson(join(dir, 'messages.json'));
  const registry = readJson(join(root, 'registry', 'registry.json'));
  const tools = new Map();
  const strayFiles = [];
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.json') || ['index.json', 'shared.json', 'messages.json', 'guides.json'].includes(file)) continue;
    const name = file.slice(0, -'.json'.length);
    if (!allTools(index).includes(name)) strayFiles.push(file);
    tools.set(name, readJson(join(dir, file)));
  }
  const text = loadText(join(dir, 'text'), allTools(index));
  return { root, index, shared, messages, registry, tools, strayFiles, text };
}

function loadText(dir, toolNames) {
  const read = (file) => {
    const path = join(dir, file);
    return existsSync(path) ? { file, exists: true, ...parseText(readFileSync(path, 'utf8')) } : { file, exists: false, h1: null, sections: new Map() };
  };
  const out = {};
  for (const [key, file] of Object.entries(TEXT_FILES)) out[key] = read(file);
  out.tools = new Map(toolNames.map((name) => [name, read(`${name}.md`)]));
  out.strayFiles = existsSync(dir)
    ? readdirSync(dir).filter((f) => f.endsWith('.md') && !Object.values(TEXT_FILES).includes(f) && !toolNames.includes(f.slice(0, -3)))
    : [];
  return out;
}

// ---------------------------------------------------------------- text files

// A text file has one "# " heading, "## " sections and, inside a section, "### " subsections.
// Headings inside fenced code blocks are ignored. Returns the body of every section.
export function parseText(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let h1 = null;
  const sections = new Map();
  let section = null;
  let sub = null;
  let fence = false;
  const duplicates = [];
  const target = () => (sub ? sub : section);
  for (const line of lines) {
    if (/^\s*```/.test(line)) fence = !fence;
    const m = fence ? null : /^(#{1,3}) (.+?)\s*$/.exec(line);
    if (m && m[1].length === 1) {
      if (h1 === null) h1 = m[2];
      else duplicates.push(`# ${m[2]}`);
      section = null;
      sub = null;
      continue;
    }
    if (m && m[1].length === 2) {
      if (sections.has(m[2])) duplicates.push(`## ${m[2]}`);
      section = { lines: [], subs: new Map() };
      sections.set(m[2], section);
      sub = null;
      continue;
    }
    if (m && m[1].length === 3 && section) {
      if (section.subs.has(m[2])) duplicates.push(`### ${m[2]}`);
      sub = { lines: [] };
      section.subs.set(m[2], sub);
      continue;
    }
    const t = target();
    if (t) t.lines.push(line);
  }
  const finish = (s) => s.lines.join('\n').trim();
  const out = new Map();
  for (const [name, s] of sections) {
    out.set(name, { body: finish(s), subs: new Map([...s.subs].map(([k, v]) => [k, finish(v)])) });
  }
  return { h1, sections: out, duplicates };
}

// Placeholder text: empty, or starting with TODO.
export const isPlaceholder = (body) => body === undefined || body === null || body.trim() === '' || /^TODO\b/.test(body.trim());

// ---------------------------------------------------------------- registry ids

// Questions a teardown plan can contain: the ones a rule, preset, shortcut or view needs. A question
// listed only under "uses" is read when site research already holds it, and no plan collects it.
export function plannedQuestions(registry) {
  const groups = [registry.rules ?? [], registry.presets ?? {}, registry.capabilities ?? {}, registry.views ?? {}];
  const refs = groups
    .flatMap((group) => Object.values(group))
    .flatMap((entry) => [...(entry.needs ?? []), ...(entry.optional ?? []), ...(entry.deep ?? []).map((unit) => `${unit}.*`)]);
  const planned = new Set();
  for (const ref of refs) {
    const id = ref.split('@')[0];
    if (!id.endsWith('.*')) planned.add(id);
    else for (const q of Object.keys(registry.questions)) if (q.startsWith(id.slice(0, -1))) planned.add(q);
  }
  return planned;
}

// Data a plan has the server collect: what it plans, what every plan starts with, and the free data
// that is only read along with other answers.
function collectedByPlans(registry) {
  const costOf = (id) => registry.questions[id].cost ?? registry.units[id.split('.')[0]].cost;
  const alongside = (registry.context ?? [])
    .flatMap((rule) => rule.uses ?? [])
    .map((ref) => ref.split('@')[0])
    .filter((id) => !id.endsWith('.*') && costOf(id) === 'free');
  return new Set([...plannedQuestions(registry), ...(registry.root ?? []).map((ref) => ref.split('@')[0]), ...alongside]);
}

export function registryIds(registry) {
  const units = Object.keys(registry.units);
  const views = Object.keys(registry.views);
  const collected = collectedByPlans(registry);
  return {
    // Presets marked "planned" are in the registry but not offered as a mode yet.
    presets: Object.keys(registry.presets).filter((id) => registry.presets[id].status !== 'planned'),
    capabilities: Object.keys(registry.capabilities),
    'research-units': units.filter((u) => ['research', 'hands-on'].includes(registry.units[u].kind)),
    units,
    views,
    chapters: views.filter((v) => v.startsWith('chapter-')).map((v) => v.slice('chapter-'.length)),
    questions: Object.keys(registry.questions),
    // Questions query_data_source takes: all the data a plan can contain. On-demand sources are looked
    // up with it; automatic ones are fetched again when they failed or got the wrong page or account,
    // and their texts read again. Only what decides whether a site is taken on is settled for good.
    queryable: Object.keys(registry.questions).filter((id) => {
      const q = registry.questions[id];
      return collected.has(id) && registry.units[id.split('.')[0]].kind === 'data' && !q.gate;
    }),
    // Questions query_site_data takes: collected data, without what is worked out from other answers
    // and what only a teardown plan collects.
    direct: Object.keys(registry.questions).filter((id) => {
      const q = registry.questions[id];
      return registry.units[id.split('.')[0]].kind === 'data' && q.fetch_mode !== 'derived' && !q.plan_only;
    }),
    params: Object.keys(registry.params ?? {}),
    blocks: Object.keys(registry.blocks ?? {}),
    allPresets: Object.keys(registry.presets),
  };
}

// ---------------------------------------------------------------- schema helpers

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

// Inlines "#/$defs/<name>" references from tools/shared.json. Reports unknown names and cycles.
export function resolveRefs(node, defs, problems, where, stack = []) {
  if (Array.isArray(node)) return node.map((n) => resolveRefs(n, defs, problems, where, stack));
  if (!node || typeof node !== 'object') return node;
  if (typeof node.$ref === 'string') {
    const m = /^#\/\$defs\/([A-Za-z0-9_]+)$/.exec(node.$ref);
    if (!m || !defs[m[1]]) {
      problems.push(`${where}: unknown reference ${node.$ref}`);
      return {};
    }
    if (stack.includes(m[1])) {
      problems.push(`${where}: reference cycle through ${m[1]}`);
      return {};
    }
    const { $ref, 'x-omit': omit, ...rest } = node;
    const target = resolveRefs(clone(defs[m[1]]), defs, problems, where, [...stack, m[1]]);
    // "x-omit" beside a reference leaves out fields this tool has no use for
    for (const field of omit ?? []) {
      if (!target.properties?.[field]) problems.push(`${where}: x-omit names "${field}", which ${m[1]} does not have`);
      else delete target.properties[field];
      if (target.required?.includes(field)) problems.push(`${where}: x-omit names "${field}", which ${m[1]} requires`);
    }
    return { ...target, ...resolveRefs(rest, defs, problems, where, stack) };
  }
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = resolveRefs(v, defs, problems, where, stack);
  return out;
}

// Replaces x-registry and x-contract markers with enums and validates x-registry-check lists. With
// `ctx.openLists` the values are left out and the field stays a plain string: these lists grow, and a
// client may check a result against a tool list it fetched before a value was added. docs/tools.md has
// every value.
export function applyMarkers(node, ctx, problems, where) {
  if (Array.isArray(node)) return node.map((n) => applyMarkers(n, ctx, problems, where));
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === 'x-registry' || k === 'x-contract' || k === 'x-registry-check') continue;
    out[k] = applyMarkers(v, ctx, problems, where);
  }
  if (node['x-registry'] !== undefined) {
    const list = ctx.ids[node['x-registry']];
    if (!list) problems.push(`${where}: unknown x-registry list "${node['x-registry']}"`);
    else if (!list.length) problems.push(`${where}: x-registry list "${node['x-registry']}" is empty`);
    else if (!ctx.openLists) out.enum = [...list];
  }
  if (node['x-contract'] !== undefined) {
    const list = ctx.contractLists[node['x-contract']];
    if (!list) problems.push(`${where}: unknown x-contract list "${node['x-contract']}"`);
    else if (!list.length) problems.push(`${where}: x-contract list "${node['x-contract']}" is empty`);
    else if (!ctx.openLists) out.enum = [...list];
  }
  if (node['x-registry-check'] !== undefined) {
    const known = new Set(ctx.ids[node['x-registry-check']] ?? []);
    if (!ctx.ids[node['x-registry-check']]) problems.push(`${where}: unknown x-registry-check list "${node['x-registry-check']}"`);
    for (const value of node.enum ?? []) {
      if (!known.has(value)) problems.push(`${where}: "${value}" is not in the registry's ${node['x-registry-check']}`);
    }
  }
  return out;
}

// Every property path of an input schema, in document order: "site", "host.browser",
// "findings[].sub_items[].id". Array items that are objects contribute their properties.
export function propertyPaths(schema, prefix = '') {
  const out = [];
  const walkProps = (node, base) => {
    for (const [key, child] of Object.entries(node?.properties ?? {})) {
      const path = base ? `${base}.${key}` : key;
      out.push(path);
      walkChild(child, path);
    }
  };
  const walkChild = (node, path) => {
    if (!node || typeof node !== 'object') return;
    if (node.properties) walkProps(node, path);
    if (node.items && typeof node.items === 'object') walkChild(node.items, `${path}[]`);
  };
  walkProps(schema, prefix);
  return out;
}

// Every place in a schema where one of `keywords` is used, at any depth, as { keyword, path } with
// paths in the style of propertyPaths ("" is the root, "[]" an array item, ".*" any other key).
// Only schema positions are searched: property names, and the values of enum, const, default and
// examples, are data rather than keywords.
export function keywordPaths(schema, keywords, path = '') {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return [];
  const found = keywords.filter((k) => k in schema).map((keyword) => ({ keyword, path }));
  const under = (name) => (path ? `${path}.${name}` : name);
  for (const [k, v] of Object.entries(schema)) {
    if (!v || typeof v !== 'object') continue;
    if (['properties', 'patternProperties', '$defs', 'dependentSchemas'].includes(k)) {
      for (const [name, sub] of Object.entries(v)) found.push(...keywordPaths(sub, keywords, under(name)));
    } else if (['items', 'prefixItems', 'contains', 'unevaluatedItems'].includes(k)) {
      for (const sub of Array.isArray(v) ? v : [v]) found.push(...keywordPaths(sub, keywords, `${path}[]`));
    } else if (['additionalProperties', 'propertyNames', 'unevaluatedProperties'].includes(k)) {
      found.push(...keywordPaths(v, keywords, under('*')));
    } else if (['allOf', 'anyOf', 'oneOf', 'not', 'if', 'then', 'else'].includes(k)) {
      for (const sub of Array.isArray(v) ? v : [v]) found.push(...keywordPaths(sub, keywords, path));
    }
  }
  return found;
}

// The schema node for a property path made by propertyPaths.
export function nodeAt(schema, path) {
  let node = schema;
  for (const part of path.split('.')) {
    const arrays = (part.match(/\[\]/g) ?? []).length;
    const key = part.replace(/\[\]/g, '');
    node = node?.properties?.[key];
    for (let i = 0; i < arrays; i += 1) node = node?.items;
    if (!node) return null;
  }
  return node;
}

// All property names and dotted paths in any schema (used to recognise identifiers in text).
export function allNames(schema, into = new Set(), prefix = '') {
  if (!schema || typeof schema !== 'object') return into;
  if (Array.isArray(schema)) {
    for (const s of schema) allNames(s, into, prefix);
    return into;
  }
  for (const [key, child] of Object.entries(schema.properties ?? {})) {
    into.add(key);
    const path = prefix ? `${prefix}.${key}` : key;
    into.add(path);
    allNames(child, into, path);
  }
  if (schema.items) allNames(schema.items, into, `${prefix}[]`);
  for (const k of ['oneOf', 'anyOf', 'allOf']) if (Array.isArray(schema[k])) allNames(schema[k], into, prefix);
  return into;
}

export function allEnumValues(schema, into = new Set()) {
  if (!schema || typeof schema !== 'object') return into;
  if (Array.isArray(schema)) {
    for (const s of schema) allEnumValues(s, into);
    return into;
  }
  for (const v of schema.enum ?? []) if (typeof v === 'string') into.add(v);
  if (typeof schema.const === 'string') into.add(schema.const);
  for (const v of Object.values(schema)) if (v && typeof v === 'object') allEnumValues(v, into);
  return into;
}

// ---------------------------------------------------------------- wording lookup

// Text for a parameter path: the tool's own section first, then the shared parameter text.
export function paramText(text, tool, path) {
  const own = text.tools.get(tool)?.sections.get('Parameters')?.subs.get(path);
  if (!isPlaceholder(own)) return { body: own, from: 'tool' };
  const shared = text.shared.sections.get(path)?.body;
  if (!isPlaceholder(shared)) return { body: shared, from: 'shared' };
  return { body: own ?? shared ?? null, from: own !== undefined ? 'tool' : shared !== undefined ? 'shared' : null };
}

// A parameter whose fields repeat another's says "Same fields as `x`", and its own fields go without
// wording: they are described once, at `x`. "Same fields as `x` on `tool`" points to a parameter of
// another tool. Returns the path there, after "tool#" for another tool, or null when nothing says so.
export function describedAt(text, tool, path) {
  for (let at = path.lastIndexOf('.'); at !== -1; at = path.lastIndexOf('.', at - 1)) {
    const parent = path.slice(0, at).replace(/(\[\])+$/, '');
    const same = /Same fields as `([^`]+)`(?: on `([^`]+)`)?/.exec(paramText(text, tool, parent).body ?? '');
    if (same) return `${same[2] ? `${same[2]}#` : ''}${same[1]}${path.slice(parent.length)}`;
  }
  return null;
}

const sectionBody = (doc, name) => doc?.sections.get(name)?.body;
const wording = (body) => (isPlaceholder(body) ? 'TODO' : body);

// ---------------------------------------------------------------- build

const ENVELOPE_KEYS = ['notices', 'next'];

// A field without a value is left out of a result instead of being sent as null, so the published
// schema of a result names no null and does not require such a field. A definition marked
// `x-keep-null` keeps its nulls: what an agent copies back into a call has to fit the input, and a
// gap in a series is part of the data.
function withoutNulls(node) {
  if (Array.isArray(node)) return node.map(withoutNulls);
  if (!node || typeof node !== 'object') return node;
  if (node['x-keep-null']) {
    const { 'x-keep-null': _marker, ...kept } = node;
    return kept;
  }
  const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, withoutNulls(v)]));
  if (!node.properties || typeof node.properties !== 'object') return out;
  const optional = new Set();
  for (const [key, child] of Object.entries(out.properties)) {
    const value = valueSchema(child);
    // `{}` takes any value, null among them, without naming it
    if (value === child && Object.keys(child).length) continue;
    out.properties[key] = value;
    optional.add(key);
  }
  if (Array.isArray(node.required)) out.required = node.required.filter((key) => !optional.has(key));
  return out;
}

// The schema of a field once null is taken out; the same object when it never allowed null.
function valueSchema(node) {
  if (!node || typeof node !== 'object') return node;
  const { type, anyOf, ...rest } = node;
  if (Array.isArray(anyOf) && anyOf.some((branch) => branch.type === 'null')) {
    const left = anyOf.filter((branch) => branch.type !== 'null');
    return left.length === 1 ? { ...rest, ...left[0] } : { ...rest, anyOf: left };
  }
  if (!Array.isArray(type) || !type.includes('null')) return node;
  const left = type.filter((t) => t !== 'null');
  const out = { type: left.length === 1 ? left[0] : left, ...rest };
  if (Array.isArray(out.enum)) out.enum = out.enum.filter((v) => v !== null);
  return out;
}

// What a server sends may get new fields later, and a client may check it against a tool list it fetched
// before that. So nothing published about a reply forbids a field it does not name, whatever tools/*.json
// says; parameters stay closed. The checks here and in the packages still refuse such a field
// (closedSchema), so a reply cannot carry one the contract leaves out.
function openObjects(node) {
  if (Array.isArray(node)) return node.map(openObjects);
  if (!node || typeof node !== 'object') return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([k, v]) => k !== 'additionalProperties' || v !== false)
      .map(([k, v]) => [k, openObjects(v)]),
  );
}

// The published schema of something a server sends.
const sentSchema = (schema) => openObjects(withoutNulls(schema));

// Output schema for MCP: one object with the shared envelope; tools with more than one
// shape (or slow tools, which can also answer "pending") get a "status" discriminator.
function composeOutput(src, context, problems, where) {
  const ctx = { ...context, openLists: true };
  const envelope = applyMarkers(resolveRefs(clone(ctx.shared.$defs.envelope), ctx.shared.$defs, problems, where), ctx, problems, where);
  let variants;
  if (src.output?.['x-variants']) variants = { ...src.output['x-variants'] };
  else variants = src.slow ? { done: src.output } : null;
  if (src.slow) variants.pending = { $ref: '#/$defs/pending' };

  if (!variants) {
    const body = applyMarkers(resolveRefs(clone(src.output), ctx.shared.$defs, problems, where), ctx, problems, where);
    for (const k of ENVELOPE_KEYS) {
      if (body.properties?.[k]) problems.push(`${where}: output field "${k}" is reserved for the shared envelope`);
    }
    return sentSchema({
      type: 'object',
      properties: { ...body.properties, ...envelope.properties },
      required: body.required ?? [],
    });
  }

  const names = Object.keys(variants);
  const oneOf = names.map((status) => {
    const body = applyMarkers(resolveRefs(clone(variants[status]), ctx.shared.$defs, problems, `${where} (${status})`), ctx, problems, where);
    if (body.type !== 'object') problems.push(`${where}: variant "${status}" must be an object`);
    for (const k of [...ENVELOPE_KEYS, 'status']) {
      if (body.properties?.[k]) problems.push(`${where}: variant "${status}" must not define "${k}"`);
    }
    return {
      type: 'object',
      properties: { status: { const: status }, ...body.properties },
      required: ['status', ...(body.required ?? [])],
    };
  });
  return sentSchema({
    type: 'object',
    properties: { status: { type: 'string', enum: names }, ...envelope.properties },
    required: ['status'],
    oneOf,
  });
}

// How many levels down a parameter sits: 1 for "content", 3 for "content.proof[].subject".
export const levelOf = (path) => path.split('.').length;

// A tool may set "listed_depth": below that level its parameters go without wording, and the guide of
// the tool (tools/guides.json) says what belongs in them. "listed_also" names the few further down that
// get a line all the same, because leaving it to the guide costs too much when an agent skips it.
export const hasWording = (src, path) => levelOf(path) <= (src?.listed_depth ?? Infinity) || Boolean(src?.listed_also?.includes(path));

function withDescriptions(schema, tool, text, src) {
  const out = clone(schema);
  for (const path of propertyPaths(out)) {
    const node = nodeAt(out, path);
    if (!node || !hasWording(src, path)) continue;
    const t = paramText(text, tool, path);
    if (isPlaceholder(t.body) && describedAt(text, tool, path)) continue;
    const desc = wording(t.body);
    // Put the description first so it reads first in the generated file.
    const rest = { ...node };
    delete rest.description;
    for (const k of Object.keys(node)) delete node[k];
    Object.assign(node, { description: desc, ...rest });
  }
  return out;
}

// The parameters of a tool with "listed_depth" as a server lists them: every field with its type, its
// values and which ones are required, and wording down to that depth. Lengths, patterns and counts stay
// out, since the server checks calls against the full schema and says what is wrong. The fields
// themselves stay in at every depth: some hosts refuse an object that names none.
function listedInput(schema) {
  const listed = (node) => {
    const out = {};
    for (const key of ['description', 'type', 'enum']) if (node[key] !== undefined) out[key] = clone(node[key]);
    if (node.properties) out.properties = Object.fromEntries(Object.entries(node.properties).map(([name, child]) => [name, listed(child)]));
    if (node.required?.length) out.required = [...node.required];
    if (node.items) out.items = listed(node.items);
    return out;
  };
  return { ...listed(schema), additionalProperties: false };
}

// The keys of a parameter schema Codex passes on to the model; it measures the size without the others.
const CODEX_KEYS = ['type', 'description', 'enum', 'items', 'minItems', 'properties', 'required', 'additionalProperties', 'anyOf', 'oneOf', 'allOf'];

/** Bytes the listed parameters of a tool come to when Codex measures them against LIMITS.listedParamBytes. */
export function listedBytes(schema) {
  const kept = (node) => {
    if (Array.isArray(node)) return node.map(kept);
    if (!node || typeof node !== 'object') return node;
    const out = Object.fromEntries(CODEX_KEYS.filter((key) => node[key] !== undefined).map((key) => [key, key === 'properties' ? Object.fromEntries(Object.entries(node[key]).map(([name, child]) => [name, kept(child)])) : kept(node[key])]));
    if (node.const !== undefined) out.enum = [node.const];
    // What says nothing about its type goes through empty, without its description
    return ['type', 'enum', 'items', 'properties', 'required', 'additionalProperties', 'anyOf', 'oneOf', 'allOf'].some((key) => out[key] !== undefined) ? out : {};
  };
  return Buffer.byteLength(JSON.stringify(kept(schema)));
}

/** The parameters a self-hosted server lists: the same, with its own wording where it has any. */
export function localListed(schema, localParameters = {}) {
  const out = clone(schema);
  for (const [path, body] of Object.entries(localParameters)) if (nodeAt(out, path)) nodeAt(out, path).description = body;
  return out;
}

// The error, notice and next-step codes the given tools can send, in the order of tools/messages.json.
// A next step that names a tool outside the list is left out: it would send the AI to a tool it
// does not have.
export function codesOf(c, toolNames) {
  const used = { errors: new Set(), notices: new Set(), hints: new Set() };
  for (const name of toolNames) {
    const src = c.tools.get(name) ?? {};
    for (const code of [...(src.errors ?? []), ...(src.item_errors ?? []), ...(src.background_errors ?? [])]) used.errors.add(code);
    for (const code of src.notices ?? []) used.notices.add(code);
    for (const code of src.hints ?? []) {
      const tool = c.messages.hints[code]?.tool ?? null;
      if (tool === null || toolNames.includes(tool)) used.hints.add(code);
    }
  }
  return Object.fromEntries(Object.entries(used).map(([kind, codes]) => [kind, Object.keys(c.messages[kind]).filter((code) => codes.has(code))]));
}

// Builds the contract for the released tools, or for the tools given in `tools`.
export function buildContract(c, { tools: toolNames = c.index.tools } = {}) {
  const problems = [];
  const ids = registryIds(c.registry);
  const codes = codesOf(c, toolNames);
  // What feedback can be about: any other tool, or none of them
  const feedbackTools = [...toolNames.filter((name) => name !== 'send_feedback'), 'other'];
  const contractLists = { tools: [...toolNames], feedback_tools: feedbackTools, ...codes };
  const ctx = { shared: c.shared, ids, contractLists };
  // For everything a server sends back
  const sent = { ...ctx, openLists: true };

  const tools = [];
  for (const name of toolNames) {
    const src = c.tools.get(name);
    if (!src) {
      problems.push(`tools/index.json lists ${name}, but tools/${name}.json is missing`);
      continue;
    }
    const where = `tools/${name}.json`;
    const doc = c.text.tools.get(name);
    // A tool's own per-item error codes are the x-contract list "item_errors" inside its schemas,
    // so a field holding them is generated from the one list the tool declares.
    const toolCtx = src.item_errors ? { ...ctx, contractLists: { ...contractLists, item_errors: src.item_errors } } : ctx;
    let input = applyMarkers(resolveRefs(clone(src.input), c.shared.$defs, problems, where), toolCtx, problems, where);
    input = withDescriptions(input, name, c.text, src);
    const outputSchema = composeOutput(src, toolCtx, problems, where);
    const title = wording(sectionBody(doc, 'Title'));
    const localDescription = sectionBody(doc, 'Local description');
    const localParameters = Object.fromEntries(
      [...(doc?.sections.get('Local parameters')?.subs ?? new Map())].filter(([, body]) => !isPlaceholder(body)),
    );
    const definition = {
      name,
      title,
      description: wording(sectionBody(doc, 'Description')),
      inputSchema: input,
      outputSchema,
      annotations: { title, ...src.annotations },
    };
    const meta = {
      ...(src.always_load ? { 'anthropic/alwaysLoad': true } : {}),
      ...(src.max_result_chars ? { 'anthropic/maxResultSizeChars': src.max_result_chars } : {}),
      // The host asks the user before every call, also when it approves other tools on its own
      ...(src.asks_user ? { 'anthropic/requiresUserInteraction': true } : {}),
    };
    if (Object.keys(meta).length) definition._meta = meta;
    tools.push({
      definition,
      contract: {
        caller: src.caller,
        spends_credits: src.spends_credits,
        slow: src.slow,
        // Long replies go out as text laid out by line, without structured content: hosts that get both
        // hand the model the structured one on a single line. `definition.outputSchema` still says what
        // the text holds; servers check replies against it and leave it out of the tool list.
        ...(src.text_only ? { text_only: true } : {}),
        // Fields holding a page or a chapter: their text follows the object as it is, one line per line,
        // instead of standing in it as a single line of escaped JSON.
        ...(src.text_after ? { text_after: src.text_after } : {}),
        // What a server lists as the parameters instead of `definition.inputSchema`, which calls are checked against.
        ...(src.listed_depth ? { listed_input: listedInput(input) } : {}),
        errors: src.errors ?? [],
        ...(src.item_errors ? { item_errors: src.item_errors } : {}),
        ...(src.background_result
          ? { background_result: sentSchema(applyMarkers(resolveRefs(clone(src.background_result), c.shared.$defs, problems, `${where} background_result`), { ...toolCtx, openLists: true }, problems, where)) }
          : {}),
        ...(src.background_errors ? { background_errors: src.background_errors } : {}),
        ...(isPlaceholder(localDescription) ? {} : { local_description: localDescription }),
        ...(Object.keys(localParameters).length ? { local_parameters: localParameters } : {}),
        notices: src.notices ?? [],
        hints: (src.hints ?? []).filter((code) => codes.hints.includes(code)),
      },
    });
  }

  const message = (doc, code) => wording(sectionBody(doc, code));
  const entriesOf = (kind) => codes[kind].map((code) => [code, c.messages[kind][code]]);
  const errors = entriesOf('errors').map(([code, e]) => ({
    code,
    retryable: e.retryable,
    message: message(c.text.errors, code),
    data: {
      type: 'object',
      properties: openObjects(applyMarkers(resolveRefs(clone(e.data ?? {}), c.shared.$defs, problems, `tools/messages.json ${code}`), sent, problems, code)),
    },
  }));
  const notices = codes.notices.map((code) => ({ code, message: message(c.text.notices, code) }));
  const hints = entriesOf('hints').map(([code, h]) => {
    const local = c.text.hints.sections.get(code)?.subs.get('Local');
    return { code, tool: h.tool, message: message(c.text.hints, code), ...(isPlaceholder(local) ? {} : { local_message: local }) };
  });
  const schemas = {};
  for (const key of ['error', 'pending', 'versions']) {
    schemas[key] = openObjects(applyMarkers(resolveRefs(clone(c.shared.$defs[key]), c.shared.$defs, problems, `tools/shared.json ${key}`), sent, problems, key));
  }

  const contract = {
    interface_version: c.index.interface_version,
    registry_version: c.registry.version,
    mcp_spec: c.index.mcp_spec,
    min_skill_version: c.index.min_skill_version,
    versions_meta: c.index.versions_meta,
    server: {
      name: c.index.server.name,
      url: c.index.server.url,
      title: wording(sectionBody(c.text.server, 'Title')),
      instructions: wording(sectionBody(c.text.server, 'Instructions')),
      local_instructions: wording(sectionBody(c.text.server, 'Local instructions')),
      skill_guide: wording(sectionBody(c.text.server, 'Guide without the skill')),
    },
    tools,
    errors,
    notices,
    hints,
    schemas,
  };
  return { contract, problems, ids, contractLists };
}

// The unreleased tools, with the codes only they use, in the shape of contract/tools.json. A server
// that already implements them reads this from its synced copy (scripts/sync-packages.mjs).
export function buildUnreleased(c) {
  const { contract, problems } = buildContract(c, { tools: allTools(c.index) });
  const released = codesOf(c, c.index.tools);
  const rest = (kind) => contract[kind].filter((entry) => !released[kind].includes(entry.code));
  return {
    contract: {
      interface_version: contract.interface_version,
      registry_version: contract.registry_version,
      tools: contract.tools.filter((t) => !c.index.tools.includes(t.definition.name)),
      errors: rest('errors'),
      notices: rest('notices'),
      hints: rest('hints'),
    },
    problems,
  };
}

// ---------------------------------------------------------------- generated reference

const typeOf = (node) => {
  if (!node) return '';
  if (node.enum) return `one of ${node.enum.map((v) => `\`${v}\``).join(', ')}`;
  if (node.const !== undefined) return `\`${node.const}\``;
  if (node.anyOf) return node.anyOf.map(typeOf).join(' or ');
  const t = Array.isArray(node.type) ? node.type.join(' or ') : node.type ?? 'any';
  if (t === 'array') return `array of ${typeOf(node.items) || 'any'}`;
  return t;
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const limitsOf = (node) => {
  const parts = [];
  if (node.default !== undefined) parts.push(`default ${JSON.stringify(node.default)}`);
  if (node.minimum !== undefined) parts.push(`min ${node.minimum}`);
  if (node.maximum !== undefined) parts.push(`max ${node.maximum}`);
  if (node.minItems !== undefined) parts.push(`at least ${plural(node.minItems, 'item')}`);
  if (node.maxItems !== undefined) parts.push(`at most ${plural(node.maxItems, 'item')}`);
  if (node.maxLength !== undefined) parts.push(`up to ${plural(node.maxLength, 'character')}`);
  if (node.pattern !== undefined) parts.push(`pattern \`${node.pattern}\``);
  return parts.join('; ');
};

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ');

export function renderReference(contract) {
  const lines = [];
  const out = (s = '') => lines.push(s);
  out('# Tool reference');
  out();
  out(`Generated by \`npm run build\` from \`tools/\`. Do not edit by hand. Interface version ${contract.interface_version}, registry version ${contract.registry_version}, MCP specification ${contract.mcp_spec}.`);
  out();
  out('| tool | reads only | spends credits | can answer "pending" | caller |');
  out('|---|---|---|---|---|');
  for (const { definition: d, contract: k } of contract.tools) {
    out(`| [\`${d.name}\`](#${d.name}) | ${d.annotations.readOnlyHint ? 'yes' : 'no'} | ${k.spends_credits ? 'yes' : 'no'} | ${k.slow || d.outputSchema.properties.status?.enum?.includes('pending') ? 'yes' : 'no'} | ${k.caller} |`);
  }
  out();
  for (const { definition: d, contract: k } of contract.tools) {
    out(`## ${d.name}`);
    out();
    out(`**${cell(d.title)}**`);
    out();
    out(d.description);
    out();
    if (k.local_description) {
      out('On a self-hosted server the description reads:');
      out();
      out(k.local_description);
      out();
    }
    const a = d.annotations;
    out(`Annotations: readOnlyHint ${a.readOnlyHint}, destructiveHint ${a.destructiveHint}, idempotentHint ${a.idempotentHint}, openWorldHint ${a.openWorldHint}${d._meta?.['anthropic/alwaysLoad'] ? '; always loaded' : ''}.`);
    out();
    const required = new Set();
    const collectRequired = (node, base) => {
      for (const r of node?.required ?? []) required.add(base ? `${base}.${r}` : r);
      for (const [key, child] of Object.entries(node?.properties ?? {})) {
        const p = base ? `${base}.${key}` : key;
        collectRequired(child, p);
        if (child.items) collectRequired(child.items, `${p}[]`);
      }
    };
    collectRequired(d.inputSchema, '');
    const paths = propertyPaths(d.inputSchema);
    if (paths.length) {
      out('| parameter | type | required | limits | description |');
      out('|---|---|---|---|---|');
      for (const p of paths) {
        const node = nodeAt(d.inputSchema, p);
        out(`| \`${p}\` | ${cell(typeOf(node))} | ${required.has(p) ? 'yes' : 'no'} | ${cell(limitsOf(node))} | ${cell(node.description)} |`);
      }
      if (k.listed_input) {
        out();
        const guided = contract.tools.find((t) => t.definition.name === 'get_tool_guide')?.definition.inputSchema.properties.tool.enum.includes(d.name);
        out(`Servers list these parameters without their limits, and the ones without a description by name, type and values only. What goes in them is in ${guided ? 'the guide of the tool: see [\`get_tool_guide\`](#get_tool_guide)' : 'what the tool itself returns first'}.`);
      }
    } else {
      out('No parameters.');
    }
    out();
    if (k.local_parameters) {
      out('On a self-hosted server these parameters read:');
      out();
      for (const [p, text] of Object.entries(k.local_parameters)) out(`- \`${p}\`: ${cell(text)}`);
      out();
    }
    const status = d.outputSchema.properties.status?.enum;
    if (status) {
      out(`Returns one of: ${status.map((s) => `\`${s}\``).join(', ')}.`);
      for (const branch of d.outputSchema.oneOf) {
        const fields = Object.keys(branch.properties).filter((f) => f !== 'status');
        out(`- \`${branch.properties.status.const}\`: ${fields.map((f) => `\`${f}\``).join(', ')}`);
      }
    } else {
      const fields = Object.keys(d.outputSchema.properties).filter((f) => !ENVELOPE_KEYS.includes(f));
      out(`Returns: ${fields.map((f) => `\`${f}\``).join(', ')}.`);
    }
    out(`Every result may carry \`notices\` and \`next\`, and has the contract versions in \`_meta\` under \`${contract.versions_meta}\`.`);
    out();
    out(`Errors: ${k.errors.map((e) => `\`${e}\``).join(', ') || 'none'}.`);
    if (k.item_errors) out(`Per-item error codes: ${k.item_errors.map((e) => `\`${e}\``).join(', ')}.`);
    if (k.background_result) out(`When that task is done, \`get_task_result\` returns: ${Object.keys(k.background_result.properties).map((f) => `\`${f}\``).join(', ')}.`);
    if (k.background_errors) out(`The background task it starts can end with: ${k.background_errors.map((e) => `\`${e}\``).join(', ')} (read it with \`get_task_result\`).`);
    out();
  }
  out('## Errors');
  out();
  out('Errors come back as a tool result with `isError: true` and one text block holding the JSON error object described by `schemas.error` in `contract/tools.json`.');
  out();
  out('| code | retryable | data | message |');
  out('|---|---|---|---|');
  for (const e of contract.errors) {
    out(`| \`${e.code}\` | ${e.retryable ? 'yes' : 'no'} | ${Object.keys(e.data.properties).map((f) => `\`${f}\``).join(', ')} | ${cell(e.message)} |`);
  }
  out();
  out('## Notices');
  out();
  out('| code | message |');
  out('|---|---|');
  for (const n of contract.notices) out(`| \`${n.code}\` | ${cell(n.message)} |`);
  out();
  out('## Next steps');
  out();
  out('| code | tool | message | message on a self-hosted server |');
  out('|---|---|---|---|');
  for (const h of contract.hints) out(`| \`${h.code}\` | ${h.tool ? `\`${h.tool}\`` : ''} | ${cell(h.message)} | ${cell(h.local_message ?? '')} |`);
  out();
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------- scaffolding

// Paths that get one shared description instead of one per tool: used by three or more tools.
export function sharedParamPaths(c) {
  const count = new Map();
  for (const name of allTools(c.index)) {
    const src = c.tools.get(name);
    if (!src) continue;
    const input = resolveRefs(clone(src.input), c.shared.$defs, [], name);
    for (const p of new Set(propertyPaths(input))) count.set(p, (count.get(p) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n >= 3).map(([p]) => p);
}

// Text files with every expected heading. Existing sections keep their wording; missing ones
// are added with a TODO placeholder. Sections that no longer match the structure are kept and
// reported by the check, so nobody's wording is thrown away.
export function scaffoldText(c) {
  const files = new Map();
  const doc = (h1, sections) => {
    const lines = [`# ${h1}`, ''];
    for (const s of sections) {
      lines.push(`## ${s.name}`, '');
      if (s.subs) {
        if (s.body && !isPlaceholder(s.body)) lines.push(s.body, '');
        for (const sub of s.subs) lines.push(`### ${sub.name}`, '', sub.body || 'TODO', '');
      } else {
        lines.push(s.body || 'TODO', '');
      }
    }
    return `${lines.join('\n').trimEnd()}\n`;
  };
  const keep = (parsed, name) => parsed.sections.get(name)?.body;
  const keepSub = (parsed, name, sub) => parsed.sections.get(name)?.subs.get(sub);
  // Headings that no longer match the structure: kept when they hold wording (the check reports them),
  // dropped when they are still placeholders.
  const extraSections = (parsed, expected) =>
    [...parsed.sections.keys()]
      .filter((k) => !expected.includes(k) && !isPlaceholder(parsed.sections.get(k).body))
      .map((k) => ({ name: k, body: parsed.sections.get(k).body }));

  const shared = new Set(sharedParamPaths(c));
  files.set('server.md', doc('Server', [...SERVER_SECTIONS.map((name) => ({ name, body: keep(c.text.server, name) })), ...extraSections(c.text.server, SERVER_SECTIONS)]));
  files.set(
    'shared.md',
    doc('Shared parameters', [
      ...[...shared].map((name) => ({ name, body: keep(c.text.shared, name) })),
      ...extraSections(c.text.shared, [...shared]),
    ]),
  );
  for (const [key, h1, codes] of [
    ['errors', 'Errors', Object.keys(c.messages.errors)],
    ['notices', 'Notices', Object.keys(c.messages.notices)],
    ['hints', 'Next steps', Object.keys(c.messages.hints)],
  ]) {
    const section = (name) => {
      const local = key === 'hints' ? keepSub(c.text[key], name, 'Local') : undefined;
      return isPlaceholder(local) ? { name, body: keep(c.text[key], name) } : { name, body: keep(c.text[key], name), subs: [{ name: 'Local', body: local }] };
    };
    files.set(TEXT_FILES[key], doc(h1, [...codes.map(section), ...extraSections(c.text[key], codes)]));
  }
  for (const name of allTools(c.index)) {
    const src = c.tools.get(name);
    if (!src) continue;
    const parsed = c.text.tools.get(name);
    const input = resolveRefs(clone(src.input), c.shared.$defs, [], name);
    const paths = propertyPaths(input).filter((p) => hasWording(src, p));
    const own = parsed.sections.get('Parameters')?.subs ?? new Map();
    const subs = paths.filter((p) => !shared.has(p) || own.has(p)).map((p) => ({ name: p, body: keepSub(parsed, 'Parameters', p) }));
    for (const [p, body] of own) if (!paths.includes(p) && !isPlaceholder(body)) subs.push({ name: p, body });
    files.set(
      `${name}.md`,
      doc(name, [
        { name: 'Title', body: keep(parsed, 'Title') },
        { name: 'Description', body: keep(parsed, 'Description') },
        ...(isPlaceholder(keep(parsed, 'Local description')) ? [] : [{ name: 'Local description', body: keep(parsed, 'Local description') }]),
        { name: 'Parameters', body: keep(parsed, 'Parameters'), subs },
        ...(() => {
          const local = [...(parsed.sections.get('Local parameters')?.subs ?? new Map())].filter(([, body]) => !isPlaceholder(body));
          return local.length ? [{ name: 'Local parameters', body: keep(parsed, 'Local parameters'), subs: local.map(([name, body]) => ({ name, body })) }] : [];
        })(),
        ...extraSections(parsed, [...TOOL_SECTIONS, ...OPTIONAL_TOOL_SECTIONS]),
      ]),
    );
  }
  return files;
}
