// The length limits are enforced by packages/core, copied for check-examples.mjs, and quoted in the wording
// agents write from. These tests compare the copies. They need the built packages, like npm run check.
// Run with: node --test scripts/test/*.test.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { lengthLimits } from '../../packages/core/dist/index.js';
import { HARD_LIMITS } from '../lib/length-limits.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const LANGUAGES = { 'English, others': 'en', Spanish: 'es', Portuguese: 'pt', Korean: 'ko', Japanese: 'ja', Chinese: 'zh' };

test('check-examples.mjs applies the same hard limits as the core package', () => {
  assert.deepEqual(Object.keys(HARD_LIMITS).sort(), Object.values(LANGUAGES).sort());
  for (const [language, limits] of Object.entries(HARD_LIMITS)) {
    const { unit, onePager, subtitle, heading } = lengthLimits(language);
    assert.deepEqual(limits, { unit, onePager, subtitle, heading }, language);
  }
});

test('the writing method quotes the limits the server applies', () => {
  const section = read('skills/quietwinners-teardown/references/writing.md').split('### Limits by language')[1].split('\n## ')[0];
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
