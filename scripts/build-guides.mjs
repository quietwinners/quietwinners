// Builds contract/guides.json, the guides get_tool_guide returns to an agent without the skills, from
// the files the skills themselves use and from the registry, so each rule is written in one place. tools/guides.json says
// which file, and which part of it, goes into the guide of which tool.
// A guide stands alone: a link to a part of the same guide becomes "below", and one to a file the
// reader does not have names the tool that gives the same. A link to any other file fails the build.
// A part runs from the heading in "from" to the one in "until", or to the end; "intro" opens the guide with
// what a reader without the skill has to know first.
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
const guideOf = new Map(Object.entries(guides).flatMap(([tool, { parts }]) => parts.filter((part) => part.file).map((part) => [basename(part.file), tool])));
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
    // The writing brief is a template and names the writing method, which follows it in the guide
    .replace(/ \(`\{\w+\}`\)/g, '')
    .replace(/`\{(\w+)\}`/g, '`$1`')
    .replaceAll('`writing.md`', 'the writing method below')
    .replace(/\[§(\d)\]\(#[^)]*\)/g, '§$1')
    .replace(/\[([\w-]+\.md)\]\(\1\)( §\d)?/g, (_, file, section) => (guideOf.get(file) === tool && section ? section.trim() : `${other(file)}${section ? `,${section}` : ''}`))
    // Complete examples go on one line: an agent reads them as well, and they take a third less room
    .replace(/```json\n([\s\S]*?)\n```/g, (_, json) => `\`\`\`json\n${JSON.stringify(JSON.parse(json))}\n\`\`\``);
}

// What an agent finds in the method files of the skill for the research items it answers: the format of the
// value, the sub-items a deep answer needs and the sources it has to check. The page for {"registry": true}.
function researchItems() {
  const registry = JSON.parse(read('registry/registry.json'));
  const code = (words) => words.map((word) => (typeof word === 'number' ? word : `\`${word}\``)).join(', ');
  const field = (name, type) => (type?.enum ? `${name} (${type.enum.join(' | ')})` : ['text', undefined].includes(type) ? name : `${name} (${type})`);
  const value = ({ answer, format = {} }) => {
    if (answer === 'enum') return `one of ${code(format.values)}`;
    if (answer === 'list') return `list of { ${Object.entries(format.item).map(([name, type]) => field(name, type)).join(', ')} }${format.min_items > 1 ? `, at least ${format.min_items}` : ''}${format.max_items ? `, at most ${format.max_items}` : ''}`;
    return answer;
  };
  const lines = Object.entries(registry.questions)
    .filter(([id, question]) => ['research', 'hands-on', 'host-judgment'].includes(question.kind ?? registry.units[id.split('.')[0]].kind))
    .map(([id, question]) => {
      const parts = [`\`value\`: ${value(question)}`];
      if (question.param) parts.push(`one answer for each ${question.param}, whose id goes in \`param\``);
      if (question.sub_items?.length) parts.push(`sub-items ${code(question.sub_items.map((item) => item.id))}`);
      if (question.sources?.length) parts.push(`sources ${code(question.sources)}`);
      return `- \`${id}\`: ${question.title}. ${parts.join('; ')}`;
    });
  return `## What each research item takes\n\nThe format of its \`value\`, the \`sub_items\` a \`deep\` answer needs, all of them, and the source types to check before you call it \`not_found\`. Dates are written \`2026\`, \`2026-03\` or \`2026-03-14\`. Look up the items of your card and leave the rest.\n\n${lines.join('\n')}`;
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
for (const [tool, { title, intro, parts }] of Object.entries(guides)) {
  const second = [];
  const first = parts.filter((part) => !part.registry).map(({ file, from, until, section, second_page: later = [] }) => {
    let text = read(file);
    if (section) return parseText(text).sections.get(section)?.body ?? errors.push(`${file}: no section "${section}"`);
    text = text.replace(/^# (.+)$/m, '## $1');
    if (from) text = cut(text, from, file).slice(1).join('');
    if (until) text = cut(text, until, file)[0];
    for (const heading of later) {
      const [before, part, after] = cut(text, heading, file);
      second.push(part.trim());
      text = `${before}\n${heading}\n\nOn page 2 of this guide (\`page\` 2).\n${after ?? ''}`;
    }
    return text.trim();
  });
  if (parts.some((part) => part.registry)) second.push(researchItems());
  if (intro) first.unshift(intro);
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
