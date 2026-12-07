#!/usr/bin/env node
// Builds the tool contract from tools/*.json (structure) and tools/text/*.md (wording):
// - contract/tools.json: the MCP tool definitions with wording merged in, plus errors,
//   notices, next-step hints and shared schemas;
// - docs/tools.md: the tool reference.
// Usage:
//   node scripts/build-tools.mjs              write both files
//   node scripts/build-tools.mjs --check      fail if either file is out of date
//   node scripts/build-tools.mjs --scaffold   add missing headings to tools/text/*.md (keeps existing wording)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContract, loadContract, renderReference, scaffoldText } from './lib/contract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv.includes('--check') ? 'check' : process.argv.includes('--scaffold') ? 'scaffold' : 'write';

const c = loadContract(ROOT);

if (mode === 'scaffold') {
  const dir = join(ROOT, 'tools', 'text');
  mkdirSync(dir, { recursive: true });
  let changed = 0;
  for (const [file, body] of scaffoldText(c)) {
    const path = join(dir, file);
    const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (before === body) continue;
    writeFileSync(path, body);
    changed += 1;
    console.log(`${before === null ? 'Created' : 'Updated'} tools/text/${file}.`);
  }
  console.log(changed ? `Scaffolded ${changed} file(s).` : 'Text files already have every heading.');
  process.exit(0);
}

const { contract, problems } = buildContract(c);
if (problems.length) {
  for (const p of problems) console.error(p);
  console.error(`Tool build failed: ${problems.length} problem(s).`);
  process.exit(1);
}

const outputs = [
  ['contract/tools.json', `${JSON.stringify(contract, null, 2)}\n`],
  ['docs/tools.md', renderReference(contract)],
];

if (mode === 'check') {
  const stale = outputs.filter(([path, body]) => {
    const full = join(ROOT, path);
    return !existsSync(full) || readFileSync(full, 'utf8') !== body;
  });
  if (stale.length) {
    for (const [path] of stale) console.error(`${path} is out of date.`);
    console.error('Generated files are out of date: run npm run build.');
    process.exit(1);
  }
  console.log(`Generated files are up to date: ${contract.tools.length} tools.`);
  process.exit(0);
}

for (const [path, body] of outputs) {
  const full = join(ROOT, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, body);
  console.log(`Wrote ${path}.`);
}
