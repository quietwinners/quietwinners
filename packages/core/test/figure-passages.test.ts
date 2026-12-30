// Which words of a long text a figure shows: named in the figure, looked up in all of the text, and drawn
// with an ellipsis for what is left out.
import assert from "node:assert/strict";
import test from "node:test";

import { defaultRegistry, evidenceInfo, figureShapeProblems, resolveDraftFigures } from "../dist/index.js";

const UPDATE = `Acme update. MRR: $1,201.\n\n${"Nothing much happened this week. ".repeat(40)}\n\nWhat still doesn't work: most people make one label and never come back. That's the next problem.`;
const start = UPDATE.slice(0, 990);
const REPLY = "I run a bakery. The labels are fine, but I would pay for allergen icons.";

const lines = {
  // Cited as a whole: a figure shows the beginning
  e1: { kind: "quote", quote: start, quote_cut: true, whole_text: UPDATE, url: "https://x.com/acme/status/1" },
  // The same post, with the words another answer rests on
  e2: { kind: "quote", quote: "MRR: $1,201", quote_cut_before: true, quote_cut: true, passage: true, whole_text: UPDATE, url: "https://x.com/acme/status/1" },
  e3: { kind: "quote", quote: REPLY, url: "https://www.reddit.com/r/startups/comments/1/x/c1/" },
  e4: { kind: "observation", steps: ["Opened the pricing page."], url: "https://acme.example/pricing" },
  e5: { kind: "quote", quote: "I used to love it, but", quote_cut: true, url: "https://x.com/fan/status/2" },
};
const context = {
  reg: defaultRegistry(),
  findings: new Map(),
  latestByQuestion: new Map(),
  evidence: new Map(Object.entries(lines).map(([no, line]) => [no, evidenceInfo(line)])),
  numbersOf: () => [],
};
const resolve = (...figures) => resolveDraftFigures(context, figures, figureShapeProblems(figures), async () => null);
const quotes = (refs, passages) => ({ id: "words", chapter: "demand", kind: "quotes", title: "What people say", refs, ...(passages ? { passages } : {}) });
const shown = async (...args) => {
  const { figures, problems } = await resolve(quotes(...args));
  assert.deepEqual(problems, []);
  return figures[0].resolved.refs.map(({ display }) => display);
};
const NEVER = "most people make one label and never come back";

test("a card shows the words the figure names, wherever they stand in the post", async () => {
  assert.ok(UPDATE.indexOf(NEVER) > start.length);
  assert.deepEqual(await shown(["e1"], [NEVER]), [`\u2026${NEVER}\u2026`]);
  // Another passage than the one the evidence was recorded with, from the same post
  assert.deepEqual(await shown(["e2"], [NEVER]), [`\u2026${NEVER}\u2026`]);
  // A short text can be shown in part as well, and one that came cut goes on where it was cut
  assert.deepEqual(await shown(["e3"], ["I would pay for allergen icons."]), ["\u2026I would pay for allergen icons."]);
  assert.deepEqual(await shown(["e5"], ["used to love it, but"]), ["\u2026used to love it, but\u2026"]);
});

test("each passage goes to the text it is from, and a text without one is shown as before", async () => {
  assert.deepEqual(await shown(["e1", "e3", "e5"], ["I would pay for allergen icons", NEVER]), [
    `\u2026${NEVER}\u2026`,
    "\u2026I would pay for allergen icons",
    "I used to love it, but\u2026",
  ]);
  assert.deepEqual(await shown(["e1", "e2", "e3"]), [`${start}\u2026`, "\u2026MRR: $1,201\u2026", REPLY]);
  assert.deepEqual(await shown(["e1", "e3"], []), [`${start}\u2026`, REPLY]);
  // Two of one post stand in its order, on one card
  assert.deepEqual(await shown(["e1"], [NEVER, "MRR: $1,201"]), [`\u2026MRR: $1,201 \u2026 ${NEVER}\u2026`]);
});

test("words that no quote of the figure has are an error, with the nearest there are", async () => {
  const problemsOf = async (...figures) => (await resolve(...figures)).problems;
  assert.deepEqual(await problemsOf(quotes(["e1", "e3"], [NEVER, "most people make two labels and never come back"])), [
    {
      code: "UNRESOLVED_REF",
      path: "figures[0].passages[1]",
      problem: `these words are not in e1 or e3. e1 says: "${NEVER}.". Copy them from there`,
    },
  ]);
  const [lost] = await problemsOf(quotes(["e3"], ["Everybody pays for the yearly plan here"]));
  assert.equal(lost.problem, "these words are not in e3. Copy them from the text, which get_site_research gives whole by evidence_ids");
  // Part of a number or a translation is not what the post says
  for (const words of ["MRR: $1,20", "la mayor\u00eda hace una etiqueta y no vuelve"]) assert.equal((await problemsOf(quotes(["e1"], [words]))).length, 1, words);
  // A reference that names nothing is one mistake, not two
  assert.deepEqual((await problemsOf(quotes(["e9"], [NEVER]))).map(({ path }) => path), ["figures[0].refs[0]"]);
  // A figure with a mistake is not finished
  assert.deepEqual((await resolve(quotes(["e1"], ["nowhere to be found"]))).sound, [false]);
});

test("a cell that prints a quote takes a passage, and figures without quotes have no use for one", async () => {
  const table = { id: "said", chapter: "demand", kind: "table", title: "Said", columns: ["What they say"], rows: [{ label: "Founder", cells: [{ ref: "e1" }] }, { label: "Baker", cells: [{ text: "Would pay" }], refs: ["e3"] }] };
  const { figures, problems } = await resolve({ ...table, passages: [NEVER] });
  assert.deepEqual([problems, figures[0].resolved.cells[0][0].display], [[], `\u2026${NEVER}\u2026`]);
  // What a row names as its source is not printed
  assert.equal((await resolve({ ...table, passages: ["I would pay for allergen icons"] })).problems[0].path, "figures[0].passages[0]");
  const none = { ...table, rows: [{ label: "Baker", cells: [{ text: "Would pay" }], refs: ["e3"] }], passages: [NEVER] };
  assert.equal((await resolve(none)).problems[0].problem, "this figure prints no quote; passages say which words of one to show");
  const [{ code, path, problem }] = figureShapeProblems([{ id: "price", chapter: "demand", kind: "kpis", title: "Price", rows: [{ label: "Pro", cells: [{ ref: "f:x" }] }], passages: [NEVER] }]);
  assert.deepEqual([code, path], ["FIELD_NOT_FOR_KIND", "figures[0].passages"]);
  assert.match(problem, /only for figures that print quotes: quotes, table, bull_bear, probe_log/);
});
