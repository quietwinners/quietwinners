// Round-trip, tamper-detection, drift, and hook-safety tests for scripts/sync-packages.mjs.
// Run with: node --test scripts/test/sync-packages.test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Strip git hook variables so child processes never act on the repository running a hook.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const temp = (prefix) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
};
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const sha256 = (path) => `sha256:${createHash('sha256').update(readFileSync(path)).digest('hex')}`;
const out = (r) => `${r.stdout}\n${r.stderr}`;
const runSync = (repoRoot, ...args) =>
  spawnSync(process.execPath, [join(repoRoot, 'scripts', 'sync-packages.mjs'), ...args], {
    encoding: 'utf8',
    env: ENV,
  });

function copyBuiltSourceRepo() {
  const dir = temp('sync-pkg-src-');
  for (const part of ['contract', 'registry', 'tools', 'scripts']) {
    cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  }
  for (const name of ['contract', 'core', 'renderer']) {
    const src = join(ROOT, 'packages', name);
    const dst = join(dir, 'packages', name);
    mkdirSync(dst, { recursive: true });
    for (const item of ['package.json', 'LICENSE', 'README.md', 'contract', 'registry', 'dist']) {
      if (existsSync(join(src, item))) {
        cpSync(join(src, item), join(dst, item), { recursive: true });
      }
    }
  }
  return dir;
}

test('round-trips all three packages into compiled/ with workspace:* rewrites and verified disk SHA-256 manifests', () => {
  const target = temp('sync-pkg-dst-');
  const to = runSync(ROOT, '--to', target);
  assert.equal(to.status, 0, out(to));

  const check = runSync(ROOT, '--check', target);
  assert.equal(check.status, 0, out(check));

  // Verify rewritten exports, workspace:* dependencies, compiled/ layout, and disk hashes.
  const coreDir = join(target, 'core');
  assert.ok(existsSync(join(coreDir, 'compiled', 'index.js')));
  assert.ok(existsSync(join(coreDir, 'compiled', 'index.d.ts')));
  assert.ok(existsSync(join(coreDir, 'compiled', 'browser.js')));
  assert.ok(existsSync(join(coreDir, 'compiled', 'browser.d.ts')));
  assert.equal(existsSync(join(coreDir, 'dist')), false, 'must place built files in compiled/, not dist/');

  const corePkg = json(join(coreDir, 'package.json'));
  assert.equal(corePkg.private, true);
  assert.equal(corePkg.exports['.'].import, './compiled/index.js');
  assert.equal(corePkg.exports['.'].types, './compiled/index.d.ts');
  assert.equal(corePkg.exports['./browser'].import, './compiled/browser.js');
  assert.equal(corePkg.exports['./browser'].types, './compiled/browser.d.ts');
  assert.equal(corePkg.dependencies['@quietwinners/contract'], 'workspace:*');
  assert.equal('scripts' in corePkg, false);

  const rendererDir = join(target, 'renderer');
  const rendererPkg = json(join(rendererDir, 'package.json'));
  assert.equal(rendererPkg.exports['.'].import, './compiled/index.js');
  assert.equal(rendererPkg.exports['./ssr'].import, './compiled/ssr.js');
  assert.equal(rendererPkg.exports['./report.css'], './compiled/report.css');
  assert.ok(existsSync(join(rendererDir, 'compiled', 'report.css')));

  const contractDir = join(target, 'contract');
  const contractPkg = json(join(contractDir, 'package.json'));
  assert.equal(contractPkg.version, json(join(ROOT, 'contract', 'manifest.json')).interface_version);
  assert.equal(contractPkg.exports['./contract/tools.json'], './contract/tools.json');
  // Tools no server lists yet travel in the copy, outside the contract files.
  assert.equal(contractPkg.exports['./unreleased/tools.json'], './unreleased/tools.json');
  const index = json(join(ROOT, 'tools', 'index.json'));
  const unreleased = json(join(target, 'contract', 'unreleased', 'tools.json'));
  assert.deepEqual(unreleased.tools.map((t) => t.definition.name), index.unreleased);
  assert.equal(existsSync(join(ROOT, 'packages', 'contract', 'unreleased')), false);

  // Every manifest must carry source.commit and exact SHA-256 over final rewritten files on disk.
  for (const subdir of ['contract', 'core', 'renderer']) {
    const dir = join(target, subdir);
    const manifest = json(join(dir, 'manifest.json'));
    assert.ok(manifest.source.commit && manifest.source.commit.length >= 7, `${subdir} missing source.commit`);
    assert.ok(Object.keys(manifest.files).length >= 5, `${subdir} manifest too small`);
    assert.ok('package.json' in manifest.files, `${subdir} manifest must hash rewritten package.json`);
    for (const [rel, hash] of Object.entries(manifest.files)) {
      assert.equal(sha256(join(dir, rel)), hash, `${subdir}/${rel} hash mismatch`);
    }
  }
});

test('detects edited compiled files, edited package.json, deleted files, extra files, and tampered manifests', () => {
  const target = temp('sync-pkg-tamper-');
  assert.equal(runSync(ROOT, '--to', target).status, 0);

  // 1. Tamper compiled JS file
  writeFileSync(join(target, 'core', 'compiled', 'watch.js'), '// tampered\n');
  const editedJs = runSync(ROOT, '--check', target);
  assert.equal(editedJs.status, 1);
  assert.match(out(editedJs), /compiled\/watch\.js was changed after it was synced/);

  // 2. Tamper rewritten package.json
  assert.equal(runSync(ROOT, '--to', target).status, 0);
  const pkgPath = join(target, 'core', 'package.json');
  const pkg = json(pkgPath);
  pkg.dependencies['@quietwinners/contract'] = '1.0.0';
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  const editedPkg = runSync(ROOT, '--check', target);
  assert.equal(editedPkg.status, 1);
  assert.match(out(editedPkg), /package\.json was changed after it was synced/);

  // 3. Delete a synced file
  assert.equal(runSync(ROOT, '--to', target).status, 0);
  rmSync(join(target, 'renderer', 'compiled', 'report.css'));
  const deleted = runSync(ROOT, '--check', target);
  assert.equal(deleted.status, 1);
  assert.match(out(deleted), /compiled\/report\.css is missing from the copy/);

  // 4. Add an unexpected extra file
  assert.equal(runSync(ROOT, '--to', target).status, 0);
  writeFileSync(join(target, 'core', 'compiled', 'stray.js'), 'export const x = 1;\n');
  const extra = runSync(ROOT, '--check', target);
  assert.equal(extra.status, 1);
  assert.match(out(extra), /compiled\/stray\.js exists on disk but is not listed in manifest\.json/);

  // 5. Tamper manifest.json directly to match edited file (must still fail against source)
  assert.equal(runSync(ROOT, '--to', target).status, 0);
  const watchPath = join(target, 'core', 'compiled', 'watch.js');
  writeFileSync(watchPath, '// forged\n');
  const manifestPath = join(target, 'core', 'manifest.json');
  const manifest = json(manifestPath);
  manifest.files['compiled/watch.js'] = sha256(watchPath);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const forged = runSync(ROOT, '--check', target);
  assert.equal(forged.status, 1);
  assert.match(out(forged), /compiled\/watch\.js differs from this repository/);
});

test('detects source drift and refuses unbuilt packages', () => {
  const repo = copyBuiltSourceRepo();
  const target = temp('sync-pkg-drift-');
  assert.equal(runSync(repo, '--to', target).status, 0);

  // Modify source artifact after sync -> --check detects drift
  writeFileSync(join(repo, 'packages', 'core', 'dist', 'watch.js'), '// rebuilt upstream\n');
  const drifted = runSync(repo, '--check', target);
  assert.equal(drifted.status, 1);
  assert.match(out(drifted), /compiled\/watch\.js differs from this repository/);

  // Change a tool without rebuilding -> --to refuses to mix the old contract with new definitions
  const toolPath = join(repo, 'tools', 'get_watchlist.json');
  const releasedPath = join(repo, 'tools', 'get_task_result.json');
  const released = readFileSync(releasedPath, 'utf8');
  writeFileSync(releasedPath, released.replace('"slow": false', '"slow": true'));
  const stale = runSync(repo, '--to', target);
  assert.equal(stale.status, 1);
  assert.match(out(stale), /contract\/tools\.json is out of date with tools\//);
  writeFileSync(releasedPath, released);
  // An unreleased tool is not in the contract, so changing it only shows up as drift in the copy
  writeFileSync(toolPath, readFileSync(toolPath, 'utf8').replace('"always_load": false', '"always_load": true'));
  const changed = runSync(repo, '--check', target);
  assert.equal(changed.status, 1);
  assert.match(out(changed), /unreleased\/tools\.json differs from this repository/);

  // Remove dist/ -> --to refuses to sync
  rmSync(join(repo, 'packages', 'core', 'dist'), { recursive: true, force: true });
  const unbuilt = runSync(repo, '--to', target);
  assert.equal(unbuilt.status, 1);
  assert.match(out(unbuilt), /packages\/core\/dist has no built artifacts/);
});

test('supports --packages subset, --prefix, and --map custom directory mapping', () => {
  const target = temp('sync-pkg-custom-');
  const to = runSync(ROOT, '--to', target, '--packages', 'contract,core', '--map', 'contract=pkg-contract,core=pkg-core');
  assert.equal(to.status, 0, out(to));
  assert.ok(existsSync(join(target, 'pkg-contract', 'manifest.json')));
  assert.ok(existsSync(join(target, 'pkg-core', 'compiled', 'browser.js')));
  assert.equal(existsSync(join(target, 'renderer')), false);

  const ok = runSync(ROOT, '--check', target, '--packages', 'contract,core', '--map', 'contract=pkg-contract,core=pkg-core');
  assert.equal(ok.status, 0, out(ok));

  const prefixed = temp('sync-pkg-prefix-');
  const toPrefixed = runSync(ROOT, '--to', prefixed, '--prefix', 'quietwinners-');
  assert.equal(toPrefixed.status, 0, out(toPrefixed));
  assert.ok(existsSync(join(prefixed, 'quietwinners-contract', 'manifest.json')));
  assert.ok(existsSync(join(prefixed, 'quietwinners-core', 'compiled', 'browser.js')));
  assert.ok(existsSync(join(prefixed, 'quietwinners-renderer', 'compiled', 'report.css')));
  assert.equal(runSync(ROOT, '--check', prefixed, '--prefix', 'quietwinners-').status, 0);
});

test('ignores git variables exported by hooks', () => {
  const other = temp('sync-pkg-other-repo-');
  execFileSync(
    'git',
    ['-C', other, '-c', 'user.name=test', '-c', 'user.email=test@example.com', 'init', '-q'],
    { stdio: 'ignore', env: ENV },
  );
  const beforeConfig = readFileSync(join(other, '.git', 'config'), 'utf8');
  const hookEnv = {
    ...ENV,
    GIT_DIR: join(other, '.git'),
    GIT_INDEX_FILE: join(other, '.git', 'index'),
    GIT_WORK_TREE: other,
  };
  const target = temp('sync-pkg-hook-dst-');
  const to = spawnSync(process.execPath, [join(ROOT, 'scripts', 'sync-packages.mjs'), '--to', target], {
    encoding: 'utf8',
    env: hookEnv,
  });
  assert.equal(to.status, 0, out(to));
  assert.ok(json(join(target, 'core', 'manifest.json')).source.commit);
  assert.equal(readFileSync(join(other, '.git', 'config'), 'utf8'), beforeConfig);
});

test('ignores workspace node_modules inside synced package directories while still failing on stray files', () => {
  const target = temp('sync-pkg-nm-');
  assert.equal(runSync(ROOT, '--to', target).status, 0);

  const nmBin = join(target, 'core', 'node_modules', '.bin');
  mkdirSync(nmBin, { recursive: true });
  writeFileSync(join(nmBin, 'example'), '#!/usr/bin/env node\n');

  const ok = runSync(ROOT, '--check', target);
  assert.equal(ok.status, 0, out(ok));

  writeFileSync(join(target, 'core', 'stray.txt'), 'unexpected\n');
  const fail = runSync(ROOT, '--check', target);
  assert.equal(fail.status, 1);
  assert.match(out(fail), /stray\.txt exists on disk but is not listed in manifest\.json/);
});

test('strips sourceMappingURL comments while skipping .map files and rejects unsafe or overlapping target paths', () => {
  const target = temp('sync-pkg-safety-');
  writeFileSync(join(target, 'sentinel.txt'), 'keep me\n');
  assert.equal(runSync(ROOT, '--to', target).status, 0);

  // Synced JS and d.ts files must not carry dangling sourceMappingURL comments or .map files.
  for (const pkg of ['core', 'renderer']) {
    const manifest = json(join(target, pkg, 'manifest.json'));
    for (const rel of Object.keys(manifest.files)) {
      assert.equal(rel.endsWith('.map'), false, `${pkg}/${rel} must not be synced`);
      if (rel.endsWith('.js') || rel.endsWith('.d.ts') || rel.endsWith('.css')) {
        const text = readFileSync(join(target, pkg, rel), 'utf8');
        assert.equal(
          /sourceMappingURL=/i.test(text),
          false,
          `${pkg}/${rel} must not contain dangling sourceMappingURL comment`,
        );
      }
    }
  }

  // Reject --map core=. and --map core=./ without deleting sentinel.txt in target root.
  for (const badMap of ['core=.', 'core=./', 'core=sub/./nested', 'core=a,renderer=a/', 'core=a,renderer=a/nested']) {
    const res = runSync(ROOT, '--to', target, '--packages', 'core,renderer', '--map', badMap);
    assert.equal(res.status, 2, `Expected exit 2 for --map ${badMap}, got: ${out(res)}`);
    assert.equal(existsSync(join(target, 'sentinel.txt')), true, `sentinel.txt must survive rejected --map ${badMap}`);
  }

  // Reject syncing into a path that overlaps the source repository itself (such as packages/).
  const repo = copyBuiltSourceRepo();
  writeFileSync(join(repo, 'packages', 'core', 'sentinel-src.txt'), 'preserve source\n');
  const selfOverlap = runSync(repo, '--to', join(repo, 'packages'));
  assert.equal(selfOverlap.status, 2, `Expected exit 2 for self-overlapping target, got: ${out(selfOverlap)}`);
  assert.match(out(selfOverlap), /overlaps this source repository/);
  assert.equal(existsSync(join(repo, 'packages', 'core', 'sentinel-src.txt')), true);
});
