#!/usr/bin/env node
// Validates registry/registry.json and works out, for every capability, preset and view:
// - everything it needs once all prerequisites are added (the closure under the hard rules),
// - which ones contain or overlap each other,
// - what is still missing for a site whose basic data we already collect every month.
// Usage: node scripts/check-registry.mjs [--write <path>]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const reg = JSON.parse(readFileSync(join(ROOT, 'registry', 'registry.json'), 'utf8'));

const errors = [];
const fail = (msg) => errors.push(msg);

const DEFAULT_LEVELS = { data: [1], judgment: [1, 2], research: [1, 2], 'hands-on': [2] };
const COSTS = new Set(Object.keys(reg.costs ?? {}));
const TTLS = new Set(['static', 'year', 'half-year', 'quarter', 'month', 'derived']);
const ANSWERS = new Set(['enum', 'text', 'list', 'date', 'duration', 'number-range', 'money-range']);
const SNAKE = /^[a-z][a-z_]*$/;
const KEBAB = /^[a-z][a-z-]*$/;

// ---------------------------------------------------------------- units and questions

for (const [uid, u] of Object.entries(reg.units)) {
  if (!SNAKE.test(uid)) fail(`unit ${uid}: id must be snake_case`);
  if (!(u.kind in DEFAULT_LEVELS)) fail(`unit ${uid}: unknown kind ${u.kind}`);
  if (!COSTS.has(u.cost)) fail(`unit ${uid}: unknown cost ${u.cost}`);
  if (!TTLS.has(u.ttl)) fail(`unit ${uid}: unknown ttl ${u.ttl}`);
  if (!u.title) fail(`unit ${uid}: missing title`);
}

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
  if (!Array.isArray(levels) || !levels.length || levels.some((l) => l !== 1 && l !== 2)) {
    fail(`question ${id}: levels must be a non-empty subset of [1, 2]`);
  }
  if (!COSTS.has(cost)) fail(`question ${id}: unknown cost ${cost}`);
  if (!TTLS.has(ttl)) fail(`question ${id}: unknown ttl ${ttl}`);
  if (!ANSWERS.has(q.answer)) fail(`question ${id}: unknown answer shape ${q.answer}`);
  if (!q.title) fail(`question ${id}: missing title`);
  Q.set(id, {
    id,
    unit: uid,
    kind: unit.kind,
    levels,
    min: Math.min(...levels),
    max: Math.max(...levels),
    cost,
    ttl,
  });
}
for (const uid of Object.keys(reg.units)) {
  if (![...Q.values()].some((q) => q.unit === uid)) fail(`unit ${uid}: has no questions`);
}

// ---------------------------------------------------------------- references

// "unit.name@L" names one question at level L; "unit.*@L" names every question of the unit
// that can be answered at level L or below, each capped at its own highest level.
function expand(ref, where, { allowEmpty = false } = {}) {
  const m = /^([a-z_]+)\.([a-z_]+|\*)@([12])$/.exec(ref);
  if (!m) {
    fail(`${where}: cannot read reference "${ref}"`);
    return [];
  }
  const [, uid, name, l] = m;
  const level = Number(l);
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
    fail(`${where}: ${q.id} has no quick answer; ask for it at level ${q.min}`);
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
// A rule "q@L needs ..." applies once q is required at level L or higher.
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
const common = (a, b) =>
  new Map([...a].filter(([id]) => b.has(id)).map(([id, l]) => [id, Math.min(l, b.get(id))]));
const missing = (target, have) => new Map([...target].filter(([id, l]) => (have.get(id) ?? 0) < l));

// ---------------------------------------------------------------- cycles on (question, level)

const edges = new Map();
for (const q of Q.values()) {
  for (const level of q.levels) {
    const node = `${q.id}@${level}`;
    const out = new Set();
    for (const r of rules) {
      if (r.q !== q.id || r.at > level) continue;
      for (const [id, l] of r.targets) if (id !== q.id) out.add(`${id}@${l}`);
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

// ---------------------------------------------------------------- views, presets, capabilities

const views = new Map();
const presets = new Map();
const capabilities = new Map();

for (const [id, v] of Object.entries(reg.views)) {
  if (!KEBAB.test(id)) fail(`view ${id}: id must use hyphenated words`);
  if (!v.sameAs) views.set(id, requirement(v.needs, `views.${id}`));
}
for (const [id, p] of Object.entries(reg.presets)) {
  if (!KEBAB.test(id)) fail(`preset ${id}: id must use hyphenated words`);
  const parts = [requirement(p.needs, `presets.${id}.needs`)];
  for (const uid of p.deep ?? []) {
    if (!reg.units[uid]) fail(`presets.${id}: unknown unit ${uid}`);
    else parts.push(requirement([`${uid}.*@2`], `presets.${id}.deep`));
  }
  if (p.rest) {
    for (const [uid, u] of Object.entries(reg.units)) {
      if (u.kind !== 'research' || (p.deep ?? []).includes(uid)) continue;
      parts.push(requirement([`${uid}.*@${p.rest}`], `presets.${id}.rest`, { allowEmpty: true }));
    }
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
  else views.set(id, presets.get(v.sameAs));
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

// ---------------------------------------------------------------- reachability

// Every question must be reachable from the full teardown, through hard rules or context.
const reached = new Set(C('preset:full').keys());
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
for (const id of Q.keys()) if (!reached.has(id)) fail(`question ${id}: not reached from the full teardown`);

// ---------------------------------------------------------------- design checks

const checks = [];
function check(text, ok) {
  checks.push({ text, ok });
  if (!ok) fail(`design check failed: ${text}`);
}
const presetIds = [...presets.keys()].filter((id) => id !== 'full');
for (let i = 0; i < presetIds.length; i += 1) {
  for (let j = i + 1; j < presetIds.length; j += 1) {
    const a = C(`preset:${presetIds[i]}`);
    const b = C(`preset:${presetIds[j]}`);
    check(`presets ${presetIds[i]} and ${presetIds[j]} do not contain each other`, !inside(a, b) && !inside(b, a));
  }
}
for (const id of presetIds) check(`preset ${id} is inside the full teardown`, inside(C(`preset:${id}`), C('preset:full')));
for (const id of capabilities.keys()) {
  check(`capability ${id} is inside the full teardown`, inside(C(`capability:${id}`), C('preset:full')));
}
for (const id of presets.keys()) {
  check(`preset ${id} includes the one-page conclusion`, inside(C('view:one-pager'), C(`preset:${id}`)));
}
for (const [outer, inner] of [
  ['due-diligence', 'who-built-it'],
  ['due-diligence', 'how-much-it-makes'],
  ['learn-growth', 'how-it-grew'],
  ['find-a-direction', 'how-big-is-demand'],
  ['find-a-direction', 'is-there-room'],
]) {
  check(`capability ${inner} is inside preset ${outer}`, inside(C(`capability:${inner}`), C(`preset:${outer}`)));
}

// ---------------------------------------------------------------- report

const fmt = (req) =>
  [...req]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, l]) => `\`${id}@${l}\``)
    .join(', ');
const count = (req, pred) => [...req.keys()].filter((id) => pred(Q.get(id))).length;
const isResearch = (q) => q.kind === 'research' || q.kind === 'hands-on';
const opensSite = (req) => [...req.keys()].some((id) => ['paid-data', 'judgment'].includes(Q.get(id).cost));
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
out(`- ${Object.keys(reg.units).length} units: ${Object.entries(unitKinds).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
out(`- ${Q.size} questions, by who pays: ${Object.entries(qCosts).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
out(`- ${rules.length} hard rules and ${context.length} context rules.`);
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
out('Counts are after adding every prerequisite. "Agent" questions are researched by the agent; "opens the site" means it uses paid data or a judgment, so the site is opened for 7 days.');
out();
out('| id | questions | agent | our data | judgments | opens the site | units |');
out('|---|---:|---:|---:|---:|---|---:|');
for (const [key, req] of closed) {
  out(
    `| ${key} | ${req.size} | ${count(req, isResearch)} | ${count(req, (q) => q.kind === 'data')} | ${count(
      req,
      (q) => q.kind === 'judgment',
    )} | ${opensSite(req) ? 'yes' : 'no'} | ${units(req)} |`,
  );
}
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
out('## What the agent researches for each capability');
out();
for (const [id] of capabilities) {
  const req = C(`capability:${id}`);
  const research = new Map([...req].filter(([q]) => isResearch(Q.get(q))));
  const optional = reg.capabilities[id].optional ? ` Optional with a browser: ${reg.capabilities[id].optional.join(', ')}.` : '';
  out(`- ${id} (${research.size}): ${fmt(research)}.${optional}`);
}
out();
out('## Example: a site that is already on the monthly board');
out();
const BOARD_SITE = [
  'admission.*@1',
  'timeline_data.registered@1',
  'traffic.visits@1',
  'traffic.channels@1',
  'engine.primary@1',
  'engine.site_type@1',
];
const board = requirement(BOARD_SITE, 'example');
out(`Already collected: ${fmt(board)}.`);
out();
out('| capability | still missing | agent | our data | judgments | opens the site |');
out('|---|---:|---:|---:|---:|---|');
for (const [id] of capabilities) {
  const left = missing(C(`capability:${id}`), board);
  out(
    `| ${id} | ${left.size} | ${count(left, isResearch)} | ${count(left, (q) => q.kind === 'data')} | ${count(
      left,
      (q) => q.kind === 'judgment',
    )} | ${opensSite(left) ? 'yes' : 'no'} |`,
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
  writeFileSync(join(ROOT, path), report);
  console.log(`Wrote ${path}.`);
}

for (const c of checks.filter((c) => !c.ok)) console.log(`FAIL: ${c.text}`);
if (errors.length) {
  for (const e of errors) console.error(e);
  console.error(`Registry check failed: ${errors.length} problem(s).`);
  process.exit(1);
}
console.log(`Registry check passed: ${Q.size} questions, ${checks.length} design checks.`);
