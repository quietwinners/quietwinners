// The length limits live in one table, packages/core/src/lengthLimits.ts, and the wording agents write from
// quotes them. These tests compare the two. They need the built packages, like npm run check.
// Run with: node --test scripts/test/*.test.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { LENGTH_LANGUAGES, lengthLimits } from '../../packages/core/dist/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const LANGUAGES = { 'English, others': 'en', Spanish: 'es', Portuguese: 'pt', Korean: 'ko', Japanese: 'ja', Chinese: 'zh' };

test('the wording covers every language with limits of its own', () => {
  assert.deepEqual(Object.values(LANGUAGES).sort(), [...LENGTH_LANGUAGES].sort());
});

test('the writing method quotes the limits the server applies', () => {
  const section = read('plugin/skills/quietwinners-teardown/references/writing.md').split('### Limits by language')[1].split('\n## ')[0];
  const [header, , ...body] = section.split('\n').filter((line) => line.startsWith('|'))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  Object.entries(LANGUAGES).forEach(([name, language], i) => {
    const { unit, onePager, subtitle, heading, chapters } = lengthLimits(language);
    const quoted = Object.fromEntries(body.map((cells) => [cells[0].match(/`(\w+)`/)[1], Number(cells[i + 1])]));
    assert.equal(header[i + 1], `${name} (${unit})`);
    assert.deepEqual(quoted, { one_pager: onePager, subtitle, heading, ...chapters }, name);
  });
});

test('the one_pager parameter quotes its limit in every language', () => {
  const text = read('tools/text/save_teardown_report.md').split('### one_pager\n')[1].split('\n### ')[0];
  for (const [name, language] of Object.entries(LANGUAGES)) {
    const { unit, onePager } = lengthLimits(language);
    const quoted = `${onePager} ${unit === 'chars' ? 'characters' : 'words'}${language === 'en' ? '' : ` in ${name}`}`;
    assert.ok(text.includes(quoted), quoted);
  }
});
