import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(ROOT, 'scripts', 'check-english.mjs');

function runInTempRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'qw-english-check-'));
  try {
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    copyFileSync(SCRIPT, join(dir, 'scripts', 'check-english.mjs'));
    for (const [rel, content] of Object.entries(files)) {
      const full = join(dir, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content, 'utf8');
    }
    return spawnSync(process.execPath, [join(dir, 'scripts', 'check-english.mjs')], {
      cwd: dir,
      encoding: 'utf8',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('check-english allows CJK text inside UI locale files and translated READMEs', () => {
  const res = runInTempRepo({
    'packages/renderer/src/locales/ja.ts': 'export const JA = { a: "\u30b5\u30a4\u30c8\u5206\u6790" };\n',
    'packages/web/src/locales/zh-Hans.ts': 'export const ZH = { a: "\u7f51\u7ad9\u62c6\u89e3" };\n',
    'README.ko.md': '# \ud55c\uad6d\uc5b4\n',
    'packages/renderer/src/locales/index.ts': 'export const DEFAULT = "en";\n',
  });
  assert.equal(res.status, 0, res.stderr || res.stdout);
});

test('check-english still rejects non-English text in code, docs, and locale index files', () => {
  const res = runInTempRepo({
    'packages/renderer/src/locales/index.ts': 'export const BAD = "\u65e5\u672c\u8a9e";\n',
  });
  assert.notEqual(res.status, 0);
  assert.match(res.stdout, /packages\/renderer\/src\/locales\/index\.ts:1: non-English characters/);
});
