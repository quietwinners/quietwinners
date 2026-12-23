// Agents read each thing once: what changed since the last overview, and the evidence one card needs.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createLocalRuntime } from "../dist/runtime.js";
import { nextStepProblems } from "./helpers.mjs";

const SITE = "example.com";
let dir;
let web;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "qw-overview-"));
  web = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end("<html><head><title>Label Maker</title></head><body><p>Paste a recipe and print an FDA label.</p></body></html>");
  });
  await new Promise((resolve) => web.listen(0, "127.0.0.1", resolve));
});

after(async () => {
  await new Promise((resolve) => web.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

/** A server on the database `name`; opened twice with one name, two servers share the file. */
function open(name) {
  const runtime = createLocalRuntime({
    dbPath: join(dir, `${name}.db`),
    playbooksDir: join(dir, "playbooks"),
    providersConfigPath: join(dir, "providers.json"),
    env: { HOME: dir, QUIETWINNERS_HOME: dir, QUIETWINNERS_NO_UPDATE_CHECK: "1" },
    fetchOptions: { allowPrivateHosts: true },
    dataFetcherOptions: { disableExternalApis: true, siteBaseUrl: () => `http://127.0.0.1:${web.address().port}` },
    releaseVersionProvider: null,
  });
  const call = async (tool, args) => {
    const out = await runtime.dispatch(tool, args);
    assert.equal(out.type, "ok", JSON.stringify(out));
    return out;
  };
  return { runtime, call };
}

async function confirmed(call) {
  const plan = await call("plan_teardown", { site: SITE, mode: "full", host_capabilities: { browser: false, subagents: true } });
  const out = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
  return out.value.plan_id;
}

const answer = (question, statement, patch = {}) => ({
  finding_id: question.replace(".", "-"),
  question,
  level: "quick",
  status: "supported",
  claim_type: "verified",
  value: statement,
  statement,
  evidence: ["q1"],
  ...patch,
});
const evidence = [{ ref: "q1", kind: "quote", url: "https://example.com/", quote: "Paste a recipe and print an FDA label." }];

const stored = (planId, question, statement) => ({
  layer: "private",
  findingId: question.replace(".", "-"),
  question,
  param: null,
  level: "deep",
  status: "supported",
  state: "valid",
  claimType: "verified",
  value: null,
  statement,
  subItems: null,
  extra: null,
  evidenceNos: [],
  source: "host",
  planId,
  assignmentId: null,
  asOf: new Date().toISOString().slice(0, 10),
  registryVersion: "test",
});

const ids = (overview) => overview.answers.filter((a) => a.version).map((a) => a.question.split("@")[0]);

describe("the overview read again", () => {
  it("hands the next read ready to copy, which lists what cards recorded meanwhile and nothing twice", async () => {
    const { runtime, call } = open("next-read");
    try {
      const planId = await confirmed(call);
      const save = (card, findings) => call("record_findings", { plan_id: planId, card, evidence, findings });
      const next = (out) => {
        const step = out.next.find((n) => n.hint === "READ_WHAT_CHANGED");
        assert.deepEqual(nextStepProblems(step), []);
        return step.args;
      };
      await save("product", [answer("product.pitch", "Labels for bakeries.")]);
      const whole = await call("get_site_research", { site: SITE, plan_id: planId, detail: "overview" });
      assert.ok(ids(whole.value.overview).includes("product.pitch"));
      assert.equal("unchanged" in whole.value.overview, false);

      const idle = await call("get_site_research", next(whole));
      assert.deepEqual(ids(idle.value.overview), []);
      assert.equal(idle.value.overview.unchanged, ids(whole.value.overview).length);
      assert.equal(idle.value.overview.mark, whole.value.overview.mark);
      assert.ok(JSON.stringify(idle.value).length < JSON.stringify(whole.value).length / 2);

      // Another card answers, and a follow-up replaces an answer that was read before
      await save("category", [answer("category.why_now", "New label rules.")]);
      const [pitch] = whole.value.overview.answers.filter((a) => a.question.startsWith("product.pitch"));
      await save("product-recheck", [answer("product.pitch", "Labels for home bakers.", { base_version: pitch.version })]);
      const changed = await call("get_site_research", next(idle));
      assert.deepEqual(ids(changed.value.overview).sort(), ["category.why_now", "product.pitch"]);
      const again = changed.value.overview.answers.find((a) => a.question.startsWith("product.pitch"));
      assert.deepEqual([again.statement, again.card], ["Labels for home bakers.", "product-recheck"]);
      assert.ok(again.version > pitch.version);

      assert.deepEqual(ids((await call("get_site_research", next(changed))).value.overview), []);
    } finally {
      runtime.close();
    }
  });

  it("turns down what is not a mark, and says how to read everything", async () => {
    const { runtime, call } = open("not-a-mark");
    try {
      const planId = await confirmed(call);
      await assert.rejects(
        runtime.dispatch("get_site_research", { site: SITE, plan_id: planId, detail: "overview", since: "2026-12-23" }),
        (e) => e.code === "INVALID_ARGUMENTS" && e.data.fields[0].path === "since",
      );
    } finally {
      runtime.close();
    }
  });

  it("misses no answer saved in the same millisecond, by another server, or after the clock went back", async () => {
    const a = open("shared");
    const b = open("shared");
    const { now } = Date;
    try {
      const planId = await confirmed(a.call);
      const read = async (args = {}) =>
        (await b.call("get_site_research", { site: SITE, plan_id: planId, detail: "overview", ...args })).value.overview;
      const start = now();
      Date.now = () => start;
      const first = await a.runtime.siteResearch.writeFinding(SITE, stored(planId, "product.pitch", "One."));
      const seen = await read();
      const second = await b.runtime.siteResearch.writeFinding(SITE, stored(planId, "product.surfaces", "Two."));
      assert.ok(second.recordedAt > first.recordedAt, `${second.recordedAt} after ${first.recordedAt}`);
      const then = await read({ since: seen.mark });
      assert.deepEqual(ids(then), ["product.surfaces"]);

      Date.now = () => start - 3_600_000;
      await a.runtime.siteResearch.writeFinding(SITE, stored(planId, "product.cadence", "Three."));
      assert.deepEqual(ids(await read({ since: then.mark })), ["product.cadence"]);
      // Read back, the times are the ones the writes returned
      const [pitch] = (await b.runtime.siteResearch.getFindings(SITE)).filter((f) => f.question === "product.pitch");
      assert.equal(pitch.recordedAt, first.recordedAt);
    } finally {
      Date.now = now;
      a.runtime.close();
      b.runtime.close();
    }
  });
});

describe("the evidence a card starts from", () => {
  const evidenceStep = (out) => (out.next ?? []).find((n) => n.hint === "READ_CARD_EVIDENCE");

  it("is one read with everything filled in, and leaves out what the card does not build on", async () => {
    const { runtime, call } = open("card-evidence");
    try {
      const planId = await confirmed(call);
      const card = (name, more = {}) => call("get_site_research", { site: SITE, plan_id: planId, detail: "card", card: name, ...more });
      // Nothing an agent found is there yet: collected data is cited by the number its answer gives
      assert.equal(evidenceStep(await card("origin")), undefined);

      const quote = (ref, text) => ({ ref, kind: "quote", url: `https://example.com/${ref}`, quote: text });
      const saved = await call("record_findings", {
        plan_id: planId,
        card: "product",
        evidence: [quote("q1", "Paste a recipe, get a label."), quote("q2", "Made for home bakers."), quote("q3", "Prints on any printer.")],
        findings: [
          answer("product.core", "Labels from a recipe.", { value: [{ feature: "Label", paid: false }], evidence: ["q1", "q3"] }),
          answer("product.pitch", "For home bakers.", { evidence: ["q2"] }),
        ],
      });
      assert.deepEqual(saved.value.findings.map((f) => f.result), ["accepted", "accepted"], JSON.stringify(saved.value.findings));
      const no = Object.fromEntries(saved.value.evidence.map((e) => [e.ref, e.evidence_id]));

      // What it costs to build starts from what the product does, not from how it is pitched
      const step = evidenceStep(await card("build"));
      assert.deepEqual(nextStepProblems(step), []);
      assert.deepEqual(step.args, { site: SITE, plan_id: planId, detail: "evidence", questions: ["product.core"], limit: 100 });
      const read = await call("get_site_research", step.args);
      assert.deepEqual(read.value.evidence.map((e) => [e.id, e.quote]), [
        [no.q1, "Paste a recipe, get a label."],
        [no.q3, "Prints on any printer."],
      ]);

      // A card that checks an answer again gets what that answer rests on
      const again = evidenceStep(await card("pitch-recheck", { questions: ["product.pitch"] }));
      assert.deepEqual(again.args.questions, ["product.pitch"]);
      // Judgments are made on the answers
      assert.equal(evidenceStep(await card("judgments")), undefined);
    } finally {
      runtime.close();
    }
  });
});

describe("the reply to what a card records", () => {
  it("names the questions the card still owes, counts the plan's, and stops prompting once it is done", async () => {
    const { runtime, call } = open("progress");
    try {
      const planId = await confirmed(call);
      const save = (card, ...questions) =>
        call("record_findings", {
          plan_id: planId,
          ...(card ? { card } : {}),
          evidence,
          findings: questions.map((question) => ({
            finding_id: question.replace(".", "-"),
            question,
            level: "deep",
            status: "uncertain",
            claim_type: "estimated",
            derivation: "One source.",
            statement: "Seen once.",
            evidence: ["q1"],
            sub_items: runtime.registry.questions.get(question).subItems.map((id) => ({ id, answer: "Seen.", evidence: ["q1"] })),
          })),
        });
      const hints = (out) => (out.next ?? []).map((n) => n.hint);
      const plan = await runtime.siteResearch.findPlanById(planId);
      const own = plan.scope.cards.find((c) => c.card === "category").questions;
      const ids = own.map((ref) => ref.split("@")[0]);

      const first = await save("category", ids[0]);
      assert.equal(first.value.findings[0].result, "accepted", JSON.stringify(first.value.findings[0]));
      assert.deepEqual(first.value.progress.missing.sort(), own.slice(1).sort());
      assert.deepEqual(hints(first), ["RECORD_MISSING_QUESTIONS"]);
      assert.ok(first.value.progress.total - first.value.progress.done > own.length);

      const last = await save("category", ...ids.slice(1));
      assert.deepEqual(last.value.progress.missing, []);
      assert.ok(last.value.progress.done < last.value.progress.total);
      assert.deepEqual(hints(last), []);

      // The main agent, which records without a card, sees everything that is open
      const [other] = plan.scope.cards.find((c) => c.card === "origin").questions;
      const main = await save(null, other.split("@")[0]);
      assert.ok(main.value.progress.missing.some((ref) => ref.startsWith("pricing.")));
      assert.deepEqual(hints(main), ["RECORD_MISSING_QUESTIONS"]);
    } finally {
      runtime.close();
    }
  });
});

describe("the posts a site's searches brought", () => {
  it("come as their index, to read the few that matter by number", async () => {
    const { runtime, call } = open("posts");
    try {
      const planId = await confirmed(call);
      const records = Array.from({ length: 30 }, (_, i) => ({
        platform: "reddit",
        kind: "post",
        title: `Label question ${i}`,
        text: `Label question ${i} ${"and more words ".repeat(40)}`,
        url: `https://www.reddit.com/r/baking/comments/abc${i}/label/`,
        date: "2026-12-01",
      }));
      await runtime.siteResearch.writeFinding(SITE, {
        ...stored(planId, "social.mentions", "30 posts."),
        level: "quick",
        source: "data_service",
        value: [],
        extra: { records },
      });
      const read = async (args) => (await call("query_data_source", { plan_id: planId, question: "social.mentions", ...args })).value.results[0];
      const all = await read({});
      assert.equal(all.index.length, 30);
      assert.deepEqual([all.records, all.not_shown, all.next_cursor, all.total_records], [[], undefined, null, 30]);
      assert.match(all.summary, /by `refs`/);

      const [ref] = all.index[4].split(" | ");
      const one = await read({ refs: [ref] });
      assert.equal(one.index, undefined);
      assert.match(one.records[0].text, /^Label question 4 and more words/);
      assert.doesNotMatch(one.summary, /`refs`/);
    } finally {
      runtime.close();
    }
  });
});
