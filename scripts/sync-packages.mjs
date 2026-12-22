#!/usr/bin/env node
// Copies built shared packages (@quietwinners/contract, @quietwinners/core, @quietwinners/renderer)
// into another project directory and checks synced copies against their manifests and this
// repository. Built JS, .d.ts, and CSS artifacts are placed under a non-gitignored `compiled/`
// folder, `package.json` exports are rewritten to `./compiled/...`, intra-package `@quietwinners/*`
// dependencies are rewritten to `"workspace:*"`, and `manifest.json` records `source.commit` and
// SHA-256 hashes over the final rewritten files on disk. The contract copy also gets
// `unreleased/tools.json`: the tools that have a definition here but that no server lists yet, for a
// project that already implements them. That file is in neither `contract/` nor the npm package.
//
// Usage, run from anywhere:
//   node <this repo>/scripts/sync-packages.mjs --to <dir> [--packages <list>] [--prefix <str>] [--map <spec>]
//       Sync the built packages into <dir>/<target> and write <dir>/<target>/manifest.json.
//   node <this repo>/scripts/sync-packages.mjs --check <dir> [--packages <list>] [--prefix <str>] [--map <spec>]
//       Verify that each synced copy matches its manifest (no missing, edited, or stray files)
//       and matches this repository's current built artifacts.
//
// Options:
//   --packages contract,core,renderer   Subset of packages to sync or check (default: all three).
//   --prefix <str>                      Optional prefix prepended to default subdirectory names
//                                       (defaults without prefix: contract, core, renderer).
//   --map contract=dir,core=dir         Override target subdirectory names explicitly.
// Exit codes: 0 in sync; 1 out of sync or unbuilt; 2 usage error or check could not run.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContract, buildUnreleased, loadContract } from './lib/contract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UNRELEASED = 'unreleased/tools.json';
const SCOPE_PREFIX = '@quietwinners/';
const DEFAULT_PACKAGES = [
  { key: 'contract', name: '@quietwinners/contract', srcDir: 'packages/contract', targetDir: 'contract', mode: 'contract' },
  { key: 'core', name: '@quietwinners/core', srcDir: 'packages/core', targetDir: 'core', mode: 'compiled' },
  { key: 'renderer', name: '@quietwinners/renderer', srcDir: 'packages/renderer', targetDir: 'renderer', mode: 'compiled' },
];
const COPY_DOCS = ['LICENSE', 'README.md'];
const SKIP_DIST_SUFFIXES = ['.tsbuildinfo', '.map'];
const SOURCE_MAP_COMMENT_EXTS = ['.js', '.mjs', '.cjs', '.d.ts', '.css'];

// Git calls inspect this repository by path. Drop git hook variables (GIT_DIR, GIT_INDEX_FILE, ...)
// so running inside another repository's hook never reads or touches that repository.
const GIT_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (args, options = {}) => execFileSync('git', ['-C', ROOT, ...args], { env: GIT_ENV, ...options });
const sha256 = (buf) => `sha256:${createHash('sha256').update(buf).digest('hex')}`;

function usage(message) {
  console.error(message);
  console.error('Usage: sync-packages.mjs (--to <dir> | --check <dir>) [--packages <list>] [--prefix <str>] [--map <spec>]');
  process.exit(2);
}

function parseArgs(argv) {
  let to = null;
  let check = null;
  let packagesArg = null;
  let prefixArg = null;
  let mapArg = null;
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--to' || flag === '--check' || flag === '--packages' || flag === '--prefix' || flag === '--map') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) usage(`${flag} needs a value.`);
      if (flag === '--to') to = value;
      else if (flag === '--check') check = value;
      else if (flag === '--packages') packagesArg = value;
      else if (flag === '--prefix') prefixArg = value;
      else mapArg = value;
      i += 1;
    } else {
      usage(`Unknown argument: ${flag}`);
    }
  }
  if (!!to === !!check) usage('Give exactly one of --to and --check.');
  return { to, check, packagesArg, prefixArg, mapArg };
}

function canonicalPath(p) {
  const abs = resolve(p);
  const suffix = [];
  let cur = abs;
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    suffix.unshift(cur.slice(parent.length + (parent.endsWith(sep) ? 0 : 1)));
    cur = parent;
  }
  let base = cur;
  try {
    base = realpathSync(cur);
  } catch {
    base = cur;
  }
  return suffix.length ? join(base, ...suffix) : base;
}

function pathsOverlap(a, b) {
  const ra = canonicalPath(a);
  const rb = canonicalPath(b);
  if (ra === rb) return true;
  const relAB = relative(ra, rb);
  const relBA = relative(rb, ra);
  return (
    (relAB !== '' && !relAB.startsWith('..') && !isAbsolute(relAB)) ||
    (relBA !== '' && !relBA.startsWith('..') && !isAbsolute(relBA))
  );
}

function stripSourceMappingUrl(rel, buf) {
  if (!SOURCE_MAP_COMMENT_EXTS.some((ext) => rel.endsWith(ext))) return buf;
  const text = buf.toString('utf8');
  const stripped = text
    .replace(/^[ \t]*\/\/[#@][ \t]*sourceMappingURL=.*(?:\r?\n|$)/gm, '')
    .replace(/^[ \t]*\/\*[#@][ \t]*sourceMappingURL=.*?\*\/[ \t]*(?:\r?\n|$)/gm, '');
  return stripped === text ? buf : Buffer.from(stripped, 'utf8');
}

function normalizeTargetSubdir(raw, flagName) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('\\') || trimmed.startsWith('/') || isAbsolute(trimmed)) {
    usage(`Invalid target subdirectory "${raw}" in ${flagName}.`);
  }
  const segments = trimmed.split('/').filter((seg) => seg.length > 0);
  if (segments.length === 0 || segments.some((seg) => seg === '.' || seg === '..')) {
    usage(`Invalid target subdirectory "${raw}" in ${flagName}.`);
  }
  return segments.join('/');
}

function selectPackages(packagesArg, prefixArg, mapArg, targetRoot) {
  if (prefixArg && (prefixArg.includes('..') || prefixArg.includes('/') || prefixArg.includes('\\') || prefixArg === '.')) {
    usage(`Invalid --prefix "${prefixArg}".`);
  }
  const byKey = new Map(
    DEFAULT_PACKAGES.map((p) => [p.key, { ...p, targetDir: prefixArg ? `${prefixArg}${p.targetDir}` : p.targetDir }]),
  );
  const byName = new Map(DEFAULT_PACKAGES.map((p) => [p.name, p.key]));
  const resolveKey = (raw) => {
    const trimmed = raw.trim();
    if (byKey.has(trimmed)) return trimmed;
    if (byName.has(trimmed)) return byName.get(trimmed);
    usage(`Unknown package "${trimmed}". Expected one of: ${DEFAULT_PACKAGES.map((p) => p.key).join(', ')}.`);
  };

  if (mapArg) {
    for (const pair of mapArg.split(',')) {
      const idx = pair.indexOf('=');
      if (idx <= 0 || idx === pair.length - 1) usage(`Invalid --map entry "${pair}". Use <package>=<subdir>.`);
      const key = resolveKey(pair.slice(0, idx));
      const subdir = normalizeTargetSubdir(pair.slice(idx + 1), '--map');
      byKey.get(key).targetDir = subdir;
    }
  }

  const baseDir = canonicalPath(targetRoot);
  if (baseDir === dirname(baseDir)) {
    usage(`Refusing to target filesystem root "${baseDir}".`);
  }

  const keys = packagesArg ? packagesArg.split(',').map(resolveKey) : DEFAULT_PACKAGES.map((p) => p.key);
  const uniqueKeys = [...new Set(keys)];
  const resolvedTargets = [];
  const selected = [];
  for (const key of uniqueKeys) {
    const entry = byKey.get(key);
    const normalizedSubdir = normalizeTargetSubdir(entry.targetDir, '--prefix/--map');
    const destDir = canonicalPath(join(baseDir, normalizedSubdir));
    const relToBase = relative(baseDir, destDir);
    if (!relToBase || relToBase === '.' || relToBase.startsWith('..') || isAbsolute(relToBase)) {
      usage(`Target subdirectory "${entry.targetDir}" must resolve strictly inside "${baseDir}".`);
    }
    if (pathsOverlap(destDir, ROOT)) {
      usage(`Refusing to target "${destDir}" because it overlaps this source repository "${ROOT}".`);
    }
    for (const prev of resolvedTargets) {
      if (prev.destDir === destDir) {
        usage(`Duplicate target subdirectory "${normalizedSubdir}".`);
      }
      if (pathsOverlap(prev.destDir, destDir)) {
        usage(`Overlapping target subdirectories "${prev.subdir}" and "${normalizedSubdir}".`);
      }
    }
    entry.targetDir = relToBase.split(sep).join('/');
    resolvedTargets.push({ subdir: entry.targetDir, destDir });
    selected.push(entry);
  }
  return selected;
}

function walkFiles(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walkFiles(full, base, out);
    } else if (entry.isFile()) {
      out.push(relative(base, full).split(sep).join('/'));
    }
  }
  return out;
}

function rewriteExportValue(value) {
  if (typeof value === 'string') {
    return value.startsWith('./dist/') ? `./compiled/${value.slice('./dist/'.length)}` : value;
  }
  if (Array.isArray(value)) return value.map(rewriteExportValue);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = rewriteExportValue(v);
    return out;
  }
  return value;
}

function collectExportTargets(value, out = []) {
  if (typeof value === 'string') {
    if (value.startsWith('./')) out.push(value.slice(2));
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectExportTargets(item, out);
    return out;
  }
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectExportTargets(v, out);
  }
  return out;
}

// A subpath pattern ("compiled/report/*.js") needs at least one matching file.
function hasExportTarget(files, target) {
  const star = target.indexOf('*');
  if (star < 0) return files.has(target);
  const [head, tail] = [target.slice(0, star), target.slice(star + 1)];
  return [...files.keys()].some(
    (rel) => rel.length > head.length + tail.length && rel.startsWith(head) && rel.endsWith(tail),
  );
}

function rewriteWorkspaceDeps(deps) {
  if (!deps || typeof deps !== 'object') return undefined;
  const out = {};
  for (const [name, version] of Object.entries(deps)) {
    out[name] = name.startsWith(SCOPE_PREFIX) ? 'workspace:*' : version;
  }
  return out;
}

function rewritePackageJson(rawPkg, mode) {
  const next = {
    name: rawPkg.name,
    version: rawPkg.version,
    private: true,
    ...(rawPkg.description ? { description: rawPkg.description } : {}),
    ...(rawPkg.license ? { license: rawPkg.license } : {}),
    ...(rawPkg.type ? { type: rawPkg.type } : {}),
  };
  if (rawPkg.exports !== undefined) {
    next.exports = mode === 'compiled' ? rewriteExportValue(rawPkg.exports) : rawPkg.exports;
  }
  if (Array.isArray(rawPkg.files)) {
    next.files = mode === 'compiled'
      ? rawPkg.files.map((entry) => (entry === 'dist' || entry === 'dist/' ? 'compiled/' : entry))
      : [...rawPkg.files];
  }
  if (rawPkg.peerDependencies) next.peerDependencies = rewriteWorkspaceDeps(rawPkg.peerDependencies);
  if (rawPkg.dependencies) next.dependencies = rewriteWorkspaceDeps(rawPkg.dependencies);
  if (rawPkg.optionalDependencies) next.optionalDependencies = rewriteWorkspaceDeps(rawPkg.optionalDependencies);
  if (rawPkg.engines) next.engines = rawPkg.engines;
  return `${JSON.stringify(next, null, 2)}\n`;
}

function readRootContractManifest() {
  const manifestPath = join(ROOT, 'contract', 'manifest.json');
  if (!existsSync(manifestPath)) {
    console.error('Missing contract/manifest.json: run npm run build first.');
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  for (const [rel, expectedHash] of Object.entries(manifest.files ?? {})) {
    const full = join(ROOT, rel);
    if (!existsSync(full) || sha256(readFileSync(full)) !== expectedHash) {
      console.error(`${rel} does not match contract/manifest.json: run npm run build first.`);
      process.exit(1);
    }
  }
  return manifest;
}

// Built from tools/ on the spot, so the released tools are built too and compared with the committed
// contract: a copy never mixes two states of tools/.
function unreleasedTools() {
  const source = loadContract(ROOT);
  const released = buildContract(source);
  const unreleased = buildUnreleased(source);
  const committed = readFileSync(join(ROOT, 'contract', 'tools.json'), 'utf8');
  if (released.problems.length || unreleased.problems.length || `${JSON.stringify(released.contract, null, 2)}\n` !== committed) {
    console.error('contract/tools.json is out of date with tools/: run npm run build first.');
    process.exit(1);
  }
  return Buffer.from(`${JSON.stringify(unreleased.contract, null, 2)}\n`, 'utf8');
}

function preparePackage(pkgSpec, contractManifest) {
  const pkgRoot = join(ROOT, pkgSpec.srcDir);
  const pkgJsonPath = join(pkgRoot, 'package.json');
  if (!existsSync(pkgJsonPath)) {
    console.error(`Missing ${pkgSpec.srcDir}/package.json.`);
    process.exit(1);
  }
  const rawPkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
  const files = new Map();

  if (pkgSpec.mode === 'contract') {
    const contractFiles = [...Object.keys(contractManifest.files), 'contract/manifest.json'];
    for (const rel of contractFiles) {
      const full = join(pkgRoot, rel);
      const rootFull = join(ROOT, rel);
      if (!existsSync(full)) {
        console.error(`${pkgSpec.srcDir}/${rel} is missing: run npm run build first.`);
        process.exit(1);
      }
      const bytes = readFileSync(full);
      if (!bytes.equals(readFileSync(rootFull))) {
        console.error(`${pkgSpec.srcDir}/${rel} differs from ${rel}: run npm run build first.`);
        process.exit(1);
      }
      files.set(rel, bytes);
    }
    files.set(UNRELEASED, unreleasedTools());
    rawPkg.exports = { ...rawPkg.exports, [`./${UNRELEASED}`]: `./${UNRELEASED}` };
    rawPkg.files = [...rawPkg.files, UNRELEASED];
  } else {
    const distDir = join(pkgRoot, 'dist');
    const distFiles = walkFiles(distDir).filter(
      (rel) => !SKIP_DIST_SUFFIXES.some((suffix) => rel.endsWith(suffix)),
    );
    if (!distFiles.length) {
      console.error(`${pkgSpec.srcDir}/dist has no built artifacts: run npm run build first.`);
      process.exit(1);
    }
    for (const rel of distFiles) {
      files.set(`compiled/${rel}`, stripSourceMappingUrl(rel, readFileSync(join(distDir, rel))));
    }
  }

  for (const doc of COPY_DOCS) {
    const full = join(pkgRoot, doc);
    if (existsSync(full)) files.set(doc, readFileSync(full));
  }

  const rewrittenPkgText = rewritePackageJson(rawPkg, pkgSpec.mode);
  files.set('package.json', Buffer.from(rewrittenPkgText, 'utf8'));

  const rewrittenPkg = JSON.parse(rewrittenPkgText);
  for (const target of collectExportTargets(rewrittenPkg.exports)) {
    if (!hasExportTarget(files, target)) {
      console.error(`${pkgSpec.name} export target "${target}" was not built: run npm run build first.`);
      process.exit(1);
    }
  }

  const sortedFiles = new Map([...files.entries()].sort(([a], [b]) => a.localeCompare(b)));
  return {
    spec: pkgSpec,
    name: rewrittenPkg.name,
    version: rewrittenPkg.version,
    files: sortedFiles,
  };
}

function sourceCommit() {
  try {
    return git(['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function sourceDirty(selected) {
  try {
    const paths = ['contract', 'registry', 'tools', ...selected.map((p) => p.srcDir)];
    return git(['status', '--porcelain', '--', ...paths], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== '';
  } catch {
    return null;
  }
}

function syncTo(dir, prepared, contractManifest, selected) {
  const baseDir = resolve(dir);
  const commit = sourceCommit();
  const dirty = sourceDirty(selected);

  for (const pkg of prepared) {
    const destDir = join(baseDir, pkg.spec.targetDir);
    rmSync(destDir, { recursive: true, force: true });
    mkdirSync(destDir, { recursive: true });

    for (const [rel, buf] of pkg.files) {
      const full = join(destDir, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, buf);
    }

    // Hash the final rewritten files as written on disk.
    const onDisk = walkFiles(destDir).filter((rel) => rel !== 'manifest.json').sort();
    const hashes = Object.fromEntries(onDisk.map((rel) => [rel, sha256(readFileSync(join(destDir, rel)))]));
    const manifest = {
      package: pkg.name,
      version: pkg.version,
      interface_version: contractManifest.interface_version,
      registry_version: contractManifest.registry_version,
      source: {
        commit,
        dirty,
      },
      files: hashes,
    };
    writeFileSync(join(destDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`Synced ${pkg.name}@${pkg.version} (${onDisk.length} files) to ${destDir}.`);
  }
}

function checkDir(dir, prepared, contractManifest) {
  const baseDir = resolve(dir);
  const problems = [];

  for (const pkg of prepared) {
    const destDir = join(baseDir, pkg.spec.targetDir);
    const label = `${pkg.spec.targetDir} (${pkg.name})`;
    const manifestPath = join(destDir, 'manifest.json');
    if (!existsSync(manifestPath)) {
      problems.push(`${label}: manifest.json is missing`);
      continue;
    }

    let copy;
    try {
      copy = JSON.parse(readFileSync(manifestPath, 'utf8'));
    } catch {
      problems.push(`${label}: manifest.json is not valid JSON`);
      continue;
    }

    if (copy.package !== pkg.name) {
      problems.push(`${label}: manifest package is ${copy.package}, expected ${pkg.name}`);
    }
    if (copy.version !== pkg.version) {
      problems.push(`${label}: manifest version is ${copy.version}, expected ${pkg.version}`);
    }
    if (copy.interface_version !== contractManifest.interface_version) {
      problems.push(
        `${label}: interface_version is ${copy.interface_version} in the copy and ${contractManifest.interface_version} here`,
      );
    }
    if (copy.registry_version !== contractManifest.registry_version) {
      problems.push(
        `${label}: registry_version is ${copy.registry_version} in the copy and ${contractManifest.registry_version} here`,
      );
    }

    const copyFiles = copy.files && typeof copy.files === 'object' ? copy.files : {};
    const onDisk = new Set(walkFiles(destDir).filter((rel) => rel !== 'manifest.json'));

    for (const [rel, recordedHash] of Object.entries(copyFiles)) {
      const full = join(destDir, rel);
      if (!existsSync(full)) {
        problems.push(`${label}: ${rel} is missing from the copy`);
      } else if (sha256(readFileSync(full)) !== recordedHash) {
        problems.push(`${label}: ${rel} was changed after it was synced`);
      }
    }
    for (const rel of onDisk) {
      if (!(rel in copyFiles)) {
        problems.push(`${label}: ${rel} exists on disk but is not listed in manifest.json`);
      }
    }

    for (const [rel, expectedBuf] of pkg.files) {
      const expectedHash = sha256(expectedBuf);
      if (!(rel in copyFiles)) {
        problems.push(`${label}: ${rel} is missing from manifest.json`);
      } else if (copyFiles[rel] !== expectedHash) {
        problems.push(`${label}: ${rel} differs from this repository`);
      }
    }
    for (const rel of Object.keys(copyFiles)) {
      if (!pkg.files.has(rel)) {
        problems.push(`${label}: ${rel} is in the copy but not in this repository`);
      }
    }
  }

  if (problems.length) {
    for (const p of problems) console.error(p);
    console.error(`Synced packages in ${baseDir} are out of sync: run sync-packages.mjs --to ${dir}.`);
    process.exit(1);
  }
  console.log(
    `All ${prepared.length} synced package(s) in ${baseDir} match this repository (interface ${contractManifest.interface_version}, registry ${contractManifest.registry_version}).`,
  );
}

const { to, check, packagesArg, prefixArg, mapArg } = parseArgs(process.argv.slice(2));
const selected = selectPackages(packagesArg, prefixArg, mapArg, to ?? check);
const contractManifest = readRootContractManifest();
const prepared = selected.map((spec) => preparePackage(spec, contractManifest));

if (to) {
  syncTo(to, prepared, contractManifest, selected);
} else {
  checkDir(check, prepared, contractManifest);
}
