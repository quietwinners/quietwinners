// What get_site_research gives whoever writes the report, on a self-hosted server: the evidence to
// quote from, and the data blocks a report can place.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

const SITE = "acme.example";
const BLOCKS = ["traffic-block", "seo-panel", "cluster-panel", "ads-panel", "product-panel"];

describe("what a report is written from", () => {
  let dir;
  let runtime;
  let call;
  let plan;

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-writing-"));
    runtime = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      env: { QUIETWINNERS_HOME: dir },
      dataFetcherOptions: { disableExternalApis: true },
      now: () => new Date("2026-12-01T08:00:00.000Z"),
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
    const offer = await call("plan_teardown", {
      site: SITE,
      mode: "find-a-direction",
      host_capabilities: { browser: false, subagents: false },
    });
    plan = await call("confirm_teardown_plan", { action: "confirm", plan_token: offer.plan_token });
  });

  after(async () => {
    runtime.close();
    await rm(dir, { recursive: true, force: true });
  });

  it("lists recorded evidence with the words and where they were read", async () => {
    await call("record_findings", {
      plan_id: plan.plan_id,
      card: "pricing",
      evidence: [
        { ref: "q1", kind: "quote", url: "https://acme.example/pricing", quote: "Starter is $19 a month." },
        { ref: "q2", kind: "quote", url: "https://forum.example/t/42", quote: "I would pay twice that." },
      ],
      findings: [
        {
          finding_id: "f-plans",
          question: "pricing.plans",
          level: "quick",
          status: "supported",
          claim_type: "verified",
          value: [{ plan: "Starter", price: 19, currency: "USD", period: "month" }],
          statement: "Starter is $19 a month.",
          evidence: ["q1", "q2"],
        },
      ],
    });
    const { evidence, next_cursor } = await call("get_site_research", { site: SITE, detail: "evidence" });
    assert.equal(next_cursor, undefined);
    assert.deepEqual(
      evidence.map(({ id, kind, quote, url }) => [id, kind, quote, url]),
      [
        ["e1", "quote", "Starter is $19 a month.", "https://acme.example/pricing"],
        ["e2", "quote", "I would pay twice that.", "https://forum.example/t/42"],
      ],
    );
    const behind = await call("get_site_research", { site: SITE, detail: "evidence", units: ["rivals"] });
    assert.deepEqual(behind.evidence, []);
  });

  it("takes the data blocks it lists, and no others", async () => {
    const none = { status: "empty", total: 0, active_total: 0, creatives: [] };
    const panels = {
      "ads-panel": { meta: none, google: none },
      "seo-panel": { organic_keywords: 358, organic_etv: 1200, top_keywords: [], serp: [] },
      "traffic-block": { month: "2026-10", trend: [{ month: "2026-10", visits: 900 }] },
    };
    for (const [block, data] of Object.entries(panels))
      await runtime.ports.siteResearch.savePanel(SITE, block, { data, refs: [] });

    const listed = (await call("get_site_research", { site: SITE })).available_blocks;
    assert.deepEqual(listed, [
      { block: "traffic-block", summary: "1 month of visits" },
      { block: "seo-panel", summary: "358 ranking keywords, estimated visits from search" },
    ]);

    const checked = await call("save_teardown_report", {
      plan_id: plan.plan_id,
      idempotency_key: "blocks-check-1",
      figures: BLOCKS.map((block) => ({
        id: block,
        kind: "data_block",
        block,
        chapter: "growth",
        title: block,
      })),
    });
    // One mistake, in all the figures that have nothing to draw
    const [refused, ...others] = checked.errors.filter(({ code }) => code === "NO_BLOCK_DATA");
    assert.deepEqual(others, []);
    const empty = BLOCKS.filter((block) => !listed.some((item) => item.block === block));
    const [first, ...rest] = empty.map((block) => `figures[${block}].block`);
    assert.equal(refused.path, first);
    assert.ok(refused.problem.endsWith(`(the same in ${rest.join(", ")})`), refused.problem);
  });
});
