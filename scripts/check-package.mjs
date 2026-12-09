#!/usr/bin/env node
// Checks the contract npm package built from packages/contract. It packs the package the way
// npm publish does, installs the tarball into a new temporary project and imports every exported
// file from there, so it sees what someone who installs the package sees.
//
// Usage, run from anywhere:
//   node <this repo>/scripts/check-package.mjs
//       The package must carry exactly the contract files that contract/manifest.json lists, plus
//       the manifest itself, export each one at its path in this repository, and use the contract
//       version as its own version. Each installed file must match this repository byte for byte.
//       The script also says whether the contract still matches the tag of its version
//       (contract-vX.Y.Z).
//   node <this repo>/scripts/check-package.mjs --release
//       The same, but also fail unless the tag of the version exists, the contract files are the
//       same as at that tag, and none of the files that go into the package has uncommitted
//       changes. npm publish runs this before it uploads anything.
// Exit codes: 0 the package is ready; 1 a check failed; 2 the check could not run.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PKG_REL = 'packages/contract';
const PKG_DIR = join(ROOT, 'packages', 'contract');
const MANIFEST = 'contract/manifest.json';
// npm adds these to every package, whatever "files" lists.
const ALWAYS_PACKED = ['LICENSE', 'README.md', 'package.json'];

const args = process.argv.slice(2);
const release = args.includes('--release');
const unknown = args.find((a) => a !== '--release');
if (unknown) {
  console.error(`Unknown argument ${unknown}.`);
  console.error('Usage: check-package.mjs [--release]');
  process.exit(2);
}

// Child processes run without the variables a git hook exports (GIT_DIR, GIT_INDEX_FILE, ...),
// which would point git at the repository running the hook, and without npm_* variables that could
// turn the pack and install below into dry runs or alter their output. Keep cache, config, and
// proxy variables so environments with a read-only HOME can still run npm.
const KEEP_NPM_ENV = new Set([
  'npm_config_cache',
  'npm_config_userconfig',
  'npm_config_globalconfig',
  'npm_config_cafile',
  'npm_config_proxy',
  'npm_config_https_proxy',
  'npm_config_noproxy',
]);
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => {
    const lower = k.toLowerCase();
    if (lower.startsWith('git_')) return false;
    if (lower.startsWith('npm_')) return KEEP_NPM_ENV.has(lower);
    return true;
  }),
);
// When an npm script runs this check, pack and install with that same npm.
const NPM_CLI = /npm-cli\.[cm]?js$/.test(process.env.npm_execpath ?? '') ? process.env.npm_execpath : null;
const MAX_BUFFER = 64 * 1024 * 1024;

const run = (cmd, argv, cwd, encoding = 'utf8') => spawnSync(cmd, argv, { cwd, env: ENV, encoding, maxBuffer: MAX_BUFFER });
function npm(argv, cwd) {
  if (NPM_CLI) return run(process.execPath, [NPM_CLI, ...argv], cwd);
  const windows = process.platform === 'win32';
  return spawnSync(windows ? 'npm.cmd' : 'npm', argv, { cwd, env: ENV, encoding: 'utf8', maxBuffer: MAX_BUFFER, shell: windows });
}
const git = (argv, encoding) => run('git', ['-C', ROOT, ...argv], ROOT, encoding);
const sha256 = (buf) => `sha256:${createHash('sha256').update(buf).digest('hex')}`;
const readJson = (base, path) => JSON.parse(readFileSync(join(base, path), 'utf8'));

function cannotRun(message, result) {
  console.error(message);
  const detail = `${result?.stderr ?? ''}${result?.error ? `\n${result.error.message}` : ''}`.trim();
  if (detail) console.error(detail);
  return 2;
}

function fail(problems) {
  for (const p of problems) console.error(p);
  console.error(`The npm package is not ready${release ? ' to publish' : ''}: fix the problems above.`);
  return 1;
}

// Lists what `actual` leaves out of, or adds to, `expected`.
function compare(actual, expected, leavesOut, adds) {
  return [
    ...expected.filter((p) => !actual.includes(p)).map(leavesOut),
    ...actual.filter((p) => !expected.includes(p)).map(adds),
  ];
}

// Compares the contract files with the tag of the package version.
function compareWithTag(tag, contract) {
  const top = git(['rev-parse', '--show-toplevel']);
  if (top.error || top.status !== 0 || !top.stdout.trim()) return { state: 'no-git' };
  try {
    if (realpathSync(top.stdout.trim()) !== realpathSync(ROOT)) return { state: 'no-git' };
  } catch {
    return { state: 'no-git' };
  }
  if (git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`]).status !== 0) return { state: 'missing' };
  const differing = contract.filter((path) => {
    const tagged = git(['show', `refs/tags/${tag}:${path}`], 'buffer');
    return tagged.status !== 0 || !tagged.stdout.equals(readFileSync(join(ROOT, path)));
  });
  return { state: differing.length ? 'differs' : 'matches', differing };
}

// Run by the temporary project: resolves and imports each exported file, and tries paths that
// must stay out of reach.
const CONSUMER = `import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [exported, hidden] = process.argv.slice(2).map((a) => JSON.parse(a));
const result = { imported: {}, hidden: {} };
for (const spec of exported) {
  try {
    const path = fileURLToPath(import.meta.resolve(spec));
    const { default: data } = await import(spec, { with: { type: 'json' } });
    const same = JSON.stringify(data) === JSON.stringify(JSON.parse(readFileSync(path, 'utf8')));
    result.imported[spec] = { path, same };
  } catch (e) {
    result.imported[spec] = { error: e.code ?? e.message };
  }
}
for (const spec of hidden) {
  try {
    import.meta.resolve(spec);
    result.hidden[spec] = 'resolved';
  } catch (e) {
    result.hidden[spec] = e.code ?? e.message;
  }
}
process.stdout.write(JSON.stringify(result));
`;

function main() {
  const pkg = readJson(PKG_DIR, 'package.json');
  const manifest = readJson(ROOT, MANIFEST);
  const contract = [...Object.keys(manifest.files), MANIFEST];
  const files = Array.isArray(pkg.files) ? pkg.files : [];
  const tag = `contract-v${pkg.version}`;

  const problems = [];
  if (pkg.version !== manifest.interface_version || pkg.version !== manifest.registry_version) {
    problems.push(
      `${PKG_REL}/package.json has version ${pkg.version}, but the contract is interface ${manifest.interface_version} and registry ${manifest.registry_version}. The package version is the contract version: change them together.`,
    );
  }
  problems.push(
    ...compare(
      files,
      contract,
      (p) => `"files" in ${PKG_REL}/package.json leaves out the contract file ${p}.`,
      (p) => `"files" in ${PKG_REL}/package.json lists ${p}, which is not a contract file.`,
    ),
  );
  const exportsWanted = Object.fromEntries([...contract, 'package.json'].map((p) => [`./${p}`, `./${p}`]));
  const exportsGiven = pkg.exports !== null && typeof pkg.exports === 'object' ? pkg.exports : {};
  for (const key of new Set([...Object.keys(exportsWanted), ...Object.keys(exportsGiven)])) {
    if (!(key in exportsGiven)) problems.push(`"exports" in ${PKG_REL}/package.json has no entry for ${key}.`);
    else if (!(key in exportsWanted)) problems.push(`"exports" in ${PKG_REL}/package.json exports ${key}, which is not a contract file.`);
    else if (exportsGiven[key] !== exportsWanted[key]) problems.push(`"exports" in ${PKG_REL}/package.json maps ${key} to ${JSON.stringify(exportsGiven[key])}; map it to "${exportsWanted[key]}".`);
  }
  if (problems.length) return fail(problems);

  const packedWanted = [...ALWAYS_PACKED, ...files];
  const tagged = compareWithTag(tag, contract);
  if (release) {
    if (tagged.state === 'no-git') return cannotRun(`${ROOT} is not a git checkout, so the release check cannot compare the contract with tag ${tag}.`);
    if (tagged.state === 'missing') problems.push(`There is no tag ${tag}: tag the contract release before publishing it.`);
    for (const p of tagged.differing ?? []) problems.push(`${p} is not the same as at tag ${tag}: release the changed contract under a new version first.`);
    const trackedPaths = [...packedWanted.map((p) => `${PKG_REL}/${p}`), ...contract];
    const status = git(['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--', ...trackedPaths]);
    if (status.error || status.status !== 0) return cannotRun('git status failed.', status);
    if (status.stdout.trim()) problems.push(`These files go into the package but have uncommitted changes:\n${status.stdout.trimEnd()}`);
    if (problems.length) return fail(problems);
  }

  const work = realpathSync(mkdtempSync(join(tmpdir(), 'qw-package-')));
  try {
    const packed = npm(['pack', '--json', '--dry-run=false', '--ignore-scripts', '--pack-destination', work], PKG_DIR);
    if (packed.error || packed.status !== 0) return cannotRun('npm pack failed.', packed);
    let info;
    try {
      [info] = JSON.parse(packed.stdout);
    } catch {
      return cannotRun(`npm pack did not print the JSON summary this check reads:\n${packed.stdout}`);
    }
    problems.push(
      ...compare(
        info.files.map((f) => f.path),
        packedWanted,
        (p) => `npm leaves ${p} out of the package.`,
        (p) => `npm also packs ${p}, which "files" does not list.`,
      ),
    );

    const project = join(work, 'project');
    mkdirSync(project);
    writeFileSync(join(project, 'package.json'), `${JSON.stringify({ name: 'package-check', private: true, type: 'module' })}\n`);
    const tarball = join(work, info.filename);
    const installed = npm(['install', tarball, '--dry-run=false', '--offline', '--no-audit', '--no-fund', '--ignore-scripts', '--no-save', '--no-package-lock'], project);
    if (installed.error || installed.status !== 0) return cannotRun(`npm could not install ${info.filename} into a new project.`, installed);

    const dir = join(project, 'node_modules', ...pkg.name.split('/'));
    const onDisk = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join('/'));
    problems.push(
      ...compare(
        onDisk,
        packedWanted,
        (p) => `The installed package has no ${p}.`,
        (p) => `The installed package also has ${p}.`,
      ),
    );
    for (const p of ALWAYS_PACKED.filter((f) => onDisk.includes(f))) {
      if (!readFileSync(join(dir, p)).equals(readFileSync(join(PKG_DIR, p)))) problems.push(`${p} in the package differs from ${PKG_REL}.`);
    }

    writeFileSync(join(project, 'consumer.mjs'), CONSUMER);
    const exported = [...files, 'package.json'].map((p) => `${pkg.name}/${p}`);
    const hidden = [pkg.name, `${pkg.name}/README.md`, `${pkg.name}/tools/index.json`];
    const consumed = run(process.execPath, [join(project, 'consumer.mjs'), JSON.stringify(exported), JSON.stringify(hidden)], project);
    if (consumed.error || consumed.status !== 0) return cannotRun('The test project could not run its imports.', consumed);
    const result = JSON.parse(consumed.stdout);
    for (const p of [...files, 'package.json']) {
      const spec = `${pkg.name}/${p}`;
      const got = result.imported[spec];
      if (!got || got.error) {
        problems.push(`A project cannot import ${spec}: ${got?.error ?? 'no result'}.`);
        continue;
      }
      const path = realpathSync(got.path);
      if (path !== join(dir, ...p.split('/'))) problems.push(`${spec} resolves to ${path}, not to ${p} in the package.`);
      if (!got.same) problems.push(`Importing ${spec} as JSON gives different data from the file.`);
      const bytes = readFileSync(path);
      const sourcePath = p === 'package.json' ? join(PKG_DIR, p) : join(ROOT, p);
      if (!bytes.equals(readFileSync(sourcePath))) problems.push(`${p} in the package differs from this repository.`);
      if (manifest.files[p] && sha256(bytes) !== manifest.files[p]) problems.push(`${p} in the package does not match its hash in ${MANIFEST}: run npm run build.`);
    }
    for (const spec of hidden) {
      if (result.hidden[spec] !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
        problems.push(`A project resolving ${spec} gets ${result.hidden[spec]} instead of ERR_PACKAGE_PATH_NOT_EXPORTED.`);
      }
    }
    if (problems.length) return fail(problems);

    const size = `${(info.size / 1000).toFixed(1)} kB packed`;
    console.log(`The npm package ${pkg.name}@${pkg.version} carries the ${contract.length} contract files with ${ALWAYS_PACKED.join(', ')} (${size}), and a project that installs it imports each contract file at its path.`);
    const tagNote = {
      matches: `The contract files are the same as at tag ${tag}.`,
      differs: `The contract has changed since tag ${tag} (${(tagged.differing ?? []).join(', ')}): publish it only under a new contract version.`,
      missing: `This checkout has no tag ${tag} yet: tag the contract release (or fetch tags) before publishing it.`,
      'no-git': `This is not a git checkout, so the contract was not compared with tag ${tag}.`,
    };
    console.log(tagNote[tagged.state]);
    if (release && pkg.private === true) {
      console.log(`Note: ${PKG_REL}/package.json still has "private": true, which blocks npm publish (npm publish --dry-run does not check this). Remove "private" in the release commit before publishing.`);
    }
    return 0;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

try {
  process.exit(main());
} catch (error) {
  process.exit(cannotRun('The package check hit an unexpected error.', { error }));
}
