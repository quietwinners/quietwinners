#!/usr/bin/env node
// Builds the shared advisor skills under plugin/skills/qw-*/ from skill-sources/advisor-skills.json,
// skill-sources/advisor-core.md, and skill-sources/advisor-references/*.md so every advisor entry
// stays standalone for flat skill installs while sharing one source of truth.
// Usage: node scripts/build-skills.mjs [--check]
//   --check  fail if any generated skill file or reference is missing, extra, or out of date
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const MANIFEST = 'skill-sources/advisor-skills.json';
const SKILLS_DIR = 'plugin/skills';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const errors = [];
const fail = (message) => errors.push(message);

if (!existsSync(join(ROOT, MANIFEST))) {
  console.error(`${MANIFEST}: missing`);
  process.exit(1);
}

const config = JSON.parse(read(MANIFEST));
const corePath = config.core;
const refsDir = config.references_dir;
const skills = config.skills ?? [];

if (!corePath || !existsSync(join(ROOT, corePath))) fail(`${MANIFEST}: core file "${corePath}" does not exist`);
if (!refsDir || !existsSync(join(ROOT, refsDir))) fail(`${MANIFEST}: references_dir "${refsDir}" does not exist`);
if (!Array.isArray(skills) || !skills.length) fail(`${MANIFEST}: skills must be a non-empty list`);

const coreBody = corePath && existsSync(join(ROOT, corePath)) ? read(corePath) : '';
const refNames = refsDir && existsSync(join(ROOT, refsDir))
  ? readdirSync(join(ROOT, refsDir)).filter((name) => name.endsWith('.md')).sort()
  : [];

const seen = new Set();
const generated = new Map();
for (const entry of skills) {
  const where = `${MANIFEST}: ${entry?.name ?? '(unnamed)'}`;
  if (!entry?.name || !/^qw-[a-z0-9-]+$/.test(entry.name)) fail(`${where}: name must start with "qw-" and use lowercase words joined by hyphens`);
  else if (seen.has(entry.name)) fail(`${where}: duplicate skill name`);
  else seen.add(entry.name);
  if (!entry?.title) fail(`${where}: missing title`);
  else if (/[\r\n]/.test(entry.title)) fail(`${where}: title must be a single line`);
  if (!entry?.description) fail(`${where}: missing description`);
  else if (/[\r\n]/.test(entry.description)) fail(`${where}: description must be a single line`);
  if (entry?.user_invocable !== undefined && typeof entry.user_invocable !== 'boolean') {
    fail(`${where}: user_invocable must be a boolean`);
  }
  if (!entry?.name || !entry?.title || !entry?.description) continue;

  const body = coreBody.replaceAll('{{title}}', entry.title);
  const content = [
    '---',
    `name: ${entry.name}`,
    `description: ${entry.description}`,
    ...(entry.user_invocable === false ? ['user-invocable: false'] : []),
    '---',
    '',
    `<!-- Generated from ${MANIFEST} and ${corePath} by npm run build. Edit those files instead. -->`,
    '',
    body.trimEnd(),
    '',
  ].join('\n');
  generated.set(`${SKILLS_DIR}/${entry.name}/SKILL.md`, content);
  for (const ref of refNames) {
    generated.set(`${SKILLS_DIR}/${entry.name}/references/${ref}`, read(`${refsDir}/${ref}`));
  }
}

if (errors.length) {
  for (const message of errors) console.error(message);
  console.error(`Skill build failed: ${errors.length} problem(s).`);
  process.exit(1);
}

let stale = 0;
const GENERATED_MARKER = `<!-- Generated from ${MANIFEST} and ${corePath} by npm run build.`;
if (existsSync(join(ROOT, SKILLS_DIR))) {
  for (const dirent of readdirSync(join(ROOT, SKILLS_DIR), { withFileTypes: true })) {
    if (!dirent.isDirectory() || seen.has(dirent.name)) continue;
    const skillMd = join(ROOT, SKILLS_DIR, dirent.name, 'SKILL.md');
    if (existsSync(skillMd) && readFileSync(skillMd, 'utf8').includes(GENERATED_MARKER)) {
      const rel = `${SKILLS_DIR}/${dirent.name}`;
      if (CHECK) {
        console.error(`${rel}: orphaned generated advisor skill not in ${MANIFEST}; run npm run build`);
        stale += 1;
      } else {
        rmSync(join(ROOT, rel), { recursive: true, force: true });
      }
    }
  }
}
for (const entry of skills) {
  const skillRoot = join(ROOT, SKILLS_DIR, entry.name);
  if (existsSync(skillRoot)) {
    for (const existing of readdirSync(skillRoot)) {
      if (existing !== 'SKILL.md' && existing !== 'references') {
        const rel = `${SKILLS_DIR}/${entry.name}/${existing}`;
        if (CHECK) {
          console.error(`${rel}: unexpected file in generated skill directory; run npm run build`);
          stale += 1;
        } else {
          rmSync(join(skillRoot, existing), { recursive: true, force: true });
        }
      }
    }
  }
  const refsTarget = join(skillRoot, 'references');
  if (existsSync(refsTarget)) {
    for (const existing of readdirSync(refsTarget)) {
      if (!refNames.includes(existing)) {
        const rel = `${SKILLS_DIR}/${entry.name}/references/${existing}`;
        if (CHECK) {
          console.error(`${rel}: unexpected file not in ${refsDir}; run npm run build`);
          stale += 1;
        } else {
          rmSync(join(refsTarget, existing), { recursive: true, force: true });
        }
      }
    }
  }
}

for (const [relPath, expected] of generated) {
  const abs = join(ROOT, relPath);
  const current = existsSync(abs) ? readFileSync(abs, 'utf8') : null;
  if (current === expected) continue;
  if (CHECK) {
    console.error(`${relPath} is out of date; run npm run build`);
    stale += 1;
  } else {
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, expected);
  }
}

if (stale) process.exit(1);
console.log(
  CHECK
    ? `Advisor skill build check passed: ${skills.length} skills up to date.`
    : `Built ${skills.length} advisor skills (${refNames.length} shared references each).`,
);
