// Cards, the overview, the site baseline, and the checks that go with recording one card at a time.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  asCardInput,
  cardOpenedEntry,
  clip,
  findingIdFor,
  storable,
  answerConflict,
  answerWeakPoints,
  buildBaseline,
  buildOverview,
  cardInputs,
  cardProgress,
  checkFinding,
  coverageOf,
  failedOnServer,
  currentAnswer,
  fitExcerpts,
  foldNotes,
  hostEffortMinutes,
  hostEffortTokens,
  isLongWithoutSubagents,
  judgmentInputs,
  judgmentInputSignatures,
  judgmentReads,
  judgmentsReadyToRun,
  looseEndWarnings,
  mergeRequirements,
  nextOverviewArgs,
  normalizeScope,
  notesFor,
  openLeads,
  openQuestionsReminder,
  optionalJudgmentInputs,
  outdatedJudgments,
  pickCard,
  planCards,
  planDelta,
  readMark,
  readRegistry,
  readyJudgments,
  recordSummary,
  requirementGaps,
  scopeRequirement,
  selfReportedWarnings,
  settleProblems,
  sharedFactsFor,
  sortSitePages,
  submissionSha,
  unchangedProblem,
  unreadSourceTypes,
  wrapUpEntry,
} from "../dist/index.js";
import { registryOffering } from "./registry.mjs";

// The direction scope is switched off in the registry; what it plans is tested all the same.
const reg = registryOffering("find-a-direction");
const NOW = new Date("2026-12-23T00:00:00Z");
const TODAY = "2026-12-23";
const FULL_HOST = { browser: true, subagents: true };

function planned(input, host = FULL_HOST) {
  const scope = normalizeScope(reg, input);
  assert.equal(scope.ok, true);
  const req = scopeRequirement(reg, scope.scope, host);
  const delta = planDelta(reg, req, () => 0);
  return { req, delta, cards: planCards(reg, delta, host), levels: mergeRequirements(req.required, req.background) };
}

const asRecord = (req) => Object.fromEntries([...req].map(([id, l]) => [id, l === 2 ? "deep" : "quick"]));

let nextId = 0;
function finding(question, patch = {}) {
  nextId += 1;
  const q = reg.questions.get(question);
  return {
    findingId: `f${nextId}`,
    version: 1,
    layer: "private",
    question,
    param: null,
    level: q.max === 2 ? "deep" : "quick",
    status: "supported",
    claimType: "verified",
    value: "x",
    statement: `${question} answered.`,
    subItems: null,
    extra: null,
    asOf: TODAY,
    planId: "p1",
    assignmentId: q.unit,
    evidence: ["e1"],
    ...patch,
  };
}

/** One answer per question, with enough parameters for questions asked once per rival or direction. */
function answersTo(questions) {
  return questions.flatMap((id) => {
    const min = reg.questions.get(id).paramMin;
    return min === null ? [finding(id)] : Array.from({ length: min }, (_, i) => finding(id, { param: `p${i}` }));
  });
}

/** The gaps of a plan whose data questions in `failed` the server could not get. */
const gaps = (required, findings, failed = []) => {
  const levels = new Map(Object.entries(required).map(([id, name]) => [id, name === "deep" ? 2 : 1]));
  return requirementGaps(levels, coverageOf(reg, findings, NOW), (id) => failed.includes(id));
};
const remind = (required, findings, failed = []) =>
  openQuestionsReminder(reg, gaps(required, findings, failed), (id) => failed.includes(id));

describe("cards by unit", () => {
  test("a full teardown gets one card per unit, in the order the registry's rules imply", () => {
    const { cards } = planned({ mode: "full" });
    const steps = new Map();
    for (const c of cards) steps.set(c.step, [...(steps.get(c.step) ?? []), c.card]);
    assert.deepEqual(steps.get(1), ["origin", "team", "audience", "usage", "acquisition", "rivals", "category"]);
    assert.deepEqual(steps.get(2), ["pricing", "product", "deps", "directions"]);
    assert.deepEqual(steps.get(3), ["revenue_claims", "conversion", "build", "hands_on"]);
    assert.deepEqual(steps.get(4), ["judgments"]);
    const by = new Map(cards.map((c) => [c.card, c]));
    assert.deepEqual(by.get("pricing").waitsFor, ["rivals"]);
    assert.deepEqual(by.get("directions").waitsFor, ["audience", "usage", "rivals"]);
    assert.deepEqual(by.get("deps").waitsFor, ["team"]);
    assert.equal(by.get("hands_on").runner, "main");
    assert.equal(by.get("judgments").runner, "main");
    assert.ok(cards.filter((c) => c.runner === "subagent").length === 14);
  });

  test("a direction is scored last, and its one new card runs beside the others", () => {
    const { req, cards } = planned({ mode: "find-a-direction" });
    const by = new Map(cards.map((c) => [c.card, c]));
    // The founders first, then how many people they reach, then what that means for a newcomer
    assert.deepEqual(by.get("team").questions, ["team.founders@quick", "team.channels@quick", "team.unfair_edge@deep"]);
    assert.equal(by.get("team").step, 1);
    assert.deepEqual(by.get("team").waitsFor, []);
    const judgments = by.get("judgments");
    assert.equal(judgments.step, Math.max(...cards.map((c) => c.step)));
    for (const card of ["team", "usage", "acquisition", "rivals", "deps", "build", "directions"])
      assert.ok(judgments.waitsFor.includes(card), card);
    assert.deepEqual(judgments.questions.slice(-5), ["demand", "growth", "entry", "playbook", "build"].map((key) => `scores.${key}@quick`));
    // Scoring how easy it is to build brings no browser test along
    assert.equal(by.has("hands_on"), false);
    assert.equal(req.handsOn, "not_in_scope");
    // The scores take a little longer; the new card does not, since it runs beside longer ones
    const minutes = (list) => hostEffortMinutes({ cards: list, mode: "find-a-direction" });
    assert.deepEqual(minutes(cards), { low: 14, high: 30 });
    assert.deepEqual(minutes(cards.filter((c) => c.card !== "team")), { low: 14, high: 30 });
  });

  test("a score of a direction waits for the answers its scope has, and goes stale when one changes", () => {
    const { req } = planned({ mode: "find-a-direction" });
    const required = asRecord(req.required);
    const answers = [...req.required.keys()].filter((id) => !id.startsWith("scores."));
    const ready = (findings) =>
      readyJudgments(reg, { required, coverage: coverageOf(reg, findings, NOW), settledData: new Set() }).filter((ref) => ref.startsWith("scores."));
    const all = answersTo(answers);
    assert.equal(ready(all).length, 5);
    assert.deepEqual(ready(all.filter((f) => f.question !== "team.unfair_edge")), ["demand", "growth", "entry", "build"].map((key) => `scores.${key}@quick`));

    const score = finding("scores.playbook", { level: "quick", value: 2 });
    score.extra = { input_versions: judgmentInputSignatures(reg, score, all, NOW) };
    assert.deepEqual(outdatedJudgments(reg, [...all, score], NOW), []);
    const revised = all.map((f) => (f.question === "team.unfair_edge" ? { ...f, version: 2 } : f));
    assert.deepEqual(outdatedJudgments(reg, [...revised, score], NOW), [
      { question: "scores.playbook", param: null, changed: ["team.unfair_edge"] },
    ]);
  });

  test("every open question is on exactly one card, after the questions of that card it builds on", () => {
    for (const input of [
      ...["quick", "find-a-direction", "full"].map((mode) => ({ mode })),
      ...Object.keys(reg.raw.capabilities).map((id) => ({ focus: [id] })),
    ]) {
      const { cards, delta } = planned(input);
      const listed = cards.flatMap((c) => c.questions.map((ref) => ref.split("@")[0]));
      const open = [...mergeRequirements(delta.required, delta.background).keys()].filter((id) =>
        ["research", "hands-on", "host-judgment"].includes(reg.questions.get(id).kind),
      );
      assert.deepEqual([...listed].sort(), [...open].sort(), JSON.stringify(input));
      const byName = new Map(cards.map((c) => [c.card, c]));
      for (const c of cards) {
        for (const other of c.waitsFor) assert.ok(byName.get(other).step < c.step, `${c.card} before ${other}`);
        const ids = c.questions.map((ref) => ref.split("@")[0]);
        for (const rule of reg.rules) {
          const at = ids.indexOf(rule.question);
          if (at < 0) continue;
          for (const [target] of rule.targets) {
            const dep = ids.indexOf(target);
            if (dep >= 0) assert.ok(dep < at, `${target} must come before ${rule.question} on ${c.card}`);
          }
        }
      }
    }
  });

  test("an agent without subagents works every card itself, and is told when that is too long", () => {
    const bare = { browser: false, subagents: false };
    const { cards } = planned({ mode: "full" }, bare);
    assert.ok(cards.every((c) => c.runner === "main"));
    assert.equal(cards.some((c) => c.card === "hands_on"), false);
    assert.equal(isLongWithoutSubagents(cards, bare), true);
    assert.equal(isLongWithoutSubagents(planned({ mode: "quick" }, bare).cards, bare), false);
    assert.equal(isLongWithoutSubagents(planned({ mode: "full" }).cards, FULL_HOST), false);
  });

  test("a couple of questions are not worth a subagent", () => {
    const { cards } = planned({ focus: ["how-much-it-makes"] });
    assert.deepEqual(cards.map((c) => [c.card, c.runner]), [["pricing", "main"], ["revenue_claims", "main"]]);
  });

  test("a shared fact is collected by a card that finishes before the ones that cite it start", () => {
    const steps = new Map(planned({ mode: "full" }).cards.map((c) => [c.card, c.step]));
    assert.ok(reg.sharedFacts.length > 3);
    for (const fact of reg.sharedFacts) {
      const owner = reg.questions.get(fact.collectedBy).unit;
      for (const user of fact.usedBy) {
        const unit = reg.questions.get(user).unit;
        assert.ok(steps.get(owner) < steps.get(unit), `${fact.title}: ${owner} must come before ${unit}`);
      }
    }
  });
});

describe("what a teardown costs the user's AI", () => {
  const effort = (input, host) => {
    const { cards } = planned(input, host);
    return hostEffortTokens({ cards, mode: input.mode ?? null });
  };
  const ALONE = { browser: true, subagents: false };

  test("the range has fixed ends for a full teardown, and shrinks with the scope", () => {
    const full = effort({ mode: "full" });
    assert.deepEqual(full, { low: 28_000_000, high: 71_000_000 });
    const direction = effort({ mode: "find-a-direction" });
    const quick = effort({ mode: "quick" });
    const question = effort({ focus: ["how-much-it-makes"] });
    for (const [less, more] of [[direction, full], [quick, direction], [question, full]]) {
      assert.ok(less.low < more.low && less.high < more.high);
    }
    assert.deepEqual(hostEffortTokens({ cards: [], mode: "full" }), { low: 0, high: 0 });
  });

  test("no mode and no single question is given a range too wide to plan by", () => {
    const scopes = [...["quick", "find-a-direction", "full"].map((mode) => ({ mode })), ...Object.keys(reg.raw.capabilities).map((id) => ({ focus: [id] }))];
    for (const input of scopes) {
      for (const host of [FULL_HOST, ALONE, { browser: false, subagents: true }]) {
        const { low, high } = effort(input, host);
        assert.ok(low > 0 && high < low * 3, `${JSON.stringify(input)}: ${low} to ${high}`);
      }
    }
  });

  test("a card costs the same whether it has two questions or eight, and less when they need main answers only", () => {
    const card = (count, level = "deep") => ({
      card: "pricing",
      runner: "subagent",
      step: 1,
      questions: Array.from({ length: count }, (_, i) => `pricing.q${i}@${level}`),
    });
    const cost = (...cards) => hostEffortTokens({ cards, mode: "full" });
    assert.deepEqual(cost(card(2)), cost(card(8)));
    assert.ok(cost(card(2, "quick")).high < cost(card(2)).high);
    assert.ok(cost(card(2), card(2)).low > cost(card(4)).low);
  });

  test("without subagents the cards are worked one after another, which takes longer", () => {
    const split = hostEffortMinutes({ cards: planned({ mode: "full" }).cards, mode: "full" });
    const inTurn = hostEffortMinutes({ cards: planned({ mode: "full" }, ALONE).cards, mode: "full" });
    assert.ok(split.low >= 20 && split.high <= 60, JSON.stringify(split));
    assert.ok(inTurn.high > split.high && inTurn.low > split.low);
  });
});

describe("which cards can go out", () => {
  const { cards, levels } = planned({ mode: "full" });
  const progress = (findings, started = new Set()) =>
    cardProgress(reg, { cards, levels, coverage: coverageOf(reg, findings, NOW), started });

  test("at the start every card that waits for nothing is ready", () => {
    const { ready, waiting } = progress([]);
    assert.deepEqual(ready, ["origin", "team", "audience", "usage", "acquisition", "rivals", "category"]);
    assert.deepEqual(waiting.find((w) => w.card === "pricing").waitingOn, ["rivals.list@quick"]);
  });

  test("a card is ready once its own needs are met, whatever else its step waits for", () => {
    const { ready, waiting } = progress(answersTo(["rivals.list"]), new Set(["rivals"]));
    assert.ok(ready.includes("pricing"));
    assert.ok(ready.includes("product"));
    assert.equal(ready.includes("rivals"), false);
    assert.deepEqual(waiting.find((w) => w.card === "directions").waitingOn, ["audience.job@quick", "usage.evidence@quick"]);
  });

  test("a card that has started or has nothing open is not offered again", () => {
    const own = cards.find((c) => c.card === "category").questions.map((ref) => ref.split("@")[0]);
    const { ready } = progress(answersTo(own), new Set(["origin"]));
    assert.equal(ready.includes("category"), false);
    assert.equal(ready.includes("origin"), false);
  });

  test("a quick answer from earlier does not count for a deep question", () => {
    const shallow = [finding("pricing.visibility", { level: "quick" })];
    const { waiting } = progress(shallow);
    // conversion.path needs pricing.visibility at quick level only, so it no longer waits.
    assert.equal(waiting.some((w) => w.card === "conversion"), false);
    const { waiting: build } = progress([finding("product.core", { asOf: "2026-01-01" })]);
    assert.deepEqual(build.find((w) => w.card === "build").waitingOn, ["product.core@quick"]);
  });
});

describe("what a card leaves behind", () => {
  const entry = (card, questions, wrapUp, stored = []) =>
    wrapUpEntry(foldNotes(stored), { card, questions, wrapUp });

  test("leads get ids that keep counting, and a lead sent twice is stored once", () => {
    const lead = { seen: "Second site by the same maker", source: "https://a.example", why: "May share traffic" };
    const first = entry("origin", ["origin.launch"], { leads: [lead] });
    assert.deepEqual(first.leadIds, ["l1"]);
    const again = entry("origin", ["origin.launch"], { leads: [lead, { ...lead, seen: "Another" }] }, [first.entry]);
    assert.deepEqual(again.leadIds, ["l1", "l2"]);
    assert.equal(again.entry.leads.length, 1);
    const notes = foldNotes([first.entry, again.entry]);
    assert.deepEqual(notes.leads.map((l) => l.lead_id), ["l1", "l2"]);
    assert.ok(notes.closedCards.has("origin"));
  });

  test("a settled lead leaves the open list; an unknown one is refused by name", () => {
    const { entry: wrapped } = entry("team", ["team.founders"], {
      leads: [
        { seen: "A", source: "s", why: "w" },
        { seen: "B", source: "s", why: "w" },
      ],
    });
    const notes = foldNotes([wrapped, { type: "settle_leads", settled: [{ lead_id: "l1", decision: "parked", note: "waits for pricing" }] }]);
    assert.deepEqual(openLeads(notes).map((l) => l.lead_id), ["l2"]);
    assert.equal(notes.leads[0].note, "waits for pricing");
    assert.deepEqual(settleProblems(notes, [{ lead_id: "l2", decision: "concluded" }]), []);
    assert.match(settleProblems(notes, [{ lead_id: "l9", decision: "concluded" }])[0].problem, /no lead l9 in this plan; it has l1, l2/);
    assert.match(settleProblems(foldNotes([]), [{ lead_id: "l1", decision: "concluded" }])[0].problem, /no card of this plan reported a lead/);
  });

  test("a follow-up card gets the notes of the card before it, and nobody else's", () => {
    const pricing = entry("pricing", ["pricing.plans", "pricing.terms"], {
      unfinished: [{ question: "pricing.terms", missing: "Refund practice", next_step: "Ask support" }],
      leads: [{ seen: "Enterprise price in a PDF", source: "https://x.example/p.pdf", why: "Other revenue line" }],
      dead_ends: [{ kind: "blocked", target: "Refund policy", source: "https://x.example/terms", result: "HTTP 404" }],
    }).entry;
    const team = entry("team", ["team.founders"], {
      dead_ends: [{ kind: "wrong_entity", target: "Example Ltd", source: "company register", result: "a bakery in Leeds" }],
    }, [pricing]).entry;
    const notes = foldNotes([pricing, team]);
    const near = notesFor(notes, ["pricing.terms"]);
    assert.equal(near.unfinished.length, 1);
    assert.equal(near.leads.length, 1);
    assert.deepEqual(near.deadEnds.map((d) => d.target), ["Refund policy"]);
    assert.equal("questions" in near.deadEnds[0], false);
    assert.deepEqual(notesFor(notes, ["category.history"]), { unfinished: [], leads: [], deadEnds: [] });
    // A gap named for one question does not follow a card on another question of the unit.
    assert.equal(notesFor(notes, ["pricing.plans"]).unfinished.length, 0);
  });

  test("the same dead end reported later replaces the earlier report", () => {
    const end = { kind: "blocked", target: "Reviews", source: "https://r.example", result: "timeout" };
    const a = entry("usage", ["usage.voices"], { dead_ends: [end] }).entry;
    const b = entry("usage", ["usage.voices"], { dead_ends: [{ ...end, result: "login wall" }] }).entry;
    assert.deepEqual(foldNotes([a, b]).deadEnds.map((d) => d.result), ["login wall"]);
  });
});

describe("judgments and their inputs", () => {
  test("a judgment is outdated once an answer it read has a new version, and says which", () => {
    const inputs = [finding("audience.job"), finding("usage.evidence"), finding("usage.voices")];
    const score = finding("scores.demand", { value: 4 });
    score.extra = { input_versions: judgmentInputSignatures(reg, score, inputs, NOW) };
    assert.deepEqual(outdatedJudgments(reg, [...inputs, score], NOW), []);
    const changed = inputs.map((f) => (f.question === "usage.voices" ? { ...f, version: 2 } : f));
    assert.deepEqual(outdatedJudgments(reg, [...changed, score], NOW), [
      { question: "scores.demand", param: null, changed: ["usage.voices"] },
    ]);
    // A new answer it never read counts too; an answer to an unrelated question does not.
    assert.deepEqual(outdatedJudgments(reg, [...inputs, finding("audience.motive"), score], NOW)[0].changed, ["audience.motive"]);
    assert.deepEqual(outdatedJudgments(reg, [...inputs, finding("deps.upstream"), score], NOW), []);
    // An old answer that has expired was never an input, so it does not make the judgment look outdated.
    assert.deepEqual(outdatedJudgments(reg, [...inputs, finding("audience.motive", { asOf: "2024-01-01" }), score], NOW), []);
  });

  test("a verdict on one direction follows the check of that direction only", () => {
    const checks = ["a", "b"].map((param) => finding("directions.check", { param }));
    const verdict = finding("direction_verdict.verdict", { param: "a" });
    verdict.extra = { input_versions: judgmentInputSignatures(reg, verdict, checks, NOW) };
    const other = [checks[0], { ...checks[1], version: 2 }];
    assert.deepEqual(outdatedJudgments(reg, [...other, verdict], NOW), []);
    const own = [{ ...checks[0], version: 2 }, checks[1]];
    assert.deepEqual(outdatedJudgments(reg, [...own, verdict], NOW)[0], {
      question: "direction_verdict.verdict",
      param: "a",
      changed: ["directions.check"],
    });
  });

  test("a judgment is ready when its inputs are in; data that will not come does not hold it back", () => {
    const { req } = planned({ mode: "full" });
    const required = asRecord(req.required);
    const inputs = answersTo(["product.core", "build.scope", "build.off_the_shelf", "build.backend", "build.blockers"]);
    const coverage = coverageOf(reg, inputs, NOW);
    assert.equal(readyJudgments(reg, { required, coverage, settledData: new Set() }).includes("build_time.estimate@deep"), false);
    assert.ok(readyJudgments(reg, { required, coverage, settledData: new Set(["stack.fingerprint"]) }).includes("build_time.estimate@deep"));
    assert.deepEqual(readyJudgments(reg, { required, coverage: coverageOf(reg, [], NOW), settledData: new Set() }), []);
  });

  test("revenue takes the usage answer when there is one, and no plan gains a question for it", () => {
    assert.equal(judgmentInputs(reg, "revenue", 2).has("usage.evidence"), false);
    assert.deepEqual([...optionalJudgmentInputs(reg, "revenue", 1)], [["usage.evidence", 1]]);
    assert.deepEqual([...optionalJudgmentInputs(reg, "revenue", 2)], [["usage.evidence", 2]]);
    assert.equal(judgmentReads(reg, "revenue", 2).get("usage.evidence"), 2);
    assert.deepEqual([...judgmentReads(reg, "engine", 2)], [...judgmentInputs(reg, "engine", 2)]);
    for (const input of [{ mode: "quick" }, { focus: ["how-much-it-makes"] }]) {
      const { levels } = planned(input);
      assert.ok(levels.has("revenue.estimate"));
      assert.equal(levels.has("usage.evidence"), false);
    }
  });

  test("revenue waits for a usage answer the plan still owes, and for no other optional one", () => {
    const asked = { "revenue.estimate": "deep", "revenue.fact": "deep" };
    const needed = answersTo([...judgmentInputs(reg, "revenue", 2).keys()]);
    const ready = (required, more = [], inputsRequired = true) =>
      judgmentsReadyToRun(reg, required, coverageOf(reg, [...needed, ...more], NOW), null, { inputsRequired }).map((j) => j.unit);
    const withUsage = { ...asked, "usage.evidence": "deep" };
    assert.deepEqual(ready(asked), ["revenue"]);
    assert.deepEqual(ready(withUsage), []);
    assert.deepEqual(ready(withUsage, [finding("usage.evidence", { level: "quick" })]), []);
    assert.deepEqual(ready(withUsage, [finding("usage.evidence")]), ["revenue"]);
    assert.deepEqual(ready(withUsage, [finding("usage.evidence", { status: "not_found" })]), ["revenue"]);
    // A server that records its judgments as unjudged reads nothing, so it waits for nothing
    assert.deepEqual(ready(withUsage, [], false), ["revenue"]);
  });

  test("a revenue estimate is outdated once the usage answer it read is replaced", () => {
    const inputs = [...answersTo(["traffic.visits", "pricing.plans", "revenue_claims.lines"]), finding("usage.evidence")];
    const estimate = finding("revenue.estimate", { param: "one_time/web" });
    estimate.extra = { input_versions: judgmentInputSignatures(reg, estimate, inputs, NOW) };
    assert.deepEqual(outdatedJudgments(reg, [...inputs, estimate], NOW), []);
    const replaced = inputs.map((f) => (f.question === "usage.evidence" ? { ...f, version: 2 } : f));
    assert.deepEqual(outdatedJudgments(reg, [...replaced, estimate], NOW), [
      { question: "revenue.estimate", param: "one_time/web", changed: ["usage.evidence"] },
    ]);
  });
});

test("a card reads answers that help it, and those change neither the plan nor what it waits for", () => {
  const without = readRegistry({ ...reg.raw, read_first: {} });
  const inputs = (r, card) => cardInputs(r, new Map(card.questions.map((ref) => [ref.split("@")[0], 2])));
  for (const mode of ["full", "find-a-direction", "quick"]) {
    const plan = (r) => {
      const scope = normalizeScope(r, { mode });
      const req = scopeRequirement(r, scope.scope, FULL_HOST);
      return { req: { ...req }, cards: planCards(r, planDelta(r, req, () => 0), FULL_HOST) };
    };
    assert.deepEqual(plan(reg), plan(without), mode);
  }
  const { cards } = planned({ mode: "full" });
  const build = cards.find((c) => c.card === "build");
  assert.ok(inputs(reg, build).has("pricing.plans"));
  assert.equal(inputs(without, build).has("pricing.plans"), false);
  assert.equal(build.waitsFor.includes("pricing"), false);
});

test("a card gets the answers it builds on without their sub-items", () => {
  const input = { question: "pricing.plans", value: [1], statement: "s", sub_items: [{ id: "a" }] };
  assert.deepEqual(asCardInput(input), { question: "pricing.plans", value: [1], statement: "s" });
});

describe("the overview", () => {
  const { req, cards } = planned({ mode: "full" });
  const overview = (findings, patch = {}) =>
    buildOverview(reg, {
      cards,
      required: asRecord(req.required),
      background: asRecord(req.background),
      findings,
      evidenceOf: (f) => f.evidence,
      recordedAt: (f) => f.recordedAt ?? 0,
      coverage: coverageOf(reg, findings, NOW),
      sources: [],
      notes: foldNotes([]),
      planId: "p1",
      collecting: false,
      only: null,
      since: null,
      now: NOW,
      ...patch,
    });
  const at = (question, recordedAt, patch = {}) => finding(question, { recordedAt, ...patch });

  test("lists every required question, answered or not", () => {
    const { answers } = overview([finding("pricing.plans")]);
    const ids = answers.map((a) => a.question.split("@")[0]);
    for (const id of req.required.keys()) assert.ok(ids.includes(id), id);
    assert.equal(answers.find((a) => a.question === "pricing.terms@deep").status, "missing");
    assert.deepEqual(answers.find((a) => a.question === "pricing.plans@deep"), {
      question: "pricing.plans@deep",
      status: "supported",
      claim_type: "verified",
      statement: "pricing.plans answered.",
      evidence: ["e1"],
      version: 1,
    });
  });

  test("names the card only when it is not the unit's own", () => {
    const { answers } = overview([finding("pricing.plans", { assignmentId: "pricing-recheck" }), finding("pricing.terms")]);
    assert.equal(answers.find((a) => a.question === "pricing.plans@deep").card, "pricing-recheck");
    assert.equal(answers.find((a) => a.question === "pricing.terms@deep").card, undefined);
  });

  test("marks what is weak: unread sources, one-sided backing, a search taken to its end", () => {
    const { answers } = overview([
      finding("pricing.terms", {
        status: "uncertain",
        claimType: "self_reported",
        extra: { search_scope: { source_types: ["pricing_page"], failed_source_types: ["community"], exhausted: true } },
        subItems: [
          { id: "refund", status: "found", answer: "a", evidence: ["e2"] },
          { id: "practice", status: "not_found", answer: "b" },
        ],
      }),
      finding("category.history", { asOf: "2020-01-01" }),
    ]);
    const row = answers.find((a) => a.question === "pricing.terms@deep");
    assert.deepEqual(row.weak_points, ["source_failed", "self_reported_only", "exhausted"]);
    assert.deepEqual(row.failed_source_types, ["community"]);
    assert.deepEqual(row.sub_items, { practice: "not_found" });
    assert.deepEqual(row.evidence, ["e1", "e2"]);
    assert.deepEqual(answers.find((a) => a.question === "category.history@deep").weak_points, ["expired"]);
    // Scores and traffic are estimates by nature; saying so on every row would only be noise.
    assert.deepEqual(answerWeakPoints(reg, finding("scores.demand", { claimType: "estimated" }), true), []);
    assert.deepEqual(answerWeakPoints(reg, finding("traffic.visits", { claimType: "estimated" }), true), []);
  });

  test("folds many answers to one data question, and keeps one row per direction", () => {
    const rivals = ["a.example", "b.example", "c.example", "d.example"].map((param, i) =>
      finding("traffic.rivals", { param, statement: `About ${i} visits to ${param}.`, assignmentId: null, evidence: [`e${i + 5}`] }),
    );
    const checks = ["x", "y"].map((param) => finding("directions.check", { param }));
    const { answers } = overview([...rivals, ...checks]);
    const folded = answers.filter((a) => a.question.startsWith("traffic.rivals"));
    assert.equal(folded.length, 1);
    assert.match(folded[0].statement, /^4 answers: .*c\.example\. And 1 more\.$/);
    assert.deepEqual(folded[0].evidence, ["e5", "e6", "e7", "e8"]);
    assert.deepEqual(answers.filter((a) => a.question.startsWith("directions.check")).map((a) => a.param), ["x", "y"]);
  });

  test("shows failed automatic data with its reason, and offers no card while data is still coming", () => {
    const sources = [
      { question: "stack.fingerprint", status: "failed", note: "rate limited" },
      { question: "ads.libraries", status: "pending" },
    ];
    const { answers, ready_cards: ready } = overview([], { sources, collecting: true });
    assert.deepEqual(answers.find((a) => a.question === "stack.fingerprint@quick"), {
      question: "stack.fingerprint@quick",
      status: "failed",
      statement: "rate limited",
    });
    assert.equal(answers.find((a) => a.question === "ads.libraries@quick").status, "pending");
    assert.deepEqual(ready, []);
  });

  test("a unit filter narrows the rows but not the plan's own lists", () => {
    const only = new Set(["pricing.plans", "pricing.terms"]);
    const { answers, ready_cards: ready } = overview([], { only });
    assert.deepEqual(answers.map((a) => a.question), ["pricing.plans@deep", "pricing.terms@deep"]);
    assert.ok(ready.includes("origin"));
  });

  test("read again with its mark, it lists what was recorded since and counts the rest", () => {
    const first = [at("pricing.plans", 1000), at("origin.launch", 2000), finding("admission.identity")];
    const { mark, answers: all, ...rest } = overview(first);
    assert.equal("unchanged" in rest, false);
    assert.ok(all.some((a) => a.status === "missing"));

    const nothing = overview(first, { since: readMark(mark) });
    assert.deepEqual([nothing.answers, nothing.unchanged, nothing.mark], [[], 3, mark]);
    // What can go out and what is waiting is said in full every time
    assert.deepEqual([nothing.ready_cards, nothing.waiting_cards], [rest.ready_cards, rest.waiting_cards]);

    const later = overview(
      [at("pricing.plans", 3000, { version: 2, statement: "Plans changed." }), ...first.slice(1), at("pricing.terms", 3001)],
      { since: readMark(mark) },
    );
    assert.deepEqual(later.answers.map((a) => [a.question, a.version]), [["pricing.plans@deep", 2], ["pricing.terms@deep", 1]]);
    assert.equal(later.unchanged, 2);
    assert.equal(readMark(later.mark), 3001);
  });

  test("a source that failed is named again on every read; an open question is left to the coverage", () => {
    const sources = [{ question: "stack.fingerprint", status: "failed", note: "rate limited" }];
    const { answers, unchanged } = overview([at("pricing.plans", 1000)], { since: 1000, sources });
    assert.deepEqual(answers.map((a) => a.question), ["stack.fingerprint@quick"]);
    assert.equal(unchanged, 1);
  });

  test("answers folded into one row come back together when one of them is new", () => {
    const rivals = ["a.example", "b.example"].map((param, i) =>
      at("traffic.rivals", 1000 + i, { param, statement: `About ${i} visits to ${param}.` }),
    );
    const seen = overview(rivals, { since: 1001 });
    assert.deepEqual([seen.answers, seen.unchanged], [[], 1]);
    const { answers } = overview([...rivals, at("traffic.rivals", 2000, { param: "c.example" })], { since: 1001 });
    assert.equal(answers.length, 1);
    assert.match(answers[0].statement, /^3 answers: /);
  });

  test("an overview of some questions has no mark, because it does not tell what is new in the others", () => {
    const only = new Set(["pricing.plans"]);
    const narrow = overview([at("pricing.plans", 1000), at("origin.launch", 2000)], { only });
    assert.equal("mark" in narrow, false);
    assert.equal(nextOverviewArgs(narrow, { site: "example.com", planId: "p1" }), null);
  });

  test("the next read is spelled out while more answers are expected", () => {
    const plan = { site: "example.com", planId: "p1" };
    const running = overview([at("pricing.plans", 1000)]);
    assert.deepEqual(nextOverviewArgs(running, plan), {
      site: "example.com",
      plan_id: "p1",
      detail: "overview",
      since: running.mark,
    });
    assert.equal(nextOverviewArgs(overview([at("pricing.plans", 1000)], { cards: [], required: {} }), plan), null);
  });

  test("something that is not a mark is turned down, with the way to read everything", () => {
    assert.equal(readMark(undefined), null);
    for (const wrong of ["2026-12-23", "", "e12 ", "MFK3A9X2", "a".repeat(12)]) {
      assert.throws(
        () => readMark(wrong),
        (e) => e.code === "INVALID_ARGUMENTS" && e.data.fields[0].path === "since" && /leave it out/.test(e.data.fields[0].problem),
        wrong,
      );
    }
  });

  test("a card that answered something in this plan is running; the same name in an old plan is not", () => {
    const now = overview([finding("origin.launch")]);
    assert.equal(now.ready_cards.includes("origin"), false);
    const old = overview([finding("origin.launch", { planId: "p0" })]);
    assert.ok(old.ready_cards.includes("origin"));
  });
});

describe("the site baseline", () => {
  const same = (host) => host === "example.com" || host.endsWith(".example.com");

  test("sorts links by what their address says, and never guesses", () => {
    const pages = sortSitePages(
      [
        "https://example.com/",
        "https://example.com/pricing",
        "https://example.com/pricing/?ref=nav#plans",
        "https://www.example.com/blog/pricing-mistakes",
        "https://example.com/blog/2026/about/pricing",
        "https://example.com/about-us.html",
        "https://shop.example.com/policies/refund-policy",
        "https://example.com/archive",
        "https://example.com/logo.png",
        "https://other.example/pricing",
        "mailto:hi@example.com",
        "not a url",
      ],
      same,
    );
    assert.deepEqual(pages.pricing, ["https://example.com/pricing"]);
    assert.deepEqual(pages.about, ["https://example.com/about-us.html"]);
    assert.deepEqual(pages.terms, ["https://shop.example.com/policies/refund-policy"]);
    assert.deepEqual(pages.other, [
      "https://example.com/archive",
      "https://www.example.com/blog/pricing-mistakes",
      "https://example.com/blog/2026/about/pricing",
    ]);
    assert.equal(pages.careers, undefined);
  });

  test("fits page texts into the budget and gives a short page's room to a long one", () => {
    const text = (n) => "word ".repeat(n / 5);
    const fitted = fitExcerpts([
      { page: "home", url: "h", text: text(20_000) },
      { page: "pricing", url: "p", text: text(500) },
      { page: "about", url: "a", text: "" },
    ]);
    assert.deepEqual(fitted.map((p) => p.page), ["home", "pricing"]);
    assert.equal(fitted[1].text.length, 500);
    const total = fitted.reduce((sum, p) => sum + p.text.length, 0);
    assert.ok(total <= 12_010 && total > 11_000, String(total));
    assert.ok(fitted[0].text.endsWith("…"));
    assert.deepEqual(fitExcerpts([]), []);
  });

  test("brings together names, pages, what is missing and what could not be read", () => {
    const notes = foldNotes([
      {
        type: "wrap_up",
        card: "team",
        questions: ["team.founders"],
        unfinished: [],
        leads: [],
        dead_ends: [
          { kind: "wrong_entity", target: "Example Ltd", source: "register", result: "a bakery in Leeds" },
          { kind: "blocked", target: "Reviews", source: "https://r.example", result: "login wall" },
          { kind: "empty", target: "Jobs", source: "https://j.example", result: "no roles" },
        ],
      },
    ]);
    const baseline = buildBaseline(reg, {
      host: "example.com",
      visit: {
        as_of: TODAY,
        brand: "Example",
        search_as: ["example", "Example Labels"],
        check_only: ["Example Holdings"],
        pages: { pricing: ["https://example.com/pricing"] },
        excerpts: [{ page: "home", url: "https://example.com", text: "Labels for bakeries." }],
      },
      storeIds: ["app_store: 123"],
      findings: [
        finding("store.metrics", { status: "not_applicable", statement: "No app store links were found." }),
        finding("ads.libraries", { status: "not_found", statement: "No ads were found." }),
        finding("traffic.visits"),
      ],
      failedSources: [{ source: "stack.fingerprint", reason: "timed out" }],
      notes,
    });
    assert.deepEqual(baseline.names, {
      site: "example.com",
      brand: "Example",
      search_as: ["Example", "example.com", "Example Labels"],
      check_only: ["Example Holdings"],
      store_ids: ["app_store: 123"],
      not_this_site: ["Example Ltd: a bakery in Leeds"],
    });
    assert.deepEqual(baseline.pages, { pricing: ["https://example.com/pricing"] });
    assert.deepEqual(baseline.not_there, [
      { question: "store.metrics", note: "No app store links were found. This does not prove there is none." },
      { question: "ads.libraries", note: "No ads were found." },
    ]);
    assert.deepEqual(baseline.unreachable, [
      { source: "stack.fingerprint", reason: "timed out" },
      { source: "https://r.example", reason: "login wall" },
    ]);
  });

  test("still says who the site is when its pages could not be read", () => {
    const baseline = buildBaseline(reg, {
      host: "example.com",
      visit: null,
      storeIds: [],
      findings: [],
      failedSources: [],
      notes: foldNotes([]),
    });
    assert.deepEqual(baseline.names.search_as, ["example.com"]);
    assert.deepEqual([baseline.pages, baseline.excerpts], [{}, []]);
  });
});

describe("the questions and inputs of one card", () => {
  const { req, cards } = planned({ mode: "full" });
  const scope = { required: asRecord(req.required), background: asRecord(req.background), cards };

  test("a plan card brings its own questions; a made-up one names them", () => {
    assert.deepEqual([...pickCard(reg, scope, "category", null).levels.keys()].sort(), [
      "category.history",
      "category.numbers",
      "category.why_now",
    ]);
    const recheck = pickCard(reg, scope, "pricing-recheck", new Set(["pricing.terms", "traffic.visits"]));
    assert.deepEqual([...recheck.levels], [["pricing.terms", 2]]);
    assert.equal(recheck.card, "pricing-recheck");
    assert.throws(() => pickCard(reg, scope, "a7", null), (e) => /not a card of this plan \(origin, team/.test(e.data.fields[0].problem));
    assert.throws(() => pickCard(reg, scope, undefined, null), (e) => /name a card of this plan/.test(e.data.fields[0].problem));
    assert.throws(() => pickCard(reg, scope, "x", new Set(["traffic.visits"])), (e) => e.data.fields[0].path === "questions");
  });

  test("a card reads what it builds on, what it can use, and the facts another card collects for it", () => {
    const pricing = cardInputs(reg, pickCard(reg, scope, "pricing", null).levels);
    for (const id of ["rivals.list", "store.pricing", "usage.voices", "rivals.tradeoffs"]) assert.ok(pricing.has(id), id);
    assert.equal(pricing.has("category.history"), false);
  });

  test("a shared fact is cited only when somebody in the plan collects it", () => {
    const questions = new Set(["pricing.terms"]);
    const cited = sharedFactsFor(reg, questions, () => true);
    assert.deepEqual(cited, [
      { fact: "Complaints about refunds, renewals and cancelling", collected_by: "usage.voices", yours: false },
    ]);
    assert.deepEqual(sharedFactsFor(reg, questions, () => false), []);
    assert.equal(sharedFactsFor(reg, new Set(["usage.voices"]), () => false)[0].yours, true);
  });
});

describe("one answer per question", () => {
  const submit = (patch = {}) => ({ index: 0, level: "deep", baseVersion: undefined, planId: "p1", now: NOW, ...patch });

  test("a second answer in the same plan needs the version it replaces", () => {
    const current = finding("pricing.plans", { version: 3 });
    assert.match(answerConflict(reg, current, submit()).problem, /already answered .* base_version 3/);
    assert.equal(answerConflict(reg, current, submit({ baseVersion: 3 })), null);
    assert.match(answerConflict(reg, current, submit({ baseVersion: 2 })).problem, /now at version 3/);
    assert.equal(answerConflict(reg, null, submit()), null);
    assert.match(answerConflict(reg, null, submit({ baseVersion: 1 })).problem, /omit base_version/);
  });

  test("an old plan's answer gives way when it is stale or shallower, and stands when it is not", () => {
    const old = (patch) => finding("pricing.plans", { planId: "p0", ...patch });
    assert.equal(answerConflict(reg, old({ asOf: "2025-01-01" }), submit()), null);
    assert.equal(answerConflict(reg, old({ level: "quick" }), submit()), null);
    assert.ok(answerConflict(reg, old({}), submit()));
  });

  test("answers are told apart by question and parameter, not by the id they came with", () => {
    const list = [finding("directions.check", { param: "a" }), finding("directions.check", { param: "b" })];
    assert.equal(currentAnswer(list, "directions.check", "b"), list[1]);
    assert.equal(currentAnswer(list, "directions.check", "c"), null);
    assert.equal(currentAnswer([finding("pricing.plans", { layer: "official" })], "pricing.plans", null), null);
  });
});

describe("not found is not the same as not read", () => {
  const voices = reg.questions.get("usage.voices");
  const base = {
    finding_id: "f",
    question: "usage.voices",
    level: "quick",
    status: "not_found",
    statement: "No reviews found.",
  };
  const check = (input, unreadSources = new Map()) =>
    checkFinding(voices, input, {
      index: 0,
      evidence: () => ({ found: false }),
      candidateIds: null,
      postsSearched: true,
      unreadSources,
    });

  test("a required source that could not be read rules out not_found", () => {
    const all = { source_types: ["community", "review_sites", "app_store"] };
    assert.equal(check({ ...base, search_scope: all }).accepted, true);
    const failed = check({
      ...base,
      search_scope: { source_types: ["community", "app_store"], failed_source_types: ["review_sites"] },
    });
    assert.equal(failed.accepted, false);
    assert.match(failed.problems[0].problem, /review_sites could not be read.*record uncertain/);
    const uncertain = check({
      ...base,
      status: "uncertain",
      claim_type: "self_reported",
      derivation: "The review site was blocked.",
      search_scope: { source_types: ["community"], failed_source_types: ["review_sites"], exhausted: true },
    });
    assert.equal(uncertain.accepted, true);
  });

  test("a source read once and failed once counts as read", () => {
    const both = check({
      ...base,
      search_scope: { source_types: ["community", "review_sites", "app_store"], failed_source_types: ["community"] },
    });
    assert.equal(both.accepted, true);
  });

  test("a query of ours that never came back has to be named; other communities still count", () => {
    const all = ["community", "review_sites", "app_store"];
    const down = new Map([["community", { data: "social.mentions", serverOnly: false }]]);
    const silent = check({ ...base, search_scope: { source_types: all } }, down);
    assert.deepEqual(silent.problems.map((p) => p.path), ["findings[0].search_scope.failed_source_types"]);
    assert.match(silent.problems[0].problem, /social\.mentions never came back .* list community here/);
    assert.equal(check({ ...base, search_scope: { source_types: all, failed_source_types: ["community"] } }, down).accepted, true);
    const nothing = { source_types: ["review_sites", "app_store"], failed_source_types: ["community"] };
    assert.deepEqual(check({ ...base, search_scope: nothing }, down).problems.map((p) => p.path), ["findings[0].status"]);
  });

  test("data only this server can read cannot be made up for", () => {
    const paid = reg.questions.get("acquisition.paid_read");
    const none = { ...base, question: "acquisition.paid_read", statement: "No ads." };
    const down = new Map([["our_data", { data: "ads.libraries", serverOnly: true }]]);
    const ctx = { index: 0, evidence: () => ({ found: false }), candidateIds: null, postsSearched: true, unreadSources: down };
    const paths = (scope) => {
      const verdict = checkFinding(paid, { ...none, search_scope: scope }, ctx);
      return verdict.accepted ? [] : verdict.problems.map((p) => p.path.replace("findings[0].", ""));
    };
    assert.deepEqual(paths({ source_types: ["our_data"] }), ["search_scope.failed_source_types", "status"]);
    assert.deepEqual(paths({ source_types: ["our_data"], failed_source_types: ["our_data"] }), ["status"]);
    assert.deepEqual(paths({ source_types: [], failed_source_types: ["our_data"] }), ["status"]);
  });

  test("only data the question builds on decides, each data question for itself", () => {
    const outcomes = (entries) => new Map(entries);
    const unread = (level, entries) => [...unreadSourceTypes(reg, voices, level, outcomes(entries))];
    assert.deepEqual(unread(2, [["social.mentions", "failed"]]), [["community", { data: "social.mentions", serverOnly: false }]]);
    // The agent can open review sites and app stores itself.
    assert.deepEqual(unread(2, [["reviews_data.ratings", "failed"], ["store.metrics", "failed"]]), []);
    assert.deepEqual(unread(1, [["social.mentions", "failed"]]), []);
    assert.deepEqual(unread(2, [["social.mentions", "answered"], ["ads.libraries", "failed"]]), []);
    const paid = reg.questions.get("acquisition.paid_read");
    assert.deepEqual([...unreadSourceTypes(reg, paid, 1, outcomes([["ads.libraries", "failed"]]))], [["our_data", { data: "ads.libraries", serverOnly: true }]]);
    const search = reg.questions.get("acquisition.search_read");
    // Traffic shares say nothing about search terms: each data question is a source of its own.
    const mixed = outcomes([["traffic.channels", "answered"], ["search.overview", "failed"]]);
    assert.deepEqual([...unreadSourceTypes(reg, search, 1, mixed)], [["our_data", { data: "search.overview", serverOnly: true }]]);
  });
});

describe("the summary of a call", () => {
  test("says what was saved and what to resend", () => {
    const sum = (e, f, rest = {}) =>
      recordSummary({ evidence: { saved: e[0], rejected: e[1] }, findings: { saved: f[0], rejected: f[1] }, ...rest });
    assert.equal(sum([3, 0], [2, 0]), "Saved 3 evidence items and 2 findings.");
    assert.equal(
      sum([1, 0], [8, 2]),
      "Saved 1 evidence item and 8 findings. 2 findings came back: fix and resend only those; what is saved must not be sent again.",
    );
    assert.equal(sum([0, 0], [0, 1]), "Nothing was saved. 1 finding came back: fix and resend only that one.");
    assert.equal(sum([0, 0], [0, 0], { wrapUp: true, leads: 2 }), "Wrap-up stored with 2 leads.");
    assert.equal(sum([0, 0], [0, 0], { settled: 1 }), "1 lead settled.");
  });

  test("a finding sent again unchanged is recognised by content, and told where to start", () => {
    const f = {
      finding_id: "a",
      question: "pricing.plans",
      level: "quick",
      status: "supported",
      statement: "s",
      evidence: ["q1"],
      sub_items: [{ id: "plans", answer: "x", evidence: ["q1"] }],
    };
    const to = (map) => (ref) => map[ref] ?? ref;
    const first = submissionSha(f, to({ q1: "e7" }));
    assert.equal(submissionSha({ ...f, finding_id: "b", evidence: ["r9"], sub_items: [{ id: "plans", answer: "x", evidence: ["r9"] }] }, to({ r9: "e7" })), first);
    assert.notEqual(submissionSha({ ...f, statement: "t" }, to({ q1: "e7" })), first);
    assert.match(unchangedProblem(2, [{ path: "findings[2].value", problem: "x" }]).problem, /identical .* first do what is said below about `findings\[2\]\.value`/);
  });
});

describe("what a complete draft owes the research", () => {
  const page = (patch = {}) => ({
    headline: "It grew on search.",
    intro: "It prints labels for home bakers, from $9 a month [e4].",
    how_it_grew: "Search pages [e1].",
    what_it_earns: "The founder says $10K a month [e3].",
    build_your_own: "About three weeks, on one channel [e2].",
    ...patch,
  });

  test("a question nobody answered is told apart from one the server failed to get and from an old answer", () => {
    const required = { "pricing.plans": "deep", "usage.voices": "deep", "traffic.visits": "quick", "stack.fingerprint": "quick", "scores.demand": "deep" };
    const old = finding("scores.demand", { asOf: "2024-01-01" });
    const shallow = finding("usage.voices", { level: "quick" });
    const found = gaps(required, [finding("pricing.plans"), old, shallow], ["stack.fingerprint"]);
    assert.deepEqual(
      [found.answered, ...[found.missing, found.failed, found.expired].map((m) => [...m.keys()])],
      [1, ["usage.voices", "traffic.visits"], ["stack.fingerprint"], ["scores.demand"]],
    );
    // An answer wins over a source that failed before it, and an empty one is an answer
    const late = finding("stack.fingerprint", { level: "quick", status: "not_found" });
    assert.deepEqual([...gaps(required, [late], ["stack.fingerprint"]).failed], []);
    // Data that could not be refreshed still has its old answer to show
    const stale = finding("stack.fingerprint", { level: "quick", asOf: "2024-01-01" });
    const kept = gaps(required, [stale], ["stack.fingerprint"]);
    assert.deepEqual([[...kept.failed.keys()], [...kept.expired.keys()]], [[], ["stack.fingerprint"]]);
  });

  test("a judgment that has no attempt left is the server's gap; one whose data did not come can still be made", () => {
    const required = { "traffic.visits": "quick", "traffic.channels": "quick", "revenue.estimate": "quick", "engine.primary": "quick", "scores.demand": "quick" };
    const failed = (failures) =>
      Object.keys(required).filter(failedOnServer(reg, { data: () => false, judgments: new Set(), ...failures }));
    assert.deepEqual(failed({}), []);
    assert.deepEqual(failed({ data: (id) => id === "traffic.channels" }), ["traffic.channels"]);
    assert.deepEqual(failed({ judgments: new Set(["revenue"]) }), ["revenue.estimate"]);
  });

  test("a judgment waits for data on its way, and not for data that failed: running it asks for that again", () => {
    const required = { "traffic.channels": "quick", "search.overview": "quick", "ads.libraries": "quick", "engine.primary": "deep" };
    const inputs = [...judgmentInputs(reg, "engine", 2).keys()];
    const without = (...left) => coverageOf(reg, answersTo(inputs.filter((id) => !left.includes(id))), NOW);
    const ready = (coverage, options) => judgmentsReadyToRun(reg, required, coverage, null, options).map((j) => j.unit);
    assert.deepEqual(ready(without("search.overview")), ["engine"]);
    assert.deepEqual(ready(without("search.overview"), { pending: new Set(["search.overview"]) }), []);
    assert.deepEqual(ready(without("search.overview"), { pending: new Set(["peers.similar"]) }), ["engine"]);
    // What an agent has to answer holds it back as before
    assert.deepEqual(ready(without("search.overview", "acquisition.content")), []);
    const readyIn = (overview) => readyJudgments(reg, { required, coverage: without("search.overview"), settledData: new Set(), ...overview });
    assert.deepEqual(readyIn({}), ["engine.primary@deep"]);
    assert.deepEqual(readyIn({ pendingData: new Set(["search.overview"]) }), []);
  });

  test("the reminder names what is open, without counting, and says that the report can be saved without it", () => {
    const required = { "pricing.plans": "deep", "usage.voices": "deep", "traffic.visits": "quick", "stack.fingerprint": "quick", "scores.demand": "deep" };
    const [reminder, ...rest] = remind(required, [finding("pricing.plans"), finding("scores.demand", { asOf: "2024-01-01" })], ["stack.fingerprint"]);
    assert.deepEqual([reminder.code, reminder.path, rest], ["QUESTIONS_UNANSWERED", "plan_id", []]);
    assert.ok(
      reminder.problem.startsWith(
        "Research items without a current answer: still open: traffic.visits@quick, usage.voices@deep; answered too long ago: scores.demand@deep.",
      ),
      reminder.problem,
    );
    // Agents pass "3 of 5" on to the user, who has no use for it
    assert.doesNotMatch(reminder.problem, /\d+ of \d+/);
    assert.match(reminder.problem, /save as it is/);
    // An honest blank is an answer, and what the server failed to get is not the agent's to fill
    const blank = [
      finding("pricing.plans"),
      finding("usage.voices", { status: "not_found" }),
      finding("scores.demand", { status: "uncertain" }),
      finding("traffic.visits", { level: "quick" }),
    ];
    assert.deepEqual(remind(required, blank, ["stack.fingerprint"]), []);
    // An answer that is only out of date is worth a word too
    const [old] = remind({ "scores.demand": "deep" }, [finding("scores.demand", { asOf: "2024-01-01" })]);
    assert.match(old.problem, /current answer: answered too long ago: scores\.demand@deep\./);
    // Unless it is data the server failed to refresh
    const stale = finding("stack.fingerprint", { level: "quick", asOf: "2024-01-01" });
    assert.deepEqual(remind({ "stack.fingerprint": "quick" }, [stale], ["stack.fingerprint"]), []);
  });

  test("warns where a page rests on the site's own word, what it is and what it earns aside", () => {
    const own = (no) => finding("acquisition.content", { claimType: "self_reported", evidence: [no] });
    const numbersOf = (f) => f.evidence;
    const all = selfReportedWarnings({ one_pager: page() }, ["e1", "e2", "e3", "e4"].map(own), numbersOf);
    assert.deepEqual(all.map((w) => w.path), ["one_pager.headline", "one_pager.how_it_grew", "one_pager.build_your_own"]);
    const mixed = selfReportedWarnings({ one_pager: page() }, [own("e1"), own("e3"), finding("traffic.channels", { evidence: ["e2"] })], numbersOf);
    assert.deepEqual(mixed.map((w) => w.path), ["one_pager.how_it_grew"]);
    // The same quote backing an independent finding is not only the site's word.
    assert.deepEqual(
      selfReportedWarnings({ one_pager: page() }, [own("e1"), own("e2"), finding("usage.evidence", { evidence: ["e1", "e2"] })], numbersOf),
      [],
    );
    // Evidence no finding uses says nothing about who claims it.
    assert.deepEqual(selfReportedWarnings({ one_pager: page() }, [], numbersOf), []);
    assert.deepEqual(selfReportedWarnings({}, [own("e1")], numbersOf), []);
  });

  test("names judgments to repeat and leads nobody decided on", () => {
    const input = finding("audience.job");
    const score = finding("scores.demand");
    score.extra = { input_versions: judgmentInputSignatures(reg, score, [input], NOW) };
    const { entry } = wrapUpEntry(foldNotes([]), {
      card: "usage",
      questions: ["usage.voices"],
      wrapUp: { leads: [{ seen: "A sister site", source: "s", why: "w" }] },
    });
    const warnings = looseEndWarnings(reg, { findings: [{ ...input, version: 2 }, score], notes: foldNotes([entry]), now: NOW });
    assert.deepEqual(warnings.map((w) => w.code), ["JUDGMENT_OUTDATED", "LEADS_NOT_USED"]);
    assert.match(warnings[0].problem, /scores\.demand after audience\.job/);
    assert.match(warnings[1].problem, /l1 \(A sister site\)/);
    assert.deepEqual(looseEndWarnings(reg, { findings: [input, score], notes: foldNotes([]), now: NOW }), []);
  });
});

describe("answers from agents that do not know of each other", () => {
  test("a finding keeps the id it came with unless another question has it", () => {
    const has = [finding("pricing.plans", { findingId: "f1" }), finding("origin.launch", { findingId: "origin-pivots" })];
    const id = (question, patch = {}) => findingIdFor(has, { findingId: "f1", question, param: null, replaces: null, ...patch });
    assert.equal(id("pricing.plans"), "f1");
    assert.equal(id("audience.job"), "audience-job");
    assert.equal(id("origin.pivots"), "origin-pivots-2");
    assert.equal(id("audience.job", { replaces: "a7" }), "a7");
    assert.equal(id("audience.job", { findingId: "f2" }), "f2");
  });

  test("questions asked per direction are not missing when research found no direction", () => {
    const required = { "directions.candidates": "deep", "directions.check": "deep", "direction_verdict.verdict": "deep" };
    const none = finding("directions.candidates", { status: "uncertain", value: null });
    assert.deepEqual(remind(required, [none]), []);
    const some = finding("directions.candidates", { value: [{ id: "uk-labels", title: "UK labels" }] });
    assert.match(remind(required, [some])[0].problem, /direction_verdict\.verdict@deep, directions\.check@deep/);
    // Not looked at yet is not the same as none
    assert.match(remind(required, [])[0].problem, /directions\.candidates@deep/);
  });

  test("only a card with a name is taken as handed out", () => {
    const levels = new Map([["pricing.plans", 2]]);
    assert.equal(cardOpenedEntry(foldNotes([]), { card: null, levels }), null);
    const opened = cardOpenedEntry(foldNotes([]), { card: "pricing", levels });
    assert.deepEqual(opened, { type: "card_opened", card: "pricing", questions: ["pricing.plans"] });
    assert.equal(cardOpenedEntry(foldNotes([opened]), { card: "pricing", levels }), null);
  });

  test("text is cut and cleaned so that a database takes it", () => {
    assert.equal(clip("ab\u{1F600}cd", 3), "ab");
    assert.equal(clip("ab\u{1F600}cd", 4), "ab\u{1F600}");
    assert.equal(storable("a\u0000b\uD83Dc\u{1F600}"), "abc\u{1F600}");
    const text = `${"word ".repeat(2_399)}xxxx\u{1F600} and more`;
    for (const { text: cut } of fitExcerpts([{ page: "home", url: "https://example.com", text }])) assert.equal(storable(cut), cut);
  });
});
