// What a self-hosted server keeps, returns and shows of a test that went past a sign-in: steps in words
// and uploaded screenshots, next to tests of public pages and to tests nobody described.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { crc32, deflateSync } from "node:zlib";

import { validateToolArguments } from "@quietwinners/core";

import { createLocalRuntime, startLocalHttpServer } from "../dist/index.js";

import { answerOpenQuestions } from "./helpers.mjs";

const PAGE = "<!doctype html><title>Example</title><h1>Labels for home bakers</h1><p>Pro is $19 a month.</p>";

/** A small gray PNG. */
function screenshot(shade) {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(4, 0);
  head.writeUInt32BE(4, 4);
  head.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc(20, shade);
  for (let y = 0; y < 4; y += 1) rows[y * 5] = 0;
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

let site;
let dir;
let runtime;
let server;
let planId;
/** A page of the test site that is quoted from outside and tested after signing in. */
let app;
const call = (name, args) =>
  runtime.dispatch(name, args).catch((error) => {
    if (error.toOutcome) return error.toOutcome();
    throw error;
  });

before(async () => {
  site = createServer((_req, res) => res.writeHead(200, { "content-type": "text/html" }).end(PAGE));
  await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${site.address().port}`;
  app = `${base}/app`;
  dir = mkdtempSync(join(tmpdir(), "qw-signed-in-"));
  runtime = createLocalRuntime({
    env: { HOME: dir, QUIETWINNERS_HOME: dir, QUIETWINNERS_NO_UPDATE_CHECK: "1" },
    fetchOptions: { allowPrivateHosts: true },
    dataFetcherOptions: { disableExternalApis: true, siteBaseUrl: () => base },
    byokFetchImpl: async () => assert.fail("no provider is called"),
    releaseVersionProvider: null,
  });
  server = await startLocalHttpServer(runtime, { port: 0, enableMcp: true });
  const plan = await call("plan_teardown", {
    site: "example.com",
    mode: "full",
    host_capabilities: { browser: true, subagents: false },
  });
  const confirmed = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
  assert.equal(confirmed.type, "ok", JSON.stringify(confirmed));
  planId = confirmed.value.plan_id;
});
after(async () => {
  await server?.close();
  runtime?.close();
  await new Promise((resolve) => site.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

const STEPS = ["Signed in with the user's own account", "The workspace lists past labels"];

async function record(items) {
  const { value } = await call("record_findings", {
    plan_id: planId,
    evidence: items.map((item, i) => ({
      ref: `t${i}`,
      kind: "observation",
      url: app,
      steps: STEPS,
      ...item,
    })),
  });
  return value.evidence.map(({ evidence_id: id }) => id);
}

async function upload(item) {
  const { value } = await call("prepare_evidence_upload", {
    plan_id: planId,
    items: [{ ref: "shot", url: app, content_type: "image/png", caption: "Past labels", ...item }],
  });
  const reply = await fetch(value.uploads[0].upload_url, {
    method: "PUT",
    headers: { "content-type": "image/png" },
    body: screenshot(90),
  });
  return (await reply.json()).evidence_id;
}

describe("evidence from behind a sign-in", () => {
  const ids = {};

  it("keeps what the agent said, and stores a test again when it is described for the first time", async () => {
    [ids.unsaid] = await record([{}]);
    [ids.signedIn] = await record([{ logged_in: true }]);
    assert.notEqual(ids.signedIn, ids.unsaid, "the answer is not lost to the line without one");
    assert.deepEqual(await record([{ logged_in: true }]), [ids.signedIn]);
    assert.equal((await record([{}]))[0], ids.unsaid);
    [ids.open] = await record([{ url: "https://example.com/pricing", steps: ["Opened the pricing page"], logged_in: false }]);
  });

  it("does the same for an uploaded screenshot", async () => {
    ids.shotUnsaid = await upload({});
    ids.shot = await upload({ logged_in: true });
    assert.notEqual(ids.shot, ids.shotUnsaid);
    assert.equal(await upload({ logged_in: true }), ids.shot);
  });

  it("tells whoever writes the report", async () => {
    const { value } = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "evidence", limit: 100 });
    const said = Object.fromEntries(value.evidence.map((e) => [e.id, e.logged_in]));
    assert.deepEqual(
      [said[ids.signedIn], said[ids.shot], said[ids.unsaid], said[ids.open], said[ids.shotUnsaid]],
      [true, true, undefined, undefined, undefined],
    );
  });

  it("takes yes or no for an answer, or none", () => {
    const problems = (extra) =>
      validateToolArguments("record_findings", {
        plan_id: planId,
        evidence: [{ ref: "t", kind: "observation", url: "https://example.com/app", steps: STEPS, ...extra }],
      }) ?? [];
    for (const extra of [{}, { logged_in: true }, { logged_in: false }]) assert.deepEqual(problems(extra), []);
    assert.deepEqual(problems({ logged_in: "yes" }).map(({ path }) => path), ["evidence[0].logged_in"]);
  });

  it("is labeled in the saved report and in its offline copy", async () => {
    await answerOpenQuestions(runtime, planId);
    const cited = [ids.signedIn, ids.shot, ids.open, ids.unsaid];
    const quoted = await call("record_findings", {
      plan_id: planId,
      evidence: [
        { ref: "q", kind: "quote", url: "https://example.com/app", quote: "Pro is $19 a month." },
        { ref: "q_in", kind: "quote", url: "https://example.com/app", quote: "Your plan: Pro", logged_in: true },
      ],
    });
    [ids.quote, ids.quoteIn] = quoted.value.evidence.map((e) => e.evidence_id);
    const words = `It works [${[...cited, ids.quote, ids.quoteIn].join(", ")}].`;
    const draft = {
      plan_id: planId,
      idempotency_key: "signed-in-evidence",
      language: "en",
      one_pager: {
        headline: "Labels for home bakers",
        why_it_grew: words,
        channels: words,
        revenue: words,
        time_to_build: words,
        main_risk: words,
      },
      chapters: [{ key: "overview", title: "Product", sections: [{ heading: "The workspace", body: `${words}\n\n[fig:past]` }] }],
      figures: [{ id: "past", kind: "screenshot", chapter: "overview", title: "Labels made so far", refs: [ids.shot] }],
    };
    const checked = await call("save_teardown_report", draft);
    assert.deepEqual(checked.value?.errors, [], JSON.stringify(checked));
    const saved = await call("save_teardown_report", {
      plan_id: planId,
      idempotency_key: draft.idempotency_key,
      draft_id: checked.value.draft_id,
    });
    assert.equal(saved.value?.status, "saved", JSON.stringify(saved));

    const { teardown } = await (await fetch(`${server.url}/api/teardowns/${saved.value.teardown_id}`)).json();
    const seen = Object.fromEntries(teardown.evidence.map((e) => [e.id, e.visibility]));
    assert.deepEqual(
      [seen[ids.signedIn], seen[ids.shot], seen[ids.open], seen[ids.unsaid], seen[ids.quote], seen[ids.quoteIn]],
      ["signed_in", "signed_in", "public", null, "public", "signed_in"],
    );

    const offline = await (await fetch(`${saved.value.url}/export`)).text();
    const trail = (id) => offline.split("<li ").find((item) => item.startsWith(`data-evidence="${id}"`));
    for (const id of [ids.signedIn, ids.shot, ids.quoteIn]) assert.match(trail(id), /<span>Signed-in screen<\/span>/, id);
    for (const id of [ids.open, ids.unsaid, ids.quote]) assert.doesNotMatch(trail(id), /Signed-in screen/, id);
  });
});
