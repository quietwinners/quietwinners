#!/usr/bin/env node
// Keeps packages/contract in sync with the canonical contract files at the repository root.
//
// Usage:
//   node scripts/sync-contract-pkg.mjs         Copy contract files and LICENSE into packages/contract.
//   node scripts/sync-contract-pkg.mjs --check Verify packages/contract matches the repository root.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PKG = join(ROOT, 'packages', 'contract');
const checkOnly = process.argv.includes('--check');

const manifest = JSON.parse(readFileSync(join(ROOT, 'contract', 'manifest.json'), 'utf8'));
const files = [...Object.keys(manifest.files), 'contract/manifest.json', 'LICENSE'];

const problems = [];
for (const rel of files) {
  const src = join(ROOT, rel);
  const dst = join(PKG, rel);
  const expected = readFileSync(src);
  if (checkOnly) {
    if (!existsSync(dst)) problems.push(`packages/contract/${rel} is missing: run npm run build.`);
    else if (!readFileSync(dst).equals(expected)) problems.push(`packages/contract/${rel} differs from ${rel}: run npm run build.`);
  } else {
    mkdirSync(dirname(dst), { recursive: true });
    writeFileSync(dst, expected);
  }
}

if (checkOnly) {
  if (problems.length) {
    for (const p of problems) console.error(p);
    process.exit(1);
  }
  console.log(`packages/contract matches the repository root (${files.length} files).`);
} else {
  console.log(`Synced ${files.length} files into packages/contract.`);
}
