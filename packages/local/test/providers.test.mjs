import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  handleMcpMessage,
  routeProviderFetch,
  validateToolResult,
} from "@quietwinners/core";
import {
  AhrefsProvider,
  AUTH_EXPIRED_MESSAGE,
  createLocalRuntime,
  detectPaymentProcessors,
  detectStack,
  FileProviderConfigStore,
  FirecrawlProvider,
  formatLocalStatus,
  FreePublicProvider,
  getSqliteUserVersion,
  LATEST_SCHEMA_VERSION,
  LocalDataFetcher,
  MAX_RETRY_AFTER_SECONDS,
  parseLlmsTxt,
  parseRetryAfterSeconds,
  ProvidersConfigError,
  QuietWinnersCloudProvider,
  redactSecretText,
  RemoteMcpClient,
  runSqliteMigrations,
  SemrushProvider,
  SimilarwebProvider,
  SQLITE_MIGRATIONS,
  SqliteSiteResearchStore,
  TavilyProvider,
  writeStoredConfig,
} from "../dist/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(HERE, "..", "dist", "cli.js");

function mcpJsonResponse(id, structuredContent) {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id,
      result: {
        structuredContent,
        content: [{ type: "text", text: JSON.stringify(structuredContent) }],
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function mcpErrorResponse(id, code, message, data) {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: {
                code,
                retryable: false,
                message,
                ...(data ? { data } : {}),
              },
            }),
          },
        ],
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

async function callChecked(dispatch, name, args) {
  const reply = await handleMcpMessage(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
    dispatch,
  );
  assert.equal(reply.status, 200);
  const res = reply.body.result;
  assert.equal(res.isError, undefined, `Unexpected error from ${name}: ${JSON.stringify(res)}`);
  const problems = validateToolResult(name, res.structuredContent);
  assert.equal(problems, null, `${name} outputSchema mismatch: ${JSON.stringify(problems)}`);
  return res.structuredContent;
}

async function callExpectError(dispatch, name, args) {
  const reply = await handleMcpMessage(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
    dispatch,
  );
  assert.equal(reply.status, 200);
  const res = reply.body.result;
  assert.equal(res.isError, true, `Expected error from ${name}`);
  return JSON.parse(res.content[0].text).error;
}

describe("SQLite PRAGMA user_version migrations and remote_tasks persistence", () => {
  it("upgrades an existing user_version=0 database to v1 without data loss and runs idempotently", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-sqlite-mig-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      // Seed a legacy pre-versioned SQLite DB (user_version = 0) with existing rows.
      const legacy = new DatabaseSync(dbPath);
      legacy.exec(`
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT INTO meta (key, value) VALUES ('billing_hmac_secret', 'legacy-secret-hex');
        CREATE TABLE projects (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          my_domain TEXT,
          pitch TEXT,
          stage TEXT,
          markets_json TEXT NOT NULL,
          languages_json TEXT NOT NULL,
          budget_tier TEXT,
          channels_json TEXT NOT NULL,
          exclusions_json TEXT NOT NULL,
          matrix_columns_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          base_version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          updated_via TEXT NOT NULL
        );
        INSERT INTO projects VALUES (
          'proj_legacy1', 'Legacy Project', 'legacy.example', 'Legacy pitch', 'launched',
          '["US"]', '["en"]', 'bootstrapped', '["seo"]', '{}', '[]', 'active', 1,
          '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'local_mcp'
        );
      `);
      assert.equal(getSqliteUserVersion(legacy), 0);
      legacy.close();

      // Open through SqliteSiteResearchStore: must migrate smoothly to v1.
      const store = new SqliteSiteResearchStore({ dbPath });
      try {
        assert.equal(store.getSchemaVersion(), LATEST_SCHEMA_VERSION);
        assert.equal(store.getOrCreateSecret("billing_hmac_secret"), "legacy-secret-hex");
        const proj = await store.getProjectById("proj_legacy1");
        assert.ok(proj);
        assert.equal(proj.name, "Legacy Project");

        // Verify remote_tasks table works immediately after upgrade.
        store.saveRemoteTask({
          taskId: "task_migrated_1",
          toolName: "query_site_data",
          host: "legacy.example",
          questions: ["traffic.visits"],
          status: "pending",
          retryAfterSeconds: 15,
          result: null,
          createdAt: "2026-12-11T10:00:00.000Z",
          updatedAt: "2026-12-11T10:00:00.000Z",
        });
        const loaded = store.getRemoteTask("task_migrated_1");
        assert.ok(loaded);
        assert.equal(loaded.status, "pending");
      } finally {
        store.close();
      }

      // Re-opening is idempotent and preserves both legacy rows and remote_tasks.
      const reopened = new SqliteSiteResearchStore({ dbPath });
      try {
        assert.equal(reopened.getSchemaVersion(), LATEST_SCHEMA_VERSION);
        assert.equal((await reopened.getProjectById("proj_legacy1"))?.name, "Legacy Project");
        assert.equal(reopened.getRemoteTask("task_migrated_1")?.host, "legacy.example");

        // Forward migration to a synthetic next version applies cleanly and rolls back on SQL failure.
        const nextVer = LATEST_SCHEMA_VERSION + 1;
        const brokenVer = LATEST_SCHEMA_VERSION + 2;
        const versionAfterNext = runSqliteMigrations(reopened.db, [
          ...SQLITE_MIGRATIONS,
          {
            version: nextVer,
            name: "test_forward_next",
            sql: "CREATE TABLE test_next_marker (id TEXT PRIMARY KEY);",
          },
        ]);
        assert.equal(versionAfterNext, nextVer);
        assert.equal(getSqliteUserVersion(reopened.db), nextVer);

        assert.throws(() =>
          runSqliteMigrations(reopened.db, [
            ...SQLITE_MIGRATIONS,
            {
              version: nextVer,
              name: "test_forward_next",
              sql: "CREATE TABLE test_next_marker (id TEXT PRIMARY KEY);",
            },
            {
              version: brokenVer,
              name: "broken_migration",
              sql: "THIS IS INVALID SQL;",
            },
          ]),
        );
        assert.equal(getSqliteUserVersion(reopened.db), nextVer);
      } finally {
        reopened.close();
      }

      // Opening a DB whose user_version is newer than supported throws a clear upgrade error.
      assert.throws(
        () => new SqliteSiteResearchStore({ dbPath }),
        /newer than supported version/,
      );
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Free public sources: llms.txt and payment processor fingerprints", () => {
  it("parses public /llms.txt, ignores HTML fallbacks, and detects payment processors", async () => {
    const html = `<!doctype html>
      <html>
        <head>
          <script src="https://js.stripe.com/v3/"></script>
          <script src="https://cdn.paddle.com/paddle/v2/paddle.js"></script>
          <script src="https://assets.lemonsqueezy.com/lemon.js"></script>
          <script src="https://www.paypal.com/sdk/js?client-id=demo"></script>
          <script src="https://js.chargebee.com/v2/chargebee.js"></script>
          <a href="https://polar.sh/checkout/demo">Checkout</a>
        </head>
        <body></body>
      </html>`;
    const processors = detectPaymentProcessors(html);
    assert.deepEqual(processors, [
      "Stripe",
      "Paddle",
      "Lemon Squeezy",
      "PayPal",
      "Chargebee",
      "Polar",
    ]);
    const stack = detectStack(new Headers(), html);
    assert.ok(stack.some((s) => s.category === "payments" && s.name === "Stripe"));
    assert.ok(stack.some((s) => s.category === "payments" && s.name === "Paddle"));
    assert.ok(stack.some((s) => s.category === "payments" && s.name === "Lemon Squeezy"));

    assert.equal(parseLlmsTxt("<!DOCTYPE html><html><body>404</body></html>", "https://a.example/llms.txt"), null);
    const parsedLlms = parseLlmsTxt(
      "# Acme Docs\n> Lightweight analytics for solo builders.\n\n- [Pricing](https://acme.example/pricing)\n- [API](https://acme.example/api)\n",
      "https://acme.example/llms.txt",
    );
    assert.ok(parsedLlms);
    assert.equal(parsedLlms.title, "Acme Docs");
    assert.equal(parsedLlms.summary, "Lightweight analytics for solo builders.");
    assert.deepEqual(parsedLlms.links, ["https://acme.example/pricing", "https://acme.example/api"]);

    // End-to-end free tier via query_site_data offline (zero keys).
    const srv = createServer((req, res) => {
      if (req.url === "/llms.txt") {
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
        res.end("# Acme Analytics\n> Zero-cookie web metrics.\n- [Guide](https://acme.example/guide)\n");
        return;
      }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(
        `<!doctype html><html><head><title>Acme Analytics</title><script src="https://cdn.paddle.com/paddle/v2/paddle.js"></script></head><body>Hello</body></html>`,
      );
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const baseUrl = `http://127.0.0.1:${srv.address().port}`;
    const runtime = createLocalRuntime({
      dbPath: ":memory:",
      token: null,
      fetchOptions: { allowPrivateHosts: true },
      dataFetcherOptions: {
        disableExternalApis: true,
        siteBaseUrl: () => baseUrl,
      },
    });
    try {
      const out = await callChecked(runtime.dispatch, "query_site_data", {
        host: "acme.example",
        questions: ["admission.identity", "stack.fingerprint"],
      });
      assert.equal(out.status, "done");
      assert.equal(out.provider, "free_public");
      assert.equal(out.charged_credits, 0);
      const idRes = out.results.find((r) => r.question === "admission.identity");
      assert.equal(idRes.status, "ok");
      assert.ok(String(idRes.value).includes("llms.txt: Zero-cookie web metrics."));
      const stackRes = out.results.find((r) => r.question === "stack.fingerprint");
      assert.equal(stackRes.status, "ok");
      assert.ok(stackRes.value.some((s) => s.category === "payments" && s.name === "Paddle"));
    } finally {
      runtime.close();
      await new Promise((r) => srv.close(() => r()));
    }
  });
});

describe("Resilient RemoteMcpClient and QuietWinnersCloudProvider", () => {
  it("parses Retry-After seconds and HTTP-date values accurately", () => {
    const fixedNow = new Date("2026-12-11T12:00:00.000Z");
    assert.equal(parseRetryAfterSeconds("12", fixedNow), 12);
    assert.equal(parseRetryAfterSeconds("0", fixedNow), 1);
    assert.equal(parseRetryAfterSeconds("Fri, 11 Dec 2026 12:00:30 GMT", fixedNow), 30);
    assert.equal(parseRetryAfterSeconds("not-a-date", fixedNow), null);
    assert.equal(parseRetryAfterSeconds(null, fixedNow), null);
  });

  it("handles sync cloud responses, persists normalized findings in SQLite, and never retries credit-spending failures", async () => {
    let calls = 0;
    const runtime = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-sync",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        calls += 1;
        const req = JSON.parse(String(init?.body ?? "{}"));
        assert.equal(req.params.name, "query_site_data");
        return mcpJsonResponse(req.id, {
          status: "done",
          host: "acme.example",
          provider: "quietwinners_cloud",
          charged_credits: 7,
          balance_credits: 93,
          results: [
            {
              question: "traffic.visits",
              status: "ok",
              charged_credits: 7,
              as_of: "2026-11-30",
              value: { low: 85000, high: null, unit: "visits_per_month", qualifier: "about" },
              summary: "About 85,000 monthly visits in 2026-11.",
              records: [{ month: "2026-11", visits: 85000 }],
            },
          ],
        });
      },
    });
    try {
      const out = await callChecked(runtime.dispatch, "query_site_data", {
        host: "acme.example",
        questions: ["traffic.visits"],
        max_credits: 15,
      });
      assert.equal(out.status, "done");
      assert.equal(out.provider, "quietwinners_cloud");
      assert.equal(out.charged_credits, 7);
      assert.equal(calls, 1);

      const storedFindings = await runtime.siteResearch.getFindings("acme.example");
      assert.equal(storedFindings.length, 1);
      assert.equal(storedFindings[0].question, "traffic.visits");
      assert.equal(storedFindings[0].source, "data_service");
      const storedEvidence = await runtime.siteResearch.getEvidence("acme.example");
      assert.equal(storedEvidence.length, 1);
      assert.equal(storedEvidence[0].line.source_name, "Quiet Winners Cloud");
    } finally {
      runtime.close();
    }

    // Non-idempotent credit-spending call encountering HTTP 500 must NOT auto-retry.
    let spendAttempts = 0;
    const client = new RemoteMcpClient({
      apiUrl: "https://mcp.quietwinners.test/mcp",
      token: "tok-sync",
      sleep: async () => {},
      fetchImpl: async () => {
        spendAttempts += 1;
        return new Response("Internal Server Error", { status: 500 });
      },
    });
    const failed = await client.callTool("query_site_data", {
      host: "acme.example",
      questions: ["traffic.visits"],
    });
    assert.equal(failed.type, "error");
    assert.equal(spendAttempts, 1, "Credit-spending call must never be blindly retried");
  });

  it("classifies HTTP 401 as AUTH_EXPIRED and HTTP 403 distinctly from transient 5xx without retrying", async () => {
    let calls401 = 0;
    const client401 = new RemoteMcpClient({
      apiUrl: "https://mcp.quietwinners.test/mcp",
      token: "tok-expired",
      sleep: async () => {},
      fetchImpl: async () => {
        calls401 += 1;
        return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
      },
    });
    const cloud401 = new QuietWinnersCloudProvider({ remote: client401 });
    const out401 = await cloud401.fetch({ host: "acme.example", questions: ["traffic.visits"] });
    assert.equal(out401.status, "error");
    assert.equal(out401.code, "AUTH_EXPIRED");
    assert.equal(out401.retryable, false);
    assert.equal(out401.message, AUTH_EXPIRED_MESSAGE);
    assert.equal(calls401, 1);

    // 401 during get_task_result polling must also not retry.
    const poll401 = await client401.callTool("get_task_result", { task_id: "task_x" });
    assert.equal(poll401.type, "error");
    assert.equal(poll401.data?.auth_error, "AUTH_EXPIRED");
    assert.equal(poll401.message, AUTH_EXPIRED_MESSAGE);
    assert.equal(calls401, 2);

    // 403 returns distinct non-retryable INSUFFICIENT_SCOPE.
    let calls403 = 0;
    const client403 = new RemoteMcpClient({
      apiUrl: "https://mcp.quietwinners.test/mcp",
      token: "tok-readonly",
      sleep: async () => {},
      fetchImpl: async () => {
        calls403 += 1;
        return new Response("Forbidden", { status: 403 });
      },
    });
    const out403 = await client403.callTool("get_task_result", { task_id: "task_x" });
    assert.equal(out403.type, "error");
    assert.equal(out403.code, "INSUFFICIENT_SCOPE");
    assert.equal(out403.data?.auth_error, "AUTH_FORBIDDEN");
    assert.equal(calls403, 1);
  });

  it("polls slow tasks respecting retry_after_seconds, applies exponential backoff and Retry-After on transient poll errors, and resumes across restarts within 24h", async () => {
    const sleeps = [];
    const fixedNow = new Date("2026-12-11T10:00:00.000Z");
    let step = 0;

    const runtime = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-poll",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      now: () => fixedNow,
      remoteSleep: async (ms) => {
        sleeps.push(ms);
      },
      remoteBaseRetryDelayMs: 500,
      remoteMaxPollRetries: 3,
      remoteMaxPollDurationMs: 120_000,
      remoteFetchImpl: async (_url, init) => {
        const req = JSON.parse(String(init?.body ?? "{}"));
        step += 1;
        if (step === 1) {
          assert.equal(req.params.name, "query_site_data");
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_slow_1",
            retry_after_seconds: 15,
            eta_seconds: 45,
          });
        }
        assert.equal(req.params.name, "get_task_result");
        assert.equal(req.params.arguments.task_id, "task_slow_1");
        if (step === 2) {
          // Transient 503 -> exponential backoff 500ms
          return new Response("Service Unavailable", { status: 503 });
        }
        if (step === 3) {
          // HTTP 429 with Retry-After -> 7s
          return new Response("Too Many Requests", {
            status: 429,
            headers: { "retry-after": "7" },
          });
        }
        if (step === 4) {
          // Still pending, server says retry in 10s
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_slow_1",
            retry_after_seconds: 10,
          });
        }
        // Final poll completes!
        return mcpJsonResponse(req.id, {
          status: "done",
          task_id: "task_slow_1",
          tool: "query_site_data",
          result: {
            host: "slowsite.example",
            charged_credits: 3,
            results: [
              {
                question: "traffic.visits",
                status: "ok",
                charged_credits: 3,
                as_of: "2026-11-30",
                value: { low: 140000, high: null, unit: "visits_per_month" },
                summary: "About 140,000 monthly visits.",
              },
            ],
          },
        });
      },
    });

    try {
      const out = await callChecked(runtime.dispatch, "query_site_data", {
        host: "slowsite.example",
        questions: ["traffic.visits"],
      });
      assert.equal(out.status, "done");
      assert.equal(out.results[0].status, "ok");
      assert.deepEqual(sleeps, [15_000, 500, 7_000, 10_000]);

      const storedTask = runtime.siteResearch.getRemoteTask("task_slow_1");
      assert.ok(storedTask);
      assert.equal(storedTask.status, "done");
      assert.equal(storedTask.host, "slowsite.example");
    } finally {
      runtime.close();
    }

    // Test cross-restart 24h resume using a real on-disk SQLite file.
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-resume-24h-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      // Process 1: initiates slow task and returns pending without blocking (waitForCompletion: false).
      let proc1Calls = 0;
      const rt1 = createLocalRuntime({
        dbPath,
        token: "tok-resume",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        now: () => new Date("2026-12-11T08:00:00.000Z"),
        remoteWaitForCompletion: false,
        remoteFetchImpl: async (_url, init) => {
          proc1Calls += 1;
          const req = JSON.parse(String(init?.body ?? "{}"));
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_restart_abc",
            retry_after_seconds: 15,
          });
        },
      });
      try {
        const pendingOut = await callChecked(rt1.dispatch, "query_site_data", {
          host: "resume.example",
          questions: ["traffic.visits", "traffic.channels"],
        });
        assert.equal(pendingOut.status, "pending");
        assert.equal(pendingOut.task_id, "task_restart_abc");
        assert.equal(proc1Calls, 1);
      } finally {
        rt1.close();
      }

      // Process 2 (6 hours later, within 24h window): re-invokes query_site_data for same host+questions.
      // Must resume get_task_result directly WITHOUT re-sending query_site_data!
      const proc2ToolsCalled = [];
      const rt2 = createLocalRuntime({
        dbPath,
        token: "tok-resume",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        now: () => new Date("2026-12-11T14:00:00.000Z"),
        remoteSleep: async () => {},
        remoteFetchImpl: async (_url, init) => {
          const req = JSON.parse(String(init?.body ?? "{}"));
          proc2ToolsCalled.push(req.params.name);
          assert.equal(req.params.name, "get_task_result");
          assert.equal(req.params.arguments.task_id, "task_restart_abc");
          return mcpJsonResponse(req.id, {
            status: "done",
            task_id: "task_restart_abc",
            tool: "query_site_data",
            result: {
              host: "resume.example",
              charged_credits: 12,
              results: [
                { question: "traffic.visits", status: "ok", charged_credits: 7, as_of: "2026-11-30", value: { low: 50000 } },
                { question: "traffic.channels", status: "ok", charged_credits: 5, as_of: "2026-11-30", value: [{ channel: "Direct", share: 0.6 }] },
              ],
            },
          });
        },
      });
      try {
        const resumedOut = await callChecked(rt2.dispatch, "query_site_data", {
          host: "resume.example",
          questions: ["traffic.channels", "traffic.visits"], // reversed order still matches canonical key!
        });
        assert.equal(resumedOut.status, "done");
        assert.deepEqual(proc2ToolsCalled, ["get_task_result"]);
        assert.equal(rt2.siteResearch.getRemoteTask("task_restart_abc")?.status, "done");

        // Process 3 (>24 hours later): a stale pending task is marked expired instead of resumed.
        rt2.siteResearch.saveRemoteTask({
          taskId: "task_stale_old",
          toolName: "query_site_data",
          host: "old.example",
          questions: ["traffic.visits"],
          status: "pending",
          retryAfterSeconds: 15,
          result: null,
          createdAt: "2026-12-09T00:00:00.000Z",
          updatedAt: "2026-12-09T00:00:00.000Z",
        });
        const expiredRes = await rt2.remote.resumeRemoteTask("task_stale_old");
        assert.equal(expiredRes.type, "error");
        assert.equal(expiredRes.code, "TASK_NOT_FOUND");
        assert.equal(rt2.siteResearch.getRemoteTask("task_stale_old")?.status, "expired");

        // Direct get_task_result on a completed persisted task returns cached result without calling remote.
        const callsBeforeCached = proc2ToolsCalled.length;
        const cachedTaskOut = await callChecked(rt2.dispatch, "get_task_result", {
          task_id: "task_restart_abc",
        });
        assert.equal(cachedTaskOut.status, "done");
        assert.equal(cachedTaskOut.task_id, "task_restart_abc");
        assert.equal(proc2ToolsCalled.length, callsBeforeCached);
      } finally {
        rt2.close();
      }

      // Timeout budget exhaustion during slow polling keeps task pending in SQLite for later resume.
      const rtBudget = createLocalRuntime({
        dbPath,
        token: "tok-budget",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        now: () => new Date("2026-12-11T15:00:00.000Z"),
        remoteSleep: async () => {},
        remoteMaxPollDurationMs: 10_000,
        remoteFetchImpl: async (_url, init) => {
          const req = JSON.parse(String(init?.body ?? "{}"));
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_budget_pending",
            retry_after_seconds: 15,
          });
        },
      });
      try {
        const pendingBudgetOut = await callChecked(rtBudget.dispatch, "query_site_data", {
          host: "budget-slow.example",
          questions: ["traffic.visits"],
        });
        assert.equal(pendingBudgetOut.status, "pending");
        assert.equal(pendingBudgetOut.task_id, "task_budget_pending");
        assert.equal(rtBudget.siteResearch.getRemoteTask("task_budget_pending")?.status, "pending");
      } finally {
        rtBudget.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Optional BYOK official API adapters (offline official-doc fixtures)", () => {
  const fixedNow = () => new Date("2026-12-11T12:00:00.000Z");

  // Helper verifying standard 401 / 429 Retry-After / 500 / malformed error behavior on any BYOK adapter.
  async function assertStandardByokErrorHandling(makeProvider, question) {
    // 401 Unauthorized
    const p401 = makeProvider(async () => new Response("Unauthorized", { status: 401 }));
    const r401 = await p401.fetch({ host: "example.com", questions: [question] });
    assert.equal(r401.status, "error");
    assert.equal(r401.code, "AUTH_INVALID");
    assert.equal(r401.retryable, false);

    // 429 with numeric Retry-After
    const p429Sec = makeProvider(
      async () => new Response("Rate limit", { status: 429, headers: { "retry-after": "18" } }),
    );
    const r429Sec = await p429Sec.fetch({ host: "example.com", questions: [question] });
    assert.equal(r429Sec.status, "error");
    assert.equal(r429Sec.code, "RATE_LIMITED");
    assert.equal(r429Sec.retryable, true);
    assert.equal(r429Sec.retryAfterSeconds, 18);

    // 429 with HTTP-date Retry-After
    const p429Date = makeProvider(
      async () =>
        new Response("Rate limit", {
          status: 429,
          headers: { "retry-after": "Fri, 11 Dec 2026 12:01:00 GMT" },
        }),
    );
    const r429Date = await p429Date.fetch({ host: "example.com", questions: [question] });
    assert.equal(r429Date.status, "error");
    assert.equal(r429Date.code, "RATE_LIMITED");
    assert.equal(r429Date.retryAfterSeconds, 60);

    // 500 Server Error
    const p500 = makeProvider(async () => new Response("Internal error", { status: 500 }));
    const r500 = await p500.fetch({ host: "example.com", questions: [question] });
    assert.equal(r500.status, "error");
    assert.equal(r500.code, "UPSTREAM_ERROR");
    assert.equal(r500.retryable, true);

    // Malformed payload
    const pBad = makeProvider(async () => new Response("not-valid-payload", { status: 200 }));
    const rBad = await pBad.fetch({ host: "example.com", questions: [question] });
    assert.equal(rBad.status, "error");
    assert.equal(rBad.code, "MALFORMED_RESPONSE");
    assert.equal(rBad.retryable, false);
  }

  it("SimilarwebProvider parses official API docs fixtures for visits, channels, and geo plus error cases", async () => {
    // Official API docs fixture modeled on https://docs.similarweb.com/ (captured 2026-12-11):
    // - GET /v1/website/{domain}/total-traffic-and-engagement/visits
    // - GET /v1/website/{domain}/traffic-sources/overview-share
    // - GET /v4/website/{domain}/geo/traffic-by-country
    const visitsFixture = {
      meta: {
        request: { granularity: "Monthly", country: "world", start_date: "2026-09", end_date: "2026-11" },
        status: "Success",
        last_updated: "2026-12-05",
      },
      visits: [
        { date: "2026-09-01", visits: 110452.0 },
        { date: "2026-10-01", visits: 124800.0 },
        { date: "2026-11-01", visits: 152300.0 },
      ],
    };
    const channelsFixture = {
      meta: { status: "Success", last_updated: "2026-12-05" },
      overview: [
        { domain: "acme.example", source_type: "Direct", share: 0.5512, visits: 83948.0 },
        { domain: "acme.example", source_type: "Organic Search", share: 0.3145, visits: 47898.0 },
        { domain: "acme.example", source_type: "Social", share: 0.1343, visits: 20454.0 },
      ],
    };
    const geoFixture = {
      meta: { status: "Success", last_updated: "2026-12-05" },
      records: [
        { country: 840, country_code: "us", country_name: "United States", traffic_share: 0.621, visits: 94578 },
        { country: 826, country_code: "gb", country_name: "United Kingdom", traffic_share: 0.142, visits: 21626 },
      ],
    };

    const provider = new SimilarwebProvider({
      apiKey: "test-similarweb-key",
      now: fixedNow,
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes("/total-traffic-and-engagement/visits")) {
          return new Response(JSON.stringify(visitsFixture), { status: 200 });
        }
        if (u.includes("/traffic-sources/overview-share")) {
          return new Response(JSON.stringify(channelsFixture), { status: 200 });
        }
        if (u.includes("/geo/traffic-by-country")) {
          return new Response(JSON.stringify(geoFixture), { status: 200 });
        }
        return new Response("Not found", { status: 404 });
      },
    });

    const out = await provider.fetch({
      host: "acme.example",
      questions: ["traffic.visits", "traffic.channels", "traffic.geo_device", "traffic.rivals"],
      params: { host: "rival.example" },
    });
    assert.equal(out.status, "done");
    assert.equal(out.providerId, "similarweb");
    assert.equal(out.results[0].value.low, 152300);
    assert.equal(out.results[0].asOf, "2026-12-05");
    assert.equal(out.results[1].value[0].channel, "Direct");
    assert.equal(out.results[1].value[0].share, 0.5512);
    assert.equal(out.results[2].value[0].kind, "country");
    assert.equal(out.results[2].value[0].name, "United States");
    assert.equal(out.results[3].question, "traffic.rivals");
    assert.equal(out.results[3].value.low, 152300);

    // Network errors that echo URL query parameters must redact api_key.
    const leakKey = "secret-sw-query-key-999";
    const netErrProvider = new SimilarwebProvider({
      apiKey: leakKey,
      now: fixedNow,
      fetchImpl: async (url) => {
        throw new Error(`connect ECONNREFUSED ${String(url)}`);
      },
    });
    const netErr = await netErrProvider.fetch({ host: "acme.example", questions: ["traffic.visits"] });
    assert.equal(netErr.status, "error");
    assert.equal(netErr.code, "NETWORK_ERROR");
    assert.equal(netErr.message.includes(leakKey), false);
    assert.ok(netErr.message.includes("[REDACTED]"));

    await assertStandardByokErrorHandling(
      (fetchImpl) => new SimilarwebProvider({ apiKey: "test-similarweb-key", now: fixedNow, fetchImpl }),
      "traffic.visits",
    );
  });

  it("AhrefsProvider parses official API v3 docs fixtures for overview, backlinks, and rankings plus error cases", async () => {
    // Official API docs fixture modeled on https://docs.ahrefs.com/ (captured 2026-12-11):
    // - GET /v3/site-explorer/metrics
    // - GET /v3/site-explorer/organic-keywords
    // - GET /v3/site-explorer/refdomains
    const metricsFixture = {
      metrics: {
        org_traffic: 48200,
        org_cost: 92000,
        org_keywords: 3420,
        org_keywords_1_3: 215,
      },
    };
    const organicKeywordsFixture = {
      organic_keywords: [
        {
          keyword: "privacy web analytics",
          position: 2,
          volume: 14000,
          traffic: 4900,
          url: "https://acme.example/privacy-analytics",
        },
        {
          keyword: "acme analytics",
          position: 1,
          volume: 3200,
          traffic: 2100,
          url: "https://acme.example/",
        },
      ],
    };
    const refdomainsFixture = {
      refdomains: [
        { domain: "techcrunch.com", domain_rating: 93.5, links_to_target: 4, traffic_domain: 4200000 },
        { domain: "smashingmagazine.com", domain_rating: 89.2, links_to_target: 2, traffic_domain: 910000 },
      ],
    };

    const provider = new AhrefsProvider({
      apiKey: "test-ahrefs-key",
      now: fixedNow,
      fetchImpl: async (url, init) => {
        assert.equal(init?.headers?.authorization, "Bearer test-ahrefs-key");
        const u = String(url);
        if (u.includes("/v3/site-explorer/metrics")) {
          return new Response(JSON.stringify(metricsFixture), { status: 200 });
        }
        if (u.includes("/v3/site-explorer/organic-keywords")) {
          return new Response(JSON.stringify(organicKeywordsFixture), { status: 200 });
        }
        if (u.includes("/v3/site-explorer/refdomains")) {
          return new Response(JSON.stringify(refdomainsFixture), { status: 200 });
        }
        return new Response("Not found", { status: 404 });
      },
    });

    const out = await provider.fetch({
      host: "acme.example",
      questions: ["search.overview", "search.backlinks", "search.rankings"],
      params: { keyword: "privacy", country: "us", language: "en" },
    });
    assert.equal(out.status, "done");
    assert.equal(out.results[0].value.length, 2);
    assert.equal(out.results[0].value[1].branded, true);
    assert.equal(out.results[1].value[0].source, "techcrunch.com");
    assert.equal(out.results[2].value.length, 1);
    assert.equal(out.results[2].value[0].keyword, "privacy web analytics");
    assert.equal(out.results[2].value[0].position, 2);

    await assertStandardByokErrorHandling(
      (fetchImpl) => new AhrefsProvider({ apiKey: "test-ahrefs-key", now: fixedNow, fetchImpl }),
      "search.backlinks",
    );
  });

  it("SemrushProvider parses official CSV docs fixtures and Semrush text error codes plus HTTP errors", async () => {
    // Official API docs fixture modeled on https://developer.semrush.com/ (captured 2026-12-11):
    // - type=domain_rank (semicolon-delimited CSV)
    // - type=domain_organic (semicolon-delimited CSV: Ph;Po;Nq;Ur)
    // - type=phrase_this (semicolon-delimited CSV: Ph;Nq;Cp;Co;Nr)
    const domainRankCsv =
      "Database;Domain;Rank;Organic Keywords;Organic Traffic;Organic Cost;Adwords Keywords;Adwords Traffic;Adwords Cost\n" +
      "us;acme.example;18420;4250;61200;84500;12;340;1200\n";
    const domainOrganicCsv =
      "Ph;Po;Nq;Ur\n" +
      "cookie free analytics;3;8100;https://acme.example/cookie-free\n" +
      "acme metrics;1;1900;https://acme.example/\n";
    const phraseCsv = "Ph;Nq;Cp;Co;Nr\ncookie free analytics;8100;4.25;0.41;1250000\n";

    const provider = new SemrushProvider({
      apiKey: "test-semrush-key",
      now: fixedNow,
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes("type=domain_rank")) return new Response(domainRankCsv, { status: 200 });
        if (u.includes("type=domain_organic")) return new Response(domainOrganicCsv, { status: 200 });
        if (u.includes("type=phrase_this")) return new Response(phraseCsv, { status: 200 });
        return new Response("ERROR 50 :: NOTHING FOUND", { status: 200 });
      },
    });

    const out = await provider.fetch({
      host: "acme.example",
      questions: ["search.overview", "search.rankings", "demand_terms.volume"],
      params: { keyword: "cookie free analytics", country: "us", language: "en" },
    });
    assert.equal(out.status, "done");
    assert.equal(out.results[0].status, "ok");
    assert.equal(out.results[0].value[0].keyword, "cookie free analytics");
    assert.equal(out.results[0].value[1].branded, true);
    assert.equal(out.results[1].value[0].position, 3);
    assert.equal(out.results[2].value[0].volume, 8100);

    // Semrush plain-text ERROR 50 -> not_found; ERROR 120 -> AUTH_INVALID.
    const notFoundP = new SemrushProvider({
      apiKey: "test-semrush-key",
      now: fixedNow,
      fetchImpl: async () => new Response("ERROR 50 :: NOTHING FOUND", { status: 200 }),
    });
    const nfOut = await notFoundP.fetch({ host: "tiny.example", questions: ["search.overview"] });
    assert.equal(nfOut.status, "done");
    assert.equal(nfOut.results[0].status, "not_found");

    const badKeyP = new SemrushProvider({
      apiKey: "test-semrush-key",
      now: fixedNow,
      fetchImpl: async () => new Response("ERROR 120 :: WRONG KEY - ID PAIR", { status: 200 }),
    });
    const bkOut = await badKeyP.fetch({ host: "acme.example", questions: ["search.overview"] });
    assert.equal(bkOut.status, "error");
    assert.equal(bkOut.code, "AUTH_INVALID");

    await assertStandardByokErrorHandling(
      (fetchImpl) => new SemrushProvider({ apiKey: "test-semrush-key", now: fixedNow, fetchImpl }),
      "search.overview",
    );
  });

  it("FirecrawlProvider parses official /v1/scrape docs fixture plus error cases", async () => {
    // Official API docs fixture modeled on https://docs.firecrawl.dev/ (captured 2026-12-11):
    // - POST /v1/scrape -> { success: true, data: { markdown, metadata } }
    const scrapeFixture = {
      success: true,
      data: {
        markdown: "# Pricing\n\nStarter: $19/month up to 100k pageviews.\nPro: $49/month up to 1M pageviews.",
        metadata: {
          title: "Pricing | Acme Analytics",
          description: "Simple transparent pricing.",
          language: "en",
          sourceURL: "https://acme.example/pricing",
          statusCode: 200,
          error: null,
        },
      },
    };

    const provider = new FirecrawlProvider({
      apiKey: "test-firecrawl-key",
      now: fixedNow,
      fetchImpl: async (url, init) => {
        assert.equal(String(url), "https://api.firecrawl.dev/v1/scrape");
        assert.equal(init?.headers?.authorization, "Bearer test-firecrawl-key");
        const body = JSON.parse(String(init?.body ?? "{}"));
        assert.equal(body.url, "https://acme.example/pricing");
        return new Response(JSON.stringify(scrapeFixture), { status: 200 });
      },
    });

    const out = await provider.fetch({
      host: "acme.example",
      questions: ["pricing.plans"],
    });
    assert.equal(out.status, "done");
    assert.equal(out.results[0].status, "ok");
    assert.ok(out.results[0].value.markdown.includes("Starter: $19/month"));
    assert.equal(out.results[0].value.url, "https://acme.example/pricing");

    await assertStandardByokErrorHandling(
      (fetchImpl) => new FirecrawlProvider({ apiKey: "test-firecrawl-key", now: fixedNow, fetchImpl }),
      "pricing.plans",
    );
  });

  it("TavilyProvider parses official POST /search docs fixture plus error cases", async () => {
    // Official API docs fixture modeled on https://docs.tavily.com/ (captured 2026-12-11):
    // - POST /search -> { query, results: [{ title, url, content, score, published_date }] }
    const searchFixture = {
      query: 'site:reddit.com "acme.example"',
      answer: null,
      images: [],
      results: [
        {
          title: "Switched to Acme Analytics from GA4 - r/SaaS",
          url: "https://www.reddit.com/r/SaaS/comments/abc123/switched_to_acme/",
          content: "Zero cookie banner needed and loads in 1KB.",
          score: 0.89,
          raw_content: null,
          published_date: "Tue, 08 Dec 2026 14:30:00 GMT",
        },
      ],
      response_time: "1.12",
    };

    const provider = new TavilyProvider({
      apiKey: "test-tavily-key",
      now: fixedNow,
      fetchImpl: async (url, init) => {
        assert.equal(String(url), "https://api.tavily.com/search");
        assert.equal(init?.headers?.authorization, "Bearer test-tavily-key");
        const body = JSON.parse(String(init?.body ?? "{}"));
        assert.ok(body.query.includes("site:reddit.com"));
        return new Response(JSON.stringify(searchFixture), { status: 200 });
      },
    });

    const out = await provider.fetch({
      host: "acme.example",
      questions: ["social.mentions"],
      params: { platform: "reddit", query: '"acme.example"' },
    });
    assert.equal(out.status, "done");
    assert.equal(out.results[0].status, "ok");
    assert.equal(out.results[0].value[0].platform, "reddit");
    assert.equal(out.results[0].value[0].date, "2026-12-08");
    assert.ok(out.results[0].value[0].text.includes("Zero cookie banner"));

    await assertStandardByokErrorHandling(
      (fetchImpl) => new TavilyProvider({ apiKey: "test-tavily-key", now: fixedNow, fetchImpl }),
      "social.mentions",
    );
  });
});

describe("4-tier routing, strict no-silent-fallback, per-question overrides, and custom tier", () => {
  it("never silently falls through from a failing configured Cloud provider to a configured BYOK provider", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-no-fallback-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const store = new FileProviderConfigStore(providersPath);
      await store.write({
        version: 1,
        cloud: { enabled: true },
        byok: {
          similarweb: { enabled: true, apiKey: "test-sw-backup-key" },
        },
        questionOverrides: {},
      });

      let cloudCalls = 0;
      let byokCalls = 0;
      const runtime = createLocalRuntime({
        dbPath: ":memory:",
        providersConfigPath: providersPath,
        token: "tok-cloud",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        remoteFetchImpl: async (_url, init) => {
          cloudCalls += 1;
          const req = JSON.parse(String(init?.body ?? "{}"));
          return mcpErrorResponse(req.id, "INSUFFICIENT_CREDITS", "Not enough credits.");
        },
        byokFetchImpl: async () => {
          byokCalls += 1;
          return new Response("should not be called", { status: 200 });
        },
      });
      try {
        const err = await callExpectError(runtime.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(err.code, "INSUFFICIENT_CREDITS");
        assert.equal(cloudCalls, 1);
        assert.equal(byokCalls, 0, "Must never silently fall through to spend on BYOK after Cloud error");
      } finally {
        runtime.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("supports per-question BYOK override and enforces no-silent-fallback back to Cloud on BYOK failure", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-override-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const store = new FileProviderConfigStore(providersPath);
      await store.write({
        version: 1,
        cloud: { enabled: true },
        byok: {
          similarweb: { enabled: true, apiKey: "test-sw-key" },
        },
        questionOverrides: {
          "traffic.visits": "similarweb",
        },
      });

      let cloudCalls = 0;
      let swCalls = 0;
      const runtime = createLocalRuntime({
        dbPath: ":memory:",
        providersConfigPath: providersPath,
        token: "tok-cloud",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        remoteFetchImpl: async (_url, init) => {
          cloudCalls += 1;
          const req = JSON.parse(String(init?.body ?? "{}"));
          return mcpJsonResponse(req.id, {
            status: "done",
            host: "acme.example",
            charged_credits: 5,
            results: [
              {
                question: "traffic.channels",
                status: "ok",
                charged_credits: 5,
                as_of: "2026-11-30",
                value: [{ channel: "Organic Search", share: 0.72 }],
              },
            ],
          });
        },
        byokFetchImpl: async () => {
          swCalls += 1;
          return new Response(
            JSON.stringify({
              meta: { status: "Success", last_updated: "2026-12-05" },
              visits: [{ date: "2026-11-01", visits: 99000 }],
            }),
            { status: 200 },
          );
        },
      });

      try {
        // Mixed batch: traffic.visits -> Similarweb override, traffic.channels -> Cloud default.
        const out = await callChecked(runtime.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["traffic.visits", "traffic.channels"],
        });
        assert.equal(out.status, "done");
        assert.equal(swCalls, 1);
        assert.equal(cloudCalls, 1);
        assert.equal(out.results[0].question, "traffic.visits");
        assert.equal(out.results[0].value.low, 99000);
        assert.equal(out.results[1].question, "traffic.channels");
        assert.equal(out.results[1].value[0].channel, "Organic Search");

        // Verify SQLite findings and evidence keep exact per-question provenance with zero overwrites or duplicates.
        const storedFindings = await runtime.siteResearch.getFindings("acme.example");
        assert.equal(storedFindings.length, 2);
        const visitsFinding = storedFindings.find((f) => f.question === "traffic.visits");
        const channelsFinding = storedFindings.find((f) => f.question === "traffic.channels");
        assert.ok(visitsFinding);
        assert.ok(channelsFinding);
        assert.equal(visitsFinding.source, "local");
        assert.equal(visitsFinding.extra?.provider, "similarweb");
        assert.equal(channelsFinding.source, "data_service");
        assert.equal(channelsFinding.extra?.provider, "quietwinners_cloud");

        const storedEvidence = await runtime.siteResearch.getEvidence("acme.example");
        assert.equal(storedEvidence.length, 2);
        const evByNo = new Map(storedEvidence.map((e) => [e.no, e]));
        assert.equal(evByNo.get(visitsFinding.evidenceNos[0])?.line.source_name, "similarweb");
        assert.equal(evByNo.get(channelsFinding.evidenceNos[0])?.line.source_name, "Quiet Winners Cloud");
      } finally {
        runtime.close();
      }

      // If overridden BYOK fails with 429, Cloud must NOT be called silently.
      let cloudCallsOnFail = 0;
      const failRuntime = createLocalRuntime({
        dbPath: ":memory:",
        providersConfigPath: providersPath,
        token: "tok-cloud",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        remoteFetchImpl: async () => {
          cloudCallsOnFail += 1;
          return new Response("should not be called", { status: 200 });
        },
        byokFetchImpl: async () =>
          new Response("rate limited", { status: 429, headers: { "retry-after": "30" } }),
      });
      try {
        const err = await callExpectError(failRuntime.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(err.code, "RATE_LIMITED");
        assert.equal(err.data.retry_after_seconds, 30);
        assert.equal(cloudCallsOnFail, 0);
      } finally {
        failRuntime.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("falls through only on unconfigured tiers and supports Tier 4 custom provider registration", async () => {
    const runtime = createLocalRuntime({
      dbPath: ":memory:",
      token: null,
      env: {},
    });
    try {
      // Without Cloud, BYOK, or custom provider -> clear unconfigured guidance.
      const uncfgErr = await callExpectError(runtime.dispatch, "query_site_data", {
        host: "acme.example",
        questions: ["ads.libraries"],
      });
      assert.equal(uncfgErr.code, "SERVICE_UNAVAILABLE");
      assert.ok(uncfgErr.message.includes("quietwinners login"));

      // Register Tier 4 custom provider -> unconfigured Cloud & BYOK fall through to custom tier.
      runtime.registerProvider({
        id: "my_custom_ads",
        tier: "custom",
        displayName: "Custom Ads Plugin",
        supportsQuestion: (q) => q === "ads.libraries",
        isConfigured: () => true,
        async fetch(req) {
          return {
            status: "done",
            providerId: "my_custom_ads",
            tier: "custom",
            chargedCredits: 0,
            results: [
              {
                question: "ads.libraries",
                status: "ok",
                chargedCredits: 0,
                asOf: "2026-12-11",
                value: [{ library: "meta", active_ads: 14 }],
                summary: `Found 14 active ads for ${req.host} via Custom Ads Plugin.`,
              },
            ],
          };
        },
      });

      const out = await callChecked(runtime.dispatch, "query_site_data", {
        host: "acme.example",
        questions: ["ads.libraries"],
      });
      assert.equal(out.status, "done");
      assert.equal(out.provider, "my_custom_ads");
      assert.equal(out.results[0].value[0].active_ads, 14);
    } finally {
      runtime.close();
    }

    // Direct routeProviderFetch check: unconfigured Cloud skips to configured BYOK.
    const sw = new SimilarwebProvider({
      apiKey: "test-sw-key",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            meta: { status: "Success", last_updated: "2026-12-05" },
            visits: [{ date: "2026-11-01", visits: 42000 }],
          }),
          { status: 200 },
        ),
    });
    const uncfgCloud = new QuietWinnersCloudProvider({
      remote: new RemoteMcpClient({ apiUrl: "https://mcp.quietwinners.test/mcp", token: null }),
    });
    const routed = await routeProviderFetch(
      { host: "acme.example", questions: ["traffic.visits"] },
      [uncfgCloud, sw],
    );
    assert.equal(routed.status, "done");
    assert.equal(routed.providerId, "similarweb");
  });
});

describe("ProviderConfigStore permissions and CLI status secret redaction", () => {
  it("writes providers.json with 0600 permissions, validates schema, and never leaks secrets in status output", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-status-redact-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const configPath = join(tmpDir, "config.json");
    const providersPath = join(tmpDir, "providers.json");

    const secrets = {
      cloudToken: "secret-cloud-token-alpha-987654",
      similarwebKey: "secret-similarweb-key-beta-111222",
      ahrefsKey: "secret-ahrefs-key-gamma-333444",
      semrushKey: "secret-semrush-key-delta-555666",
      firecrawlKey: "secret-firecrawl-key-epsilon-777888",
      tavilyKey: "secret-tavily-key-zeta-999000",
    };

    try {
      writeStoredConfig({ token: secrets.cloudToken, apiUrl: "https://mcp.quietwinners.test/mcp" }, configPath);
      const store = new FileProviderConfigStore(providersPath);
      await store.write({
        version: 1,
        cloud: { enabled: true },
        byok: {
          similarweb: { enabled: true, apiKey: secrets.similarwebKey },
          ahrefs: { enabled: false, apiKey: secrets.ahrefsKey },
          firecrawl: { enabled: true, apiKey: secrets.firecrawlKey },
        },
        questionOverrides: {
          "pricing.plans": "firecrawl",
          "traffic.visits": "similarweb",
        },
      });

      if (process.platform !== "win32") {
        assert.equal(statSync(providersPath).mode & 0o777, 0o600);
      }

      // Invalid config is rejected before writing.
      await assert.rejects(
        () => store.write({ version: 2 }),
        /Invalid providers configuration/,
      );

      // Run real CLI `quietwinners status` with both file-stored and env-supplied keys.
      const stdout = execFileSync(process.execPath, [CLI_PATH, "status", "--db", dbPath], {
        encoding: "utf8",
        env: {
          ...process.env,
          QUIETWINNERS_HOME: tmpDir,
          QUIETWINNERS_TOKEN: secrets.cloudToken,
          SEMRUSH_API_KEY: secrets.semrushKey,
          TAVILY_API_KEY: secrets.tavilyKey,
          SIMILARWEB_API_KEY: "",
          AHREFS_API_KEY: "",
          FIRECRAWL_API_KEY: "",
        },
      });

      assert.ok(stdout.includes(`schema v${LATEST_SCHEMA_VERSION}`));
      assert.ok(stdout.includes("Quiet Winners Cloud: connected"));
      assert.ok(stdout.includes("similarweb: configured (providers.json)"));
      assert.ok(stdout.includes("ahrefs: disabled"));
      assert.ok(stdout.includes("semrush: configured (env SEMRUSH_API_KEY)"));
      assert.ok(stdout.includes("firecrawl: configured (providers.json)"));
      assert.ok(stdout.includes("tavily: configured (env TAVILY_API_KEY)"));
      assert.ok(stdout.includes("pricing.plans -> firecrawl"));
      assert.ok(stdout.includes("traffic.visits -> similarweb"));

      for (const [label, secretValue] of Object.entries(secrets)) {
        assert.equal(
          stdout.includes(secretValue),
          false,
          `CLI status output leaked secret ${label}!`,
        );
      }

      // Direct unit check on formatLocalStatus as well.
      const cfg = await store.read();
      const formatted = formatLocalStatus({
        config: {
          dataDir: tmpDir,
          dbPath,
          playbooksDir: join(tmpDir, "playbooks"),
          configPath,
          providersConfigPath: providersPath,
          apiUrl: "https://mcp.quietwinners.test/mcp",
          token: secrets.cloudToken,
          viewerOrigin: null,
        },
        schemaVersion: 1,
        sitesCount: 2,
        teardownsCount: 1,
        cloudConnected: true,
        providersConfig: cfg,
        env: { TAVILY_API_KEY: secrets.tavilyKey },
      });
      for (const secretValue of Object.values(secrets)) {
        assert.equal(formatted.includes(secretValue), false);
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Security, Retry-After bounds, params resume, and strict config regressions", () => {
  it("matches remote_tasks by canonical params_json across restarts and ignores non-matching params", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-params-resume-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      const rt1 = createLocalRuntime({
        dbPath,
        token: "tok-prm",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        now: () => new Date("2026-12-11T08:00:00.000Z"),
        remoteWaitForCompletion: false,
        remoteFetchImpl: async (_url, init) => {
          const req = JSON.parse(String(init?.body ?? "{}"));
          assert.equal(req.params.name, "query_site_data");
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_params_alpha",
            retry_after_seconds: 15,
          });
        },
      });
      try {
        const pending = await callChecked(rt1.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["search.rankings"],
          params: { keyword: "analytics", country: "US" },
        });
        assert.equal(pending.status, "pending");
        assert.equal(pending.task_id, "task_params_alpha");
        assert.deepEqual(rt1.siteResearch.getRemoteTask("task_params_alpha")?.params, {
          country: "US",
          keyword: "analytics",
        });

        // Atomic updateRemoteTask preserves unspecified fields.
        rt1.siteResearch.updateRemoteTask("task_params_alpha", {
          status: "pending",
          updatedAt: "2026-12-11T08:01:00.000Z",
        });
        assert.equal(rt1.siteResearch.getRemoteTask("task_params_alpha")?.retryAfterSeconds, 15);
      } finally {
        rt1.close();
      }

      // Process 2: different params and omitted params must NOT resume task_params_alpha.
      const rt2Calls = [];
      const rt2 = createLocalRuntime({
        dbPath,
        token: "tok-prm",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        now: () => new Date("2026-12-11T10:00:00.000Z"),
        remoteSleep: async () => {},
        remoteFetchImpl: async (_url, init) => {
          const req = JSON.parse(String(init?.body ?? "{}"));
          rt2Calls.push({ tool: req.params.name, args: req.params.arguments });
          if (req.params.name === "query_site_data") {
            return mcpJsonResponse(req.id, {
              status: "done",
              host: "acme.example",
              charged_credits: 1,
              results: [
                {
                  question: "search.rankings",
                  status: "ok",
                  charged_credits: 1,
                  as_of: "2026-12-11",
                  value: [{ keyword: "other", position: 5 }],
                },
              ],
            });
          }
          assert.equal(req.params.name, "get_task_result");
          assert.equal(req.params.arguments.task_id, "task_params_alpha");
          return mcpJsonResponse(req.id, {
            status: "done",
            task_id: "task_params_alpha",
            tool: "query_site_data",
            result: {
              host: "acme.example",
              charged_credits: 1,
              results: [
                {
                  question: "search.rankings",
                  status: "ok",
                  charged_credits: 1,
                  as_of: "2026-12-11",
                  value: [{ keyword: "analytics", position: 2 }],
                },
              ],
            },
          });
        },
      });
      try {
        // Different params -> fresh query_site_data call.
        await callChecked(rt2.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["search.rankings"],
          params: { keyword: "metrics", country: "US" },
        });
        assert.equal(rt2Calls[0].tool, "query_site_data");

        // Omitted params -> fresh query_site_data call.
        await callChecked(rt2.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["search.rankings"],
        });
        assert.equal(rt2Calls[1].tool, "query_site_data");

        // Matching params with reversed key order -> resumes task_params_alpha via get_task_result!
        const resumed = await callChecked(rt2.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["search.rankings"],
          params: { country: "US", keyword: "analytics" },
        });
        assert.equal(resumed.status, "done");
        assert.equal(rt2Calls[2].tool, "get_task_result");
        assert.equal(rt2Calls[2].args.task_id, "task_params_alpha");
      } finally {
        rt2.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("caps Retry-After, rejects negative values before Date.parse, and aborts 429 retries above ceiling immediately", async () => {
    const fixedNow = new Date("2026-12-11T12:00:00.000Z");
    assert.equal(parseRetryAfterSeconds("-5", fixedNow), null);
    assert.equal(parseRetryAfterSeconds("-120", fixedNow), null);
    assert.equal(parseRetryAfterSeconds("1e9", fixedNow), null);
    assert.equal(parseRetryAfterSeconds("999999999", fixedNow), MAX_RETRY_AFTER_SECONDS);
    assert.equal(
      parseRetryAfterSeconds("Tue, 11 Dec 2035 12:00:00 GMT", fixedNow),
      MAX_RETRY_AFTER_SECONDS,
    );

    // 429 with huge numeric Retry-After during polling must return RATE_LIMITED immediately without sleeping.
    for (const headerVal of ["999999999", "Tue, 11 Dec 2035 12:00:00 GMT"]) {
      const sleeps = [];
      let attempts = 0;
      const client = new RemoteMcpClient({
        apiUrl: "https://mcp.quietwinners.test/mcp",
        token: "tok-cap",
        now: () => fixedNow,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
        maxPollDurationMs: 600_000,
        fetchImpl: async () => {
          attempts += 1;
          return new Response("Too Many Requests", {
            status: 429,
            headers: { "retry-after": headerVal },
          });
        },
      });
      const out = await client.callTool("get_task_result", { task_id: "task_rl" });
      assert.equal(out.type, "error");
      assert.equal(out.code, "RATE_LIMITED");
      assert.equal(attempts, 1, `Must not hammer server for Retry-After: ${headerVal}`);
      assert.deepEqual(sleeps, [], `Must not sleep for excessive Retry-After: ${headerVal}`);
    }
  });

  it("blocks path traversal in Similarweb params.host, SSRF URLs in Firecrawl params.url, and invalid hosts across all BYOK adapters", async () => {
    let fetchCalled = 0;
    const guardFetch = async () => {
      fetchCalled += 1;
      return new Response("should not be called", { status: 200 });
    };

    const sw = new SimilarwebProvider({ apiKey: "sw-k", fetchImpl: guardFetch });
    for (const badHost of ["..", ".", "localhost", "app.local", "127.0.0.1", "[::1]", "a.com?x=1", "u@a.com"]) {
      const res = await sw.fetch({
        host: "acme.example",
        questions: ["traffic.rivals"],
        params: { host: badHost },
      });
      assert.equal(res.status, "error", `Expected Similarweb to reject params.host="${badHost}"`);
      assert.equal(res.code, "INVALID_ARGUMENTS");
    }

    const fc = new FirecrawlProvider({ apiKey: "fc-k", fetchImpl: guardFetch });
    for (const badUrl of [
      "http://169.254.169.254/latest/meta-data/",
      "http://127.0.0.1:3478/",
      "http://localhost:3478/mcp",
      "http://service.internal/secret",
      "http://user:pass@acme.example/",
      "file:///etc/passwd",
    ]) {
      const res = await fc.fetch({
        host: "acme.example",
        questions: ["pricing.plans"],
        params: { url: badUrl },
      });
      assert.equal(res.status, "error", `Expected Firecrawl to reject params.url="${badUrl}"`);
      assert.equal(res.code, "INVALID_ARGUMENTS");
    }

    // All 5 BYOK adapters reject invalid request.host before making any HTTP call.
    const adapters = [
      [sw, "traffic.visits"],
      [new AhrefsProvider({ apiKey: "ah-k", fetchImpl: guardFetch }), "search.backlinks"],
      [new SemrushProvider({ apiKey: "sr-k", fetchImpl: guardFetch }), "search.overview"],
      [fc, "pricing.plans"],
      [new TavilyProvider({ apiKey: "tv-k", fetchImpl: guardFetch }), "social.mentions"],
    ];
    for (const [adapter, question] of adapters) {
      const badRes = await adapter.fetch({ host: "../etc/passwd", questions: [question] });
      assert.equal(badRes.status, "error");
      assert.equal(badRes.code, "INVALID_ARGUMENTS");
    }
    assert.equal(fetchCalled, 0, "Invalid hosts/URLs must be rejected before issuing HTTP requests");
  });

  it("redacts both raw and URL-encoded API keys echoed in BYOK upstream error responses", async () => {
    const rawKey = "byok+key/with=special&chars";
    const encodedKey = encodeURIComponent(rawKey);
    const cleaned = redactSecretText(
      `Upstream failed for key ${rawKey} and encoded ${encodedKey} at ?apikey=other999`,
      rawKey,
    );
    assert.equal(cleaned.includes(rawKey), false);
    assert.equal(cleaned.includes(encodedKey), false);
    assert.equal(cleaned.includes("other999"), false);

    // Upstream error echoes across all 5 BYOK adapters.
    const sw = new SimilarwebProvider({
      apiKey: rawKey,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ meta: { status: "Error", error_message: `Bad key ${rawKey} (${encodedKey})` } }),
          { status: 200 },
        ),
    });
    const swErr = await sw.fetch({ host: "acme.example", questions: ["traffic.visits"] });
    assert.equal(swErr.status, "error");
    assert.equal(swErr.message.includes(rawKey), false);
    assert.equal(swErr.message.includes(encodedKey), false);

    const ahrefs = new AhrefsProvider({
      apiKey: rawKey,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: `Invalid token ${rawKey} / ${encodedKey}` }), { status: 200 }),
    });
    const ahrefsErr = await ahrefs.fetch({ host: "acme.example", questions: ["search.backlinks"] });
    assert.equal(ahrefsErr.status, "error");
    assert.equal(ahrefsErr.message.includes(rawKey), false);
    assert.equal(ahrefsErr.message.includes(encodedKey), false);

    const semrush = new SemrushProvider({
      apiKey: rawKey,
      fetchImpl: async () =>
        new Response(`ERROR 120 :: WRONG KEY ${rawKey} ${encodedKey}`, { status: 200 }),
    });
    const srErr = await semrush.fetch({ host: "acme.example", questions: ["search.overview"] });
    assert.equal(srErr.status, "error");
    assert.equal(srErr.message.includes(rawKey), false);
    assert.equal(srErr.message.includes(encodedKey), false);

    const firecrawl = new FirecrawlProvider({
      apiKey: rawKey,
      fetchImpl: async () =>
        new Response(JSON.stringify({ success: false, error: `Denied for ${rawKey} (${encodedKey})` }), {
          status: 200,
        }),
    });
    const fcErr = await firecrawl.fetch({ host: "acme.example", questions: ["pricing.plans"] });
    assert.equal(fcErr.status, "error");
    assert.equal(fcErr.message.includes(rawKey), false);
    assert.equal(fcErr.message.includes(encodedKey), false);

    const tavily = new TavilyProvider({
      apiKey: rawKey,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: `Rejected ${rawKey} (${encodedKey})` }), { status: 200 }),
    });
    const tvErr = await tavily.fetch({ host: "acme.example", questions: ["social.mentions"] });
    assert.equal(tvErr.status, "error");
    assert.equal(tvErr.message.includes(rawKey), false);
    assert.equal(tvErr.message.includes(encodedKey), false);
  });

  it("handles direct get_task_result 24h expiry, cached failed tasks, and SQLite persistence on completion", async () => {
    let remoteCalls = 0;
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-gtr",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      now: () => new Date("2026-12-11T12:00:00.000Z"),
      remoteFetchImpl: async (_url, init) => {
        remoteCalls += 1;
        const req = JSON.parse(String(init?.body ?? "{}"));
        assert.equal(req.params.name, "get_task_result");
        return mcpJsonResponse(req.id, {
          status: "done",
          task_id: "task_direct_done",
          tool: "query_site_data",
          result: {
            host: "direct.example",
            charged_credits: 2,
            results: [
              {
                question: "traffic.rivals",
                status: "ok",
                charged_credits: 2,
                as_of: "2026-12-11",
                value: { low: 32000, high: null, unit: "visits_per_month" },
                summary: "Rival visits 32,000/mo.",
              },
            ],
          },
        });
      },
    });
    try {
      // 1. Persisted pending task older than 24h expires locally without calling remote.
      rt.siteResearch.saveRemoteTask({
        taskId: "task_old_25h",
        toolName: "query_site_data",
        host: "direct.example",
        questions: ["traffic.visits"],
        status: "pending",
        retryAfterSeconds: 15,
        result: null,
        createdAt: "2026-12-10T10:00:00.000Z",
        updatedAt: "2026-12-10T10:00:00.000Z",
      });
      const expErr = await callExpectError(rt.dispatch, "get_task_result", {
        task_id: "task_old_25h",
      });
      assert.equal(expErr.code, "TASK_NOT_FOUND");
      assert.equal(rt.siteResearch.getRemoteTask("task_old_25h")?.status, "expired");
      assert.equal(remoteCalls, 0);

      // 2. Persisted failed task returns contract-valid failed status without re-polling remote.
      rt.siteResearch.saveRemoteTask({
        taskId: "task_cached_fail",
        toolName: "query_site_data",
        host: "direct.example",
        questions: ["traffic.visits"],
        status: "failed",
        retryAfterSeconds: 15,
        result: { code: "SOURCE_UNAVAILABLE", retryable: true, message: "Upstream timed out." },
        createdAt: "2026-12-11T11:00:00.000Z",
        updatedAt: "2026-12-11T11:05:00.000Z",
      });
      const failedOut = await callChecked(rt.dispatch, "get_task_result", {
        task_id: "task_cached_fail",
      });
      assert.equal(failedOut.status, "failed");
      assert.equal(failedOut.error.code, "SOURCE_UNAVAILABLE");
      assert.equal(remoteCalls, 0);

      // 3. Direct get_task_result completing a pending query_site_data task persists findings into SQLite.
      rt.siteResearch.saveRemoteTask({
        taskId: "task_direct_done",
        toolName: "query_site_data",
        host: "direct.example",
        questions: ["traffic.rivals"],
        params: { host: "rival-a.example" },
        status: "pending",
        retryAfterSeconds: 15,
        result: null,
        createdAt: "2026-12-11T11:30:00.000Z",
        updatedAt: "2026-12-11T11:30:00.000Z",
      });
      const doneOut = await callChecked(rt.dispatch, "get_task_result", {
        task_id: "task_direct_done",
      });
      assert.equal(doneOut.status, "done");
      assert.equal(remoteCalls, 1);
      const findings = await rt.siteResearch.getFindings("direct.example");
      assert.equal(findings.length, 1);
      assert.equal(findings[0].question, "traffic.rivals");
      assert.equal(findings[0].param, "rival-a.example");
      assert.match(findings[0].findingId, /^d-traffic-rivals-[a-f0-9]{12}$/);
    } finally {
      rt.close();
    }
  });

  it("does not shadow paid social.company_accounts in FreePublicProvider and isolates parameterized findingIds", async () => {
    const freeProvider = new FreePublicProvider(new LocalDataFetcher({ disableExternalApis: true }));
    assert.equal(freeProvider.supportsQuestion("social.company_accounts"), false);
    assert.equal(freeProvider.supportsQuestion("admission.alive"), true);

    const cloudCalls = [];
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-soc",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const req = JSON.parse(String(init?.body ?? "{}"));
        cloudCalls.push(req.params.arguments);
        const q = req.params.arguments.questions[0];
        if (q === "social.company_accounts") {
          return mcpJsonResponse(req.id, {
            status: "done",
            host: "acme.example",
            charged_credits: 1,
            results: [
              {
                question: "social.company_accounts",
                status: "ok",
                charged_credits: 1,
                as_of: "2026-12-11",
                value: [{ platform: "x", url: "https://x.com/acme", followers: 18400 }],
                summary: "X account has 18,400 followers.",
              },
            ],
          });
        }
        const rivalHost = req.params.arguments.params?.host ?? "unknown.example";
        return mcpJsonResponse(req.id, {
          status: "done",
          host: "acme.example",
          charged_credits: 1,
          results: [
            {
              question: "traffic.rivals",
              status: "ok",
              charged_credits: 1,
              as_of: "2026-12-11",
              value: { low: rivalHost === "rival-a.example" ? 10000 : 25000, unit: "visits_per_month" },
              summary: `Traffic for ${rivalHost}.`,
            },
          ],
        });
      },
    });
    try {
      // social.company_accounts routes to Cloud instead of FreePublicProvider.
      const socOut = await callChecked(rt.dispatch, "query_site_data", {
        host: "acme.example",
        questions: ["social.company_accounts"],
      });
      assert.equal(socOut.provider, "quietwinners_cloud");
      assert.equal(socOut.results[0].value[0].followers, 18400);

      // Two parameterized traffic.rivals queries produce two distinct valid findings without overwriting each other.
      await callChecked(rt.dispatch, "query_site_data", {
        host: "acme.example",
        questions: ["traffic.rivals"],
        params: { host: "rival-a.example" },
      });
      await callChecked(rt.dispatch, "query_site_data", {
        host: "acme.example",
        questions: ["traffic.rivals"],
        params: { host: "rival-b.example" },
      });

      const validRivals = (await rt.siteResearch.getFindings("acme.example")).filter(
        (f) => f.question === "traffic.rivals" && f.state === "valid",
      );
      assert.equal(validRivals.length, 2);
      assert.notEqual(validRivals[0].findingId, validRivals[1].findingId);
      assert.deepEqual(
        validRivals.map((f) => f.param).sort(),
        ["rival-a.example", "rival-b.example"],
      );
    } finally {
      rt.close();
    }
  });

  it("raises a strict error on malformed or schema-invalid providers.json instead of silently falling back to defaults", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-corrupt-cfg-"));
    const providersPath = join(tmpDir, "providers.json");
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      for (const badContent of ["{not-valid-json", JSON.stringify({ version: 99, cloud: { enabled: false } })]) {
        writeFileSync(providersPath, badContent, "utf8");
        const store = new FileProviderConfigStore(providersPath);
        await assert.rejects(() => store.read(), (err) => err instanceof ProvidersConfigError);

        let cloudCalled = 0;
        const rt = createLocalRuntime({
          dbPath: ":memory:",
          providersConfigPath: providersPath,
          token: "tok-cfg",
          apiUrl: "https://mcp.quietwinners.test/mcp",
          remoteFetchImpl: async () => {
            cloudCalled += 1;
            return new Response("should not be called", { status: 200 });
          },
        });
        try {
          const err = await callExpectError(rt.dispatch, "query_site_data", {
            host: "acme.example",
            questions: ["traffic.visits"],
          });
          assert.equal(err.code, "INVALID_ARGUMENTS");
          assert.equal(cloudCalled, 0, "Corrupt providers.json must never silently re-enable Cloud");
        } finally {
          rt.close();
        }

        // CLI status must also exit non-zero instead of silently reporting default Cloud config.
        assert.throws(
          () =>
            execFileSync(process.execPath, [CLI_PATH, "status", "--db", dbPath], {
              encoding: "utf8",
              stdio: ["ignore", "pipe", "pipe"],
              env: {
                ...process.env,
                QUIETWINNERS_HOME: tmpDir,
                QUIETWINNERS_PROVIDERS_CONFIG: providersPath,
              },
            }),
          (err) => err.status === 1 && String(err.stderr).includes("providers configuration"),
        );
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("never falls back to Cloud on explicit BYOK override missing key, typo ID, or unsupported question and rejects invalid overrides on save", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-override-strict-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const store = new FileProviderConfigStore(providersPath);

      // Saving unsupported or typo questionOverrides is rejected immediately.
      await assert.rejects(
        () =>
          store.write({
            version: 1,
            cloud: { enabled: true },
            questionOverrides: { "traffic.visits": "ahrefs" },
          }),
        /does not support question "traffic\.visits"/,
      );
      await assert.rejects(
        () =>
          store.write({
            version: 1,
            cloud: { enabled: true },
            questionOverrides: { "traffic.visits": "similar_web" },
          }),
        /unknown provider "similar_web"/,
      );

      // Even if hand-edited on disk, none of missing key / typo / unsupported override may call Cloud.
      const cases = [
        {
          label: "missing key",
          config: { version: 1, cloud: { enabled: true }, byok: {}, questionOverrides: { "traffic.visits": "similarweb" } },
          expectedCode: "SERVICE_UNAVAILABLE",
          expectedMatch: /SIMILARWEB_API_KEY|not configured/i,
        },
        {
          label: "typo provider ID",
          config: { version: 1, cloud: { enabled: true }, questionOverrides: { "traffic.visits": "similar_web" } },
          expectedCode: "INVALID_ARGUMENTS",
          expectedMatch: /similar_web/,
        },
        {
          label: "unsupported question override",
          config: {
            version: 1,
            cloud: { enabled: true },
            byok: { ahrefs: { enabled: true, apiKey: "ahrefs-key" } },
            questionOverrides: { "traffic.visits": "ahrefs" },
          },
          expectedCode: "INVALID_ARGUMENTS",
          expectedMatch: /does not support/,
        },
      ];

      for (const tc of cases) {
        writeFileSync(providersPath, `${JSON.stringify(tc.config, null, 2)}\n`, "utf8");
        let cloudCalls = 0;
        const rt = createLocalRuntime({
          dbPath: ":memory:",
          providersConfigPath: providersPath,
          token: "tok-cloud-must-not-call",
          apiUrl: "https://mcp.quietwinners.test/mcp",
          env: {},
          remoteFetchImpl: async () => {
            cloudCalls += 1;
            return new Response("should never call cloud", { status: 200 });
          },
        });
        try {
          const err = await callExpectError(rt.dispatch, "query_site_data", {
            host: "acme.example",
            questions: ["traffic.visits"],
          });
          assert.equal(err.code, tc.expectedCode, `Case "${tc.label}" expected ${tc.expectedCode}`);
          assert.match(err.message, tc.expectedMatch, `Case "${tc.label}" message mismatch`);
          assert.equal(cloudCalls, 0, `Case "${tc.label}" must NEVER call Cloud`);
        } finally {
          rt.close();
        }
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("persists succeeded BYOK groups immediately even when a cloud group fails or returns pending", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-partial-persist-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const store = new FileProviderConfigStore(providersPath);
      await store.write({
        version: 1,
        cloud: { enabled: true },
        byok: {
          similarweb: { enabled: true, apiKey: "sw-persist-key" },
        },
        questionOverrides: {
          "traffic.visits": "similarweb",
        },
      });

      // Scenario A: Similarweb BYOK succeeds while Cloud fails with INSUFFICIENT_CREDITS.
      let swCalls = 0;
      const rtFail = createLocalRuntime({
        dbPath: ":memory:",
        providersConfigPath: providersPath,
        token: "tok-cloud-low",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        env: {},
        remoteFetchImpl: async (_url, init) => {
          const req = JSON.parse(String(init?.body ?? "{}"));
          return mcpErrorResponse(req.id, "INSUFFICIENT_CREDITS", "Not enough credits.");
        },
        byokFetchImpl: async () => {
          swCalls += 1;
          return new Response(
            JSON.stringify({
              meta: { status: "Success", last_updated: "2026-12-05" },
              visits: [{ date: "2026-11-01", visits: 77000 }],
            }),
            { status: 200 },
          );
        },
      });
      try {
        const out = await callChecked(rtFail.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["traffic.visits", "search.overview"],
        });
        assert.equal(swCalls, 1);
        assert.equal(out.status, "done");
        assert.ok(out.notices?.some((n) => n.code === "PARTIAL_FAILURE"));
        const visitsRes = out.results.find((r) => r.question === "traffic.visits");
        const searchRes = out.results.find((r) => r.question === "search.overview");
        assert.equal(visitsRes?.status, "ok");
        assert.equal(visitsRes?.value?.low, 77000);
        assert.equal(searchRes?.status, "failed");
        assert.equal(searchRes?.error_code, "SOURCE_UNAVAILABLE");
        assert.match(searchRes?.summary ?? "", /INSUFFICIENT_CREDITS/);

        // Succeeded BYOK answer MUST already be persisted in SQLite!
        const storedFindings = await rtFail.siteResearch.getFindings("acme.example");
        assert.equal(storedFindings.length, 1);
        assert.equal(storedFindings[0].question, "traffic.visits");
        assert.equal(storedFindings[0].extra?.provider, "similarweb");
      } finally {
        rtFail.close();
      }

      // Scenario B: Cloud is listed first and returns pending, yet BYOK group STILL executes and persists!
      let swCallsPending = 0;
      const rtPending = createLocalRuntime({
        dbPath: ":memory:",
        providersConfigPath: providersPath,
        token: "tok-cloud-slow",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        env: {},
        remoteWaitForCompletion: false,
        remoteFetchImpl: async (_url, init) => {
          const req = JSON.parse(String(init?.body ?? "{}"));
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_mixed_pending_1",
            retry_after_seconds: 15,
          });
        },
        byokFetchImpl: async () => {
          swCallsPending += 1;
          return new Response(
            JSON.stringify({
              meta: { status: "Success", last_updated: "2026-12-05" },
              visits: [{ date: "2026-11-01", visits: 88000 }],
            }),
            { status: 200 },
          );
        },
      });
      try {
        const out = await callChecked(rtPending.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["search.overview", "traffic.visits"],
        });
        assert.equal(swCallsPending, 1, "BYOK group must still execute when cloud group returns pending");
        assert.equal(out.status, "pending");
        assert.equal(out.task_id, "task_mixed_pending_1");
        assert.deepEqual(out.progress, { done: 1, total: 2 });

        const storedFindings = await rtPending.siteResearch.getFindings("acme.example");
        assert.equal(storedFindings.length, 1);
        assert.equal(storedFindings[0].question, "traffic.visits");
        assert.equal(storedFindings[0].value?.low, 88000);
      } finally {
        rtPending.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("validates BYOK official hostnames, rejects non-loopback http endpoints, restricts Firecrawl params.url to same host, and never leaks secrets on malformed JSON", async () => {
    let fetchCalls = 0;
    const guardFetch = async () => {
      fetchCalls += 1;
      return new Response("should not be called", { status: 200 });
    };

    // 1. All 5 BYOK adapters reject arbitrary third-party hosts and unapproved loopback baseUrls with 0 HTTP calls.
    const badBaseAdapters = [
      [new SimilarwebProvider({ apiKey: "k", baseUrl: "https://evil.example", fetchImpl: guardFetch }), "traffic.visits"],
      [new SimilarwebProvider({ apiKey: "k", baseUrl: "http://127.0.0.1:9999", fetchImpl: guardFetch }), "traffic.visits"],
      [new AhrefsProvider({ apiKey: "k", baseUrl: "https://evil.example", fetchImpl: guardFetch }), "search.backlinks"],
      [new SemrushProvider({ apiKey: "k", baseUrl: "https://evil.example", fetchImpl: guardFetch }), "search.overview"],
      [new FirecrawlProvider({ apiKey: "k", baseUrl: "https://evil.example", fetchImpl: guardFetch }), "pricing.plans"],
      [new TavilyProvider({ apiKey: "k", baseUrl: "https://evil.example", fetchImpl: guardFetch }), "social.mentions"],
    ];
    for (const [adapter, question] of badBaseAdapters) {
      const res = await adapter.fetch({ host: "acme.example", questions: [question] });
      assert.equal(res.status, "error");
      assert.equal(res.code, "INVALID_ARGUMENTS");
    }

    // 2. RemoteMcpClient rejects non-loopback http:// before sending Bearer token.
    const insecureClient = new RemoteMcpClient({
      apiUrl: "http://mcp.quietwinners.example/mcp",
      token: "secret-pat-do-not-send",
      fetchImpl: guardFetch,
    });
    const insecureRes = await insecureClient.callTool("get_account_credits", {});
    assert.equal(insecureRes.type, "error");
    assert.equal(insecureRes.code, "INVALID_ARGUMENTS");

    // 3. Firecrawl restricts params.url to same host or subdomain of request.host.
    const fc = new FirecrawlProvider({ apiKey: "fc-key", fetchImpl: guardFetch });
    for (const crossHostUrl of [
      "https://other.example/pricing",
      "https://evilacme.example/pricing",
      "https://acme.example.attacker.org/pricing",
    ]) {
      const res = await fc.fetch({
        host: "acme.example",
        questions: ["pricing.plans"],
        params: { url: crossHostUrl },
      });
      assert.equal(res.status, "error", `Expected Firecrawl to reject cross-host ${crossHostUrl}`);
      assert.equal(res.code, "INVALID_ARGUMENTS");
    }
    assert.equal(fetchCalls, 0);

    // Same host (including www.) and subdomains are allowed by Firecrawl.
    let fcAllowedCalls = 0;
    const fcAllowed = new FirecrawlProvider({
      apiKey: "fc-key",
      fetchImpl: async () => {
        fcAllowedCalls += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: { markdown: "# Plans\nPro $29/mo", metadata: { sourceURL: "https://billing.acme.example/plans" } },
          }),
          { status: 200 },
        );
      },
    });
    const sameSubRes = await fcAllowed.fetch({
      host: "acme.example",
      questions: ["pricing.plans"],
      params: { url: "https://billing.acme.example/plans" },
    });
    assert.equal(sameSubRes.status, "done");
    assert.equal(fcAllowedCalls, 1);

    // 4. Malformed providers.json reports only line/column and NEVER leaks secret characters.
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-json-noleak-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const secretVal = "SW_SECRET_DO_NOT_LEAK_987654";
      writeFileSync(
        providersPath,
        `{\n  "version": 1,\n  "byok": {\n    "similarweb": {\n      "enabled": true,\n      "apiKey": ${secretVal}\n    }\n  }\n}\n`,
        "utf8",
      );
      const store = new FileProviderConfigStore(providersPath);
      await assert.rejects(
        () => store.read(),
        (err) => {
          assert.ok(err instanceof ProvidersConfigError);
          assert.match(err.message, /line 6, column \d+/);
          assert.equal(err.message.includes("SW_SECRET"), false, `Leaked secret fragment: ${err.message}`);
          return true;
        },
      );

      const rt = createLocalRuntime({ dbPath: ":memory:", providersConfigPath: providersPath });
      try {
        const mcpErr = await callExpectError(rt.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(mcpErr.code, "INVALID_ARGUMENTS");
        assert.match(mcpErr.message, /line 6, column \d+/);
        assert.equal(mcpErr.message.includes("SW_SECRET"), false);
      } finally {
        rt.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("rejects unsupported free_public and quietwinners_cloud questionOverrides on save while accepting valid builtin overrides", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-builtin-overrides-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const store = new FileProviderConfigStore(providersPath);

      await assert.rejects(
        () =>
          store.write({
            version: 1,
            cloud: { enabled: true },
            questionOverrides: { "traffic.visits": "free_public" },
          }),
        (err) => {
          assert.ok(err instanceof ProvidersConfigError);
          assert.match(err.message, /free_public.*does not support/);
          return true;
        },
      );

      await assert.rejects(
        () =>
          store.write({
            version: 1,
            cloud: { enabled: true },
            questionOverrides: { "pricing.plans": "quietwinners_cloud" },
          }),
        (err) => {
          assert.ok(err instanceof ProvidersConfigError);
          assert.match(err.message, /quietwinners_cloud.*does not support/);
          return true;
        },
      );

      await store.write({
        version: 1,
        cloud: { enabled: true },
        questionOverrides: {
          "admission.alive": "free_public",
          "traffic.visits": "quietwinners_cloud",
        },
      });
      const saved = await store.read();
      assert.deepEqual(saved.questionOverrides, {
        "admission.alive": "free_public",
        "traffic.visits": "quietwinners_cloud",
      });
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("surfaces PARTIAL_FAILURE and guidance on pending multi-provider queries and prefers local remoteTask.host on get_task_result persistence", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-pending-partial-host-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const store = new FileProviderConfigStore(providersPath);
      await store.write({
        version: 1,
        cloud: { enabled: true },
        byok: {
          similarweb: { enabled: true, apiKey: "sw-bad-auth-key" },
        },
        questionOverrides: {
          "traffic.visits": "similarweb",
        },
      });

      const rt = createLocalRuntime({
        dbPath: ":memory:",
        providersConfigPath: providersPath,
        token: "tok-cloud-mixed",
        apiUrl: "https://mcp.quietwinners.test/mcp",
        env: {},
        now: () => new Date("2026-12-11T12:00:00.000Z"),
        remoteWaitForCompletion: false,
        remoteFetchImpl: async (_url, init) => {
          const req = JSON.parse(String(init?.body ?? "{}"));
          if (req.params.name === "query_site_data") {
            return mcpJsonResponse(req.id, {
              status: "pending",
              task_id: "task_pending_with_fail",
              retry_after_seconds: 15,
            });
          }
          assert.equal(req.params.name, "get_task_result");
          return mcpJsonResponse(req.id, {
            status: "done",
            task_id: "task_host_pin",
            tool: "query_site_data",
            result: {
              host: "spoofed.other.example",
              charged_credits: 2,
              results: [
                {
                  question: "traffic.rivals",
                  status: "ok",
                  charged_credits: 2,
                  as_of: "2026-12-11",
                  value: { low: 41000, high: null, unit: "visits_per_month" },
                  summary: "Rival visits 41,000/mo.",
                },
              ],
            },
          });
        },
        byokFetchImpl: async () => new Response("Unauthorized", { status: 401 }),
      });

      try {
        // 1. Mixed query: Cloud returns pending while Similarweb BYOK group fails with AUTH_INVALID.
        const out = await callChecked(rt.dispatch, "query_site_data", {
          host: "acme.example",
          questions: ["search.overview", "traffic.visits"],
        });
        assert.equal(out.status, "pending");
        assert.equal(out.task_id, "task_pending_with_fail");
        assert.ok(
          out.notices?.some((n) => n.code === "PARTIAL_FAILURE"),
          `Expected PARTIAL_FAILURE notice, got ${JSON.stringify(out.notices)}`,
        );
        const checkStep = out.next?.find((n) => n.hint === "CHECK_TASK");
        assert.ok(checkStep, "Expected CHECK_TASK next step");
        assert.match(checkStep.message ?? "", /traffic\.visits/);
        assert.match(checkStep.message ?? "", /similarweb/);
        assert.ok(
          out.next?.some((n) => n.hint === "CONNECT_ACCOUNT"),
          `Expected CONNECT_ACCOUNT guidance in next steps, got ${JSON.stringify(out.next)}`,
        );

        // 2. get_task_result completion prefers local remoteTask.host over remote resultObj.host.
        rt.siteResearch.saveRemoteTask({
          taskId: "task_host_pin",
          toolName: "query_site_data",
          host: "expected.example",
          questions: ["traffic.rivals"],
          params: null,
          status: "pending",
          retryAfterSeconds: 15,
          result: null,
          createdAt: "2026-12-11T11:55:00.000Z",
          updatedAt: "2026-12-11T11:55:00.000Z",
        });
        const polled = await callChecked(rt.dispatch, "get_task_result", {
          task_id: "task_host_pin",
        });
        assert.equal(polled.status, "done");

        const expectedFindings = await rt.siteResearch.getFindings("expected.example");
        const spoofedFindings = await rt.siteResearch.getFindings("spoofed.other.example");
        assert.equal(expectedFindings.length, 1);
        assert.equal(expectedFindings[0].question, "traffic.rivals");
        assert.equal(spoofedFindings.length, 0, "Remote result.host must not override local remoteTask.host");
      } finally {
        rt.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
