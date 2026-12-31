// Builds contract/guides.json, the guides get_tool_guide returns to an agent without the skills, from
// the files the skills themselves use, so each rule is written in one place. tools/guides.json says
// which file, and which part of it, goes into the guide of which tool.
// A guide stands alone: a link to a part of the same guide becomes "below", and one to a file the
// reader does not have names the tool that gives the same. A link to any other file fails the build.
// What does not fit one reply ("second_page") goes on a page of its own, which the first one names in its place.
// Usage: node scripts/build-guides.mjs [--check]
//   --check  fail if contract/guides.json is out of date, instead of writing it
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITS, parseText } from './lib/contract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const TARGET = 'contract/guides.json';
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const errors = [];

const guides = JSON.parse(read('tools/guides.json'));
const offered = JSON.parse(read('tools/get_tool_guide.json')).input.properties.tool.enum;
if (JSON.stringify(Object.keys(guides)) !== JSON.stringify(offered)) errors.push('tools/guides.json and the values of `tool` in tools/get_tool_guide.json differ');

// Which guide holds a skill file, and what stands in for a file that is in none.
const guideOf = new Map(Object.entries(guides).flatMap(([tool, { parts }]) => parts.map((part) => [basename(part.file), tool])));
const INSTEAD = {
  'reviewer-brief.md': 'the checklist `verify_my_playbook` returns on `inspect`',
  'official-updates.md': 'the message that came with it (for a changed playbook, read `get_playbook` with `changes_since`; for evidence that contradicts one, see "To record a judgment about an official playbook" above)',
  'library-tidy.md': '"What one entry is to another" in the guide of `save_my_playbook`',
};

function standalone(text, tool) {
  const other = (file) => {
    const holder = guideOf.get(file);
    if (holder === tool) return 'below';
    if (holder) return `in \`get_tool_guide\` with \`tool\` \`${holder}\``;
    if (INSTEAD[file]) return INSTEAD[file];
    errors.push(`the guide of ${tool} links to ${file}, which its reader does not have; say in scripts/build-guides.mjs what stands in for it`);
    return file;
  };
  return text
    // A file named only in passing, in parentheses, is left out when the reader does not have it
    .replace(/ \(\[([\w-]+\.md)\]\(\1\)\)/g, (all, file) => (guideOf.has(file) ? all : ''))
    .replace(/\[§(\d)\]\(#[^)]*\)/g, '§$1')
    .replace(/\[([\w-]+\.md)\]\(\1\)( §\d)?/g, (_, file, section) => (guideOf.get(file) === tool && section ? section.trim() : `${other(file)}${section ? `,${section}` : ''}`))
    // Complete examples go on one line: an agent reads them as well, and they take a third less room
    .replace(/```json\n([\s\S]*?)\n```/g, (_, json) => `\`\`\`json\n${JSON.stringify(JSON.parse(json))}\n\`\`\``);
}

const cut = (text, heading, file) => {
  const at = text.indexOf(`\n${heading}\n`);
  if (at === -1) {
    errors.push(`${file}: no heading "${heading}"`);
    return [text, ''];
  }
  const end = text.indexOf('\n## ', at + heading.length);
  return [text.slice(0, at), end === -1 ? text.slice(at) : text.slice(at, end), end === -1 ? '' : text.slice(end)];
};

const built = {};
for (const [tool, { title, parts }] of Object.entries(guides)) {
  const second = [];
  const first = parts.map(({ file, from, section, second_page: later = [] }) => {
    let text = read(file);
    if (section) return parseText(text).sections.get(section)?.body ?? errors.push(`${file}: no section "${section}"`);
    text = text.replace(/^# (.+)$/m, '## $1');
    if (from) text = cut(text, from, file).slice(1).join('');
    for (const heading of later) {
      const [before, part, after] = cut(text, heading, file);
      second.push(part.trim());
      text = `${before}\n${heading}\n\nOn page 2 of this guide (\`page\` 2).\n${after ?? ''}`;
    }
    return text.trim();
  });
  const pages = [first, second].filter((texts) => texts.length).map((texts) => standalone(texts.join('\n\n'), tool));
  built[tool] = pages.map((text, i) => `# ${title}${i ? `, page ${i + 1}` : ''}\n\n${text}\n`);
  for (const [i, page] of built[tool].entries()) {
    const where = `the guide of ${tool}${i ? `, page ${i + 1}` : ''}`;
    const left = /\]\([\w-]+\.md|SKILL\.md/.exec(page);
    if (left) errors.push(`${where} still points to a file: ${page.slice(Math.max(0, left.index - 60), left.index + 40).replace(/\n/g, ' ')}`);
    if (page.length > LIMITS.toolGuide) errors.push(`${where} has ${page.length} characters, over the limit of ${LIMITS.toolGuide}: some clients put a longer reply in a file nobody opens`);
  }
}
const sizes = Object.entries(built).map(([tool, pages]) => `${tool} ${pages.map((page) => page.length).join(' + ')}`).join(', ');

const next = `${JSON.stringify(built, null, 2)}\n`;
if (errors.length) {
  for (const message of errors) console.error(message);
  console.error(`Guide build failed: ${errors.length} problem(s) (${sizes} characters).`);
  process.exit(1);
}
if (CHECK) {
  if (!existsSync(join(ROOT, TARGET)) || read(TARGET) !== next) {
    console.error(`${TARGET} is out of date: run npm run build.`);
    process.exit(1);
  }
} else writeFileSync(join(ROOT, TARGET), next);
console.log(`${CHECK ? 'Guide check passed' : 'Built the guides'}: ${sizes} characters.`);
