// Tests for scripts/check-tools.mjs and scripts/build-tools.mjs. Each test copies the
// repository to a temporary directory, breaks one thing and runs the scripts there.
// Run with: node --test scripts/test/
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { keywordPaths } from '../lib/contract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// These tests also run inside git hooks (the pre-commit hook runs npm run check). A hook exports
// GIT_DIR, GIT_INDEX_FILE and friends; child processes get them removed so nothing they run can act
// on the repository being committed.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'tools-test-'));
  made.push(dir);
  for (const part of ['tools', 'scripts', 'registry', 'contract', 'docs', 'package.json']) {
    cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  }
  return dir;
}
const run = (dir, script, ...args) => spawnSync(process.execPath, [join(dir, 'scripts', script), ...args], { cwd: dir, encoding: 'utf8', env: ENV });
const read = (dir, path) => readFileSync(join(dir, path), 'utf8');
const write = (dir, path, body) => writeFileSync(join(dir, path), body);
const edit = (dir, path, fn) => write(dir, path, fn(read(dir, path)));
const editJson = (dir, path, fn) => {
  const data = JSON.parse(read(dir, path));
  fn(data);
  write(dir, path, `${JSON.stringify(data, null, 2)}\n`);
};
const setSection = (md, heading, body) => {
  const lines = md.split('\n');
  const i = lines.findIndex((l) => l === heading);
  assert.notEqual(i, -1, `heading ${heading} not found`);
  let j = i + 1;
  while (j < lines.length && !/^#{1,3} /.test(lines[j])) j += 1;
  return [...lines.slice(0, i + 1), '', body, '', ...lines.slice(j)].join('\n');
};
const out = (r) => `${r.stdout}\n${r.stderr}`;

test('the repository as committed passes', () => {
  const dir = copy();
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 0, out(r));
  const b = run(dir, 'build-tools.mjs', '--check');
  assert.equal(b.status, 0, out(b));
});

test('written wording is merged into the definitions and the reference', () => {
  const dir = copy();
  edit(dir, 'tools/text/plan_teardown.md', (md) =>
    setSection(md, '## Description', 'Quiet Winners plans a teardown. It returns a quote. Call it first.'),
  );
  edit(dir, 'tools/text/plan_teardown.md', (md) => setSection(md, '### host_capabilities.browser', 'Whether you can open web pages in a browser.'));
  assert.equal(run(dir, 'build-tools.mjs').status, 0);
  const contract = JSON.parse(read(dir, 'contract/tools.json'));
  const plan = contract.tools.find((t) => t.definition.name === 'plan_teardown').definition;
  assert.equal(plan.description, 'Quiet Winners plans a teardown. It returns a quote. Call it first.');
  assert.equal(plan.inputSchema.properties.host_capabilities.properties.browser.description, 'Whether you can open web pages in a browser.');
  assert.match(read(dir, 'docs/tools.md'), /Quiet Winners plans a teardown/);
  assert.equal(run(dir, 'build-tools.mjs', '--check').status, 0);
});

test('shared wording applies to every tool that does not write its own', () => {
  const dir = copy();
  edit(dir, 'tools/text/shared.md', (md) => setSection(md, '## plan_id', 'The plan id that confirm_teardown_plan returned.'));
  assert.equal(run(dir, 'build-tools.mjs').status, 0);
  const contract = JSON.parse(read(dir, 'contract/tools.json'));
  for (const name of ['query_data_source', 'record_findings', 'run_site_judgment', 'save_teardown_report']) {
    const d = contract.tools.find((t) => t.definition.name === name).definition;
    assert.equal(d.inputSchema.properties.plan_id.description, 'The plan id that confirm_teardown_plan returned.', name);
  }
});

test('a stale generated file fails the build check', () => {
  const dir = copy();
  edit(dir, 'tools/text/errors.md', (md) => setSection(md, '## RATE_LIMITED', 'Too many calls; wait and try again.'));
  const r = run(dir, 'build-tools.mjs', '--check');
  assert.equal(r.status, 1);
  assert.match(out(r), /out of date/);
});

for (const [name, file, heading, body, pattern] of [
  ['non-English wording', 'tools/text/plan_teardown.md', '## Description', 'Quiet Winners \u5f00\u62c6. Two. Three.', /non-English/],
  ['a description over 4096 characters', 'tools/text/plan_teardown.md', '## Description', `Quiet Winners. ${'a'.repeat(4100)}`, /over the limit/],
  ['a title over 60 characters', 'tools/text/plan_teardown.md', '## Title', 'x'.repeat(61), /over the limit/],
  ['a tool that does not exist', 'tools/text/plan_teardown.md', '## Description', 'Quiet Winners plans. Then call `get_site_data`. Done.', /is not a tool/],
  ['a question id that does not exist', 'tools/text/record_findings.md', '## Description', 'Quiet Winners records. Use `traffic.visitors`. Done.', /not a question id/],
  ['a code that does not exist', 'tools/text/errors.md', '## RATE_LIMITED', 'See `NOT_A_CODE`.', /not an error, notice or next-step code/],
  ['a numeric level', 'tools/text/record_findings.md', '## Description', 'Quiet Winners records. Answer `usage.voices@2`. Done.', /numeric level/],
  ['a mode that does not exist', 'tools/text/plan_teardown.md', '## Description', 'Quiet Winners plans. Use `find-direction`. Done.', /not a mode, focus, view or chapter id/],
  ['a guide over its limit', 'tools/text/server.md', '## Guide without the skill', 'x'.repeat(1201), /over the limit/],
  ['instructions over 2,000 characters', 'tools/text/server.md', '## Instructions', `Use it.\n${'x'.repeat(2000)}`, /over the limit of 2000/],
  ['a first line of the instructions over 250 characters', 'tools/text/server.md', '## Local instructions', 'x'.repeat(251), /the first line has 251 characters/],
]) {
  test(`the check rejects ${name}`, () => {
    const dir = copy();
    edit(dir, file, (md) => setSection(md, heading, body));
    const r = run(dir, 'check-tools.mjs');
    assert.equal(r.status, 1, out(r));
    assert.match(out(r), pattern);
  });
}

test('known names, wildcards and new-style levels pass', () => {
  const dir = copy();
  edit(dir, 'tools/text/record_findings.md', (md) =>
    setSection(
      md,
      '## Description',
      'Quiet Winners records findings. Answer `usage.voices@deep` and `usage.*` for `full`. Call `get_site_research` after `PLAN_CAP_REACHED`.',
    ),
  );
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 0, out(r));
});

test('headings inside code blocks are not sections', () => {
  const dir = copy();
  edit(dir, 'tools/text/query_data_source.md', (md) =>
    setSection(md, '## Description', 'Quiet Winners queries. Example below. Done.\n\n```\n## Not a section\n```'),
  );
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 0, out(r));
});

test('a section for a parameter that does not exist is rejected', () => {
  const dir = copy();
  edit(dir, 'tools/text/plan_teardown.md', (md) => `${md.trimEnd()}\n\n### preset\n\nOld name.\n`);
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /"preset" is not a parameter of plan_teardown/);
});

// Both --strict tests set up the wording they need in the copy, so they hold whether the
// repository has all of its wording yet or not.
test('--strict fails while wording is missing', () => {
  const dir = copy();
  // Fill whatever is still missing in the repository first, so exactly one piece is missing below.
  for (const file of readdirSync(join(dir, 'tools', 'text'))) {
    edit(dir, `tools/text/${file}`, (md) => md.replace(/^TODO\b.*$/gm, 'Placeholder wording written for this test.'));
  }
  edit(dir, 'tools/text/errors.md', (md) => setSection(md, '## RATE_LIMITED', 'TODO'));
  const r = run(dir, 'check-tools.mjs', '--strict');
  assert.equal(r.status, 1, out(r));
  assert.match(out(r), /wording are missing/);
  assert.match(out(r), /tools\/text\/errors\.md: 1 missing/);
});

test('--strict passes once every piece of wording is written', () => {
  const dir = copy();
  for (const file of readdirSync(join(dir, 'tools', 'text'))) {
    edit(dir, `tools/text/${file}`, (md) => md.replace(/^TODO\b.*$/gm, 'Placeholder wording written for this test.'));
  }
  const r = run(dir, 'check-tools.mjs', '--strict');
  assert.equal(r.status, 0, out(r));
  assert.match(out(r), /Wording: all \d+ pieces written/);
});

test('scaffolding keeps written wording and adds headings for new parameters', () => {
  const dir = copy();
  edit(dir, 'tools/text/run_site_judgment.md', (md) => setSection(md, '### judgment', 'Which judgment to run.'));
  editJson(dir, 'tools/run_site_judgment.json', (t) => {
    t.input.properties.note = { type: 'string', maxLength: 10 };
  });
  assert.equal(run(dir, 'build-tools.mjs', '--scaffold').status, 0);
  const md = read(dir, 'tools/text/run_site_judgment.md');
  assert.match(md, /### judgment\n\nWhich judgment to run\./);
  assert.match(md, /### note\n\nTODO/);
  // Running it again changes nothing.
  const again = run(dir, 'build-tools.mjs', '--scaffold');
  assert.match(again.stdout, /already have every heading/);
});

test('scaffolding drops placeholder headings for removed parameters and keeps written ones', () => {
  const dir = copy();
  edit(dir, 'tools/text/run_site_judgment.md', (md) => `${md.trimEnd()}\n\n### gone\n\nTODO\n\n### kept\n\nWritten wording.\n`);
  assert.equal(run(dir, 'build-tools.mjs', '--scaffold').status, 0);
  const md = read(dir, 'tools/text/run_site_judgment.md');
  assert.doesNotMatch(md, /### gone/);
  assert.match(md, /### kept\n\nWritten wording\./);
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /"kept" is not a parameter of run_site_judgment/);
});

for (const [name, fn, pattern] of [
  ['a combinator at the top of an input schema', (t) => { t.input.oneOf = [{ required: ['site'] }]; }, /must not use "oneOf"/],
  ['a read-only tool that spends credits', (t) => { t.spends_credits = true; }, /read-only tool cannot spend credits/],
  ['an unknown error code', (t) => { t.errors.push('NO_SUCH_CODE'); }, /unknown error code NO_SUCH_CODE/],
  ['an unknown registry list', (t) => { t.input.properties.mode['x-registry'] = 'nope'; }, /unknown x-registry list/],
  ['a reference to a shared definition that does not exist', (t) => { t.input.properties.site = { $ref: '#/$defs/nope' }; }, /unknown reference/],
  ['an input that allows unknown parameters', (t) => { delete t.input.additionalProperties; }, /additionalProperties/],
]) {
  test(`the check rejects ${name}`, () => {
    const dir = copy();
    editJson(dir, 'tools/plan_teardown.json', fn);
    const r = run(dir, 'check-tools.mjs');
    assert.equal(r.status, 1, out(r));
    assert.match(out(r), pattern);
  });
}

test('a required field that is not defined is rejected', () => {
  const dir = copy();
  editJson(dir, 'tools/lookup_site_traffic.json', (t) => {
    t.output.required.push('visits_total');
  });
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /"visits_total" is required but not defined/);
});

test('a question in a fixed list must exist in the registry', () => {
  const dir = copy();
  editJson(dir, 'tools/run_site_judgment.json', (t) => {
    t.input.properties.judgment.enum.push('nowhere');
  });
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /"nowhere" is not in the registry's units/);
});

test('query_data_source offers the on-demand questions and every automatic one a plan can fetch again', () => {
  const dir = copy();
  assert.equal(run(dir, 'build-tools.mjs').status, 0);
  const contract = JSON.parse(read(dir, 'contract/tools.json'));
  const values = contract.tools.find((t) => t.definition.name === 'query_data_source').definition.inputSchema.properties.question.enum;
  for (const id of ['traffic.rivals', 'social.mentions', 'ads.libraries', 'store.metrics', 'traffic.visits', 'search.overview', 'peers.similar', 'timeline_data.page_changes', 'admission.identity']) assert.ok(values.includes(id), id);
  // Outside plans only, settled for good at confirmation, and not data at all
  for (const id of ['search.backlinks', 'search.rankings', 'admission.restricted', 'pricing.plans', 'engine.primary']) assert.ok(!values.includes(id), id);
});

test('query_data_source item fields must match the registry parameters', () => {
  const dir = copy();
  editJson(dir, 'tools/query_data_source.json', (t) => {
    delete t.input.properties.items.items.properties.since;
  });
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /items lack the registry parameter "since"/);
});

// Every published schema of something a server sends, with the name of what it belongs to.
const sentSchemas = (contract) => [
  ...contract.tools.flatMap((t) => [[t.definition.name, t.definition.outputSchema], [t.definition.name, t.contract.background_result]]),
  ...contract.errors.map((e) => [e.code, e.data]),
  ...Object.entries(contract.schemas),
];

test('a result never pins a list that grows: codes, tool names and registry ids stay open', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  const registry = JSON.parse(readFileSync(join(ROOT, 'registry', 'registry.json'), 'utf8'));
  const growing = new Set([
    ...contract.tools.map((t) => t.definition.name),
    ...[contract.errors, contract.notices, contract.hints].flat().map((entry) => entry.code),
    ...Object.keys(registry.questions),
    ...Object.keys(registry.blocks),
  ]);
  const enums = (node) =>
    !node || typeof node !== 'object' ? [] : [...(Array.isArray(node.enum) ? [node.enum] : []), ...Object.values(node).flatMap(enums)];
  for (const [name, schema] of sentSchemas(contract)) {
    for (const values of enums(schema)) assert.ok(!values.some((v) => growing.has(v)), `${name}: ${values.slice(0, 3)}`);
  }
  // The values are in the reference instead, one heading or row each
  const reference = readFileSync(join(ROOT, 'docs', 'tools.md'), 'utf8');
  for (const entry of [contract.errors, contract.notices, contract.hints].flat()) assert.ok(reference.includes(`\`${entry.code}\``), entry.code);
});

test('a result leaves room for fields added later, and a call takes no parameter it does not know', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  const closed = (node, path = '') => {
    if (!node || typeof node !== 'object') return [];
    return [...(node.additionalProperties === false ? [path] : []), ...Object.entries(node).flatMap(([key, child]) => closed(child, `${path}/${key}`))];
  };
  for (const [name, schema] of sentSchemas(contract)) assert.deepEqual(closed(schema), [], name);
  for (const { definition: d } of contract.tools) assert.equal(d.inputSchema.additionalProperties, false, d.name);
  // Down to the objects inside a parameter, as tools/ has them
  const { save_my_playbook: save } = Object.fromEntries(contract.tools.map((t) => [t.definition.name, t.definition.inputSchema.properties]));
  assert.equal(save.content.properties.proof.items.additionalProperties, false);
  assert.equal(save.my_notes.additionalProperties, false);
});

test('the codes one item of a call can fail with are declared by its tool and are contract errors', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  const known = new Set(contract.errors.map((e) => e.code));
  for (const name of ['query_data_source', 'query_site_data', 'record_findings']) {
    const { item_errors: codes } = contract.tools.find((t) => t.definition.name === name).contract;
    assert.ok(codes.length > 0 && codes.every((code) => known.has(code)), name);
  }
});

test('a result names no null, except in what an agent copies back into a call', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  const nullable = (node, path = '') => {
    if (!node || typeof node !== 'object') return [];
    const types = [node.type, ...(node.anyOf ?? []).map((branch) => branch.type)].flat();
    return [...(types.includes('null') ? [path] : []), ...Object.entries(node).flatMap(([key, child]) => nullable(child, `${path}/${key}`))];
  };
  for (const { definition: d } of contract.tools) {
    const left = nullable(d.outputSchema).filter((path) => !/\/(content|my_notes|draft|months)\//.test(path));
    assert.deepEqual(left, [], d.name);
  }
});

test('a result does not require a field of any type, since null is left out of it too', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  const anyType = (schema) => schema && Object.keys(schema).every((key) => key === 'description');
  const wrong = (node, path = '') => {
    if (!node || typeof node !== 'object') return [];
    const here = Array.isArray(node.required) ? node.required.filter((key) => anyType(node.properties?.[key])) : [];
    return [...here.map((key) => `${path}/${key}`), ...Object.entries(node).flatMap(([key, child]) => wrong(child, `${path}/${key}`))];
  };
  for (const { definition: d } of contract.tools) assert.deepEqual(wrong(d.outputSchema), [], d.name);
});

test('every result keeps its versions out of what the model reads', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  for (const { definition: d } of contract.tools) assert.ok(!('versions' in d.outputSchema.properties), d.name);
  assert.ok(!('versions' in contract.schemas.error.properties));
  assert.deepEqual(contract.schemas.versions.required, ['registry', 'interface', 'min_skill_version']);
  assert.match(contract.versions_meta, /^[a-z]+(\.[a-z]+)+\/[a-z]+$/);
  assert.match(contract.min_skill_version, /^\d+\.\d+\.\d+$/);
});

test('a tool cannot use per-item error codes it does not list', () => {
  const dir = copy();
  editJson(dir, 'tools/query_data_source.json', (t) => {
    delete t.item_errors;
  });
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /unknown x-contract list "item_errors"/);
});

test('a tool listed in the index without a file fails', () => {
  const dir = copy();
  editJson(dir, 'tools/index.json', (i) => i.tools.push('get_nothing'));
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /tools\/get_nothing\.json is missing/);
});

test('slow tools can answer pending, and no input schema uses a combinator at any depth', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  const combinators = ['oneOf', 'anyOf', 'allOf', 'not', 'if', 'then', 'else', 'dependentSchemas'];
  for (const { definition: d, contract: k } of contract.tools) {
    assert.equal(d.outputSchema.type, 'object', d.name);
    if (k.slow) {
      assert.ok(d.outputSchema.properties.status.enum.includes('pending'), `${d.name} has no pending shape`);
      const pending = d.outputSchema.oneOf.find((b) => b.properties.status.const === 'pending');
      assert.deepEqual(pending.required, ['status', 'task_id', 'retry_after_seconds']);
    }
    assert.deepEqual(keywordPaths(d.inputSchema, combinators), [], `${d.name} input uses a combinator`);
  }
  assert.equal(contract.schemas.error.properties.error.properties.code.type, 'string');
});

test('an input schema cannot use a combinator deep inside', () => {
  const dir = copy();
  editJson(dir, 'tools/query_data_source.json', (t) => {
    t.input.properties.items.items.properties.platform.not = { const: 'x' };
  });
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /tools\/query_data_source\.json: input must not use "not" at items\[\]\.platform/);
});

test('an input schema cannot pull in a combinator through a $ref', () => {
  const dir = copy();
  editJson(dir, 'tools/shared.json', (s) => {
    s.$defs.site = { anyOf: [s.$defs.site, { type: 'null' }] };
  });
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 1);
  assert.match(out(r), /tools\/plan_teardown\.json: input must not use "anyOf" at site/);
});

test('the combinator search reads keywords, not property names or enum values', () => {
  const schema = {
    type: 'object',
    properties: {
      not: { type: 'string', enum: ['anyOf'] },
      list: { type: 'array', items: { type: 'object', properties: { pick: { oneOf: [{ type: 'string' }] } } } },
    },
  };
  assert.deepEqual(keywordPaths(schema, ['oneOf', 'anyOf', 'not']), [{ keyword: 'oneOf', path: 'list[].pick' }]);
});

test('annotations say what a call can undo, and buying asks the user every time', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  const byName = Object.fromEntries(contract.tools.map((t) => [t.definition.name, t.definition]));
  // Both change or close what is there, which "not destructive" would deny
  for (const name of ['save_my_project', 'save_teardown_report']) assert.equal(byName[name].annotations.destructiveHint, true, name);
  const asking = contract.tools.filter((t) => t.definition._meta?.['anthropic/requiresUserInteraction'] === true).map((t) => t.definition.name);
  assert.deepEqual(asking, ['buy_teardown_report']);
});

test('an error that says to wait for a reset is not marked as one to send again', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8'));
  for (const { code, retryable, message, data } of contract.errors) {
    if (data?.properties?.resets_at) assert.equal(retryable, false, code);
    if (retryable) assert.match(message, /send the same call (again|once more)/, code);
    else assert.doesNotMatch(message, /\b(try again|retry)\b/i, code);
  }
});
