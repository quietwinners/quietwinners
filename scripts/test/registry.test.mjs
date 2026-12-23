// Tests for scripts/check-registry.mjs. Each test copies the registry and the check to a
// temporary directory, breaks one thing and runs the check there.
// Run with: node --test scripts/test/*.test.mjs
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

function copy(mutate) {
  const dir = mkdtempSync(join(tmpdir(), 'registry-test-'));
  made.push(dir);
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  cpSync(join(ROOT, 'registry'), join(dir, 'registry'), { recursive: true });
  cpSync(join(ROOT, 'scripts', 'check-registry.mjs'), join(dir, 'scripts', 'check-registry.mjs'));
  if (mutate) {
    const path = join(dir, 'registry', 'registry.json');
    const reg = JSON.parse(readFileSync(path, 'utf8'));
    mutate(reg);
    writeFileSync(path, JSON.stringify(reg, null, 2));
  }
  return dir;
}
const check = (dir) => {
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'check-registry.mjs')], { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};

test('the registry as committed passes', () => {
  const r = check(copy());
  assert.equal(r.status, 0, r.out);
});

for (const [name, mutate, pattern] of [
  ['a numeric level', (r) => { r.rules[0].needs[0] = 'team.founders@1'; }, /numeric level/],
  ['a data question without a fetch mode', (r) => { delete r.questions['traffic.visits'].fetch_mode; }, /needs "fetch_mode"/],
  ['an on_demand question without parameters', (r) => { delete r.questions['search.rankings'].requires_params; }, /requires_params: must be a non-empty list/],
  ['an unknown parameter name', (r) => { r.questions['search.rankings'].requires_params.push('region'); }, /unknown parameter "region"/],
  ['override_params on an on_demand question', (r) => { r.questions['traffic.rivals'].override_params = ['url']; }, /only questions collected automatically take override_params/],
  ['a fetch mode on a research question', (r) => { r.questions['usage.voices'].fetch_mode = 'on_demand'; }, /only for data questions/],
  ['a preset that still uses rest', (r) => { r.presets['find-a-direction'].rest = 'quick'; }, /"rest" is no longer supported/],
  ['an unknown context policy', (r) => { r.presets.full.context = 'some'; }, /"context" must be one of none, free, all/],
  ['a quick preset that drifts from the one-page conclusion', (r) => { r.presets.quick.needs = ['category.why_now@quick']; }, /preset quick needs the same questions as the one-page conclusion/],
  ['an answer to read first that nobody can give', (r) => { r.read_first['build.scope'].push('pricing.price'); }, /read_first\.build\.scope: unknown question "pricing\.price"/],
  ['an answer to read first from the same unit', (r) => { r.read_first['build.scope'].push('build.backend'); }, /build\.backend is in the same unit; its card reads it anyway/],
  ['an answer to read first that the rules bring along', (r) => { r.read_first['pricing.vs_rivals'] = ['rivals.list']; }, /rivals\.list comes with its rules already/],
  ['answers to read first for a data question', (r) => { r.read_first['traffic.visits'] = ['pricing.plans']; }, /read_first\.traffic\.visits: not a question the agent answers/],
  ['an enum without values', (r) => { delete r.questions['audience.motive'].format; }, /an enum answer needs format.values/],
  ['a list without item fields', (r) => { delete r.questions['rivals.list'].format.item; }, /a list answer needs format.item/],
  ['an item field with an unknown type', (r) => { r.questions['rivals.list'].format.item.url = 'link'; }, /item field url has an unknown type/],
  ['a format key that does not fit the answer', (r) => { r.questions['origin.cold_start'].format = { values: ['a'] }; }, /format key "values" does not apply to a text answer/],
  ['a deep question without sub-items', (r) => { delete r.questions['pricing.terms'].sub_items; }, /needs "sub_items"/],
  ['a duplicate sub-item id', (r) => { r.questions['usage.voices'].sub_items.push({ id: 'praise', title: 'Again' }); }, /sub-item id praise is used twice/],
  ['an unknown source type', (r) => { r.questions['team.funding'].sources.push('rumours'); }, /unknown source type "rumours"/],
  ['sub-items on a data question', (r) => { r.questions['traffic.visits'].sub_items = [{ id: 'x', title: 'X' }]; }, /only questions the agent answers have sub_items/],
  ['a dependency cycle', (r) => { r.rules.push({ when: 'team.founders@quick', needs: ['social.founder_accounts@quick'] }); }, /dependency cycle/],
  ['a complete view that drops part of the full teardown', (r) => { r.views.complete.sameAs = 'find-a-direction'; }, /the full teardown is inside the complete teardown/],
  ['a check no view uses', (r) => { r.checks['extra-check'] = { title: 'Extra', reads: ['traffic.visits'] }; }, /check extra-check: no view uses it/],
  ['a parameter count without a parameter', (r) => { r.questions['rivals.list'].param_count = { min: 3 }; }, /param_count needs "param"/],
  ['a condition that is not described', (r) => { r.questions['store.metrics'].when = 'has-website'; }, /unknown condition "has-website"/],
  ['a data block drawn from a research question', (r) => { r.blocks['ads-panel'].needs = ['acquisition.paid_read@deep']; }, /blocks\.ads-panel: acquisition\.paid_read is not a data question/],
  ['a data block without any data question', (r) => { delete r.blocks['product-panel'].uses; }, /blocks\.product-panel: needs or uses must name at least one data question/],
  ['a condition no question uses', (r) => { r.conditions['has-website'] = 'The site has a website.'; }, /has-website is not used by any question/],
  ['an unknown watch_detect value', (r) => { r.questions['traffic.visits'].watch_detect = 'cron'; }, /watch_detect must be one of/],
  ['an unknown watch_pricing_basis value', (r) => { r.questions['traffic.visits'].watch_pricing_basis = 'credits'; }, /watch_pricing_basis must be one of/],
  ['a default frequency faster than max frequency', (r) => { r.questions['traffic.visits'].watch_default_frequency = 'weekly'; }, /exceeds watch_max_frequency/],
  ['a non-watchable question with a frequency', (r) => { r.questions['revenue.estimate'].watch_max_frequency = 'monthly'; }, /must set watch_default_frequency and watch_max_frequency to null/],
  ['an agent question marked watchable', (r) => {
    r.questions['pricing.plans'].watch_detect = 'public_page';
    r.questions['pricing.plans'].watch_default_frequency = 'weekly';
    r.questions['pricing.plans'].watch_max_frequency = 'weekly';
    r.questions['pricing.plans'].watch_pricing_basis = 'by_price_list';
  }, /agent questions must set watch_detect to host_ai_only/],
]) {
  test(`the check rejects ${name}`, () => {
    const r = check(copy(mutate));
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, pattern);
  });
}

test('the counts the plan depends on hold', () => {
  const dir = copy();
  const r = spawnSync(process.execPath, [join(dir, 'scripts', 'check-registry.mjs'), '--write', 'report.md'], { cwd: dir, encoding: 'utf8', env: ENV });
  assert.equal(r.status, 0, r.stderr);
  const report = readFileSync(join(dir, 'report.md'), 'utf8');
  const total = (key) => Number(new RegExp(`^\\| ${key} \\| (\\d+) \\|`, 'm').exec(report)?.[1]);
  assert.equal(total('preset:quick'), total('view:one-pager'));
  assert.ok(total('preset:find-a-direction') < total('preset:full'));
  assert.ok(total('preset:full') < total('view:complete'));
});
