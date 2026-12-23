// Checks the sample teardowns in examples/. Each folder there holds:
//   draft.json     what an agent passes to save_teardown_report, without plan_id, idempotency_key
//                  and draft_id: language, one_pager, chapters, figures and include_scorecard
//   evidence.json  the evidence the draft cites: [{ id: "e1", kind, url, quote | steps }]
//   findings.json  optional: recorded findings, in the shape record_findings takes; figures cite
//                  them with f:<finding_id>
// The checks are the mechanical ones the server runs on a draft: the draft and findings match
// the contract, every cited id exists, each figure is placed once in its own chapter, references
// resolve, figures that draw numbers take them from findings and data questions, a calc figure has
// one row per number with ops between them and a named result, and the hard length limits hold.
// With no examples the check is skipped.
// Usage: node scripts/check-examples.mjs (after npm run build:packages, which builds the length limits it reads)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lengthLimits } from '../packages/core/dist/lengthLimits.js';
import { validate } from './lib/schema.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'examples');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));

const folders = existsSync(DIR) ? readdirSync(DIR).filter((f) => statSync(join(DIR, f)).isDirectory()).sort() : [];
if (!folders.length) {
  console.log('Example check skipped: no examples yet.');
  process.exit(0);
}

const problems = [];
const fail = (m) => problems.push(m);
const tools = Object.fromEntries(json(join(ROOT, 'contract', 'tools.json')).tools.map((t) => [t.definition.name, t.definition]));
const answers = json(join(ROOT, 'contract', 'answers.schema.json'));
const reg = json(join(ROOT, 'registry', 'registry.json'));
// Figures whose cells are all numbers. Evidence holds quotes and images rather than numbers, so
// these cells cite findings (f:) or data questions (b:); only calc may also hold a constant.
const NUMBER_KINDS = new Set(['kpis', 'bars', 'line', 'share', 'change', 'calc']);

// The draft is a full save: one_pager and language are required, the plan fields are left out.
const draftSchema = structuredClone(tools.save_teardown_report.inputSchema);
for (const k of ['plan_id', 'idempotency_key', 'draft_id']) delete draftSchema.properties[k];
draftSchema.required = ['language', 'one_pager'];
const findingSchema = tools.record_findings.inputSchema.properties.findings.items;
const evidenceSchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      id: { type: 'string', pattern: '^e[1-9][0-9]*$' },
      kind: { type: 'string', enum: ['quote', 'observation'] },
      url: { type: 'string', pattern: '^https?://\\S+$' },
      quote: { type: 'string', minLength: 1, maxLength: 500 },
      steps: { type: 'array', maxItems: 12, items: { type: 'string', minLength: 1, maxLength: 300 } },
    },
    required: ['id', 'kind', 'url'],
    additionalProperties: false,
  },
};

const CITE = /\[(e\d+(?:\s*,\s*e\d+)*)\]/g;
const FIG = /\[fig:([^\]]*)\]/g;
const FIGURE_ONLY = /^(\s*\[fig:[a-z][a-z0-9-]*\]\s*)+$/;
const stripRefs = (text) => text.replace(CITE, '').replace(FIG, '');
const words = (text) => (stripRefs(text).match(/\S+/g) ?? []).length;
const chars = (text) => [...stripRefs(text).replace(/\s+/g, '')].length;
const ONE_PAGER = ['headline', 'why_it_grew', 'channels', 'revenue', 'time_to_build', 'main_risk'];

for (const name of folders) {
  const at = (file) => `examples/${name}/${file}`;
  const path = (file) => join(DIR, name, file);
  for (const file of ['draft.json', 'evidence.json']) if (!existsSync(path(file))) fail(`${at(file)}: missing`);
  if (!existsSync(path('draft.json')) || !existsSync(path('evidence.json'))) continue;
  const draft = json(path('draft.json'));
  const evidence = json(path('evidence.json'));
  const findings = existsSync(path('findings.json')) ? json(path('findings.json')) : [];
  for (const p of validate(draftSchema, draft)) fail(`${at('draft.json')}: ${p}`);
  for (const p of validate(evidenceSchema, evidence)) fail(`${at('evidence.json')}: ${p}`);
  if (!Array.isArray(evidence) || !Array.isArray(findings)) continue;
  const evidenceIds = new Set();
  for (const e of evidence) {
    if (evidenceIds.has(e.id)) fail(`${at('evidence.json')}: ${e.id} is listed twice`);
    evidenceIds.add(e.id);
    if (e.kind === 'quote' && !e.quote) fail(`${at('evidence.json')}: ${e.id} is a quote without "quote"`);
    if (e.kind === 'observation' && !e.steps?.length) fail(`${at('evidence.json')}: ${e.id} is an observation without "steps"`);
  }

  // ---------------------------------------------------------------- findings
  const findingIds = new Set();
  findings.forEach((f, i) => {
    const where = `${at('findings.json')}[${i}]`;
    for (const p of validate(findingSchema, f)) fail(`${where}: ${p}`);
    const q = reg.questions[f.question];
    if (!q) return fail(`${where}: unknown question ${f.question}`);
    if (findingIds.has(f.finding_id)) fail(`${where}: finding_id ${f.finding_id} is used twice`);
    findingIds.add(f.finding_id);
    for (const id of [...(f.evidence ?? []), ...(f.sub_items ?? []).flatMap((s) => s.evidence ?? [])]) {
      if (!evidenceIds.has(id)) fail(`${where}: cites ${id}, which is not in evidence.json`);
    }
    const hasValue = 'value' in f;
    if (['not_found', 'not_applicable'].includes(f.status) && (hasValue || f.claim_type)) fail(`${where}: a ${f.status} finding has no value and no claim_type`);
    if (f.status === 'supported' && !hasValue) fail(`${where}: a supported finding needs "value"`);
    if (hasValue) for (const p of validate(answers.$defs[f.question], f.value, answers)) fail(`${where}: value${p.slice(1)}`);
    const subs = f.sub_items ?? [];
    const subNotFound = subs.some((s) => s.status === 'not_found');
    if ((f.status === 'uncertain' || f.claim_type === 'estimated' || subs.some((s) => s.status === 'inferred')) && !f.derivation) {
      fail(`${where}: needs "derivation" (uncertain, estimated or an inferred sub-item)`);
    }
    if (f.status === 'not_applicable' && !f.reason) fail(`${where}: a not_applicable finding needs "reason"`);
    if (f.status === 'not_found' || subNotFound) {
      if (!f.search_scope) fail(`${where}: needs "search_scope" (not found, or a sub-item not found)`);
      else for (const src of q.sources ?? []) if (!f.search_scope.source_types.includes(src)) fail(`${where}: search_scope leaves out the required source ${src}`);
    }
    for (const s of subs) {
      if (s.status !== 'not_found' && !(s.evidence ?? []).length) fail(`${where}: sub-item ${s.id} needs evidence unless it is not_found`);
      if (!(q.sub_items ?? []).some((x) => x.id === s.id)) fail(`${where}: ${f.question} has no sub-item ${s.id}`);
    }
    if (f.level === 'deep') for (const s of q.sub_items ?? []) if (!subs.some((x) => x.id === s.id)) fail(`${where}: a deep answer needs sub-item ${s.id}`);
  });

  // ---------------------------------------------------------------- text, citations and lengths
  // Hard limits the server applies when it checks a draft.
  const limits = lengthLimits(String(draft.language ?? 'en'));
  const cited = (text, where) => {
    for (const m of text.matchAll(CITE)) for (const id of m[1].split(/\s*,\s*/)) if (!evidenceIds.has(id)) fail(`${where}: cites ${id}, which is not in evidence.json`);
  };
  const onePager = draft.one_pager ?? {};
  if (/\[e\d/.test(onePager.headline ?? '')) fail(`${at('draft.json')}: one_pager.headline carries no evidence ids`);
  for (const k of ONE_PAGER) {
    const text = onePager[k] ?? '';
    cited(text, `${at('draft.json')}: one_pager.${k}`);
    if (/\[fig:/.test(text)) fail(`${at('draft.json')}: one_pager.${k} cannot show figures`);
  }
  const total = ONE_PAGER.map((k) => onePager[k] ?? '').join(' ');
  const size = limits.unit === 'chars' ? chars(total) : words(total);
  if (size > limits.onePager) fail(`${at('draft.json')}: one_pager has ${size} ${limits.unit === 'chars' ? 'characters' : 'words'}, over the limit of ${limits.onePager}`);

  const figures = draft.figures ?? [];
  const figureIds = new Set(figures.map((f) => f.id));
  const placements = new Map();
  (draft.chapters ?? []).forEach((ch, c) => {
    const base = `${at('draft.json')}: chapters[${c}]`;
    if (ch.subtitle && [...ch.subtitle].length > limits.subtitle) fail(`${base}.subtitle is longer than ${limits.subtitle} characters`);
    (ch.sections ?? []).forEach((s, i) => {
      const where = `${base}.sections[${i}]`;
      if (s.heading && [...s.heading].length > limits.heading) fail(`${where}.heading is longer than ${limits.heading} characters`);
      for (const field of ['body', 'takeaway']) {
        const text = s[field] ?? '';
        cited(text, `${where}.${field}`);
        for (const m of text.matchAll(FIG)) if (!figureIds.has(m[1])) fail(`${where}.${field} points to figure "${m[1]}", which the draft does not have`);
      }
      for (const para of (s.body ?? '').split(/\n\s*\n/)) {
        if (!FIGURE_ONLY.test(para)) continue;
        for (const m of para.matchAll(FIG)) placements.set(m[1], [...(placements.get(m[1]) ?? []), ch.key]);
      }
    });
  });

  // ---------------------------------------------------------------- figures
  const chapterKeys = new Set((draft.chapters ?? []).map((c) => c.key));
  const seen = new Set();
  const dataQuestion = (id) => reg.units[id.split('.')[0]]?.kind === 'data' && reg.questions[id];
  const fieldsOf = (id) => {
    const s = answers.$defs[id] ?? {};
    return new Set(Object.keys((s.items ?? s).properties ?? {}));
  };
  const checkRef = (ref, where) => {
    if (ref.startsWith('e')) {
      if (!evidenceIds.has(ref)) fail(`${where}: ${ref} is not in evidence.json`);
    } else if (ref.startsWith('f:')) {
      if (!findingIds.has(ref.slice(2))) fail(`${where}: ${ref} is not in findings.json`);
    } else if (ref.startsWith('b:')) {
      const [unit, question, field] = ref.slice(2).split('.');
      const id = `${unit}.${question}`;
      if (!dataQuestion(id)) fail(`${where}: ${ref} does not name a data question`);
      else if (field && !fieldsOf(id).has(field)) fail(`${where}: ${id} has no field ${field}`);
    }
  };
  figures.forEach((f, i) => {
    const where = `${at('draft.json')}: figures[${i}] (${f.id})`;
    if (seen.has(f.id)) fail(`${where}: id is used twice`);
    seen.add(f.id);
    if (chapterKeys.size && !chapterKeys.has(f.chapter)) fail(`${where}: chapter "${f.chapter}" is not one of the draft's chapters`);
    if ((f.kind === 'data_block') !== Boolean(f.block)) fail(`${where}: "block" goes with kind data_block, and only with it`);
    for (const field of ['ops', 'result']) {
      if ((f.kind === 'calc') !== Boolean(f[field])) fail(`${where}: "${field}" goes with kind calc, and only with it`);
    }
    (f.rows ?? []).forEach((row, r) => {
      for (const cell of row.cells ?? []) {
        if (cell.value !== undefined && f.kind !== 'calc') fail(`${where}: rows[${r}] holds a constant; only calc figures take "value"`);
        if (!NUMBER_KINDS.has(f.kind)) continue;
        if (cell.text !== undefined) fail(`${where}: rows[${r}] has a text cell; a ${f.kind} figure shows numbers, and they come through a ref`);
        if (cell.ref?.startsWith('e')) fail(`${where}: rows[${r}] cites ${cell.ref}, but evidence holds quotes and images, not numbers; cite a finding (f:) or a data question (b:)`);
      }
    });
    if (f.kind === 'calc') {
      // A calc figure is one calculation read left to right: each row is one number, ops sit between
      // neighbouring rows, and a row may hold a constant above 0, such as the 12 months of a year, as
      // long as at least one row cites site research.
      const rows = f.rows ?? [];
      if (f.ops && rows.length !== f.ops.length + 1) fail(`${where}: a calc figure needs one more row than ops; it has ${rows.length} rows and ${f.ops.length} ops`);
      rows.forEach((row, r) => {
        if (row.cells?.length !== 1) fail(`${where}: rows[${r}] of a calc figure must hold exactly one cell`);
        else if (row.cells[0].value === 0) fail(`${where}: rows[${r}] holds a constant of 0; constants must be above 0`);
      });
      if (!rows.some((row) => row.cells?.[0]?.ref)) fail(`${where}: a calc figure needs at least one row that cites a finding (f:) or a data question (b:)`);
    }
    const placed = placements.get(f.id) ?? [];
    if (!placed.length) fail(`${where}: not placed; give it a paragraph of its own that holds only [fig:${f.id}]`);
    else if (placed.length > 1) fail(`${where}: placed ${placed.length} times; place each figure once`);
    else if (placed[0] !== f.chapter) fail(`${where}: placed in chapter "${placed[0]}", but belongs to "${f.chapter}"`);
    for (const ref of f.refs ?? []) checkRef(ref, where);
    for (const row of f.rows ?? []) {
      for (const cell of row.cells ?? []) if (cell.ref) checkRef(cell.ref, where);
      for (const ref of row.refs ?? []) checkRef(ref, where);
    }
  });
}

if (problems.length) {
  for (const p of problems) console.error(p);
  console.error(`Example check failed: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`Example check passed: ${folders.length} example(s).`);
