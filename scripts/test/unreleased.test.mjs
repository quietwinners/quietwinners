// Tests for the tools no server lists yet ("unreleased" in tools/index.json): they stay out of
// everything that is published, their definitions keep working, and releasing one takes a single move.
// Run with: node --test scripts/test/unreleased.test.mjs
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildUnreleased, loadContract } from '../lib/contract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const index = json(join(ROOT, 'tools', 'index.json'));
const contract = json(join(ROOT, 'contract', 'tools.json'));
const { contract: unreleased, problems } = buildUnreleased(loadContract(ROOT));
const byName = Object.fromEntries(unreleased.tools.map((t) => [t.definition.name, t]));
const tools = Object.fromEntries(unreleased.tools.map((t) => [t.definition.name, t.definition]));
const codes = (list) => list.map((entry) => entry.code);

const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
function copyRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'unreleased-test-'));
  made.push(dir);
  for (const part of ['tools', 'scripts', 'registry', 'contract', 'docs', 'package.json']) cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  return dir;
}
const node = (dir, script, ...args) => spawnSync(process.execPath, [join(dir, 'scripts', script), ...args], { cwd: dir, encoding: 'utf8', env: ENV });

// Every value a schema allows, wherever it sits.
function enumValues(node, into = new Set()) {
  if (!node || typeof node !== 'object') return into;
  for (const value of Array.isArray(node.enum) ? node.enum : []) into.add(value);
  for (const child of Object.values(node)) enumValues(child, into);
  return into;
}

test('an unreleased tool and the codes only it uses are in nothing a client reads', () => {
  assert.deepEqual(problems, []);
  assert.equal(index.tools.length, 23);
  assert.equal(index.unreleased.length, 8);
  assert.deepEqual(contract.tools.map((t) => t.definition.name), index.tools);
  assert.deepEqual(unreleased.tools.map((t) => t.definition.name), index.unreleased);

  const reference = readFileSync(join(ROOT, 'docs', 'tools.md'), 'utf8');
  for (const name of index.unreleased) assert.ok(!reference.includes(`## ${name}\n`), `docs/tools.md documents ${name}`);

  const hidden = new Set([...index.unreleased, ...codes(unreleased.errors), ...codes(unreleased.notices), ...codes(unreleased.hints)]);
  assert.ok(hidden.size > index.unreleased.length);
  for (const list of [contract.errors, contract.notices, contract.hints]) {
    for (const code of codes(list)) assert.ok(!hidden.has(code), `the contract carries ${code}`);
  }
  for (const { definition, contract: terms } of contract.tools) {
    const values = enumValues([definition.inputSchema, definition.outputSchema, terms.background_result]);
    for (const value of [...values, ...terms.errors, ...terms.notices, ...terms.hints]) {
      assert.ok(!hidden.has(value), `${definition.name} carries ${value}`);
    }
  }
  // A next step never points to a tool the client does not have.
  for (const hint of contract.hints) assert.ok(hint.tool === null || index.tools.includes(hint.tool), hint.code);
});

const release = (dir, name) => {
  const path = join(dir, 'tools', 'index.json');
  const next = json(path);
  next.unreleased = next.unreleased.filter((other) => other !== name);
  next.tools.push(name);
  writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
};
const rewrite = (dir, file, change) => writeFileSync(join(dir, file), change(readFileSync(join(dir, file), 'utf8')));

test('releasing a tool takes moving its name, and brings its codes along', () => {
  const dir = copyRepo();
  release(dir, 'get_operator_profile');
  assert.equal(node(dir, 'build-tools.mjs').status, 0);
  // What the names of a listed tool have to look like is asked for now, not before.
  const refused = node(dir, 'check-tools.mjs').stderr;
  assert.match(refused, /get_operator_profile\.json: a field named "host"/);
  assert.match(refused, /names quote_operator_xray, which no server lists yet/);
  rewrite(dir, 'tools/get_operator_profile.json', (s) => s.replaceAll('"host":', '"site":').replaceAll('"host"', '"site"'));
  rewrite(dir, 'tools/text/get_operator_profile.md', (s) => s.replaceAll('"host"', '"site"').replaceAll('### host', '### site').replaceAll('`host`', '`site`').replace(/ Call `quote_operator_xray`[^\n]*/, '').replace(', or `get_watch_updates`', ''));
  rewrite(dir, 'tools/messages.json', (s) => s.replaceAll('"host":', '"site":'));
  rewrite(dir, 'tools/text/errors.md', (s) => s.replace(/ Paid members can call `quote_operator_xray`[^\n]*/, ''));
  assert.equal(node(dir, 'build-tools.mjs', '--check').status, 1, 'the contract is out of date');
  assert.equal(node(dir, 'build-tools.mjs').status, 0);
  const checked = node(dir, 'check-tools.mjs');
  assert.equal(checked.status, 0, checked.stderr);
  const built = json(join(dir, 'contract', 'tools.json'));
  assert.equal(built.tools.at(-1).definition.name, 'get_operator_profile');
  assert.ok(codes(built.errors).includes('OPERATOR_NOT_FOUND'));
  // The site research tool can point to the operator tool again, and still not to the ones left out.
  assert.ok(built.tools.find((t) => t.definition.name === 'get_site_research').contract.hints.includes('INSPECT_OPERATOR_PROFILE'));
  assert.ok(!codes(built.hints).includes('QUOTE_OPERATOR_XRAY'));
});

test('a tool is either released or unreleased, and each one has its files', () => {
  const twice = copyRepo();
  const both = json(join(twice, 'tools', 'index.json'));
  both.tools.push(both.unreleased[0]);
  writeFileSync(join(twice, 'tools', 'index.json'), JSON.stringify(both));
  assert.match(node(twice, 'check-tools.mjs').stderr, /a tool is listed twice/);

  const gone = copyRepo();
  rmSync(join(gone, 'tools', 'get_watchlist.json'));
  assert.match(node(gone, 'check-tools.mjs').stderr, /lists get_watchlist, but tools\/get_watchlist\.json is missing/);
});

test('a hosted teardown draft gives the private price range and, where allowed, the public one', () => {
  const out = tools.request_hosted_teardown.outputSchema;
  const range = out.properties.price_range;
  assert.deepEqual(range.required, ['period', 'low_credits', 'high_credits']);
  assert.ok(out.required.includes('price_range'));
  assert.ok(!out.required.includes('public_price_range'), 'the public range is optional');
  assert.deepEqual(out.properties.public_price_range, range);
  assert.match(tools.request_hosted_teardown.description, /30 minutes/);
});

test('watch tools keep their annotations, scopes and item kinds', () => {
  // get_watch_updates
  assert.equal(byName.get_watch_updates.definition.annotations.readOnlyHint, true);
  assert.equal(byName.get_watch_updates.contract.spends_credits, false);
  const diffTypeSchema = tools.get_watch_updates.outputSchema.properties.items.items.properties.diff_type;
  assert.ok(Array.isArray(diffTypeSchema.anyOf), 'diff_type should be forward-extensible via anyOf');
  assert.ok(diffTypeSchema.anyOf[0].enum.includes('pricing_changed'));
  assert.ok(diffTypeSchema.anyOf[0].enum.includes('pricing_variants_detected'));
  assert.ok(diffTypeSchema.anyOf[0].enum.includes('pricing_promo_detected'));
  assert.ok(!diffTypeSchema.anyOf[0].enum.includes('pricing_change'));

  // get_watchlist
  assert.equal(byName.get_watchlist.definition.annotations.readOnlyHint, true);
  assert.equal(byName.get_watchlist.contract.spends_credits, false);
  assert.ok('preview_cost' in tools.get_watchlist.inputSchema.properties);

  // update_watchlist
  assert.equal(byName.update_watchlist.definition.annotations.readOnlyHint, false);
  assert.equal(byName.update_watchlist.definition.annotations.destructiveHint, true);
  assert.equal(byName.update_watchlist.contract.spends_credits, true);
  assert.deepEqual(tools.update_watchlist.inputSchema.properties.target_type.enum, ['site', 'operator']);
  assert.ok('link_project_ids' in tools.update_watchlist.inputSchema.properties);
  assert.ok('unlink_project_ids' in tools.update_watchlist.inputSchema.properties);
  assert.ok(!('project_ids' in tools.update_watchlist.inputSchema.properties), 'must use incremental link/unlink, not full-replace project_ids');
  assert.deepEqual(tools.update_watchlist.inputSchema.properties.on_last_unlink.enum, ['stop', 'keep_account_level']);

  // record_watch_feedback
  assert.equal(byName.record_watch_feedback.definition.annotations.readOnlyHint, false);
  assert.equal(byName.record_watch_feedback.definition.annotations.destructiveHint, false);
  assert.equal(byName.record_watch_feedback.contract.spends_credits, false);
  assert.deepEqual(tools.record_watch_feedback.inputSchema.properties.scope.enum, ['account', 'project']);
  assert.deepEqual(tools.record_watch_feedback.inputSchema.properties.verdict.enum, ['wrong_fact', 'useful', 'irrelevant']);
  assert.deepEqual(tools.record_watch_feedback.inputSchema.properties.target_type.enum, [
    'site_diff',
    'user_watch_diff',
    'radar_item',
    'playbook',
    'matrix_cell',
  ]);

  assert.ok(byName.update_watchlist.contract.notices.includes('PARTIAL_ITEMS_STOPPED'));
  assert.match(tools.update_watchlist.inputSchema.properties.on_last_unlink.description, /PARTIAL_ITEMS_STOPPED/);
  assert.match(tools.update_watchlist.inputSchema.properties.on_last_unlink.description, /only the unlinked monitoring items stop/i);
  assert.match(tools.update_watchlist.inputSchema.properties.on_last_unlink.description, /entire watched site slot stops/i);

  // Watchlist & watch updates operator extensions
  assert.deepEqual(tools.update_watchlist.inputSchema.properties.target_type.enum, ['site', 'operator']);
  assert.deepEqual(tools.update_watchlist.inputSchema.properties.items.items.properties.item_kind.enum, [
    'page_check',
    'question',
    'operator_free_monitor',
    'operator_reverse_lookup',
  ]);
  assert.deepEqual(tools.update_watchlist.inputSchema.properties.items.items.properties.frequency.enum, [
    'weekly',
    'biweekly',
    'monthly',
    'event_driven',
  ]);
  assert.ok('operator_slots' in tools.get_watchlist.outputSchema.properties);
  assert.ok(!tools.get_watchlist.outputSchema.required.includes('operator_slots'));
  assert.equal(
    tools.get_watchlist.outputSchema.properties.preview_cost.properties.items.items.properties.runs_per_month.minimum,
    0,
  );
  assert.ok('host' in tools.get_watch_updates.inputSchema.properties);
  const updateItemProps = tools.get_watch_updates.outputSchema.properties.items.items.properties;
  assert.ok('operator_slug' in updateItemProps);
  assert.ok('seed_host' in updateItemProps);
  assert.equal(updateItemProps.question.type, 'string');
  for (const diffType of [
    'operator_new_site_discovered',
    'operator_site_traffic_event',
    'operator_site_status_changed',
  ]) {
    assert.ok(updateItemProps.diff_type.anyOf[0].enum.includes(diffType), `missing diff_type ${diffType}`);
  }
});

test('operator tools keep their annotations, inputs and result shapes', () => {
  // get_operator_profile
  assert.equal(byName.get_operator_profile.definition.annotations.readOnlyHint, true);
  assert.equal(byName.get_operator_profile.definition.annotations.openWorldHint, false);
  assert.equal(byName.get_operator_profile.definition.annotations.idempotentHint, true);
  assert.equal(byName.get_operator_profile.contract.spends_credits, false);
  assert.ok(byName.get_operator_profile.contract.errors.includes('SITE_RESTRICTED'));
  assert.deepEqual(Object.keys(tools.get_operator_profile.inputSchema.properties).sort(), ['host', 'operator_slug']);
  const opProps = tools.get_operator_profile.outputSchema.properties;
  assert.deepEqual(opProps.operator.properties.identity_tier.enum, ['confirmed', 'likely', 'possible', 'anonymous']);
  assert.deepEqual(opProps.operator.properties.entity_kind.enum, ['person', 'company', 'unknown']);
  assert.deepEqual(opProps.linked_sites.items.properties.link_status.enum, ['active', 'offline', 'detached']);
  assert.ok('private_overlay' in opProps);
  assert.ok(!tools.get_operator_profile.outputSchema.required.includes('private_overlay'));

  // quote_operator_xray & run_operator_xray
  assert.equal(byName.quote_operator_xray.definition.annotations.readOnlyHint, true);
  assert.equal(byName.quote_operator_xray.definition.annotations.openWorldHint, true);
  assert.equal(byName.quote_operator_xray.contract.spends_credits, false);
  assert.deepEqual(Object.keys(tools.quote_operator_xray.inputSchema.properties).sort(), ['host', 'operator_slug']);
  assert.deepEqual(Object.keys(tools.quote_operator_xray.outputSchema.properties).sort(), [
    'balance_credits',
    'estimated_credits',
    'expires_at',
    'host',
    'next',
    'notices',
    'operator_slug',
    'quote_token',
    'signal_count',
    'signals_preview',
    'sufficient_credits',
  ]);
  assert.equal(byName.run_operator_xray.definition.annotations.readOnlyHint, false);
  assert.equal(byName.run_operator_xray.definition.annotations.destructiveHint, true);
  assert.equal(byName.run_operator_xray.definition.annotations.idempotentHint, true);
  assert.equal(byName.run_operator_xray.contract.spends_credits, true);
  assert.equal(byName.run_operator_xray.contract.slow, true);
  assert.equal(byName.run_operator_xray.contract.caller, 'main');
  assert.ok(byName.run_operator_xray.contract.hints.includes('CHECK_TASK'));
  assert.deepEqual(tools.run_operator_xray.inputSchema.required, ['quote_token', 'confirm']);
  assert.equal(tools.run_operator_xray.inputSchema.properties.confirm.const, true);
  assert.deepEqual(tools.run_operator_xray.outputSchema.properties.status.enum, ['done', 'pending']);
  const xrayDone = tools.run_operator_xray.outputSchema.oneOf.find((b) => b.properties.status.const === 'done');
  const xrayPending = tools.run_operator_xray.outputSchema.oneOf.find((b) => b.properties.status.const === 'pending');
  assert.ok(xrayDone, 'run_operator_xray missing done variant');
  assert.ok(xrayPending, 'run_operator_xray missing pending variant');
  assert.deepEqual(Object.keys(xrayDone.properties).sort(), [
    'candidate_sites',
    'charged_credits',
    'coverage',
    'host',
    'operator_slug',
    'refunded_credits',
    'run_id',
    'status',
  ]);
  assert.deepEqual(xrayDone.properties.coverage.enum, ['full', 'partial']);
  assert.ok(xrayPending.required.includes('task_id'));
  assert.ok(xrayPending.required.includes('retry_after_seconds'));

  for (const code of [
    'OPERATOR_NOT_FOUND',
    'OPERATOR_SLOT_LIMIT_REACHED',
    'XRAY_NO_SIGNALS_FOUND',
    'XRAY_NO_SOURCES_AVAILABLE',
    'XRAY_TOKEN_EXPIRED',
  ]) {
    assert.ok(codes(unreleased.errors).includes(code), `missing error code ${code}`);
  }
  assert.ok(unreleased.hints.some((h) => h.code === 'INSPECT_OPERATOR_PROFILE' && h.tool === 'get_operator_profile'));
  assert.ok(unreleased.hints.some((h) => h.code === 'QUOTE_OPERATOR_XRAY' && h.tool === 'quote_operator_xray'));
  assert.ok(unreleased.hints.some((h) => h.code === 'CONFIRM_OPERATOR_XRAY_AFTER_USER_AGREES' && h.tool === 'run_operator_xray'));
});
