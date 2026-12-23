// A batch sent to record_findings: what does not fit is sent back alone, a finding that falls only
// with its evidence is not held against its question, and long lists of problems say they are cut.
import assert from "node:assert/strict";
import test from "node:test";

import {
  checkFinding,
  checkToolCall,
  defaultRegistry,
  listProblems,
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
const FAR_OVER = { statement: "x".repeat(1501) };

test("an item far over a limit is set aside, and the rest go on", () => {
  const checked = check(call({ findings: range(10, (i) => finding(i, i === 3 ? FAR_OVER : {})) }));
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.args.findings.map((f) => f.finding_id), ["f0", "f1", "f2", "f4", "f5", "f6", "f7", "f8", "f9"]);
  assert.deepEqual(checked.args.malformed, {
    evidence: [],
    findings: [
      {
        index: 3,
        finding_id: "f3",
        question: "pricing.plans",
        problems: [{ path: "findings[3].statement", problem: "has 1501 characters; the limit is 500", code: "maxLength" }],
      },
    ],
  });
  assert.deepEqual(checked.args.intake.at.findings, [0, 1, 2, 4, 5, 6, 7, 8, 9]);
  // Every one of them, not only the ones a summary would list
  const many = check(call({ findings: range(25, (i) => finding(i, i % 2 ? FAR_OVER : {})) }));
  assert.equal(many.args.findings.length, 13);
  assert.deepEqual(many.args.malformed.findings.map(({ index }) => index), range(12, (i) => 2 * i + 1));
});

test("a text a little over its limit is taken and told about, in the answer as elsewhere", () => {
  const long = finding(0, { statement: "x".repeat(501), question: "pricing.vs_rivals", value: "y".repeat(700), sub_items: [{ id: "level", answer: "z".repeat(1261), evidence: ["q1"] }] });
  const { args } = check(call({ findings: [long] }));
  assert.deepEqual([args.findings, args.malformed], [[long], undefined]);
  assert.deepEqual(args.intake.overLimit.map(({ path, problem }) => `${path} ${problem}`), [
    "findings[0].statement has 501 characters; the limit is 500",
    "findings[0].sub_items[0].answer has 1261 characters; the limit is 1000",
    "findings[0].value has 700 characters; the limit is 600",
  ]);
  assert.deepEqual(args.intake.leftOut, []);
});

test("what lies around the items is left out alone: a lost wrap-up does not take the evidence with it", () => {
  const quote = (n) => ({ ref: `q${n}`, kind: "quote", url: "https://acme.example/", quote: "Pro is $19." });
  const lost = { unfinished: [null], leads: [1, 2], dead_ends: [null] };
  const { args } = check(call({ evidence: [quote(1), quote(2)], findings: [finding(0)], wrap_up: lost }));
  assert.deepEqual([args.evidence.length, args.findings.length, args.wrap_up], [2, 1, undefined]);
  assert.deepEqual(args.intake.leftOut.map(({ path }) => path), ["wrap_up.unfinished[0]", "wrap_up.leads[0]", "wrap_up.leads[1]", "wrap_up.dead_ends[0]"]);
  // What did arrive of it closes the card
  const lead = { seen: "A second site", source: "https://acme.example/about", why: "Same owner" };
  assert.deepEqual(check(call({ wrap_up: { ...lost, leads: [null, lead] } })).args.wrap_up, { leads: [lead] });
  // An empty wrap-up is a way of saying there is nothing to add
  assert.deepEqual(check(call({ wrap_up: { leads: [] } })).args.wrap_up, { leads: [] });
});

test("evidence without a ref of its own is taken under a name of the server's", () => {
  const quote = (over) => ({ kind: "quote", url: "https://acme.example/", quote: "Pro is $19.", ...over });
  const { args } = check(call({ evidence: [quote({}), quote({ ref: "e1" }), quote({ ref: "q1" }), quote({ ref: "q1", quote: "Free is free." }), quote({ ref: "q2" })] }));
  assert.deepEqual(args.evidence.map(({ ref }) => ref), ["unnamed-1", "unnamed-2", "unnamed-3", "unnamed-4", "q2"]);
  assert.deepEqual(args.intake.unusableRefs, [
    { ref: "unnamed-1", sent: null },
    { ref: "unnamed-2", sent: "e1" },
    { ref: "unnamed-3", sent: "q1" },
    { ref: "unnamed-4", sent: "q1" },
  ]);
  assert.deepEqual(args.intake.leftOut, []);
});

test("a finding keeps what arrived of it, and says when sub-items did not", () => {
  const sub = { id: "plans", answer: "One plan.", evidence: ["q1", null] };
  const sent = finding(0, { finding_id: null, param: null, sub_items: ["{id,answer}", sub], search_scope: "[object Object]", value: [null, { plan: "Pro", price: 19, currency: "USD", period: "month", color: "red" }] });
  const { args } = check(call({ findings: [sent] }));
  assert.deepEqual(args.findings, [finding(0, { finding_id: "pricing-plans", sub_items: [{ ...sub, evidence: ["q1"] }] })]);
  assert.deepEqual(args.intake.partial, [0]);
  assert.deepEqual(args.intake.leftOut.map(({ path }) => path), [
    "findings[0].sub_items[1].evidence[1]",
    "findings[0].sub_items[0]",
    "findings[0].search_scope",
    "findings[0].value[1].color",
    "findings[0].value[0]",
  ]);
  // Without its param a finding would answer something else
  const { malformed } = check(call({ findings: [finding(0, { param: { id: "uk" } })] })).args;
  assert.deepEqual(malformed.findings.map(({ problems }) => problems[0].path), ["findings[0].param"]);
});

test("a list or an object written out as JSON is read as what it is, and nothing else is", () => {
  const text = check(call({ findings: JSON.stringify([finding(0)]), wrap_up: '{"leads":[]}', evidence: "none" }));
  assert.deepEqual([text.args.findings, text.args.wrap_up], [[finding(0)], { leads: [] }]);
  assert.deepEqual(text.args.intake.leftOut.map(({ path, problem }) => `${path}: ${problem}`), [
    'evidence: must be an array, got "none"',
  ]);
});

test("a character no database stores is taken out of its text", () => {
  const broken = { value: [{ plan: "Caf\u0000e9", price: 19, currency: "USD", period: "month" }], statement: "One \ud83d plan, \u{1f600}." };
  const { args } = check(call({ findings: [finding(0, broken)] }));
  assert.deepEqual([args.findings[0].value[0].plan, args.findings[0].statement], ["Cafe9", "One  plan, \u{1f600}."]);
  const lines = { plan_id: "p", idempotency_key: "key-0001", cover_lines: { funding: "No\u0000ne \ud83d" } };
  assert.equal(checkToolCall("save_teardown_report", lines, validateToolArguments).args.cover_lines.funding, "None ");
});

test("the call is refused as a whole when its plan is missing or nothing in it can be used", () => {
  const { plan_id: _, ...noPlan } = call({ findings: [finding(0)] });
  const paths = (args) => {
    const { ok, problems } = check(args);
    assert.equal(ok, false, JSON.stringify(args));
    return problems.map(({ path }) => path);
  };
  assert.deepEqual(paths(noPlan), ["plan_id"]);
  assert.deepEqual(paths(call({ findings: ["text", 7, null] })), ["findings[0]", "findings[1]", "findings[2]"]);
  assert.deepEqual(paths(call({ findings: "text" })), ["findings"]);
  assert.deepEqual(paths(call({ findings: [finding(0, { question: 7 })] })), ["findings[0].question"]);
  assert.deepEqual(paths(call({ wrap_up: { leads: [null] } })), ["wrap_up.leads[0]"]);
  // Next to one that can be used, a finding without its question is only named
  const { args } = check(call({ findings: [finding(0, { question: undefined }), finding(1)] }));
  assert.deepEqual([args.findings.length, args.intake.at.findings, args.intake.leftOut[0].path], [1, [1], "findings[0].question"]);
});

test("nobody but the server says what was set aside", () => {
  const { args } = check(call({ findings: [finding(0)], malformed: { evidence: [], findings: [{ index: 9 }] }, intake: { leftOut: [] } }));
  assert.equal(args.malformed, undefined);
  assert.deepEqual(args.intake.leftOut.map(({ path }) => path), ["malformed", "intake"]);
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
