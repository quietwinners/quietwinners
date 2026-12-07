#!/usr/bin/env node
// Copies the contract (the registry, the tool definitions, the closure snapshots and the answer
// schemas, with their manifest) into another project, and checks such a copy.
//
// Usage, run from anywhere:
//   node <this repo>/scripts/sync-contract.mjs --to <dir>
//       Copy the contract files from this repository's working tree into <dir>, keeping their
//       paths (<dir>/registry/registry.json, <dir>/contract/tools.json, ...), and write
//       <dir>/manifest.json with the versions, the SHA-256 of each file and where they came from.
//   node <this repo>/scripts/sync-contract.mjs --check <dir>
//       Check that the files in <dir> match its manifest, and that the manifest matches this
//       repository's working tree.
//   node <this repo>/scripts/sync-contract.mjs --check <dir> --tag <tag>
//       The same, but compare with the files of a tagged release instead of the working tree.
// Exit codes: 0 in sync; 1 out of sync; 2 the check could not run.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = 'contract/manifest.json';
// Git calls read this repository by path. Variables a git hook exports (GIT_DIR, GIT_INDEX_FILE, ...)
// would point them at whatever repository runs the hook, so they are dropped.
const GIT_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (args, options = {}) => execFileSync('git', ['-C', ROOT, ...args], { env: GIT_ENV, ...options });
const sha256 = (buf) => `sha256:${createHash('sha256').update(buf).digest('hex')}`;

function arg(name) {
  const at = process.argv.indexOf(name);
  if (at === -1) return null;
  const value = process.argv[at + 1];
  if (!value || value.startsWith('--')) usage(`${name} needs a value`);
  return value;
}
function usage(message) {
  console.error(message);
  console.error('Usage: sync-contract.mjs --to <dir> | --check <dir> [--tag <tag>]');
  process.exit(2);
}

// Reads a file of this repository from the working tree, or from a tag.
function source(tag) {
  if (!tag) {
    return (path) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path)) : null);
  }
  try {
    git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], { stdio: 'ignore' });
  } catch {
    console.error(`No tag ${tag} in ${ROOT}.`);
    process.exit(2);
  }
  return (path) => {
    try {
      return git(['show', `refs/tags/${tag}:${path}`], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    } catch {
      return null;
    }
  };
}

function commitOf(tag) {
  try {
    return git(['rev-parse', tag ? `refs/tags/${tag}^{commit}` : 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function readManifest(read, where) {
  const raw = read(MANIFEST);
  if (raw === null) {
    console.error(`${where} has no ${MANIFEST}: build the contract first (npm run build).`);
    process.exit(2);
  }
  return JSON.parse(raw.toString('utf8'));
}

const to = arg('--to');
const check = arg('--check');
const tag = arg('--tag');
if (!!to === !!check) usage('Give exactly one of --to and --check.');
if (to && tag) usage('--tag only works with --check.');

const read = source(tag);
const manifest = readManifest(read, tag ? `Tag ${tag}` : ROOT);
for (const [path, hash] of Object.entries(manifest.files)) {
  const buf = read(path);
  if (buf === null || sha256(buf) !== hash) {
    console.error(`${path} does not match ${MANIFEST}${tag ? ` at ${tag}` : ''}: run npm run build in this repository.`);
    process.exit(1);
  }
}

if (to) {
  const dir = resolve(to);
  for (const path of Object.keys(manifest.files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), read(path));
  }
  const copy = { ...manifest, source: { commit: commitOf(null), dirty: dirty() } };
  writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(copy, null, 2)}\n`);
  console.log(`Copied ${Object.keys(manifest.files).length} contract files to ${dir} (interface ${manifest.interface_version}, registry ${manifest.registry_version}).`);
  process.exit(0);
}

// --check
const dir = resolve(check);
const copyPath = join(dir, 'manifest.json');
if (!existsSync(copyPath)) {
  console.error(`${copyPath} is missing: run sync-contract.mjs --to ${check}.`);
  process.exit(1);
}
const copy = JSON.parse(readFileSync(copyPath, 'utf8'));
const problems = [];
for (const [path, hash] of Object.entries(copy.files ?? {})) {
  const full = join(dir, path);
  if (!existsSync(full)) problems.push(`${path} is missing from the copy`);
  else if (sha256(readFileSync(full)) !== hash) problems.push(`${path} was changed after it was copied`);
}
for (const key of ['interface_version', 'registry_version']) {
  if (copy[key] !== manifest[key]) problems.push(`${key} is ${copy[key]} in the copy and ${manifest[key]} ${tag ? `at ${tag}` : 'here'}`);
}
for (const [path, hash] of Object.entries(manifest.files)) {
  if (copy.files?.[path] !== hash) problems.push(`${path} differs from ${tag ? `tag ${tag}` : 'this repository'}`);
}
for (const path of Object.keys(copy.files ?? {})) {
  if (!(path in manifest.files)) problems.push(`${path} is in the copy but not in ${tag ? `tag ${tag}` : 'this repository'}`);
}
if (problems.length) {
  for (const p of problems) console.error(p);
  console.error(`The contract copy in ${dir} is out of sync: run sync-contract.mjs --to ${check}${tag ? ' from that tag' : ''}.`);
  process.exit(1);
}
console.log(`The contract copy in ${dir} matches ${tag ? `tag ${tag}` : 'this repository'} (interface ${manifest.interface_version}, registry ${manifest.registry_version}).`);

function dirty() {
  try {
    return git(['status', '--porcelain', '--', ...Object.keys(manifest.files)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== '';
  } catch {
    return null;
  }
}
