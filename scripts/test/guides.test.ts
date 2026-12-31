// Tests for scripts/build-guides.mjs and for tools that list fewer words than they check ("listed_depth").
// Each test copies the repository to a temporary directory and runs the scripts there.
// Run with: node --test scripts/test/*.test.ts
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// These tests also run inside git hooks: child processes get none of the variables a hook exports.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const SKILL = 'plugin/skills/quietwinners-playbook/references';
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'guides-test-'));
  made.push(dir);
  for (const part of ['tools', 'scripts', 'registry', 'contract', 'docs', 'plugin', 'package.json']) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  return dir;
}
const run = (dir, script, ...args) => {
  const r = spawnSync(process.execPath, [join(dir, 'scripts', script), ...args], { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const edit = (dir, path, fn) => writeFileSync(join(dir, path), fn(readFileSync(join(dir, path), 'utf8')));
const guides = (dir) => JSON.parse(readFileSync(join(dir, 'contract/guides.json'), 'utf8'));

test('the guides follow the skill files', () => {
  const dir = copy();
  assert.equal(run(dir, 'build-guides.mjs', '--check').status, 0);
  edit(dir, `${SKILL}/basis-and-fit.md`, (md) => md.replace('Write all three once', 'Write all of them once'));
  const stale = run(dir, 'build-guides.mjs', '--check');
  assert.equal(stale.status, 1);
  assert.match(stale.out, /out of date/);
  assert.equal(run(dir, 'build-guides.mjs').status, 0);
  assert.match(guides(dir).save_my_playbook[0], /Write all of them once/);
});

test('whole examples stay valid JSON and go on the second page, which the first one names', () => {
  const [first, second] = guides(ROOT).save_my_playbook;
  assert.match(first, /## 6\. Examples\n\nOn page 2 of this guide/);
  assert.doesNotMatch(first, /```json/);
  const examples = [...second.matchAll(/```json\n(.*)\n```/g)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(examples.map((e) => e.entry_kind), ['tactic', 'claim_check']);
  for (const heading of ['## 2. Tactic or claim check?', '## 7. Read it back before you save it', '## What goes where']) assert.ok(first.includes(heading), heading);
});

test('a link to a file the reader does not have fails until something stands in for it', () => {
  const dir = copy();
  edit(dir, `${SKILL}/editing-playbooks.md`, (md) => `${md}\nSee [batch-intake.md](batch-intake.md).\n`);
  const r = run(dir, 'build-guides.mjs');
  assert.equal(r.status, 1);
  assert.match(r.out, /links to batch-intake\.md, which its reader does not have/);
});

test('a guide that outgrows one reply, or a heading that is gone, fails', () => {
  const long = copy();
  edit(long, `${SKILL}/basis-and-fit.md`, (md) => `${md}\n${'Say it once more. '.repeat(100)}\n`);
  assert.match(run(long, 'build-guides.mjs').out, /over the limit/);
  const renamed = copy();
  edit(renamed, `${SKILL}/playbook-rubric.md`, (md) => md.replace('\n## 2. Tactic or claim check?\n', '\n## 2. Which type?\n'));
  assert.match(run(renamed, 'build-guides.mjs').out, /no heading "## 2\. Tactic or claim check\?"/);
});

test('long wording, or wording below the listed levels, is pointed out and does not fail the check', () => {
  const dir = copy();
  edit(dir, 'tools/text/save_my_playbook.md', (md) =>
    md.replace('### content.flow\n\n', '### content.flow\n\nOne stage per step. Keep them few. ').replace('### content.history\n', '### content.proof[].site\n\nThe website of the product.\n\n### content.history\n'),
  );
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /warning: .*content\.flow: over 2 sentences/);
  assert.match(r.out, /warning: .*"content\.proof\[\]\.site" is below level 2/);
  // Wording down there reaches no list
  run(dir, 'build-tools.mjs');
  const save = JSON.parse(readFileSync(join(dir, 'contract/tools.json'), 'utf8')).tools.find((t) => t.definition.name === 'save_my_playbook');
  assert.equal('description' in save.contract.listed_input.properties.content.properties.proof.items.properties.site, false);
});

test('the brief for a card holds the rules its tool only names, and the guide adds what the method files say', () => {
  const brief = readFileSync(join(ROOT, 'plugin/skills/quietwinners-teardown/references/worker-brief.md'), 'utf8');
  for (const file of ['worker-brief.md', 'writer-brief.md', 'writing.md']) {
    const text = readFileSync(join(ROOT, 'plugin/skills/quietwinners-teardown/references', file), 'utf8');
    assert.doesNotMatch(text, /parameter (?:has|holds|gives|explains)|as `\w+` explains/, `${file} sends its reader to a parameter, whose wording some clients leave out`);
  }
  const [first, second] = guides(ROOT).record_findings;
  for (const rule of [
    /copied word for word, in the page's own language/, /never from a search snippet/, /Never join two passages with an ellipsis/, /up to 125 characters/,
    /leave out who did it or passed it on, tool names, window sizes, ids/, /Always add `logged_in`/, /never make up a title/, /nudity or sexual content/,
    /`failed_source_types`/, /none that starts with `board-` or `d-`/, /`blocked` \(could not be read\)/,
  ]) {
    assert.match(brief, rule);
    assert.match(first, rule);
  }
  const registry = JSON.parse(readFileSync(join(ROOT, 'registry/registry.json'), 'utf8'));
  for (const [id, question] of Object.entries(registry.questions)) {
    const answered = ['research', 'hands-on', 'host-judgment'].includes(question.kind ?? registry.units[id.split('.')[0]].kind);
    const line = second.split('\n').find((l) => l.startsWith(`- \`${id}\`: `));
    assert.equal(Boolean(line), answered, id);
    for (const item of answered ? question.sub_items ?? [] : []) assert.ok(line.includes(`\`${item.id}\``), `${id} ${item.id}`);
  }
  assert.ok(second.includes('`value`: list of { kind (praise | complaint | cancel_reason), summary }; sub-items `praise`, `complaints`, `cancel_reasons`; sources `community`, `review_sites`, `app_store`'));
});

test('the guide to writing a report gives the steps before the method, without the blanks of the brief', () => {
  const [first, second] = guides(ROOT).save_teardown_report;
  assert.ok(first.indexOf('## Step 1: check gaps and settle figures') < first.indexOf('## Report structure'));
  for (const page of [first, second]) assert.doesNotMatch(page, /\{(?:language|views|idempotency_key|writing_method_path)\}|`writing\.md`|What to report back/);
  assert.match(first, /## Figures and how prose uses them\n\nOn page 2 of this guide/);
  for (const rule of [/`strong` \(worked\)/, /each cell sets one of `ref`, `text` or `value`/, /5 to a week on `work` rows/, /the currency comes from the inputs/]) assert.match(second, rule);
});

test('parameters Codex would show without their wording are pointed out', () => {
  assert.doesNotMatch(run(ROOT, 'check-tools.mjs').out, /(?:record_findings|search_playbooks|query_data_source): its parameters come to/);
  const dir = copy();
  edit(dir, 'tools/text/search_playbooks.md', (md) => md.replace('### tag\n\n', `### tag\n\n${'One more thing to know. '.repeat(20)}`));
  const r = run(dir, 'check-tools.mjs');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /warning: search_playbooks: its parameters come to \d+ bytes, over 5000, so Codex shows them without any description/);
});

test('a single parameter further down keeps its line when the tool names it', () => {
  const contract = JSON.parse(readFileSync(join(ROOT, 'contract/tools.json'), 'utf8')).tools.find((t) => t.definition.name === 'record_findings').contract;
  const fields = contract.listed_input.properties.evidence.items.properties;
  assert.match(fields.quote.description, /word for word/);
  assert.equal('description' in fields.counts_what, false);
  const dir = copy();
  edit(dir, 'tools/record_findings.json', (json) => json.replace('"evidence[].quote"', '"evidence[].quotes"'));
  assert.match(run(dir, 'check-tools.mjs').out, /"listed_also" names "evidence\[\]\.quotes", which is not a parameter below level 1/);
});

test('a listed object without fields fails the check', () => {
  const dir = copy();
  edit(dir, 'tools/save_my_project.json', (json) => json.replace('"properties": {', '"properties": {\n      "anything": { "type": "object" },'));
  edit(dir, 'tools/text/save_my_project.md', (md) => md.replace('## Parameters\n', '## Parameters\n\n### anything\n\nAnything else to keep.\n'));
  assert.match(run(dir, 'check-tools.mjs').out, /save_my_project input\.anything: an object that names no field/);
});
