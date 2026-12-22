#!/usr/bin/env node
// Checks the example calls in tools/text/*.md: a server must take each one as it is written, by the
// schema of its tool and by the rules the tool applies on top, so that an agent copying one is not
// turned down. Names the tool, the section and the number of an example that would be.
// Usage: node scripts/check-tool-examples.mjs (after npm run build:packages, which builds the rules it runs)
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContract } from './lib/contract.mjs';
import { exampleProblems, toolExamples } from './lib/tool-examples.mjs';

const { text } = loadContract(join(dirname(fileURLToPath(import.meta.url)), '..'));
const problems = [];
let count = 0;
for (const [tool, doc] of text.tools) {
  count += toolExamples(doc.sections).length;
  problems.push(...exampleProblems(tool, doc.sections));
}
if (problems.length) {
  for (const problem of problems) console.error(problem);
  console.error(`Tool example check failed: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`Tool example check passed: ${count} example calls.`);
