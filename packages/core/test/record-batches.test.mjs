// A batch sent to record_findings: what does not fit is sent back alone, a finding that falls only
// with its evidence is not held against its question, and long lists of problems say they are cut.
import assert from "node:assert/strict";
import test from "node:test";

import {
  checkFinding,
  checkToolCall,
  defaultRegistry,
  listProblems,
  originalPositions,
  validateToolArguments,
} from "../dist/index.js";

const reg = defaultRegistry();
const check = (args) => checkToolCall("record_findings", args, validateToolArguments);
const call = (over) => ({ plan_id: "plan_1", card: "usage", ...over });
const finding = (n, over = {}) => ({
  finding_id: `f${n}`,
  question: "pricing.plans",
  level: "quick",
  status: "supported",
  claim_type: "verified",
  value: [{ plan: "Pro", price: 19, currency: "USD", period: "month" }],
  statement: "Pro is $19 a month.",
  evidence: ["q1"],
  ...over,
});
const range = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const LONG = { statement: "x".repeat(501) };

test("one item over a limit is set aside, and the rest go on", () => {
  const checked = check(call({ findings: range(10, (i) => finding(i, i === 3 ? LONG : {})) }));
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.args.findings.map((f) => f.finding_id), ["f0", "f1", "f2", "f4", "f5", "f6", "f7", "f8", "f9"]);
  assert.deepEqual(checked.args.malformed, {
    evidence: [],
    findings: [
      {
        index: 3,
        finding_id: "f3",
        question: "pricing.plans",
        problems: [{ path: "findings[3].statement", problem: "has 501 characters; the limit is 500", code: "maxLength" }],
      },
    ],
  });
  assert.deepEqual(originalPositions(9, checked.args.malformed.findings), [0, 1, 2, 4, 5, 6, 7, 8, 9]);
});

test("every item with the same mistake is set aside, not only the ones a summary would list", () => {
  const checked = check(call({ findings: range(25, (i) => finding(i, i % 2 ? LONG : {})) }));
  assert.equal(checked.args.findings.length, 13);
  assert.deepEqual(checked.args.malformed.findings.map(({ index }) => index), range(12, (i) => 2 * i + 1));
});

test("an item with a character that cannot be stored is set aside with the place it is in", () => {
  const broken = { value: [{ plan: "Caf\u0000e9", price: 19, currency: "USD", period: "month" }], sub_items: [{ id: "plans", answer: "One \ud83d plan.", evidence: ["q1"] }] };
  const checked = check(call({ findings: [finding(0), finding(1, broken), finding(2, { statement: "Pro \u{1f600} is \u20ac19." })] }));
  assert.deepEqual(checked.args.findings.map((f) => f.finding_id), ["f0", "f2"]);
  const [{ problems }] = checked.args.malformed.findings;
  assert.deepEqual(problems.map(({ path }) => path), ["findings[1].value[0].plan", "findings[1].sub_items[0].answer"]);
  for (const { problem, code } of problems) assert.deepEqual([/null character or half of a character pair/.test(problem), code], [true, "format"]);
});

test("the call is refused as a whole when the mistake is not inside an item, or the item cannot be named", () => {
  const { plan_id: _, ...noPlan } = call({ findings: [finding(0), finding(1, LONG)] });
  const outer = check(noPlan);
  assert.equal(outer.ok, false);
  assert.deepEqual(outer.problems.map(({ path }) => path), ["plan_id"]);
  for (const broken of [{ finding_id: undefined }, { question: 7 }]) {
    const nameless = check(call({ findings: [finding(0, LONG), finding(1, broken)] }));
    assert.equal(nameless.ok, false);
    assert.ok(nameless.problems.some(({ path }) => path.startsWith("findings[1].")), JSON.stringify(nameless));
  }
  assert.equal(check(call({ findings: ["text"] })).ok, false);
  // Nobody but the server says what was set aside
  assert.equal(check(call({ findings: [finding(0)], malformed: { evidence: [], findings: [] } })).ok, false);
});

test("a call without mistakes is passed on as it came", () => {
  const args = call({ findings: [finding(0)] });
  assert.equal(check(args).args, args);
});

const CONTEXT = {
  index: 4,
  rejectionLimitReached: false,
  evidence: (ref) =>
    ref.startsWith("bad") ? { found: true, rejected: "INVALID_ARGUMENTS", detail: "quote has 501 characters" } : { found: true, kind: "quote" },
  candidateIds: null,
  postsSearched: true,
};
const judge = (question, f, ctx = {}) => checkFinding(reg.questions.get(question), { ...finding(0), question, ...f }, { ...CONTEXT, ...ctx });

test("a finding that falls with its evidence points at the evidence once, and is not counted", () => {
  const verdict = judge("usage.voices", {
    level: "deep",
    value: [{ kind: "praise", summary: "Easy to use" }],
    evidence: ["bad1", "q1"],
    sub_items: [
      { id: "praise", answer: "Easy.", evidence: ["bad1"] },
      { id: "complaints", answer: "Slow.", evidence: ["bad1", "bad2"] },
      { id: "cancel_reasons", answer: "Price.", evidence: ["q1"] },
    ],
  });
  assert.equal(verdict.accepted, false);
  assert.equal(verdict.counted, false);
  assert.equal(verdict.methodRef, null);
  assert.equal(verdict.reasonCode, "INVALID_ARGUMENTS");
  assert.deepEqual(verdict.problems.map(({ path }) => path), ["findings[4].evidence[0]", "findings[4].sub_items[1].evidence[1]"]);
  assert.match(verdict.problems[0].problem, /bad1 was rejected.*quote has 501 characters.*citations here can stay as they are/);

  // A mistake of its own next to it still counts
  const own = judge("pricing.plans", { evidence: ["bad1"], claim_type: undefined });
  assert.equal(own.counted, true);
});

test("only research that falls short sends the reader back to the method", () => {
  const cases = [
    // Format: the problem says what to write
    [judge("pricing.plans", { claim_type: undefined }), null],
    [judge("pricing.plans", { value: [{ plan: 7 }] }), null],
    [judge("pricing.plans", {}, { rejectionLimitReached: true }), null],
    // Method: a source type was not checked, a sub-item is missing, users' posts were not read
    [judge("pricing.plans", { status: "not_found", value: undefined, claim_type: undefined, evidence: undefined, search_scope: { source_types: ["reviews"] } }), "references/pricing.md#pricing.plans"],
    [judge("pricing.plans", { status: "not_found", value: undefined, claim_type: undefined, evidence: undefined }), "references/pricing.md#pricing.plans"],
    [judge("pricing.plans", { level: "deep", sub_items: [] }), "references/pricing.md#pricing.plans"],
    [judge("usage.voices", { level: "deep", value: [{ kind: "praise", summary: "Easy" }] }, { postsSearched: false }), "references/usage.md#usage.voices"],
  ];
  for (const [verdict, method] of cases) {
    assert.equal(verdict.accepted, false);
    assert.equal(verdict.methodRef, method, JSON.stringify(verdict.problems));
    assert.equal(verdict.counted, true);
  }
});

test("a list of problems that is cut says how many are left out", () => {
  const problems = range(21, (i) => ({ path: `p${i}`, problem: "wrong" }));
  assert.equal(listProblems(problems.slice(0, 20), 20).length, 20);
  const listed = listProblems(problems, 20, "findings[0]");
  assert.equal(listed.length, 21);
  assert.deepEqual(listed.at(-1), { path: "findings[0]", problem: "1 more problem not listed" });
  // The check of a whole call lists ten different mistakes
  const wrong = validateToolArguments("get_site_research", { site: "a.example", ...Object.fromEntries(range(12, (i) => [`extra_${i}`, 1])) });
  assert.equal(wrong.at(-1).problem, "2 more problems not listed");
});
