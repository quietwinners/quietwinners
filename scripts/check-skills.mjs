#!/usr/bin/env node
// Checks the skills and the plugin files:
// - each skill has SKILL.md with a name and a description, within its length limits;
// - every file a skill or reference links to exists;
// - every reference file is linked from its SKILL.md itself, and one over 100 lines opens with a
//   table of contents that names its sections;
// - every unit in the registry has its method file, with a section for each of its questions;
// - tool names mentioned in skills, briefs and agents exist;
// - each subagent's tool list matches its brief: the tools the brief allows are there and the
//   tools it forbids are not;
// - the plugin manifests agree with each other and point at the server in tools/index.json;
// - the plugin is whole in plugin/, the one folder of this repository people install: the marketplaces
//   point there, and none of its parts is left outside;
// - the rules for contributors reach Claude Code through .claude/CLAUDE.md.
// Wording that is still a TODO placeholder is reported, not failed, unless --strict is given.
// Every unit's method file must exist and give each of its questions a section.
// Usage: node scripts/check-skills.mjs [--strict] [--missing]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { TOOL_VERBS } from './lib/contract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STRICT = process.argv.includes('--strict');
const LIST_MISSING = process.argv.includes('--missing');

const LIMITS = { skillTokens: 5000, skillTokensWarn: 4500, description: 450, linesWithoutContents: 100 };
// Reference files have soft targets: going over only warns. Every research subagent reads the files
// it is given in full, so growth costs the user's quota on every teardown.
const REFERENCE_TARGETS = {
  default: 5000,
  'judgment.md': 7000,
  // These two also say what goes in the fields of save_teardown_report and record_findings, which the tools
  // themselves only name.
  'writing.md': 8700,
  'worker-brief.md': 5800,
  'playbook-rubric.md': 7000,
};
const PLUGIN = 'quietwinners';
const SKILLS_DIR = 'plugin/skills';
const TEARDOWN = 'plugin/skills/qw-web-teardown';
const PLAYBOOK = 'plugin/skills/qw-save-playbook';
const REQUIRED_SKILLS = [
  'qw-web-teardown',
  'qw-rising-sites',
  'qw-save-playbook',
  'qw-idea-positioning',
  'qw-mvp-ai-products',
  'qw-acquire-users',
  'qw-pricing-conversion',
  'qw-analytics-experiments',
  'qw-ops-compliance',
  'qw-playbooks',
];
const BACKGROUND_ONLY_SKILLS = new Set([
  'qw-idea-positioning',
  'qw-mvp-ai-products',
  'qw-acquire-users',
  'qw-pricing-conversion',
  'qw-analytics-experiments',
  'qw-ops-compliance',
]);
const AGENT_BRIEFS = {
  researcher: `${TEARDOWN}/references/worker-brief.md`,
  writer: `${TEARDOWN}/references/writer-brief.md`,
  'playbook-reviewer': `${PLAYBOOK}/references/reviewer-brief.md`,
};
const BUILT_IN_TOOLS = new Set(['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch']);

const errors = [];
const warnings = [];
const placeholders = new Map();
const fail = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const exists = (p) => existsSync(join(ROOT, p));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const index = JSON.parse(read('tools/index.json'));
const reg = JSON.parse(read('registry/registry.json'));
const TOOLS = new Set(index.tools);
const SERVER = index.server?.name;
const MCP_PLUGIN_PREFIX = `mcp__plugin_${PLUGIN}_${SERVER}__`;
const MCP_SERVER_PREFIX = `mcp__${SERVER}__`;
const MCP_PREFIXES = [MCP_PLUGIN_PREFIX, MCP_SERVER_PREFIX];
const TOOL_NAME = new RegExp(`^(${TOOL_VERBS.join('|')})(_[a-z]+)+$`);

// Names that look like tool names but are not: parameter and result fields (plan_id, plan_token),
// enum values (save_time) and registry ids. Descriptions are left out, so an old tool name that
// survives in some wording still counts as unknown.
const KNOWN_NAMES = new Set();
function collectSchemaNames(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach(collectSchemaNames);
  for (const k of Object.keys(node.properties ?? {})) KNOWN_NAMES.add(k);
  for (const v of Array.isArray(node.enum) ? node.enum : []) if (typeof v === 'string') KNOWN_NAMES.add(v);
  if (typeof node.const === 'string') KNOWN_NAMES.add(node.const);
  for (const v of Object.values(node)) if (v && typeof v === 'object') collectSchemaNames(v);
}
function collectRegistryNames(node) {
  if (typeof node === 'string') return KNOWN_NAMES.add(node);
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach(collectRegistryNames);
  for (const [k, v] of Object.entries(node)) {
    KNOWN_NAMES.add(k);
    collectRegistryNames(v);
  }
}
collectRegistryNames(reg);
if (exists('contract/tools.json')) {
  for (const t of JSON.parse(read('contract/tools.json')).tools) {
    collectSchemaNames(t.definition.inputSchema);
    collectSchemaNames(t.definition.outputSchema);
  }
}
if (exists('contract/answers.schema.json')) collectSchemaNames(JSON.parse(read('contract/answers.schema.json')));

// ---------------------------------------------------------------- helpers

// Strict single-line YAML front matter check: catches invalid lines and unquoted ": " in scalars
// that break strict YAML parsers (such as skills installers).
function frontmatter(text, where) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) {
    fail(`${where}: missing front matter`);
    return {};
  }
  const out = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim()) continue;
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) {
      fail(`${where}: front matter line is not valid YAML: "${line}"`);
      continue;
    }
    const key = kv[1];
    const raw = kv[2].trim();
    const quotedDouble = raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2;
    const quotedSingle = raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2;
    if ((raw.startsWith('"') && !quotedDouble) || (raw.startsWith("'") && !quotedSingle)) {
      fail(`${where}: front matter "${key}" has an unclosed quote`);
    } else if (quotedDouble && /(?:^|[^\\])"/.test(raw.slice(1, -1))) {
      fail(`${where}: front matter "${key}" has an unescaped quote inside double quotes`);
    } else if (quotedSingle && /(?:^|[^'])'(?:$|[^'])/.test(raw.slice(1, -1))) {
      fail(`${where}: front matter "${key}" has an unescaped quote inside single quotes`);
    } else if (!quotedDouble && !quotedSingle) {
      if (/:\s|:$/.test(raw)) {
        fail(`${where}: front matter "${key}" contains an unquoted colon that breaks YAML parsers`);
      }
      if (/(?:^|\s)#/.test(raw)) {
        fail(`${where}: front matter "${key}" contains an unquoted "#" comment marker that breaks YAML parsers`);
      }
      if ((key === 'name' || key === 'description') && /^[[\]{}>|*&!%@]/.test(raw)) {
        fail(`${where}: front matter "${key}" starts with a YAML indicator character and must be quoted`);
      }
    }
    out[key] = quotedDouble || quotedSingle ? raw.slice(1, -1) : raw;
  }
  return out;
}

function notePlaceholders(file, text) {
  const n = (text.match(/\bTODO\b/g) ?? []).length;
  if (n) placeholders.set(file, n);
}

// Rough token count for English Markdown: the larger of characters / 4 and words * 4 / 3.
const tokens = (text) => Math.ceil(Math.max(text.length / 4, (text.match(/\S+/g) ?? []).length * (4 / 3)));

function walk(dir, out = []) {
  if (!exists(dir)) return out;
  const entries = readdirSync(join(ROOT, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const d of entries) {
    const p = `${dir}/${d.name}`;
    if (d.isDirectory()) walk(p, out);
    else if (d.name.endsWith('.md')) out.push(p);
  }
  return out;
}

// Method files named in the registry, by path under the teardown skill.
const methodFiles = new Set(
  Object.values(reg.units)
    .filter((u) => u.method)
    .map((u) => normalize(`${TEARDOWN}/${u.method}`)),
);

// Links in Markdown files: [text](relative/path.md). External links, anchors and inline code are skipped.
function linkedFiles(file, text) {
  return [...text.replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => m[1].split('#')[0])
    .filter((target) => target && !/^[a-z]+:/i.test(target))
    .map((target) => normalize(join(dirname(file), target)));
}
function checkLinks(file, text) {
  for (const path of linkedFiles(file, text)) {
    if (exists(path)) continue;
    // A missing method file is reported once, with the others, below.
    if (!methodFiles.has(path)) fail(`${file}: links to ${path}, which does not exist`);
  }
}

// A long file is often read from the top only, so it opens with "## Contents": a list that names the
// other second-level headings, in order. An entry may say more after a colon.
function checkContents(file, text) {
  const lines = text.split('\n').length - 1;
  const [first, ...sections] = text.replace(/^```[\s\S]*?^```/gm, '').split(/^## /m).slice(1);
  if (!first?.startsWith('Contents\n')) {
    if (lines > LIMITS.linesWithoutContents) fail(`${file}: ${lines} lines without a "## Contents" list above its other sections (needed over ${LIMITS.linesWithoutContents})`);
    return;
  }
  const headings = sections.map((section) => section.split('\n')[0].trim());
  const entries = first.split('\n').slice(1).filter((line) => /^(- |\d+\. )/.test(line)).map((line) => line.replace(/^- /, '').trim());
  const wrong = headings.findIndex((heading, i) => entries[i] !== heading && !entries[i]?.startsWith(`${heading}: `));
  if (wrong !== -1 && entries[wrong]) fail(`${file}: its contents list "${entries[wrong]}" where the section is "${headings[wrong]}"`);
  else if (wrong !== -1) fail(`${file}: its contents leave out "${headings[wrong]}"`);
  else if (entries.length > headings.length) fail(`${file}: its contents list "${entries[headings.length]}", which is not a section`);
}

// Tool names in backticks must exist.
function checkToolNames(file, text) {
  for (const m of text.matchAll(/`([a-z_]+)`/g)) {
    if (TOOL_NAME.test(m[1]) && !TOOLS.has(m[1]) && !KNOWN_NAMES.has(m[1])) fail(`${file}: "${m[1]}" is not a tool`);
  }
}

// Skill names referenced in backticks (qw-* or quietwinners-*) must exist under plugin/skills/.
function checkSkillNames(file, text, knownSkills) {
  for (const m of text.matchAll(/`((?:quietwinners|qw)-[a-z0-9-]+)`/g)) {
    if (!knownSkills.has(m[1])) fail(`${file}: "${m[1]}" is not a skill`);
  }
}

// Tool names listed under a "## <heading>" in a brief.
// A brief either lists its tools and the ones it forbids, or names the few it needs "and nothing else".
function onlyTools(text) {
  const section = /^## Tools\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)?.[1];
  const named = section?.split('nothing else')[0];
  if (!section?.includes('nothing else')) return null;
  return new Set([...named.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]).filter((t) => TOOLS.has(t)));
}
function briefTools(text, heading) {
  const m = new RegExp(`^## ${heading}\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(text);
  return m ? [...m[1].matchAll(/^- `([a-z_]+)`/gm)].map((x) => x[1]) : [];
}

// ---------------------------------------------------------------- skills

const skillDirs = exists(SKILLS_DIR)
  ? readdirSync(join(ROOT, SKILLS_DIR), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
  : [];
const KNOWN_SKILLS = new Set(REQUIRED_SKILLS);
for (const required of REQUIRED_SKILLS) {
  if (!skillDirs.includes(required)) fail(`${SKILLS_DIR}/${required}: missing`);
}
for (const dir of skillDirs) {
  if (!KNOWN_SKILLS.has(dir)) fail(`${SKILLS_DIR}/${dir}: unexpected skill directory not listed in REQUIRED_SKILLS`);
}
for (const name of skillDirs) {
  const file = `${SKILLS_DIR}/${name}/SKILL.md`;
  if (!exists(file)) {
    fail(`${file}: missing`);
    continue;
  }
  const text = read(file);
  const fm = frontmatter(text, file);
  if (fm.name !== name) fail(`${file}: front matter name must be "${name}"`);
  if (!fm.description) fail(`${file}: front matter needs a description`);
  else if (!/^TODO\b/.test(fm.description) && fm.description.length > LIMITS.description) {
    fail(`${file}: description has ${fm.description.length} characters, over the limit of ${LIMITS.description}`);
  }
  // Agents with many skills installed show only the start of each description, some just 60 characters.
  if (fm.description && !/^(TODO\b|Use when )/.test(fm.description)) fail(`${file}: start the description with "Use when …", because agents cut off its end`);
  if (BACKGROUND_ONLY_SKILLS.has(name) && fm['user-invocable'] !== 'false') {
    fail(`${file}: topic advisor skill must set "user-invocable: false" so slash menus stay focused on the four core skills`);
  }
  if (!BACKGROUND_ONLY_SKILLS.has(name) && fm['user-invocable'] === 'false') {
    fail(`${file}: core skill must stay user-invocable`);
  }
  const t = tokens(text);
  if (t > LIMITS.skillTokens) fail(`${file}: about ${t} tokens, over the limit of ${LIMITS.skillTokens}`);
  else if (t > LIMITS.skillTokensWarn) warn(`${file}: about ${t} tokens, close to the limit of ${LIMITS.skillTokens}`);
}
// The teardown skill tells the agent which skill_version to send, so it must match the plugin version.
{
  const file = `${TEARDOWN}/SKILL.md`;
  const version = exists('plugin/.claude-plugin/plugin.json') ? JSON.parse(read('plugin/.claude-plugin/plugin.json')).version : undefined;
  if (exists(file) && version) {
    const text = read(file);
    const named = [...text.matchAll(/`(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)`/g)].map((m) => m[1]);
    if (!named.includes(version)) fail(`${file}: must state the skill version ${version}, the version in plugin/.claude-plugin/plugin.json`);
    for (const v of new Set(named)) if (v !== version) fail(`${file}: mentions version ${v}, but the plugin version is ${version}`);
  }
}
const skillFiles = walk(SKILLS_DIR);
for (const file of skillFiles) {
  const text = read(file);
  notePlaceholders(file, text);
  checkLinks(file, text);
  checkToolNames(file, text);
  checkSkillNames(file, text, KNOWN_SKILLS);
}

// ---------------------------------------------------------------- method files

const missingFiles = new Map();
const missingSections = new Map();
for (const [uid, unit] of Object.entries(reg.units)) {
  if (!unit.method) continue;
  const file = normalize(`${TEARDOWN}/${unit.method}`);
  if (!exists(file)) {
    missingFiles.set(file, [...(missingFiles.get(file) ?? []), uid]);
    continue;
  }
  const text = read(file);
  for (const qid of Object.keys(reg.questions).filter((q) => q.startsWith(`${uid}.`))) {
    if (!new RegExp(`^## ${qid.replace('.', '\\.')}\\s*$`, 'm').test(text)) missingSections.set(file, [...(missingSections.get(file) ?? []), qid]);
  }
}
if (missingFiles.size) {
  fail(`${missingFiles.size} method file(s) missing: ${[...missingFiles.keys()].map((f) => f.slice(TEARDOWN.length + 1)).join(', ')}`);
}
for (const [file, ids] of missingSections) fail(`${file}: no section for ${ids.join(', ')}`);
for (const skill of skillDirs) {
  const main = `${SKILLS_DIR}/${skill}/SKILL.md`;
  const linked = new Set(exists(main) ? linkedFiles(main, read(main)) : []);
  for (const file of walk(`${SKILLS_DIR}/${skill}/references`)) {
    const text = read(file);
    if (!linked.has(file)) fail(`${file}: not linked from ${main}; an agent may read only part of a file it reaches through another one`);
    checkContents(file, text);
    const name = file.slice(`${SKILLS_DIR}/${skill}/references/`.length);
    const target = REFERENCE_TARGETS[name] ?? REFERENCE_TARGETS.default;
    const t = tokens(text);
    if (t > target) warn(`${file}: about ${t} tokens, over the target of ${target}; trim it before adding more`);
  }
}

// A second-level heading shaped like a question id must name a question of a unit that uses the
// file, so a misspelt id cannot pass for a section. Other second-level headings (shared rules) are
// fine.
const questionsByFile = new Map();
for (const [uid, unit] of Object.entries(reg.units)) {
  if (!unit.method) continue;
  const file = normalize(`${TEARDOWN}/${unit.method}`);
  const ids = Object.keys(reg.questions).filter((q) => q.startsWith(`${uid}.`));
  questionsByFile.set(file, new Set([...(questionsByFile.get(file) ?? []), ...ids]));
}
for (const [file, ids] of questionsByFile) {
  if (!exists(file)) continue;
  const text = read(file).replace(/^```[\s\S]*?^```/gm, '');
  for (const m of text.matchAll(/^## ([a-z][a-z_]*\.[a-z][a-z_]*)\s*$/gm)) {
    if (!ids.has(m[1])) fail(`${file}: "## ${m[1]}" is not a question of the units that use this file`);
  }
}

// ---------------------------------------------------------------- agents

for (const [name, brief] of Object.entries(AGENT_BRIEFS)) {
  const file = `plugin/agents/${name}.md`;
  if (!exists(file)) {
    fail(`${file}: missing`);
    continue;
  }
  const text = read(file);
  notePlaceholders(file, text);
  checkToolNames(file, text);
  checkSkillNames(file, text, KNOWN_SKILLS);
  const fm = frontmatter(text, file);
  if (fm.name !== name) fail(`${file}: front matter name must be "${name}"`);
  if (!fm.description) fail(`${file}: front matter needs a description`);
  const listed = (fm.tools ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const pluginMcp = new Set();
  const serverMcp = new Set();
  for (const tool of listed) {
    if (BUILT_IN_TOOLS.has(tool)) continue;
    if (tool.startsWith(MCP_PLUGIN_PREFIX) && TOOLS.has(tool.slice(MCP_PLUGIN_PREFIX.length))) {
      pluginMcp.add(tool.slice(MCP_PLUGIN_PREFIX.length));
    } else if (tool.startsWith(MCP_SERVER_PREFIX) && TOOLS.has(tool.slice(MCP_SERVER_PREFIX.length))) {
      serverMcp.add(tool.slice(MCP_SERVER_PREFIX.length));
    } else {
      fail(`${file}: "${tool}" is not a known tool (Quiet Winners tools are written ${MCP_PREFIXES.map((p) => `${p}<tool>`).join(' or ')})`);
    }
  }
  if (!exists(brief)) {
    fail(`${brief}: missing`);
    continue;
  }
  const briefText = read(brief);
  const only = onlyTools(briefText);
  for (const t of only ?? briefTools(briefText, 'Tools you may use')) {
    if (!TOOLS.has(t)) continue;
    if (!pluginMcp.has(t)) fail(`${file}: ${brief} allows ${t}, but the agent's tools leave out ${MCP_PLUGIN_PREFIX}${t}`);
    if (!serverMcp.has(t)) fail(`${file}: ${brief} allows ${t}, but the agent's tools leave out ${MCP_SERVER_PREFIX}${t}`);
  }
  const forbidden = only
    ? [...new Set([...pluginMcp, ...serverMcp])].filter((t) => !only.has(t))
    : briefTools(briefText, 'Tools you must not use');
  for (const t of forbidden) {
    if (pluginMcp.has(t) || serverMcp.has(t)) fail(`${file}: ${brief} forbids ${t}, but the agent's tools include it`);
  }
}

// ---------------------------------------------------------------- plugin manifests

function json(file) {
  if (!exists(file)) {
    fail(`${file}: missing`);
    return null;
  }
  try {
    return JSON.parse(read(file));
  } catch (e) {
    fail(`${file}: not valid JSON (${e.message})`);
    return null;
  }
}
const plugin = json('plugin/.claude-plugin/plugin.json');
const market = json('.claude-plugin/marketplace.json');
const cursor = json('plugin/.cursor-plugin/plugin.json');
const cursorMarket = json('.cursor-plugin/marketplace.json');
const mcpConfig = json('plugin/.mcp.json');
const SEMVER = /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$/;
if (plugin) {
  if (plugin.name !== PLUGIN) fail(`plugin/.claude-plugin/plugin.json: name must be "${PLUGIN}"`);
  if (!SEMVER.test(plugin.version ?? '')) fail('plugin/.claude-plugin/plugin.json: version must be a semantic version');
  for (const k of ['description', 'author', 'license', 'privacyPolicyUrl']) if (!plugin[k]) fail(`plugin/.claude-plugin/plugin.json: missing "${k}"`);
  if (plugin.privacyPolicyUrl && !/^https:\/\//.test(plugin.privacyPolicyUrl)) fail('plugin/.claude-plugin/plugin.json: privacyPolicyUrl must be an https URL');
  if (plugin.termsOfServiceUrl && !/^https:\/\//.test(plugin.termsOfServiceUrl)) fail('plugin/.claude-plugin/plugin.json: termsOfServiceUrl must be an https URL');
  if (/^TODO\b/.test(plugin.description ?? '')) placeholders.set('plugin/.claude-plugin/plugin.json', 1);
}
// Claude Code keeps the copy of a plugin it has until the version changes, so once a version is out
// (tagged plugin-vX.Y.Z), what the plugin installs may only change together with that number.
// People install from the default branch, so without a tag a version there counts as out too, as a warning.
if (plugin && exists('.git')) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const git = (...args) => spawnSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', env });
  const changedSince = (ref) => git('diff', '--name-only', ref, '--', 'plugin').stdout.split('\n').filter(Boolean);
  const tag = `plugin-v${plugin.version}`;
  if (git('rev-parse', '--quiet', '--verify', `refs/tags/${tag}`).status === 0) {
    const changed = changedSince(tag);
    if (changed.length) fail(`plugin/.claude-plugin/plugin.json: ${changed.length} file(s) changed since ${tag} (${changed[0]}); raise the version, or installed plugins never get them`);
  } else {
    const published = git('show', 'origin/main:plugin/.claude-plugin/plugin.json');
    const changed = published.status === 0 && JSON.parse(published.stdout).version === plugin.version ? changedSince('origin/main') : [];
    if (changed.length) warn(`plugin/.claude-plugin/plugin.json: ${changed.length} file(s) differ from version ${plugin.version} on origin/main (${changed[0]}); raise the version, or installed plugins never get them`);
  }
}
// The skill tells the server its version, and the server says which one it still works with.
if (plugin) {
  const teardown = `${TEARDOWN}/SKILL.md`;
  if (exists(teardown) && !read(teardown).includes(`\`skill_version\` \`${plugin.version}\``)) fail(`${teardown}: skill_version must be the plugin version ${plugin.version}`);
  const [need, have] = [index.min_skill_version, plugin.version].map((v) => String(v).split('-')[0].split('.').map(Number));
  const at = need.findIndex((part, i) => part !== have[i]);
  if (at !== -1 && need[at] > have[at]) fail(`tools/index.json: min_skill_version ${index.min_skill_version} is newer than the plugin (${plugin.version})`);
}
if (market) {
  if (!market.name || !market.owner?.name || !market.description) fail('.claude-plugin/marketplace.json: needs "name", "owner.name" and "description"');
  const marketTodos = [market.description, ...(market.plugins ?? []).map((p) => p.description)].filter((d) => /^TODO\b/.test(d ?? '')).length;
  if (marketTodos) placeholders.set('.claude-plugin/marketplace.json', marketTodos);
  const entry = (market.plugins ?? []).find((p) => p.name === PLUGIN);
  if (!entry) fail(`.claude-plugin/marketplace.json: no plugin entry named "${PLUGIN}"`);
  else {
    if (entry.source !== './plugin') fail('.claude-plugin/marketplace.json: the plugin source must be "./plugin"');
    if (entry.version && plugin && entry.version !== plugin.version) fail('.claude-plugin/marketplace.json: version differs from plugin.json');
  }
}
// Cursor's manifest schemas allow no other keys, so an unknown key or an author url breaks the install.
const CURSOR_PLUGIN_KEYS = new Set(['name', 'displayName', 'description', 'version', 'author', 'homepage', 'repository', 'license', 'keywords', 'logo', 'publisher', 'category', 'tags', 'minClientVersions', 'rules', 'agents', 'skills', 'commands', 'hooks', 'mcpServers', 'variables']);
if (cursor) {
  if (cursor.name !== PLUGIN) fail(`plugin/.cursor-plugin/plugin.json: name must be "${PLUGIN}"`);
  if (plugin && cursor.version !== plugin.version) fail('plugin/.cursor-plugin/plugin.json: version differs from plugin/.claude-plugin/plugin.json');
  if (/^TODO\b/.test(cursor.description ?? '')) placeholders.set('plugin/.cursor-plugin/plugin.json', 1);
  for (const k of Object.keys(cursor)) if (!CURSOR_PLUGIN_KEYS.has(k)) fail(`plugin/.cursor-plugin/plugin.json: Cursor does not accept the key "${k}"`);
  for (const k of Object.keys(cursor.author ?? {})) if (!['name', 'email'].includes(k)) fail(`plugin/.cursor-plugin/plugin.json: author takes only name and email, not "${k}"`);
  if (cursor.logo && !exists(`plugin/${cursor.logo.replace(/^\.\//, '')}`)) fail(`plugin/.cursor-plugin/plugin.json: logo "${cursor.logo}" does not exist under plugin/`);
  // Cursor looks for mcp.json, not .mcp.json, so the server is written into the manifest itself.
  const server = cursor.mcpServers?.[SERVER];
  if (!server) fail(`plugin/.cursor-plugin/plugin.json: mcpServers must name the "${SERVER}" server`);
  else if (server.url !== index.server?.url) fail(`plugin/.cursor-plugin/plugin.json: the ${SERVER} url must be ${index.server?.url} (tools/index.json)`);
}
if (mcpConfig) {
  const server = mcpConfig.mcpServers?.[SERVER];
  if (!server) fail(`plugin/.mcp.json: no server named "${SERVER}"`);
  else {
    if (server.type !== 'http') fail('plugin/.mcp.json: the server type must be "http"');
    if (server.url !== index.server?.url) fail(`plugin/.mcp.json: url must be ${index.server?.url} (tools/index.json)`);
  }
}
if (cursorMarket) {
  for (const k of Object.keys(cursorMarket)) if (!['name', 'owner', 'metadata', 'plugins'].includes(k)) fail(`.cursor-plugin/marketplace.json: Cursor does not accept the key "${k}"`);
  if (!cursorMarket.name || !cursorMarket.owner?.name || !cursorMarket.metadata?.description) fail('.cursor-plugin/marketplace.json: needs "name", "owner.name" and "metadata.description"');
  const entry = (cursorMarket.plugins ?? []).find((p) => p.name === PLUGIN);
  if (!entry) fail(`.cursor-plugin/marketplace.json: no plugin entry named "${PLUGIN}"`);
  else if (entry.source !== 'plugin') fail('.cursor-plugin/marketplace.json: the plugin source must be "plugin"');
}
// In Cursor people clone the whole repository into the folder for local plugins, and Cursor reads the
// manifest at the root of the clone. So the one of the plugin is there too, plus where its parts are.
const cloned = json('.cursor-plugin/plugin.json');
const PARTS_FROM_ROOT = {
  skills: './plugin/skills/',
  agents: './plugin/agents/',
  ...(cursor?.logo ? { logo: `./plugin/${cursor.logo.replace(/^\.\//, '')}` } : {}),
};
if (cursor && cloned && !isDeepStrictEqual(cloned, { ...cursor, ...PARTS_FROM_ROOT })) {
  fail(`.cursor-plugin/plugin.json: must say what plugin/.cursor-plugin/plugin.json says, plus ${JSON.stringify(PARTS_FROM_ROOT)}`);
}
if (!/^https:\/\//.test(index.server?.url ?? '')) fail('tools/index.json: server.url must be an https URL');

// ---------------------------------------------------------------- the folder of the plugin

// Installing the plugin copies all of plugin/ and nothing else. What is missing there reaches nobody, and
// what does not belong there reaches everybody: with a lockfile in it, Claude Code would install packages.
const PLUGIN_PARTS = ['.claude-plugin', '.cursor-plugin', '.mcp.json', 'LICENSE', 'README.md', 'agents', 'assets', 'skills'];
for (const name of ['README.md', 'LICENSE']) if (!exists(`plugin/${name}`)) fail(`plugin/${name}: missing`);
for (const name of exists('plugin') ? readdirSync(join(ROOT, 'plugin')) : []) {
  if (!PLUGIN_PARTS.includes(name) && name !== '.DS_Store') fail(`plugin/${name}: not a part of the plugin, so it stays out of the folder people install`);
}
for (const part of ['skills', 'agents', '.mcp.json', '.claude-plugin/plugin.json']) {
  if (exists(part) && (statSync(join(ROOT, part)).isFile() || walk(part).length)) fail(`${part}: belongs in plugin/, the one folder people install`);
}
if (exists('plugin/LICENSE') && read('plugin/LICENSE') !== read('LICENSE')) fail('plugin/LICENSE: must be a copy of LICENSE');
if (!exists('.claude/CLAUDE.md') || !/^@\.\.\/AGENTS\.md$/m.test(read('.claude/CLAUDE.md'))) fail('.claude/CLAUDE.md: must import the rules with the line @../AGENTS.md');

// ---------------------------------------------------------------- report

for (const w of warnings) console.log(`warning: ${w}`);
const total = [...placeholders.values()].reduce((a, b) => a + b, 0);
if (total) {
  console.log(`Skill and plugin wording: ${total} placeholder(s) left in ${placeholders.size} file(s).`);
  if (LIST_MISSING) for (const [file, n] of placeholders) console.log(`  ${relative(ROOT, join(ROOT, file))}: ${n}`);
  if (STRICT) fail(`${total} placeholder(s) left in skills and plugin files`);
} else {
  console.log('Skill and plugin wording: no placeholders left.');
}
if (errors.length) {
  for (const e of errors) console.error(e);
  console.error(`Skill check failed: ${errors.length} problem(s).`);
  process.exit(1);
}
console.log(`Skill check passed: ${skillDirs.length} skills, ${Object.keys(AGENT_BRIEFS).length} agents.`);
