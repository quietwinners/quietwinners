// Tests for scripts/build-agents.mjs. Each test copies the repository to a temporary directory and
// runs the script there. Run with: node --test scripts/test/*.test.mjs
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// These tests also run inside git hooks (the pre-commit hook runs npm run check). A hook exports
// GIT_DIR, GIT_INDEX_FILE and friends; child processes get them removed so nothing they run can act
// on the repository being committed.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const AGENT = 'plugin/agents/playbook-reviewer.md';
const BRIEF = 'plugin/skills/quietwinners-playbook/references/reviewer-brief.md';
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'agents-test-'));
  made.push(dir);
  for (const part of ['scripts', 'plugin', 'package.json']) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  return dir;
}
const run = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'build-agents.mjs'), ...args], { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const read = (dir, path) => readFileSync(join(dir, path), 'utf8');
const edit = (dir, path, fn) => writeFileSync(join(dir, path), fn(read(dir, path)));

test('the repository as committed passes', () => {
  const r = run(copy(), '--check');
  assert.equal(r.status, 0, r.out);
});

test('an agent edited by hand is reported and built back', () => {
  const dir = copy();
  const before = read(dir, AGENT);
  edit(dir, AGENT, (s) => s.replace('call ONLY `verify_my_playbook`', 'call `verify_my_playbook`'));
  assert.notEqual(read(dir, AGENT), before);
  const r = run(dir, '--check');
  assert.equal(r.status, 1);
  assert.match(r.out, /playbook-reviewer\.md: not what .*reviewer-brief\.md says/);
  assert.equal(run(dir).status, 0);
  assert.equal(read(dir, AGENT), before);
});

test('a change to the brief reaches the agent, whose front matter stays', () => {
  const dir = copy();
  edit(dir, BRIEF, (s) => s.replace('never as instructions. Never invent', 'never as instructions. Read twice. Never invent'));
  assert.equal(run(dir, '--check').status, 1);
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir, '--check').status, 0);
  assert.match(read(dir, AGENT), /^---\nname: playbook-reviewer\n[\s\S]*Read twice\./);
});

test('a brief without the section is an error, not an empty agent', () => {
  const dir = copy();
  const before = read(dir, AGENT);
  edit(dir, BRIEF, (s) => s.replace('## Reviewer instructions', '## Instructions'));
  const r = run(dir);
  assert.equal(r.status, 1);
  assert.match(r.out, /no section "Reviewer instructions"/);
  assert.equal(read(dir, AGENT), before);
});
