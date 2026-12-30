// What a new quote says about a teardown that is not finished, what the new plan takes over from it,
// and when a quote no longer matches what goes on at the site.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  askedScope,
  changedSinceQuote,
  coverageOf,
  defaultRegistry,
  foldNotes,
  itemsAnswered,
  mcpErrorEntry,
  nextPlanStatus,
  notesTakenOver,
  OPEN_PLAN_STATUSES,
  openLeads,
  PLAN_STATUSES,
  planDelta,
  planEnded,
  presentUnfinished,
  questionsToLookUpAgain,
  quotePlan,
  scopeRequirement,
  settleProblems,
  wrapUpEntry,
  zeroPriceList,
} from "../dist/index.js";

const reg = defaultRegistry();
const HOST = { browser: true, subagents: true };
const NOW = new Date("2026-12-23T12:00:00Z");
const full = scopeRequirement(reg, { mode: "full", focus: [] }, HOST);

const finding = (question, patch = {}) => ({
  question,
  param: null,
  level: "deep",
  status: "supported",
  value: "x",
  asOf: "2026-12-23",
  planId: "old",
  ...patch,
});

test("a request that names no scope goes on with the scope of the unfinished teardown", () => {
  const scope = (input, unfinished) => {
    const asked = askedScope(reg, input, unfinished);
    assert.ok(asked.ok, JSON.stringify(asked));
    return [asked.scope.mode, asked.scope.focus];
  };
  const entry = { mode: "quick", focus: [] };
  const angles = { mode: null, focus: ["how-it-grew", "who-built-it"] };
  assert.deepEqual(scope({}, null), ["full", []]);
  assert.deepEqual(scope({}, entry), ["quick", []]);
  assert.deepEqual(scope({}, angles), [null, ["how-it-grew", "who-built-it"]]);
  // Naming one, wider or narrower, always wins
  assert.deepEqual(scope({ mode: "full" }, entry), ["full", []]);
  assert.deepEqual(scope({ mode: "quick" }, angles), ["quick", []]);
  assert.deepEqual(scope({ focus: ["how-much-it-makes"] }, entry), [null, ["how-much-it-makes"]]);
  // A scope that is no longer offered is not carried on
  for (const mode of ["gone", "find-a-direction"]) assert.deepEqual(scope({}, { mode, focus: [] }), ["full", []], mode);
  // What else the call asks for is kept
  const again = askedScope(reg, { startOver: true, forceRefreshQuestions: ["traffic.visits"] }, entry);
  assert.deepEqual(again.scope, {
    mode: "quick",
    focus: [],
    forceRefreshQuestions: ["traffic.visits"],
    startOver: true,
  });
});

test("starting over looks up everything, and going on with it keeps to what it had left", () => {
  const all = [...new Set([...full.required.keys(), ...full.background.keys()])];
  const again = (scope, unfinished, findings = []) => questionsToLookUpAgain(reg, scope, full, unfinished, findings);
  assert.deepEqual(again({}, null), []);
  assert.deepEqual(again({ forceRefreshQuestions: ["traffic.visits"] }, null), ["traffic.visits"]);
  assert.deepEqual(new Set(again({ startOver: true }, null, all.map((q) => finding(q)))), new Set(all));

  // The unfinished plan started over and got to two questions; older answers to the rest do not count
  const startedOver = { id: "old", lookUpAgain: all };
  const left = again({}, startedOver, [
    finding("pricing.plans"),
    finding("team.founders"),
    finding("product.pitch", { planId: "before" }),
  ]);
  assert.equal(left.length, all.length - 2);
  assert.ok(!left.includes("pricing.plans") && !left.includes("team.founders") && left.includes("product.pitch"));

  // A narrower plan only takes on what is in its own scope
  const quick = scopeRequirement(reg, { mode: "quick", focus: [] }, HOST);
  const narrow = questionsToLookUpAgain(reg, {}, quick, startedOver, []);
  assert.ok(narrow.length && narrow.every((id) => quick.required.has(id) || quick.background.has(id)));
});

test("the quote says how far the unfinished teardown got and how long ago it was active", () => {
  const required = Object.fromEntries([...full.required].map(([id, l]) => [id, l === 2 ? "deep" : "quick"]));
  const coverage = coverageOf(
    reg,
    [
      finding("pricing.plans"),
      finding("team.founders"),
      // Answered, but not as deep as asked, or too long ago
      finding("product.pitch", { level: "quick" }),
      finding("pricing.terms", { asOf: "2025-01-01" }),
    ],
    NOW,
  );
  const describe = (startedAt, lastActiveAt) =>
    presentUnfinished(
      { mode: "full", focus: [], required, startedAt: new Date(startedAt), lastActiveAt: new Date(lastActiveAt) },
      {
        coverage,
        spentCredits: 22.5,
        startOver: { credits: 101, maxCredits: 151.5, minutes: { low: 25, high: 55 } },
        now: NOW,
      },
    );
  assert.deepEqual(describe("2026-12-23T11:35:47Z", "2026-12-23T11:58:59Z"), {
    mode: "full",
    focus: [],
    started_at: "2026-12-23T11:35:47.000Z",
    started_minutes_ago: 24,
    last_active_minutes_ago: 1,
    questions: full.required.size,
    answered: 2,
    spent_credits: 22.5,
    start_over: { credits: 101, max_credits: 151.5, minutes_low: 25, minutes_high: 55 },
  });
  // Seconds ago reads as 0, and a clock that is slightly behind never as a negative number
  assert.equal(describe("2026-12-23T11:59:30Z", "2026-12-23T12:00:04Z").last_active_minutes_ago, 0);
});

test("the new plan takes over leads and dead ends, and hands out again what a card of the old one had", () => {
  const lead = (n) => ({ seen: `lead ${n}`, source: "https://example.com", why: "worth a look" });
  const first = wrapUpEntry(foldNotes([]), {
    card: "pricing",
    questions: ["pricing.plans"],
    wrapUp: {
      leads: [lead(1), lead(2), lead(3), lead(4)],
      dead_ends: [{ kind: "blocked", target: "terms", source: "site", result: "403" }],
      unfinished: [{ question: "pricing.terms", missing: "refund window", next_step: "read the help page" }],
    },
  }).entry;
  const before = [
    { type: "card_opened", card: "pricing", questions: ["pricing.plans"] },
    first,
    { type: "card_opened", card: "team", questions: ["team.founders"] },
    { type: "source_failed", question: "social.mentions", reason: "timeout" },
    {
      type: "settle_leads",
      settled: [
        { lead_id: "l1", decision: "concluded", note: "checked" },
        { lead_id: "l2", decision: "new_card" },
        { lead_id: "l3", decision: "existing_card" },
      ],
    },
  ];
  const notes = foldNotes(notesTakenOver(before));
  assert.deepEqual(openLeads(notes).map((l) => l.lead_id), ["l2", "l3", "l4"]);
  assert.equal(notes.leads[0].decision, "concluded");
  assert.deepEqual([notes.deadEnds.length, notes.unfinished.length], [1, 1]);
  // No card counts as started or out: the new plan hands out its own
  assert.deepEqual([[...notes.closedCards], [...notes.openedCards], notes.failedQueries.size], [[], [], 0]);
  // Lead ids go on from where they were, and an old one can still be settled
  const next = wrapUpEntry(notes, { card: "pricing", questions: ["pricing.terms"], wrapUp: { leads: [lead(5)] } });
  assert.deepEqual(next.leadIds, ["l5"]);
  assert.deepEqual(settleProblems(notes, [{ lead_id: "l2", decision: "parked" }]), []);
});

test("a quote stands only for the site the user was told about", () => {
  const asked = { mode: "full", focus: [] };
  const named = (status, patch = {}) => ({ id: "old", status, mode: "full", focus: [], ...patch });
  // Nothing was open, or what the user was told about still is
  assert.equal(changedSinceQuote(asked, null, null), null);
  assert.equal(changedSinceQuote(asked, named("active"), { id: "old" }), null);
  // Another conversation got there first
  assert.equal(changedSinceQuote(asked, null, { id: "new" }), "running");
  assert.equal(changedSinceQuote(asked, named("replaced"), { id: "new" }), "running");
  // Finished while the user was deciding
  assert.equal(changedSinceQuote(asked, named("completed"), null), "finished");
  // ... which does not cover a wider scope, or a run from scratch
  assert.equal(changedSinceQuote(asked, named("completed", { mode: "quick" }), null), null);
  assert.equal(changedSinceQuote({ mode: null, focus: ["how-it-grew"] }, named("completed", { mode: null, focus: ["who-built-it"] }), null), null);
  assert.equal(changedSinceQuote({ ...asked, startOver: true }, named("completed"), null), null);
  // Ended without a result: the new plan simply goes on
  for (const status of ["cancelled", "interrupted", "not_accepted"]) {
    assert.equal(changedSinceQuote(asked, named(status), null), null, status);
  }
});

test("only an open plan can be replaced, and its agent is told to stop", () => {
  for (const status of PLAN_STATUSES) {
    const step = nextPlanStatus(status, { type: "replace" });
    if (OPEN_PLAN_STATUSES.includes(status)) assert.deepEqual(step, { ok: true, status: "replaced" }, status);
    else assert.deepEqual(step, { ok: false, reason: "closed" }, status);
  }
  const replaced = planEnded({ id: "old", status: "replaced" });
  assert.deepEqual([replaced.code, replaced.data], ["PLAN_REPLACED", { plan_id: "old" }]);
  assert.equal(mcpErrorEntry("PLAN_REPLACED").retryable, false);
  assert.match(mcpErrorEntry("PLAN_REPLACED").message, /Stop/);
  const closed = planEnded({ id: "old", status: "completed" });
  assert.deepEqual([closed.code, closed.data], ["PLAN_CLOSED", { plan_id: "old", plan_status: "completed" }]);
});

test("what an on-demand source still costs shrinks with the research that is left", () => {
  const prices = zeroPriceList(reg);
  const research = [...full.required.keys()].filter((id) => reg.questions.get(id).kind === "research");
  /** Items quoted per source when these questions are answered already. */
  const items = (answered, asked = {}) => {
    const known = new Set(answered);
    const delta = planDelta(reg, full, (id) => (known.has(id) ? 2 : 0));
    const quote = quotePlan(reg, full, delta, prices, undefined, "full", new Map(Object.entries(asked)));
    return Object.fromEntries(quote.onDemand.map((o) => [o.question, o.quoteItems]));
  };
  const fresh = items([]);
  const all = fresh["social.mentions"];
  assert.equal(all, reg.questions.get("social.mentions").quoteItemsByMode.full);
  assert.equal(fresh["traffic.rivals"], 5);
  // Never asked: the whole amount, however little research is left
  assert.equal(items(research)["social.mentions"], all);

  const half = research.slice(0, research.length / 2);
  const share = Math.ceil((all * (research.length - half.length)) / research.length);
  assert.ok(share < all - 4);
  // Asked four times and half the research left: no more than half of it, and never what was asked before
  assert.equal(items([...half, "social.mentions"], { "social.mentions": 4 })["social.mentions"], share);
  assert.equal(items([...half, "social.mentions"], { "social.mentions": all - 3 })["social.mentions"], 3);
  assert.equal(items([...half, "social.mentions"], { "social.mentions": all + 4 })["social.mentions"], undefined);
  // All but one question answered: one more item
  assert.equal(items([...research.slice(1), "social.mentions"], { "social.mentions": 4 })["social.mentions"], 1);
  // All research done: nothing more is asked
  assert.equal(items([...research, "social.mentions"], { "social.mentions": 4 })["social.mentions"], undefined);

  // What was asked is read off the answers: one per item while they are fresh, and an answer to the
  // whole question leaves nothing to ask
  const rival = (param, patch = {}) => finding("traffic.rivals", { param, ...patch });
  const count = (...answers) => itemsAnswered(reg, answers, NOW).get("traffic.rivals");
  assert.equal(count(), undefined);
  assert.equal(count(rival("a.com"), rival("b.com", { status: "not_found" }), rival("c.com", { asOf: "2025-01-01" })), 2);
  const none = count(rival("a.com"), rival(null, { status: "not_applicable" }), rival("b.com"));
  assert.equal(items(["traffic.rivals"], { "traffic.rivals": none })["traffic.rivals"], undefined);
});
