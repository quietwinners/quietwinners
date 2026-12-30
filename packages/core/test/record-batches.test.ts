// A batch sent to record_findings: what does not fit is sent back alone, a finding that falls only
// with its evidence is not held against its question, and long lists of problems say they are cut.
import assert from "node:assert/strict";
import test from "node:test";

import {
  checkFinding,
  checkToolCall,
  defaultRegistry,
  listProblems,
  recordIntake,
  recordSummary,
  sentRefOf,
  takenRefReminders,
  unusableRefHelp,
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

test("a finding whose lists came in without their content is told from one that is merely wrong", () => {
  const sub = { id: "plans", answer: "One plan.", evidence: ["q1"] };
  const deep = (sub_items, over = {}) => finding(0, { level: "deep", sub_items, ...over });
  const lost = (...findings) => check(call({ findings })).args.intake;
  // Nothing in the list, or a bare value where an object was
  for (const sub_items of [[], [null], [null, sub], [-1], [""], ["plans"], ["@{id=plans; answer=One plan.}"], "System.Object[]"]) {
    const intake = lost(deep(sub_items));
    assert.deepEqual([intake.lost.findings, intake.lost.subItems, intake.partial], [[0], [0], [0]], JSON.stringify(sub_items));
  }
  // What the answer lost says nothing about its sub-items
  assert.deepEqual(lost(finding(0), finding(1, { value: [null] }), finding(2, { value: [7] })).lost, { findings: [1, 2], subItems: [], wrapUp: false });
  // A finding sent back for a field of its own can have lost its lists as well
  assert.deepEqual(lost(finding(0), deep([], { status: undefined })).lost.findings, [1]);
  // Whole lists, one without a sub-item, one written out as text, and mistakes of the writer
  for (const over of [
    { level: "deep", sub_items: [sub] },
    { level: "deep", sub_items: [{ id: "plans" }] },
    { level: "deep", sub_items: JSON.stringify([sub]) },
    { level: "deep", sub_items: undefined },
    { sub_items: [] },
    { value: [{ plan: 7 }] },
    { value: "Pro is $19" },
    { claim_type: undefined },
  ]) {
    assert.deepEqual(lost(finding(0, over)).lost, { findings: [], subItems: [], wrapUp: false }, JSON.stringify(over));
  }

  const wrapUp = (wrap_up) => check(call({ findings: [finding(0)], wrap_up })).args.intake.lost.wrapUp;
  const lead = { seen: "A second site", source: "https://acme.example/about", why: "Same owner" };
  for (const value of [{ leads: [null] }, { leads: [lead, 3] }, { unfinished: "x" }, 7]) assert.equal(wrapUp(value), true, JSON.stringify(value));
  for (const value of [undefined, null, {}, { leads: [] }, { leads: [lead] }, { leads: [{ seen: "x" }] }]) assert.equal(wrapUp(value), false, JSON.stringify(value));
});

test("what is not said of a call was in order", () => {
  const whole = { leftOut: [], overLimit: [], at: { evidence: [0, 1], findings: [0] }, unusableRefs: [], partial: [], lost: { findings: [], subItems: [], wrapUp: false } };
  assert.deepEqual(recordIntake({}, 2, 1), whole);
  // A call that was checked by another version before it had to wait for its turn
  const { lost: _lost, ...before } = { ...whole, at: { evidence: [0, 2], findings: [3] }, partial: [3] };
  assert.deepEqual(recordIntake({ intake: before }, 2, 1), { ...before, lost: whole.lost });
});

test("the summary says how to write lists that were lost, and only then", () => {
  const counts = { evidence: { saved: 20, rejected: 0 }, findings: { saved: 0, rejected: 4 } };
  const said = (lost) => /On the way.*$/.exec(recordSummary({ ...counts, lost }))?.[0] ?? null;
  const again = "Send that again with each of these lists as JSON text, all of it in one string, and write them so in every later call.";
  assert.equal(said(undefined), null);
  assert.equal(said({ findings: false, wrapUp: false }), null);
  assert.equal(said({ findings: true, wrapUp: false }), `On the way, lists in some findings lost what was in them. ${again} Cite saved evidence by its id.`);
  assert.equal(said({ findings: true, wrapUp: true }), `On the way, lists in some findings and \`wrap_up\` lost what was in them. ${again} Cite saved evidence by its id.`);
  assert.equal(said({ findings: false, wrapUp: true }), `On the way, lists in \`wrap_up\` lost what was in them. ${again}`);
});

test("a ref is taken for the evidence sent with it as long as it can mean no other", () => {
  const help = (unusable, saved) => {
    const { taken, sent } = unusableRefHelp(unusable.map(([ref, name]) => ({ ref, sent: name })), (ref) => saved[ref]);
    return { taken: Object.fromEntries(taken), sent: Object.fromEntries(sent) };
  };
  assert.deepEqual(help([["n1", "ev1"], ["n2", "ev2"]], { n1: "e85", n2: "e57" }), { taken: { ev1: "n1", ev2: "n2" }, sent: {} });
  // Evidence that was turned down is still what the ref means, and its finding says what is wrong with it
  assert.deepEqual(help([["n1", "ev1"]], {}), { taken: { ev1: "n1" }, sent: {} });
  // The same quote twice is one piece of evidence; two quotes are not, and neither is one of two that came back
  assert.deepEqual(help([["n1", "q1"], ["n2", "q1"]], { n1: "e85", n2: "e85" }).taken, { q1: "n1" });
  assert.match(help([["n1", "q1"], ["n2", "q1"]], { n1: "e85", n2: "e86" }).sent.q1, /^2 pieces of evidence .* saved as e85, e86: cite the one you mean/);
  assert.deepEqual(help([["n1", "q1"], ["n2", "q1"]], { n1: "e85" }).taken, {});
  assert.match(help([["n1", "q1"], ["n2", "q1"]], {}).sent.q1, /came back; send it again with a ref of its own/);
  // One in the form of a permanent id is or will be other evidence's, unless it is the right one
  assert.deepEqual(help([["n1", "e5"]], { n1: "e5" }), { taken: { e5: "n1" }, sent: {} });
  assert.deepEqual(help([["n1", "e90"]], { n1: "e85" }), { taken: {}, sent: { e90: "e90 reads as a permanent id, and the evidence sent with it is saved as e85: cite that id" } });
  assert.match(help([["n1", "e90"]], {}).sent.e90, /came back; send it again with a ref of its own, such as q1$/);
  assert.match(help([["n1", "e5"], ["n2", "e5"]], { n1: "e5", n2: "e6" }).sent.e5, /^2 pieces of evidence .* saved as e5, e6/);
});

test("a ref that reads like an id is told about once, and shown as it was sent", () => {
  assert.deepEqual(takenRefReminders(new Map([["q1", "n1"]])), []);
  const [reminder, ...others] = takenRefReminders(new Map([["q1", "n1"], ["ev1", "n2"], ["ev2", "n3"]]));
  assert.deepEqual([reminder.code, reminder.path, others], ["REF_LIKE_AN_ID", "evidence", []]);
  assert.match(reminder.problem, /such as `ev1`, .* matched to the evidence sent with them/);
  const intake = { unusableRefs: [{ ref: "unnamed-1", sent: null }, { ref: "unnamed-2", sent: "ev1" }] };
  assert.deepEqual(["unnamed-1", "unnamed-2", "q2"].map((ref) => sentRefOf(intake, ref)), ["unnamed-1", "ev1", "q2"]);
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
    // A list that lost its sub-items on the way was researched all the same
    [judge("pricing.plans", { level: "deep", sub_items: [] }, { lostSubItems: true }), null],
    // Method: a source type was not checked, a sub-item is missing
    [judge("pricing.plans", { status: "not_found", value: undefined, claim_type: undefined, evidence: undefined, search_scope: { source_types: ["reviews"] } }), "references/pricing.md#pricing.plans"],
    [judge("pricing.plans", { status: "not_found", value: undefined, claim_type: undefined, evidence: undefined }), "references/pricing.md#pricing.plans"],
    [judge("pricing.plans", { level: "deep", sub_items: [] }), "references/pricing.md#pricing.plans"],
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
