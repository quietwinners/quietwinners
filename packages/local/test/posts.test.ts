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
  // What a source answers with instead of "ok"
  let answeredAs = "ok";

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
                  // A search that found nothing can still have a page to show for it
                  ...(status === "not_found" ? { evidence: [{ kind: "quote", url: "https://hn.example/none", source: "local", line: { kind: "quote", quote: "No results.", url: "https://hn.example/none" } }] } : {}),
                  // Another server numbers its posts too; those numbers mean nothing here
                  records: records(params).map((r) => (status === "cached" ? { ref: "s1-1", ...r } : r)),
                },
          );
        },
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

  it("saves a deep answer about what users say before anyone searched, and says to search", async () => {
    const observation = {
      evidence: [{ ref: "o1", kind: "observation", url: "https://acme.example/", steps: ["Read the home page"] }],
    };
    const unread = { source_types: SCOPE.source_types.filter((t) => t !== "community"), failed_source_types: ["community"] };
    const before = await call("record_findings", voices("v0", ["o1"], observation, { search_scope: unread }));
    assert.equal(before.findings[0].result, "accepted", JSON.stringify(before.findings));
    assert.deepEqual(before.warnings.map(({ code, path }) => [code, path]), [["POSTS_NOT_SEARCHED", "findings[0]"]]);
    const replace = { base_version: before.findings[0].version };

    // A source that was asked and did not answer counts as searched
    sourceDown = true;
    const down = await call("query_data_source", { plan_id: planId, question: "social.mentions", items: [{ ...search, query: "down" }] });
    assert.equal(down.results[0].status, "failed");
    sourceDown = false;
    // but what it says about posts has to say that they were not read.
    const claimed = await call("record_findings", voices("v0", ["o1"], observation, replace));
    assert.match(JSON.stringify(claimed.findings[0].problems), /social\.mentions never came back in this plan: list community here/);
    const after = await call("record_findings", voices("v0", ["o1"], observation, { ...replace, search_scope: unread }));
    assert.equal(after.findings[0].result, "accepted", JSON.stringify(after.findings));
    assert.equal(after.warnings, undefined);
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

  it("says how many posts of a search were here already", async () => {
    const ask = async (...items) => (await call("query_data_source", { plan_id: planId, question: "social.mentions", items })).results;
    const words = (query) => ({ ...search, query });
    const [again, fresh, twice] = await ask(words("other words"), words("only once"), words("only onc2"));
    assert.equal(again.seen_before, "All 30 posts were here already, from earlier searches for this site. Search from another angle, or stop.");
    assert.equal(fresh.seen_before, undefined);
    // The search before it in the same call brought this one
    assert.match(twice.seen_before, /^The one post found was here already/);
    // A thread is read for its comments, wherever its address came from
    const [thread] = await ask({ url: `${POST}?again=1` });
    assert.equal(thread.records.length, 2);
    assert.equal(thread.seen_before, undefined);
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
    assert.deepEqual(out.evidence.map((e) => e.ref), ["s1-3"]);
    const evidence = await runtime.siteResearch.getEvidence("acme.example");
    assert.equal(evidence.length, before + 1);
    const line = evidence.at(-1).line;
    assert.equal(line.url, "https://news.ycombinator.com/item?id=102");
    assert.equal(line.author, "user3");
    assert.equal(line.source_name, "news.ycombinator.com");

    const again = await call("record_findings", voices("v2", ["s1-3"], {}, { base_version: out.findings[0].version }));
    assert.equal(again.evidence[0].evidence_id, out.evidence[0].evidence_id);
    assert.equal((await runtime.siteResearch.getEvidence("acme.example")).length, before + 1);

    // The same comment quoted at its own address and cited in one call is one piece of evidence
    const both = await call("record_findings", {
      ...voices("v4", ["s2-2", "q1"], {}, { base_version: again.findings[0].version }),
      evidence: [{ ref: "q1", kind: "quote", url: `${POST}p49gp3m/`, quote: "I asked for a refund twice and never got one." }],
    });
    assert.equal(new Set(both.evidence.map((e) => e.evidence_id)).size, 1);
    assert.equal((await runtime.siteResearch.getEvidence("acme.example")).length, before + 2);
    version = both.findings[0].version;
  });

  it("marks a long post it quotes as cut, and shows the mark wherever the quote is read", async () => {
    const out = await call("record_findings", voices("v8", ["s1-1"], {}, { base_version: version }));
    version = out.findings[0].version;
    const no = out.evidence[0].evidence_id;
    const { line } = (await runtime.siteResearch.getEvidence("acme.example")).find((e) => e.no === no);
    assert.equal(line.quote_cut, true);
    assert.ok(line.quote.length > 900 && line.quote.length <= 1_000 && !line.quote.includes("\u2026"), line.quote.slice(-20));
    const listed = (await call("get_site_research", { site: "acme.example", plan_id: planId, detail: "evidence" })).evidence.find((e) => e.id === no);
    assert.equal(listed.quote, `${line.quote}\u2026`);
  });

  it("says in the finding that nobody gave out the number it cites, however often it comes back", async () => {
    const results = [];
    for (let i = 0; i < 4; i += 1) {
      results.push(await call("record_findings", voices("v3", [`s99-${i + 1}`], {}, { base_version: version })));
    }
    assert.deepEqual(results[0].evidence, []);
    assert.deepEqual(results.map(({ findings }) => findings[0].reason_code), Array(4).fill("INVALID_ARGUMENTS"));
    const [first] = results[0].findings;
    assert.equal(first.result, "rejected");
    assert.match(first.problems[0].problem, /cite a ref that query_data_source gave/);
    assert.doesNotMatch(JSON.stringify(first.problems), /can stay as they are/);
    // From the third time on, the reply also says how to go on
    assert.deepEqual(results.map(({ warnings }) => warnings?.map(({ code }) => code)), [undefined, undefined, ["REPEATEDLY_REJECTED"], ["REPEATEDLY_REJECTED"]]);
    assert.match(results[3].warnings[0].problem, /has been rejected 4 times in a row.*unless `problems` asks for another `status`.*`wrap_up\.unfinished`$/);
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
    assert.ok(cited.evidence[0].evidence_id);
  });

  it("says whose words a quoted sentence is when a query returned the post, and keeps any other as it was sent", async () => {
    const quote = (ref, url, text) => ({ ref, kind: "quote", url, quote: text });
    const evidence = [
      quote("q1", "https://old.reddit.com/r/startups/comments/1abc2de", "asked for a refund twice"),
      quote("q2", "https://old.reddit.com/r/startups/comments/1abc2de", "a comment no query returned"),
      quote("q3", "https://www.reddit.com/r/startups/comments/9zzz9zz/other/", "never seen"),
    ];
    const out = await call("record_findings", { plan_id: planId, card: "usage", evidence });
    const stored = new Map((await runtime.siteResearch.getEvidence("acme.example")).map((e) => [e.no, e.line]));
    const lines = out.evidence.map((e) => stored.get(e.evidence_id));
    assert.deepEqual(lines.map((line) => line.quote), evidence.map((e) => e.quote));
    // The words are a comment's, sent with the address of the post it stands under
    assert.deepEqual([lines[0].url, lines[0].author, lines[0].whole_text], [`${POST}p49gp3m/`, "other", "I asked for a refund twice and never got one."]);
    assert.deepEqual(lines.slice(1).map((line) => [line.url, line.author, line.whole_text]), evidence.slice(1).map((e) => [e.url, null, undefined]));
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

  it("goes on with the search a cursor came from, whatever is sent beside it, and asks nothing again", async () => {
    const query = { plan_id: planId, question: "social.mentions" };
    const other = { ...search, query: "other words" };
    const { results } = await call("query_data_source", { ...query, items: [search, other], limit: 4 });
    // A limit holds for each search of the call
    assert.deepEqual(results.map(({ records: r, total_records: total }) => [r.length, total]), [[4, 30], [4, 30]]);
    assert.notEqual(results[0].next_cursor, results[1].next_cursor);

    asked.length = 0;
    for (const { item, records: first, next_cursor: cursor } of results) {
      const alone = await call("query_data_source", { ...query, cursor, limit: 3 });
      assert.deepEqual(alone.results.map((r) => r.item), [item]);
      const start = Number(first[0].ref.split("-")[1]);
      assert.deepEqual(alone.results[0].records.map(({ ref }) => Number(ref.split("-")[1]) - start), [4, 5, 6]);
      assert.deepEqual([alone.warnings, alone.charged_credits], [undefined, 0]);
      const beside = await call("query_data_source", { ...query, items: [item], cursor, limit: 3 });
      assert.deepEqual([beside.results, beside.warnings], [alone.results, undefined]);
      // The other lookups of the call are named, not made
      for (const items of [[search, other], [{ ...search, query: "new words" }], [item, { rival_site: "not a host" }]]) {
        const mixed = await call("query_data_source", { ...query, items, cursor, limit: 3 });
        assert.deepEqual(mixed.results, alone.results);
        assert.deepEqual(mixed.warnings.map(({ code, path }) => [code, path]), [["ITEMS_NOT_LOOKED_UP", "items"]]);
        assert.match(mixed.warnings[0].problem, /The other item was not looked up/);
      }
    }
    assert.deepEqual(asked, []);
  });

  it("turns down a cursor it cannot go on from, and says what would work", async () => {
    const query = { plan_id: planId, question: "social.mentions" };
    const { next_cursor: cursor } = (await call("query_data_source", { ...query, items: [search], limit: 4 })).results[0];
    const listed = Buffer.from('{"o":20}').toString("base64url");
    for (const [args, why] of [
      [{ items: [search], cursor: "nonsense" }, /not a cursor this server returned/],
      [{ cursor: "nonsense" }, /not a cursor this server returned/],
      [{ cursor: `${listed}.d-social-mentions-000000000000` }, /a lookup this plan has not made/],
      [{ question: "traffic.rivals", items: [{ rival_site: "rival.example" }], cursor }, /a lookup this plan has not made for this `question`/],
      [{ question: "traffic.rivals", cursor: "nonsense" }, /not a cursor this server returned/],
      [{ question: "traffic.rivals", cursor: listed }, /not a cursor this server returned/],
      [{ refs: ["s1-1"], cursor }, /not a list of `refs`: send it without them/],
      [{ items: [search], cursor: listed }, /send it without `items`/],
    ]) {
      const { failed } = await call("query_data_source", { ...query, ...args });
      assert.match(failed, /INVALID_ARGUMENTS/, JSON.stringify(args));
      assert.match(JSON.parse(failed).error.data.fields[0].problem, why, JSON.stringify(args));
    }
    // To a list, the cursor of a lookup is no cursor at all
    const { failed } = await call("get_site_research", { site: "acme.example", plan_id: planId, detail: "findings", cursor });
    assert.match(JSON.parse(failed).error.data.fields[0].problem, /not a cursor this server returned/);
  });

  it("lists searches for posts only for whoever asks for them", async () => {
    const read = (args) => call("get_site_research", { site: "acme.example", plan_id: planId, detail: "findings", limit: 50, ...args });
    const questions = ({ findings }) => findings.map(({ question }) => question);
    const chapter = await read({ views: ["chapter-demand"] });
    assert.ok(questions(chapter).includes("usage.voices"));
    assert.equal(questions(chapter).includes("social.mentions"), false);
    assert.equal(chapter.next_cursor, undefined);
    const [note] = chapter.warnings;
    const count = Number(/^(\d+) post searches/.exec(note.problem)[1]);
    assert.deepEqual([note.code, chapter.warnings.length, count > 5], ["SEARCHES_NOT_LISTED", 1, true]);
    // Said on the first page alone
    const plans = { finding_id: "p1", question: "pricing.plans", level: "quick", status: "supported", claim_type: "verified", value: [], statement: "It is free.", evidence: ["q1"] };
    const page = { ref: "q1", kind: "quote", url: "https://acme.example/pricing", quote: "Free for everyone." };
    await call("record_findings", { plan_id: planId, card: "pricing", evidence: [page], findings: [plans] });
    const first = await read({ views: ["chapter-demand"], limit: 1 });
    const second = await read({ views: ["chapter-demand"], limit: 1, cursor: first.next_cursor });
    assert.deepEqual([first.warnings.length, second.warnings, second.findings.length], [1, undefined, 1]);

    const named = await read({ questions: ["social.mentions", "usage.voices"] });
    assert.deepEqual([questions(named)[0], new Set(questions(named).slice(1)), named.findings.length], ["usage.voices", new Set(["social.mentions"]), count + 1]);
    assert.equal(named.warnings, undefined);
    // The posts that answers cite stay under the evidence of the view, and so does what a search left there itself
    answeredAs = "not_found";
    await call("query_data_source", { plan_id: planId, question: "social.mentions", items: [{ ...search, query: "nobody says this" }] });
    answeredAs = "ok";
    const { evidence } = await read({ views: ["chapter-demand"], detail: "evidence", limit: 100 });
    for (const site of ["https://news.ycombinator.com/", "https://hn.example/none"]) assert.ok(evidence.some(({ url }) => url.startsWith(site)), site);
  });

  it("answers the questions that exist and names the others", async () => {
    const read = (args) => call("get_site_research", { site: "acme.example", plan_id: planId, detail: "findings", ...args });
    const mixed = await read({ questions: ["usage.voices", "usage.monthly", "traffic.trend"] });
    assert.deepEqual(mixed.findings.map(({ question }) => question), ["usage.voices"]);
    assert.deepEqual(mixed.warnings.map(({ code, path }) => [code, path]), [["UNKNOWN_QUESTION", "questions[1]"], ["UNKNOWN_QUESTION", "questions[2]"]]);
    assert.match(mixed.warnings[0].problem, /"usage\.monthly" is not a research item id; `usage` has .*usage\.voices/);
    // A card with such a question is handed out all the same
    const { card, warnings } = await read({ detail: "card", card: "voices-recheck", questions: ["usage.voices", "usage.monthly"] });
    assert.deepEqual([card.questions, warnings.length], [["usage.voices@deep"], 1]);
    // With none that exists there is nothing to give
    const none = JSON.parse((await read({ questions: ["traffic.size", "traffic.trend"] })).failed).error;
    assert.deepEqual([none.code, none.data.fields.map(({ path }) => path)], ["INVALID_ARGUMENTS", ["questions[0]", "questions[1]"]]);
    assert.match(none.data.fields[0].problem, /`traffic` has traffic\.visits/);
  });
});
