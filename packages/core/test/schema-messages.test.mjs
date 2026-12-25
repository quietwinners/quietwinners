// Tests for the wording of argument errors: each says what is wrong and what to send instead.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { summarizeFieldProblems, validateSchema, validateToolArguments, validateToolResult } from "../dist/index.js";

const problems = (tool, args) => Object.fromEntries((validateToolArguments(tool, args) ?? []).map((p) => [p.path, p.problem]));
const reviewed = (extra) => ({ action: "submit", private_playbook_id: "local_pb_x", review_token: "t", ...extra });
const nine = (check) => Array.from({ length: 9 }, (_, i) => ({ question: `q${i + 1}`, verdict: "ok", note: "Fine.", ...check }));

describe("argument errors", () => {
  test("name the accepted values, shape, or parameter instead of only refusing", () => {
    assert.deepEqual(problems("verify_my_playbook", reviewed({
      checks: nine().map((c, i) => (i === 0 ? { ...c, verdict: "pass", source_evidence: [null] } : c)),
      patch: { proof: [], update_proof: [null] },
    })), {
      "checks[0].verdict": 'must be one of "ok", "fixed"; got "pass"',
      "checks[0].source_evidence[0]": "must be an object { ref, text, from_image? }, got null",
      "patch.proof": "is not a parameter here; did you mean set_proof, update_proof?",
      "patch.update_proof[0]":
        "must be an object { index, subject?, product?, site?, outcome?, supports_option?, metric?, takeaway?, when?, caveat?, quotes? }, got null",
    });
    const board = problems("search_leaderboard", { issue: "Dec 2026", limit: 500, sites: "example.com" });
    assert.match(board.issue, /^must match the pattern .*, got "Dec 2026"\. .*YYYY-MM/);
    assert.equal(board.limit, "must be at most 25, got 500");
    assert.equal(board.sites, "is not a parameter here; did you mean site?");
  });

  test("report a mistake repeated across list items once, so every kind of mistake is visible", () => {
    const checks = nine().map(({ question, verdict, ...rest }) => ({ id: question, status: verdict, ...rest }));
    assert.deepEqual(problems("verify_my_playbook", reviewed({ checks })), {
      "checks[0].question": 'is required: one of "q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8", "q9" (and the same in 8 more items)',
      "checks[0].verdict": 'is required: one of "ok", "fixed" (and the same in 8 more items)',
      "checks[0].id": "is not a parameter here; use question, verdict, note, source_evidence (and the same in 8 more items)",
      "checks[0].status": "is not a parameter here; use question, verdict, note, source_evidence (and the same in 8 more items)",
    });
    assert.equal(problems("verify_my_playbook", reviewed({ checks: nine().slice(1) })).checks, "has 8 items; it needs at least 9");
  });

  test("shorten long values, and never put values in result errors, which are logged", () => {
    const secret = "private words ".repeat(20);
    const asArgument = problems("verify_my_playbook", reviewed({ checks: nine({ verdict: secret }) }))["checks[0].verdict"];
    assert.ok(asArgument.length < 120 && asArgument.includes("…"), asArgument);
    const asResult = validateToolResult("verify_my_playbook", { action: "inspect", status: secret, storage: secret });
    assert.ok(asResult.length > 0);
    assert.equal(JSON.stringify(asResult).includes("private words"), false);
  });

  test("list a long set of values briefly, nearest first", () => {
    const values = Array.from({ length: 40 }, (_, i) => `topic_${i}.points`).concat("revenue_claims.points");
    const [problem] = validateSchema({ enum: values }, "revenue_claims", {}, "question", { showValue: true });
    assert.equal(problem.problem, 'must be one of "revenue_claims.points" (41 values in all); got "revenue_claims"');
    // With nothing close, every value is named, so the next call can pick one; only a very long set is cut
    const [far] = validateSchema({ enum: values }, "zzz", {}, "question");
    for (const value of values) assert.ok(far.problem.includes(`"${value}"`), value);
    const [cut] = validateSchema({ enum: Array.from({ length: 90 }, (_, i) => `x${i}`) }, "zzz", {}, "question");
    assert.match(cut.problem, /, and 30 more; got string$/);
  });

  test("keep different mistakes at the same path apart", () => {
    const p = (path, problem) => ({ path, problem, code: "x" });
    assert.deepEqual(summarizeFieldProblems([p("a[0].b", "one"), p("a[1].b", "two"), p("a[2].b", "one"), p("a[2].b", "one")]), [
      p("a[0].b", "one (and the same in 1 more item)"),
      p("a[1].b", "two"),
    ]);
  });
});
