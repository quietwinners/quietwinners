// Tests for scripts/check-skills.mjs. Each test copies the repository to a temporary directory,
// breaks one thing and runs the check there. Run with: node --test scripts/test/*.test.ts
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

const PARTS = ['tools', 'scripts', 'registry', 'contract', 'docs', 'package.json', 'LICENSE', 'plugin', '.claude-plugin', '.cursor-plugin', '.claude/CLAUDE.md'];
function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'skills-test-'));
  made.push(dir);
  for (const part of PARTS) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  return dir;
}
const check = (dir, ...args) => {
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'check-skills.mjs'), ...args], { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const read = (dir, path) => readFileSync(join(dir, path), 'utf8');
const write = (dir, path, body) => writeFileSync(join(dir, path), body);
const edit = (dir, path, fn) => write(dir, path, fn(read(dir, path)));
const editJson = (dir, path, fn) => {
  const data = JSON.parse(read(dir, path));
  fn(data);
  write(dir, path, `${JSON.stringify(data, null, 2)}\n`);
};
const TEARDOWN = 'plugin/skills/qw-web-teardown';
const RUBRIC = 'plugin/skills/qw-save-playbook/references/playbook-rubric.md';
const MANIFESTS = ['plugin/.claude-plugin/plugin.json', 'plugin/.cursor-plugin/plugin.json', '.cursor-plugin/plugin.json'];
const PREFIX = 'mcp__plugin_quietwinners_quietwinners__';
const SERVER_PREFIX = 'mcp__quietwinners__';

test('the repository as committed passes', () => {
  const r = check(copy());
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Skill check passed: 10 skills, 3 agents\./);
});

test('every skill description opens with a self-contained first sentence of at most 80 characters', () => {
  const skillsDir = join(ROOT, 'plugin', 'skills');
  for (const name of readdirSync(skillsDir).sort()) {
    const md = readFileSync(join(skillsDir, name, 'SKILL.md'), 'utf8');
    const desc = /^description:\s*(.+)$/m.exec(md)?.[1]?.trim() ?? '';
    assert.ok(desc.startsWith('Use when '), `${name}: missing "Use when " description`);
    const end = desc.replace(/\be\.g\./g, 'eg  ').indexOf('.');
    assert.ok(end > 0, `${name}: description has no first-sentence period`);
    const firstSentence = desc.slice(0, end + 1);
    assert.ok(
      firstSentence.length <= 80,
      `${name}: first sentence is ${firstSentence.length} chars (limit 80): ${firstSentence}`,
    );
  }
});

for (const [name, mutate, pattern] of [
  ['a missing skill', (d) => rmSync(join(d, 'plugin', 'skills', 'qw-rising-sites'), { recursive: true }), /qw-rising-sites: missing/],
  ['a missing advisor skill', (d) => rmSync(join(d, 'plugin', 'skills', 'qw-playbooks'), { recursive: true }), /qw-playbooks: missing/],
  ['a missing playbook skill', (d) => rmSync(join(d, 'plugin', 'skills', 'qw-save-playbook'), { recursive: true }), /qw-save-playbook: missing/],
  ['a topic advisor missing user-invocable false', (d) => edit(d, 'plugin/skills/qw-acquire-users/SKILL.md', (s) => s.replace('user-invocable: false\n', '')), /topic advisor skill must set "user-invocable: false"/],
  ['a core skill marked user-invocable false', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace('---\n\n', 'user-invocable: false\n---\n\n')), /core skill must stay user-invocable/],
  ['an unexpected extra skill folder', (d) => cpSync(join(d, TEARDOWN), join(d, 'plugin', 'skills', 'qw-extra'), { recursive: true }), /qw-extra: unexpected skill directory/],
  ['a skill whose name does not match its folder', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace('name: qw-web-teardown', 'name: teardown')), /front matter name must be "qw-web-teardown"/],
  ['a description with an unquoted colon', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace(/^description: .*$/m, 'description: Use when tearing down a site: traffic and revenue.')), /contains an unquoted colon that breaks YAML parsers/],
  ['a description with an unquoted hash comment', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace(/^description: .*$/m, 'description: Use when ranking #1 on a leaderboard.')), /contains an unquoted "#" comment marker/],
  ['a description with an unescaped inner double quote', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace(/^description: .*$/m, 'description: "Use when "tearing" down a site."')), /has an unescaped quote inside double quotes/],
  ['a description starting with a YAML indicator', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace(/^description: .*$/m, 'description: [Use when tearing down a site]')), /starts with a YAML indicator character/],
  ['a description over 450 characters', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace(/^description: .*$/m, `description: Use when ${'x'.repeat(445)}`)), /over the limit of 450/],
  ['a description that does not say when to use the skill first', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace(/^description: .*$/m, 'description: Tear down a website. Use when a user asks for it.')), /start the description with "Use when/],
  ['a main file over 5,000 tokens', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => `${s}\n${'word '.repeat(4000)}\n`), /over the limit of 5000/],
  ['a link to a file that does not exist', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => `${s}\nSee [notes](references/notes.md).\n`), /links to plugin\/skills\/qw-web-teardown\/references\/notes\.md, which does not exist/],
  ['a reference file SKILL.md does not link to', (d) => edit(d, `${TEARDOWN}/SKILL.md`, (s) => s.replace('[usage](references/usage.md)', 'usage')), /references\/usage\.md: not linked from plugin\/skills\/qw-web-teardown\/SKILL\.md/],
  ['a reference file SKILL.md only names in code', (d) => edit(d, 'plugin/skills/qw-rising-sites/SKILL.md', (s) => s.replace('[references/projects.md](references/projects.md)', '`[projects](references/projects.md)`')), /qw-rising-sites\/references\/projects\.md: not linked from/],
  ['a long reference file without contents', (d) => edit(d, `${TEARDOWN}/references/writing.md`, (s) => s.replace(/^## Contents\n[\s\S]*?(?=^## )/m, '')), /writing\.md: \d+ lines without a "## Contents" list/],
  ['contents below another section', (d) => edit(d, RUBRIC, (s) => s.replace('## Contents\n', '## Before you start\n\nText.\n\n## Contents\n')), /playbook-rubric\.md: \d+ lines without a "## Contents" list above its other sections/],
  ['contents that leave out a section', (d) => edit(d, `${TEARDOWN}/references/judgment.md`, (s) => `${s}\n## One more rule\n\nText.\n`), /judgment\.md: its contents leave out "One more rule"/],
  ['contents that name a section by an old heading', (d) => edit(d, RUBRIC, (s) => s.replace('## 5. Evidence and sources', '## 5. Sources')), /its contents list "5\. Evidence and sources" where the section is "5\. Sources"/],
  ['contents in another order than the sections', (d) => edit(d, `${TEARDOWN}/references/judgment.md`, (s) => s.replace('- scores.demand\n- scores.growth\n', '- scores.growth\n- scores.demand\n')), /its contents list "scores\.growth" where the section is "scores\.demand"/],
  ['contents with an entry for no section', (d) => edit(d, `${TEARDOWN}/references/writing.md`, (s) => s.replace('- Language notes\n', '- Language notes\n- Appendix\n')), /its contents list "Appendix", which is not a section/],
  ['a file people would install for nothing', (d) => write(d, 'plugin/CLAUDE.md', '@../AGENTS.md\n'), /plugin\/CLAUDE\.md: not a part of the plugin/],
  ['packages the plugin would install', (d) => cpSync(join(d, 'package.json'), join(d, 'plugin', 'package.json')), /plugin\/package\.json: not a part of the plugin/],
  ['a skill outside the folder people install', (d) => cpSync(join(d, TEARDOWN), join(d, 'skills', 'qw-web-teardown'), { recursive: true }), /^skills: belongs in plugin\//m],
  ['a subagent outside the folder people install', (d) => cpSync(join(d, 'plugin/agents/writer.md'), join(d, 'agents/writer.md')), /^agents: belongs in plugin\//m],
  ['a manifest outside the folder people install', (d) => cpSync(join(d, MANIFESTS[0]), join(d, '.claude-plugin/plugin.json')), /^\.claude-plugin\/plugin\.json: belongs in plugin\//m],
  ['a plugin without a README', (d) => rmSync(join(d, 'plugin/README.md')), /plugin\/README\.md: missing/],
  ['a plugin with another license', (d) => write(d, 'plugin/LICENSE', 'All rights reserved.\n'), /plugin\/LICENSE: must be a copy of LICENSE/],
  ['rules that do not reach Claude Code', (d) => write(d, '.claude/CLAUDE.md', 'See AGENTS.md.\n'), /\.claude\/CLAUDE\.md: must import the rules/],
  ['a missing pointer to the rules', (d) => rmSync(join(d, '.claude'), { recursive: true }), /\.claude\/CLAUDE\.md: must import the rules/],
  ['a tool that does not exist', (d) => edit(d, 'plugin/skills/qw-rising-sites/SKILL.md', (s) => `${s}\nCall \`get_site_data\`.\n`), /"get_site_data" is not a tool/],
  ['an unknown qw skill name in a skill file', (d) => edit(d, 'plugin/skills/qw-rising-sites/SKILL.md', (s) => `${s}\nHand off to \`qw-nonexistent\`.\n`), /"qw-nonexistent" is not a skill/],
  ['an old quietwinners skill name in a skill file', (d) => edit(d, 'plugin/skills/qw-rising-sites/SKILL.md', (s) => `${s}\nUse \`quietwinners-board\`.\n`), /"quietwinners-board" is not a skill/],
  ['a research agent with a tool its brief forbids (plugin prefix)', (d) => edit(d, 'plugin/agents/researcher.md', (s) => s.replace('tools: Read,', `tools: Read, ${PREFIX}save_teardown_report,`)), /forbids save_teardown_report, but the agent's tools include it/],
  ['a research agent with a tool its brief forbids (standalone prefix)', (d) => edit(d, 'plugin/agents/researcher.md', (s) => s.replace('tools: Read,', `tools: Read, ${SERVER_PREFIX}save_teardown_report,`)), /forbids save_teardown_report, but the agent's tools include it/],
  ['a research agent missing a plugin-prefixed tool its brief allows', (d) => edit(d, 'plugin/agents/researcher.md', (s) => s.replace(`, ${PREFIX}record_findings`, '')), /allows record_findings, but the agent's tools leave out mcp__plugin_quietwinners_quietwinners__record_findings/],
  ['a research agent missing a standalone-prefixed tool its brief allows', (d) => edit(d, 'plugin/agents/researcher.md', (s) => s.replace(`, ${SERVER_PREFIX}record_findings`, '')), /allows record_findings, but the agent's tools leave out mcp__quietwinners__record_findings/],
  ['a playbook-reviewer agent with a tool its brief forbids', (d) => edit(d, 'plugin/agents/playbook-reviewer.md', (s) => s.replace(`${PREFIX}verify_my_playbook`, `${PREFIX}verify_my_playbook, ${PREFIX}save_my_playbook`)), /forbids save_my_playbook, but the agent's tools include it/],
  ['a playbook-reviewer agent missing verify_my_playbook', (d) => edit(d, 'plugin/agents/playbook-reviewer.md', (s) => s.replace(`, ${SERVER_PREFIX}verify_my_playbook`, '')), /allows verify_my_playbook, but the agent's tools leave out mcp__quietwinners__verify_my_playbook/],
  ['an agent tool with an unknown MCP prefix', (d) => edit(d, 'plugin/agents/writer.md', (s) => s.replace(`${PREFIX}save_teardown_report`, 'mcp__other__save_teardown_report')), /"mcp__other__save_teardown_report" is not a known tool/],
  ['a stray commands folder inside the plugin', (d) => { cpSync(join(d, 'plugin/agents'), join(d, 'plugin/commands'), { recursive: true }); }, /plugin\/commands: not a part of the plugin/],
  ['an MCP address that differs from the contract', (d) => editJson(d, 'plugin/.mcp.json', (m) => { m.mcpServers.quietwinners.url = 'https://example.com/mcp'; }), /plugin\/\.mcp\.json: url must be/],
  ['a marketplace that points at the whole repository', (d) => editJson(d, '.claude-plugin/marketplace.json', (m) => { m.plugins[0].source = './'; }), /the plugin source must be "\.\/plugin"/],
  ['a Cursor marketplace that points at the whole repository', (d) => editJson(d, '.cursor-plugin/marketplace.json', (m) => { m.plugins[0].source = './'; }), /the plugin source must be "plugin"/],
  ['a plugin without a privacy policy link', (d) => editJson(d, 'plugin/.claude-plugin/plugin.json', (m) => { delete m.privacyPolicyUrl; }), /missing "privacyPolicyUrl"/],
  ['a marketplace without a description', (d) => editJson(d, '.claude-plugin/marketplace.json', (m) => { delete m.description; }), /needs "name", "owner\.name" and "description"/],
  ['a Cursor manifest with an author url', (d) => editJson(d, 'plugin/.cursor-plugin/plugin.json', (m) => { m.author.url = 'https://example.com'; }), /author takes only name and email, not "url"/],
  ['a Cursor manifest with a key Cursor does not accept', (d) => editJson(d, 'plugin/.cursor-plugin/plugin.json', (m) => { m.privacyPolicyUrl = 'https://example.com/privacy'; }), /Cursor does not accept the key "privacyPolicyUrl"/],
  ['a Cursor MCP address that differs from the contract', (d) => editJson(d, 'plugin/.cursor-plugin/plugin.json', (m) => { m.mcpServers.quietwinners.url = 'https://example.com/mcp'; }), /the quietwinners url must be/],
  ['a missing Cursor marketplace', (d) => rmSync(join(d, '.cursor-plugin', 'marketplace.json')), /\.cursor-plugin\/marketplace\.json: missing/],
  ['a Cursor marketplace with its description at the top level', (d) => editJson(d, '.cursor-plugin/marketplace.json', (m) => { m.description = m.metadata.description; delete m.metadata; }), /Cursor does not accept the key "description"/],
  ['a Cursor manifest for clones that lags behind', (d) => editJson(d, 'plugin/.cursor-plugin/plugin.json', (m) => { m.description = 'New.'; }), /^\.cursor-plugin\/plugin\.json: must say what plugin\/\.cursor-plugin\/plugin\.json says/m],
  ['a Cursor manifest for clones that looks for the skills at the root', (d) => editJson(d, '.cursor-plugin/plugin.json', (m) => { delete m.skills; }), /^\.cursor-plugin\/plugin\.json: must say what/m],
  ['plugin versions that differ', (d) => editJson(d, 'plugin/.cursor-plugin/plugin.json', (m) => { m.version = '9.9.9'; }), /version differs from plugin\/\.claude-plugin\/plugin\.json/],
]) {
  test(`the check rejects ${name}`, () => {
    const dir = copy();
    mutate(dir);
    const r = check(dir);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, pattern);
  });
}

test('the answer on where prices show is about the buyer, not about addresses that fail to open', () => {
  const failed = /\b404\b|\bURL\b|(?:^|\s)\/(?:pricing|plans)\b/;
  const method = read(ROOT, `${TEARDOWN}/references/pricing.md`).split('\n## pricing.visibility\n')[1].split('\n## ')[0];
  const line = (label) => method.split('\n').find((l) => l.startsWith(`- **${label}`)) ?? '';
  // Agents copy the example, so it carries no address, and the pitfalls say where a failed one belongs.
  assert.match(line('Example'), /statement: "/);
  assert.doesNotMatch(line('Example'), failed);
  assert.match(line('Pitfalls'), /did not open belong to the search, not to the answer/);

  // The writing rules show the same answer wrong and right.
  const rule = read(ROOT, `${TEARDOWN}/references/writing.md`).split('\n### 3. ')[1].split('\n### ')[0];
  const [, bad, good] = rule.match(/^- Bad: "(There is no public pricing page[^"]*)" Good: "([^"]*)"/m) ?? [];
  assert.match(bad ?? '', failed);
  assert.match(good ?? '', /price/);
  assert.doesNotMatch(good, failed);
});

test('the brief for the writer asks for a scorecard in every mode whose plan has scores', () => {
  const { presets } = JSON.parse(read(ROOT, 'contract/snapshots.json'));
  const brief = read(ROOT, `${TEARDOWN}/references/writer-brief.md`);
  const views = brief.split('\n').find((l) => l.startsWith('- Set `{views}` by `mode`'));
  const taken = brief.split('\n').find((l) => l.startsWith('- What goes in, by mode'));
  for (const [mode, { offered, closure }] of Object.entries(presets)) {
    if (!offered) continue;
    // Each list of views ends in the mode it is for
    const list = views.slice(0, views.indexOf(`for \`${mode}\``)).split('for `').at(-1);
    const scored = Object.keys(closure).some((id) => id.startsWith('scores.'));
    assert.equal(list.includes('`scorecard`'), scored, `${mode}: ${list}`);
  }
  assert.match(taken, /`full` adds.*`include_scorecard` `true` with `score_basis`/);
});

test('parameter names that look like tool names are allowed', () => {
  const dir = copy();
  edit(dir, 'plugin/skills/qw-rising-sites/SKILL.md', (s) => `${s}\nKeep \`plan_id\` and \`plan_token\` apart, and set \`search_scope\`.\n`);
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
});

test('answer values that look like tool names are allowed', () => {
  const dir = copy();
  edit(dir, `${TEARDOWN}/references/writing.md`, (s) => `${s}\nPick \`save_time\` or \`save_money\`.\n`);
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
});

test('the skill version must match the plugin version', () => {
  const dir = copy();
  const { version } = JSON.parse(readFileSync(join(dir, 'plugin/.claude-plugin/plugin.json'), 'utf8'));
  edit(dir, `${TEARDOWN}/SKILL.md`, (s) => s.replace(`\`${version}\``, '`99.0.0`'));
  const r = check(dir);
  assert.equal(r.status, 1, r.out);
  assert.ok(r.out.includes(`mentions version 99.0.0, but the plugin version is ${version}`), r.out);
  edit(dir, `${TEARDOWN}/SKILL.md`, (s) => s.replaceAll(`\`${version}\``, '`99.0.0`'));
  assert.ok(check(dir).out.includes(`must state the skill version ${version}`));
});

test('a reference file over its length target warns without failing', () => {
  const dir = copy();
  edit(dir, `${TEARDOWN}/references/pricing.md`, (s) => `${s}\n${'More detail. '.repeat(3000)}\n`);
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /warning: .*pricing\.md: about \d+ tokens, over the target of 5000/);
});

test('a method file without a section for one of its questions fails', () => {
  const dir = copy();
  const body = ['# Pricing', '', ...['plans', 'free_boundary', 'visibility', 'vs_rivals'].map((q) => `## pricing.${q}\n\nText.\n`)].join('\n');
  write(dir, `${TEARDOWN}/references/pricing.md`, body);
  const r = check(dir);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /pricing\.md: no section for pricing\.terms/);
});

test('a missing method file fails', () => {
  const dir = copy();
  rmSync(join(dir, TEARDOWN, 'references', 'pricing.md'));
  const r = check(dir);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /1 method file\(s\) missing: references\/pricing\.md/);
});

test('a question heading that does not belong to the method file fails', () => {
  const dir = copy();
  write(dir, `${TEARDOWN}/references/pricing.md`, '# Pricing\n\n## pricing.plan\n\nText.\n\n## traffic.visits\n\nText.\n');
  const r = check(dir);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /"## pricing\.plan" is not a question of the units that use this file/);
  assert.match(r.out, /"## traffic\.visits" is not a question of the units that use this file/);
});

test('shared rules may have second-level headings of their own', () => {
  const dir = copy();
  const sections = ['plans', 'free_boundary', 'visibility', 'terms', 'vs_rivals'].map((q) => `## pricing.${q}\n\nText.\n`);
  write(dir, `${TEARDOWN}/references/pricing.md`, ['# Pricing', '', '## Shared acceptance rules', '', 'Text.', '', '```', '## not.a_heading', '```', '', ...sections].join('\n'));
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /pricing\.md/);
});

test('a long file passes with its sections in its contents, and code that looks like a heading is not a section', () => {
  const dir = copy();
  const ids = ['plans', 'free_boundary', 'visibility', 'terms', 'vs_rivals'].map((q) => `pricing.${q}`);
  const body = (contents) => ['# Pricing', '', ...contents, '```', '## not a heading', '```', '', ...ids.map((id) => `## ${id}\n\n${'Text.\n'.repeat(25)}`)].join('\n');
  write(dir, `${TEARDOWN}/references/pricing.md`, body([]));
  assert.match(check(dir).out, /pricing\.md: 1\d\d lines without a "## Contents" list/);
  write(dir, `${TEARDOWN}/references/pricing.md`, body(['## Contents', '', ...ids.map((id, i) => (i ? `- ${id}` : `- ${id}: what each plan costs`)), '']));
  const r = check(dir);
  assert.equal(r.status, 0, r.out);
});

test('--strict fails while placeholders are left, and passes once they are filled', () => {
  const dir = copy();
  // Leave one placeholder whatever the state of the repository, so the first half tests something.
  edit(dir, 'plugin/agents/writer.md', (s) => `${s}\nTODO: one more line.\n`);
  const before = check(dir, '--strict');
  assert.equal(before.status, 1);
  assert.match(before.out, /placeholder\(s\) left/);
  // Fill every placeholder and write stub method files with every section.
  const reg = JSON.parse(read(dir, 'registry/registry.json'));
  const files = new Map();
  for (const [uid, unit] of Object.entries(reg.units)) {
    if (!unit.method) continue;
    const sections = Object.keys(reg.questions).filter((q) => q.startsWith(`${uid}.`)).map((q) => `## ${q}\n\nText.\n`);
    files.set(unit.method, [...(files.get(unit.method) ?? ['# Method', '']), ...sections]);
  }
  for (const [path, lines] of files) write(dir, `${TEARDOWN}/${path}`, lines.join('\n'));
  const fill = (s) => s.replace(/\bTODO\b[^\n]*/g, 'Written.');
  for (const path of [`${TEARDOWN}/SKILL.md`, 'plugin/skills/qw-rising-sites/SKILL.md', 'plugin/skills/qw-rising-sites/references/projects.md', 'plugin/skills/qw-save-playbook/SKILL.md', 'plugin/skills/qw-save-playbook/references/playbook-rubric.md', `${TEARDOWN}/references/worker-brief.md`, `${TEARDOWN}/references/writer-brief.md`, `${TEARDOWN}/references/writing.md`, 'plugin/agents/researcher.md', 'plugin/agents/writer.md']) {
    edit(dir, path, fill);
  }
  for (const path of MANIFESTS) editJson(dir, path, (m) => { m.description = 'Written.'; });
  editJson(dir, '.claude-plugin/marketplace.json', (m) => { m.description = 'Written.'; m.plugins[0].description = 'Written.'; });
  const r = check(dir, '--strict');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /no placeholders left/);
});

test('a released plugin version cannot carry other skills, and the versions agree', () => {
  const dir = copy();
  const git = (...args) => {
    const r = spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: ENV });
    assert.equal(r.status, 0, r.stderr);
  };
  const { version } = JSON.parse(read(dir, 'plugin/.claude-plugin/plugin.json'));
  git('init', '--quiet');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'one', '--no-verify');
  edit(dir, 'plugin/agents/writer.md', (s) => `${s}\nSay hello.\n`);
  assert.equal(check(dir).status, 0, 'a version that is not out yet may change');
  // Without a tag, the version on the default branch of the remote is the one people have: a reminder, not a refusal
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const reminded = check(dir);
  assert.equal(reminded.status, 0, reminded.out);
  assert.match(reminded.out, /warning: .*1 file\(s\) differ from version [\d.]+ on origin\/main \(plugin\/agents\/writer\.md\); raise the version/);
  git('checkout', '--quiet', '--', 'plugin/agents');
  assert.doesNotMatch(check(dir).out, /on origin\/main/);
  git('tag', `plugin-v${version}`);
  assert.equal(check(dir).status, 0);
  edit(dir, 'plugin/agents/writer.md', (s) => `${s}\nSay hello.\n`);
  const refused = check(dir);
  assert.equal(refused.status, 1);
  assert.match(refused.out, /1 file\(s\) changed since plugin-v[\d.]+ \(plugin\/agents\/writer\.md\); raise the version/);
  const next = version.replace(/\d+$/, (n) => String(Number(n) + 1));
  for (const path of MANIFESTS) editJson(dir, path, (m) => { m.version = next; });
  assert.match(check(dir).out, new RegExp(`skill_version must be the plugin version ${next}`));
  edit(dir, `${TEARDOWN}/SKILL.md`, (s) => s.replace(`\`skill_version\` \`${version}\``, `\`skill_version\` \`${next}\``));
  const bumped = check(dir);
  assert.ok(!/raise the version|skill_version must be/.test(bumped.out), bumped.out);
  editJson(dir, 'tools/index.json', (i) => { i.min_skill_version = '99.0.0'; });
  assert.match(check(dir).out, /min_skill_version 99\.0\.0 is newer than the plugin/);
});
