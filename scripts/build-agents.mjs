// Builds the body of plugin/agents/playbook-reviewer.md from the brief the reviewer follows. Clients without
// that subagent get the brief's section pasted into a general one, so the text lives in one place.
// The front matter of the agent file is written by hand and stays as it is.
// Usage: node scripts/build-agents.mjs [--check]
//   --check  fail if an agent file is out of date, instead of writing it
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Paths are inside plugin/, as in the note at the top of each agent file.
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugin');
const CHECK = process.argv.includes('--check');
const AGENTS = [
  { agent: 'agents/playbook-reviewer.md', brief: 'skills/quietwinners-playbook/references/reviewer-brief.md', section: 'Reviewer instructions' },
];

let failed = 0;
const fail = (message) => {
  console.error(message);
  failed += 1;
};
for (const { agent, brief, section } of AGENTS) {
  const current = readFileSync(join(PLUGIN, agent), 'utf8');
  const frontMatter = /^---\n[\s\S]*?\n---\n/.exec(current)?.[0];
  const text = readFileSync(join(PLUGIN, brief), 'utf8').split(/^## /m).find((part) => part.startsWith(`${section}\n`));
  if (!frontMatter) fail(`plugin/${agent}: missing front matter`);
  if (!text) fail(`plugin/${brief}: no section "${section}"`);
  if (!frontMatter || !text) continue;
  const body = `<!-- Generated from "${section}" in ${brief} by npm run build. Edit that section instead. -->\n\n${text.slice(section.length).trim()}\n`;
  const next = `${frontMatter}\n${body}`;
  if (next === current) continue;
  if (CHECK) fail(`plugin/${agent}: not what plugin/${brief} says; edit that file and run npm run build`);
  else writeFileSync(join(PLUGIN, agent), next);
}
if (failed) process.exit(1);
console.log(CHECK ? `Agent build check passed: ${AGENTS.length} agent(s) up to date.` : `Built ${AGENTS.length} agent(s).`);
