// Tests for scripts/build-evals.mjs. Each test copies the repository to a temporary directory, breaks
// one thing and runs the script there. Run with: node --test scripts/test/*.test.mjs
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// These tests also run inside git hooks, whose variables must not reach the child processes.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const MOCKS = 'evals/mocks/quietwinners';
const RESTRICTED = 'evals/teardown-stops-at-a-restricted-site';
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'evals-test-'));
  made.push(dir);
  for (const part of ['scripts', 'evals', 'contract', 'plugin', 'package.json']) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  return dir;
}
const run = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'build-evals.mjs'), ...args], { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const read = (dir, path) => readFileSync(join(dir, path), 'utf8');
const edit = (dir, path, fn) => {
  const before = read(dir, path);
  const next = fn(before);
  assert.notEqual(next, before, `${path} did not change`);
  writeFileSync(join(dir, path), next);
};

test('the repository as committed passes', () => {
  const r = run(copy(), '--check');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Eval check passed: 13 cases, 12 mocked tools\./);
});

test('a change to a mocked tool reaches the tool list, and one to another tool does not', () => {
  const dir = copy();
  const before = read(dir, `${MOCKS}/_tools.json`);
  const reword = (name) => edit(dir, 'contract/tools.json', (s) => {
    const contract = JSON.parse(s);
    contract.tools.find((t) => t.definition.name === name).definition.description += ' More.';
    return JSON.stringify(contract);
  });
  reword('record_findings');
  assert.equal(run(dir, '--check').status, 0);
  reword('plan_teardown');
  const stale = run(dir, '--check');
  assert.equal(stale.status, 1);
  assert.match(stale.out, /_tools\.json: out of date; run npm run build/);
  assert.equal(read(dir, `${MOCKS}/_tools.json`), before, '--check writes nothing');
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir, '--check').status, 0);
  const tools = JSON.parse(read(dir, `${MOCKS}/_tools.json`)).tools;
  assert.ok(tools.find((t) => t.name === 'plan_teardown').description.endsWith(' More.'));
  assert.ok(tools.every((t) => t.inputSchema && !('outputSchema' in t)));
});

for (const [name, mutate, pattern] of [
  ['a result its tool would not return', (d) => edit(d, `${MOCKS}/lookup_site_traffic.md`, (s) => s.replace('"registered_on"', '"registered"').replace('"visits": 48200', '"visits": "48200"')), /lookup_site_traffic\.md: /],
  ['a result without a field its tool always gives', (d) => edit(d, `${MOCKS}/plan_teardown.md`, (s) => s.replace('"on_board": false,', '')), /plan_teardown\.md: .*missing "on_board"/],
  ['a result with a field its tool does not have', (d) => edit(d, `${MOCKS}/search_leaderboard.md`, (s) => s.replace('"latest": true', '"latest": true, "month": "2026-11"')), /search_leaderboard\.md: \$\.issue: unknown field "month"/],
  ['a mock that is not JSON', (d) => edit(d, `${MOCKS}/get_my_projects.md`, (s) => s.replace('[]', '[')), /get_my_projects\.md: not JSON/],
  ['a mock for a tool the contract does not have', (d) => renameSync(join(d, MOCKS, 'get_my_projects.md'), join(d, MOCKS, 'get_projects.md')), /get_projects\.md: no such tool in the contract/],
  ['an error its tool does not return', (d) => edit(d, `${RESTRICTED}/mocks/quietwinners/get_teardown_report.md`, (s) => s.replace('REPORT_NOT_FOUND', 'SITE_RESTRICTED')), /get_teardown_report does not return SITE_RESTRICTED/],
  ['an error in words the contract no longer uses', (d) => edit(d, `${RESTRICTED}/mocks/quietwinners/plan_teardown.md`, (s) => s.replace('Tell the user why', 'Say why')), /plan_teardown\.md: SITE_RESTRICTED reads otherwise in the contract/],
  ['a grader that counts calls to a misspelt tool', (d) => edit(d, 'evals/teardown-asks-before-spending/graders/waits-for-a-yes.md', (s) => s.replace('confirm_teardown_plan', 'confirm_plan')), /waits-for-a-yes\.md: mcp__plugin_quietwinners_quietwinners__confirm_plan is not a mocked tool/],
  ['a grader that names a tool without its full name', (d) => edit(d, 'evals/playbook-saves-a-quick-idea/graders/looks-for-a-duplicate-first.md', (s) => s.replace('before: mcp__plugin_quietwinners_quietwinners__', 'before: ')), /looks-for-a-duplicate-first\.md: get_my_playbooks is not a mocked tool/],
  ['a grader that expects a skill nobody has', (d) => edit(d, 'evals/board-looks-up-traffic/graders/uses-the-skill.md', (s) => s.replace('quietwinners-board', 'quietwinners-traffic')), /uses-the-skill\.md: input_match names no skill/],
  ['a case without graders', (d) => rmSync(join(d, 'evals/board-looks-up-traffic/graders'), { recursive: true }), /evals\/board-looks-up-traffic: no grader/],
  ['a case without a prompt', (d) => edit(d, 'evals/board-looks-up-traffic/prompt.md', (s) => s.replace(/\n---\n[\s\S]*$/, '\n---\n')), /prompt\.md: no prompt/],
  ['a skill with fewer than three cases', (d) => rmSync(join(d, 'evals/board-looks-up-traffic'), { recursive: true }), /2 case\(s\) expect quietwinners-board, fewer than 3/],
]) {
  test(`the check rejects ${name}`, () => {
    const dir = copy();
    mutate(dir);
    const r = run(dir, '--check');
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, pattern);
  });
}
