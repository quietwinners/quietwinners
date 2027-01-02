// Tests for scripts/build-skills.mjs. Each test copies the repository to a temporary directory and
// runs the script there. Run with: node --test scripts/test/*.test.ts
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// These tests also run inside git hooks; strip GIT_* so child processes never touch the host repo.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const SKILL = 'plugin/skills/qw-playbooks/SKILL.md';
const REF = 'plugin/skills/qw-playbooks/references/project-fit.md';
const CORE = 'skill-sources/advisor-core.md';
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'build-skills-test-'));
  made.push(dir);
  for (const part of ['scripts', 'skill-sources', 'plugin', 'package.json']) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  return dir;
}
const run = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'build-skills.mjs'), ...args], { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const read = (dir, path) => readFileSync(join(dir, path), 'utf8');
const edit = (dir, path, fn) => writeFileSync(join(dir, path), fn(read(dir, path)));

test('the repository as committed passes', () => {
  const r = run(copy(), '--check');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Advisor skill build check passed: 7 skills up to date\./);
});

test('a generated skill edited by hand is reported and rebuilt cleanly', () => {
  const dir = copy();
  const before = read(dir, SKILL);
  edit(dir, SKILL, (s) => `${s}\nExtra note.\n`);
  const r = run(dir, '--check');
  assert.equal(r.status, 1);
  assert.match(r.out, /qw-playbooks\/SKILL\.md is out of date/);
  assert.equal(run(dir).status, 0);
  assert.equal(read(dir, SKILL), before);
});

test('a generated reference edited by hand or added unexpectedly is caught and restored', () => {
  const dir = copy();
  const before = read(dir, REF);
  edit(dir, REF, (s) => `${s}\nHand edit.\n`);
  writeFileSync(join(dir, 'plugin/skills/qw-playbooks/references/extra.md'), '# Extra\n');
  const r = run(dir, '--check');
  assert.equal(r.status, 1);
  assert.match(r.out, /references\/extra\.md: unexpected file/);
  assert.match(r.out, /references\/project-fit\.md is out of date/);
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir, '--check').status, 0);
  assert.equal(read(dir, REF), before);
});

test('a change to advisor-core reaches all generated advisor skills', () => {
  const dir = copy();
  edit(dir, CORE, (s) => s.replace('Pass the user\'s `language`', 'Always pass the user\'s `language`'));
  assert.equal(run(dir, '--check').status, 1);
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir, '--check').status, 0);
  assert.match(read(dir, SKILL), /Always pass the user's `language`/);
  assert.match(read(dir, 'plugin/skills/qw-acquire-users/SKILL.md'), /Always pass the user's `language`/);
  assert.doesNotMatch(read(dir, SKILL), /^user-invocable:/m);
  assert.match(read(dir, 'plugin/skills/qw-acquire-users/SKILL.md'), /^user-invocable: false$/m);
});

test('an orphaned generated advisor skill folder and stray root file are caught and cleaned', () => {
  const dir = copy();
  cpSync(join(dir, 'plugin/skills/qw-playbooks'), join(dir, 'plugin/skills/qw-retired-advisor'), { recursive: true });
  writeFileSync(join(dir, 'plugin/skills/qw-playbooks/stray.md'), '# Stray\n');
  const check = run(dir, '--check');
  assert.equal(check.status, 1);
  assert.match(check.out, /qw-retired-advisor: orphaned generated advisor skill/);
  assert.match(check.out, /qw-playbooks\/stray\.md: unexpected file in generated skill directory/);
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir, '--check').status, 0);
});
