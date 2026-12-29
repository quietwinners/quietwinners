// A price that goes up between the quote and the confirmation. Prices here are made up.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

import { createToolDispatcher, defaultRegistry, McpToolError, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";
import { nextStepProblems } from "./helpers.mjs";

const SITE = "acme.example";

it("starts nothing when the price went up, and sends the agent back for a new quote", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qw-quote-"));
  const runtime = createLocalRuntime({
    dbPath: join(dir, "qw.db"),
    env: { QUIETWINNERS_HOME: dir },
    dataFetcherOptions: { disableExternalApis: true },
    now: () => new Date("2026-12-24T09:00:00Z"),
  });
  try {
    const free = await runtime.ports.billing.priceList(defaultRegistry());
    let units = 100;
    const dispatch = createToolDispatcher({
      ...runtime.ports,
      dataFetcher: { precheck: async () => ({ verdict: "pass" }), collectAuto: async () => ({ items: [] }) },
      billing: Object.assign(Object.create(runtime.ports.billing), {
        priceList: async () => ({ ...free, data: { ...free.data, "search.overview": units } }),
        balanceUnits: async () => 100_000,
      }),
    });
    const quoteFor = () => dispatch("plan_teardown", { site: SITE, mode: "full", host_capabilities: { browser: false, subagents: true } });
    const confirm = (quote) => dispatch("confirm_teardown_plan", { action: "confirm", plan_token: quote.value.plan_token });

    const quote = await quoteFor();
    units = 250;
    const refused = await confirm(quote).catch((error) => error);
    assert.ok(refused instanceof McpToolError, JSON.stringify(refused));
    const { credits: quoted } = quote.value.quote;
    // Both prices and nothing to confirm with: the cap, the balance and the time are in the new quote
    assert.deepEqual([refused.code, refused.data], ["QUOTE_CHANGED", { quoted_credits: quoted, new_credits: quoted + 15 }]);
    assert.deepEqual(refused.next.map(({ hint, tool, args }) => ({ hint, tool, args })), [{ hint: "REPLAN", tool: "plan_teardown", args: { site: SITE } }]);
    assert.deepEqual(nextStepProblems(refused.next[0]), []);
    assert.equal(await runtime.siteResearch.findOpenPlan(SITE), null);

    const again = await quoteFor();
    assert.equal(again.value.quote.credits, refused.data.new_credits);
    const confirmed = await confirm(again);
    assert.equal(validateToolResult("confirm_teardown_plan", { ...confirmed.value, next: confirmed.next }), null);
    assert.equal(confirmed.value.status, "collecting");
  } finally {
    runtime.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
