// record_findings on a self-hosted server: quotes are kept as they come, one item that does not fit
// does not send back the batch, and no answer is refused for how often its question came back before.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

describe("a batch of evidence and findings", () => {
  let dir;
  let runtime;
  let call;
  let planId;
  let record;
  const fetched = [];

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-batches-"));
    runtime = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      env: { QUIETWINNERS_HOME: dir },
      dataFetcherOptions: { disableExternalApis: true },
      fetchOptions: {
        fetchImpl: async (url) => {
          fetched.push(String(url));
          throw new Error("no page is opened");
        },
      },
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
      const value = structuredContent ?? JSON.parse(content[0].text);
      if (isError) return { failed: value.error };
      assert.equal(validateToolResult(name, value), null, JSON.stringify(validateToolResult(name, value)));
      return value;
    };
    const plan = await call("plan_teardown", { site: "acme.example", mode: "full", host_capabilities: { browser: false, subagents: false } });
    const confirmed = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
    planId = confirmed.plan_id;
    record = (question, evidence, findings) =>
      call("record_findings", { plan_id: planId, card: question.split(".")[0], evidence, findings });
  });

  after(async () => {
    runtime.close();
    await rm(dir, { recursive: true, force: true });
  });

  const quote = (ref, text = `Quote ${ref}`) => ({ ref, kind: "quote", url: "https://acme.example/pricing", quote: text });
  const price = (id, over = {}) => ({
    finding_id: id,
    question: "pricing.plans",
    level: "quick",
    status: "supported",
    claim_type: "verified",
    value: [{ plan: "Pro", price: 19, currency: "USD", period: "month" }],
    statement: "Pro is $19 a month.",
    evidence: ["q1"],
    ...over,
  });

  it("keeps every quote as it was sent, without opening its page", async () => {
    const quotes = {
      page: ["https://acme.example/pricing", "Pro is $19 a month."],
      spacing: ["https://acme.example/pricing", "2.9%  +\u00a0$0.30 per sale"],
      gone: ["https://no-such-host.example/plans", "The starter plan is free."],
      thread: ["https://www.reddit.com/r/startups/comments/1abc2de/acme/", "It kept losing my list."],
      video: ["https://www.youtube.com/watch?v=DXXhDS9tc00", "It costs ten dollars a week."],
      smile: ["https://acme.example/reviews", "A nice \u{1f600} caf\u00e9 tool."],
    };
    fetched.length = 0;
    const evidence = Object.entries(quotes).map(([ref, [url, text]]) => ({ ref, kind: "quote", url, quote: text }));
    const reply = await call("record_findings", { plan_id: planId, card: "pricing", evidence });
    assert.deepEqual(reply.evidence.map(({ ref }) => ref), Object.keys(quotes));
    // The reply has their numbers and nothing about the words
    for (const item of reply.evidence) assert.deepEqual(Object.keys(item).sort(), ["evidence_id", "ref", "screenshot"]);
    assert.equal(reply.notices, undefined);
    assert.deepEqual(fetched, []);
    const stored = new Map((await runtime.siteResearch.getEvidence("acme.example")).map((e) => [e.no, e]));
    for (const { ref, evidence_id: no } of reply.evidence) {
      const { url, line } = stored.get(no);
      assert.deepEqual([url, line.quote, line.visibility], [...quotes[ref], "public"]);
    }
    // Sent again, they keep their numbers
    const again = await call("record_findings", { plan_id: planId, card: "pricing", evidence });
    assert.deepEqual(again.evidence, reply.evidence);
  });

  it("keeps the title, the author and the date that come with a quote, and leaves out what does not", async () => {
    const told = { title: "Why we pay for Acme", author: "Dana Reyes", published_at: "2026-11-02" };
    const page = { ...quote("told", "It saves us a day a week."), url: "https://news.example/acme" };
    const bare = { ...quote("bare", "Support answers in a day."), url: "https://forum.example/thread/1" };
    const send = async (...evidence) =>
      (await call("record_findings", { plan_id: planId, card: "pricing", evidence })).evidence.map(({ evidence_id: no }) => no);
    const [first, other] = await send({ ...page, ...told }, bare);
    const read = async (no) => {
      const { evidence } = await call("get_site_research", { site: "acme.example", plan_id: planId, detail: "evidence", limit: 100 });
      const { title, author, published_at } = evidence.find(({ id }) => id === no);
      return { title, author, published_at };
    };
    assert.deepEqual(await read(first), told);
    assert.deepEqual(await read(other), { title: undefined, author: undefined, published_at: undefined });
    // The same quote sent again keeps its number and what was saved with it
    assert.deepEqual(await send({ ...page, title: "Another title", author: "Someone else" }), [first]);
    assert.deepEqual(await send(page), [first]);
    assert.deepEqual(await read(first), told);
  });

  it("still turns down a quote without words or without the address of a public page", async () => {
    const send = async (item) => (await call("record_findings", { plan_id: planId, card: "pricing", evidence: [{ ...quote("bad"), ...item }] })).evidence[0];
    for (const [item, detail] of [
      [{ quote: undefined }, /needs its text/],
      [{ quote: " \n " }, /needs its text/],
      [{ url: "http://localhost:3000/pricing" }, /public web page/],
      [{ url: "http://192.168.1.4/pricing" }, /public web page/],
      [{ url: "ftp://acme.example/pricing" }, /^url /],
      [{ url: "acme.example/pricing" }, /^url /],
      [{ quote: "x".repeat(1501) }, /^quote has 1501 characters; the limit is 500/],
    ]) {
      const { evidence_id: no, reason_code: code, detail: told } = await send(item);
      assert.deepEqual([no, code], [undefined, "INVALID_ARGUMENTS"], JSON.stringify(item));
      assert.match(told, detail);
    }
  });

  it("saves a quote without the parts of it that are wrong, and says which", async () => {
    const odd = { ...quote("odd", "caf\u0000e9 con leche"), published_at: "last spring", note: "from the footer", source_name: "n".repeat(100) };
    const reply = await call("record_findings", { plan_id: planId, card: "pricing", evidence: [odd] });
    assert.match(reply.evidence[0].evidence_id, /^e\d+$/);
    assert.deepEqual(reply.warnings.map(({ code, path }) => [code, path]), [
      ["PART_LEFT_OUT", "evidence[0].published_at"],
      ["PART_LEFT_OUT", "evidence[0].note"],
      ["SOFT_LIMIT_EXCEEDED", "evidence[0].source_name"],
    ]);
    assert.match(reply.summary, /^2 parts of this call could not be used: `warnings` says which\. Send them again\. Saved 1 evidence item\./);
    assert.deepEqual(reply.notices.map(({ code }) => code), ["PARTS_LEFT_OUT"]);
    const many = Array.from({ length: 41 }, (_, i) => quote(`m${i}`));
    const all = await call("record_findings", { plan_id: planId, card: "pricing", evidence: many });
    assert.deepEqual([all.evidence.length, all.warnings.map(({ code, path }) => [code, path])], [41, [["SOFT_LIMIT_EXCEEDED", "evidence"]]]);
  });

  it("saves evidence that came without a ref, and tells the findings how to cite it", async () => {
    const bare = (text) => ({ ...quote("x", text), ref: undefined });
    const send = (evidence, cited) =>
      record("category.why_now", evidence, [price("f-why", { question: "category.why_now", value: undefined, status: "uncertain", derivation: "Two pages differ.", statement: "Shops pay.", evidence: cited })]);
    const first = await send([bare("One."), bare("Two."), bare("Three.")], ["q1", "q2"]);
    const ids = first.evidence.map(({ evidence_id: id }) => id);
    assert.equal(ids.every(Boolean), true);
    assert.deepEqual(first.findings[0].problems.map(({ path, problem }) => `${path}: ${problem}`), [
      `findings[0].evidence: no evidence in this call has the ref q1, q2. 3 pieces of evidence came without a ref: \`evidence\` has the ids they are saved under, in the order sent (${ids.join(", ")}); cite those`,
    ]);
    // Listed in the order of the call, whichever of them was there already
    const more = await send([bare("Zero."), bare("Two."), bare("Nine."), bare("One.")], ["q1"]);
    assert.deepEqual([more.evidence[1].evidence_id, more.evidence[3].evidence_id], [ids[1], ids[0]]);
    assert.match(more.findings[0].problems[0].problem, /4 pieces of evidence came without a ref: `evidence` has the ids they are saved under, in the order sent; cite those$/);
    // A ref two items share, or one that is already the id of other evidence, is not for the server to resolve
    const second = await send([quote("q1", "Four."), quote("q1", "Five."), { ...quote("x", "Six."), ref: "e1" }], ["q1", "e1"]);
    assert.deepEqual(second.evidence.map(({ ref }) => ref), ["q1", "q1", "e1"]);
    const [four, five, six] = second.evidence.map(({ evidence_id: id }) => id);
    assert.deepEqual(second.findings[0].problems.map(({ problem }) => problem), [
      `2 pieces of evidence were sent with the ref q1, saved as ${four}, ${five}: cite the one you mean by its id`,
      `e1 reads as a permanent id, and the evidence sent with it is saved as ${six}: cite that id`,
    ]);
    const third = await send([], [ids[0], six]);
    assert.equal(third.findings[0].result, "accepted", JSON.stringify(third.findings));
  });

  it("takes a ref that starts with e for the evidence sent with it, and says what to cite from now on", async () => {
    const question = "category.history";
    const answer = (evidence, over = {}) =>
      price("f-history", { question, level: "deep", value: undefined, status: "uncertain", derivation: "Two pages differ.", statement: "Labels came first.", evidence, sub_items: runtime.registry.questions.get(question).subItems.map((id) => ({ id, answer: "Seen on the page.", evidence })), ...over });
    const quotes = ["ev1", "ev2"].map((ref) => quote(ref, `History ${ref}.`));
    const reply = await record(question, quotes, [answer(["ev1", "ev2"])]);
    assert.equal(reply.findings[0].result, "accepted", JSON.stringify(reply.findings));
    assert.deepEqual(reply.evidence.map(({ ref }) => ref), ["ev1", "ev2"]);
    assert.deepEqual(reply.warnings.map(({ code, path }) => [code, path]), [["REF_LIKE_AN_ID", "evidence"]]);
    // What is stored cites the permanent ids
    const ids = reply.evidence.map(({ evidence_id: id }) => id);
    const stored = (await runtime.siteResearch.getFindings("acme.example")).find((f) => f.question === question && f.state === "valid");
    assert.deepEqual([stored.evidenceNos, stored.subItems.map(({ evidence }) => evidence)], [ids, stored.subItems.map(() => ids)]);
    // Sent again after a lost reply it is the same answer, by whatever refs
    const again = await record(question, quotes, [answer(["ev1", "ev2"])]);
    assert.deepEqual([again.findings[0].version, again.notices.map(({ code }) => code)], [reply.findings[0].version, ["CACHED_RESULT"]]);
    // Evidence that comes back is named by the ref it was sent with
    const bad = await record(question, [quote("ev3", "x".repeat(1501))], [answer(["ev3"], { base_version: reply.findings[0].version })]);
    assert.deepEqual([bad.evidence[0].ref, bad.evidence[0].reason_code], ["ev3", "INVALID_ARGUMENTS"]);
    assert.match(bad.findings[0].problems[0].problem, /^ev3 was rejected .*quote has 1501 characters/);
  });

  it("keeps a deep answer that lost its sub-items as a quick one, until all of it is there", async () => {
    const q = [...runtime.registry.questions.values()].findLast((item) => item.kind === "research" && item.subItems.length > 1 && item.levels.includes(1) && !item.param);
    const items = q.subItems.map((id) => ({ id, answer: "Seen on the page.", evidence: ["q1"] }));
    const deep = (sub_items, statement = "It asks for an email first.") =>
      record(q.id, [quote("q1")], [price("f-deep", { question: q.id, level: "deep", value: undefined, status: "uncertain", derivation: "One visit.", statement, sub_items })]);
    const brief = await deep([null, ...items.slice(1)]);
    assert.equal(brief.findings[0].result, "accepted", JSON.stringify(brief.findings));
    assert.deepEqual(brief.warnings.map(({ code, path }) => [code, path]), [
      ["PART_LEFT_OUT", "findings[0].sub_items[0]"],
      ["SAVED_AS_QUICK", "findings[0].level"],
    ]);
    const stored = async () => (await runtime.siteResearch.getFindings("acme.example")).find((f) => f.question === q.id && f.state === "valid");
    assert.deepEqual([(await stored()).level, (await stored()).subItems.length], ["quick", items.length - 1]);
    const { coverage } = await call("get_site_research", { site: "acme.example", plan_id: planId });
    assert.ok(coverage.missing.includes(`${q.id}@deep`));

    // Sent again as it was, it is still not whole
    const repeated = await deep([null, ...items.slice(1)]);
    assert.deepEqual([repeated.findings[0].result, repeated.warnings.length], ["accepted", 2]);
    for (const { summary } of [brief, repeated]) assert.match(summary, /lists in some findings lost what was in them\. .* as JSON text, .* Cite saved evidence by its id\.$/);
    // Neither is one that lost all of them
    const none = await deep([]);
    assert.deepEqual([none.findings[0].result, none.warnings.map(({ code }) => code)], ["accepted", ["SAVED_AS_QUICK"]]);
    // An answer that never had them all is turned down, and the whole one takes the quick one's place
    assert.equal((await deep(items.slice(1), "It asks for a phone number.")).findings[0].result, "rejected");
    const whole = await deep(items);
    assert.deepEqual([whole.findings[0].result, whole.warnings], ["accepted", undefined], JSON.stringify(whole.findings));
    assert.equal((await stored()).level, "deep");
    // A deep answer never gives way to what is left of another
    const again = await record(q.id, [quote("q1")], [price("f-deep", { question: q.id, base_version: whole.findings[0].version, level: "deep", value: undefined, status: "uncertain", derivation: "One visit.", statement: "Other words.", sub_items: [null] })]);
    assert.equal(again.findings[0].result, "rejected");
    assert.equal((await stored()).statement, "It asks for an email first.");
  });

  it("settles the leads it knows and names the others", async () => {
    const lead = { seen: "A second site", source: "https://acme.example/about", why: "Same owner" };
    const { leads } = await call("record_findings", { plan_id: planId, card: "team", wrap_up: { leads: [lead, null] } });
    const settle = (...ids) => call("record_findings", { plan_id: planId, settle_leads: ids.map((lead_id) => ({ lead_id, decision: "parked" })) });
    const reply = await settle(leads[0].lead_id, "l99");
    assert.match(reply.summary, /1 lead settled/);
    assert.deepEqual(reply.warnings.map(({ path }) => path), ["settle_leads[1].lead_id"]);
    assert.equal((await settle("l99")).failed.code, "INVALID_ARGUMENTS");
  });

  it("sends back only what does not fit, with a finding that cites it, and keeps the order of the call", async () => {
    // One answer per question, so each finding of the batch answers another one
    const open = [...runtime.registry.questions.values()].filter((q) => q.kind === "research" && q.levels.includes(1) && !q.param && q.unit !== "team");
    const unsure = (i) => ({ question: open[i].id, value: undefined, status: "uncertain", derivation: "Two sources disagree." });
    const reply = await record(
      "pricing.plans",
      [quote("q1"), quote("q2", "x".repeat(1501)), quote("q3")],
      Array.from({ length: 10 }, (_, i) =>
        price(`f${i}`, { ...unsure(i), ...(i === 2 ? { statement: "x".repeat(1501) } : i === 7 ? { evidence: ["q2"] } : {}) }),
      ),
    );
    assert.deepEqual(reply.findings.map((f) => f.finding_id), Array.from({ length: 10 }, (_, i) => `f${i}`));
    const rejected = reply.findings.filter((f) => f.result === "rejected");
    assert.deepEqual(rejected.map((f) => [f.finding_id, f.problems[0].path, f.method_ref]), [
      ["f2", "findings[2].statement", undefined],
      ["f7", "findings[7].evidence[0]", undefined],
    ]);
    assert.match(rejected[1].problems[0].problem, /q2 was rejected \(INVALID_ARGUMENTS\): quote has 1501 characters; the limit is 500/);
    const bad = reply.evidence.find((e) => e.ref === "q2");
    assert.deepEqual([bad.evidence_id, bad.reason_code, bad.detail], [undefined, "INVALID_ARGUMENTS", "quote has 1501 characters; the limit is 500"]);
    assert.equal(reply.evidence.filter((e) => e.evidence_id).length, 2);
  });

  it("answers a batch in which nothing fits item by item, and refuses an empty one", async () => {
    const reply = await record("pricing.plans", [], [price("g1", { statement: "x".repeat(1501) })]);
    assert.equal(reply.findings[0].result, "rejected");
    assert.equal((await record("pricing.plans", [], [])).failed.code, "INVALID_ARGUMENTS");
  });

  it("says to write the lists of a finding as text when they were lost on the way", async () => {
    // A question that is only ever answered in full, so that nothing of the answer can be saved
    const q = [...runtime.registry.questions.values()].find((item) => item.kind === "research" && !item.levels.includes(1) && item.subItems.length > 1 && !item.param);
    const items = q.subItems.map((id) => ({ id, answer: "Seen on the page.", evidence: ["q1"] }));
    let tries = 0;
    const answer = (sub_items) => price("f-lost", { question: q.id, level: "deep", value: undefined, status: "uncertain", derivation: "One visit.", statement: `It asks for an email, said ${(tries += 1)} times.`, sub_items });
    const send = (sub_items, wrap_up) => call("record_findings", { plan_id: planId, card: q.unit, evidence: [quote("q1")], findings: [answer(sub_items)], ...(wrap_up ? { wrap_up } : {}) });
    for (const lost of [[], [null, null], ["@{id=a}"]]) {
      const reply = await send(lost, { leads: [null] });
      const [{ result, problems, method_ref: method }] = reply.findings;
      assert.deepEqual([result, method], ["rejected", undefined], JSON.stringify(lost));
      assert.match(problems[0].problem, /missing .*\. The list arrived without its content: write `sub_items` as JSON text instead, all of it in one string, now and in every later call$/);
      assert.match(reply.summary, /On the way, lists in some findings and `wrap_up` lost what was in them\. .* as JSON text, .* Cite saved evidence by its id\.$/);
    }
    // One left out by the writer was not lost, and its method says what it asks for
    const short = await send(items.slice(1));
    assert.doesNotMatch(JSON.stringify([short.summary, short.findings]), /without its content|lost what was in them|JSON text/);
    assert.ok(short.findings[0].method_ref);
    // Written as it is told to, with the ids the reply gave, it is taken; a ref of another call leads nowhere
    const lost = await send([null, null]);
    const asText = (evidence) => call("record_findings", { plan_id: planId, card: q.unit, findings: [{ ...answer(JSON.stringify(items.map((item) => ({ ...item, evidence })))), evidence }] });
    assert.match((await asText(["q1"])).findings[0].problems[0].problem, /no evidence with this ref in this call; cite evidence saved by an earlier call by its id, such as e12/);
    const no = lost.evidence[0].evidence_id;
    const whole = await asText([no]);
    assert.equal(whole.findings[0].result, "accepted", JSON.stringify(whole.findings));
    // What is stored is the list, not the text it came as
    const { subItems } = (await runtime.siteResearch.getFindings("acme.example")).find((f) => f.question === q.id && f.state === "valid");
    assert.deepEqual(subItems, items.map((item) => ({ ...item, evidence: [no] })));
  });

  it("does not blame the list of sub-items when it was the answer that lost its content", async () => {
    const q = runtime.registry.questions.get("rivals.list");
    const sub_items = q.subItems.slice(1).map((id) => ({ id, answer: "Seen on the page.", evidence: ["q1"] }));
    const reply = await record(q.id, [quote("q1")], [price("f-rivals", { question: q.id, level: "deep", value: [null], sub_items })]);
    const told = reply.findings[0].problems.find(({ path }) => path === "findings[0].sub_items").problem;
    assert.equal(told, `a deep answer needs every sub-item; missing ${q.subItems[0]}`);
    assert.ok(reply.findings[0].method_ref);
    assert.match(reply.summary, /lists in some findings lost what was in them/);
  });

  it("takes an answer as it is however often its question came back, and says so", async () => {
    const question = "team.hiring";
    const hiring = (over = {}) => ({
      ...price("h1", { value: undefined, status: "uncertain", derivation: "Two open roles.", statement: "Acme may be hiring.", ...over }),
      question,
    });
    const levels = runtime.registry.questions.get(question);
    const deep = levels.levels.includes(1)
      ? {}
      : { level: "deep", sub_items: levels.subItems.map((id) => ({ id, answer: "Seen.", evidence: ["q1"] })) };
    for (let i = 0; i < 3; i += 1) {
      const over = await record(question, [quote("q1")], [hiring({ ...deep, statement: "x".repeat(1501) })]);
      assert.equal(over.findings[0].result, "rejected");
    }
    for (let i = 0; i < 3; i += 1) {
      const fell = await record(question, [quote("q1", "x".repeat(1501 + i))], [hiring(deep)]);
      assert.match(fell.findings[0].problems[0].problem, /q1 was rejected/);
    }
    // Neither was a mistake of the finding, so nothing is said about how often it came back
    const settled = { status: "refuted", derivation: undefined };
    const accepted = await record(question, [quote("q1")], [hiring({ ...deep, ...settled })]);
    assert.deepEqual([accepted.findings[0].result, accepted.warnings], ["accepted", undefined], JSON.stringify(accepted.findings));

    const again = { ...deep, ...settled, finding_id: "h2", base_version: accepted.findings[0].version };
    const codes = [];
    for (let i = 0; i < 3; i += 1) {
      const { findings, warnings } = await record(question, [quote("q1")], [hiring({ ...again, claim_type: undefined, statement: `Try ${i}.` })]);
      codes.push([findings[0].reason_code, warnings?.map(({ code }) => code)]);
    }
    assert.deepEqual(codes, [["INVALID_ARGUMENTS", undefined], ["INVALID_ARGUMENTS", undefined], ["INVALID_ARGUMENTS", ["REPEATEDLY_REJECTED"]]]);
    // The same words once more are no further try
    const same = await record(question, [quote("q1")], [hiring({ ...again, claim_type: undefined, statement: "Try 2." })]);
    assert.match(same.findings[0].problems[0].problem, /^identical to the version rejected before.*`wrap_up\.unfinished`$/);
    assert.equal(same.warnings, undefined);

    // Nor is one that only fell with its evidence
    const fell = await record(question, [quote("q1", "x".repeat(1501))], [hiring({ ...again, statement: "Try 3." })]);
    assert.deepEqual([fell.findings[0].result, fell.warnings], ["rejected", undefined]);

    const saved = await record(question, [quote("q1")], [hiring(again)]);
    const [{ result, version }] = saved.findings;
    assert.deepEqual([result, saved.warnings.map(({ code, path }) => [code, path])], ["accepted", [["REPEATEDLY_REJECTED", "findings[0]"]]]);
    assert.match(saved.warnings[0].problem, new RegExp(`^accepted after 3 rejections in a row\\..*\\\`base_version\\\` ${version}$`));
    const stored = (await runtime.siteResearch.getFindings("acme.example")).find((f) => f.question === question && f.state === "valid");
    assert.deepEqual([stored.status, stored.version], ["refuted", version]);
    // With an answer in, the count starts over
    const next = await record(question, [quote("q1")], [hiring({ ...again, base_version: version, statement: "Acme is not hiring." })]);
    assert.deepEqual([next.findings[0].result, next.warnings], ["accepted", undefined]);
  });

  it("counts each direction by itself", async () => {
    const directions = ["ad-free", "android", "league", "putting"];
    const list = price("d-list", { finding_id: "dirs", question: "directions.candidates", level: "deep", claim_type: "estimated", derivation: "From the reviews.", value: directions.map((id) => ({ id, name: id, for_whom: "Golfers", gap: "Nobody does it" })), statement: "Four directions." });
    const q = runtime.registry.questions.get("directions.candidates");
    const candidates = await record("directions", [quote("q1")], [{ ...list, sub_items: q.subItems.map((id) => ({ id, answer: "Seen.", evidence: ["q1"] })) }].map((f) => ({ ...f, value: f.value })));
    assert.equal(candidates.findings[0].result, "accepted", JSON.stringify(candidates.findings));
    const parts = runtime.registry.questions.get("directions.check").subItems;
    const check = (param, sub_items) => price(`dc-${param}`, { question: "directions.check", param, level: "deep", claim_type: "estimated", derivation: "From three pages.", value: "Nobody does it.", statement: `${param} is open.`, sub_items });
    const lost = await record("directions.check", [quote("q1")], directions.map((id) => check(id, [])));
    assert.deepEqual(lost.findings.map(({ reason_code: code }) => code), Array(4).fill("INVALID_ARGUMENTS"));
    assert.equal(lost.warnings, undefined);
    const whole = await record("directions.check", [quote("q1")], directions.map((id) => check(id, parts.map((part) => ({ id: part, answer: "Seen.", evidence: ["q1"] })))));
    assert.deepEqual(whole.findings.map(({ result }) => result), Array(4).fill("accepted"), JSON.stringify(whole.findings));
    const stored = (await runtime.siteResearch.getFindings("acme.example")).filter((f) => f.question === "directions.check" && f.state === "valid");
    assert.deepEqual(stored.map(({ status }) => status), Array(4).fill("supported"));
  });
});
