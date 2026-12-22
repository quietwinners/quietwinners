import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

const POST = "https://www.reddit.com/r/startups/comments/1abc2de/is_acme_worth_it/";
const SCOPE = { source_types: ["community", "review_sites", "app_store"] };

/** 30 posts for a search, one for a query named "only …", a post with one comment for a link. */
function records(params) {
  if (params.query?.startsWith("only ")) {
    return [{ platform: "hacker_news", kind: "post", url: `https://news.ycombinator.com/item?id=9${params.query.length}`, text: `Words of ${params.query}` }];
  }
  if (params.url) {
    return [
      { platform: "reddit", kind: "post", url: POST, title: "Is Acme worth it?", text: "Is Acme worth it?", date: "2026-11-02" },
      { platform: "reddit", kind: "comment", url: `${POST}p49gp3m/`, text: "I asked for a refund twice and never got one.", author: "other" },
    ];
  }
  return Array.from({ length: 30 }, (_, i) => ({
    platform: "hacker_news",
    kind: "post",
    url: `https://news.ycombinator.com/item?id=${100 + i}`,
    title: `Post ${i + 1}`,
    text: `Post ${i + 1}\n\n${"I moved off Acme because the export kept failing. ".repeat(i === 0 ? 40 : 1)}`.trim(),
    author: `user${i + 1}`,
    date: "2026-10-01",
  }));
}

describe("posts cited by their own number", () => {
  let dir;
  let runtime;
  let call;
  let dispatchRaw;
  let planId;
  const asked = [];
  let sourceDown = false;
  // What a source answers with instead of "ok", and how a page answers a quote
  let answeredAs = "ok";
  let checkQuote = () => ({ status: "rejected", reasonCode: "QUOTE_NOT_FOUND", detail: "not on the page" });

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-posts-"));
    runtime = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      env: { QUIETWINNERS_HOME: dir },
      dataFetcherOptions: { disableExternalApis: true },
    });
    const ports = {
      ...runtime.ports,
      dataFetcher: {
        precheck: async () => ({ verdict: "pass" }),
        collectAuto: async () => ({ items: [] }),
        queryOnDemand: async (_site, _question, items) => {
          asked.push(...items);
          const status = answeredAs;
          await new Promise((resolve) => setTimeout(resolve, 5));
          return items.map((params) =>
            sourceDown
              ? { params, status: "failed", errorCode: "SOURCE_UNAVAILABLE", summary: "down", records: [] }
              : {
                  params,
                  status,
                  errorCode: null,
                  summary: "Found posts.",
                  // Another server numbers its posts too; those numbers mean nothing here
                  records: records(params).map((r) => (status === "cached" ? { ref: "s1-1", ...r } : r)),
                },
          );
        },
      },
      quoteVerifier: {
        verifyQuotes: async (requests) => requests.map((r) => ({ ref: r.ref, ...checkQuote(r) })),
      },
    };
    const dispatch = createToolDispatcher(ports);
    dispatchRaw = async (name, args) => {
      const reply = await handleMcpMessage(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        dispatch,
      );
      return JSON.parse(reply.body.result.content[0].text);
    };
    call = async (name, args) => {
      const reply = await handleMcpMessage(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        dispatch,
      );
      const { isError, content } = reply.body.result;
      const structuredContent = reply.body.result.structuredContent ?? JSON.parse(content[0].text);
      if (isError) return { failed: content[0].text };
      assert.equal(validateToolResult(name, structuredContent), null, name);
      return structuredContent;
    };
    const plan = await call("plan_teardown", { site: "acme.example", mode: "full", host_capabilities: { browser: false, subagents: false } });
    const confirmed = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
    planId = confirmed.plan_id;
  });

  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** The version of the answer to usage.voices so far. */
  let version;
  /** An answer to usage.voices; `patch` adds fields such as the version it replaces. */
  const voices = (id, evidence, extra = {}, patch = {}) => ({
    plan_id: planId,
    card: "usage",
    ...extra,
    findings: [
      {
        ...patch,
        finding_id: id,
        question: "usage.voices",
        level: "deep",
        status: "supported",
        claim_type: "verified",
        value: [{ kind: "complaint", summary: "Exports fail" }],
        statement: "Users complain that exports fail.",
        evidence,
        search_scope: patch.search_scope ?? SCOPE,
        sub_items: [
          { id: "praise", status: "not_found", answer: "No praise found." },
          { id: "complaints", answer: "Exports fail.", evidence },
          { id: "cancel_reasons", status: "not_found", answer: "No reasons found." },
        ],
      },
    ],
  });
  const search = { query: "acme", platform: "hacker_news", since: "2026-01-01" };

  it("asks for a search before a deep answer about what users say", async () => {
    const observation = {
      evidence: [{ ref: "o1", kind: "observation", url: "https://acme.example/", steps: ["Read the home page"] }],
    };
    const before = await call("record_findings", voices("v0", ["o1"], observation));
    assert.equal(before.findings[0].result, "rejected");
    assert.match(JSON.stringify(before.findings[0].problems), /social\.mentions/);

    // A source that was asked and did not answer is enough: the question must not stay blocked
    sourceDown = true;
    const down = await call("query_data_source", { plan_id: planId, question: "social.mentions", items: [{ ...search, query: "down" }] });
    assert.equal(down.results[0].status, "failed");
    sourceDown = false;
    // but what it says about posts has to say that they were not read.
    const claimed = await call("record_findings", voices("v0", ["o1"], observation));
    assert.match(JSON.stringify(claimed.findings[0].problems), /social\.mentions never came back in this plan: list community here/);
    const unread = { source_types: SCOPE.source_types.filter((t) => t !== "community"), failed_source_types: ["community"] };
    const after = await call("record_findings", voices("v0", ["o1"], observation, { search_scope: unread }));
    assert.equal(after.findings[0].result, "accepted", JSON.stringify(after.findings));
    version = after.findings[0].version;
  });

  it("numbers every post, pages through them and answers a repeated query from what it stored", async () => {
    asked.length = 0;
    const query = { plan_id: planId, question: "social.mentions", items: [search] };
    const first = (await call("query_data_source", { ...query, limit: 25 })).results[0];
    assert.equal(first.status, "ok");
    assert.equal(first.evidence_id, undefined);
    assert.equal(first.total_records, 30);
    assert.deepEqual(first.records.map((r) => r.ref), Array.from({ length: 25 }, (_, i) => `s1-${i + 1}`));
    // Whole posts, and one line for every post of the query
    assert.ok(first.records[0].text.length > 1_900);
    assert.equal(first.index.length, 30);
    assert.deepEqual(first.not_shown, ["s1-26", "s1-27", "s1-28", "s1-29", "s1-30"]);
    assert.match(first.not_covered, /not Reddit, X, YouTube or TikTok/);

    const second = (await call("query_data_source", { ...query, limit: 25, cursor: first.next_cursor })).results[0];
    assert.equal(second.status, "cached");
    assert.deepEqual(second.records.map((r) => r.ref), ["s1-26", "s1-27", "s1-28", "s1-29", "s1-30"]);
    assert.equal(second.next_cursor, undefined);
    assert.equal(second.index, undefined);

    const whole = (await call("query_data_source", query)).results[0];
    assert.equal(whole.records.length, 30);
    assert.equal(asked.length, 1);

    const thread = (await call("query_data_source", { ...query, items: [{ url: POST }] })).results[0];
    assert.deepEqual(thread.records.map((r) => r.ref), ["s2-1", "s2-2"]);

    // By number: stored posts only, nothing asked for again
    const byRef = await call("query_data_source", { plan_id: planId, question: "social.mentions", refs: ["s1-3", "s2-1"] });
    assert.deepEqual(byRef.results[0].item, { refs: ["s1-3", "s2-1"] });
    assert.deepEqual(byRef.results[0].records.slice(0, 2).map((r) => r.ref), ["s1-3", "s2-1"]);
    assert.equal(byRef.charged_credits, 0);
    assert.equal(asked.length, 2);
    // Without items or numbers: everything the site's searches brought, without asking again
    const all = (await call("query_data_source", { plan_id: planId, question: "social.mentions" })).results[0];
    assert.equal(all.total_records, 32);
    assert.equal(all.index.length, 32);
    assert.equal(asked.length, 2);
    for (const [args, path] of [
      [{ refs: ["s8-1"] }, "refs[0]"],
      [{ refs: ["s1-1"], items: [search] }, "refs"],
      [{ question: "traffic.rivals", refs: ["s1-1"] }, "refs"],
    ]) {
      const refused = await dispatchRaw("query_data_source", { plan_id: planId, question: "social.mentions", ...args });
      assert.equal(refused.error.data.fields[0].path, path, JSON.stringify(args));
    }
  });

  it("gives searches that come back together numbers of their own, and one page between them", async () => {
    const search = (query) => ({ query, platform: "hacker_news", since: "2026-01-01" });
    const replies = await Promise.all(
      ["alpha", "beta"].map((query) => call("query_data_source", { plan_id: planId, question: "social.mentions", items: [search(query)] })),
    );
    assert.ok(replies.every((r) => r.results), JSON.stringify(replies).slice(0, 400));
    const refs = replies.flatMap((r) => r.results[0].records.map((x) => x.ref));
    assert.equal(new Set(refs).size, refs.length, refs.slice(0, 4).join());

    const many = await call("query_data_source", { plan_id: planId, question: "social.mentions", items: Array.from({ length: 10 }, (_, i) => search(`q${i}`)) });
    assert.ok(JSON.stringify(many.results.map((r) => r.records)).length < 32_000);
    for (const r of many.results) assert.equal(r.index.length, 30);
  });

  it("stores a post as evidence only when a finding cites it, once", async () => {
    const before = (await runtime.siteResearch.getEvidence("acme.example")).length;
    const out = await call("record_findings", voices("v1", ["s1-3"], {}, { base_version: version }));
    assert.equal(out.findings[0].result, "accepted");
    assert.deepEqual(out.evidence.map((e) => [e.ref, e.check]), [["s1-3", "verified"]]);
    const evidence = await runtime.siteResearch.getEvidence("acme.example");
    assert.equal(evidence.length, before + 1);
    const line = evidence.at(-1).line;
    assert.equal(line.url, "https://news.ycombinator.com/item?id=102");
    assert.equal(line.author, "user3");
    assert.equal(line.source_name, "news.ycombinator.com");

    const again = await call("record_findings", voices("v2", ["s1-3"], {}, { base_version: out.findings[0].version }));
    assert.equal(again.evidence[0].evidence_id, out.evidence[0].evidence_id);
    assert.equal((await runtime.siteResearch.getEvidence("acme.example")).length, before + 1);

    // The same comment quoted and cited in one call is one piece of evidence
    const both = await call("record_findings", {
      ...voices("v4", ["s2-2", "q1"], {}, { base_version: again.findings[0].version }),
      evidence: [{ ref: "q1", kind: "quote", url: POST, quote: "I asked for a refund twice and never got one." }],
    });
    assert.equal(new Set(both.evidence.map((e) => e.evidence_id)).size, 1);
    assert.equal((await runtime.siteResearch.getEvidence("acme.example")).length, before + 2);
    version = both.findings[0].version;
  });

  it("says in the finding that nobody gave out the number it cites, and counts it like any mistake", async () => {
    const results = [];
    for (let i = 0; i < 4; i += 1) {
      results.push(await call("record_findings", voices("v3", [`s99-${i + 1}`], {}, { base_version: version })));
    }
    assert.deepEqual(results[0].evidence, []);
    const [first] = results[0].findings;
    assert.equal(first.result, "rejected");
    assert.match(first.problems[0].problem, /cite a ref that query_data_source gave/);
    assert.doesNotMatch(JSON.stringify(first.problems), /can stay as they are/);
    assert.equal(results[3].findings[0].reason_code, "QUESTION_REJECTION_LIMIT");
  });

  it("gives searches that run at the same time numbers of their own", async () => {
    const names = ["only a", "only bb", "only ccc", "only dddd"];
    const replies = await Promise.all(
      names.map((query) =>
        call("query_data_source", { plan_id: planId, question: "social.mentions", items: [{ ...search, query }] }),
      ),
    );
    const refs = replies.map((r) => r.results[0].records[0].ref);
    assert.equal(new Set(refs).size, names.length, refs.join(", "));
    const out = await call("record_findings", voices("n1", refs, {}, { base_version: version }));
    const stored = new Map((await runtime.siteResearch.getEvidence("acme.example")).map((e) => [e.no, e.line.quote]));
    // Each number still leads to the post its own search returned
    assert.deepEqual(
      refs.map((ref) => stored.get(out.evidence.find((e) => e.ref === ref).evidence_id)),
      names.map((name) => `Words of ${name}`),
    );
  });

  it("keeps and numbers posts a provider was paid for before", async () => {
    answeredAs = "cached";
    const query = { plan_id: planId, question: "social.mentions", items: [{ ...search, query: "only paid before" }] };
    const [paid] = (await call("query_data_source", query)).results;
    answeredAs = "ok";
    assert.equal(paid.status, "cached");
    const [{ ref }] = paid.records;
    assert.notEqual(ref, "s1-1");
    const out = await call("record_findings", voices("v5", [ref]));
    assert.equal(out.evidence[0].check, "verified");
    const stored = (await runtime.siteResearch.getEvidence("acme.example")).find((e) => e.no === out.evidence[0].evidence_id);
    assert.equal(stored.line.quote, "Words of only paid before");
  });

  it("asks once for a search sent twice in one call", async () => {
    asked.length = 0;
    const item = { ...search, query: "only twice" };
    const out = await call("query_data_source", { plan_id: planId, question: "social.mentions", items: [item, item] });
    assert.equal(asked.length, 1);
    assert.equal(out.results.length, 1);
    const cited = await call("record_findings", voices("v6", [out.results[0].records[0].ref]));
    assert.equal(cited.evidence[0].check, "verified");
  });

  it("checks a quote against the posts it returned, and says how to read a thread it has not", async () => {
    const quote = (ref, url, text) => ({ ref, kind: "quote", url, quote: text });
    const out = await call("record_findings", {
      plan_id: planId,
      card: "usage",
      evidence: [
        quote("q1", "https://old.reddit.com/r/startups/comments/1abc2de", "asked for a refund twice"),
        quote("q2", "https://news.ycombinator.com/item?id=100", "the export kept failing"),
        quote("q3", "https://www.reddit.com/r/startups/comments/9zzz9zz/other/", "never seen"),
        quote("q4", "https://acme.example/pricing", "from $9"),
      ],
    });
    assert.deepEqual(out.evidence.map((e) => [e.ref, e.check]).sort(), [
      ["q1", "verified"],
      ["q2", "verified"],
      ["q3", "rejected"],
      ["q4", "rejected"],
    ]);
    const unread = out.evidence.find((e) => e.ref === "q3");
    assert.match(unread.detail, /does not say the quote is wrong.*query_data_source/);
    assert.equal(out.evidence.find((e) => e.ref === "q4").detail, "not on the page");
    // The comment is cited, not the thread it is under
    const { evidence_id: id } = out.evidence.find((e) => e.ref === "q1");
    const stored = (await runtime.siteResearch.getEvidence("acme.example")).find((e) => e.no === id);
    assert.equal(stored.line.url, `${POST}p49gp3m/`);
  });

  it("checks Reddit like any page where no post is behind the link, and where the page does not open", async () => {
    const evidence = [
      { ref: "q1", kind: "quote", url: "https://ads.reddit.com/pricing", quote: "Pay as you go" },
      { ref: "q2", kind: "quote", url: "https://www.reddit.com/r/startups/comments/8yyy8yy/closed/", quote: "could not be opened" },
    ];
    checkQuote = (r) =>
      r.ref === "q1" ? { status: "rejected", reasonCode: "QUOTE_NOT_FOUND", detail: "not on the page" } : { status: "host_quoted_unverified" };
    const send = () => call("record_findings", { plan_id: planId, card: "usage", evidence });
    const out = await send();
    assert.equal(out.evidence.find((e) => e.ref === "q1").detail, "not on the page");
    const unverified = out.evidence.find((e) => e.ref === "q2");
    assert.equal(unverified.check, "host_quoted_unverified");

    // Once the page opens, the same quote counts as checked; after that it keeps its number
    checkQuote = () => ({ status: "verified" });
    const checked = (await send()).evidence.find((e) => e.ref === "q2");
    assert.equal(checked.check, "verified");
    assert.notEqual(checked.evidence_id, unverified.evidence_id);
    assert.equal((await send()).evidence.find((e) => e.ref === "q2").evidence_id, checked.evidence_id);
  });

  it("opens a post by the number it had, after a later plan asked the same again", async () => {
    const first = (await call("query_data_source", { plan_id: planId, question: "social.mentions", refs: ["s1-1"] })).results[0].records;
    await call("confirm_teardown_plan", { action: "cancel", plan_id: planId });
    const plan = await call("plan_teardown", { site: "acme.example", mode: "full", host_capabilities: { browser: false, subagents: false } });
    planId = (await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token })).plan_id;
    const again = (await call("query_data_source", { plan_id: planId, question: "social.mentions", items: [search] })).results[0];
    assert.notEqual(again.records[0].ref, "s1-1");
    const old = await call("query_data_source", { plan_id: planId, question: "social.mentions", refs: ["s1-1"] });
    assert.deepEqual(old.results?.[0].records, first, old.failed);
  });

  it("rejects a cursor it never gave, and paging over several items", async () => {
    const query = { plan_id: planId, question: "social.mentions", items: [search] };
    const bad = await call("query_data_source", { ...query, cursor: "nonsense" });
    assert.match(bad.failed, /INVALID_ARGUMENTS.*cursor/s);
    const many = await call("query_data_source", { ...query, items: [search, { url: POST }], limit: 5 });
    assert.match(many.failed, /INVALID_ARGUMENTS.*single item/s);
  });
});
