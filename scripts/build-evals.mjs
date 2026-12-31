#!/usr/bin/env node
// Builds evals/mocks/<server>/_tools.json, the tool list the mocked server shows during "claude plugin
// eval", from the contract, and checks the cases against the contract:
// - every case has a prompt and a grader, and every skill has at least three cases that expect it;
// - a grader that counts calls names a tool that is mocked, so it cannot pass or fail by a typo;
// - a mock answers the way its tool does: a result fits the output schema of the tool and has no field
//   that schema leaves out, and an error is one the tool returns, in the words of the contract.
// Usage: node scripts/build-evals.mjs [--check]
//   --check  fail if _tools.json is out of date, instead of writing it
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closedSchema, validate } from './lib/schema.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const CASES_PER_SKILL = 3;
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const list = (path) => (existsSync(join(ROOT, path)) ? readdirSync(join(ROOT, path)).sort() : []);
const errors = [];
const fail = (message) => errors.push(message);

const contract = JSON.parse(read('contract/tools.json'));
const tools = new Map(contract.tools.map((tool) => [tool.definition.name, tool]));
const messages = new Map(contract.errors.map((error) => [error.code, error]));
const server = contract.server.name;
const prefix = `mcp__plugin_${JSON.parse(read('plugin/.claude-plugin/plugin.json')).name}_${server}__`;

// "key: value" lines between two "---" lines, then the body.
function parts(text) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  const fields = (m?.[1] ?? '').split('\n').map((line) => /^(\w+):\s*(.*)$/.exec(line)).filter(Boolean);
  return { head: Object.fromEntries(fields.map(([, key, value]) => [key, value.replace(/^'(.*)'$/, '$1')])), body: (m ? m[2] : text).trim() };
}

// ---------------------------------------------------------------- mocks

const cases = list('evals').filter((name) => existsSync(join(ROOT, 'evals', name, 'prompt.md')));
const mocked = new Set();
for (const dir of ['evals', ...cases.map((name) => `evals/${name}`)].map((base) => `${base}/mocks/${server}`)) {
  for (const file of list(dir).filter((name) => name.endsWith('.md'))) {
    const path = `${dir}/${file}`;
    const tool = tools.get(file.slice(0, -3));
    if (!tool) {
      fail(`${path}: no such tool in the contract`);
      continue;
    }
    mocked.add(tool.definition.name);
    const { head, body } = parts(read(path));
    // {{input.<field>}} stands for what the call sends: any value the field allows will do here.
    const sent = (field) => tool.definition.inputSchema.properties[field]?.enum?.[0] ?? 'example.com';
    let result;
    try {
      result = JSON.parse(body.replace(/\{\{input\.(\w+)\}\}/g, (_, field) => sent(field)));
    } catch (e) {
      fail(`${path}: not JSON (${e.message})`);
      continue;
    }
    if (head.error !== 'true') {
      for (const problem of validate(closedSchema(tool.definition.outputSchema), result)) fail(`${path}: ${problem}`);
      continue;
    }
    const { code, retryable, message } = result.error ?? {};
    const known = messages.get(code);
    if (!tool.contract.errors.includes(code)) fail(`${path}: ${tool.definition.name} does not return ${code}`);
    else if (known.message !== message || known.retryable !== retryable) fail(`${path}: ${code} reads otherwise in the contract`);
  }
}

// ---------------------------------------------------------------- cases

const covered = new Map(list('plugin/skills').map((skill) => [skill, 0]));
for (const name of cases) {
  if (!parts(read(`evals/${name}/prompt.md`)).body) fail(`evals/${name}/prompt.md: no prompt`);
  const graders = list(`evals/${name}/graders`);
  if (!graders.length) fail(`evals/${name}: no grader`);
  for (const file of graders) {
    const { head } = parts(read(`evals/${name}/graders/${file}`));
    for (const tool of [head.tool, head.before, head.after]) {
      if (!tool || tool === 'Skill') continue;
      if (!tool.startsWith(prefix) || !mocked.has(tool.slice(prefix.length))) fail(`evals/${name}/graders/${file}: ${tool} is not a mocked tool (${prefix}<tool>)`);
    }
    if (head.tool !== 'Skill' || head.max === '0') continue;
    const skill = [...covered.keys()].find((key) => head.input_match?.includes(`${key}"`));
    if (skill) covered.set(skill, covered.get(skill) + 1);
    else fail(`evals/${name}/graders/${file}: input_match names no skill`);
  }
}
for (const [skill, count] of covered) if (count < CASES_PER_SKILL) fail(`evals: ${count} case(s) expect ${skill}, fewer than ${CASES_PER_SKILL}`);

// ---------------------------------------------------------------- the tool list

// One tool per line. The output schemas stay out: clients do not show them to the model.
const lines = [...tools.values()]
  .filter(({ definition }) => mocked.has(definition.name))
  .map(({ definition: { outputSchema, ...tool }, contract: { listed_input: listed } }) => JSON.stringify(listed ? { ...tool, inputSchema: listed } : tool));
const target = `evals/mocks/${server}/_tools.json`;
const next = `{ "tools": [\n${lines.join(',\n')}\n] }\n`;
if (!errors.length && (!existsSync(join(ROOT, target)) || read(target) !== next)) {
  if (CHECK) fail(`${target}: out of date; run npm run build`);
  else writeFileSync(join(ROOT, target), next);
}

if (errors.length) {
  for (const message of errors) console.error(message);
  console.error(`Eval ${CHECK ? 'check' : 'build'} failed: ${errors.length} problem(s).`);
  process.exit(1);
}
console.log(`${CHECK ? 'Eval check passed' : 'Built the eval tool list'}: ${cases.length} cases, ${mocked.size} mocked tools.`);
