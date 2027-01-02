// Tests for the generated contract (answer schemas, closure snapshots, manifest) and for the
// scripts that copy it into other projects. Run with: node --test scripts/test/*.test.ts
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// These tests run inside git hooks too (the pre-commit hook runs npm run check). A hook exports
// GIT_DIR, GIT_INDEX_FILE and friends, and a git command that inherits them acts on the repository
// being committed instead of the temporary one a test made. Every child process gets them removed.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (prefix) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
};
function copyRepo() {
  const dir = temp('contract-test-');
  for (const part of ['tools', 'scripts', 'registry', 'contract', 'docs', 'package.json']) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  return dir;
}
const node = (dir, script, ...args) => spawnSync(process.execPath, [join(dir, 'scripts', script), ...args], { cwd: dir, encoding: 'utf8', env: ENV });
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const sha256 = (path) => `sha256:${createHash('sha256').update(readFileSync(path)).digest('hex')}`;
const out = (r) => `${r.stdout}\n${r.stderr}`;
const hasPython = spawnSync('python3', ['--version'], { env: ENV }).status === 0;

test('every question has an answer schema that follows its registry format', () => {
  const reg = json(join(ROOT, 'registry', 'registry.json'));
  const schema = json(join(ROOT, 'contract', 'answers.schema.json'));
  for (const [id, q] of Object.entries(reg.questions)) {
    const def = schema.$defs[id];
    assert.ok(def, `no schema for ${id}`);
    if (q.answer === 'enum') assert.deepEqual(def.enum, q.format.values, id);
    if (q.answer === 'list') assert.deepEqual(Object.keys(def.items.properties), Object.keys(q.format.item), id);
  }
  const refs = JSON.stringify(schema).match(/"\$ref":"[^"]+"/g) ?? [];
  for (const ref of refs) {
    const name = ref.slice('"$ref":"#/$defs/'.length, -1);
    assert.ok(schema.$defs[name], `dangling reference ${ref}`);
  }
});

const builtTools = () => Object.fromEntries(json(join(ROOT, 'contract', 'tools.json')).tools.map((t) => [t.definition.name, t.definition]));

test('reference ids take the documented forms and reject the near misses', () => {
  const defs = json(join(ROOT, 'tools', 'shared.json')).$defs;
  const figure = builtTools().save_teardown_report.inputSchema.properties.figures.items.properties;
  const evidenceId = new RegExp(defs.evidence_id.pattern);
  const localRef = new RegExp(defs.evidence_ref.pattern);
  for (const ok of ['e1', 'e12', 'e100']) assert.ok(evidenceId.test(ok), ok);
  for (const bad of ['e0', 'e012', 'e', 'E1', 'e1a']) assert.ok(!evidenceId.test(bad), bad);
  // A temporary ref in record_findings never looks like an evidence id, so a citation is never ambiguous.
  for (const ok of ['q1', 'E1', 'src_2', 'a']) assert.ok(localRef.test(ok), ok);
  for (const bad of ['e1', 'e12', 'ev1', '', 'x'.repeat(33)]) assert.ok(!localRef.test(bad), bad);
  for (const pattern of [figure.refs.items.pattern, figure.rows.items.properties.cells.items.properties.ref.pattern]) {
    const ref = new RegExp(pattern);
    for (const ok of ['e7', 'f:pricing-1', 'f:F_2', 'b:search.overview', 'b:search.overview.position']) assert.ok(ref.test(ok), ok);
    for (const bad of ['e0', 'f:', 'f:a.b', 'b:search', 'b:traffic-block.visits', 'b:search.overview.position.url', 'b:Search.overview', 'x12']) assert.ok(!ref.test(bad), bad);
    // Every finding id the server accepts can be cited as f:<id>.
    assert.ok(pattern.includes(`f:${defs.finding_id.pattern.slice(1, -1)}`), pattern);
  }
});

test('every data question, and every field of its answer, can be cited with b:', () => {
  const reg = json(join(ROOT, 'registry', 'registry.json'));
  const answers = json(join(ROOT, 'contract', 'answers.schema.json')).$defs;
  const ref = new RegExp(builtTools().save_teardown_report.inputSchema.properties.figures.items.properties.refs.items.pattern);
  let fields = 0;
  for (const [id, q] of Object.entries(reg.questions)) {
    if (!q.fetch_mode) continue;
    assert.ok(ref.test(`b:${id}`), id);
    const shape = answers[id].items ?? answers[id];
    for (const field of Object.keys(shape.properties ?? {})) {
      assert.ok(ref.test(`b:${id}.${field}`), `${id}.${field}`);
      fields += 1;
    }
  }
  assert.ok(fields > 40, `only ${fields} fields checked`);
});

test('sub-items carry a status, and revenue data points carry their own claim type', () => {
  const tools = builtTools();
  const status = tools.record_findings.inputSchema.properties.findings.items.properties.sub_items.items.properties.status;
  assert.deepEqual(status.enum, ['found', 'inferred', 'not_found']);
  assert.equal(status.default, 'found');
  assert.deepEqual(tools.get_site_research.outputSchema.properties.findings.items.properties.sub_items.items.properties.status.enum, status.enum);
  const points = json(join(ROOT, 'contract', 'answers.schema.json')).$defs['revenue_claims.points'];
  assert.deepEqual(points.items.properties.claim_type.enum, ['verified', 'self_reported', 'estimated']);
});

test('web addresses in answers and tool parameters start with http or https', () => {
  const answers = json(join(ROOT, 'contract', 'answers.schema.json')).$defs;
  const patterns = [answers['team.founders'].items.properties.url.pattern, json(join(ROOT, 'tools', 'shared.json')).$defs.url.pattern];
  for (const pattern of patterns) {
    const re = new RegExp(pattern);
    for (const ok of ['https://example.com', 'http://example.com/a?b=c']) assert.ok(re.test(ok), ok);
    for (const bad of ['N/A', 'example.com', 'https://', 'https://exa mple.com', 'ftp://example.com']) assert.ok(!re.test(bad), bad);
  }
});

test('a tool that waits on a judgment can say that service is briefly down', () => {
  assert.ok(json(join(ROOT, 'tools', 'run_site_judgment.json')).errors.includes('SERVICE_UNAVAILABLE'));
  assert.equal(json(join(ROOT, 'tools', 'messages.json')).errors.SERVICE_UNAVAILABLE.retryable, true);
});

test('save_teardown_report can refuse a plan that was never accepted and say its status', () => {
  const tool = json(join(ROOT, 'tools', 'save_teardown_report.json'));
  assert.ok(tool.errors.includes('PLAN_CLOSED'), 'save_teardown_report does not list PLAN_CLOSED');
  assert.ok(json(join(ROOT, 'tools', 'messages.json')).errors.PLAN_CLOSED.data.plan_status, 'PLAN_CLOSED does not carry plan_status');
});

test('get_teardown_report reads a long chapter in parts and marks quotes cut short', () => {
  const tool = builtTools().get_teardown_report;
  assert.equal(tool.inputSchema.properties.cursor.maxLength, 512);
  assert.ok(!tool.inputSchema.required.includes('cursor'), 'cursor must stay optional');
  const chapter = tool.outputSchema.properties.chapter;
  assert.ok(chapter.required.includes('part'));
  assert.deepEqual(chapter.properties.part.required, ['index', 'total']);
  assert.equal(chapter.properties.next_cursor.type, 'string');
  assert.ok(!chapter.required.includes('next_cursor'), 'the last part has no next_cursor');
  const evidence = chapter.properties.evidence.items;
  for (const field of ['quote_truncated', 'quote_length']) {
    assert.ok(field in evidence.properties, `evidence has no ${field}`);
    assert.ok(!evidence.required.includes(field), `${field} appears only when a quote is cut`);
  }
});

test('the tool reference writes a count of one in the singular', () => {
  const reference = readFileSync(join(ROOT, 'docs', 'tools.md'), 'utf8');
  assert.doesNotMatch(reference, /\b1 (items|characters)\b/);
  assert.match(reference, /at least 1 item;/);
});

test('every tool can answer with the general internal error', () => {
  const index = json(join(ROOT, 'tools', 'index.json'));
  for (const name of index.tools) {
    const tool = json(join(ROOT, 'tools', `${name}.json`));
    assert.ok((tool.errors ?? []).includes('INTERNAL_ERROR'), `${name} does not list INTERNAL_ERROR`);
  }
  assert.equal(json(join(ROOT, 'tools', 'messages.json')).errors.INTERNAL_ERROR.retryable, true);
});

test('leaderboard issues are data months, related_brief is optional, and the playbook and project tools are defined', () => {
  const tools = builtTools();
  assert.match(tools.search_leaderboard.inputSchema.properties.issue.description, /data month/i);
  assert.doesNotMatch(tools.search_leaderboard.inputSchema.properties.issue.description, /publication month/i);

  const researchOut = tools.get_site_research.outputSchema;
  assert.ok('related_brief' in researchOut.properties, 'get_site_research has optional related_brief');
  assert.ok(!researchOut.required.includes('related_brief'), 'related_brief must stay optional');

  assert.equal(tools.search_playbooks.annotations.readOnlyHint, true);
  assert.equal(tools.get_playbook.annotations.readOnlyHint, true);
  assert.equal(tools.get_my_projects.annotations.readOnlyHint, true);
  assert.equal(tools.save_my_project.annotations.readOnlyHint, false);
  assert.equal(tools.save_my_project.annotations.destructiveHint, true);

  const contract = json(join(ROOT, 'contract', 'tools.json'));
  assert.ok(contract.errors.some((e) => e.code === 'PROJECT_FROZEN'));
  for (const name of ['get_my_projects', 'save_my_project']) {
    const entry = contract.tools.find((t) => t.definition.name === name);
    assert.ok(entry.contract.errors.includes('SERVICE_UNAVAILABLE'), `${name} lists SERVICE_UNAVAILABLE`);
  }
});

test('the contract defines query_site_data, force_refresh_questions, and watch metadata on every question', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  const tools = builtTools();
  const byName = Object.fromEntries(contract.tools.map((t) => [t.definition.name, t]));

  // query_site_data
  assert.equal(byName.query_site_data.definition.annotations.readOnlyHint, false);
  assert.equal(byName.query_site_data.definition.annotations.destructiveHint, true);
  assert.equal(byName.query_site_data.definition.annotations.idempotentHint, false);
  assert.equal(byName.query_data_source.definition.annotations.idempotentHint, false);
  assert.equal(byName.query_site_data.contract.spends_credits, true);
  assert.equal(byName.query_site_data.contract.slow, true);
  assert.deepEqual(tools.query_site_data.inputSchema.required, ['site', 'questions']);

  // plan_teardown force_refresh_questions & record_findings CHECK_SITE_RESEARCH hint
  assert.ok('force_refresh_questions' in tools.plan_teardown.inputSchema.properties);
  assert.ok(!tools.plan_teardown.inputSchema.required.includes('force_refresh_questions'));
  assert.ok(byName.record_findings.contract.hints.includes('CHECK_SITE_RESEARCH'));

  // Error codes of spending and token limits
  const errorCodes = new Set(contract.errors.map((e) => e.code));
  for (const code of ['INSUFFICIENT_SCOPE', 'PAT_DAILY_LIMIT_REACHED']) {
    assert.ok(errorCodes.has(code), `missing error code ${code}`);
  }

  // Registry watch metadata across all questions
  const reg = json(join(ROOT, 'registry', 'registry.json'));
  assert.equal(Object.keys(reg.questions).length, 107);
  for (const qid of ['pricing.plans', 'pricing.free_boundary', 'pricing.visibility', 'pricing.terms', 'pricing.vs_rivals']) {
    assert.equal(reg.questions[qid].watch_detect, 'host_ai_only', qid);
    assert.equal(reg.questions[qid].watch_pricing_basis, 'not_watchable', qid);
    assert.equal(reg.questions[qid].watch_max_frequency, null, qid);
  }
  for (const qid of ['traffic.visits', 'traffic.channels', 'traffic.geo_device', 'traffic.rivals']) {
    assert.equal(reg.questions[qid].watch_max_frequency, 'monthly', qid);
  }
  assert.equal(reg.questions['admission.alive'].watch_pricing_basis, 'free');
  assert.equal(reg.questions['search.clusters'].watch_pricing_basis, 'free');
});

test('teardown plans leave out backlinks and exact rankings, and team data has no join years', () => {
  const left = ['search.backlinks', 'search.rankings'];
  const reg = json(join(ROOT, 'registry', 'registry.json'));
  const snapshots = json(join(ROOT, 'contract', 'snapshots.json'));

  // No mode, shortcut or view collects either question, not even as background.
  const scopes = ['presets', 'capabilities', 'views'].flatMap((group) => Object.entries(snapshots[group]).map(([id, scope]) => [`${group}.${id}`, scope]));
  assert.ok(scopes.length > 10);
  for (const [id, scope] of scopes) {
    const text = JSON.stringify(scope);
    for (const q of left) assert.ok(!text.includes(q), `${id} still collects ${q}`);
  }

  // The research question reads them when they are already recorded, without requiring them.
  assert.ok(!reg.rules.some((r) => r.needs.some((n) => left.includes(n.split('@')[0]))));
  assert.deepEqual(reg.context.find((r) => r.when === 'acquisition.search_read@deep')?.uses, ['search.rankings@quick', 'search.backlinks@quick']);

  // They stay data questions that query_site_data can fetch on their own; query_data_source, which
  // works inside a plan, no longer offers one that would always be rejected.
  for (const q of left) assert.ok(['on_demand', 'auto_on_confirm'].includes(reg.questions[q].fetch_mode), q);
  const tools = builtTools();
  const queryable = tools.query_data_source.inputSchema.properties.question.enum;
  assert.ok(!queryable.includes('search.rankings'));
  for (const q of ['traffic.rivals', 'demand_terms.volume', 'social.mentions', 'social.founder_accounts', 'social.company_accounts', 'ads.libraries']) assert.ok(queryable.includes(q), q);
  assert.match(tools.query_site_data.description, /search\.backlinks/);
  assert.match(tools.query_site_data.description, /search\.rankings/);

  // Team distribution covers roles and locations only.
  assert.deepEqual(reg.questions['team_data.distribution'].format.item.kind.enum, ['role', 'location']);
  assert.ok(!JSON.stringify(json(join(ROOT, 'contract', 'answers.schema.json'))).includes('join_year'));
});

test('save_teardown_report returns spent_credits, and the registry has no learn-growth or build-one preset', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  assert.equal(contract.interface_version, '1.0.0');
  assert.equal(contract.registry_version, '1.0.0');
  assert.equal(contract.tools.length, 25);

  const tools = builtTools();
  const savedSchema = tools.save_teardown_report.outputSchema.oneOf.find((v) => v.properties?.status?.const === 'saved');
  assert.ok(savedSchema?.properties?.spent_credits, 'save_teardown_report saved variant must include spent_credits');
  assert.ok(savedSchema?.required?.includes('spent_credits'), 'save_teardown_report saved variant must require spent_credits');

  const reg = json(join(ROOT, 'registry', 'registry.json'));
  const snap = json(join(ROOT, 'contract', 'snapshots.json'));
  assert.equal(reg.presets['learn-growth'], undefined);
  assert.equal(reg.presets['build-one'], undefined);
  assert.equal(snap.presets['learn-growth'], undefined);
  assert.equal(snap.presets['build-one'], undefined);
  assert.ok(reg.presets['due-diligence'], 'due-diligence preset must remain');
  assert.equal(snap.presets['due-diligence'].offered, false);
});

test('plan_teardown offers a quick look and the full teardown, and the scopes that are switched off stay in the registry', () => {
  const snap = json(join(ROOT, 'contract', 'snapshots.json'));
  const off = Object.keys(snap.presets).filter((id) => !snap.presets[id].offered);
  assert.deepEqual(off.sort(), ['due-diligence', 'find-a-direction']);
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  const { definition } = contract.tools.find((t) => t.definition.name === 'plan_teardown');
  assert.deepEqual(definition.inputSchema.properties.mode.enum, ['quick', 'full']);
});

test('get_task_result can say that a queued task has not started', () => {
  const tool = json(join(ROOT, 'tools', 'get_task_result.json'));
  assert.deepEqual(tool.notices, ['TASK_NOT_STARTED']);
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  assert.match(JSON.stringify(contract.notices), /TASK_NOT_STARTED/);
  assert.match(builtTools().get_task_result.description, /TASK_NOT_STARTED/);
});

test('get_my_projects and save_my_project carry basic project fields only', () => {
  const tools = builtTools();
  const dropped = ['stage', 'markets', 'languages', 'budget_tier', 'channels', 'exclusions'];
  const saveProps = tools.save_my_project.inputSchema.properties;
  const projectProps = tools.get_my_projects.outputSchema.properties.projects.items.properties;
  for (const field of dropped) {
    assert.equal(field in saveProps, false, `save_my_project should drop ${field}`);
    assert.equal(field in projectProps, false, `get_my_projects project_record should drop ${field}`);
  }
  for (const field of ['name', 'my_domain', 'pitch', 'matrix_columns']) {
    assert.equal(field in saveProps, true, `save_my_project should keep ${field}`);
    assert.equal(field in projectProps, true, `get_my_projects project_record should keep ${field}`);
  }
});

test('tools that name official playbooks take the language of the user, and a new project is saved with all that is known', () => {
  const tools = builtTools();
  for (const name of ['save_my_playbook', 'update_my_playbook', 'get_my_playbooks', 'get_my_projects', 'save_my_project'])
    assert.ok('language' in tools[name].inputSchema.properties, `${name} must take language`);
  assert.match(tools.save_my_project.description, /Create one: `name`, without `project_id`, plus `my_domain` and a short `pitch`/);
  assert.match(tools.save_my_project.description, /neither ask for the rest nor make it up/);
  assert.match(tools.save_my_playbook.description, /Save only moves the official library lacks\..*neither suggest nor offer to copy those/);
  const official = tools.plan_teardown.outputSchema.properties.official_report;
  for (const field of ['data_age_days', 'monthly_visits']) {
    assert.ok(field in official.properties, `official_report must expose ${field}`);
    assert.ok(!official.required.includes(field), `${field} must stay optional`);
  }
});

test('creating, updating and verifying a private playbook are tools of their own, and save_my_playbook stays compact', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  assert.equal(contract.interface_version, '1.0.0');
  assert.equal(contract.registry_version, '1.0.0');
  assert.equal(contract.tools.length, 25);

  const tools = builtTools();
  const byName = Object.fromEntries(contract.tools.map((t) => [t.definition.name, t]));

  // Self-hosted servers get their own instructions that leave out the cloud-only tools
  const local = contract.server.local_instructions;
  assert.ok(typeof local === 'string' && local.length > 200, 'server.local_instructions must be written');
  for (const cloudOnly of ['search_leaderboard', 'get_teardown_report', 'buy_teardown_report', 'get_account_credits', 'lookup_site_traffic', 'send_feedback']) {
    assert.ok(!local.includes(`\`${cloudOnly}\``), `local instructions must not name ${cloudOnly}`);
  }
  // Hosted server instructions front-load scenario triggers, co-use, and coding boundary inside 512 chars, keep every hard rule inside 2,000 chars, and list the exact shipped skill names
  const hostedInstr = contract.server.instructions;
  const scenariosIdx = hostedInstr.indexOf('\n\nUse it for:');
  assert.ok(scenariosIdx > 0 && scenariosIdx <= 512, `lead pitch, value contrast, co-use, and coding boundary must finish by 512 chars, got ${scenariosIdx}`);
  const skillMapIdx = hostedInstr.indexOf('\n\nSkills and tool map');
  assert.ok(skillMapIdx > 0 && skillMapIdx <= 2000, `hard rules in server instructions must finish by 2000 chars, got ${skillMapIdx}`);
  const shippedSkills = readdirSync(join(ROOT, 'plugin', 'skills')).sort();
  const mentionedSkills = [...new Set(hostedInstr.match(/\bqw-[a-z0-9-]+\b/g) ?? [])].sort();
  assert.deepEqual(mentionedSkills, shippedSkills, 'server instructions skill map must match plugin/skills');
  assert.ok(!/quietwinners login/.test(JSON.stringify(contract)), 'the contract must not tell anyone to run quietwinners login');

  // Self-hosted wording: tools and next steps it offers have local text that never sends
  // the AI to a cloud-only tool, and failed automatic sources say why in the finished task
  const cloudOnlyNames = ['search_leaderboard', 'get_teardown_report', 'buy_teardown_report', 'get_account_credits', 'lookup_site_traffic', 'send_feedback'];
  const withLocal = contract.tools.filter((t) => t.contract.local_description).map((t) => t.definition.name).sort();
  assert.deepEqual(withLocal, ['confirm_teardown_plan', 'get_my_playbooks', 'get_my_projects', 'get_playbook', 'get_site_research', 'get_task_result', 'plan_teardown', 'prepare_evidence_upload', 'query_data_source', 'query_site_data', 'record_findings', 'run_site_judgment', 'save_my_playbook', 'save_my_project', 'search_playbooks', 'update_my_playbook', 'verify_my_playbook']);
  for (const name of withLocal) assert.ok(!cloudOnlyNames.includes(name), `${name} is not offered on a self-hosted server`);
  const localHints = contract.hints.filter((h) => h.local_message);
  assert.deepEqual(localHints.map((h) => h.code).sort(), ['ADD_CREDITS', 'ASK_ABOUT_UNFINISHED', 'CONFIRM_FREE_PLAN', 'QUERY_SUGGESTED_SOURCE', 'READ_PLAYBOOK', 'REPLAN', 'RUN_JUDGMENT', 'SHARE_LINK']);
  for (const text of [...contract.tools.map((t) => t.contract.local_description ?? ''), ...localHints.map((h) => h.local_message)]) {
    for (const cloudOnly of cloudOnlyNames) assert.ok(!text.includes(`\`${cloudOnly}\``), `local wording names ${cloudOnly}: ${text.slice(0, 60)}`);
  }
  assert.deepEqual(byName.confirm_teardown_plan.contract.background_result.properties.collected.items.properties.note, { type: 'string' });

  // Self-hosted parameter wording: each local parameter text belongs to a real parameter
  // and never sends the AI to a cloud-only tool
  const withLocalParams = contract.tools.filter((t) => t.contract.local_parameters).map((t) => t.definition.name).sort();
  assert.deepEqual(withLocalParams, ['confirm_teardown_plan', 'get_my_playbooks', 'get_my_projects', 'get_playbook', 'plan_teardown', 'query_data_source', 'query_site_data', 'record_findings', 'run_site_judgment', 'save_my_playbook', 'save_my_project', 'search_playbooks', 'update_my_playbook', 'verify_my_playbook']);
  // search_playbooks does not point a self-hosted client to the empty tag catalog
  assert.ok(!/discover live slugs/.test(byName.search_playbooks.contract.local_parameters.tags));
  for (const name of withLocalParams) {
    for (const [path, text] of Object.entries(byName[name].contract.local_parameters)) {
      assert.ok(typeof text === 'string' && text.length > 20, `${name} ${path}`);
      for (const cloudOnly of cloudOnlyNames) assert.ok(!text.includes(`\`${cloudOnly}\``), `${name} ${path} names ${cloudOnly}`);
    }
  }

  // A teardown by focus alone
  assert.equal('units' in tools.plan_teardown.inputSchema.properties, false);
  assert.equal('units' in tools.plan_teardown.outputSchema.properties.scope.properties, false);
  assert.deepEqual(tools.confirm_teardown_plan.inputSchema.properties.action.enum, [
    'confirm',
    'cancel',
    'raise_cap',
    'complete',
  ]);
  assert.ok(
    tools.confirm_teardown_plan.outputSchema.oneOf.some(
      (variant) => variant.properties?.status?.const === 'completed',
    ),
    'confirm_teardown_plan outputSchema must include completed variant',
  );
  assert.ok(byName.get_site_research.contract.hints.includes('COMPLETE_PLAN'));
  assert.equal(
    contract.hints.find((h) => h.code === 'COMPLETE_PLAN')?.tool,
    'confirm_teardown_plan',
  );

  // 1. get_my_playbooks (list, dedup, detail, audit + project_id, exact audit key set)
  assert.equal(byName.get_my_playbooks.definition.annotations.readOnlyHint, true);
  assert.equal(byName.get_my_playbooks.contract.spends_credits, false);
  for (const param of [
    'mode',
    'private_playbook_id',
    'project_id',
    'query',
    'tags',
    'custom_tags',
    'budget',
    'cadence',
    'team_size',
    'time_to_results',
    'include_archived',
    'include_superseded',
    'needs_official_check',
    'include_revisions',
    'include_related',
    'fields',
    'limit',
    'cursor',
  ]) {
    assert.ok(param in tools.get_my_playbooks.inputSchema.properties, `get_my_playbooks missing input ${param}`);
  }
  assert.deepEqual(tools.get_my_playbooks.inputSchema.properties.mode.enum, ['list', 'dedup', 'detail', 'audit']);
  assert.equal('phase' in tools.get_my_playbooks.inputSchema.properties, false);
  assert.equal('category' in tools.get_my_playbooks.inputSchema.properties, false);
  assert.deepEqual(tools.get_my_playbooks.inputSchema.properties.budget.enum, [
    'zero_budget',
    'low_budget',
    'high_budget',
  ]);
  assert.deepEqual(tools.get_my_playbooks.inputSchema.properties.cadence.enum, [
    'one_off',
    'monthly',
    'weekly',
    'daily',
  ]);
  assert.ok('playbook' in tools.get_my_playbooks.outputSchema.properties);
  assert.ok('playbooks' in tools.get_my_playbooks.outputSchema.properties);
  assert.ok('audit' in tools.get_my_playbooks.outputSchema.properties);
  assert.ok('next_cursor' in tools.get_my_playbooks.outputSchema.properties);
  assert.deepEqual(
    Object.keys(tools.get_my_playbooks.outputSchema.properties.audit.properties).sort(),
    [
      'align_candidate_ids',
      'archived_count',
      'has_cases_count',
      'idea_count',
      'issues',
      'ok',
      'proven_count',
      'relation_recheck_ids',
      'stale_ids',
      'superseded_count',
      'superseded_ids',
      'total_playbooks',
      'upstream_behind_ids',
      'upstream_withdrawn_ids',
    ],
  );
  assert.deepEqual(
    tools.get_my_playbooks.outputSchema.properties.limits.properties.max_playbooks.type,
    'integer',
  );

  // 2. save_my_playbook (create + note + my_notes, no patch)
  assert.equal(byName.save_my_playbook.definition.annotations.readOnlyHint, false);
  assert.equal(byName.save_my_playbook.definition.annotations.destructiveHint, false);
  assert.equal(byName.save_my_playbook.contract.spends_credits, false);
  assert.equal(byName.save_my_playbook.contract.caller, 'main');
  for (const param of [
    'action',
    'playbook_id',
    'private_playbook_id',
    'title',
    'custom_tags',
    'summary',
    'applies_to',
    'content',
    'my_notes',
    'allow_duplicate',
    'validate_only',
    'import_key',
  ]) {
    assert.ok(param in tools.save_my_playbook.inputSchema.properties, `save_my_playbook missing input ${param}`);
  }
  assert.deepEqual(tools.save_my_playbook.inputSchema.properties.action.enum, ['create', 'note']);
  for (const moved of ['patch', 'evolution_action', 'change_type', 'change_reason', 'source_playbook_id', 'base_version', 'archived', 'rollback_to_version']) {
    assert.equal(moved in tools.save_my_playbook.inputSchema.properties, false, `save_my_playbook should not expose ${moved}`);
    assert.equal(moved in tools.update_my_playbook.inputSchema.properties, true, `update_my_playbook missing ${moved}`);
  }
  // What a client loads before it can call one of these: what goes in each field is in the guide, not here.
  for (const [name, most] of [['save_my_playbook', 16000], ['update_my_playbook', 29000], ['verify_my_playbook', 19000]]) {
    const size = Buffer.byteLength(JSON.stringify({ name, description: tools[name].description, parameters: byName[name].contract.listed_input }));
    assert.ok(size < most, `${name} should stay compact (< ${most} bytes), got ${size}`);
  }
  assert.ok(!('body_markdown' in tools.save_my_playbook.inputSchema.properties), 'save_my_playbook uses structured content, not raw body_markdown');
  assert.deepEqual(tools.save_my_playbook.inputSchema.properties.content.required, [
    'entry_kind',
    'knowledge_status',
  ]);
  const contentProps = tools.save_my_playbook.inputSchema.properties.content.properties;
  // One scale for how far a playbook is proven, on every tool that takes or returns it.
  const statuses = ['idea', 'has_cases', 'proven', 'superseded'];
  for (const status of [
    contentProps.knowledge_status,
    tools.update_my_playbook.inputSchema.properties.patch.properties.knowledge_status,
    tools.verify_my_playbook.inputSchema.properties.patch.properties.knowledge_status,
    tools.search_playbooks.outputSchema.properties.playbooks.items.properties.knowledge_status,
  ]) {
    assert.deepEqual(status.enum, statuses);
  }
  assert.equal(/evidence_level/.test(JSON.stringify(contract)), false);
  assert.equal(tools.save_my_playbook.inputSchema.properties.validate_only.type, 'boolean');
  assert.deepEqual(tools.save_my_playbook.outputSchema.properties.status.enum, ['saved', 'pending_verification', 'note_saved', 'validated']);
  const validatedShape = tools.save_my_playbook.outputSchema.oneOf.find((v) => v.properties.status.const === 'validated');
  assert.deepEqual(validatedShape.properties.action.enum, ['create', 'note']);
  assert.ok(!validatedShape.required.includes('private_playbook_id'));
  const pendingShape = tools.save_my_playbook.outputSchema.oneOf.find((v) => v.properties.status.const === 'pending_verification');
  assert.ok(pendingShape, 'save_my_playbook must define pending_verification output variant');
  assert.equal('url' in pendingShape.properties, false, 'pending_verification must never expose url');
  assert.ok(pendingShape.required.includes('private_playbook_id'));
  const saveTool = contract.tools.find((t) => t.definition.name === 'save_my_playbook');
  for (const description of [tools.save_my_playbook.description, saveTool.contract.local_description]) {
    assert.match(description, /Ask the user once before saving, with one plain line for each playbook/);
    assert.match(description, /`pending_verification`, without a `url`: run `verify_my_playbook`/);
  }
  const savedShape = tools.save_my_playbook.outputSchema.oneOf.find((v) => v.properties.status.const === 'saved');
  assert.ok(savedShape.required.includes('url'));
  assert.ok('same_source_playbooks' in savedShape.properties);
  assert.ok('my_notes' in savedShape.properties);
  assert.equal('url' in validatedShape.properties, false);
  // verify_my_playbook, and pending_verification on update_my_playbook
  assert.equal(byName.verify_my_playbook.contract.caller, 'any');
  assert.equal(byName.verify_my_playbook.contract.slow, false);
  assert.equal(byName.verify_my_playbook.contract.spends_credits, false);
  assert.deepEqual(tools.verify_my_playbook.inputSchema.properties.action.enum, ['inspect', 'read_source', 'submit']);
  assert.deepEqual(tools.verify_my_playbook.outputSchema.properties.status.enum, [
    'fetching',
    'ready',
    'source_page',
    'needs_revision',
    'verified',
  ]);
  for (const noUrlStatus of ['fetching', 'ready', 'source_page', 'needs_revision']) {
    const v = tools.verify_my_playbook.outputSchema.oneOf.find((s) => s.properties.status.const === noUrlStatus);
    assert.ok(v, `verify_my_playbook missing ${noUrlStatus} variant`);
    assert.equal('url' in v.properties, false, `verify_my_playbook ${noUrlStatus} must not expose url`);
  }
  const verifiedVariant = tools.verify_my_playbook.outputSchema.oneOf.find((s) => s.properties.status.const === 'verified');
  assert.ok(verifiedVariant.required.includes('url'));
  const updatePending = tools.update_my_playbook.outputSchema.oneOf.find((s) => s.properties.status.const === 'pending_verification');
  assert.ok(updatePending, 'update_my_playbook must define pending_verification variant');
  assert.equal('url' in updatePending.properties, false, 'update_my_playbook pending_verification must not expose url');
  const updateSaved = tools.update_my_playbook.outputSchema.oneOf.find((s) => s.properties.status.const === 'saved');
  assert.equal(updateSaved.required.includes('url'), false, 'update_my_playbook saved variant keeps url optional when unverified');
  assert.equal(contract.hints.find((h) => h.code === 'VERIFY_PLAYBOOK')?.tool, 'verify_my_playbook');
  assert.ok(byName.save_my_playbook.contract.hints.includes('VERIFY_PLAYBOOK'));
  assert.ok(byName.update_my_playbook.contract.hints.includes('VERIFY_PLAYBOOK'));
  assert.ok(byName.get_my_playbooks.contract.hints.includes('VERIFY_PLAYBOOK'));
  // Install guides disclose automatic post-save verification using user AI quota
  const installClaude = readFileSync(join(ROOT, 'install', 'claude-code.md'), 'utf8');
  assert.match(installClaude, /automatically check saved playbooks against their original sources using your AI's own quota/i);
  // Fields the input schema leaves out
  assert.equal('excerpt' in contentProps.sources.items.properties, false);
  assert.equal('checks' in contentProps.how_to.properties, false);
  assert.equal('cost_note' in contentProps.at_a_glance.properties, false);
  assert.equal('first_test' in contentProps, false);
  assert.equal('my_runs' in contentProps, false);
  // And the ones it takes
  assert.ok('quotes' in contentProps.proof.items.properties);
  assert.ok('when' in contentProps.proof.items.properties);
  assert.ok('caveat' in contentProps.proof.items.properties);
  assert.ok('why_it_works_quotes' in contentProps);
  assert.ok('quotes' in contentProps.comparison_table.properties);
  assert.deepEqual(Object.keys(contentProps.objections.items.properties), ['by', 'says', 'quotes']);
  assert.ok('id' in contentProps.how_to.properties.steps.items.properties);
  assert.equal('primary_phase' in contentProps, false);
  assert.equal('secondary_phases' in contentProps, false);
  assert.equal('categories' in contentProps, false);
  assert.equal(contentProps.tags.type, 'array');
  assert.equal(contentProps.tags.maxItems, 3);
  const rubric = readFileSync(
    join(ROOT, 'plugin', 'skills', 'qw-save-playbook', 'references', 'playbook-rubric.md'),
    'utf8',
  );
  for (const [field, cutoff] of [
    ['budget', /1,000 USD/],
    ['team_size', /2 to 5/],
    ['time_to_results', /2 weeks to 3 months/],
  ]) {
    assert.match(contentProps.conditions.description, cutoff, field);
    assert.match(rubric.split('\n').find((line) => line.startsWith(`| \`${field}\` |`)), cutoff, field);
  }
  assert.deepEqual(contentProps.conditions.properties.budget.enum, [
    'zero_budget',
    'low_budget',
    'high_budget',
    null,
  ]);
  assert.equal(contentProps.flow.type, 'array');
  assert.equal(contentProps.comparison_table.properties.columns.type, 'array');
  assert.equal(contentProps.how_to.additionalProperties, false);
  assert.equal(contentProps.how_to.properties.steps.items.properties.title.type, 'string');
  assert.deepEqual(contentProps.how_to.properties.steps.items.properties.caution.type, ['string', 'null']);
  assert.equal(contentProps.how_to.properties.steps.items.properties.examples.items.properties.label.type, 'string');
  for (const gone of ['thesis', 'watch_outs']) assert.equal(gone in contentProps, false, gone);
  assert.equal('examples' in contentProps.how_to.properties, false);
  assert.deepEqual(contentProps.at_a_glance.required, ['best_for']);
  assert.deepEqual(contentProps.claim_verdict.properties.exceptions.type, ['string', 'null']);
  assert.equal('time_note' in contentProps.at_a_glance.properties, false);
  assert.ok(contentProps.sources.items.properties.origin.enum.includes('official_doc'));
  assert.deepEqual(contentProps.proof.items.properties.outcome.enum, ['positive', 'mixed', 'cautionary', 'reference']);

  // 2b. update_my_playbook (evolve, fork, rollback, archive + patch + my_notes)
  assert.equal(byName.update_my_playbook.definition.annotations.readOnlyHint, false);
  assert.equal(byName.update_my_playbook.definition.annotations.destructiveHint, false);
  assert.equal(byName.update_my_playbook.contract.spends_credits, false);
  assert.equal(byName.update_my_playbook.contract.caller, 'main');
  assert.deepEqual(tools.update_my_playbook.inputSchema.properties.action.enum, ['evolve', 'fork', 'rollback', 'archive', 'mark_official_checked']);
  // Comparing with the official library: list what was never compared, then record it all in one call.
  assert.equal(tools.get_my_playbooks.inputSchema.properties.needs_official_check.default, false);
  assert.equal(tools.update_my_playbook.inputSchema.properties.private_playbook_ids.maxItems, tools.get_my_playbooks.inputSchema.properties.limit.maximum);
  const updateChecked = tools.update_my_playbook.outputSchema.oneOf.find((s) => s.properties.status.const === 'checked');
  assert.deepEqual(updateChecked.required.filter((key) => key !== 'status'), ['storage', 'private_playbook_ids']);
  assert.equal(contract.hints.find((h) => h.code === 'ALIGN_WITH_OFFICIAL')?.tool, 'get_my_playbooks');
  for (const name of ['get_my_playbooks', 'search_playbooks', 'save_my_playbook']) {
    assert.ok(byName[name].contract.hints.includes('ALIGN_WITH_OFFICIAL'), `${name} can carry ALIGN_WITH_OFFICIAL`);
  }
  const patchProps = tools.update_my_playbook.inputSchema.properties.patch.properties;
  assert.equal(patchProps.append_proof.items.properties.outcome.type, 'string');
  assert.deepEqual(patchProps.set_claim_verdict.type, ['object', 'null']);
  for (const key of [
    'set_tags',
    'set_conditions',
    'set_at_a_glance',
    'set_why_it_works',
    'set_why_it_works_quotes',
    'set_flow',
    'set_proof',
    'set_comparison_table',
    'set_prerequisites',
    'set_steps',
    'set_claim_verdict',
    'set_objections',
    'set_related',
    'update_sources',
  ]) {
    assert.ok(key in patchProps, `patch missing ${key}`);
  }
  for (const droppedPatch of ['set_first_test', 'set_checks', 'append_checks', 'set_my_runs', 'append_my_runs']) {
    assert.equal(droppedPatch in patchProps, false, `patch should drop ${droppedPatch}`);
  }
  assert.equal('set_sources' in patchProps, false);
  assert.equal('url' in patchProps.update_sources.items.properties, false);
  assert.equal('set_history' in patchProps, false);
  assert.equal(tools.update_my_playbook.inputSchema.properties.patch.additionalProperties, false);
  assert.match(tools.save_my_playbook.description, /ask the user once before saving/i);

  // lookup_site_traffic redirect_target, DOMAIN_REDIRECTS notice, and LOOKUP_REDIRECT_TARGET hint
  const trafficDone = tools.lookup_site_traffic.outputSchema.oneOf[0].properties;
  assert.equal(trafficDone.redirect_target.type, 'string');
  assert.ok(byName.lookup_site_traffic.contract.notices.includes('DOMAIN_REDIRECTS'));
  assert.ok(byName.lookup_site_traffic.contract.hints.includes('LOOKUP_REDIRECT_TARGET'));

  // 3. search_playbooks, search_leaderboard & get_playbook (single + batch)
  assert.equal(tools.search_playbooks.outputSchema.properties.catalog_size.type, 'integer');
  assert.deepEqual(tools.search_leaderboard.outputSchema.properties.site_status.enum, [
    'found',
    'not_on_leaderboard',
    'filtered_out',
    'not_visible',
  ]);
  assert.equal(tools.search_playbooks.inputSchema.properties.include_private.type, 'boolean');
  assert.equal(tools.search_playbooks.inputSchema.properties.include_private.default, false);
  assert.equal(tools.search_playbooks.inputSchema.properties.language.type, 'string');
  assert.deepEqual(tools.search_playbooks.inputSchema.properties.mode.enum, ['catalog', 'index', 'list']);
  // The server picks nothing for the user, so it asks for no more of the project than it filters by.
  assert.deepEqual(Object.keys(tools.search_playbooks.inputSchema.properties.context_override.properties), ['budget_tier', 'exclusions']);
  // Everything a call returns: the library's rows carry nothing written by a model for this one user.
  const found = tools.search_playbooks.outputSchema.properties;
  assert.deepEqual(Object.keys(found), [
    'mode', 'as_of_month', 'storage', 'url_format', 'catalog_size', 'total', 'next_cursor', 'catalog', 'index', 'matched_tags', 'tag_counts',
    'playbooks', 'locked', 'free_reads', 'private_playbooks', 'private_index', 'local_guidance', 'notices', 'next',
  ]);
  assert.deepEqual(Object.keys(found.playbooks.items.properties), [
    'playbook_id', 'url', 'title', 'summary', 'entry_kind', 'knowledge_status', 'tags', 'conditions', 'best_for', 'skip_if',
    'basis', 'is_sample', 'rising_sites_count', 'stats_period', 'adopted_count', 'source_urls', 'related_ids', 'see_also',
    'steps_count', 'examples_count', 'version_label', 'updated_at', 'requires_membership', 'my_version', 'invalidated_for_me',
  ]);
  // A list row always carries what a pick is made on. The rest is on the card and in the full text, so a server may leave it out.
  assert.deepEqual(found.playbooks.items.required, ['playbook_id', 'title', 'summary', 'knowledge_status', 'tags', 'is_sample']);
  assert.deepEqual(Object.keys(found.catalog.properties.areas.items.properties.tags.items.properties), [
    'id', 'area_id', 'parent_id', 'name', 'description', 'ai_note', 'aliases', 'playbook_count', 'has_map', 'when_not', 'steps',
  ]);
  // Of a playbook the reader's plan does not open, a call names the title and little else.
  const locked = found.locked.properties.playbooks.items;
  assert.deepEqual(Object.keys(locked.properties), ['playbook_id', 'title', 'url', 'knowledge_status', 'tags', 'requires_membership', 'free_read_available']);
  assert.equal(found.locked.properties.playbooks.maxItems, 3);
  assert.ok(byName.search_playbooks.contract.hints.includes('OPEN_FREE_PLAYBOOKS'));
  assert.equal(contract.hints.find((h) => h.code === 'OPEN_FREE_PLAYBOOKS')?.tool, 'get_playbook');
  assert.equal(byName.get_playbook.definition.annotations.readOnlyHint, true);
  assert.equal(byName.get_playbook.contract.spends_credits, false);
  assert.ok('url' in byName.get_playbook.definition.outputSchema.properties.playbook.properties);
  assert.ok('url' in byName.get_playbook.definition.outputSchema.properties.playbooks.items.properties.playbook.properties);
  assert.ok('free_reads' in byName.get_playbook.definition.outputSchema.properties);
  assert.ok('locked_playbooks' in byName.get_playbook.definition.outputSchema.properties);
  assert.ok(byName.search_playbooks.contract.notices.includes('PLAYBOOK_TITLE_LIMIT_REACHED'));
  // Thirty rows stay under what a client shows in the conversation; the order without a sort depends on the call.
  assert.deepEqual([tools.search_playbooks.inputSchema.properties.limit.default, tools.search_playbooks.inputSchema.properties.limit.maximum], [20, 30]);
  assert.equal(tools.search_playbooks.inputSchema.properties.sort.default, undefined);
  assert.deepEqual(tools.search_playbooks.inputSchema.properties.area.enum, [
    'research',
    'product',
    'qa_infra',
    'acquisition',
    'conversion',
    'retention',
    'analytics',
    'ops',
  ]);
  for (const param of ['tag', 'tags', 'area', 'budget', 'cadence', 'team_size', 'time_to_results', 'with_rising_sites', 'sort', 'cursor', 'limit', 'include_superseded']) {
    assert.ok(param in tools.search_playbooks.inputSchema.properties, `search_playbooks missing ${param}`);
  }
  for (const dropped of ['phase', 'category', 'goal', 'growth_engine']) {
    assert.equal(dropped in tools.search_playbooks.inputSchema.properties, false, `search_playbooks should drop ${dropped}`);
  }
  assert.match(tools.search_playbooks.description, /metadata only/i);
  const privateHitSchema = tools.search_playbooks.outputSchema.properties.private_playbooks.items;
  assert.ok(!('body_markdown' in privateHitSchema.properties), 'search_playbooks private hits must not expose body_markdown');
  assert.ok(!('content' in privateHitSchema.properties), 'search_playbooks private hits must not expose content');
  assert.ok('playbook_id' in tools.get_playbook.inputSchema.properties);
  assert.ok('playbook_ids' in tools.get_playbook.inputSchema.properties);
  assert.ok('fields' in tools.get_playbook.inputSchema.properties);
  assert.ok('include_related' in tools.get_playbook.inputSchema.properties);
  assert.ok('playbooks' in tools.get_playbook.outputSchema.properties);
  assert.ok(byName.get_playbook.contract.errors.includes('PLAYBOOK_READ_LIMIT_REACHED'));
  const readLimitErr = contract.errors.find((e) => e.code === 'PLAYBOOK_READ_LIMIT_REACHED');
  assert.ok(readLimitErr, 'contract.errors must define PLAYBOOK_READ_LIMIT_REACHED');
  assert.deepEqual(Object.keys(readLimitErr.data?.properties ?? {}), ['resets_at']);

  // 4. Playbook error and hint codes
  const errorCodes = new Set(contract.errors.map((e) => e.code));
  for (const code of [
    'PLAYBOOK_READ_LIMIT_REACHED',
    'PRIVATE_PLAYBOOK_NOT_FOUND',
    'PRIVATE_PLAYBOOK_VERSION_CONFLICT',
    'PRIVATE_PLAYBOOK_LIMIT_REACHED',
    'PRIVATE_PLAYBOOK_REVISION_NOT_FOUND',
    'PLAYBOOK_VALIDATION_FAILED',
    'PLAYBOOK_DUPLICATE_DETECTED',
  ]) {
    assert.ok(errorCodes.has(code), `missing error code ${code}`);
  }
  assert.ok(contract.hints.some((h) => h.code === 'INSPECT_PRIVATE_PLAYBOOKS' && h.tool === 'get_my_playbooks'));

  // get_site_research related_brief.operator_clue
  const relatedBriefProps = tools.get_site_research.outputSchema.properties.related_brief.properties;
  assert.ok('operator_clue' in relatedBriefProps);
  assert.deepEqual(relatedBriefProps.operator_clue.required, [
    'operator_slug',
    'display_name',
    'identity_tier',
    'visible_site_count',
    'link_tier',
  ]);

});

test('playbook versions are labelled major.minor, and content edits give their change type', () => {
  const defs = json(join(ROOT, 'tools', 'shared.json')).$defs;
  assert.deepEqual(defs.playbook_change_type.enum, ['wording', 'addition', 'correction', 'scope']);
  const label = new RegExp(defs.playbook_version_label.pattern);
  for (const ok of ['1.0', '2.1', '10.12']) assert.ok(label.test(ok), ok);
  for (const bad of ['1', 'v2.1', '2.1.0', '2.', '.1', ' 2.1']) assert.ok(!label.test(bad), bad);

  const tools = builtTools();
  const isLabel = (schema) => schema?.type === 'string' && schema.pattern === defs.playbook_version_label.pattern;

  // Input: an optional change type on update_my_playbook, a plain enum with no anyOf.
  const upd = tools.update_my_playbook;
  assert.deepEqual(upd.inputSchema.properties.change_type.enum, ['wording', 'addition', 'correction', 'scope']);
  assert.ok(!upd.inputSchema.required?.includes('change_type'));
  assert.ok(!JSON.stringify(upd.inputSchema.properties.change_type).includes('anyOf'));
  const ctText = upd.inputSchema.properties.change_type.description;
  for (const word of ['wording', 'addition', 'correction', 'scope', '`evolve`', '`CHECK`', '`fork`']) {
    assert.ok(ctText.includes(word), `change_type wording names ${word}`);
  }
  assert.match(upd.description, /`change_type`/);

  // Outputs.
  const saved = tools.save_my_playbook.outputSchema.oneOf.find((v) => v.properties.status.const === 'saved');
  assert.ok(isLabel(saved.properties.version_label) && saved.required.includes('version_label'));
  const { upstream } = saved.properties;
  assert.ok(isLabel(upstream.properties.version_label) && isLabel(upstream.properties.current_version_label));

  const mine = tools.get_my_playbooks.outputSchema.properties;
  const summary = mine.playbooks.items;
  const detail = mine.playbook;
  assert.ok(isLabel(summary.properties.version_label));
  assert.ok(isLabel(detail.properties.version_label) && detail.required.includes('version_label'));
  // Every playbook an answer can name comes with the page that shows it.
  const found = tools.search_playbooks.outputSchema.properties;
  for (const shape of [summary, detail, found.private_playbooks.items, found.playbooks.items]) assert.ok(shape.properties.url, 'url');
  // An entry archived into an official playbook says why that playbook was withdrawn, in the same shape as a copy's base.
  for (const shape of [summary, detail]) assert.deepEqual(shape.properties.merged_into_withdrawn, upstream.properties.withdrawn);
  const revision = detail.properties.revisions.items;
  assert.ok(isLabel(revision.properties.version_label));
  assert.deepEqual(revision.properties.change_type.enum, ['wording', 'addition', 'correction', 'scope']);
  assert.ok(revision.required.includes('version_label'));
  assert.match(tools.get_my_playbooks.inputSchema.properties.include_revisions.description, /`version_label` and the `change_type`/);

  const search = tools.search_playbooks.outputSchema.properties;
  assert.ok(isLabel(search.playbooks.items.properties.version_label));
  const hit = search.private_playbooks.items;
  assert.ok(isLabel(hit.properties.version_label) && hit.required.includes('version_label'));

  const read = tools.get_playbook.outputSchema.properties;
  const single = read.playbook.properties;
  assert.ok(isLabel(single.version_label) && isLabel(single.latest_version_label));
  assert.ok(isLabel(read.playbooks.items.properties.playbook.properties.version_label));
  const change = read.changes.items;
  assert.ok(isLabel(change.properties.version_label) && change.required.includes('version_label'));
  assert.match(tools.get_playbook.inputSchema.properties.changes_since.description, /`version_label`/);
});

test('a self-hosted client is told where archive and restore reasons are kept and why revision numbers move', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  const byName = Object.fromEntries(contract.tools.map((t) => [t.definition.name, t]));
  const reason = byName.update_my_playbook.contract.local_parameters.change_reason;
  for (const word of ['`archive_note: <reason>`', '`restore_note: <reason>`', 'file header', '`content.history`']) assert.ok(reason.includes(word), word);
  // The cloud wording still says the reason goes into the history.
  assert.match(byName.update_my_playbook.definition.inputSchema.properties.change_reason.description, /appended to `content.history`/);
  assert.match(byName.get_my_playbooks.contract.local_parameters.include_revisions, /renumber the current version's revision/);
});

test('the manifest lists the hash of every contract file', () => {
  const manifest = json(join(ROOT, 'contract', 'manifest.json'));
  assert.ok(Object.keys(manifest.files).length >= 4);
  for (const [path, hash] of Object.entries(manifest.files)) assert.equal(sha256(join(ROOT, path)), hash, path);
});

test('the snapshots give quick the same closure as the one-page conclusion', () => {
  const snap = json(join(ROOT, 'contract', 'snapshots.json'));
  assert.deepEqual(snap.presets.quick.closure, snap.views['one-pager'].closure);
  assert.deepEqual(snap.presets.quick.context, {});
  assert.equal(snap.presets['due-diligence'].offered, false);
  assert.equal(snap.presets['learn-growth'], undefined);
  assert.equal(snap.presets['build-one'], undefined);
});

test('a direction is scored on what it researches anyway, plus the head start of the founders', () => {
  const { presets } = json(join(ROOT, 'contract', 'snapshots.json'));
  const direction = presets['find-a-direction'];
  const scores = ['scores.demand', 'scores.growth', 'scores.entry', 'scores.playbook', 'scores.build'];
  const levels = (closure, ids) => ids.map((id) => closure[id]);
  assert.deepEqual(levels(direction.closure, scores), Array(5).fill('quick'));
  // Whether a newcomer can get what the playbook runs on, and what that answer builds on
  assert.equal(direction.closure['team.unfair_edge'], 'deep');
  const team = Object.keys({ ...direction.closure, ...direction.context }).filter((id) => /^(team|team_data|social)\./.test(id));
  assert.deepEqual(team.sort(), [
    'social.founder_accounts', 'social.mentions', 'social.site_mentions',
    'team.channels', 'team.founders', 'team.unfair_edge',
  ]);
  // The scores bring in nothing else: no browser test, conversion or history of the site, not even as background.
  const units = new Set(Object.keys({ ...direction.closure, ...direction.context }).map((id) => id.split('.')[0]));
  for (const unit of ['hands_on', 'conversion', 'origin', 'team_data']) assert.ok(!units.has(unit), unit);
  for (const id of ['audience.motive', 'category.history', 'product.diff', 'pricing.terms']) assert.equal(direction.closure[id], undefined, id);

  // A full teardown still scores on whole units, at deep.
  assert.deepEqual(levels(presets.full.closure, scores), Array(5).fill('deep'));
  for (const id of ['conversion.path', 'origin.pivots', 'team.shape', 'hands_on.core_flow', 'audience.motive', 'category.history'])
    assert.equal(presets.full.closure[id], 'deep', id);
  assert.equal(Object.keys(presets.full.closure).length, 101);
  // A fast check has no scores.
  assert.ok(!Object.keys(presets.quick.closure).some((id) => id.startsWith('scores.')));
});

test('a registry change without a rebuild fails the checks', () => {
  const dir = copyRepo();
  const path = join(dir, 'registry', 'registry.json');
  const reg = json(path);
  reg.presets['find-a-direction'].needs.push('category.history@quick');
  writeFileSync(path, JSON.stringify(reg, null, 2));
  const snap = node(dir, 'check-registry.mjs', '--snapshots-check', 'contract/snapshots.json');
  assert.equal(snap.status, 1);
  assert.match(out(snap), /snapshots\.json is out of date/);
  const schemas = node(dir, 'build-schemas.mjs', '--check');
  assert.equal(schemas.status, 1);
  assert.match(out(schemas), /out of date/);
});

test('a rebuild brings everything back in line', () => {
  const dir = copyRepo();
  const path = join(dir, 'registry', 'registry.json');
  const reg = json(path);
  reg.questions['usage.persistence'].format.values.push('seasonal');
  writeFileSync(path, JSON.stringify(reg, null, 2));
  assert.equal(node(dir, 'build-tools.mjs').status, 0);
  assert.equal(node(dir, 'check-registry.mjs', '--snapshots', 'contract/snapshots.json').status, 0);
  assert.equal(node(dir, 'build-schemas.mjs').status, 0);
  assert.equal(node(dir, 'build-schemas.mjs', '--check').status, 0);
  assert.ok(json(join(dir, 'contract', 'answers.schema.json')).$defs['usage.persistence'].enum.includes('seasonal'));
});

for (const [runner, run] of [
  ['the Node script', (repo, ...args) => spawnSync(process.execPath, [join(repo, 'scripts', 'sync-contract.mjs'), ...args], { encoding: 'utf8', env: ENV })],
  ['the Python script', (repo, ...args) => spawnSync('python3', [join(repo, 'scripts', 'sync_contract.py'), ...args], { encoding: 'utf8', env: ENV })],
]) {
  const skip = runner === 'the Python script' && !hasPython ? 'python3 is not installed' : false;

  test(`${runner} copies the contract and checks the copy`, { skip }, () => {
    const repo = copyRepo();
    const target = temp('contract-copy-');
    const to = run(repo, '--to', target);
    assert.equal(to.status, 0, out(to));
    const copy = json(join(target, 'manifest.json'));
    assert.equal(copy.registry_version, json(join(repo, 'registry', 'registry.json')).version);
    const ok = run(repo, '--check', target);
    assert.equal(ok.status, 0, out(ok));
  });

  test(`${runner} notices an edited copy, a missing file and a newer source`, { skip }, () => {
    const repo = copyRepo();
    const target = temp('contract-copy-');
    assert.equal(run(repo, '--to', target).status, 0);
    writeFileSync(join(target, 'contract', 'tools.json'), '{}\n');
    const edited = run(repo, '--check', target);
    assert.equal(edited.status, 1);
    assert.match(out(edited), /contract\/tools\.json was changed after it was copied/);

    assert.equal(run(repo, '--to', target).status, 0);
    rmSync(join(target, 'contract', 'snapshots.json'));
    const removed = run(repo, '--check', target);
    assert.equal(removed.status, 1);
    assert.match(out(removed), /snapshots\.json is missing from the copy/);

    assert.equal(run(repo, '--to', target).status, 0);
    const path = join(repo, 'registry', 'registry.json');
    const reg = json(path);
    const copied = reg.version;
    reg.version = '99.0.0';
    writeFileSync(path, JSON.stringify(reg, null, 2));
    assert.equal(node(repo, 'build-tools.mjs').status, 0);
    assert.equal(node(repo, 'check-registry.mjs', '--snapshots', 'contract/snapshots.json').status, 0);
    assert.equal(node(repo, 'build-schemas.mjs').status, 0);
    const newer = run(repo, '--check', target);
    assert.equal(newer.status, 1);
    assert.ok(out(newer).includes(`registry_version is ${copied} in the copy and 99.0.0`), out(newer));
  });

  test(`${runner} refuses to copy a contract whose files do not match its manifest`, { skip }, () => {
    const repo = copyRepo();
    writeFileSync(join(repo, 'contract', 'snapshots.json'), '{}\n');
    const r = run(repo, '--to', temp('contract-copy-'));
    assert.equal(r.status, 1);
    assert.match(out(r), /does not match contract\/manifest\.json/);
  });

  test(`${runner} checks a copy against a tagged release`, { skip }, () => {
    const repo = copyRepo();
    const git = (...args) =>
      execFileSync('git', ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { stdio: 'ignore', env: ENV });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'release');
    git('tag', 'v9.9.9');
    const target = temp('contract-copy-');
    assert.equal(run(repo, '--to', target).status, 0);
    const ok = run(repo, '--check', target, '--tag', 'v9.9.9');
    assert.equal(ok.status, 0, out(ok));
    const missing = run(repo, '--check', target, '--tag', 'v0.0.0');
    assert.equal(missing.status, 2);
  });
}

test('get_teardown_report has overview fields, and the wording on teardown prices and API tokens is in line with the site', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  assert.equal(contract.interface_version, '1.0.0');
  assert.equal(contract.registry_version, '1.0.0');

  const tools = builtTools();
  const reportOut = tools.get_teardown_report.outputSchema;
  assert.equal(reportOut.properties.overview_findings?.type, 'array');
  assert.equal(reportOut.properties.overview_evidence?.type, 'array');
  for (const optionalKey of ['overview_findings', 'overview_evidence']) {
    assert.ok(!reportOut.required.includes(optionalKey), `${optionalKey} must stay optional: older reports have none`);
  }

  assert.match(tools.get_teardown_report.description, /Newer reports also return structured `overview_findings`/);
  assert.match(tools.plan_teardown.description, /`usage_charges` \(`site_screenshots`, `evidence_screenshots`\)/);
  assert.match(tools.plan_teardown.description, /`official_report`.*`price_credits`/);
  assert.match(tools.record_findings.description, /Charges only new screenshots/);
  assert.match(tools.query_data_source.description, /demand_terms\.volume/);

  const errorText = JSON.stringify(contract.errors);
  assert.ok(!/Connect AI/.test(errorText), 'error messages must refer to the API tokens page');
  const hostsText = readFileSync(join(ROOT, 'install', 'hosts.json'), 'utf8');
  assert.ok(!/Connect AI/.test(hostsText), 'install/hosts.json must refer to the API tokens page');
});

test('a quote compares with an official report and says how long a run takes, and chapters have a section_count', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  assert.equal(contract.interface_version, '1.0.0');
  assert.equal(contract.registry_version, '1.0.0');

  const tools = builtTools();
  const planOut = tools.plan_teardown.outputSchema;
  const officialProps = planOut.properties.official_report.properties;
  for (const field of ['issue', 'data_as_of', 'languages', 'chapters_count', 'has_scorecard']) {
    assert.ok(field in officialProps, `plan_teardown.official_report must expose optional ${field}`);
    assert.ok(!planOut.properties.official_report.required.includes(field), `${field} must stay optional`);
  }
  const effortProps = planOut.properties.host_effort.properties;
  for (const field of ['minutes_low', 'minutes_high']) {
    assert.ok(field in effortProps, `plan_teardown.host_effort must expose optional ${field}`);
    assert.ok(!planOut.properties.host_effort.required.includes(field), `${field} must stay optional`);
  }
  assert.ok('full_mode_comparison' in planOut.properties, 'plan_teardown must expose optional full_mode_comparison');
  assert.ok(!planOut.required.includes('full_mode_comparison'), 'full_mode_comparison must stay optional');

  const chapterProps = tools.get_teardown_report.outputSchema.properties.chapters.items.properties;
  assert.deepEqual(chapterProps.section_count, { type: 'integer', minimum: 0 });
  assert.ok(!tools.get_teardown_report.outputSchema.properties.chapters.items.required.includes('section_count'));

  assert.match(tools.plan_teardown.description, /full_mode_comparison/);
  assert.match(tools.plan_teardown.description, /minutes_low/);
  assert.match(tools.plan_teardown.description, /Default `mode` is `full`/);
  assert.match(tools.plan_teardown.inputSchema.properties.mode.description, /`full` \(default/);
  assert.match(tools.get_teardown_report.description, /section_count/);
  const noticesText = JSON.stringify(contract.notices);
  assert.match(noticesText, /OFFICIAL_REPORT_AVAILABLE/);
  assert.doesNotMatch(noticesText, /check its price with `get_teardown_report`/);
});

test('a row of a figure can name what it rests on, by the same ids as everything else', () => {
  const { figures } = builtTools().save_teardown_report.inputSchema.properties;
  const { refs, rows } = figures.items.properties;
  const { properties, required } = rows.items;
  assert.equal(properties.refs.type, 'array');
  assert.ok(!required.includes('refs'), 'refs on a row must stay optional');
  for (const items of [properties.refs.items, properties.cells.items.properties.ref]) assert.equal(items.pattern, refs.items.pattern);
});

test('save_teardown_report takes an optional timeline', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  assert.equal(contract.interface_version, '1.0.0');
  assert.equal(contract.registry_version, '1.0.0');

  const tools = builtTools();
  const saveIn = tools.save_teardown_report.inputSchema;
  assert.ok('timeline' in saveIn.properties, 'save_teardown_report must expose optional timeline');
  assert.ok(!saveIn.required.includes('timeline'), 'timeline must stay optional');
  const item = saveIn.properties.timeline.items;
  assert.deepEqual(item.properties.kind.enum, ['identity', 'product', 'deal', 'growth', 'public']);
  assert.deepEqual(item.required, ['kind', 'event']);
  assert.equal(item.additionalProperties, false);
});

test('finished data calls carry task_id, so their results can be read again', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  assert.equal(contract.interface_version, '1.0.0');
  assert.equal(contract.registry_version, '1.0.0');

  const finished = (schema) => (schema.oneOf ?? []).filter((shape) => shape.properties.status.const !== 'pending');
  const withTask = contract.tools
    .filter(({ contract: terms }) => terms.slow)
    .filter(({ definition }) => finished(definition.outputSchema).some((shape) => shape.properties.task_id))
    .map(({ definition }) => definition.name);
  // On every other slow tool, task_id still means the call is running.
  assert.deepEqual(withTask, ['query_data_source', 'query_site_data']);

  const tools = builtTools();
  for (const name of withTask) {
    // Pages and saved posts are answered without a task, so the field stays optional.
    for (const shape of finished(tools[name].outputSchema)) assert.ok(!shape.required.includes('task_id'), name);
    assert.match(tools[name].description, /Rereading is free: [^.]*24 hours/, name);
  }
  assert.match(tools.get_task_result.description, /reread a finished `query_data_source` or `query_site_data` reply/);
  assert.match(contract.errors.find((e) => e.code === 'TASK_NOT_FOUND').message, /24 hours ago.*charged again/);
});

// Some clients cut or cover the text before a question with options to click, so what the user
// decides on has to be in the question.
test('before credits are spent, the next step puts the amounts in the question the agent asks', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  const hint = (code) => contract.hints.find((h) => h.code === code);
  for (const [code, amounts] of [
    ['CONFIRM_AFTER_USER_AGREES', ['`quote.credits`', '`quote.max_credits`', '`quote.balance_credits`', 'minutes']],
    ['BUY_AFTER_USER_AGREES', ['`price_credits`', '`balance_credits`']],
    ['RAISE_CAP_AFTER_USER_AGREES', ['spent', 'its cap', 'the proposed one']],
    ['ASK_ABOUT_UNFINISHED', ['where it stands', 'price', 'balance']],
  ]) {
    const { message } = hint(code);
    assert.match(message, /in the question/i, code);
    for (const amount of amounts) assert.ok(message.includes(amount), `${code} leaves out ${amount}`);
  }
  // A self-hosted server has neither a price nor a balance.
  assert.match(hint('ASK_ABOUT_UNFINISHED').local_message, /no price or balance/);
  // A quote that went up comes back without its new cap: quoting again gives every amount to ask with.
  assert.match(contract.errors.find((e) => e.code === 'QUOTE_CHANGED').message, /call `plan_teardown` again/);
});

// The agent can only give a link it was handed, and what it says about it comes from the arguments.
test('a low balance and a locked item come with a link to give and the figures to go with it', () => {
  const contract = json(join(ROOT, 'contract', 'tools.json'));
  const hint = (code) => contract.hints.find((h) => h.code === code);
  const data = (code) => Object.keys(contract.errors.find((e) => e.code === code).data.properties);
  const said = {
    ADD_CREDITS: ['missing_credits', 'top_up_url', 'top_up_usd', 'top_up_credits', 'enough_for', 'plans_url', 'plan', 'monthly_price_usd', 'monthly_credits'],
    UNLOCK_WITH_MEMBERSHIP: ['locked_here', 'plans_url', 'plan', 'monthly_price_usd', 'monthly_credits', 'top_up_url'],
  };
  for (const [code, names] of Object.entries(said)) {
    assert.equal(hint(code).tool, null);
    for (const name of names) assert.ok(hint(code).message.includes(`\`${name}\``), `${code} leaves out ${name}`);
    assert.match(hint(code).message, /one line of its own/, code);
    assert.match(hint(code).message, /Do not urge/, code);
  }
  for (const name of said.ADD_CREDITS) assert.ok(data('INSUFFICIENT_CREDITS').includes(name), name);
  for (const name of said.UNLOCK_WITH_MEMBERSHIP.slice(1)) assert.ok(data('MEMBERSHIP_REQUIRED').includes(name), name);

  // One quote lists what a low balance still covers, so that the agent does not quote one question after another.
  const plan = contract.tools.find((t) => t.definition.name === 'plan_teardown').definition;
  const covered = plan.outputSchema.properties.focus_within_balance;
  assert.deepEqual([covered.minItems, covered.maxItems, covered.items.required], [1, 3, ['focus', 'credits', 'minutes_low', 'minutes_high']]);
  assert.ok(!plan.outputSchema.required.includes('focus_within_balance'));
  const teardownSkill = readFileSync(join(ROOT, 'plugin', 'skills', 'qw-website-teardown', 'SKILL.md'), 'utf8');
  for (const text of [plan.description, hint('ADD_CREDITS').message, teardownSkill]) assert.match(text, /`focus_within_balance`/);
  for (const text of [hint('ADD_CREDITS').message, teardownSkill]) assert.match(text, /never quote (more|other scopes)/i);

  // Every price comes from the server: wording with a price in it goes stale.
  for (const text of [...contract.hints, ...contract.errors, ...contract.notices].map((e) => e.message)) {
    assert.doesNotMatch(text, /\$\d/, text.slice(0, 60));
  }

  // The skills fill their example line from the same arguments.
  const skill = (name) => readFileSync(join(ROOT, 'plugin', 'skills', name, 'SKILL.md'), 'utf8');
  const advisorSkills = JSON.parse(readFileSync(join(ROOT, 'skill-sources', 'advisor-skills.json'), 'utf8')).skills.map((s) => s.name);
  const lines = [
    ...advisorSkills.map((name) => [name, 'UNLOCK_WITH_MEMBERSHIP', 'plans_url']),
    ['qw-rising-sites', 'UNLOCK_WITH_MEMBERSHIP', 'plans_url'],
    ['qw-website-teardown', 'ADD_CREDITS', 'top_up_url'],
  ];
  for (const [name, code, link] of lines) {
    const example = new RegExp(`\`[^\`\\n]*\\[[^\\]]+\\]\\(<${link}>\\)[^\`\\n]*\``).exec(skill(name))?.[0];
    assert.ok(example, `${name} shows no example line that links ${link}`);
    assert.ok(!example.includes('**['), `${name} example should use a plain inline link, not a bold banner`);
    assert.ok(skill(name).includes(`\`${code}\``), `${name} does not name ${code}`);
    for (const [, arg] of example.matchAll(/<([a-z_]+)>/g)) assert.ok(said[code].includes(arg), `${name}: ${arg}`);
  }

  // A self-hosted server sells nothing.
  for (const name of [...said.ADD_CREDITS, 'membership']) assert.ok(!hint('ADD_CREDITS').local_message.includes(`\`${name}\``), name);
});

test('the copy scripts ignore git variables a hook exports', () => {
  const repo = copyRepo();
  const git = (cwd, ...args) =>
    execFileSync('git', ['-C', cwd, '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { stdio: 'ignore', env: ENV });
  git(repo, 'init', '-q');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'release');
  git(repo, 'tag', 'v9.9.9');
  // An unrelated repository standing in for the one whose hook is running.
  const other = temp('contract-other-');
  git(other, 'init', '-q');
  const before = readFileSync(join(other, '.git', 'config'), 'utf8');
  const hookEnv = { ...ENV, GIT_DIR: join(other, '.git'), GIT_INDEX_FILE: join(other, '.git', 'index'), GIT_WORK_TREE: other };
  const target = temp('contract-copy-');
  const runners = [[process.execPath, join(repo, 'scripts', 'sync-contract.mjs')]];
  if (hasPython) runners.push(['python3', join(repo, 'scripts', 'sync_contract.py')]);
  for (const [cmd, script] of runners) {
    const to = spawnSync(cmd, [script, '--to', target], { encoding: 'utf8', env: hookEnv });
    assert.equal(to.status, 0, out(to));
    assert.ok(json(join(target, 'manifest.json')).source.commit, `${script} read the commit of the wrong repository`);
    const ok = spawnSync(cmd, [script, '--check', target, '--tag', 'v9.9.9'], { encoding: 'utf8', env: hookEnv });
    assert.equal(ok.status, 0, out(ok));
  }
  assert.equal(readFileSync(join(other, '.git', 'config'), 'utf8'), before);
});

// Runs the test files the way a pre-commit hook does, with GIT_INDEX_FILE and GIT_DIR pointing at
// a stand-in repository, and checks that nothing touched its index or config. The nested run skips
// this test so it does not start itself again.
test('the test files leave the repository of a running hook alone', { skip: process.env.HOOK_SAFETY_NESTED === '1' }, () => {
  const other = temp('hook-repo-');
  execFileSync('git', ['-C', other, 'init', '-q'], { stdio: 'ignore', env: ENV });
  const index = join(other, '.git', 'index');
  writeFileSync(index, 'not a real index\n');
  const config = join(other, '.git', 'config');
  const before = { index: readFileSync(index, 'utf8'), config: readFileSync(config, 'utf8') };
  const testDir = join(ROOT, 'scripts', 'test');
  const files = readdirSync(testDir).filter((f) => f.endsWith('.test.ts')).map((f) => join(testDir, f));
  // The test runner marks its own child processes with NODE_TEST_CONTEXT; a nested run that sees it
  // does not run the files, so it is removed along with the git variables.
  const base = Object.fromEntries(Object.entries(ENV).filter(([k]) => !k.startsWith('NODE_TEST')));
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...base, HOOK_SAFETY_NESTED: '1', GIT_DIR: join(other, '.git'), GIT_INDEX_FILE: index, GIT_WORK_TREE: other },
  });
  assert.equal(r.status, 0, out(r));
  const passed = Number(/^# pass (\d+)$/m.exec(r.stdout)?.[1] ?? 0);
  assert.ok(files.length >= 4 && passed >= 80, `the nested run passed only ${passed} tests in ${files.length} files`);
  assert.equal(readFileSync(index, 'utf8'), before.index, 'a test wrote to the index of the hook repository');
  assert.equal(readFileSync(config, 'utf8'), before.config, 'a test changed the config of the hook repository');
  assert.equal(spawnSync('git', ['-C', other, 'tag', '-l'], { encoding: 'utf8', env: ENV }).stdout.trim(), '');
});
