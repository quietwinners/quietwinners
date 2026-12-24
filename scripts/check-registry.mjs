#!/usr/bin/env node
// Validates registry/registry.json and works out, for every capability, preset and view:
// - everything it needs once all prerequisites are added (the closure under the hard rules),
// - for presets, the context questions their context policy brings along,
// - which ones contain or overlap each other,
// - what is still missing for a site that is already on the monthly board.
// Usage: node scripts/check-registry.mjs [--write <report path>] [--snapshots <path> | --snapshots-check <path>]
//   --write            write the readable report (docs/registry-report.md)
//   --snapshots        write the closures as JSON (contract/snapshots.json) for implementations to test against
//   --snapshots-check  fail if that file is out of date
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const reg = JSON.parse(readFileSync(join(ROOT, 'registry', 'registry.json'), 'utf8'));

const errors = [];
const fail = (msg) => errors.push(msg);

// Levels are named in the file and compared as numbers here.
const LEVELS = ['quick', 'deep'];
const RANK = { quick: 1, deep: 2 };
const NAME = { 1: 'quick', 2: 'deep' };
const DEFAULT_LEVELS = {
  data: ['quick'],
  judgment: ['quick', 'deep'],
  'host-judgment': ['quick', 'deep'],
  research: ['quick', 'deep'],
  'hands-on': ['deep'],
};
const AGENT_KINDS = new Set(['research', 'hands-on', 'host-judgment']);
const COSTS = new Set(Object.keys(reg.costs ?? {}));
const FETCH_MODES = new Set(Object.keys(reg.fetch_modes ?? {}));
const PARAMS = new Set(Object.keys(reg.params ?? {}));
const CONTEXT_POLICIES = new Set(['none', 'free', 'all']);
const FREE_COSTS = new Set(['free', 'host']);
const TTLS = new Set(['static', 'year', 'half-year', 'quarter', 'month', 'derived']);
const ANSWERS = new Set(['enum', 'text', 'list', 'date', 'duration', 'number-range', 'money-range']);
const SNAKE = /^[a-z][a-z_]*$/;
const KEBAB = /^[a-z][a-z-]*$/;
const SUB_ITEM_ID = /^[a-z][a-z0-9_]*$/;
const SOURCE_TYPES = new Set(Object.keys(reg.source_types ?? {}));
const FIELD_TYPES = new Set(['text', 'url', 'host', 'date', 'integer', 'number', 'boolean']);
const UNITS = new Set(['number', 'people', 'visits_per_month', 'percent', 'multiple', 'days', 'months', 'years', 'currency_amount']);
const PRECISIONS = new Set(['year', 'month', 'day']);
const WATCH_DETECTS = new Set(['public_page', 'auto_data', 'on_demand_data', 'not_watchable', 'host_ai_only']);
const WATCH_FREQUENCIES = new Set(['weekly', 'biweekly', 'monthly']);
const WATCH_FREQ_RANK = { monthly: 1, biweekly: 2, weekly: 3 };
const WATCH_PRICING_BASES = new Set(['free', 'by_price_list', 'not_watchable']);
// Which format keys each answer shape takes.
const FORMAT_KEYS = {
  enum: ['values'],
  list: ['item', 'min_items', 'max_items'],
  text: ['max_chars'],
  date: ['precision'],
  'number-range': ['unit'],
  'money-range': [],
  duration: [],
};

for (const key of ['fetch_modes', 'params', 'levels', 'source_types']) if (!reg[key]) fail(`registry: missing "${key}"`);
// A question with "when" is asked only while its condition holds; otherwise the server records it as
// not applicable, with the condition as the reason. Each condition is described once here.
const CONDITIONS = reg.conditions ?? {};
if (typeof CONDITIONS !== 'object' || Array.isArray(CONDITIONS)) fail('registry: "conditions" must be an object');
for (const [id, text] of Object.entries(CONDITIONS)) {
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id)) fail(`conditions: id ${id} must be lowercase words joined by hyphens`);
  if (typeof text !== 'string' || !text) fail(`conditions: ${id} needs a description`);
}
const usedConditions = new Set();
for (const id of SOURCE_TYPES) if (!SNAKE.test(id)) fail(`source_types: id ${id} must be snake_case`);
for (const l of Object.keys(reg.levels ?? {})) if (!LEVELS.includes(l)) fail(`levels: unknown level "${l}"`);
for (const m of FETCH_MODES) if (!['auto_on_confirm', 'on_demand', 'derived'].includes(m)) fail(`fetch_modes: unknown mode "${m}"`);
for (const k of Object.keys(reg.kinds ?? {})) if (!(k in DEFAULT_LEVELS)) fail(`kinds: unknown kind "${k}"`);

// ---------------------------------------------------------------- units and questions

for (const [uid, u] of Object.entries(reg.units)) {
  if (!SNAKE.test(uid)) fail(`unit ${uid}: id must be snake_case`);
  if (!(u.kind in DEFAULT_LEVELS)) fail(`unit ${uid}: unknown kind ${u.kind}`);
  if (!COSTS.has(u.cost)) fail(`unit ${uid}: unknown cost ${u.cost}`);
  if (!TTLS.has(u.ttl)) fail(`unit ${uid}: unknown ttl ${u.ttl}`);
  if (!u.title) fail(`unit ${uid}: missing title`);
  if (AGENT_KINDS.has(u.kind) && !/^references\/[a-z][a-z0-9-]*\.md$/.test(u.method ?? '')) {
    fail(`unit ${uid}: an agent unit needs "method", the path of its method file under the teardown skill`);
  }
  if (!AGENT_KINDS.has(u.kind) && u.method) fail(`unit ${uid}: only units the agent answers have a method file`);
}

const checkParams = (list, where) => {
  if (!Array.isArray(list) || !list.length) {
    fail(`${where}: must be a non-empty list of parameter names`);
    return;
  }
  for (const p of list) if (!PARAMS.has(p)) fail(`${where}: unknown parameter "${p}"`);
  if (new Set(list).size !== list.length) fail(`${where}: a parameter is listed twice`);
};

// The value format of an answer, by its shape: enum values, list item fields, and so on.
function checkFormat(id, q) {
  const f = q.format;
  const allowed = FORMAT_KEYS[q.answer] ?? [];
  if (f !== undefined && (typeof f !== 'object' || Array.isArray(f))) {
    fail(`question ${id}: "format" must be an object`);
    return;
  }
  for (const k of Object.keys(f ?? {})) if (!allowed.includes(k)) fail(`question ${id}: format key "${k}" does not apply to a ${q.answer} answer`);
  if (q.answer === 'enum') {
    const values = f?.values;
    if (!Array.isArray(values) || !values.length) fail(`question ${id}: an enum answer needs format.values`);
    else {
      if (new Set(values).size !== values.length) fail(`question ${id}: format.values has a duplicate`);
      for (const v of values) {
        if (!(typeof v === 'string' && /^[a-z0-9][a-z0-9_]*$/.test(v)) && !Number.isInteger(v)) fail(`question ${id}: enum value ${JSON.stringify(v)} must be snake_case or an integer`);
      }
    }
  }
  if (q.answer === 'list') {
    const item = f?.item;
    if (!item || typeof item !== 'object' || !Object.keys(item).length) fail(`question ${id}: a list answer needs format.item, the fields of each item`);
    for (const [field, type] of Object.entries(item ?? {})) {
      if (!SNAKE.test(field)) fail(`question ${id}: item field ${field} must be snake_case`);
      const okEnum = type && typeof type === 'object' && Array.isArray(type.enum) && type.enum.length && type.enum.every((v) => typeof v === 'string' && /^[a-z0-9][a-z0-9_]*$/.test(v));
      if (!FIELD_TYPES.has(type) && !okEnum) fail(`question ${id}: item field ${field} has an unknown type`);
    }
    for (const k of ['min_items', 'max_items']) if (f?.[k] !== undefined && (!Number.isInteger(f[k]) || f[k] < 1)) fail(`question ${id}: format.${k} must be a positive integer`);
    if (f?.min_items && f?.max_items && f.max_items < f.min_items) fail(`question ${id}: format.max_items is below min_items`);
  }
  if (q.answer === 'number-range' && f?.unit !== undefined && !UNITS.has(f.unit)) fail(`question ${id}: unknown unit "${f.unit}"`);
  if (q.answer === 'date' && f?.precision !== undefined && !PRECISIONS.has(f.precision)) fail(`question ${id}: precision must be year, month or day`);
  if (q.answer === 'text' && f?.max_chars !== undefined && (!Number.isInteger(f.max_chars) || f.max_chars < 1)) fail(`question ${id}: format.max_chars must be a positive integer`);
}

/** Fields that only a question fetched on demand may have. */
const ON_DEMAND_ONLY = ['requires_params', 'alternate_params', 'quote_items', 'quote_items_by_mode'];

const Q = new Map();
for (const [id, q] of Object.entries(reg.questions)) {
  const [uid, name, extra] = id.split('.');
  const unit = reg.units[uid];
  if (!unit || !name || extra !== undefined || !SNAKE.test(name)) {
    fail(`question ${id}: id must be <unit>.<name> with a known unit`);
    continue;
  }
  const levels = q.levels ?? DEFAULT_LEVELS[unit.kind];
  const cost = q.cost ?? unit.cost;
  const ttl = q.ttl ?? unit.ttl;
  if (!Array.isArray(levels) || !levels.length || levels.some((l) => !LEVELS.includes(l))) {
    fail(`question ${id}: levels must be a non-empty subset of ["quick", "deep"]`);
    continue;
  }
  if (!COSTS.has(cost)) fail(`question ${id}: unknown cost ${cost}`);
  if (!TTLS.has(ttl)) fail(`question ${id}: unknown ttl ${ttl}`);
  if (!ANSWERS.has(q.answer)) fail(`question ${id}: unknown answer shape ${q.answer}`);
  if (!q.title) fail(`question ${id}: missing title`);
  if (q.when !== undefined) {
    if (!Object.hasOwn(CONDITIONS, q.when)) fail(`question ${id}: unknown condition "${q.when}"`);
    else usedConditions.add(q.when);
  }

  // How data reaches site research. Every data question says; no other question may.
  if (unit.kind === 'data') {
    if (!FETCH_MODES.has(q.fetch_mode)) fail(`question ${id}: a data question needs "fetch_mode" (${[...FETCH_MODES].join(', ')})`);
    if (q.fetch_mode === 'on_demand') {
      checkParams(q.requires_params, `question ${id} requires_params`);
      if (!Number.isInteger(q.quote_items) || q.quote_items < 1) fail(`question ${id}: "quote_items" must be a positive integer`);
      if (q.alternate_params !== undefined) {
        checkParams(q.alternate_params, `question ${id} alternate_params`);
        const shared = (q.alternate_params ?? []).filter((param) => q.requires_params?.includes(param));
        if (shared.length) fail(`question ${id}: alternate_params repeats ${shared.join(', ')} from requires_params, so the two cannot be told apart`);
      }
      for (const [mode, items] of Object.entries(q.quote_items_by_mode ?? {})) {
        if (!Object.hasOwn(reg.presets ?? {}, mode)) fail(`question ${id}: quote_items_by_mode names an unknown mode "${mode}"`);
        if (!Number.isInteger(items) || items < 1) fail(`question ${id}: quote_items_by_mode.${mode} must be a positive integer`);
      }
      if (q.override_params) fail(`question ${id}: only questions collected automatically take override_params`);
    } else {
      for (const k of ON_DEMAND_ONLY) if (k in q) fail(`question ${id}: "${k}" is only for on_demand questions`);
    }
    if (q.override_params !== undefined) {
      if (q.fetch_mode !== 'auto_on_confirm') fail(`question ${id}: override_params needs fetch_mode auto_on_confirm`);
      else checkParams(q.override_params, `question ${id} override_params`);
    }
    // Collected only inside a teardown plan: query_site_data does not take it.
    if (q.plan_only !== undefined && (q.plan_only !== true || q.fetch_mode !== 'auto_on_confirm')) {
      fail(`question ${id}: plan_only is true or left out, and needs fetch_mode auto_on_confirm`);
    }
    // Decides, when a plan is confirmed, whether the site is taken on at all: it is never fetched again.
    if (q.gate !== undefined && (q.gate !== true || q.fetch_mode !== 'auto_on_confirm')) {
      fail(`question ${id}: gate is true or left out, and needs fetch_mode auto_on_confirm`);
    }
    // How many lookups it makes depends on the site: the quote covers this many, and unused ones come back.
    if (q.max_items !== undefined && (q.fetch_mode !== 'auto_on_confirm' || !Number.isInteger(q.max_items) || q.max_items < 1)) {
      fail(`question ${id}: "max_items" is a positive integer, and needs fetch_mode auto_on_confirm`);
    }
    // Its records are texts people wrote: query_data_source reads them again without items.
    if (q.texts !== undefined && q.texts !== true) fail(`question ${id}: "texts" is true or left out`);
  } else {
    for (const k of ['fetch_mode', 'override_params', 'plan_only', 'gate', 'max_items', 'texts', ...ON_DEMAND_ONLY]) {
      if (k in q) fail(`question ${id}: "${k}" is only for data questions`);
    }
  }
  checkFormat(id, q);
  // What the agent must answer at deep level, and where it must look before it reports "not found".
  if (AGENT_KINDS.has(unit.kind)) {
    if (levels.includes('deep')) {
      if (!Array.isArray(q.sub_items) || !q.sub_items.length) fail(`question ${id}: a question the agent answers at deep level needs "sub_items"`);
    }
    if (!Array.isArray(q.sources) || !q.sources.length) fail(`question ${id}: a question the agent answers needs "sources", the source types it must check`);
  } else {
    if ('sub_items' in q) fail(`question ${id}: only questions the agent answers have sub_items`);
    if ('sources' in q) fail(`question ${id}: only questions the agent answers have sources`);
  }
  const subIds = new Set();
  for (const [i, sub] of (q.sub_items ?? []).entries()) {
    if (!SUB_ITEM_ID.test(sub?.id ?? '')) fail(`question ${id}: sub_items[${i}] needs an id in snake_case`);
    else if (subIds.has(sub.id)) fail(`question ${id}: sub-item id ${sub.id} is used twice`);
    else subIds.add(sub.id);
    if (!sub?.title) fail(`question ${id}: sub_items[${i}] needs a title`);
  }
  for (const src of q.sources ?? []) if (!SOURCE_TYPES.has(src)) fail(`question ${id}: unknown source type "${src}"`);
  if (new Set(q.sources ?? []).size !== (q.sources ?? []).length) fail(`question ${id}: a source type is listed twice`);
  if (q.param_count !== undefined) {
    const pc = q.param_count;
    if (!q.param) fail(`question ${id}: param_count needs "param"`);
    if (!Number.isInteger(pc.min) || pc.min < 1 || (pc.max !== undefined && (!Number.isInteger(pc.max) || pc.max < pc.min))) {
      fail(`question ${id}: param_count needs an integer min, and max no smaller than min`);
    }
  }
  if (!WATCH_DETECTS.has(q.watch_detect)) {
    fail(`question ${id}: watch_detect must be one of ${[...WATCH_DETECTS].join(', ')}`);
  }
  if (!WATCH_PRICING_BASES.has(q.watch_pricing_basis)) {
    fail(`question ${id}: watch_pricing_basis must be one of ${[...WATCH_PRICING_BASES].join(', ')}`);
  }
  if (q.watch_pricing_basis === 'not_watchable') {
    if (q.watch_detect !== 'not_watchable' && q.watch_detect !== 'host_ai_only') {
      fail(`question ${id}: non-watchable question must set watch_detect to not_watchable or host_ai_only`);
    }
    if (q.watch_default_frequency !== null || q.watch_max_frequency !== null) {
      fail(`question ${id}: non-watchable question must set watch_default_frequency and watch_max_frequency to null`);
    }
  } else if (WATCH_PRICING_BASES.has(q.watch_pricing_basis)) {
    if (q.watch_detect === 'not_watchable' || q.watch_detect === 'host_ai_only') {
      fail(`question ${id}: watchable question cannot use watch_detect "${q.watch_detect}"`);
    }
    if (!WATCH_FREQUENCIES.has(q.watch_default_frequency)) {
      fail(`question ${id}: watchable question needs watch_default_frequency (${[...WATCH_FREQUENCIES].join(', ')})`);
    }
    if (!WATCH_FREQUENCIES.has(q.watch_max_frequency)) {
      fail(`question ${id}: watchable question needs watch_max_frequency (${[...WATCH_FREQUENCIES].join(', ')})`);
    }
    if (
      WATCH_FREQUENCIES.has(q.watch_default_frequency) &&
      WATCH_FREQUENCIES.has(q.watch_max_frequency) &&
      WATCH_FREQ_RANK[q.watch_default_frequency] > WATCH_FREQ_RANK[q.watch_max_frequency]
    ) {
      fail(`question ${id}: watch_default_frequency "${q.watch_default_frequency}" exceeds watch_max_frequency "${q.watch_max_frequency}"`);
    }
  }
  if (AGENT_KINDS.has(unit.kind)) {
    if (q.watch_detect !== 'host_ai_only' || q.watch_pricing_basis !== 'not_watchable') {
      fail(`question ${id}: agent questions must set watch_detect to host_ai_only and watch_pricing_basis to not_watchable`);
    }
  }
  if (unit.kind === 'judgment' && q.watch_pricing_basis !== 'not_watchable') {
    fail(`question ${id}: server judgment questions must set watch_pricing_basis to not_watchable`);
  }
  Q.set(id, {
    id,
    unit: uid,
    kind: unit.kind,
    levels: levels.map((l) => RANK[l]),
    min: Math.min(...levels.map((l) => RANK[l])),
    max: Math.max(...levels.map((l) => RANK[l])),
    cost,
    ttl,
    fetch: q.fetch_mode ?? null,
    watchDetect: q.watch_detect,
    watchDefaultFrequency: q.watch_default_frequency,
    watchMaxFrequency: q.watch_max_frequency,
    watchPricingBasis: q.watch_pricing_basis,
  });
}
for (const id of Object.keys(CONDITIONS)) if (!usedConditions.has(id)) fail(`conditions: ${id} is not used by any question`);
for (const uid of Object.keys(reg.units)) {
  if (![...Q.values()].some((q) => q.unit === uid)) fail(`unit ${uid}: has no questions`);
}

// ---------------------------------------------------------------- references

// "unit.name@L" names one question at level L; "unit.*@L" names every question of the unit
// that can be answered at level L or below, each capped at its own highest level.
function expand(ref, where, { allowEmpty = false } = {}) {
  if (/@[12]$/.test(ref)) {
    fail(`${where}: "${ref}" uses a numeric level; write @quick or @deep`);
    return [];
  }
  const m = /^([a-z_]+)\.([a-z_]+|\*)@(quick|deep)$/.exec(ref);
  if (!m) {
    fail(`${where}: cannot read reference "${ref}"`);
    return [];
  }
  const [, uid, name, l] = m;
  const level = RANK[l];
  if (!reg.units[uid]) {
    fail(`${where}: unknown unit in "${ref}"`);
    return [];
  }
  if (name === '*') {
    const out = [...Q.values()]
      .filter((q) => q.unit === uid && q.min <= level)
      .map((q) => [q.id, Math.min(level, q.max)]);
    if (!out.length && !allowEmpty) fail(`${where}: "${ref}" matches no question at that level`);
    return out;
  }
  const q = Q.get(`${uid}.${name}`);
  if (!q) {
    fail(`${where}: unknown question in "${ref}"`);
    return [];
  }
  if (level < q.min) {
    fail(`${where}: ${q.id} has no quick answer; ask for it at @${NAME[q.min]}`);
    return [];
  }
  return [[q.id, Math.min(level, q.max)]];
}

function bump(req, id, level) {
  if ((req.get(id) ?? 0) >= level) return false;
  req.set(id, level);
  return true;
}

function requirement(refs, where, options) {
  const req = new Map();
  for (const ref of refs ?? []) for (const [id, l] of expand(ref, where, options)) bump(req, id, l);
  return req;
}

function merge(...reqs) {
  const out = new Map();
  for (const r of reqs) for (const [id, l] of r) bump(out, id, l);
  return out;
}

// Facts several units need. One question collects each; the others cite its answer, so it has to be a
// question of another unit, and one the agent answers.
for (const [id, fact] of Object.entries(reg.shared_facts ?? {})) {
  const where = `shared_facts.${id}`;
  if (!SNAKE.test(id)) fail(`${where}: id must be snake_case`);
  if (!fact?.title) fail(`${where}: missing title`);
  const owner = Q.get(fact?.collected_by);
  if (!owner) fail(`${where}: unknown question "${fact?.collected_by}" in collected_by`);
  else if (!AGENT_KINDS.has(owner.kind)) fail(`${where}: ${owner.id} is not a question the agent answers`);
  if (!Array.isArray(fact?.used_by) || !fact.used_by.length) fail(`${where}: "used_by" must be a non-empty list of questions`);
  for (const user of fact?.used_by ?? []) {
    const q = Q.get(user);
    if (!q) fail(`${where}: unknown question "${user}" in used_by`);
    else if (!AGENT_KINDS.has(q.kind)) fail(`${where}: ${user} is not a question the agent answers`);
    else if (q.unit === owner?.unit) fail(`${where}: ${user} is in the same unit as ${owner.id}; its card reads it anyway`);
  }
}

// Answers worth reading before a question: of other units, and not ones its rules bring along already.
for (const [id, targets] of Object.entries(reg.read_first ?? {})) {
  const where = `read_first.${id}`;
  const q = Q.get(id);
  if (!q) fail(`${where}: unknown question`);
  else if (!AGENT_KINDS.has(q.kind)) fail(`${where}: not a question the agent answers`);
  if (!Array.isArray(targets) || !targets.length) {
    fail(`${where}: must be a non-empty list of questions`);
    continue;
  }
  if (new Set(targets).size !== targets.length) fail(`${where}: names a question twice`);
  const known = new Set([
    ...[...(reg.rules ?? []), ...(reg.context ?? [])]
      .filter((r) => r.when?.split('@')[0] === id)
      .flatMap((r) => [...requirement(r.needs ?? r.uses, where).keys()]),
    ...Object.values(reg.shared_facts ?? {}).filter((f) => f.used_by?.includes(id)).map((f) => f.collected_by),
  ]);
  for (const target of targets) {
    const t = Q.get(target);
    if (!t) fail(`${where}: unknown question "${target}"`);
    else if (t.unit === q?.unit) fail(`${where}: ${target} is in the same unit; its card reads it anyway`);
    else if (known.has(target)) fail(`${where}: ${target} comes with its rules already`);
  }
}

const rootReq = requirement(reg.root, 'root');

function readRules(list, key, field) {
  return (list ?? []).flatMap((r, i) => {
    const when = expand(r.when, `${key}[${i}].when`);
    if (when.length !== 1) {
      fail(`${key}[${i}]: "when" must name exactly one question`);
      return [];
    }
    return [{ q: when[0][0], at: when[0][1], targets: [...requirement(r[field], `${key}[${i}].${field}`)] }];
  });
}
const rules = readRules(reg.rules, 'rules', 'needs');
const context = readRules(reg.context, 'context', 'uses');

// ---------------------------------------------------------------- closure

// The smallest requirement that contains `start` and satisfies every hard rule.
// A rule "q@L needs ..." applies once q is required at level L or higher, so a question
// required at deep also needs everything its quick rule needs: a level is reached once
// every input of that level's rules is answered.
function close(start) {
  const req = new Map(start);
  if (req.size) for (const [id, l] of rootReq) bump(req, id, l);
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of rules) {
      if ((req.get(r.q) ?? 0) < r.at) continue;
      for (const [id, l] of r.targets) if (bump(req, id, l)) changed = true;
    }
  }
  return req;
}

const inside = (a, b) => [...a].every(([id, l]) => (b.get(id) ?? 0) >= l);
const same = (a, b) => inside(a, b) && inside(b, a);
const common = (a, b) =>
  new Map([...a].filter(([id]) => b.has(id)).map(([id, l]) => [id, Math.min(l, b.get(id))]));
const missing = (target, have) => new Map([...target].filter(([id, l]) => (have.get(id) ?? 0) < l));
const costsCredits = (req) => [...req.keys()].some((id) => !FREE_COSTS.has(Q.get(id).cost));

// Context questions a policy brings along on top of the closure. "free" takes a context
// question only when it and everything it needs cost no credits; "all" takes every one.
// Questions brought along this way can be recorded but are not needed to finish a plan.
function withContext(closure, policy) {
  if (policy === 'none') return new Map();
  const extra = new Map();
  for (let changed = true; changed; ) {
    changed = false;
    const have = merge(closure, extra);
    for (const r of context) {
      if ((have.get(r.q) ?? 0) < r.at) continue;
      for (const [id, l] of r.targets) {
        if ((have.get(id) ?? 0) >= l) continue;
        const add = missing(close(new Map([[id, l]])), have);
        if (policy === 'free' && costsCredits(add)) continue;
        for (const [aid, al] of add) if (bump(extra, aid, al)) changed = true;
      }
    }
  }
  return extra;
}

// ---------------------------------------------------------------- cycles on (question, level)

const edges = new Map();
for (const q of Q.values()) {
  for (const level of q.levels) {
    const node = `${q.id}@${NAME[level]}`;
    const out = new Set();
    for (const r of rules) {
      if (r.q !== q.id || r.at > level) continue;
      for (const [id, l] of r.targets) if (id !== q.id) out.add(`${id}@${NAME[l]}`);
    }
    edges.set(node, out);
  }
}
const visit = new Map();
const trail = [];
function dfs(node) {
  visit.set(node, 'open');
  trail.push(node);
  for (const next of edges.get(node) ?? []) {
    if (visit.get(next) === 'open') fail(`dependency cycle: ${[...trail.slice(trail.indexOf(next)), next].join(' -> ')}`);
    else if (!visit.has(next)) dfs(next);
  }
  trail.pop();
  visit.set(node, 'done');
}
for (const node of edges.keys()) if (!visit.has(node)) dfs(node);

// ---------------------------------------------------------------- consistency checks

const CHECKS = reg.checks ?? {};
for (const [id, c] of Object.entries(CHECKS)) {
  if (!KEBAB.test(id)) fail(`check ${id}: id must use hyphenated words`);
  if (!c.title) fail(`check ${id}: missing title`);
  if (!Array.isArray(c.reads) || c.reads.length === 0) fail(`check ${id}: "reads" must list the questions it reads`);
  for (const q of c.reads ?? []) if (!Q.has(q)) fail(`check ${id}: unknown question ${q}`);
}

// ---------------------------------------------------------------- views, presets, capabilities

const views = new Map();
const presets = new Map();
const policies = new Map();
const capabilities = new Map();

for (const [id, v] of Object.entries(reg.views)) {
  if (!KEBAB.test(id)) fail(`view ${id}: id must use hyphenated words`);
  if (!v.title) fail(`view ${id}: missing title`);
  if (!v.sameAs) views.set(id, requirement(v.needs, `views.${id}`));
}
for (const [id, p] of Object.entries(reg.presets)) {
  if (!KEBAB.test(id)) fail(`preset ${id}: id must use hyphenated words`);
  if ('rest' in p) fail(`preset ${id}: "rest" is no longer supported; name units in "deep" and questions in "needs"`);
  if (!CONTEXT_POLICIES.has(p.context)) fail(`preset ${id}: "context" must be one of none, free, all`);
  if (p.status !== undefined && p.status !== 'planned') fail(`preset ${id}: "status" can only be "planned"`);
  policies.set(id, p.context);
  const parts = [requirement(p.needs, `presets.${id}.needs`)];
  for (const uid of p.deep ?? []) {
    if (!reg.units[uid]) fail(`presets.${id}: unknown unit ${uid}`);
    else parts.push(requirement([`${uid}.*@deep`], `presets.${id}.deep`));
  }
  for (const vid of p.include ?? []) {
    if (!views.has(vid)) fail(`presets.${id}: unknown view ${vid}`);
    else parts.push(views.get(vid));
  }
  presets.set(id, merge(...parts));
}
for (const [id, v] of Object.entries(reg.views)) {
  if (!v.sameAs) continue;
  if (!presets.has(v.sameAs)) fail(`views.${id}: sameAs names unknown preset ${v.sameAs}`);
  else views.set(id, merge(presets.get(v.sameAs), requirement(v.needs, `views.${id}`)));
  for (const c of v.checks ?? []) if (!(c in CHECKS)) fail(`views.${id}: unknown check ${c}`);
  for (const w of v.writing ?? []) if (!(w in reg.views)) fail(`views.${id}: unknown view ${w} in writing`);
}
for (const id of Object.keys(CHECKS)) {
  if (!Object.values(reg.views).some((v) => (v.checks ?? []).includes(id))) fail(`check ${id}: no view uses it`);
}
for (const [id, c] of Object.entries(reg.capabilities)) {
  if (!KEBAB.test(id)) fail(`capability ${id}: id must use hyphenated words`);
  capabilities.set(id, requirement(c.needs, `capabilities.${id}`));
  if (c.optional) requirement(c.optional, `capabilities.${id}.optional`);
}

const closed = new Map();
for (const [kind, group] of [
  ['capability', capabilities],
  ['preset', presets],
  ['view', views],
]) {
  for (const [id, req] of group) closed.set(`${kind}:${id}`, close(req));
}
const C = (key) => closed.get(key) ?? new Map();
const contextOf = new Map([...presets.keys()].map((id) => [id, withContext(C(`preset:${id}`), policies.get(id))]));

// ---------------------------------------------------------------- reachability

// Every question must be reachable from the complete teardown, through hard rules or context.
const reached = new Set(C('view:complete').size ? C('view:complete').keys() : C('preset:full').keys());
for (let changed = true; changed; ) {
  changed = false;
  for (const r of [...rules, ...context]) {
    if (!reached.has(r.q)) continue;
    for (const [id] of r.targets) if (!reached.has(id)) {
      reached.add(id);
      changed = true;
    }
  }
}
for (const id of Q.keys()) if (!reached.has(id)) fail(`question ${id}: not reached from the complete teardown`);

// ---------------------------------------------------------------- design checks

const checks = [];
function check(text, ok) {
  checks.push({ text, ok });
  if (!ok) fail(`design check failed: ${text}`);
}
if (!presets.has('quick')) fail('presets: a "quick" preset is required');
if (!reg.views.complete) fail('views: a "complete" view is required');

// ---------------------------------------------------------------- data blocks
// A data block is drawn from data questions: it is shown once every question in "needs" has been
// collected, and also shows the questions in "uses" that were.
for (const [id, b] of Object.entries(reg.blocks ?? {})) {
  const where = `blocks.${id}`;
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id)) fail(`${where}: id must be lowercase words joined by hyphens`);
  if (!b.title) fail(`${where}: missing title`);
  const refs = [...(b.needs ?? []), ...(b.uses ?? [])];
  if (!refs.length) fail(`${where}: needs or uses must name at least one data question`);
  for (const [i, ref] of refs.entries()) {
    for (const [qid] of expand(ref, `${where}[${i}]`)) {
      if (Q.get(qid)?.kind !== 'data') fail(`${where}: ${qid} is not a data question`);
    }
  }
  if (b.note !== undefined && (typeof b.note !== 'string' || !b.note)) fail(`${where}: note must be text`);
}
if (!Object.keys(reg.blocks ?? {}).length) fail('blocks: at least one data block is required');
check('preset quick needs the same questions as the one-page conclusion', same(C('preset:quick'), C('view:one-pager')));
check('preset quick answers every question at quick level', [...C('preset:quick').values()].every((l) => l === RANK.quick));
check('preset quick brings no context questions', policies.get('quick') === 'none');
// Scenario presets are compared with each other; quick is inside all of them by design.
const scenario = [...presets.keys()].filter((id) => !['quick', 'full'].includes(id));
for (let i = 0; i < scenario.length; i += 1) {
  for (let j = i + 1; j < scenario.length; j += 1) {
    const a = C(`preset:${scenario[i]}`);
    const b = C(`preset:${scenario[j]}`);
    check(`presets ${scenario[i]} and ${scenario[j]} do not contain each other`, !inside(a, b) && !inside(b, a));
  }
}
for (const id of presets.keys()) {
  if (id !== 'full') check(`preset ${id} is inside the full teardown`, inside(C(`preset:${id}`), C('preset:full')));
}
check('the full teardown is inside the complete teardown', inside(C('preset:full'), C('view:complete')));
for (const id of capabilities.keys()) {
  check(`capability ${id} is inside the full teardown`, inside(C(`capability:${id}`), C('preset:full')));
}
for (const id of presets.keys()) {
  check(`preset ${id} includes the one-page conclusion`, inside(C('view:one-pager'), C(`preset:${id}`)));
}
for (const [outer, inner] of [
  ['due-diligence', 'who-built-it'],
  ['due-diligence', 'how-much-it-makes'],
  ['find-a-direction', 'how-big-is-demand'],
  ['find-a-direction', 'is-there-room'],
]) {
  check(`capability ${inner} is inside preset ${outer}`, inside(C(`capability:${inner}`), C(`preset:${outer}`)));
}
// Each question goes up once per plan: a question needed at deep is never needed at quick first
// by something that its own deep answer needs (that would mean recording it twice).
for (const r of rules) {
  if (r.at !== RANK.deep) continue;
  for (const [id, l] of r.targets) {
    if (l !== RANK.quick) continue;
    const back = close(new Map([[id, l]]));
    check(`${id}@quick does not need ${r.q}@deep`, (back.get(r.q) ?? 0) < RANK.deep);
  }
}

// ---------------------------------------------------------------- report

const fmt = (req) =>
  [...req]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, l]) => `\`${id}@${NAME[l]}\``)
    .join(', ');
const count = (req, pred) => [...req.keys()].filter((id) => pred(Q.get(id))).length;
const isAgent = (q) => AGENT_KINDS.has(q.kind);
const usesCredits = (req) => costsCredits(req);
const units = (req) => new Set([...req.keys()].map((id) => Q.get(id).unit)).size;

const lines = [];
const out = (s = '') => lines.push(s);

out('# Registry report');
out();
out(`Generated by \`npm run report\` from registry version ${reg.version}. Do not edit by hand.`);
out();
out('## Size');
out();
const unitKinds = Object.values(reg.units).reduce((m, u) => ({ ...m, [u.kind]: (m[u.kind] ?? 0) + 1 }), {});
const qCosts = [...Q.values()].reduce((m, q) => ({ ...m, [q.cost]: (m[q.cost] ?? 0) + 1 }), {});
const qFetch = [...Q.values()].filter((q) => q.fetch).reduce((m, q) => ({ ...m, [q.fetch]: (m[q.fetch] ?? 0) + 1 }), {});
out(`- ${Object.keys(reg.units).length} units: ${Object.entries(unitKinds).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
out(`- ${Q.size} questions, by who pays: ${Object.entries(qCosts).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
out(`- ${Object.values(qFetch).reduce((a, b) => a + b, 0)} data questions, by how they are fetched: ${Object.entries(qFetch).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
out(`- ${rules.length} hard rules, ${context.length} context rules and ${Object.keys(CHECKS).length} consistency checks.`);
const subCount = Object.values(reg.questions).reduce((n, q) => n + (q.sub_items?.length ?? 0), 0);
out(`- ${subCount} sub-items across ${Object.values(reg.questions).filter((q) => q.sub_items).length} questions the agent answers, and ${SOURCE_TYPES.size} source types.`);
const qWatch = [...Q.values()].reduce((m, q) => ({ ...m, [q.watchPricingBasis]: (m[q.watchPricingBasis] ?? 0) + 1 }), {});
out(`- Watchability: ${Object.entries(qWatch).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
out();
out('## Checks');
out();
out(errors.length ? `${errors.length} problem(s):` : 'No problems found.');
for (const e of errors) out(`- ${e}`);
out();
for (const c of checks) out(`- ${c.ok ? 'pass' : 'FAIL'}: ${c.text}`);
out();
out('## What each capability, preset and view needs');
out();
out('Counts are after adding every prerequisite. "Agent" questions are answered by the agent (research, hands-on and the judgments the agent makes); "uses credits" means at least one question costs credits. For presets, "with context" adds the context questions its context policy brings along; those can be recorded but are not needed to finish a plan.');
out();
out('| id | questions | agent | our data | our judgments | uses credits | units | context policy | with context |');
out('|---|---:|---:|---:|---:|---|---:|---|---:|');
for (const [key, req] of closed) {
  const [kind, id] = key.split(':');
  const extra = kind === 'preset' ? contextOf.get(id) : null;
  out(
    `| ${key} | ${req.size} | ${count(req, isAgent)} | ${count(req, (q) => q.kind === 'data')} | ${count(
      req,
      (q) => q.kind === 'judgment',
    )} | ${usesCredits(req) ? 'yes' : 'no'} | ${units(req)} | ${kind === 'preset' ? policies.get(id) : ''} | ${extra ? req.size + extra.size : ''} |`,
  );
}
out();
out('## Context questions each preset brings along');
out();
for (const [id, extra] of contextOf) out(`- ${id} (${extra.size}): ${extra.size ? fmt(extra) : 'none'}.`);
out();
out('## Data questions by how they are fetched');
out();
out('| question | fetch mode | parameters | quoted items | can be corrected with |');
out('|---|---|---|---|---|');
for (const q of [...Q.values()].filter((x) => x.fetch)) {
  const src = reg.questions[q.id];
  out(
    `| \`${q.id}\` | ${src.fetch_mode} | ${[src.requires_params, src.alternate_params].filter(Boolean).map((params) => params.join(', ')).join('; or ')} | ${[src.quote_items, ...Object.entries(src.quote_items_by_mode ?? {}).map(([mode, items]) => `${items} in ${mode}`), src.max_items && `at most ${src.max_items}`].filter((x) => x !== undefined).join(', ')} | ${(src.override_params ?? []).join(', ')} |`,
  );
}
out();
out('## Facts several units need');
out();
out('One question collects each fact. The cards of the other units read that answer and add only what they still miss.');
out();
out('| fact | collected by | cited by |');
out('|---|---|---|');
for (const fact of Object.values(reg.shared_facts ?? {})) {
  out(`| ${fact.title} | \`${fact.collected_by}\` | ${fact.used_by.map((id) => `\`${id}\``).join(', ')} |`);
}
out();
out('## Answers worth reading first');
out();
out('Whoever works the question on the left starts from these answers too, when they are in. A plan never adds them, and no card waits for them.');
out();
out('| question | reads |');
out('|---|---|');
for (const [id, targets] of Object.entries(reg.read_first ?? {})) out(`| \`${id}\` | ${targets.map((t) => `\`${t}\``).join(', ')} |`);
out();
out('## Containment');
out();
out('"A is inside B" means everything A needs, B also needs at the same level or deeper. Implied steps are left out.');
out();
const ids = [...closed.keys()].filter((k) => !k.startsWith('view:'));
const direct = [];
for (const a of ids) {
  for (const b of ids) {
    if (a === b || !inside(C(a), C(b)) || inside(C(b), C(a))) continue;
    const via = ids.some(
      (m) => m !== a && m !== b && inside(C(a), C(m)) && !inside(C(m), C(a)) && inside(C(m), C(b)) && !inside(C(b), C(m)),
    );
    if (!via) direct.push(`- ${a} is inside ${b}`);
  }
}
direct.sort().forEach((l) => out(l));
out();
out('## Overlaps');
out();
for (const [a, b] of [
  ['who-built-it', 'how-it-grew'],
  ['how-much-it-makes', 'how-it-grew'],
  ['who-built-it', 'how-much-it-makes'],
]) {
  const shared = common(C(`capability:${a}`), C(`capability:${b}`));
  out(`- ${a} and ${b} share ${shared.size}: ${fmt(shared)}`);
}
out();
out('## What the agent answers for each capability');
out();
for (const [id] of capabilities) {
  const req = C(`capability:${id}`);
  const agent = new Map([...req].filter(([q]) => isAgent(Q.get(q))));
  const optional = reg.capabilities[id].optional ? ` Optional with a browser: ${reg.capabilities[id].optional.join(', ')}.` : '';
  out(`- ${id} (${agent.size}): ${fmt(agent)}.${optional}`);
}
out();
out('## Example: a site that is already on the monthly board');
out();
const BOARD_SITE = [
  'admission.*@quick',
  'timeline_data.registered@quick',
  'traffic.visits@quick',
  'traffic.channels@quick',
  'engine.primary@quick',
  'engine.site_type@quick',
];
const board = requirement(BOARD_SITE, 'example');
out(`Already collected: ${fmt(board)}.`);
out();
out('| capability | still missing | agent | our data | our judgments | uses credits |');
out('|---|---:|---:|---:|---:|---|');
for (const [id] of capabilities) {
  const left = missing(C(`capability:${id}`), board);
  out(
    `| ${id} | ${left.size} | ${count(left, isAgent)} | ${count(left, (q) => q.kind === 'data')} | ${count(
      left,
      (q) => q.kind === 'judgment',
    )} | ${usesCredits(left) ? 'yes' : 'no'} |`,
  );
}
out();

const report = `${lines.join('\n')}\n`;
const writeAt = process.argv.indexOf('--write');
if (writeAt !== -1) {
  const path = process.argv[writeAt + 1];
  if (!path) {
    console.error('--write needs a path');
    process.exit(2);
  }
  writeFileSync(resolve(ROOT, path), report);
  console.log(`Wrote ${path}.`);
}

// Closures for implementations to test their planner against: for each preset, capability and
// view, every question it needs at the level it needs, and for presets the context questions
// its policy brings along. Keys are sorted so the file only changes when the registry does.
const levelsOf = (req) =>
  Object.fromEntries([...req].sort(([a], [b]) => a.localeCompare(b)).map(([id, l]) => [id, NAME[l]]));
const snapshots = {
  registry_version: reg.version,
  presets: Object.fromEntries(
    [...presets.keys()].map((id) => [
      id,
      {
        offered: reg.presets[id].status !== 'planned',
        context_policy: policies.get(id),
        closure: levelsOf(C(`preset:${id}`)),
        context: levelsOf(contextOf.get(id)),
      },
    ]),
  ),
  capabilities: Object.fromEntries([...capabilities.keys()].map((id) => [id, { closure: levelsOf(C(`capability:${id}`)) }])),
  views: Object.fromEntries([...views.keys()].map((id) => [id, { closure: levelsOf(C(`view:${id}`)) }])),
};
const snapshotText = `${JSON.stringify(snapshots, null, 2)}\n`;
const snapAt = process.argv.indexOf('--snapshots');
const snapCheckAt = process.argv.indexOf('--snapshots-check');
for (const at of [snapAt, snapCheckAt]) {
  if (at !== -1 && !process.argv[at + 1]) {
    console.error('--snapshots and --snapshots-check need a path');
    process.exit(2);
  }
}
if (snapAt !== -1 && !errors.length) {
  writeFileSync(resolve(ROOT, process.argv[snapAt + 1]), snapshotText);
  console.log(`Wrote ${process.argv[snapAt + 1]}.`);
}
if (snapCheckAt !== -1) {
  const path = resolve(ROOT, process.argv[snapCheckAt + 1]);
  if (!existsSync(path) || readFileSync(path, 'utf8') !== snapshotText) {
    fail(`${process.argv[snapCheckAt + 1]} is out of date: run npm run build`);
  }
}

for (const c of checks.filter((c) => !c.ok)) console.log(`FAIL: ${c.text}`);
if (errors.length) {
  for (const e of errors) console.error(e);
  console.error(`Registry check failed: ${errors.length} problem(s).`);
  process.exit(1);
}
console.log(`Registry check passed: ${Q.size} questions, ${checks.length} design checks.`);
