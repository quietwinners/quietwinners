// Tests for scripts/build-install.mjs. Each test copies what the script reads to a temporary
// directory, changes one thing and runs the check there. Run with: node --test scripts/test/*.test.ts
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'install-test-'));
  made.push(dir);
  for (const part of ['install', 'scripts', 'tools', '.claude-plugin', 'plugin']) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  return dir;
}
const run = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'build-install.mjs'), ...args], { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const editJson = (dir, path, fn) => {
  const file = join(dir, path);
  const data = JSON.parse(readFileSync(file, 'utf8'));
  fn(data);
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
};

test('the guides as committed are up to date', () => {
  const r = run(copy(), '--check');
  assert.equal(r.status, 0, r.out);
});

test('a guide edited by hand fails the check, and a build brings it back', () => {
  const dir = copy();
  writeFileSync(join(dir, 'install', 'claude-code.md'), '# Edited\n');
  const stale = run(dir, '--check');
  assert.equal(stale.status, 1);
  assert.match(stale.out, /install\/claude-code\.md is out of date/);
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir, '--check').status, 0);
});

test('the server address in every guide comes from tools/index.json', () => {
  const dir = copy();
  editJson(dir, 'tools/index.json', (index) => { index.server.url = 'https://mcp.example.com/mcp'; });
  const r = run(dir, '--check');
  assert.equal(r.status, 1);
  assert.match(r.out, /install\/README\.md is out of date/);
  run(dir);
  assert.match(readFileSync(join(dir, 'install', 'claude-code.md'), 'utf8'), /https:\/\/mcp\.example\.com\/mcp/);
});

for (const [name, mutate, pattern] of [
  ['an unknown value in a command', (h) => { h.hosts[0].install[0].code[0] = 'add {{server_address}}'; }, /unknown value \{\{server_address\}\}/],
  ['a placeholder that is not a value name', (h) => { h.hosts[0].install[0].code[0] = 'add {{Server-URL}}'; }, /"\{\{Server-URL\}\}" is not a value name/],
  ['an unknown part in what the user gets', (h) => { h.hosts[0].gets.push('hooks'); }, /unknown part "hooks"/],
  ['a host without a link to its own documentation', (h) => { h.hosts[0].docs = []; }, /needs at least one link to the host's own documentation/],
  ['a documentation link that is not https', (h) => { h.hosts[0].docs[0].url = 'http://example.com'; }, /each docs entry needs a title and an https URL/],
  ['a host id used twice', (h) => { h.hosts.push({ ...h.hosts[0] }); }, /id is used twice/],
  ['an unknown tier', (h) => { h.hosts[0].tier = 4; }, /tier must be one of 1, 2, 3/],
  ['a code block without a language', (h) => { delete h.hosts[0].install[0].lang; }, /"code" must be a non-empty list of lines and needs "lang"/],
]) {
  test(`the build rejects ${name}`, () => {
    const dir = copy();
    editJson(dir, 'install/hosts.json', mutate);
    const r = run(dir, '--check');
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, pattern);
  });
}

test('a guide that no host produces fails the check', () => {
  const dir = copy();
  writeFileSync(join(dir, 'install', 'old-agent.md'), '# Old\n');
  const r = run(dir, '--check');
  assert.equal(r.status, 1);
  assert.match(r.out, /install\/old-agent\.md: no host in install\/hosts\.json produces it/);
});

test('the folders the guides take from a clone are in the repository', () => {
  const guides = readdirSync(join(ROOT, 'install')).filter((name) => name.endsWith('.md')).map((name) => readFileSync(join(ROOT, 'install', name), 'utf8')).join('\n');
  const copied = new Set([...guides.matchAll(/^cp -R quietwinners-repo\/(\S+)\/\* /gm)].map((m) => m[1]));
  assert.ok(copied.size, 'no guide copies the skills');
  for (const path of copied) {
    const skills = readdirSync(join(ROOT, path), { withFileTypes: true }).filter((entry) => entry.isDirectory());
    assert.ok(skills.length, path);
    for (const { name } of skills) assert.ok(existsSync(join(ROOT, path, name, 'SKILL.md')), `${path}/${name}`);
  }
  const loaded = /^claude --plugin-dir \/path\/to\/quietwinners\/(\S+)$/m.exec(guides)?.[1];
  assert.ok(loaded && existsSync(join(ROOT, loaded, '.claude-plugin', 'plugin.json')), `--plugin-dir ${loaded}`);
});

test('guides that link to skill folders on GitHub link to the core skills in the plugin', () => {
  const guides = readdirSync(join(ROOT, 'install')).filter((name) => name.endsWith('.md')).map((name) => readFileSync(join(ROOT, 'install', name), 'utf8')).join('\n');
  const linked = new Set([...guides.matchAll(/\/tree\/main\/(\S*skills\/\S+)$/gm)].map((m) => m[1]));
  const coreSkills = [
    'plugin/skills/qw-website-teardown',
    'plugin/skills/qw-rising-sites',
    'plugin/skills/qw-founder-advisor',
    'plugin/skills/qw-save-playbook',
  ];
  assert.deepEqual([...linked].sort(), coreSkills.sort());
  for (const path of linked) assert.ok(existsSync(join(ROOT, path, 'SKILL.md')), path);
});

test('every qw-* skill name in install/hosts.json exists, remove commands cover all skills, and rm commands avoid shell globs', () => {
  const data = JSON.parse(readFileSync(join(ROOT, 'install', 'hosts.json'), 'utf8'));
  const actualSkills = readdirSync(join(ROOT, 'plugin', 'skills'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const actualSet = new Set(actualSkills);
  const allCodeLines = (section) => (Array.isArray(section) ? section.flatMap((step) => step.code ?? []) : []);

  for (const host of data.hosts) {
    for (const key of ['install', 'update', 'remove', 'self_hosted']) {
      for (const line of allCodeLines(host[key])) {
        for (const [, name] of line.matchAll(/\b(qw-[a-z0-9-]+)\b/g)) {
          assert.ok(actualSet.has(name), `${host.id}.${key}: unknown skill "${name}"`);
        }
        if (/^rm\s/.test(line.trim())) {
          assert.equal(line.includes('*'), false, `${host.id}.${key}: rm command must list explicit skill names instead of shell globs: ${line}`);
        }
      }
    }
    const removeSkills = [...new Set(
      allCodeLines(host.remove).flatMap((line) => [...line.matchAll(/\b(qw-[a-z0-9-]+)\b/g)].map((m) => m[1])),
    )].sort();
    if (removeSkills.length) {
      assert.deepEqual(removeSkills, actualSkills, `${host.id}.remove must list all skills`);
    }
  }
});

test('a guide leaves scheduled prompts out until servers list the tool they call', () => {
  const data = JSON.parse(readFileSync(join(ROOT, 'install', 'hosts.json'), 'utf8'));
  const index = JSON.parse(readFileSync(join(ROOT, 'tools', 'index.json'), 'utf8'));
  const listed = index.tools.includes(data.scheduled_tasks_need);
  for (const host of data.hosts.filter((h) => h.scheduled_tasks?.length)) {
    const text = readFileSync(join(ROOT, 'install', `${host.id}.md`), 'utf8');
    assert.equal(text.includes(`## ${data.labels.scheduled_tasks}`), listed, host.id);
    assert.equal(text.includes(data.scheduled_tasks_need), listed, host.id);
  }
});

test('scheduled task templates default only to get_watch_updates with read-only token and 401 expiry guidance', () => {
  const data = JSON.parse(readFileSync(join(ROOT, 'install', 'hosts.json'), 'utf8'));
  const withSchedules = data.hosts.filter((h) => Array.isArray(h.scheduled_tasks) && h.scheduled_tasks.length > 0);
  assert.ok(withSchedules.length >= 4, 'expected scheduled task templates on major hosts');
  for (const host of withSchedules) {
    const joined = host.scheduled_tasks.map((s) => `${s.text}\n${(s.code ?? []).join('\n')}`).join('\n');
    assert.match(joined, /get_watch_updates/, `${host.id} must call get_watch_updates`);
    assert.doesNotMatch(joined, /lookup_site_traffic|search_playbooks/, `${host.id} must not default scheduled checks to free-quota tools`);
    assert.match(joined, /read-only/i, `${host.id} must specify a read-only personal access token`);
    assert.match(joined, /401/, `${host.id} must document HTTP 401 token expiry handling`);
  }
});
