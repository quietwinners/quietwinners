// Cards end to end on a self-hosted server: confirm, start a card, record, hand in what is left,
// follow up, and read the overview.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { formatMcpToolOutcome, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/runtime.js";
import { answerOpenQuestions, nextStepProblems } from "./helpers.mjs";

const PAGES = {
  "/": `<!doctype html><html><head><title>Label Maker</title><meta property="og:site_name" content="Label Maker">
    <script type="application/ld+json">{"@type":"Organization","name":"Label Maker","legalName":"Bakery Tools LLC"}</script></head>
    <body><h1>Nutrition labels for bakeries</h1><p>Paste a recipe and print an FDA label.</p>
    <a href="/pricing">Pricing</a> <a href="/about">About</a> <a href="/refund-policy">Refunds</a> <a href="/templates">Templates</a></body></html>`,
  "/pricing": `<!doctype html><html><head><title>Pricing</title></head><body><h1>Plans</h1><p>Pro costs $19 per month.</p></body></html>`,
  "/about": `<!doctype html><html><head><title>About</title></head><body><p>Made by one baker in Portland.</p></body></html>`,
};

let site;

before(async () => {
  const server = createServer((req, res) => {
    const page = PAGES[new URL(req.url, "http://x").pathname];
    res.writeHead(page ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    res.end(page ?? "<html><body>not found</body></html>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  site = { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
});

after(async () => {
  await new Promise((resolve) => site.server.close(resolve));
});

function open() {
  const dir = mkdtempSync(join(tmpdir(), "qw-cards-"));
  const runtime = createLocalRuntime({
    dbPath: join(dir, "qw.db"),
    playbooksDir: join(dir, "playbooks"),
    providersConfigPath: join(dir, "providers.json"),
    // A clean environment so keys from the machine running the tests never leak in.
    env: { HOME: dir, QUIETWINNERS_HOME: dir, QUIETWINNERS_NO_UPDATE_CHECK: "1" },
    fetchOptions: { allowPrivateHosts: true },
    dataFetcherOptions: { disableExternalApis: true, siteBaseUrl: () => site.baseUrl },
    releaseVersionProvider: null,
  });
  const call = async (name, args) => {
    const out = await runtime.dispatch(name, args);
    assert.equal(out.type, "ok", JSON.stringify(out));
    assert.equal(validateToolResult(name, { ...out.value, ...(out.notices ? { notices: out.notices } : {}), ...(out.next ? { next: out.next } : {}), versions: { registry: runtime.registry.version, interface: "1.0.0", min_skill_version: null } }), null);
    for (const step of out.next ?? []) assert.deepEqual(nextStepProblems(step), [], `${name}: the arguments of ${step.hint}`);
    return out;
  };
  const close = () => {
    runtime.close();
    rmSync(dir, { recursive: true, force: true });
  };
  return { runtime, call, close };
}

async function confirmed(call, input = { mode: "full" }, host = { browser: false, subagents: true }) {
  const plan = await call("plan_teardown", { site: "example.com", ...input, host_capabilities: host });
  const out = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
  return { plan, planId: out.value.plan_id, cards: out.value.cards, out };
}

const pitch = (patch = {}) => ({
  finding_id: "pitch-1",
  question: "product.pitch",
  level: "deep",
  status: "supported",
  claim_type: "self_reported",
  value: "Nutrition labels for bakeries, made from a recipe.",
  statement: "It sells printable nutrition labels to bakeries.",
  evidence: ["q1"],
  sub_items: [
    { id: "pitch", answer: "Nutrition labels for bakeries", evidence: ["q1"] },
    { id: "promise", answer: "An FDA label from a pasted recipe", evidence: ["q1"] },
  ],
  ...patch,
});

describe("one card from start to follow-up", () => {
  it("hands out cards by unit and gives each one the site's own pages to start from", async () => {
    const { call, close } = open();
    try {
      const { plan, planId, cards } = await confirmed(call);
      assert.deepEqual(plan.value.cards_preview.map((c) => c.card), cards.map((c) => c.card));
      assert.deepEqual(cards.find((c) => c.card === "pricing").waits_for, ["rivals"]);
      const { value } = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "card", card: "pricing" });
      const { card } = value;
      assert.equal("auto_data" in value, false);
      assert.deepEqual(card.questions[0], "pricing.plans@deep");
      const { names, pages, excerpts } = card.baseline;
      assert.equal(names.brand, "Label Maker");
      assert.deepEqual(names.check_only, ["Bakery Tools LLC"]);
      assert.match(pages.pricing[0], /\/pricing$/);
      assert.match(pages.terms[0], /\/refund-policy$/);
      assert.match(pages.other[0], /\/templates$/);
      assert.deepEqual(excerpts.map((e) => e.page), ["home", "pricing", "about"]);
      assert.match(excerpts[1].text, /Pro costs \$19 per month/);
      assert.ok(card.baseline.not_there.some((n) => n.question === "store.metrics") || card.baseline.unreachable.length > 0);
      assert.ok(card.baseline.unreachable.some((u) => u.source === "traffic.visits"));
      assert.deepEqual(card.shared_facts.map((f) => [f.collected_by, f.yours]), [
        ["usage.voices", false],
        ["rivals.tradeoffs", false],
        ["pricing.plans", true],
      ]);
      assert.deepEqual([card.unfinished, card.leads, card.dead_ends, card.answered], [[], [], [], []]);
    } finally {
      close();
    }
  });

  it("names the ready cards in the reply, and points to them with arguments an agent can copy", async () => {
    const { call, close } = open();
    try {
      const { planId, out } = await confirmed(call);
      const args = { site: "example.com", plan_id: planId };
      const handOut = (reply) => reply.next?.find((n) => n.hint === "DISPATCH_CARDS");
      assert.deepEqual(handOut(out).args, args);

      const overview = await call("get_site_research", { ...args, detail: "overview" });
      const ready = overview.value.overview.ready_cards;
      assert.ok(ready.length > 1, JSON.stringify(ready));
      assert.deepEqual(handOut(overview).args, args);
      // The reply is text alone, so the names have to be in it
      const reply = formatMcpToolOutcome("get_site_research", overview);
      assert.equal("structuredContent" in reply, false);
      assert.deepEqual(JSON.parse(reply.content[0].text).overview.ready_cards, ready);

      // Taken as they are, and with the name of a card they start that card
      await call("get_site_research", handOut(overview).args);
      for (const card of ready) {
        const started = await call("get_site_research", { ...handOut(overview).args, detail: "card", card });
        assert.equal(started.value.card.card, card);
      }

      // Every ready card is with an agent now, so there is none to hand out
      const later = await call("get_site_research", { ...args, detail: "overview" });
      assert.deepEqual(later.value.overview.ready_cards, []);
      assert.equal(handOut(later), undefined);
    } finally {
      close();
    }
  });

  it("hands out no card of a plan that is closed, or that has none", async () => {
    const { runtime, call, close } = open();
    try {
      const hints = (reply) => (reply.next ?? []).map((n) => n.hint);
      const { planId } = await confirmed(call);
      await call("confirm_teardown_plan", { action: "cancel", plan_id: planId });
      const closed = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "overview" });
      assert.ok(closed.value.overview.ready_cards.length > 0);
      assert.equal(hints(closed).includes("DISPATCH_CARDS"), false);

      // Everything was answered by an earlier plan
      const earlier = await confirmed(call, { mode: "quick" });
      await answerOpenQuestions(runtime, earlier.planId);
      await call("confirm_teardown_plan", { action: "cancel", plan_id: earlier.planId });
      const again = await confirmed(call, { mode: "quick" });
      assert.deepEqual(again.cards, []);
      assert.equal(hints(again.out).includes("DISPATCH_CARDS"), false);
    } finally {
      close();
    }
  });

  it("keeps one answer per question, and replaces it only by version", async () => {
    const { call, close } = open();
    try {
      const { planId } = await confirmed(call);
      const evidence = [
        {
          ref: "q1",
          kind: "quote",
          url: "https://example.com/",
          quote: "Paste a recipe and print an FDA label.",
          source_name: "Label Maker",
          published_at: "2026-11",
          counts_what: "labels per recipe",
          operator_relation: "affiliated",
          relation_note: "The site's own homepage",
        },
      ];
      const first = await call("record_findings", { plan_id: planId, card: "product", evidence, findings: [pitch()] });
      assert.equal(first.value.summary, "Saved 1 evidence item and 1 finding.");
      assert.equal(first.value.findings[0].version, 1);
      assert.equal(first.value.progress.total > 60, true);
      // What the other cards still owe is not this one's business
      assert.ok(first.value.progress.missing.includes("product.core@deep"));
      assert.ok(first.value.progress.missing.every((ref) => ref.startsWith("product.")), first.value.progress.missing.join());
      const no = first.value.evidence[0].evidence_id;

      // Another card answers the same question under an id of its own.
      const again = pitch({ finding_id: "other-card", statement: "It sells label printing.", evidence: [no], sub_items: pitch().sub_items.map((s) => ({ ...s, evidence: [no] })) });
      const second = await call("record_findings", { plan_id: planId, card: "recheck", findings: [again] });
      const [refused] = second.value.findings;
      assert.equal(refused.reason_code, "ALREADY_ANSWERED");
      assert.deepEqual(refused.current, { finding_id: "pitch-1", version: 1, statement: "It sells printable nutrition labels to bakeries." });
      assert.match(second.value.summary, /^Nothing was saved\. 1 finding came back/);

      const third = await call("record_findings", {
        plan_id: planId,
        card: "recheck",
        findings: [{ ...again, base_version: 1, statement: "It sells label printing to small bakeries." }],
      });
      assert.deepEqual([third.value.findings[0].finding_id, third.value.findings[0].version], ["pitch-1", 2]);
      const { value } = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "findings", questions: ["product.pitch"] });
      assert.equal(value.findings.length, 1);
      assert.equal(value.findings[0].statement, "It sells label printing to small bakeries.");
    } finally {
      close();
    }
  });

  it("two cards answering one question at once leave one answer", async () => {
    const { call, close } = open();
    try {
      const { planId } = await confirmed(call);
      const { value } = await call("record_findings", {
        plan_id: planId,
        evidence: [{ ref: "q1", kind: "quote", url: "https://example.com/", quote: "Paste a recipe and print an FDA label." }],
      });
      const no = value.evidence[0].evidence_id;
      const answer = (id) => pitch({ finding_id: id, statement: `Read by card ${id}.`, evidence: [no], sub_items: pitch().sub_items.map((s) => ({ ...s, evidence: [no] })) });
      const results = await Promise.all(
        ["a", "b", "c"].map((id) => call("record_findings", { plan_id: planId, card: id, findings: [answer(id)] })),
      );
      assert.deepEqual(results.map((r) => r.value.findings[0].result).sort(), ["accepted", "rejected", "rejected"]);
    } finally {
      close();
    }
  });

  it("keeps answers apart when cards number their findings alike, and takes a resent one as it stands", async () => {
    const { call, close } = open();
    try {
      const { planId } = await confirmed(call);
      const unsure = (question, statement) => ({ finding_id: "f1", question, level: "quick", status: "uncertain", claim_type: "estimated", derivation: "One thin source.", statement });
      const evidence = [{ ref: "q1", kind: "quote", url: "https://example.com/", quote: "Paste a recipe and print an FDA label." }];
      const cited = (f) => ({ ...f, evidence: ["q1"] });
      const send = (card, f) => call("record_findings", { plan_id: planId, card, evidence, findings: [cited(f)] });
      const one = await send("audience", unsure("audience.payer", "Bakeries may pay."));
      const two = await send("category", unsure("category.why_now", "New label rules may help."));
      assert.equal(one.value.findings[0].finding_id, "f1");
      assert.equal(two.value.findings[0].finding_id, "category-why-now");
      const { value } = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "findings", questions: ["audience.payer", "category.why_now"] });
      assert.deepEqual(value.findings.map((f) => f.finding_id).sort(), ["category-why-now", "f1"]);

      // The reply was lost and the call goes out again: the same answer, not a new version
      const resent = await send("category", unsure("category.why_now", "New label rules may help."));
      assert.deepEqual([resent.value.findings[0].result, resent.value.findings[0].version], ["accepted", two.value.findings[0].version]);
      assert.ok(resent.notices.some((n) => n.code === "CACHED_RESULT"));
      // A replacement counts on from there, so an old version number never fits the new answer
      const next = await send("category", { ...unsure("category.why_now", "New rules start in 2027."), base_version: two.value.findings[0].version });
      assert.equal(next.value.findings[0].version, two.value.findings[0].version + 1);
      const late = await send("recheck", { ...unsure("category.why_now", "Older words."), base_version: two.value.findings[0].version });
      assert.equal(late.value.findings[0].reason_code, "ALREADY_ANSWERED");
    } finally {
      close();
    }
  });

  it("settles the questions asked per direction when no direction applies", async () => {
    for (const status of ["not_applicable", "uncertain"]) {
      const { call, close } = open();
      try {
        const { planId } = await confirmed(call, { mode: "find-a-direction" });
        const evidence = [{ ref: "q1", kind: "quote", url: "https://example.com/", quote: "Paste a recipe and print an FDA label." }];
        const base = { finding_id: "dirs", question: "directions.candidates", level: "deep", statement: "The site has shut down." };
        const finding = {
          ...base,
          status,
          evidence: ["q1"],
          sub_items: ["candidates", "basis"].map((id) => ({ id, answer: "None stood out.", evidence: ["q1"] })),
          ...(status === "not_applicable"
            ? { reason: "The site has shut down." }
            : { claim_type: "estimated", derivation: "Nothing points to an opening." }),
        };
        const { value } = await call("record_findings", { plan_id: planId, card: "directions", evidence, findings: [finding] });
        assert.equal(value.findings[0].result, "accepted", JSON.stringify(value.findings[0]));
        const open = async () => {
          const { value: research } = await call("get_site_research", { site: "example.com", plan_id: planId });
          return research.coverage.missing.filter((ref) => /^(directions\.check|direction_verdict)/.test(ref));
        };
        assert.deepEqual(await open(), [], status);

        // Directions turn up after all: the questions are open again, and nothing says they do not apply
        const found = {
          ...finding,
          base_version: value.findings[0].version,
          status: "supported",
          claim_type: "estimated",
          derivation: "Three gaps.",
          reason: undefined,
          statement: "Three openings.",
          value: ["uk", "cost", "kids"].map((id) => ({ id, title: id, basis: "A gap" })),
        };
        const later = await call("record_findings", { plan_id: planId, card: "directions", evidence, findings: [JSON.parse(JSON.stringify(found))] });
        assert.equal(later.value.findings[0].result, "accepted", JSON.stringify(later.value.findings[0]));
        assert.equal((await open()).length, 2, status);
        const listed = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "findings", questions: ["directions.check"] });
        assert.deepEqual(listed.value.findings, []);
      } finally {
        close();
      }
    }
  });

  it("asks again for what the user wants looked up afresh, and offers no card twice", async () => {
    const { call, close } = open();
    try {
      const before = await confirmed(call, { mode: "quick" });
      const evidence = [{ ref: "q1", kind: "quote", url: "https://example.com/", quote: "Paste a recipe and print an FDA label." }];
      const answer = (statement) => ({ finding_id: "why", question: "category.why_now", level: "deep", status: "uncertain", claim_type: "estimated", derivation: "One source.", statement, evidence: ["q1"] });
      const reg = (await import("@quietwinners/core")).defaultRegistry();
      const subs = reg.questions.get("category.why_now").subItems.map((id) => ({ id, answer: "Seen.", evidence: ["q1"] }));
      const full = (statement) => ({ ...answer(statement), sub_items: subs });
      await call("confirm_teardown_plan", { action: "cancel", plan_id: before.planId });
      const first = await confirmed(call);
      await call("record_findings", { plan_id: first.planId, card: "category", evidence, findings: [full("Old words.")] });
      await call("confirm_teardown_plan", { action: "cancel", plan_id: first.planId });

      const again = await confirmed(call, { mode: "full", force_refresh_questions: ["category.why_now"] });
      const overview = async () => (await call("get_site_research", { site: "example.com", plan_id: again.planId, detail: "overview" })).value.overview;
      const start = await overview();
      assert.equal(start.answers.find((a) => a.question.startsWith("category.why_now")).status, "missing");
      assert.ok(start.ready_cards.includes("category"));
      assert.deepEqual(start.cards_out, []);

      await call("get_site_research", { site: "example.com", plan_id: again.planId, detail: "card", card: "category" });
      const out = await overview();
      assert.equal(out.ready_cards.includes("category"), false);
      assert.deepEqual(out.cards_out, ["category"]);

      const fresh = await call("record_findings", { plan_id: again.planId, card: "category", evidence, findings: [full("New words.")], wrap_up: {} });
      assert.equal(fresh.value.findings[0].result, "accepted", JSON.stringify(fresh.value.findings[0]));
      assert.deepEqual((await overview()).cards_out, []);
    } finally {
      close();
    }
  });

  it("carries a card's leftovers to the next card, and lists its leads until they are settled", async () => {
    const { call, close } = open();
    try {
      const { planId } = await confirmed(call);
      const done = await call("record_findings", {
        plan_id: planId,
        card: "pricing",
        wrap_up: {
          unfinished: [{ question: "pricing.terms", missing: "How refunds work in practice", next_step: "Search reviews for refund" }],
          leads: [{ seen: "A wholesale price list", source: `${site.baseUrl}/templates`, why: "A second revenue line" }],
          dead_ends: [
            { kind: "blocked", target: "Terms", source: `${site.baseUrl}/refund-policy`, result: "HTTP 404" },
            { kind: "wrong_entity", target: "Label Maker Inc", source: "company search", result: "a printer brand" },
          ],
        },
      });
      assert.equal(done.value.summary, "Wrap-up stored with 1 lead.");
      assert.equal(done.value.leads[0].lead_id, "l1");

      const recheck = await call("get_site_research", {
        site: "example.com",
        plan_id: planId,
        detail: "card",
        card: "pricing-recheck",
        questions: ["pricing.terms"],
      });
      const { card } = recheck.value;
      assert.deepEqual(card.questions, ["pricing.terms@deep"]);
      assert.equal(card.unfinished[0].next_step, "Search reviews for refund");
      assert.equal(card.leads[0].seen, "A wholesale price list");
      assert.deepEqual(card.dead_ends.map((d) => d.kind), ["blocked", "wrong_entity"]);
      assert.deepEqual(card.baseline.names.not_this_site, ["Label Maker Inc: a printer brand"]);
      assert.ok(card.baseline.unreachable.some((u) => u.reason === "HTTP 404"));

      const before = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "overview" });
      assert.deepEqual(before.value.overview.open_leads.map((l) => l.lead_id), ["l1"]);
      assert.equal(before.value.overview.ready_cards.includes("pricing"), false);
      assert.ok(before.value.overview.ready_cards.includes("origin"));
      assert.deepEqual(before.next.find((n) => n.hint === "DISPATCH_CARDS").args, { site: "example.com", plan_id: planId });

      const unknown = await call("record_findings", { plan_id: planId, settle_leads: [{ lead_id: "l1", decision: "parked", note: "waits for revenue" }] });
      assert.equal(unknown.value.summary, "1 lead settled.");
      const after = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "overview" });
      assert.deepEqual(after.value.overview.open_leads, []);
      await assert.rejects(
        call("record_findings", { plan_id: planId, settle_leads: [{ lead_id: "l7", decision: "concluded" }] }),
        (e) => e.code === "INVALID_ARGUMENTS" && /no lead l7/.test(e.data.fields[0].problem),
      );
    } finally {
      close();
    }
  });

  it("an empty wrap-up still closes the card; an empty call is refused", async () => {
    const { call, close } = open();
    try {
      const { planId } = await confirmed(call);
      await call("record_findings", { plan_id: planId, card: "category", wrap_up: {} });
      const { value } = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "overview" });
      assert.equal(value.overview.ready_cards.includes("category"), false);
      assert.ok(value.overview.ready_cards.includes("origin"));
      await assert.rejects(call("record_findings", { plan_id: planId }), (e) => /send evidence, findings, wrap_up or settle_leads/.test(e.data.fields[0].problem));
    } finally {
      close();
    }
  });

  it("takes a source that was looked up and had nothing as read, even when asking it again failed", async () => {
    const { runtime, call, close } = open();
    try {
      const { planId } = await confirmed(call);
      const data = ["traffic.channels", "search.overview", "search.top_keywords"];
      for (const question of data)
        await runtime.siteResearch.updatePlanSource(planId, question, { status: "not_found", error: null });
      await runtime.siteResearch.appendPlanNotes(planId, () =>
        data.map((question) => ({ type: "source_failed", question, reason: "Timed out" })),
      );
      const { value } = await call("record_findings", {
        plan_id: planId,
        card: "acquisition",
        findings: [
          {
            finding_id: "search-1",
            question: "acquisition.search_read",
            level: "quick",
            status: "not_found",
            statement: "No search traffic was found.",
            search_scope: { source_types: ["our_data"] },
          },
        ],
      });
      assert.equal(value.findings[0].result, "accepted", JSON.stringify(value.findings[0]));
      const gaps = await call("get_site_research", { site: "example.com", plan_id: planId });
      const sources = Object.fromEntries(gaps.value.auto_data.map((s) => [s.question, s.status]));
      assert.equal(sources["search.overview"], "empty");
    } finally {
      close();
    }
  });

  it("does not take a failed source for an empty one", async () => {
    const { runtime, call, close } = open();
    try {
      const { planId } = await confirmed(call);
      // No key covers traffic or search data here, so the search question has nothing to read.
      const none = {
        finding_id: "search-1",
        question: "acquisition.search_read",
        level: "quick",
        status: "not_found",
        statement: "No search traffic was found.",
        search_scope: { source_types: ["our_data"] },
      };
      const refused = await call("record_findings", { plan_id: planId, card: "acquisition", findings: [none] });
      const text = refused.value.findings[0].problems.map((p) => p.problem).join(" ");
      assert.match(text, /never came back in this plan, so our_data was not read: list it here/);
      assert.match(text, /record uncertain/);
      assert.ok(refused.notices.some((n) => n.code === "PARTIAL_FAILURE"));

      const again = await call("record_findings", { plan_id: planId, card: "acquisition", findings: [none] });
      assert.match(again.value.findings[0].problems[0].problem, /identical to the version rejected before/);

      const unclear = await call("record_findings", {
        plan_id: planId,
        card: "acquisition",
        findings: [
          {
            ...none,
            status: "uncertain",
            claim_type: "estimated",
            derivation: "Search data could not be fetched, so its share is unknown.",
            search_scope: { source_types: [], failed_source_types: ["our_data"], exhausted: true },
          },
        ],
      });
      assert.equal(unclear.value.findings[0].result, "accepted");
      const { value } = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "overview", units: ["acquisition"] });
      const row = value.overview.answers.find((a) => a.question === "acquisition.search_read@quick");
      assert.deepEqual(row.marks, ["source_failed", "estimated_only", "exhausted"]);
      const full = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "findings", questions: ["acquisition.search_read"] });
      assert.match(full.value.findings[0].derivation, /could not be fetched/);
      assert.deepEqual(full.value.findings[0].search_scope.failed_source_types, ["our_data"]);

      // Data bought on its own afterwards was read all the same
      for (const question of ["traffic.channels", "search.overview", "search.top_keywords"]) {
        await runtime.siteResearch.writeFinding("example.com", {
          layer: "private",
          findingId: `d-${question}`,
          question,
          param: null,
          level: "quick",
          status: "not_found",
          state: "valid",
          claimType: null,
          value: null,
          statement: "Nothing was found.",
          subItems: null,
          extra: null,
          evidenceNos: [],
          source: "data_service",
          planId: null,
          assignmentId: null,
          asOf: new Date().toISOString().slice(0, 10),
          registryVersion: runtime.registry.version,
        });
      }
      const bought = await call("record_findings", {
        plan_id: planId,
        card: "acquisition",
        findings: [{ ...none, base_version: unclear.value.findings[0].version }],
      });
      assert.equal(bought.value.findings[0].result, "accepted", JSON.stringify(bought.value.findings[0]));
    } finally {
      close();
    }
  });

  it("says so when a full teardown would have to fit one context", async () => {
    const { call, close } = open();
    try {
      const alone = await call("plan_teardown", { site: "example.com", mode: "full", host_capabilities: { browser: false, subagents: false } });
      assert.ok(alone.notices.some((n) => n.code === "LONG_RUN_WITHOUT_SUBAGENTS"));
      const quick = await call("plan_teardown", { site: "example.com", mode: "quick", host_capabilities: { browser: false, subagents: false } });
      assert.equal(quick.notices.some((n) => n.code === "LONG_RUN_WITHOUT_SUBAGENTS"), false);
    } finally {
      close();
    }
  });

  it("the overview and a card need a plan", async () => {
    const { call, close } = open();
    try {
      for (const detail of ["overview", "card"]) {
        await assert.rejects(call("get_site_research", { site: "example.com", detail }), (e) => e.data.fields[0].path === "plan_id");
      }
    } finally {
      close();
    }
  });
});
