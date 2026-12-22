// Posts that keyed providers return on a self-hosted server: a web search gives excerpts, only a Quiet
// Winners data key reads the thread behind a link, and posts from either can be cited by number.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

const POST = "https://www.reddit.com/r/startups/comments/1abc2de/is_acme_worth_it/";
const dirs = [];
after(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))));

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

/**
 * A server with these keys and a confirmed plan. `data` answers the calls to Quiet Winners data, `page`
 * says how a page answers a quote, and `waits` has a slow request polled to its end.
 */
async function server(keys, data, { page = () => ({ status: "rejected", reasonCode: "QUOTE_NOT_FOUND" }), waits = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "qw-post-sources-"));
  dirs.push(dir);
  await writeFile(
    join(dir, "providers.json"),
    JSON.stringify({ version: 1, byok: Object.fromEntries(keys.map((id) => [id, { enabled: true, apiKey: `fake-${id}-key-0001` }])) }),
  );
  const requests = [];
  const runtime = createLocalRuntime({
    dbPath: join(dir, "quietwinners.db"),
    env: { QUIETWINNERS_HOME: dir },
    dataFetcherOptions: { disableExternalApis: true },
    providerWaitForCompletion: waits,
    byokFetchImpl: async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input.url);
      const body = JSON.parse(String(init.body));
      requests.push({ host: url.hostname, body });
      if (url.hostname === "api.tavily.com") {
        return json({
          results: [
            {
              title: "Is Acme worth it? : r/startups",
              url: POST,
              content: "I moved off Acme because the export kept failing ... asked for a refund",
              score: 0.9,
              published_date: "2026-10-02",
            },
          ],
        });
      }
      return json({ jsonrpc: "2.0", id: body.id, result: data(body.params) });
    },
  });
  const real = runtime.ports.dataFetcher;
  const local = {
    ...runtime.ports,
    dataFetcher: {
      precheck: async () => ({ verdict: "pass" }),
      collectAuto: async () => ({ items: [] }),
      queryOnDemand: (...args) => real.queryOnDemand(...args),
      availableQuestions: (...args) => real.availableQuestions(...args),
    },
    quoteVerifier: { verifyQuotes: async (requests) => requests.map((r) => ({ ref: r.ref, ...page(r) })) },
  };
  const teardownTools = createToolDispatcher(local);
  const direct = new Set(["query_site_data", "get_task_result"]);
  const call = async (name, args) => {
    const reply = await handleMcpMessage(
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      (tool, given) => (direct.has(tool) ? runtime.dispatch(tool, given) : teardownTools(tool, given)),
    );
    const { isError, content } = reply.body.result;
    if (isError) return { failed: content[0].text };
    const structuredContent = reply.body.result.structuredContent ?? JSON.parse(content[0].text);
    assert.equal(validateToolResult(name, structuredContent), null, name);
    return structuredContent;
  };
  const plan = await call("plan_teardown", { site: "acme.example", mode: "full", host_capabilities: { browser: false, subagents: false } });
  const confirmed = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
  return {
    requests,
    call,
    planId: confirmed.plan_id,
    mentions: async (item) =>
      (await call("query_data_source", { plan_id: confirmed.plan_id, question: "social.mentions", items: [item] })).results[0],
    record: (evidence, cited, base) =>
      call("record_findings", {
        plan_id: confirmed.plan_id,
        card: "pricing",
        ...(evidence.length ? { evidence } : {}),
        findings: [
          {
            finding_id: "f1",
            ...(base ? { base_version: base } : {}),
            question: "pricing.plans",
            level: "quick",
            status: "supported",
            claim_type: "verified",
            value: [{ plan: "Pro", price: 9, currency: "USD", period: "month" }],
            statement: "Pro costs $9.",
            evidence: cited,
          },
        ],
      }),
    evidence: async (no) => (await runtime.siteResearch.getEvidence("acme.example")).find((e) => e.no === no),
    findings: async () => (await runtime.siteResearch.getFindings("acme.example")).filter((f) => f.question === "social.mentions"),
  };
}

const search = { query: "acme", platform: "reddit", since: "2026-01-01" };

describe("posts from keyed providers", () => {
  it("names the one key that reads a thread by its link, whatever else is configured", async () => {
    for (const keys of [[], ["tavily"]]) {
      const s = await server(keys);
      const read = await s.mentions({ url: POST });
      assert.equal(read.status, "failed");
      const missing = /No key is configured for social\.mentions by link\. Add a key for Quiet Winners data /;
      assert.match(read.summary, missing);
      const direct = await s.call("query_site_data", { site: "acme.example", questions: ["social.mentions"], params: { url: POST } });
      assert.match(direct.failed, missing);
      assert.deepEqual(s.requests, []);
    }
  });

  it("marks what a web search showed of a post as not checked", async () => {
    const s = await server(["tavily"]);
    const found = await s.mentions(search);
    const [post] = found.records;
    assert.equal(post.ref, "s1-1");
    assert.match(post.text, /^I moved off Acme/);
    assert.equal(post.search_excerpt, true);
    const out = await s.record([{ ref: "q1", kind: "quote", url: POST, quote: "the export kept failing" }], ["s1-1", "q1"]);
    assert.deepEqual(out.evidence.map((e) => e.check), ["host_quoted_unverified", "host_quoted_unverified"]);
    assert.equal(out.findings[0].result, "accepted");
    assert.ok(out.notices.some((n) => n.code === "QUOTE_UNVERIFIED"));
    const { line } = await s.evidence(out.evidence.find((e) => e.ref === "s1-1").evidence_id);
    assert.match(line.quote, /^I moved off Acme/);
    assert.equal(line.verbatim, false);
    assert.match((await s.findings())[0].value[0].text, /^I moved off Acme/);
  });

  it("opens the page for a quote it knows only from an excerpt, and keeps the best answer it got", async () => {
    let opens = true;
    const s = await server(["tavily"], undefined, { page: () => ({ status: opens ? "verified" : "host_quoted_unverified" }) });
    await s.mentions(search);
    const send = async (quote) => (await s.record([{ ref: "q1", kind: "quote", url: POST, quote }], ["q1"])).evidence[0];
    opens = false;
    const first = await send("the export kept failing");
    assert.equal(first.check, "host_quoted_unverified");
    opens = true;
    const second = await send("the export kept failing");
    assert.equal(second.check, "verified");
    assert.notEqual(second.evidence_id, first.evidence_id);
    // The page is down again: what was checked before stays checked
    opens = false;
    const third = await s.record([{ ref: "q1", kind: "quote", url: POST, quote: "the export kept failing" }], ["q1"]);
    assert.deepEqual([third.evidence[0].check, third.evidence[0].evidence_id], ["verified", second.evidence_id]);
    assert.equal((third.notices ?? []).some((n) => n.code === "QUOTE_UNVERIFIED"), false);
  });

  it("counts an excerpt as checked when the same call has its words checked on the page", async () => {
    const s = await server(["tavily"], undefined, { page: () => ({ status: "verified" }) });
    const [post] = (await s.mentions(search)).records;
    const out = await s.record([{ ref: "q1", kind: "quote", url: POST, quote: post.text }], [post.ref, "q1"]);
    assert.deepEqual(out.evidence.map((e) => e.check), ["verified", "verified"]);
    assert.equal(new Set(out.evidence.map((e) => e.evidence_id)).size, 1);
    // Nothing is left to warn about, and what the search knew of the post stays with the checked words
    assert.equal((out.notices ?? []).some((n) => n.code === "QUOTE_UNVERIFIED"), false);
    const { line } = await s.evidence(out.evidence[0].evidence_id);
    assert.deepEqual([line.title, line.source_name, line.published_at], ["Is Acme worth it? : r/startups", "reddit.com", "2026-10-02"]);
    assert.equal(line.verbatim, undefined);
  });

  it("quotes the price of reading a thread, then numbers what was paid for so it can be cited", async () => {
    const records = [
      { ref: "s7-1", platform: "reddit", kind: "post", url: POST, title: "Is Acme worth it?", text: `Is Acme worth it?\n\n${"The export kept failing. ".repeat(11)}…` },
      { ref: "s7-2", platform: "reddit", kind: "comment", url: `${POST}p49gp3m/`, text: "I asked for a refund twice." },
    ];
    const s = await server(["tavily", "quietwinners"], ({ name, arguments: args }) => {
      const reply = (structuredContent, isError = false) => ({
        isError,
        ...(isError ? {} : { structuredContent }),
        content: [{ type: "text", text: JSON.stringify(structuredContent) }],
      });
      if (name === "get_task_result") {
        return reply({ status: "done", task_id: "task_1", tool: "query_site_data", result: { host: "acme.example", results: [{ question: "social.mentions", status: "ok", charged_credits: 0.5, records }], charged_credits: 0.5 } });
      }
      assert.deepEqual(Object.keys(args.params), ["url"]);
      assert.ok(POST.startsWith(args.params.url));
      if (args.max_credits < 0.5) {
        return reply({ error: { code: "QUOTE_CHANGED", retryable: false, message: "more", data: { quoted_credits: args.max_credits, new_credits: 0.5 } } }, true);
      }
      return reply({ status: "pending", task_id: "task_1", retry_after_seconds: 1 });
    });
    const quoted = await s.mentions({ url: POST });
    assert.equal(quoted.status, "failed");
    assert.match(quoted.summary, /for 0\.5 credits.*query_site_data with the same question and params, and max_credits 0\.5/);

    const pending = await s.call("query_site_data", { site: "acme.example", questions: ["social.mentions"], params: { url: POST }, max_credits: 0.5 });
    assert.equal(pending.status, "pending");
    const done = await s.call("get_task_result", { task_id: pending.task_id });
    assert.deepEqual(done.result.results[0].records.map((r) => r.ref), ["s1-1", "s1-2"]);
    // Asked again, the finished task gives the same numbers
    const again = await s.call("get_task_result", { task_id: pending.task_id });
    assert.deepEqual(again.result.results[0].records.map((r) => r.ref), ["s1-1", "s1-2"]);
    // Posts bought on their own count as looked for: what users say may rest on them
    const voices = await s.call("record_findings", {
      plan_id: s.planId,
      card: "usage",
      findings: [
        {
          finding_id: "v1",
          question: "usage.voices",
          level: "deep",
          status: "supported",
          claim_type: "verified",
          value: [{ kind: "complaint", summary: "Exports fail" }],
          statement: "Users complain that exports fail.",
          evidence: ["s1-1"],
          search_scope: { source_types: ["community", "review_sites", "app_store"] },
          sub_items: [
            { id: "praise", status: "not_found", answer: "No praise found." },
            { id: "complaints", answer: "Exports fail.", evidence: ["s1-1"] },
            { id: "cancel_reasons", status: "not_found", answer: "No reasons found." },
          ],
        },
      ],
    });
    assert.equal(voices.findings[0].result, "accepted", JSON.stringify(voices.findings[0]));
    // The thread read in full has the words, whatever an excerpt of it was saved as before
    await s.mentions(search);
    const inFull = await s.record([{ ref: "q1", kind: "quote", url: POST, quote: "The export kept failing." }], ["q1"]);
    assert.equal(inFull.evidence[0].check, "verified");

    const out = await s.record([], ["s1-1", "s1-2"], inFull.findings[0].version);
    assert.equal(out.findings[0].result, "accepted");
    assert.deepEqual(out.evidence.map((e) => e.check), ["verified", "verified"]);
    const quotes = await Promise.all(out.evidence.map(async (e) => (await s.evidence(e.evidence_id)).line.quote));
    assert.equal(quotes[1], "I asked for a refund twice.");
    // A preview ends in an ellipsis the post does not have
    assert.ok(quotes[0].endsWith("The export kept failing."), quotes[0]);
    // The search was the only thing asked of the web search key
    assert.equal(s.requests.filter((r) => r.host === "api.tavily.com").length, 1);
  });

  it("keeps the posts and numbers of a finished task, whatever the same query brings later", async () => {
    const post = (url, text) => ({ ref: "s7-1", platform: "reddit", kind: "post", url, text });
    const answer = (...records) => ({
      host: "acme.example",
      results: [{ question: "social.mentions", status: records.length ? "ok" : "not_found", charged_credits: 0, records }],
      charged_credits: 0,
    });
    // What Quiet Winners data says to a query, and to a question about each task
    let reply = null;
    const tasks = new Map();
    // Longer than the server waits, so a query hands out its task instead
    const pending = (id) => ({ status: "pending", task_id: id, retry_after_seconds: 3_000 });
    const s = await server(
      ["quietwinners"],
      ({ name, arguments: args }) => {
        const result = name === "get_task_result" ? tasks.get(args.task_id) : null;
        const structuredContent =
          name !== "get_task_result"
            ? reply
            : result
              ? { status: "done", task_id: args.task_id, tool: "query_site_data", result }
              : pending(args.task_id);
        return { structuredContent, content: [{ type: "text", text: JSON.stringify(structuredContent) }] };
      },
      { waits: true },
    );
    let cap = 0;
    // Another cap each time, so that a query is sent again instead of picking up the task before it
    const ask = (max_credits = (cap += 1)) =>
      s.call("query_site_data", { site: "acme.example", questions: ["social.mentions"], params: { url: POST }, max_credits });
    const shown = ({ results: [{ status, records }] }) => [status, records.map((r) => [r.ref, r.text])];
    const task = async (id) => shown((await s.call("get_task_result", { task_id: id })).result);

    reply = pending("task_2");
    assert.equal((await ask()).task_id, "task_2");
    tasks.set("task_2", answer(post(POST, "Acme is fine.")));
    // Sent again meanwhile, the query picks the finished task up and saves its posts
    assert.deepEqual(shown(await ask(cap)), ["ok", [["s1-1", "Acme is fine."]]]);
    assert.deepEqual(await task("task_2"), ["ok", [["s1-1", "Acme is fine."]]]);

    // Later the same query finds another post, then none, once at once and once as a task of its own
    reply = answer(post("https://www.reddit.com/r/startups/comments/9zyx8wv/acme_is_slow/", "Acme is slow."));
    assert.deepEqual(shown(await ask()), ["ok", [["s2-1", "Acme is slow."]]]);
    assert.deepEqual(await task("task_2"), ["ok", [["s1-1", "Acme is fine."]]]);
    reply = answer();
    assert.deepEqual(shown(await ask()), ["not_found", []]);
    reply = pending("task_3");
    assert.equal((await ask()).task_id, "task_3");
    tasks.set("task_3", answer());
    assert.deepEqual(await task("task_3"), ["not_found", []]);
    assert.deepEqual(await task("task_2"), ["ok", [["s1-1", "Acme is fine."]]]);
  });
});
