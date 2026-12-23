// A quote whose spacing is all that differs from the page, on a self-hosted server: it is saved the
// first time with the page's text, and a report that quotes it either way can be saved.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime, LocalQuoteVerifier } from "../dist/index.js";

import { answerOpenQuestions } from "./helpers.mjs";

// Prices and labels split over elements, so the spaces a reader sees are not in the text
const PAGE = `<!doctype html>
<html lang="en"><head><title>Pricing</title></head><body>
<h1>Pricing</h1>
<p><span>2.9% +</span><span>$0.30</span> per successful transaction for domestic cards</p>
<p><b>1.5% +</b><b>\u20ac0.25</b> for standard European Economic Area cards</p>
<ul><li><strong>$29</strong><span>/month</span></li><li><strong>$39</strong><span>/month</span></li></ul>
<p><strong>$0</strong><span>/mo.</span></p>
<p>Free for now \u00b7 <b>BETA</b><i>Answers</i> &amp; scoring may have issues</p>
<p>April 24, 2026<span>\u2022</span>10 min read</p>
<p>Used by <b>5</b><i>10</i> paying teams</p>
</body></html>`;
const LABEL = "Free for now \u00b7 BETAAnswers & scoring may have issues";

/** What is sent, and what is saved for it: `null` when it is turned down. */
const QUOTES = [
  ["2.9% + $0.30 per successful transaction for domestic cards", "2.9% +$0.30 per successful transaction for domestic cards"],
  ["1.5% + \u20ac0.25 for standard European Economic Area cards", "1.5% +\u20ac0.25 for standard European Economic Area cards"],
  ["$29 / month", "$29/month"],
  ["$29 /month $39 /month", "$29/month $39/month"],
  ["$0 /mo.", "$0/mo."],
  ["Free for now \u00b7 BETA Answers & scoring may have issues", LABEL],
  ["April 24, 2026 \u2022 10 min read", "April 24, 2026\u202210 min read"],
  ["per successful transaction for domestic cards", "per successful transaction for domestic cards"],
  ["2.9% + USD0.3 per successful card charge", null],
  ["Forty thousand bakeries in Portugal run their loyalty stamps on this", null],
  ["Free for now, BETA Answers & scoring may have issues", null, LABEL],
  ["Free for now \u00b7 Beta Answers & scoring may have issues", null, LABEL],
  ["Used by 5 10 paying teams", null],
];

describe("a quote spaced differently from its page", () => {
  let dir;
  let server;
  let url;
  let runtime;
  let call;
  let plan;

  before(async () => {
    server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(PAGE);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${server.address().port}/pricing`;
    dir = await mkdtemp(join(tmpdir(), "qw-spacing-"));
    runtime = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      env: { QUIETWINNERS_HOME: dir },
      fetchOptions: { allowPrivateHosts: true },
      dataFetcherOptions: { disableExternalApis: true },
    });
    const dispatch = createToolDispatcher({
      ...runtime.ports,
      dataFetcher: {
        precheck: async () => ({ verdict: "pass" }),
        collectAuto: async () => ({ items: [] }),
        queryOnDemand: async () => [],
      },
    });
    call = async (name, args) => {
      const reply = await handleMcpMessage(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        dispatch,
      );
      const { structuredContent, isError, content } = reply.body.result;
      assert.ok(!isError, content[0].text);
      const value = structuredContent ?? JSON.parse(content[0].text);
      assert.equal(validateToolResult(name, value), null, name);
      return value;
    };
    const offer = await call("plan_teardown", { site: "acme.example", mode: "find-a-direction", host_capabilities: { browser: false, subagents: false } });
    plan = await call("confirm_teardown_plan", { action: "confirm", plan_token: offer.plan_token });
  });

  after(async () => {
    runtime.close();
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });

  const record = (quotes, findings) =>
    call("record_findings", {
      plan_id: plan.plan_id,
      card: "pricing",
      evidence: quotes.map((quote, i) => ({ ref: `q${i}`, kind: "quote", url, quote })),
      ...(findings ? { findings } : {}),
    });
  const evidence = async () => (await call("get_site_research", { site: "acme.example", detail: "evidence" })).evidence;

  it("is checked the first time it is sent, and the page's text is saved and sent back", async () => {
    const reply = await record(QUOTES.map(([quote]) => quote));
    const stored = new Map((await evidence()).map((e) => [e.id, e.quote]));
    for (const [i, [quote, saved, closest]] of QUOTES.entries()) {
      const item = reply.evidence.find((e) => e.ref === `q${i}`);
      assert.equal(item.check, saved === null ? "rejected" : "verified", quote);
      // Only what is not the text that was sent comes back
      assert.equal(item.quote, saved === null || saved === quote ? undefined : saved, quote);
      if (saved === null) {
        assert.equal(item.reason_code, "QUOTE_NOT_FOUND", quote);
        if (closest) assert.equal(item.closest.text, closest, quote);
      } else assert.equal(stored.get(item.evidence_id), saved, quote);
    }
  });

  it("is one piece of evidence however it is spaced, in one call or the next", async () => {
    const before = await evidence();
    const both = await record(["$0 /mo.", "$0/mo.", "$0 / mo."]);
    assert.deepEqual(new Set(both.evidence.map((e) => e.evidence_id)).size, 1);
    assert.deepEqual(both.evidence.map((e) => e.quote), ["$0/mo.", undefined, "$0/mo."]);
    assert.deepEqual(await evidence(), before);
  });

  it("can be quoted with either spacing in a report that cites it", async () => {
    const sent = "2.9% + $0.30 per successful transaction for domestic cards";
    const reply = await record([sent], [
      {
        finding_id: "f-fees",
        question: "pricing.plans",
        level: "quick",
        status: "supported",
        claim_type: "verified",
        value: [{ plan: "Standard", price: 0, currency: "USD", period: "month" }],
        statement: "Acme charges a fee per card payment.",
        evidence: ["q0"],
      },
    ]);
    assert.equal(reply.findings[0].result, "accepted", JSON.stringify(reply.findings));
    const { evidence_id: e, quote: saved } = reply.evidence[0];
    await answerOpenQuestions(runtime, plan.plan_id);
    const checked = await call("save_teardown_report", {
      plan_id: plan.plan_id,
      idempotency_key: "acme-spacing-1",
      language: "en",
      one_pager: {
        headline: "Acme takes a fee on every payment.",
        why_it_grew: `It is easy to find [${e}].`,
        channels: `Search leads [${e}].`,
        revenue: `Acme charges \u201c${sent}\u201d [${e}].`,
        time_to_build: `Weeks [${e}].`,
        main_risk: `Fees [${e}].`,
      },
      chapters: [
        {
          key: "growth",
          title: "Growth",
          sections: [{ heading: "Fees", body: `Its page says \u201c${sent}\u201d, or \u201c${saved}\u201d [${e}].\n\n[fig:fees]\n\n[fig:terms]` }],
        },
      ],
      figures: [
        { id: "fees", chapter: "growth", kind: "quotes", title: "What it charges", refs: [e] },
        { id: "terms", chapter: "growth", kind: "table", title: "Terms", columns: ["Words"], rows: [{ label: "Pricing", cells: [{ ref: e }] }] },
      ],
    });
    assert.deepEqual(checked.errors ?? [], []);
    assert.equal(checked.ok, true);
    const stored = await call("save_teardown_report", { plan_id: plan.plan_id, idempotency_key: "acme-spacing-1", draft_id: checked.draft_id });
    assert.equal(stored.status, "saved", JSON.stringify(stored));
  });
});

describe("a quote that could not be checked", () => {
  it("is kept as it was sent", async () => {
    const down = createServer((_req, res) => {
      res.writeHead(503, { "content-type": "text/html" });
      res.end("busy");
    });
    await new Promise((resolve) => down.listen(0, "127.0.0.1", resolve));
    try {
      const [result] = await new LocalQuoteVerifier({ allowPrivateHosts: true }).verifyQuotes([
        { ref: "q1", url: `http://127.0.0.1:${down.address().port}/`, quote: "BETA Answers" },
      ]);
      assert.equal(result.status, "host_quoted_unverified");
      assert.equal(result.wording, undefined);
    } finally {
      await new Promise((resolve) => down.close(resolve));
    }
  });
});
