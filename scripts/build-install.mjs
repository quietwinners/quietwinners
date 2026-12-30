// Builds the install guides in install/ from install/hosts.json, so every guide has the same layout
// and takes the server address, plugin name and repository from the files the plugin itself uses.
// Commands and settings in hosts.json write {{name}} for these values:
//   server_name, server_url  from tools/index.json
//   plugin, version, repo_url  from plugin/.claude-plugin/plugin.json (repo is the owner/name part of repo_url)
//   marketplace  from .claude-plugin/marketplace.json
//   server_config_base64  the server's {"url": ...} config, base64-encoded for one-click install links
// Usage: node scripts/build-install.mjs [--check]
//   --check  fail if a guide is missing or out of date, instead of writing it
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const json = (path) => JSON.parse(read(path));

const problems = [];
const fail = (message) => problems.push(message);

const index = json('tools/index.json');
const plugin = json('plugin/.claude-plugin/plugin.json');
const market = json('.claude-plugin/marketplace.json');
const repoMatch = /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(plugin.repository ?? '');
if (!repoMatch) fail('plugin/.claude-plugin/plugin.json: repository must be a GitHub URL');
const VALUES = {
  server_name: index.server?.name,
  server_url: index.server?.url,
  plugin: plugin.name,
  version: plugin.version,
  repo_url: plugin.repository,
  repo: repoMatch?.[1],
  marketplace: market.name,
  server_config_base64: encodeURIComponent(Buffer.from(JSON.stringify({ url: index.server?.url })).toString('base64')),
};

const data = json('install/hosts.json');
const labels = data.labels ?? {};
const PARTS = Object.keys(labels.parts ?? {});
// Scheduled prompts call one tool. Until servers list it, the guides leave them out.
const schedulable = index.tools.includes(data.scheduled_tasks_need);
const SECTIONS = ['install', 'sign_in', 'update', 'remove'];
const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

// Replaces {{name}} with its value; an unknown name is a problem, not an empty string.
function fill(text, where) {
  const out = text.replace(/\{\{([a-z0-9_]+)\}\}/g, (whole, name) => {
    if (!(name in VALUES) || VALUES[name] === undefined) {
      fail(`${where}: unknown value {{${name}}}`);
      return whole;
    }
    return VALUES[name];
  });
  // Anything still written as {{...}} was never a value name, so it would reach the reader as is.
  if (/\{\{.*?\}\}/.test(out) && !problems.some((p) => p.startsWith(where))) fail(`${where}: "${/\{\{.*?\}\}/.exec(out)[0]}" is not a value name`);
  return out;
}

// One step: a sentence, then a code block when the step has one.
function step(item, where) {
  if (!item.text) fail(`${where}: a step needs "text"`);
  const out = [fill(item.text ?? '', where)];
  if (item.code !== undefined) {
    if (!Array.isArray(item.code) || !item.code.length || !item.lang) fail(`${where}: "code" must be a non-empty list of lines and needs "lang"`);
    else out.push('', `\`\`\`${item.lang}`, ...item.code.map((line) => fill(line, where)), '```');
  }
  return out.join('\n');
}

function guide(host) {
  const where = `install/hosts.json: ${host.id}`;
  const lines = [`# ${host.name}`, '', `<!-- ${labels.generated} -->`, '', fill(host.summary ?? '', where), ''];
  lines.push(`## ${labels.gets}`, '');
  for (const part of host.gets ?? []) lines.push(`- ${labels.parts[part]}`);
  lines.push('');
  if (host.requirements?.length) {
    lines.push(`## ${labels.requirements}`, '');
    for (const r of host.requirements) lines.push(`- ${fill(r, where)}`);
    lines.push('');
  }
  for (const section of SECTIONS) {
    const items = host[section] ?? [];
    if (!items.length) continue;
    lines.push(`## ${labels[section]}`, '');
    // Install steps marked "more" (older versions, local checkouts, tools only) follow the main way under their own heading.
    const main = items.map((item, i) => [item, i]).filter(([item]) => !item.more);
    const more = items.map((item, i) => [item, i]).filter(([item]) => item.more);
    main.forEach(([item, i]) => lines.push(step(item, `${where} ${section}[${i}]`), ''));
    if (more.length) {
      lines.push(`### ${labels.install_more}`, '');
      more.forEach(([item, i]) => lines.push(step(item, `${where} ${section}[${i}]`), ''));
    }
  }
  lines.push(`## ${labels.try}`, '', fill(host.try ?? labels.try_text, where), '');
  if (host.scheduled_tasks?.length && schedulable) {
    lines.push(`## ${labels.scheduled_tasks}`, '');
    host.scheduled_tasks.forEach((item, i) => lines.push(step(item, `${where} scheduled_tasks[${i}]`), ''));
  }
  // The self-hosted server: steps when the agent can start it, otherwise one sentence saying why not.
  lines.push(`## ${labels.self_hosted}`, '');
  if (typeof host.self_hosted === 'string') {
    lines.push(fill(host.self_hosted, `${where} self_hosted`), '');
  } else {
    lines.push(fill(labels.self_hosted_intro, `${where} self_hosted`), '');
    const items = host.self_hosted ?? [];
    if (items.length) items.forEach((item, i) => lines.push(step(item, `${where} self_hosted[${i}]`), ''));
    else lines.push(fill(labels.self_hosted_fallback, `${where} self_hosted`), '');
    lines.push(fill(labels.self_hosted_try, `${where} self_hosted`), '');
  }
  if (host.notes?.length) {
    lines.push(`## ${labels.notes}`, '');
    for (const note of host.notes) lines.push(`- ${fill(note, where)}`);
    lines.push('');
  }
  lines.push(`## ${labels.docs}`, '');
  for (const d of host.docs ?? []) lines.push(`- [${d.title}](${d.url})`);
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

function overview(hosts) {
  const lines = [`# ${labels.index_title}`, '', `<!-- ${labels.generated} -->`, '', fill(labels.index_intro, 'install/hosts.json: labels'), ''];
  for (const [tier, title] of Object.entries(labels.tiers)) {
    const group = hosts.filter((h) => String(h.tier) === tier);
    if (!group.length) continue;
    lines.push(`## ${title}`, '', `| ${labels.host} | ${labels.gets} |`, '| --- | --- |');
    for (const h of group) lines.push(`| [${h.name}](${h.id}.md) | ${(h.gets ?? []).map((p) => labels.short[p]).join(', ')} |`);
    lines.push('');
  }
  lines.push(`## ${labels.manual_title}`, '', labels.manual_intro, '', '```json', JSON.stringify({ mcpServers: { quietwinners: { type: 'http', url: VALUES.server_url } } }, null, 2), '```', '', labels.manual_limit, '');
  return `${lines.join('\n').trimEnd()}\n`;
}

// ---------------------------------------------------------------- checks on the data

for (const key of ['generated', 'gets', 'requirements', 'install', 'install_more', 'sign_in', 'update', 'remove', 'try', 'try_text', 'scheduled_tasks', 'self_hosted', 'self_hosted_intro', 'self_hosted_fallback', 'self_hosted_try', 'notes', 'docs', 'index_title', 'index_intro', 'manual_title', 'manual_intro', 'manual_limit', 'host']) {
  if (typeof labels[key] !== 'string' || !labels[key]) fail(`install/hosts.json: labels.${key} is missing`);
}
for (const key of ['parts', 'short', 'tiers']) if (typeof labels[key] !== 'object') fail(`install/hosts.json: labels.${key} is missing`);
for (const part of PARTS) if (!labels.short?.[part]) fail(`install/hosts.json: labels.short.${part} is missing`);
const hosts = data.hosts ?? [];
const seen = new Set();
for (const h of hosts) {
  const where = `install/hosts.json: ${h.id ?? '(no id)'}`;
  if (!ID.test(h.id ?? '')) fail(`${where}: id must be lowercase words joined by hyphens`);
  else if (seen.has(h.id)) fail(`${where}: id is used twice`);
  else seen.add(h.id);
  if (!h.name || !h.summary) fail(`${where}: needs "name" and "summary"`);
  if (!(String(h.tier) in (labels.tiers ?? {}))) fail(`${where}: tier must be one of ${Object.keys(labels.tiers ?? {}).join(', ')}`);
  if (!Array.isArray(h.gets) || !h.gets.length) fail(`${where}: "gets" must list what the user gets`);
  for (const part of h.gets ?? []) if (!PARTS.includes(part)) fail(`${where}: unknown part "${part}" in gets`);
  if (!h.install?.length) fail(`${where}: needs at least one install step`);
  // "more" moves a step under "Other ways to install"; the main way must come first.
  if (h.install?.[0]?.more) fail(`${where}: the first install step is the main way to install and cannot be marked "more"`);
  for (const [i, item] of (h.install ?? []).entries()) {
    if (item.more !== undefined && item.more !== true) fail(`${where} install[${i}]: "more" can only be true`);
  }
  for (const section of SECTIONS.filter((s) => s !== 'install')) {
    for (const [i, item] of (h[section] ?? []).entries()) if (item.more !== undefined) fail(`${where} ${section}[${i}]: only install steps can be marked "more"`);
  }
  if (!h.docs?.length) fail(`${where}: needs at least one link to the host's own documentation`);
  if (h.self_hosted !== undefined && typeof h.self_hosted !== 'string' && !Array.isArray(h.self_hosted)) {
    fail(`${where}: "self_hosted" must be a list of steps or one sentence`);
  }
  for (const d of h.docs ?? []) if (!d.title || !/^https:\/\//.test(d.url ?? '')) fail(`${where}: each docs entry needs a title and an https URL`);
}

// ---------------------------------------------------------------- write or check

const files = new Map(hosts.map((h) => [`install/${h.id}.md`, guide(h)]));
files.set('install/README.md', overview(hosts));
const expected = new Set(files.keys());
for (const name of readdirSync(join(ROOT, 'install'))) {
  const path = `install/${name}`;
  if (name.endsWith('.md') && !expected.has(path)) fail(`${path}: no host in install/hosts.json produces it; remove it`);
}
if (problems.length) {
  for (const p of problems) console.error(p);
  console.error(`Install guide check failed: ${problems.length} problem(s).`);
  process.exit(1);
}
let stale = 0;
for (const [path, text] of files) {
  const current = existsSync(join(ROOT, path)) ? read(path) : null;
  if (current === text) continue;
  if (CHECK) {
    console.error(`${path} is out of date; run npm run build`);
    stale += 1;
  } else {
    writeFileSync(join(ROOT, path), text);
    console.log(`Wrote ${path}.`);
  }
}
if (stale) process.exit(1);
console.log(CHECK ? `Install guides are up to date: ${hosts.length} hosts.` : `Install guides built: ${hosts.length} hosts.`);
