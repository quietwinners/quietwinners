// Tests for scripts/lib/tool-examples.mjs, which scripts/check-tool-examples.mjs runs on tools/text/.
// Run with: node --test scripts/test/*.test.mjs (after npm run build:packages)
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadContract } from '../lib/contract.mjs';
import { exampleProblems, toolExamples } from '../lib/tool-examples.mjs';

const { text } = loadContract(join(dirname(fileURLToPath(import.meta.url)), '..', '..'));

/** The sections of a tool with one of its examples changed. */
function withExample(sections, { section, line }, changed) {
  const copy = new Map(sections);
  const old = copy.get(section);
  copy.set(section, { ...old, body: old.body.replace(line, changed) });
  return copy;
}
const problemsOf = (tool, change) => {
  const { sections } = text.tools.get(tool);
  const [example] = toolExamples(sections).filter((e) => change(JSON.parse(e.line)) !== null);
  return exampleProblems(tool, withExample(sections, example, JSON.stringify(change(JSON.parse(example.line)))));
};

test('every example in the tool wording is accepted', () => {
  assert.deepEqual([...text.tools].flatMap(([tool, doc]) => exampleProblems(tool, doc.sections)), []);
});

test('a broken example is named by its tool, section and number, whichever one it is', () => {
  let count = 0;
  for (const [tool, { sections }] of text.tools) {
    for (const example of toolExamples(sections)) {
      const broken = JSON.stringify({ ...JSON.parse(example.line), not_a_parameter: 1 });
      const problems = exampleProblems(tool, withExample(sections, example, broken));
      const where = `tools/text/${tool}.md ${example.section}: example ${example.number}: `;
      assert.ok(problems.length > 0 && problems.every((problem) => problem.startsWith(where)), `${where}${problems.join('; ')}`);
      count += 1;
    }
  }
  assert.ok(count >= 50, `${count} examples`);
});

test('the rules on top of the schema are run, not only the schema', () => {
  // A deep answer without the sub-items its question has
  assert.match(
    problemsOf('record_findings', (args) => {
      const [finding] = args.findings;
      if (finding.level !== 'deep') return null;
      const { sub_items: _gone, ...rest } = finding;
      return { ...args, findings: [rest] };
    })[0],
    /example 2: .*missing outcomes/,
  );
  // A temporary ref the call does not define
  assert.match(problemsOf('record_findings', (args) => (args.evidence ? { ...args, evidence: undefined } : null))[0], /no evidence with this ref/);
  // A parameter the source does not use
  assert.match(
    problemsOf('query_data_source', (args) => (args.question === 'traffic.rivals' ? { ...args, items: [{ host: 'rival.example', name: 'Rival' }] } : null))[0],
    /not used by traffic\.rivals/,
  );
  // A draft and the id of a checked one in the same call
  assert.match(problemsOf('save_teardown_report', (args) => (args.figures ? { ...args, draft_id: 'task_1' } : null))[0], /figures: leave it out when saving/);
  // A cap that asks for a token of another action
  assert.match(problemsOf('confirm_teardown_plan', (args) => (args.action === 'complete' ? { ...args, plan_token: 'pt_1' } : null))[0], /not used when action is `complete`/);
  // A quick plan with a focus
  assert.match(problemsOf('plan_teardown', (args) => (args.focus ? { ...args, mode: 'quick' } : null))[0], /cannot be combined/);
  // A direct query without a cap, which only the cloud version turns down
  assert.match(problemsOf('query_site_data', ({ max_credits: cap, ...args }) => (cap === undefined ? null : args))[0], /Description: example 1: max_credits/);
});
