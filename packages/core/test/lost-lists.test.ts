// Lists inside lists that reach the server without what was in them: the first reply already says how to
// write them, and written that way they are the same as a list that came through.
import assert from "node:assert/strict";
import test from "node:test";

import { answerFormatProblems, checkToolCall, figureShapeProblems, leftOutReminders, validateToolArguments } from "../dist/index.js";

const save = (over) => checkToolCall("save_teardown_report", { plan_id: "plan_1", idempotency_key: "acme-0001", ...over }, validateToolArguments);
const record = (over) => checkToolCall("record_findings", { plan_id: "plan_1", card: "usage", ...over }, validateToolArguments);

const ROW = { label: "Pro", cells: [{ text: "$12 a month" }], refs: ["e12"] };
const table = (rows) => ({ id: "plans", chapter: "demand", kind: "table", title: "Plans", columns: ["Price"], rows });
const SECTION = { heading: "Prices", body: "Pro is $12 a month [e12]." };
const chapter = (sections) => ({ key: "demand", title: "Demand", sections });
const SUB = { id: "outcomes", answer: "None is public.", status: "not_found" };
const finding = (over) => ({ finding_id: "f1", question: "usage.retention_outcome", level: "deep", status: "not_found", statement: "No data.", ...over });
const LEAD = { seen: "A second site", source: "https://acme.example/about", why: "Same owner" };
const PLAN = { plan: "Pro", price: 12, currency: "USD", period: "month" };

/** What stands in a list whose entries were dropped on the way. */
const EMPTY = [[null], [null, null, null], [0, 1], [-1], ["@{label=Pro; cells=System.Object[]}"]];
const way = (field) => `write \`${field}\` as JSON text instead, all of it in one string, now and in every later call`;

test("the first reply to a list that came in empty says to write it as text from then on", () => {
  for (const [field, send] of [
    ["rows", (list) => save({ draft_id: "task_1", figures: [table(list)] })],
    ["sections", (list) => save({ draft_id: "task_1", chapters: [chapter(list)] })],
    ["chapters", (list) => save({ draft_id: "task_1", chapters: list })],
  ])
    for (const list of EMPTY) {
      const { ok, problems } = send(list);
      assert.equal(ok, false, field);
      assert.ok(problems[0].problem.endsWith(`${way(field)}. Nothing else in this call could be used, so nothing changed`), problems[0].problem);
    }
  // A list without entries, where the call has no use for one
  const { problems } = save({ draft_id: "task_1", chapters: [chapter([])] });
  assert.match(problems[0].problem, /its content did not arrive; write `sections` as JSON text/);
});

test("the same is said of one part when the rest of the call can be used", () => {
  const { args } = save({ figures: [table([ROW]), { ...table([null]), id: "rivals" }], chapters: [chapter([SECTION, null])] });
  const said = leftOutReminders(args.intake.leftOut);
  assert.deepEqual(said.map(({ path, problem }) => [path, problem.slice(problem.indexOf("; ") + 2)]), [
    ["figures[rivals].rows[0]", way("rows")],
    ["chapters[demand].sections[1]", way("sections")],
  ]);
  for (const { problem } of said) assert.match(problem, /^left out, send it again: must be an object \{.*\}, got null: its content did not arrive; /);
});

test("a table that has no rows left says so as well: a list can lose all of its entries", () => {
  for (const rows of [[], undefined]) {
    const [{ path, problem }] = figureShapeProblems([table(rows)]);
    assert.equal(path, "figures[0].rows");
    assert.equal(problem, `table needs rows (or refs to expand into rows), and none arrived. If you did send some, their content got lost on the way: ${way("rows")}`);
  }
  assert.deepEqual(figureShapeProblems([table([ROW])]), []);
});

test("lists of a finding and of a wrap-up are told about in the same words", () => {
  const paths = (over) => {
    const { ok, args, problems } = record({ evidence: [{ ref: "q1", kind: "quote", url: "https://acme.example/", quote: "Free" }], ...over });
    return ok ? leftOutReminders(args.intake.leftOut).map(({ path, problem }) => [path, problem.split("; ").at(-1)]) : problems;
  };
  for (const list of EMPTY) {
    const [first] = paths({ findings: [finding({ sub_items: list })] });
    assert.deepEqual(first, ["findings[0].sub_items[0]", way("sub_items")]);
    // An answer with nothing left in it goes on to the check of the finding, which says it there
    const [value] = answerFormatProblems("pricing.plans", list, "findings[0].value");
    assert.deepEqual([value.path, value.problem.split("; ").at(-1)], ["findings[0].value[0]", way("value")]);
    for (const field of ["leads", "unfinished", "dead_ends"]) {
      assert.deepEqual(paths({ wrap_up: { [field]: list } })[0], [`wrap_up.${field}[0]`, way(field)]);
    }
  }
  assert.deepEqual(paths({ findings: [finding({ question: "pricing.plans", level: "quick", value: [PLAN, null] })] }), [["findings[0].value[1]", way("value")]]);
  assert.deepEqual(paths({ findings: [finding({ search_scope: "@{queries=System.Object[]}" })] }), [["findings[0].search_scope", way("search_scope")]]);
});

test("a mistake of the writer is not taken for a loss", () => {
  for (const { problems } of [
    save({ draft_id: "task_1", chapters: [chapter([{ heading: "Prices" }])] }),
    save({ draft_id: "task_1", figures: [table([{ cells: [] }])] }),
    save({ draft_id: "task_1", chapters: "see above" }),
    save({ draft_id: "task_1", chapters: [chapter(["The prices are low."])] }),
  ])
    assert.doesNotMatch(JSON.stringify(problems), /JSON text|did not arrive/);
});

test("a list written as text is the same as the list", () => {
  const same = (tool, whole, asText) => {
    const [list, text] = [tool(whole), tool(asText)];
    assert.equal(text.ok, true, JSON.stringify(text.problems));
    assert.deepEqual(text.args, list.args);
  };
  same(
    save,
    { figures: [table([ROW, ROW])], chapters: [chapter([SECTION, SECTION])] },
    { figures: [table(JSON.stringify([ROW, ROW]))], chapters: [chapter(JSON.stringify([SECTION, SECTION], null, 2))] },
  );
  // One level further out, and one further in
  same(save, { figures: [table([ROW])], chapters: [chapter([SECTION])] }, { figures: JSON.stringify([table([ROW])]), chapters: [JSON.stringify(chapter([SECTION]))] });
  same(save, { figures: [table([ROW])] }, { figures: [table([{ ...ROW, cells: JSON.stringify(ROW.cells), refs: JSON.stringify(ROW.refs) }])] });
  same(
    record,
    { findings: [finding({ sub_items: [SUB], search_scope: { source_types: ["community"] } }), finding({ finding_id: "f2", question: "pricing.plans", level: "quick", value: [PLAN] })], wrap_up: { leads: [LEAD] } },
    { findings: [finding({ sub_items: JSON.stringify([SUB]), search_scope: '{"source_types":["community"]}' }), finding({ finding_id: "f2", question: "pricing.plans", level: "quick", value: JSON.stringify([PLAN]) })], wrap_up: { leads: JSON.stringify([LEAD]) } },
  );
});
