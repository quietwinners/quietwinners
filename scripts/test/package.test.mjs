// Tests for scripts/check-package.mjs, the check of the contract npm package under packages/contract:
// what the package may carry, how a project imports it, and the stricter check npm publish runs first.
// Run with: node --test scripts/test/*.test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PKG_REL = join('packages', 'contract');
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = (prefix) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
};
function copyRepo() {
  const dir = temp('package-test-');
  for (const part of ['contract', 'registry', 'scripts', 'README.md', 'LICENSE']) {
    cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  }
  mkdirSync(join(dir, 'packages'), { recursive: true });
  cpSync(join(ROOT, PKG_REL), join(dir, PKG_REL), { recursive: true });
  return dir;
}
const check = (dir, args = [], env = ENV) => spawnSync(process.execPath, [join(dir, 'scripts', 'check-package.mjs'), ...args], { cwd: dir, encoding: 'utf8', env });
const out = (r) => `${r.stdout}\n${r.stderr}`;
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
function edit(path, change) {
  const data = json(path);
  change(data);
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}
const sha256 = (buf) => `sha256:${createHash('sha256').update(buf).digest('hex')}`;
const gitIn = (dir) => (...args) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { stdio: 'ignore', env: ENV });

test('the contract package version, "files" and "exports" follow the contract', () => {
  const pkg = json(join(ROOT, PKG_REL, 'package.json'));
  const manifest = json(join(ROOT, 'contract', 'manifest.json'));
  const contract = [...Object.keys(manifest.files), 'contract/manifest.json'].sort();
  assert.equal(pkg.version, manifest.interface_version);
  assert.equal(pkg.version, manifest.registry_version);
  assert.deepEqual([...pkg.files].sort(), contract);
  assert.deepEqual(pkg.exports, Object.fromEntries([...contract, 'package.json'].map((p) => [`./${p}`, `./${p}`])));
  assert.match(pkg.scripts.prepublishOnly, /check-package\.mjs --release/);
});

test('npm can publish the packages people install, and never the dashboard, which ships inside one of them', () => {
  const read = (name) => json(join(ROOT, 'packages', name, 'package.json'));
  for (const name of ['contract', 'core', 'renderer', 'local']) {
    const pkg = read(name);
    assert.equal(pkg.private, undefined, name);
    assert.deepEqual(pkg.publishConfig, { access: 'public', registry: 'https://registry.npmjs.org/' }, name);
    // What a package needs from here is on npm too, in the version this repository has
    for (const [dep, version] of Object.entries(pkg.dependencies ?? {}).filter(([key]) => key.startsWith('@quietwinners/'))) {
      const own = read(dep.slice('@quietwinners/'.length));
      assert.deepEqual([own.private, own.version], [undefined, version], `${name} needs ${dep}`);
    }
  }
  assert.equal(read('web').private, true);
});

test('a version that is not the contract version fails before anything is packed', () => {
  const dir = copyRepo();
  edit(join(dir, PKG_REL, 'package.json'), (p) => {
    p.version = '0.1.0';
  });
  const r = check(dir);
  assert.equal(r.status, 1, out(r));
  assert.match(out(r), /packages\/contract\/package\.json has version 0\.1\.0, but the contract is interface \d+\.\d+\.\d+ and registry \d+\.\d+\.\d+/);
});

test('"files" and "exports" cannot reach past the contract', () => {
  const cases = [
    [(p) => p.files.push('docs/tools.md'), /"files" in packages\/contract\/package\.json lists docs\/tools\.md, which is not a contract file/],
    [(p) => p.files.splice(p.files.indexOf('contract/snapshots.json'), 1), /"files" in packages\/contract\/package\.json leaves out the contract file contract\/snapshots\.json/],
    [(p) => (p.exports['.'] = './contract/tools.json'), /"exports" in packages\/contract\/package\.json exports \., which is not a contract file/],
    [(p) => delete p.exports['./registry/registry.json'], /"exports" in packages\/contract\/package\.json has no entry for \.\/registry\/registry\.json/],
    [(p) => (p.exports['./contract/tools.json'] = './contract/answers.schema.json'), /maps \.\/contract\/tools\.json to "\.\/contract\/answers\.schema\.json"/],
  ];
  for (const [change, message] of cases) {
    const dir = copyRepo();
    edit(join(dir, PKG_REL, 'package.json'), change);
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
    assert.match(out(r), message);
  }
});

test('a file npm adds on its own, or a contract file that does not match the manifest, fails', () => {
  const withMain = copyRepo();
  edit(join(withMain, PKG_REL, 'package.json'), (p) => {
    p.main = 'index.js';
  });
  writeFileSync(join(withMain, PKG_REL, 'index.js'), 'export {};\n');
  const main = check(withMain);
  assert.equal(main.status, 1, out(main));
  assert.match(out(main), /npm also packs index\.js, which "files" does not list/);

  const changed = copyRepo();
  const snap = `${readFileSync(join(changed, 'contract', 'snapshots.json'), 'utf8')}\n`;
  writeFileSync(join(changed, 'contract', 'snapshots.json'), snap);
  writeFileSync(join(changed, PKG_REL, 'contract', 'snapshots.json'), snap);
  const hash = check(changed);
  assert.equal(hash.status, 1, out(hash));
  assert.match(out(hash), /contract\/snapshots\.json in the package does not match its hash in contract\/manifest\.json/);
});

test('the release check wants the tag of the version, the same contract files and a clean tree', () => {
  const repo = copyRepo();
  // Left in by mistake, it blocks the publish, and a dry run of npm does not say so
  edit(join(repo, PKG_REL, 'package.json'), (p) => {
    p.private = true;
  });
  const git = gitIn(repo);
  const tag = `contract-v${json(join(repo, PKG_REL, 'package.json')).version}`;
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'release');
  git('tag', tag);

  const other = temp('package-other-');
  gitIn(other)('init', '-q');
  const index = join(other, '.git', 'index');
  writeFileSync(index, 'not a real index\n');
  const config = readFileSync(join(other, '.git', 'config'), 'utf8');
  const hookEnv = { ...ENV, GIT_DIR: join(other, '.git'), GIT_INDEX_FILE: index, GIT_WORK_TREE: other, npm_config_dry_run: 'true' };
  const ready = check(repo, ['--release'], hookEnv);
  assert.equal(ready.status, 0, out(ready));
  assert.ok(ready.stdout.includes(`The contract files are the same as at tag ${tag}.`), out(ready));
  assert.ok(ready.stdout.includes('"private": true'), out(ready));
  assert.equal(readFileSync(index, 'utf8'), 'not a real index\n');
  assert.equal(readFileSync(join(other, '.git', 'config'), 'utf8'), config);

  writeFileSync(join(repo, PKG_REL, 'README.md'), 'Edited after the release.\n');
  const dirty = check(repo, ['--release']);
  assert.equal(dirty.status, 1, out(dirty));
  assert.match(out(dirty), /These files go into the package but have uncommitted changes:\n M packages\/contract\/README\.md/);
  git('add', join(PKG_REL, 'README.md'));
  const staged = check(repo, ['--release']);
  assert.equal(staged.status, 1, out(staged));
  assert.match(out(staged), /These files go into the package but have uncommitted changes:\nM  packages\/contract\/README\.md/);
  git('reset', '-q', 'HEAD', '--', join(PKG_REL, 'README.md'));
  git('checkout', '--', join(PKG_REL, 'README.md'));

  const snapshots = join(repo, 'contract', 'snapshots.json');
  const updated = `${readFileSync(snapshots, 'utf8')}\n`;
  writeFileSync(snapshots, updated);
  writeFileSync(join(repo, PKG_REL, 'contract', 'snapshots.json'), updated);
  edit(join(repo, 'contract', 'manifest.json'), (m) => {
    m.files['contract/snapshots.json'] = sha256(readFileSync(snapshots));
  });
  cpSync(join(repo, 'contract', 'manifest.json'), join(repo, PKG_REL, 'contract', 'manifest.json'));
  git('commit', '-q', '-am', 'change the contract');
  const everyday = check(repo);
  assert.equal(everyday.status, 0, out(everyday));
  assert.ok(everyday.stdout.includes(`The contract has changed since tag ${tag} (contract/snapshots.json, contract/manifest.json)`), out(everyday));
  const changed = check(repo, ['--release']);
  assert.equal(changed.status, 1, out(changed));
  assert.ok(out(changed).includes(`contract/snapshots.json is not the same as at tag ${tag}`), out(changed));

  git('tag', '-d', tag);
  const untagged = check(repo, ['--release']);
  assert.equal(untagged.status, 1, out(untagged));
  assert.ok(out(untagged).includes(`There is no tag ${tag}`), out(untagged));
});

test('the release check cannot run outside a git checkout', () => {
  const dir = copyRepo();
  const r = check(dir, ['--release']);
  assert.equal(r.status, 2, out(r));
  assert.match(out(r), /is not a git checkout/);

  const outer = temp('package-outer-');
  gitIn(outer)('init', '-q');
  const nested = join(outer, 'nested');
  mkdirSync(nested);
  for (const part of ['contract', 'registry', 'scripts', 'README.md', 'LICENSE']) {
    cpSync(join(ROOT, part), join(nested, part), { recursive: true });
  }
  mkdirSync(join(nested, 'packages'), { recursive: true });
  cpSync(join(ROOT, PKG_REL), join(nested, PKG_REL), { recursive: true });
  const nestedRes = check(nested, ['--release']);
  assert.equal(nestedRes.status, 2, out(nestedRes));
  assert.match(out(nestedRes), /is not a git checkout/);
});

test('the check preserves npm_config_cache when HOME is not writable', () => {
  const dir = copyRepo();
  const blockedHome = join(temp('package-home-'), 'not-a-dir');
  writeFileSync(blockedHome, 'file');
  const cacheDir = temp('package-cache-');
  const r = check(dir, [], { ...ENV, HOME: blockedHome, npm_config_cache: cacheDir });
  assert.equal(r.status, 0, out(r));
});
