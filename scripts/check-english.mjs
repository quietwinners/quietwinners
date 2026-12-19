#!/usr/bin/env node
// Fails if any file in the repository contains Chinese, Japanese or Korean characters
// or full-width punctuation. Files in this repository are written in English.
// Inside a git work tree it checks the files git would commit: tracked files plus
// untracked files that are not ignored. Elsewhere it walks the directory tree.
// Binary files are skipped.
import { execFileSync } from 'node:child_process';
import { lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules', '.claude']);
// Localized UI dictionaries and translated READMEs are the only files allowed to contain CJK text.
const LOCALIZED_PATHS = [
  /^packages\/renderer\/src\/locales\/[a-z]{2,3}(?:-[A-Za-z0-9]+)*\.(?:ts|json)$/,
  /^packages\/web\/src\/locales\/[a-z]{2,3}(?:-[A-Za-z0-9]+)*\.(?:ts|json)$/,
  /^README\.[a-z]{2,3}(?:-[A-Za-z0-9]+)*\.md$/,
];
const isLocalizedPath = (file) => LOCALIZED_PATHS.some((re) => re.test(file));
// Code point ranges: CJK punctuation, kana, CJK ideographs, Hangul, full-width forms.
const RANGES = [
  [0x3000, 0x303f],
  [0x3040, 0x30ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xac00, 0xd7af],
  [0xff00, 0xffef],
];
const isNonEnglish = (line) =>
  [...line].some((ch) => {
    const code = ch.codePointAt(0);
    return RANGES.some(([lo, hi]) => code >= lo && code <= hi);
  });

// Files git would commit, relative to ROOT; null when ROOT is not the top of a git work tree.
function gitFiles() {
  const run = (args) =>
    execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    if (realpathSync(run(['rev-parse', '--show-toplevel']).trim()) !== realpathSync(ROOT)) return null;
    return run(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (lstatSync(path).isDirectory()) walk(path, out);
    else out.push(path.slice(ROOT.length + 1));
  }
  return out;
}

// Text to check: a symbolic link is committed as its target path; binary files are skipped.
function readText(path) {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    return null; // listed by git but deleted from the work tree
  }
  if (stat.isSymbolicLink()) return readlinkSync(path);
  if (!stat.isFile()) return null;
  const buf = readFileSync(path);
  if (buf.subarray(0, 8000).includes(0)) return null;
  return buf.toString('utf8');
}

let bad = 0;
for (const file of gitFiles() ?? walk(ROOT)) {
  if (isLocalizedPath(file)) continue;
  const text = readText(join(ROOT, file));
  if (text === null) continue;
  text.split('\n').forEach((line, i) => {
    if (isNonEnglish(line)) {
      bad += 1;
      console.log(`${file}:${i + 1}: non-English characters`);
    }
  });
}

if (bad) {
  console.error(`English check failed: ${bad} line(s) with non-English characters.`);
  process.exit(1);
}
console.log('English check passed.');
