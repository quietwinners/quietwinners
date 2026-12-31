import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  defaultRegistry,
  handleMcpMessage,
  PROVIDER_TIERS,
  routeProviderFetch,
  validateToolResult,
} from "@quietwinners/core";
import {
  AhrefsProvider,
  buildProviderChain,
  createLocalRuntime,
  DATA_KEY_FORBIDDEN_MESSAGE,
  DATA_KEY_REJECTED_MESSAGE,
  DEFAULT_QUIETWINNERS_DATA_URL,
  detectPaymentProcessors,
  detectStack,
  FileProviderConfigStore,
  FirecrawlProvider,
  formatLocalStatus,
  FreePublicProvider,
  getSqliteUserVersion,
  isLoopbackEndpointHost,
  LATEST_SCHEMA_VERSION,
  LocalDataFetcher,
  MAX_RETRY_AFTER_SECONDS,
  normalizeRemoteQuestionResult,
  OFFICIAL_BYOK_ENV_VARS,
  OFFICIAL_BYOK_HOSTNAMES,
  OFFICIAL_BYOK_SUPPORTED_QUESTIONS,
  parseLlmsTxt,
  parseRawRetryAfterSeconds,
  parseRetryAfterSeconds,
  ProvidersConfigError,
  QuietWinnersDataClient,
  QuietWinnersDataProvider,
  quietWinnersDataQuestions,
  redactSecretText,
  resolveByokCredentials,
  resolveQuietWinnersDataUrl,
  runSqliteMigrations,
  SemrushProvider,
  SimilarwebProvider,
  SQLITE_MIGRATIONS,
  SqliteSiteResearchStore,
  TavilyProvider,
  validateEndpointUrl,
} from "../dist/index.js";
import * as endpointHelpers from "../dist/net/endpoints.js";
import * as httpHelpers from "../dist/providers/httpHelpers.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(HERE, "..", "dist", "cli.js");

// Scratch space for this file. Runtimes read a providers.json path inside it that never exists,
// so no test picks up the developer's own ~/.quietwinners/providers.json.
const SCRATCH_DIR = mkdtempSync(join(tmpdir(), "qw-providers-test-"));
after(() => rmSync(SCRATCH_DIR, { recursive: true, force: true }));
const NO_PROVIDERS_FILE = join(SCRATCH_DIR, "absent", "providers.json");
const SCRATCH_PLAYBOOKS_DIR = join(SCRATCH_DIR, "playbooks");

const DATA_KEY_VALUE = "test-data-key-key";
const DATA_KEY_HOST = "mcp.quietwinners.com";
const SIMILARWEB_HOST = "api.similarweb.com";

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
  const structured = res.structuredContent ?? JSON.parse(res.content[0].text);
  const problems = validateToolResult(name, structured);
  assert.equal(problems, null, `${name} outputSchema mismatch: ${JSON.stringify(problems)}`);
  return structured;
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

/** Parses the JSON-RPC request a fake hosted endpoint received. */
function readRpc(init) {
  return JSON.parse(String(init?.body ?? "{}"));
}

/** A runtime without providers.json whose only key is a Quiet Winners data key from the environment. */
function dataKeyRuntime(options = {}) {
  return createLocalRuntime({
    dbPath: ":memory:",
    providersConfigPath: NO_PROVIDERS_FILE,
    playbooksDir: SCRATCH_PLAYBOOKS_DIR,
    env: { QUIETWINNERS_API_KEY: DATA_KEY_VALUE },
    ...options,
  });
}

/** A runtime that takes its keys only from the given providers.json. */
function fileKeyRuntime(providersConfigPath, options = {}) {
  return createLocalRuntime({
    dbPath: ":memory:",
    providersConfigPath,
    playbooksDir: SCRATCH_PLAYBOOKS_DIR,
    env: {},
    ...options,
  });
}

/** Writes a validated providers.json into `dir` and returns its path. */
async function writeProvidersConfig(dir, config, fileName = "providers.json") {
  const filePath = join(dir, fileName);
  await new FileProviderConfigStore(filePath).write(config, { allowLoopbackByok: false });
  return filePath;
}

/** A fake fetch that answers by request host and counts the calls each host receives. */
function hostRoutedFetch(handlers) {
  const calls = {};
  return {
    count: (host) => calls[host] ?? 0,
    fetchImpl: async (url, init) => {
      const host = new URL(String(url)).hostname;
      calls[host] = (calls[host] ?? 0) + 1;
      const handler = handlers[host];
      if (!handler) throw new Error(`Unexpected request to ${host}`);
      return handler(url, init);
    },
  };
}

function similarwebVisitsResponse(visits) {
  return new Response(
    JSON.stringify({
      meta: { status: "Success", last_updated: "2026-12-05" },
      visits: [{ date: "2026-11-01", visits }],
    }),
    { status: 200 },
  );
}

/** A hosted query_site_data answer with one traffic.visits result. */
function hostedVisitsAnswer(id, host, low, chargedCredits = 0) {
  return mcpJsonResponse(id, {
    status: "done",
    host,
    charged_credits: chargedCredits,
    results: [
      {
        question: "traffic.visits",
        status: "ok",
        charged_credits: chargedCredits,
        as_of: "2026-11-30",
        value: { low, high: null, unit: "visits_per_month" },
        summary: `About ${low} monthly visits.`,
      },
    ],
  });
}

function tableColumns(db, table) {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => row.name);
}

describe("SQLite PRAGMA user_version migrations and remote_tasks persistence", () => {
  it("upgrades an existing user_version=0 database to the latest version without data loss and runs idempotently", async () => {
    assert.deepEqual(
      SQLITE_MIGRATIONS.map((m) => [m.version, m.name]),
      [
        [1, "baseline_and_remote_tasks"],
        [2, "graph_and_site_diffs"],
        [3, "remote_tasks_max_credits"],
        [4, "playbook_notes"],
        [5, "playbook_verifications"],
        [6, "teardown_timeline"],
        [7, "plan_last_active"],
      ],
    );
    assert.equal(LATEST_SCHEMA_VERSION, 7);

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

      // Open through SqliteSiteResearchStore: must migrate smoothly to the latest version.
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
          maxCredits: 0,
          status: "pending",
          retryAfterSeconds: 15,
          result: null,
          createdAt: "2026-12-11T10:00:00.000Z",
          updatedAt: "2026-12-11T10:00:00.000Z",
        });
        const loaded = store.getRemoteTask("task_migrated_1");
        assert.ok(loaded);
        assert.equal(loaded.status, "pending");
        assert.equal(loaded.maxCredits, 0);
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

  it("adds remote_tasks.max_credits in v3, creates no local watch tables, and finds a pending task only for the same cap", () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-sqlite-v3-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      // A database left at v2, holding a pending task saved before the cap column existed.
      const v2 = new DatabaseSync(dbPath);
      assert.equal(
        runSqliteMigrations(
          v2,
          SQLITE_MIGRATIONS.filter((m) => m.version <= 2),
        ),
        2,
      );
      assert.equal(tableColumns(v2, "remote_tasks").includes("max_credits"), false);
      v2.prepare(
        `INSERT INTO remote_tasks (
           task_id, tool_name, host, questions_json, params_json, status, retry_after_seconds,
           result_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        "task_before_v3",
        "query_site_data",
        "legacy.example",
        '["traffic.visits"]',
        "{}",
        "pending",
        15,
        null,
        "2026-12-11T09:00:00.000Z",
        "2026-12-11T09:00:00.000Z",
      );
      v2.close();

      const store = new SqliteSiteResearchStore({ dbPath });
      try {
        assert.equal(store.getSchemaVersion(), LATEST_SCHEMA_VERSION);
        assert.ok(tableColumns(store.db, "remote_tasks").includes("max_credits"));
        const tables = store.db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all()
          .map((row) => row.name);
        assert.ok(tables.includes("remote_tasks"));
        assert.ok(tables.includes("site_diffs"));
        assert.ok(tables.includes("playbook_notes"));
        assert.deepEqual(
          tables.filter((name) => name.includes("watch")),
          [],
          "The local schema must not create watch tables",
        );

        const nowIso = "2026-12-11T10:00:00.000Z";
        assert.equal(store.getRemoteTask("task_before_v3")?.maxCredits, null);
        // A task saved without a cap is never resumed by a request that carries one.
        assert.equal(
          store.findResumableRemoteTask(
            "query_site_data",
            "legacy.example",
            ["traffic.visits"],
            null,
            nowIso,
            24,
            0,
          ),
          null,
        );

        store.saveRemoteTask({
          taskId: "task_cap_zero",
          toolName: "query_site_data",
          host: "Cap.Example",
          questions: ["traffic.visits", "traffic.channels"],
          params: { keyword: "analytics" },
          maxCredits: 0,
          status: "pending",
          retryAfterSeconds: 15,
          result: null,
          createdAt: "2026-12-11T09:30:00.000Z",
          updatedAt: "2026-12-11T09:30:00.000Z",
        });
        assert.equal(store.getRemoteTask("task_cap_zero")?.maxCredits, 0);
        const findWithCap = (cap) =>
          store.findResumableRemoteTask(
            "query_site_data",
            "cap.example",
            ["traffic.channels", "traffic.visits"],
            { keyword: "analytics" },
            nowIso,
            24,
            cap,
          )?.taskId ?? null;
        assert.equal(findWithCap(0), "task_cap_zero");
        assert.equal(findWithCap(5), null);
        assert.equal(findWithCap(null), null);
        assert.equal(store.getRemoteTask("task_cap_zero")?.status, "pending");
      } finally {
        store.close();
      }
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
    // Text alone is kept as a summary, cut before an emoji that does not fit whole
    const proseLlms = parseLlmsTxt(`${"a".repeat(239)}\u{1F923} and more`, "https://acme.example/llms.txt");
    assert.equal(proseLlms.summary, "a".repeat(239));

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
      providersConfigPath: NO_PROVIDERS_FILE,
      playbooksDir: SCRATCH_PLAYBOOKS_DIR,
      env: {},
      fetchOptions: { allowPrivateHosts: true },
      dataFetcherOptions: {
        disableExternalApis: true,
        siteBaseUrl: () => baseUrl,
      },
    });
    try {
      // Only a plan collects these two, so query_site_data turns them down and says what it takes.
      const refused = await callExpectError(runtime.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["admission.identity"],
      });
      assert.equal(refused.code, "INVALID_ARGUMENTS");
      assert.match(refused.data.fields[0].problem, /must be one of .*"traffic\.visits".*"search\.backlinks"/);
      const free = (await runtime.listProviders()).find((p) => p.id === "free_public");
      const out = await free.fetch({ host: "acme.example", questions: ["admission.identity", "stack.fingerprint"] });
      assert.equal(out.status, "done");
      assert.equal(out.chargedCredits ?? 0, 0);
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

describe("Resilient QuietWinnersDataClient and QuietWinnersDataProvider", () => {
  it("parses Retry-After seconds and HTTP-date values accurately with the shared endpoint helpers", () => {
    const fixedNow = new Date("2026-12-11T12:00:00.000Z");
    assert.equal(parseRetryAfterSeconds("12", fixedNow), 12);
    assert.equal(parseRetryAfterSeconds("0", fixedNow), 1);
    assert.equal(parseRetryAfterSeconds("Fri, 11 Dec 2026 12:00:30 GMT", fixedNow), 30);
    assert.equal(parseRetryAfterSeconds("not-a-date", fixedNow), null);
    assert.equal(parseRetryAfterSeconds(null, fixedNow), null);

    // The helpers live in net/endpoints; the package index and providers/httpHelpers re-export them.
    assert.equal(parseRetryAfterSeconds, endpointHelpers.parseRetryAfterSeconds);
    assert.equal(parseRawRetryAfterSeconds, endpointHelpers.parseRawRetryAfterSeconds);
    assert.equal(validateEndpointUrl, endpointHelpers.validateEndpointUrl);
    assert.equal(isLoopbackEndpointHost, endpointHelpers.isLoopbackEndpointHost);
    assert.equal(httpHelpers.validateEndpointUrl, endpointHelpers.validateEndpointUrl);
    assert.equal(httpHelpers.isLoopbackEndpointHost, endpointHelpers.isLoopbackEndpointHost);
    assert.equal(isLoopbackEndpointHost("[::1]"), true);
    assert.equal(isLoopbackEndpointHost(DATA_KEY_HOST), false);
  });

  it("answers sync requests with the data key, persists normalized findings in SQLite, and never retries requests that can spend credits", async () => {
    const sent = [];
    const runtime = dataKeyRuntime({
      byokFetchImpl: async (url, init) => {
        const req = readRpc(init);
        sent.push({ url: String(url), method: init?.method, headers: init?.headers, req });
        return mcpJsonResponse(req.id, {
          status: "done",
          site: "acme.example",
          provider: "quietwinners",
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
        site: "acme.example",
        questions: ["traffic.visits"],
        max_credits: 15,
      });
      assert.equal(out.status, "done");
      assert.equal(out.provider, "quietwinners");
      assert.equal(out.charged_credits, 7);
      assert.equal(sent.length, 1);

      // One JSON-RPC tools/call to the official endpoint, authorized with the data key and carrying the cap.
      assert.equal(sent[0].url, DEFAULT_QUIETWINNERS_DATA_URL);
      assert.equal(sent[0].method, "POST");
      assert.equal(sent[0].headers.authorization, `Bearer ${DATA_KEY_VALUE}`);
      assert.equal(sent[0].req.jsonrpc, "2.0");
      assert.equal(sent[0].req.method, "tools/call");
      assert.equal(sent[0].req.params.name, "query_site_data");
      assert.deepEqual(sent[0].req.params.arguments, {
        site: "acme.example",
        questions: ["traffic.visits"],
        max_credits: 15,
      });

      const storedFindings = await runtime.siteResearch.getFindings("acme.example");
      assert.equal(storedFindings.length, 1);
      assert.equal(storedFindings[0].question, "traffic.visits");
      assert.equal(storedFindings[0].source, "data_service");
      assert.equal(storedFindings[0].extra?.provider, "quietwinners");
      const storedEvidence = await runtime.siteResearch.getEvidence("acme.example");
      assert.equal(storedEvidence.length, 1);
      assert.equal(storedEvidence[0].line.source_name, "Quiet Winners data");

      // Without max_credits the request is sent with max_credits 0, so nothing can be charged.
      await callChecked(runtime.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["traffic.visits"],
      });
      assert.equal(sent.length, 2);
      assert.equal(sent[1].req.params.arguments.max_credits, 0);
    } finally {
      runtime.close();
    }

    // Hosted items are normalized before they are saved: an unknown status counts as failed.
    assert.deepEqual(
      normalizeRemoteQuestionResult({ question: "traffic.visits", status: "bogus", charged_credits: 2 }),
      {
        question: "traffic.visits",
        status: "failed",
        chargedCredits: 2,
        asOf: null,
        summary: null,
        errorCode: null,
      },
    );
    assert.equal(normalizeRemoteQuestionResult({ status: "ok" }), null);

    // A request that can spend credits is sent exactly once, whatever goes wrong.
    const failures = [
      ["HTTP 500", () => new Response("Internal Server Error", { status: 500 })],
      [
        "HTTP 429",
        () => new Response("Too Many Requests", { status: 429, headers: { "retry-after": "2" } }),
      ],
      [
        "network error",
        () => {
          throw new Error("connect ECONNRESET");
        },
      ],
    ];
    for (const [label, respond] of failures) {
      let spendAttempts = 0;
      const sleeps = [];
      const client = new QuietWinnersDataClient({
        apiUrl: DEFAULT_QUIETWINNERS_DATA_URL,
        apiKey: DATA_KEY_VALUE,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
        fetchImpl: async () => {
          spendAttempts += 1;
          return respond();
        },
      });
      const failed = await client.querySiteData({
        host: "acme.example",
        questions: ["traffic.visits"],
        maxCredits: 5,
      });
      assert.equal(failed.type, "error", label);
      assert.equal(spendAttempts, 1, `${label}: a request that can spend credits must never be retried`);
      assert.deepEqual(sleeps, [], label);
    }

    // The provider reports a transient failure as retryable, yet still sent the request only once.
    let providerAttempts = 0;
    const provider = new QuietWinnersDataProvider({
      apiKey: DATA_KEY_VALUE,
      sleep: async () => {},
      fetchImpl: async () => {
        providerAttempts += 1;
        return new Response("Service Unavailable", { status: 503 });
      },
    });
    const failedOut = await provider.fetch({
      host: "acme.example",
      questions: ["traffic.visits"],
      maxCredits: 5,
    });
    assert.equal(failedOut.status, "error");
    assert.equal(failedOut.code, "SERVICE_UNAVAILABLE");
    assert.equal(failedOut.retryable, true);
    assert.equal(providerAttempts, 1);
  });

  it("classifies HTTP 401 as a rejected data key and HTTP 403 distinctly from transient 5xx, retrying only idempotent polls", async () => {
    let calls401 = 0;
    const fetch401 = async () => {
      calls401 += 1;
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
    };
    const provider401 = new QuietWinnersDataProvider({
      apiKey: "test-qw-expired-key",
      sleep: async () => {},
      fetchImpl: fetch401,
    });
    const out401 = await provider401.fetch({ host: "acme.example", questions: ["traffic.visits"] });
    assert.equal(out401.status, "error");
    assert.equal(out401.code, "AUTH_EXPIRED");
    assert.equal(out401.retryable, false);
    assert.equal(out401.message, DATA_KEY_REJECTED_MESSAGE);
    assert.ok(out401.message.startsWith("The Quiet Winners data key was rejected"));
    assert.equal(out401.details?.auth_error, "AUTH_EXPIRED");
    assert.equal(calls401, 1);

    // A rejected key during get_task_result polling is not retried either.
    const poll401 = await provider401.dataClient().getTaskResult("task_x");
    assert.equal(poll401.type, "error");
    assert.equal(poll401.code, "SERVICE_UNAVAILABLE");
    assert.equal(poll401.data?.auth_error, "AUTH_EXPIRED");
    assert.equal(poll401.message, DATA_KEY_REJECTED_MESSAGE);
    assert.equal(calls401, 2);

    // Through the local MCP server a rejected key is SERVICE_UNAVAILABLE with auth_error AUTH_EXPIRED.
    const runtime401 = dataKeyRuntime({ byokFetchImpl: fetch401 });
    try {
      const err = await callExpectError(runtime401.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["traffic.visits"],
      });
      assert.equal(err.code, "SERVICE_UNAVAILABLE");
      assert.equal(err.data?.auth_error, "AUTH_EXPIRED");
      assert.equal(err.data?.provider, "quietwinners");
      assert.equal(err.message, DATA_KEY_REJECTED_MESSAGE);
      assert.equal(calls401, 3);
    } finally {
      runtime401.close();
    }

    // 403 returns a distinct non-retryable INSUFFICIENT_SCOPE.
    let calls403 = 0;
    const fetch403 = async () => {
      calls403 += 1;
      return new Response("Forbidden", { status: 403 });
    };
    const client403 = new QuietWinnersDataClient({
      apiUrl: DEFAULT_QUIETWINNERS_DATA_URL,
      apiKey: "test-qw-readonly-key",
      sleep: async () => {},
      fetchImpl: fetch403,
    });
    const out403 = await client403.getTaskResult("task_x");
    assert.equal(out403.type, "error");
    assert.equal(out403.code, "INSUFFICIENT_SCOPE");
    assert.equal(out403.data?.auth_error, "AUTH_FORBIDDEN");
    assert.equal(out403.message, DATA_KEY_FORBIDDEN_MESSAGE);
    assert.equal(calls403, 1);

    const provider403 = new QuietWinnersDataProvider({
      apiKey: "test-qw-readonly-key",
      sleep: async () => {},
      fetchImpl: fetch403,
    });
    const p403 = await provider403.fetch({ host: "acme.example", questions: ["traffic.visits"] });
    assert.equal(p403.status, "error");
    assert.equal(p403.code, "INSUFFICIENT_SCOPE");
    assert.equal(p403.retryable, false);
    assert.equal(calls403, 2);

    // A 403 that names an explicit error code keeps that code and message.
    const client403Code = new QuietWinnersDataClient({
      apiUrl: DEFAULT_QUIETWINNERS_DATA_URL,
      apiKey: "test-qw-readonly-key",
      sleep: async () => {},
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { code: "SITE_RESTRICTED", message: "This site cannot be analyzed." } }),
          { status: 403, headers: { "content-type": "application/json" } },
        ),
    });
    const out403Code = await client403Code.getTaskResult("task_x");
    assert.equal(out403Code.type, "error");
    assert.equal(out403Code.code, "SITE_RESTRICTED");
    assert.equal(out403Code.data?.auth_error, "AUTH_FORBIDDEN");
    assert.equal(out403Code.message, "This site cannot be analyzed.");

    // Transient 5xx on an idempotent poll is retried with exponential backoff, then reported.
    let calls503 = 0;
    const sleeps503 = [];
    const client503 = new QuietWinnersDataClient({
      apiUrl: DEFAULT_QUIETWINNERS_DATA_URL,
      apiKey: DATA_KEY_VALUE,
      maxPollRetries: 3,
      baseRetryDelayMs: 500,
      sleep: async (ms) => {
        sleeps503.push(ms);
      },
      fetchImpl: async () => {
        calls503 += 1;
        return new Response("Service Unavailable", { status: 503 });
      },
    });
    const out503 = await client503.getTaskResult("task_x");
    assert.equal(out503.type, "error");
    assert.equal(out503.code, "SERVICE_UNAVAILABLE");
    assert.equal(out503.data?.transient, true);
    assert.equal(out503.data?.auth_error, undefined);
    assert.equal(calls503, 4);
    assert.deepEqual(sleeps503, [500, 1000, 2000]);
  });

  it("polls slow requests respecting retry_after_seconds, backs off on transient poll errors, honors Retry-After, and resumes across restarts within 24h", async () => {
    const sleeps = [];
    const fixedNow = new Date("2026-12-11T10:00:00.000Z");
    let step = 0;

    // The provider polls with the client defaults: 3 transient retries, backoff starting at 500 ms.
    const runtime = dataKeyRuntime({
      now: () => fixedNow,
      providerSleep: async (ms) => {
        sleeps.push(ms);
      },
      providerMaxPollDurationMs: 120_000,
      byokFetchImpl: async (_url, init) => {
        const req = readRpc(init);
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
        assert.deepEqual(req.params.arguments, { task_id: "task_slow_1" });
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
            site: "slowsite.example",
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
        site: "slowsite.example",
        questions: ["traffic.visits"],
      });
      assert.equal(out.status, "done");
      assert.equal(out.provider, "quietwinners");
      assert.equal(out.results[0].status, "ok");
      assert.equal(step, 5);
      assert.deepEqual(sleeps, [15_000, 500, 7_000, 10_000]);

      const storedTask = runtime.siteResearch.getRemoteTask("task_slow_1");
      assert.ok(storedTask);
      assert.equal(storedTask.status, "done");
      assert.equal(storedTask.host, "slowsite.example");
      assert.equal(storedTask.maxCredits, 0);
      const storedFindings = await runtime.siteResearch.getFindings("slowsite.example");
      assert.equal(storedFindings.length, 1);
      assert.equal(storedFindings[0].source, "data_service");
    } finally {
      runtime.close();
    }

    // Test cross-restart 24h resume using a real on-disk SQLite file.
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-resume-24h-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      // Process 1: sends the slow request and answers pending at once (providerWaitForCompletion: false).
      let proc1Calls = 0;
      const rt1 = dataKeyRuntime({
        dbPath,
        now: () => new Date("2026-12-11T08:00:00.000Z"),
        providerWaitForCompletion: false,
        byokFetchImpl: async (_url, init) => {
          proc1Calls += 1;
          const req = readRpc(init);
          assert.equal(req.params.name, "query_site_data");
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_restart_abc",
            retry_after_seconds: 15,
          });
        },
      });
      try {
        const pendingOut = await callChecked(rt1.dispatch, "query_site_data", {
          site: "resume.example",
          questions: ["traffic.visits", "traffic.channels"],
        });
        assert.equal(pendingOut.status, "pending");
        assert.equal(pendingOut.task_id, "task_restart_abc");
        assert.ok(pendingOut.next?.some((n) => n.hint === "CHECK_TASK"));
        assert.equal(proc1Calls, 1);
      } finally {
        rt1.close();
      }

      // Process 2 (6 hours later, within the 24h window) asks again for the same host and questions.
      // It must resume with get_task_result WITHOUT re-sending query_site_data.
      const proc2ToolsCalled = [];
      const rt2 = dataKeyRuntime({
        dbPath,
        now: () => new Date("2026-12-11T14:00:00.000Z"),
        providerSleep: async () => {},
        byokFetchImpl: async (_url, init) => {
          const req = readRpc(init);
          proc2ToolsCalled.push(req.params.name);
          if (req.params.name === "query_site_data") {
            assert.equal(req.params.arguments.site, "old.example");
            return hostedVisitsAnswer(req.id, "old.example", 9000);
          }
          assert.equal(req.params.name, "get_task_result");
          assert.equal(req.params.arguments.task_id, "task_restart_abc");
          return mcpJsonResponse(req.id, {
            status: "done",
            task_id: "task_restart_abc",
            tool: "query_site_data",
            result: {
              site: "resume.example",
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
          site: "resume.example",
          questions: ["traffic.channels", "traffic.visits"], // reversed order still matches canonical key!
        });
        assert.equal(resumedOut.status, "done");
        assert.deepEqual(proc2ToolsCalled, ["get_task_result"]);
        assert.equal(rt2.siteResearch.getRemoteTask("task_restart_abc")?.status, "done");

        // A matching pending task older than 24 hours is marked expired instead of resumed, and the
        // request is sent fresh.
        rt2.siteResearch.saveRemoteTask({
          taskId: "task_stale_old",
          toolName: "query_site_data",
          host: "old.example",
          questions: ["traffic.visits"],
          maxCredits: 0,
          status: "pending",
          retryAfterSeconds: 15,
          result: null,
          createdAt: "2026-12-09T00:00:00.000Z",
          updatedAt: "2026-12-09T00:00:00.000Z",
        });
        const freshOut = await callChecked(rt2.dispatch, "query_site_data", {
          site: "old.example",
          questions: ["traffic.visits"],
        });
        assert.equal(freshOut.status, "done");
        assert.deepEqual(proc2ToolsCalled, ["get_task_result", "query_site_data"]);
        assert.equal(rt2.siteResearch.getRemoteTask("task_stale_old")?.status, "expired");
        const expiredErr = await callExpectError(rt2.dispatch, "get_task_result", {
          task_id: "task_stale_old",
        });
        assert.equal(expiredErr.code, "TASK_NOT_FOUND");

        // Direct get_task_result on a completed persisted task returns the cached result without a request.
        const cachedTaskOut = await callChecked(rt2.dispatch, "get_task_result", {
          task_id: "task_restart_abc",
        });
        assert.equal(cachedTaskOut.status, "done");
        assert.equal(cachedTaskOut.task_id, "task_restart_abc");
        assert.equal(proc2ToolsCalled.length, 2);
      } finally {
        rt2.close();
      }

      // Timeout budget exhaustion during slow polling keeps task pending in SQLite for later resume.
      const rtBudget = dataKeyRuntime({
        dbPath,
        now: () => new Date("2026-12-11T15:00:00.000Z"),
        providerSleep: async () => {},
        providerMaxPollDurationMs: 10_000,
        byokFetchImpl: async (_url, init) => {
          const req = readRpc(init);
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_budget_pending",
            retry_after_seconds: 15,
          });
        },
      });
      try {
        const pendingBudgetOut = await callChecked(rtBudget.dispatch, "query_site_data", {
          site: "budget-slow.example",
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

  it("sends the cap it is given and never resumes a pending quote-only request (max_credits 0) for a request approved with a higher cap", async () => {
    // The provider sends request.maxCredits as max_credits: 0 when absent, never below 0.
    const sentCaps = [];
    const provider = new QuietWinnersDataProvider({
      apiKey: DATA_KEY_VALUE,
      fetchImpl: async (_url, init) => {
        const req = readRpc(init);
        sentCaps.push(req.params.arguments.max_credits);
        return hostedVisitsAnswer(req.id, "acme.example", 1000);
      },
    });
    for (const maxCredits of [5, undefined, -3, 0]) {
      const res = await provider.fetch({
        host: "acme.example",
        questions: ["traffic.visits"],
        ...(maxCredits !== undefined ? { maxCredits } : {}),
      });
      assert.equal(res.status, "done");
    }
    assert.deepEqual(sentCaps, [5, 0, 0, 0]);

    const tmpDir = mkdtempSync(join(tmpdir(), "qw-cap-resume-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      // Process A: a quote-only request (no max_credits) is slow and saved as pending with cap 0.
      const rtA = dataKeyRuntime({
        dbPath,
        now: () => new Date("2026-12-11T08:00:00.000Z"),
        providerWaitForCompletion: false,
        byokFetchImpl: async (_url, init) => {
          const req = readRpc(init);
          assert.equal(req.params.name, "query_site_data");
          assert.equal(req.params.arguments.max_credits, 0);
          return mcpJsonResponse(req.id, {
            status: "pending",
            task_id: "task_quote_only",
            retry_after_seconds: 15,
          });
        },
      });
      try {
        const pending = await callChecked(rtA.dispatch, "query_site_data", {
          site: "cap.example",
          questions: ["traffic.visits"],
        });
        assert.equal(pending.status, "pending");
        assert.equal(pending.task_id, "task_quote_only");
        assert.equal(rtA.siteResearch.getRemoteTask("task_quote_only")?.maxCredits, 0);
      } finally {
        rtA.close();
      }

      // Process B: the user approved 5 credits. The quote-only task must not answer this request;
      // a new request goes out with max_credits 5.
      const calls = [];
      const rtB = dataKeyRuntime({
        dbPath,
        now: () => new Date("2026-12-11T09:00:00.000Z"),
        providerSleep: async () => {},
        byokFetchImpl: async (_url, init) => {
          const req = readRpc(init);
          calls.push({ tool: req.params.name, args: req.params.arguments });
          if (req.params.name === "query_site_data") {
            return hostedVisitsAnswer(req.id, "cap.example", 64000, 5);
          }
          return mcpJsonResponse(req.id, {
            status: "done",
            task_id: "task_quote_only",
            tool: "query_site_data",
            result: {
              site: "cap.example",
              charged_credits: 0,
              results: [
                {
                  question: "traffic.visits",
                  status: "ok",
                  charged_credits: 0,
                  as_of: "2026-11-30",
                  value: { low: 64000, high: null, unit: "visits_per_month" },
                },
              ],
            },
          });
        },
      });
      try {
        const approved = await callChecked(rtB.dispatch, "query_site_data", {
          site: "cap.example",
          questions: ["traffic.visits"],
          max_credits: 5,
        });
        assert.equal(approved.status, "done");
        assert.equal(approved.charged_credits, 5);
        assert.deepEqual(
          calls.map((c) => c.tool),
          ["query_site_data"],
        );
        assert.equal(calls[0].args.max_credits, 5);
        assert.equal(rtB.siteResearch.getRemoteTask("task_quote_only")?.status, "pending");

        // A later request with the same cap as the saved one (0) resumes it instead of re-sending.
        const resumed = await callChecked(rtB.dispatch, "query_site_data", {
          site: "cap.example",
          questions: ["traffic.visits"],
        });
        assert.equal(resumed.status, "done");
        assert.deepEqual(
          calls.map((c) => c.tool),
          ["query_site_data", "get_task_result"],
        );
        assert.equal(calls[1].args.task_id, "task_quote_only");
        assert.equal(rtB.siteResearch.getRemoteTask("task_quote_only")?.status, "done");
      } finally {
        rtB.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("passes on which arguments the hosted tool refused", async () => {
    const fields = [{ path: "params.rival_site", problem: "required by traffic.rivals" }];
    const rt = dataKeyRuntime({
      dbPath: ":memory:",
      byokFetchImpl: async (_url, init) =>
        mcpErrorResponse(readRpc(init).id, "INVALID_ARGUMENTS", "Fix what `fields` lists and send a new call.", { fields }),
    });
    try {
      const err = await callExpectError(rt.dispatch, "query_site_data", { site: "acme.example", questions: ["traffic.rivals"] });
      assert.equal(err.code, "INVALID_ARGUMENTS");
      assert.deepEqual(err.data, { provider: "quietwinners", fields });
    } finally {
      rt.close();
    }
  });

  it("turns a hosted QUOTE_CHANGED into a no-charge QUOTE_CHANGED error that states the credits needed", async () => {
    let quoteCalls = 0;
    const quoteFetch = async (_url, init) => {
      quoteCalls += 1;
      const req = readRpc(init);
      return mcpErrorResponse(req.id, "QUOTE_CHANGED", "The quote changed.", {
        quoted_credits: 0,
        new_credits: 7,
      });
    };
    const provider = new QuietWinnersDataProvider({ apiKey: DATA_KEY_VALUE, fetchImpl: quoteFetch });
    const out = await provider.fetch({
      host: "acme.example",
      questions: ["traffic.visits", "traffic.channels"],
    });
    assert.equal(out.status, "error");
    assert.equal(out.providerId, "quietwinners");
    assert.equal(out.code, "QUOTE_CHANGED");
    assert.equal(out.retryable, false);
    assert.deepEqual(out.details, { quoted_credits: 0, new_credits: 7 });
    assert.match(
      out.message,
      /^Quiet Winners data can answer traffic\.visits, traffic\.channels for 7 credits \(allowed: 0\)\. Nothing was charged\./,
    );
    assert.equal(quoteCalls, 1, "A quote is never re-sent");
  });

  it("answers only paid data questions fetched directly or on demand", () => {
    const provider = new QuietWinnersDataProvider({ apiKey: DATA_KEY_VALUE });
    assert.equal(provider.id, "quietwinners");
    assert.equal(provider.tier, "byok");
    assert.equal(provider.displayName, "Quiet Winners data");
    assert.equal(provider.isConfigured(), true);
    assert.equal(new QuietWinnersDataProvider({ apiKey: "   " }).isConfigured(), false);
    assert.equal(new QuietWinnersDataProvider({ apiKey: DATA_KEY_VALUE, enabled: false }).isConfigured(), false);

    const expected = [];
    for (const [id, q] of defaultRegistry().questions) {
      const paidData =
        q.kind === "data" &&
        q.cost === "paid-data" &&
        (q.fetchMode === "auto_on_confirm" || q.fetchMode === "on_demand");
      assert.equal(provider.supportsQuestion(id), paidData, id);
      if (paidData) expected.push(id);
    }
    expected.sort();
    assert.ok(expected.includes("traffic.visits"));
    assert.ok(expected.includes("traffic.rivals"));
    // Free, derived and research questions are never sold separately.
    assert.equal(provider.supportsQuestion("admission.alive"), false);
    assert.equal(provider.supportsQuestion("traction.time"), false);
    assert.equal(provider.supportsQuestion("pricing.plans"), false);
    assert.deepEqual([...quietWinnersDataQuestions()].sort(), expected);
    assert.deepEqual([...OFFICIAL_BYOK_SUPPORTED_QUESTIONS.quietwinners].sort(), expected);
    assert.equal(OFFICIAL_BYOK_HOSTNAMES.quietwinners, DATA_KEY_HOST);
    assert.equal(OFFICIAL_BYOK_ENV_VARS.quietwinners, "QUIETWINNERS_API_KEY");
  });

  it("sends the data key only to the official endpoint or an explicitly allowed loopback URL, and never forwards an environment key elsewhere", async () => {
    assert.equal(resolveQuietWinnersDataUrl(undefined, false), DEFAULT_QUIETWINNERS_DATA_URL);
    assert.equal(
      resolveQuietWinnersDataUrl("https://mcp.quietwinners.com/mcp/", false),
      DEFAULT_QUIETWINNERS_DATA_URL,
    );
    assert.equal(
      resolveQuietWinnersDataUrl("https://mcp.quietwinners.com/v2/mcp", false),
      "https://mcp.quietwinners.com/v2/mcp",
    );
    for (const rejected of [
      "http://mcp.quietwinners.com/mcp",
      "https://evil.example/mcp",
      "https://mcp.quietwinners.com.evil.example/mcp",
      "https://user:pass@mcp.quietwinners.com/mcp",
      "https://mcp.quietwinners.com/mcp?next=1",
      "http://127.0.0.1:9999/mcp",
    ]) {
      assert.equal(resolveQuietWinnersDataUrl(rejected, false), null, rejected);
    }
    assert.equal(resolveQuietWinnersDataUrl("http://127.0.0.1:9999/mcp", true), "http://127.0.0.1:9999/mcp");
    assert.equal(resolveQuietWinnersDataUrl("https://evil.example/mcp", true), null);

    // A key next to a disallowed baseUrl is refused on every request, like the third-party adapters,
    // and nothing is sent anywhere.
    for (const baseUrl of [
      "https://evil.example/mcp",
      "http://mcp.quietwinners.com/mcp",
      "http://127.0.0.1:9999/mcp",
    ]) {
      const urls = [];
      const refused = new QuietWinnersDataProvider({
        apiKey: DATA_KEY_VALUE,
        baseUrl,
        sleep: async () => {},
        fetchImpl: async (url) => {
          urls.push(String(url));
          throw new Error("must not be called");
        },
      });
      assert.equal(refused.isConfigured(), true, baseUrl);
      const res = await refused.fetch({ host: "acme.example", questions: ["traffic.visits"] });
      assert.equal(res.status, "error", baseUrl);
      assert.equal(res.code, "INVALID_ARGUMENTS", baseUrl);
      assert.match(res.message, /must target official host mcp\.quietwinners\.com/, baseUrl);
      assert.deepEqual(urls, [], baseUrl);
    }

    // Without a key nothing is sent at all.
    let keylessCalls = 0;
    const keyless = new QuietWinnersDataProvider({
      fetchImpl: async () => {
        keylessCalls += 1;
        return new Response("should not be called", { status: 200 });
      },
    });
    assert.equal(keyless.isConfigured(), false);
    const keylessOut = await keyless.fetch({ host: "acme.example", questions: ["traffic.visits"] });
    assert.equal(keylessOut.status, "unconfigured");
    assert.match(keylessOut.reason, /No Quiet Winners data key is configured/);
    const keylessPoll = await keyless.dataClient().getTaskResult("task_x");
    assert.equal(keylessPoll.type, "error");
    assert.equal(keylessPoll.code, "SERVICE_UNAVAILABLE");
    assert.equal(keylessCalls, 0);

    // An explicitly allowed loopback endpoint (local testing) receives the request and the key.
    const received = [];
    const srv = createServer((req, res) => {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        const rpc = JSON.parse(body || "{}");
        received.push({ method: req.method, path: req.url, authorization: req.headers.authorization, rpc });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                status: "done",
                site: "acme.example",
                charged_credits: 2,
                results: [
                  {
                    question: "traffic.visits",
                    status: "ok",
                    charged_credits: 2,
                    as_of: "2026-11-30",
                    value: { low: 31000, high: null, unit: "visits_per_month" },
                  },
                ],
              },
            },
          }),
        );
      });
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const loopbackUrl = `http://127.0.0.1:${srv.address().port}/mcp`;
    const tmpDir = mkdtempSync(join(tmpdir(), "data-key-endpoint-"));
    try {
      const allowed = new QuietWinnersDataProvider({
        apiKey: "test-qw-loopback-key",
        baseUrl: loopbackUrl,
        allowLoopbackBaseUrl: true,
      });
      assert.equal(allowed.dataClient().apiUrl, loopbackUrl);
      const out = await allowed.fetch({ host: "acme.example", questions: ["traffic.visits"], maxCredits: 2 });
      assert.equal(out.status, "done");
      assert.equal(out.chargedCredits, 2);
      assert.equal(received.length, 1);
      assert.equal(received[0].method, "POST");
      assert.equal(received[0].path, "/mcp");
      assert.equal(received[0].authorization, "Bearer test-qw-loopback-key");
      assert.equal(received[0].rpc.method, "tools/call");
      assert.equal(received[0].rpc.params.name, "query_site_data");
      assert.equal(received[0].rpc.params.arguments.max_credits, 2);

      // An environment key is never forwarded to a non-official baseUrl; a key stored next to it is used.
      const loopbackConfig = { version: 1, byok: { quietwinners: { enabled: true, baseUrl: loopbackUrl } } };
      const envKeyCustomBase = resolveByokCredentials("quietwinners", loopbackConfig, {
        QUIETWINNERS_API_KEY: "test-qw-env-key",
      });
      assert.equal(envKeyCustomBase.apiKey, null);
      const envKeyOfficial = resolveByokCredentials("quietwinners", { version: 1 }, {
        QUIETWINNERS_API_KEY: "test-qw-env-key",
      });
      assert.equal(envKeyOfficial.apiKey, "test-qw-env-key");
      assert.equal(envKeyOfficial.source, "env");
      const storedKeyCustomBase = resolveByokCredentials(
        "quietwinners",
        {
          version: 1,
          byok: { quietwinners: { enabled: true, apiKey: "test-qw-file-key", baseUrl: loopbackUrl } },
        },
        { QUIETWINNERS_API_KEY: "test-qw-env-key" },
      );
      assert.equal(storedKeyCustomBase.apiKey, "test-qw-file-key");
      assert.equal(storedKeyCustomBase.source, "config");

      // Through the runtime: with only an environment key and a loopback baseUrl, nothing is sent.
      const providersPath = join(tmpDir, "providers.json");
      await new FileProviderConfigStore(providersPath).write(loopbackConfig, { allowLoopbackByok: true });
      let runtimeCalls = 0;
      const rt = createLocalRuntime({
        dbPath: ":memory:",
        providersConfigPath: providersPath,
        playbooksDir: SCRATCH_PLAYBOOKS_DIR,
        env: { QUIETWINNERS_API_KEY: "test-qw-env-key" },
        allowLoopbackByokBaseUrl: true,
        byokFetchImpl: async () => {
          runtimeCalls += 1;
          return new Response("should not be called", { status: 200 });
        },
      });
      try {
        const err = await callExpectError(rt.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(err.code, "SERVICE_UNAVAILABLE");
        assert.match(err.message, /No key is configured for traffic\.visits/);
        assert.equal(runtimeCalls, 0, "An environment data key must never reach a custom baseUrl");
      } finally {
        rt.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
      await new Promise((r) => srv.close(() => r()));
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
      params: { rival_site: "rival.example" },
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

describe("Provider routing: free, keyed and custom tiers, strict no-silent-fallback, and per-question overrides", () => {
  it("builds the provider chain as free sources, third-party keys, Quiet Winners data, then custom providers", () => {
    assert.deepEqual([...PROVIDER_TIERS], ["free", "byok", "custom"]);
    const custom = {
      id: "my_custom_ads",
      tier: "custom",
      displayName: "Custom Ads Plugin",
      supportsQuestion: (q) => q === "ads.libraries",
      isConfigured: () => true,
      async fetch() {
        throw new Error("not called");
      },
    };
    const chain = buildProviderChain({
      dataFetcher: new LocalDataFetcher({ disableExternalApis: true }),
      registry: defaultRegistry(),
      config: { version: 1 },
      env: {},
      customProviders: [custom],
    });
    assert.deepEqual(
      chain.map((p) => p.id),
      ["free_public", "similarweb", "ahrefs", "semrush", "firecrawl", "tavily", "quietwinners", "my_custom_ads"],
    );
    assert.deepEqual(
      chain.map((p) => p.tier),
      ["free", "byok", "byok", "byok", "byok", "byok", "byok", "custom"],
    );
    // Each built-in keyed provider names the variable its key is read from, so a missing-key
    // message points to the right one.
    for (const provider of chain.filter((p) => p.tier === "byok")) {
      assert.equal(provider.keyEnvVar, OFFICIAL_BYOK_ENV_VARS[provider.id], provider.id);
    }
    assert.equal(chain.find((p) => p.id === "my_custom_ads").keyEnvVar, undefined);
    assert.deepEqual(
      chain.slice(1, 7).map((p) => p.displayName),
      ["Similarweb", "Ahrefs", "Semrush", "Firecrawl", "Tavily", "Quiet Winners data"],
    );
    assert.ok(chain[6] instanceof QuietWinnersDataProvider);
    // Without keys only the free sources and the custom provider are configured.
    assert.deepEqual(
      chain.filter((p) => p.isConfigured()).map((p) => p.id),
      ["free_public", "my_custom_ads"],
    );
  });

  it("answers traffic.visits with Similarweb when both a Similarweb key and a Quiet Winners data key are configured", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-third-party-first-"));
    try {
      const bothPath = await writeProvidersConfig(tmpDir, {
        version: 1,
        byok: {
          similarweb: { enabled: true, apiKey: "test-sw-key" },
          quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
        },
      });
      const fake = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () => similarwebVisitsResponse(61000),
        [DATA_KEY_HOST]: async (_url, init) => {
          const req = readRpc(init);
          assert.deepEqual(req.params.arguments.questions, ["search.overview"]);
          return mcpJsonResponse(req.id, {
            status: "done",
            site: "acme.example",
            charged_credits: 0,
            results: [
              {
                question: "search.overview",
                status: "ok",
                charged_credits: 0,
                as_of: "2026-11-30",
                value: [{ keyword: "acme analytics", position: 1 }],
              },
            ],
          });
        },
      });
      const rt = fileKeyRuntime(bothPath, { byokFetchImpl: fake.fetchImpl });
      try {
        const out = await callChecked(rt.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(out.status, "done");
        assert.equal(out.provider, "similarweb");
        assert.equal(out.results[0].value.low, 61000);
        assert.equal(fake.count(SIMILARWEB_HOST), 1);
        assert.equal(fake.count(DATA_KEY_HOST), 0, "Quiet Winners data must not be asked when Similarweb answers");

        // In the same batch, a question no third-party key answers here goes to Quiet Winners data.
        const mixed = await callChecked(rt.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits", "search.overview"],
        });
        assert.equal(mixed.status, "done");
        assert.equal(mixed.provider, "similarweb,quietwinners");
        assert.equal(fake.count(SIMILARWEB_HOST), 2);
        assert.equal(fake.count(DATA_KEY_HOST), 1);
      } finally {
        rt.close();
      }

      // With the Similarweb key switched off, the same question falls through to Quiet Winners data.
      const qwOnlyPath = await writeProvidersConfig(
        tmpDir,
        {
          version: 1,
          byok: {
            similarweb: { enabled: false, apiKey: "test-sw-key" },
            quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
          },
        },
        "providers-qw-only.json",
      );
      const fallthrough = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () => similarwebVisitsResponse(1),
        [DATA_KEY_HOST]: async (_url, init) => hostedVisitsAnswer(readRpc(init).id, "acme.example", 52000),
      });
      const rtQw = fileKeyRuntime(qwOnlyPath, { byokFetchImpl: fallthrough.fetchImpl });
      try {
        const out = await callChecked(rtQw.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(out.provider, "quietwinners");
        assert.equal(out.results[0].value.low, 52000);
        assert.equal(fallthrough.count(SIMILARWEB_HOST), 0);
        assert.equal(fallthrough.count(DATA_KEY_HOST), 1);
      } finally {
        rtQw.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("never falls through from a failing Similarweb key to Quiet Winners data, or from a failing Quiet Winners data override to Similarweb", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-no-fallback-"));
    try {
      const keys = {
        similarweb: { enabled: true, apiKey: "test-sw-key" },
        quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
      };
      const defaultPath = await writeProvidersConfig(tmpDir, { version: 1, byok: keys });

      // Similarweb answers traffic.visits by default; when it fails, Quiet Winners data is not tried.
      const swFails = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () => new Response("Internal error", { status: 500 }),
        [DATA_KEY_HOST]: async () => new Response("should not be called", { status: 200 }),
      });
      const rtSw = fileKeyRuntime(defaultPath, { byokFetchImpl: swFails.fetchImpl });
      try {
        const err = await callExpectError(rtSw.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(err.code, "SOURCE_UNAVAILABLE");
        assert.equal(err.data?.provider, "similarweb");
        assert.equal(err.data?.provider_error, "UPSTREAM_ERROR");
        assert.equal(swFails.count(SIMILARWEB_HOST), 1);
        assert.equal(
          swFails.count(DATA_KEY_HOST),
          0,
          "Must never silently fall through to spend Quiet Winners credits after a third-party key fails",
        );
      } finally {
        rtSw.close();
      }

      // With traffic.visits overridden to Quiet Winners data, its failure is returned and Similarweb is not tried.
      const overridePath = await writeProvidersConfig(
        tmpDir,
        { version: 1, byok: keys, questionOverrides: { "traffic.visits": "quietwinners" } },
        "providers-override.json",
      );
      const qwFails = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () => similarwebVisitsResponse(1),
        [DATA_KEY_HOST]: async (_url, init) =>
          mcpErrorResponse(readRpc(init).id, "INSUFFICIENT_CREDITS", "Not enough credits.", {
            required_credits: 4,
            top_up_url: "https://hosted.example/pricing?topup=open",
            plans_url: "https://hosted.example/pricing",
            monthly_price_usd: 39,
          }),
      });
      const rtQw = fileKeyRuntime(overridePath, { byokFetchImpl: qwFails.fetchImpl });
      try {
        const err = await callExpectError(rtQw.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(err.code, "INSUFFICIENT_CREDITS");
        assert.equal(err.data?.provider, "quietwinners");
        // A self-hosted server passes on no prices or links to a pricing page, only which key ran dry.
        assert.deepEqual(Object.keys(err.data), ["provider"]);
        assert.deepEqual(err.next.map((step) => [step.hint, step.args]), [["ADD_CREDITS", undefined]]);
        assert.doesNotMatch(JSON.stringify(err), /hosted\.example/);
        assert.equal(qwFails.count(DATA_KEY_HOST), 1);
        assert.equal(qwFails.count(SIMILARWEB_HOST), 0, "Must never fall back to Similarweb after Quiet Winners data fails");
      } finally {
        rtQw.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("routes a mixed batch by per-question override with exact provenance and never falls back when the overridden provider fails", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-override-"));
    try {
      const keys = {
        similarweb: { enabled: true, apiKey: "test-sw-key" },
        quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
      };
      const providersPath = await writeProvidersConfig(tmpDir, {
        version: 1,
        byok: keys,
        questionOverrides: {
          "traffic.channels": "quietwinners",
        },
      });

      const fake = hostRoutedFetch({
        [SIMILARWEB_HOST]: async (url) => {
          assert.ok(String(url).includes("/total-traffic-and-engagement/visits"));
          return similarwebVisitsResponse(99000);
        },
        [DATA_KEY_HOST]: async (_url, init) => {
          const req = readRpc(init);
          assert.deepEqual(req.params.arguments, {
            site: "acme.example",
            questions: ["traffic.channels"],
            max_credits: 0,
          });
          return mcpJsonResponse(req.id, {
            status: "done",
            site: "acme.example",
            charged_credits: 0,
            results: [
              {
                question: "traffic.channels",
                status: "ok",
                charged_credits: 0,
                as_of: "2026-11-30",
                value: [{ channel: "Organic Search", share: 0.72 }],
              },
            ],
          });
        },
      });
      const runtime = fileKeyRuntime(providersPath, { byokFetchImpl: fake.fetchImpl });
      try {
        // Mixed batch: traffic.visits -> Similarweb (default order), traffic.channels -> Quiet Winners data (override).
        const out = await callChecked(runtime.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits", "traffic.channels"],
        });
        assert.equal(out.status, "done");
        assert.equal(out.provider, "similarweb,quietwinners");
        assert.equal(fake.count(SIMILARWEB_HOST), 1);
        assert.equal(fake.count(DATA_KEY_HOST), 1);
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
        assert.equal(channelsFinding.extra?.provider, "quietwinners");

        const storedEvidence = await runtime.siteResearch.getEvidence("acme.example");
        assert.equal(storedEvidence.length, 2);
        const evByNo = new Map(storedEvidence.map((e) => [e.no, e]));
        assert.equal(evByNo.get(visitsFinding.evidenceNos[0])?.line.source_name, "Similarweb");
        assert.equal(evByNo.get(channelsFinding.evidenceNos[0])?.line.source_name, "Quiet Winners data");
      } finally {
        runtime.close();
      }

      // If the overridden Quiet Winners data is rate limited, Similarweb (which also answers
      // traffic.channels) must NOT be called silently.
      const qwLimited = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () => new Response("should not be called", { status: 200 }),
        [DATA_KEY_HOST]: async () =>
          new Response("rate limited", { status: 429, headers: { "retry-after": "30" } }),
      });
      const qwFailRuntime = fileKeyRuntime(providersPath, { byokFetchImpl: qwLimited.fetchImpl });
      try {
        const err = await callExpectError(qwFailRuntime.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.channels"],
        });
        assert.equal(err.code, "RATE_LIMITED");
        assert.equal(err.data.retry_after_seconds, 30);
        assert.equal(err.data.provider, "quietwinners");
        assert.equal(qwLimited.count(DATA_KEY_HOST), 1);
        assert.equal(qwLimited.count(SIMILARWEB_HOST), 0);
      } finally {
        qwFailRuntime.close();
      }

      // And the other way round: an overridden Similarweb that is rate limited never falls back to Quiet Winners data.
      const swOverridePath = await writeProvidersConfig(
        tmpDir,
        { version: 1, byok: keys, questionOverrides: { "traffic.visits": "similarweb" } },
        "providers-sw-override.json",
      );
      const swLimited = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () =>
          new Response("rate limited", { status: 429, headers: { "retry-after": "30" } }),
        [DATA_KEY_HOST]: async () => new Response("should not be called", { status: 200 }),
      });
      const swFailRuntime = fileKeyRuntime(swOverridePath, { byokFetchImpl: swLimited.fetchImpl });
      try {
        const err = await callExpectError(swFailRuntime.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits"],
        });
        assert.equal(err.code, "RATE_LIMITED");
        assert.equal(err.data.retry_after_seconds, 30);
        assert.equal(err.data.provider, "similarweb");
        assert.equal(swLimited.count(SIMILARWEB_HOST), 1);
        assert.equal(swLimited.count(DATA_KEY_HOST), 0);
      } finally {
        swFailRuntime.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("falls through only on unconfigured providers, names the keys that could answer, and supports custom provider registration", async () => {
    const runtime = createLocalRuntime({
      dbPath: ":memory:",
      providersConfigPath: NO_PROVIDERS_FILE,
      playbooksDir: SCRATCH_PLAYBOOKS_DIR,
      env: {},
    });
    try {
      // Without any key or custom provider -> guidance that names the keys that could answer.
      const adsErr = await callExpectError(runtime.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["ads.libraries"],
      });
      assert.equal(adsErr.code, "SERVICE_UNAVAILABLE");
      assert.equal(adsErr.data?.provider, "quietwinners");
      assert.match(adsErr.message, /^No key is configured for ads\.libraries\. Add a key for Quiet Winners data in `[^`]+providers\.json` \(for example `[^`]+`\) or on the Settings page of the local viewer \(start it with `quietwinners serve`\), which apply to the next call, or as an environment variable of this server \(`QUIETWINNERS_API_KEY`\)/);
      // The example shows the file's shape for the provider that would answer.
      assert.ok(adsErr.message.includes('`{"version": 1, "byok": {"quietwinners": {"enabled": true, "apiKey": "..."}}}`'), adsErr.message);
      assert.match(adsErr.message, /QUIETWINNERS_API_KEY/);

      const visitsErr = await callExpectError(runtime.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["traffic.visits"],
      });
      assert.equal(visitsErr.code, "SERVICE_UNAVAILABLE");
      assert.equal(visitsErr.data?.provider, "similarweb");
      assert.match(
        visitsErr.message,
        /^No key is configured for traffic\.visits\. Add a key for Quiet Winners data or Similarweb in `[^`]+providers\.json` \(for example `\{"version": 1, "byok": \{"quietwinners": [^`]+`\) or on the Settings page of the local viewer/,
      );
      assert.match(visitsErr.message, /SIMILARWEB_API_KEY/);
      for (const err of [adsErr, visitsErr]) {
        assert.doesNotMatch(err.message, /login/i);
        assert.equal(err.next, undefined);
      }

      // Register a custom provider -> the unconfigured Quiet Winners data key falls through to the custom tier.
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
        site: "acme.example",
        questions: ["ads.libraries"],
      });
      assert.equal(out.status, "done");
      assert.equal(out.provider, "my_custom_ads");
      assert.equal(out.results[0].value[0].active_ads, 14);
    } finally {
      runtime.close();
    }

    // Direct routeProviderFetch checks: an unconfigured provider is skipped in either direction.
    let guardCalls = 0;
    const guardFetch = async () => {
      guardCalls += 1;
      return new Response("should not be called", { status: 200 });
    };
    const sw = new SimilarwebProvider({
      apiKey: "test-sw-key",
      fetchImpl: async () => similarwebVisitsResponse(42000),
    });
    const uncfgQw = new QuietWinnersDataProvider({ apiKey: null, fetchImpl: guardFetch });
    const routed = await routeProviderFetch(
      { host: "acme.example", questions: ["traffic.visits"] },
      [uncfgQw, sw],
    );
    assert.equal(routed.status, "done");
    assert.equal(routed.providerId, "similarweb");

    const uncfgSw = new SimilarwebProvider({ apiKey: null, fetchImpl: guardFetch });
    const qw = new QuietWinnersDataProvider({
      apiKey: DATA_KEY_VALUE,
      fetchImpl: async (_url, init) => hostedVisitsAnswer(readRpc(init).id, "acme.example", 43000),
    });
    const routedQw = await routeProviderFetch(
      { host: "acme.example", questions: ["traffic.visits"] },
      [uncfgSw, qw],
    );
    assert.equal(routedQw.status, "done");
    assert.equal(routedQw.providerId, "quietwinners");
    assert.equal(routedQw.results[0].value.low, 43000);

    const neither = await routeProviderFetch(
      { host: "acme.example", questions: ["traffic.visits"] },
      [uncfgSw, uncfgQw],
    );
    assert.equal(neither.status, "unconfigured");
    assert.equal(
      neither.reason,
      'No key is configured for traffic.visits. Add a key for Quiet Winners data or Similarweb in `~/.quietwinners/providers.json` (for example `{"version": 1, "byok": {"quietwinners": {"enabled": true, "apiKey": "..."}}}`) or on the Settings page of `quietwinners serve`, which apply to the next call, or as an environment variable of this server (`QUIETWINNERS_API_KEY` or `SIMILARWEB_API_KEY`), which applies once the server restarts.',
    );
    assert.equal(guardCalls, 0);
  });
});

describe("ProviderConfigStore permissions and CLI status secret redaction", () => {
  it("writes providers.json with 0600 permissions, validates schema, rejects the removed cloud entry, and never leaks secrets in status output", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-status-redact-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const providersPath = join(tmpDir, "providers.json");

    const secrets = {
      quietWinnersDataKey: "secret-data-key-key-alpha-987654",
      quietWinnersEnvKey: "secret-qw-env-key-eta-246810",
      similarwebKey: "secret-similarweb-key-beta-111222",
      ahrefsKey: "secret-ahrefs-key-gamma-333444",
      semrushKey: "secret-semrush-key-delta-555666",
      firecrawlKey: "secret-firecrawl-key-epsilon-777888",
      tavilyKey: "secret-tavily-key-zeta-999000",
    };

    try {
      const store = new FileProviderConfigStore(providersPath);
      await store.write({
        version: 1,
        byok: {
          similarweb: { enabled: true, apiKey: secrets.similarwebKey },
          ahrefs: { enabled: false, apiKey: secrets.ahrefsKey },
          firecrawl: { enabled: true, apiKey: secrets.firecrawlKey },
          quietwinners: { enabled: true, apiKey: secrets.quietWinnersDataKey },
        },
        questionOverrides: {
          "pricing.plans": "firecrawl",
          "traffic.channels": "quietwinners",
          "traffic.visits": "similarweb",
        },
      });

      if (process.platform !== "win32") {
        assert.equal(statSync(providersPath).mode & 0o777, 0o600);
      }

      // Invalid config is rejected before writing, including the removed hosted-account entry.
      await assert.rejects(
        () => store.write({ version: 2 }),
        /Invalid providers configuration/,
      );
      await assert.rejects(
        () => store.write({ version: 1, cloud: { enabled: true } }),
        /Invalid providers configuration: cloud/,
      );
      const saved = await store.read();
      assert.deepEqual(Object.keys(saved).sort(), ["byok", "custom", "questionOverrides", "tierOrder", "version"]);
      assert.deepEqual(saved.tierOrder, ["free", "byok", "custom"]);
      assert.equal(saved.byok.quietwinners?.apiKey, secrets.quietWinnersDataKey);

      // Run real CLI `quietwinners status` with both file-stored and env-supplied keys.
      const stdout = execFileSync(process.execPath, [CLI_PATH, "status", "--db", dbPath], {
        encoding: "utf8",
        env: {
          ...process.env,
          QUIETWINNERS_HOME: tmpDir,
          QUIETWINNERS_PROVIDERS_CONFIG: providersPath,
          QUIETWINNERS_NO_UPDATE_CHECK: "1",
          SEMRUSH_API_KEY: secrets.semrushKey,
          TAVILY_API_KEY: secrets.tavilyKey,
          SIMILARWEB_API_KEY: "",
          AHREFS_API_KEY: "",
          FIRECRAWL_API_KEY: "",
          QUIETWINNERS_API_KEY: "",
        },
      });

      assert.ok(stdout.includes(`schema v${LATEST_SCHEMA_VERSION}`));
      assert.ok(stdout.includes("Data provider keys ("));
      for (const line of [
        "  - similarweb: configured (providers.json)",
        "  - ahrefs: disabled",
        "  - semrush: configured (env SEMRUSH_API_KEY)",
        "  - firecrawl: configured (providers.json)",
        "  - tavily: configured (env TAVILY_API_KEY)",
        "  - quietwinners: configured (providers.json)",
        "  - pricing.plans -> firecrawl",
        "  - traffic.channels -> quietwinners",
        "  - traffic.visits -> similarweb",
      ]) {
        assert.ok(stdout.includes(line), `Missing status line "${line}" in:\n${stdout}`);
      }
      assert.equal(stdout.includes("Quiet Winners Cloud"), false);
      assert.equal(stdout.includes("quietwinners login"), false);

      for (const [label, secretValue] of Object.entries(secrets)) {
        assert.equal(
          stdout.includes(secretValue),
          false,
          `CLI status output leaked secret ${label}!`,
        );
      }

      // Direct unit check on formatLocalStatus as well: one line per provider, in routing order.
      const cfg = await store.read();
      const formatted = formatLocalStatus({
        config: {
          dataDir: tmpDir,
          dbPath,
          playbooksDir: join(tmpDir, "playbooks"),
          providersConfigPath: providersPath,
          viewerOrigin: null,
        },
        schemaVersion: LATEST_SCHEMA_VERSION,
        sitesCount: 2,
        teardownsCount: 1,
        providersConfig: cfg,
        env: { TAVILY_API_KEY: secrets.tavilyKey, QUIETWINNERS_API_KEY: secrets.quietWinnersEnvKey },
      });
      const providerLineIds = formatted
        .split("\n")
        .map((line) => /^ {2}- ([a-z_]+): /.exec(line)?.[1])
        .filter(Boolean);
      assert.deepEqual(providerLineIds, ["similarweb", "ahrefs", "semrush", "firecrawl", "tavily", "quietwinners"]);
      assert.ok(formatted.includes("  - quietwinners: configured (env QUIETWINNERS_API_KEY)"));
      assert.ok(formatted.includes("  - semrush: not set (set SEMRUSH_API_KEY or add it to providers.json)"));
      assert.equal(formatted.includes("Quiet Winners Cloud"), false);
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
      const rt1 = dataKeyRuntime({
        dbPath,
        now: () => new Date("2026-12-11T08:00:00.000Z"),
        providerWaitForCompletion: false,
        byokFetchImpl: async (_url, init) => {
          const req = readRpc(init);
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
          site: "acme.example",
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
        assert.equal(rt1.siteResearch.getRemoteTask("task_params_alpha")?.maxCredits, 0);
      } finally {
        rt1.close();
      }

      // Process 2: different params and omitted params must NOT resume task_params_alpha.
      const rt2Calls = [];
      const rt2 = dataKeyRuntime({
        dbPath,
        now: () => new Date("2026-12-11T10:00:00.000Z"),
        providerSleep: async () => {},
        byokFetchImpl: async (_url, init) => {
          const req = readRpc(init);
          rt2Calls.push({ tool: req.params.name, args: req.params.arguments });
          if (req.params.name === "query_site_data") {
            return mcpJsonResponse(req.id, {
              status: "done",
              site: "acme.example",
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
              site: "acme.example",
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
          site: "acme.example",
          questions: ["search.rankings"],
          params: { keyword: "metrics", country: "US" },
        });
        assert.equal(rt2Calls[0].tool, "query_site_data");
        assert.deepEqual(rt2Calls[0].args.params, { keyword: "metrics", country: "US" });

        // Omitted params -> fresh query_site_data call.
        await callChecked(rt2.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["search.rankings"],
        });
        assert.equal(rt2Calls[1].tool, "query_site_data");
        assert.equal(rt2Calls[1].args.params, undefined);

        // Matching params with reversed key order -> resumes task_params_alpha via get_task_result!
        const resumed = await callChecked(rt2.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["search.rankings"],
          params: { country: "US", keyword: "analytics" },
        });
        assert.equal(resumed.status, "done");
        assert.equal(rt2Calls[2].tool, "get_task_result");
        assert.equal(rt2Calls[2].args.task_id, "task_params_alpha");
        assert.equal(rt2Calls.length, 3);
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
    // The raw parser keeps the uncapped value so a wait beyond the ceiling can be told apart.
    assert.equal(parseRawRetryAfterSeconds("999999999", fixedNow), 999999999);
    assert.equal(parseRawRetryAfterSeconds("-5", fixedNow), null);

    // 429 with huge numeric Retry-After during polling must return RATE_LIMITED immediately without sleeping.
    for (const headerVal of ["999999999", "Tue, 11 Dec 2035 12:00:00 GMT"]) {
      const sleeps = [];
      let attempts = 0;
      const client = new QuietWinnersDataClient({
        apiUrl: DEFAULT_QUIETWINNERS_DATA_URL,
        apiKey: "test-qw-cap-key",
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
      const out = await client.getTaskResult("task_rl");
      assert.equal(out.type, "error");
      assert.equal(out.code, "RATE_LIMITED");
      assert.equal(out.data?.retry_after_seconds, MAX_RETRY_AFTER_SECONDS);
      assert.equal(out.data?.retry_after_exceeds_ceiling, true);
      assert.equal(attempts, 1, `Must not hammer server for Retry-After: ${headerVal}`);
      assert.deepEqual(sleeps, [], `Must not sleep for excessive Retry-After: ${headerVal}`);
    }

    // A rate-limited query_site_data is sent once and reports a bounded retry_after_seconds.
    let rateLimitedCalls = 0;
    const runtime = dataKeyRuntime({
      now: () => fixedNow,
      providerSleep: async () => {},
      byokFetchImpl: async () => {
        rateLimitedCalls += 1;
        return new Response("Too Many Requests", {
          status: 429,
          headers: { "retry-after": "999999999" },
        });
      },
    });
    try {
      const err = await callExpectError(runtime.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["traffic.visits"],
        max_credits: 3,
      });
      assert.equal(err.code, "RATE_LIMITED");
      assert.equal(err.data?.provider, "quietwinners");
      assert.equal(err.data?.retry_after_seconds, MAX_RETRY_AFTER_SECONDS);
      assert.equal(rateLimitedCalls, 1);
    } finally {
      runtime.close();
    }
  });

  it("blocks path traversal in Similarweb params.rival_site, SSRF URLs in Firecrawl params.url, and invalid hosts across all BYOK adapters", async () => {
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
        params: { rival_site: badHost },
      });
      assert.equal(res.status, "error", `Expected Similarweb to reject params.rival_site="${badHost}"`);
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

  it("handles direct get_task_result 24h expiry, cached failed tasks, SQLite persistence on completion, and a data key that is no longer configured", async () => {
    let remoteCalls = 0;
    const rt = dataKeyRuntime({
      now: () => new Date("2026-12-11T12:00:00.000Z"),
      byokFetchImpl: async (url, init) => {
        remoteCalls += 1;
        const req = readRpc(init);
        assert.equal(String(url), DEFAULT_QUIETWINNERS_DATA_URL);
        assert.equal(init?.headers?.authorization, `Bearer ${DATA_KEY_VALUE}`);
        assert.equal(req.params.name, "get_task_result");
        assert.deepEqual(req.params.arguments, { task_id: "task_direct_done" });
        return mcpJsonResponse(req.id, {
          status: "done",
          task_id: "task_direct_done",
          tool: "query_site_data",
          result: {
            site: "direct.example",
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

      // 2. A failed task kept here comes back as its own error, without asking the remote again.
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
      const failed = await callExpectError(rt.dispatch, "get_task_result", {
        task_id: "task_cached_fail",
      });
      assert.deepEqual(failed, {
        code: "SOURCE_UNAVAILABLE",
        retryable: true,
        message: "Upstream timed out.",
        data: { task_id: "task_cached_fail", tool: "query_site_data" },
      });
      assert.equal(remoteCalls, 0);

      // 3. Direct get_task_result completing a pending query_site_data task persists findings into SQLite.
      rt.siteResearch.saveRemoteTask({
        taskId: "task_direct_done",
        toolName: "query_site_data",
        host: "direct.example",
        questions: ["traffic.rivals"],
        params: { rival_site: "rival-a.example" },
        maxCredits: 2,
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
      assert.equal(rt.siteResearch.getRemoteTask("task_direct_done")?.status, "done");
      const findings = await rt.siteResearch.getFindings("direct.example");
      assert.equal(findings.length, 1);
      assert.equal(findings[0].question, "traffic.rivals");
      assert.equal(findings[0].param, "rival-a.example");
      assert.equal(findings[0].source, "data_service");
      assert.equal(findings[0].extra?.provider, "quietwinners");
      assert.match(findings[0].findingId, /^d-traffic-rivals-[a-f0-9]{12}$/);
      const evidence = await rt.siteResearch.getEvidence("direct.example");
      assert.equal(evidence.length, 1);
      assert.equal(evidence[0].line.source_name, "Quiet Winners data");
    } finally {
      rt.close();
    }

    // 4. Without the data key a saved pending request cannot be read: nothing is sent and it stays pending.
    let keylessCalls = 0;
    const keyless = createLocalRuntime({
      dbPath: ":memory:",
      providersConfigPath: NO_PROVIDERS_FILE,
      playbooksDir: SCRATCH_PLAYBOOKS_DIR,
      env: {},
      now: () => new Date("2026-12-11T12:00:00.000Z"),
      byokFetchImpl: async () => {
        keylessCalls += 1;
        return new Response("should not be called", { status: 200 });
      },
    });
    try {
      keyless.siteResearch.saveRemoteTask({
        taskId: "task_key_removed",
        toolName: "query_site_data",
        host: "direct.example",
        questions: ["traffic.visits"],
        maxCredits: 0,
        status: "pending",
        retryAfterSeconds: 15,
        result: null,
        createdAt: "2026-12-11T11:30:00.000Z",
        updatedAt: "2026-12-11T11:30:00.000Z",
      });
      const err = await callExpectError(keyless.dispatch, "get_task_result", {
        task_id: "task_key_removed",
      });
      assert.equal(err.code, "SERVICE_UNAVAILABLE");
      assert.equal(err.data?.provider, "quietwinners");
      assert.match(err.message, /no longer configured/);
      assert.equal(keylessCalls, 0);
      assert.equal(keyless.siteResearch.getRemoteTask("task_key_removed")?.status, "pending");
    } finally {
      keyless.close();
    }
  });

  it("does not shadow paid social.company_accounts in FreePublicProvider and isolates parameterized findingIds", async () => {
    const freeProvider = new FreePublicProvider(new LocalDataFetcher({ disableExternalApis: true }));
    assert.equal(freeProvider.supportsQuestion("social.company_accounts"), false);
    assert.equal(freeProvider.supportsQuestion("admission.alive"), true);

    const dataCalls = [];
    const rt = dataKeyRuntime({
      byokFetchImpl: async (_url, init) => {
        const req = readRpc(init);
        assert.equal(req.params.name, "query_site_data");
        dataCalls.push(req.params.arguments);
        const q = req.params.arguments.questions[0];
        if (q === "social.company_accounts") {
          return mcpJsonResponse(req.id, {
            status: "done",
            site: "acme.example",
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
          site: "acme.example",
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
      // social.company_accounts routes to Quiet Winners data instead of FreePublicProvider.
      const socOut = await callChecked(rt.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["social.company_accounts"],
      });
      assert.equal(socOut.provider, "quietwinners");
      assert.equal(socOut.results[0].value[0].followers, 18400);

      // Two parameterized traffic.rivals queries produce two distinct valid findings without overwriting each other.
      await callChecked(rt.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["traffic.rivals"],
        params: { rival_site: "rival-a.example" },
      });
      await callChecked(rt.dispatch, "query_site_data", {
        site: "acme.example",
        questions: ["traffic.rivals"],
        params: { rival_site: "rival-b.example" },
      });
      assert.equal(dataCalls.length, 3);
      assert.deepEqual(dataCalls[1].params, { rival_site: "rival-a.example" });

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
      for (const badContent of [
        "{not-valid-json",
        JSON.stringify({ version: 99, cloud: { enabled: false } }),
        // The hosted-account entry was removed and is no longer accepted.
        JSON.stringify({ version: 1, cloud: { enabled: true } }),
      ]) {
        writeFileSync(providersPath, badContent, "utf8");
        const store = new FileProviderConfigStore(providersPath);
        await assert.rejects(() => store.read(), (err) => err instanceof ProvidersConfigError);

        let dataCalls = 0;
        const rt = createLocalRuntime({
          dbPath: ":memory:",
          providersConfigPath: providersPath,
          playbooksDir: SCRATCH_PLAYBOOKS_DIR,
          env: { QUIETWINNERS_API_KEY: DATA_KEY_VALUE },
          byokFetchImpl: async () => {
            dataCalls += 1;
            return new Response("should not be called", { status: 200 });
          },
        });
        try {
          const err = await callExpectError(rt.dispatch, "query_site_data", {
            site: "acme.example",
            questions: ["traffic.visits"],
          });
          assert.equal(err.code, "INVALID_ARGUMENTS");
          assert.equal(
            dataCalls,
            0,
            "Corrupt providers.json must never silently fall back to the environment data key",
          );
        } finally {
          rt.close();
        }

        // CLI status must also exit non-zero instead of silently reporting a default configuration.
        assert.throws(
          () =>
            execFileSync(process.execPath, [CLI_PATH, "status", "--db", dbPath], {
              encoding: "utf8",
              stdio: ["ignore", "pipe", "pipe"],
              env: {
                ...process.env,
                QUIETWINNERS_HOME: tmpDir,
                QUIETWINNERS_PROVIDERS_CONFIG: providersPath,
                QUIETWINNERS_NO_UPDATE_CHECK: "1",
              },
            }),
          (err) => err.status === 1 && String(err.stderr).includes("providers configuration"),
        );
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("never falls back to another provider on an explicit override with a missing key, typo ID, or unsupported question, and rejects invalid overrides on save", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-override-strict-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const store = new FileProviderConfigStore(providersPath);

      // Saving unsupported or typo questionOverrides is rejected immediately.
      await assert.rejects(
        () =>
          store.write({
            version: 1,
            questionOverrides: { "traffic.visits": "ahrefs" },
          }),
        /does not support research item "traffic\.visits"/,
      );
      await assert.rejects(
        () =>
          store.write({
            version: 1,
            questionOverrides: { "traffic.visits": "similar_web" },
          }),
        /unknown provider "similar_web"/,
      );

      // Even if hand-edited on disk, none of missing key / typo / unsupported override may call any provider.
      const cases = [
        {
          label: "missing Similarweb key while a Quiet Winners data key is set",
          config: { version: 1, byok: {}, questionOverrides: { "traffic.visits": "similarweb" } },
          expectedCode: "SERVICE_UNAVAILABLE",
          expectedMatch: /SIMILARWEB_API_KEY|not configured/i,
        },
        {
          label: "typo provider ID",
          config: { version: 1, questionOverrides: { "traffic.visits": "similar_web" } },
          expectedCode: "INVALID_ARGUMENTS",
          expectedMatch: /similar_web/,
        },
        {
          label: "unsupported question override",
          config: {
            version: 1,
            byok: { ahrefs: { enabled: true, apiKey: "ahrefs-key" } },
            questionOverrides: { "traffic.visits": "ahrefs" },
          },
          expectedCode: "INVALID_ARGUMENTS",
          expectedMatch: /does not support/,
        },
        {
          label: "missing Quiet Winners data key while a Similarweb key is set",
          config: {
            version: 1,
            byok: { similarweb: { enabled: true, apiKey: "test-sw-key" } },
            questionOverrides: { "traffic.visits": "quietwinners" },
          },
          env: {},
          expectedCode: "SERVICE_UNAVAILABLE",
          expectedMatch: /QUIETWINNERS_API_KEY|not configured/i,
        },
        {
          label: "Firecrawl override for a question it does not answer",
          config: {
            version: 1,
            byok: { firecrawl: { enabled: true, apiKey: "test-fc-key" } },
            questionOverrides: { "traffic.visits": "firecrawl" },
          },
          expectedCode: "INVALID_ARGUMENTS",
          expectedMatch: /does not support/,
        },
      ];

      for (const tc of cases) {
        writeFileSync(providersPath, `${JSON.stringify(tc.config, null, 2)}\n`, "utf8");
        let providerCalls = 0;
        const rt = createLocalRuntime({
          dbPath: ":memory:",
          providersConfigPath: providersPath,
          playbooksDir: SCRATCH_PLAYBOOKS_DIR,
          env: tc.env ?? { QUIETWINNERS_API_KEY: DATA_KEY_VALUE },
          byokFetchImpl: async () => {
            providerCalls += 1;
            return new Response("should never call any provider", { status: 200 });
          },
        });
        try {
          const err = await callExpectError(rt.dispatch, "query_site_data", {
            site: "acme.example",
            questions: [tc.question ?? "traffic.visits"],
          });
          assert.equal(err.code, tc.expectedCode, `Case "${tc.label}" expected ${tc.expectedCode}`);
          assert.match(err.message, tc.expectedMatch, `Case "${tc.label}" message mismatch`);
          assert.equal(providerCalls, 0, `Case "${tc.label}" must NEVER call another provider`);
        } finally {
          rt.close();
        }
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("persists answered third-party groups at once even when the Quiet Winners data group fails or returns pending", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-partial-persist-"));
    try {
      const providersPath = await writeProvidersConfig(tmpDir, {
        version: 1,
        byok: {
          similarweb: { enabled: true, apiKey: "sw-persist-key" },
          quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
        },
      });

      // Scenario A: Similarweb answers traffic.visits while Quiet Winners data fails search.overview
      // with INSUFFICIENT_CREDITS.
      const fakeFail = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () => similarwebVisitsResponse(77000),
        [DATA_KEY_HOST]: async (_url, init) =>
          mcpErrorResponse(readRpc(init).id, "INSUFFICIENT_CREDITS", "Not enough credits."),
      });
      const rtFail = fileKeyRuntime(providersPath, { byokFetchImpl: fakeFail.fetchImpl });
      try {
        const out = await callChecked(rtFail.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["traffic.visits", "search.overview"],
        });
        assert.equal(fakeFail.count(SIMILARWEB_HOST), 1);
        assert.equal(fakeFail.count(DATA_KEY_HOST), 1);
        assert.equal(out.status, "done");
        assert.ok(out.notices?.some((n) => n.code === "PARTIAL_FAILURE"));
        const visitsRes = out.results.find((r) => r.question === "traffic.visits");
        const searchRes = out.results.find((r) => r.question === "search.overview");
        assert.equal(visitsRes?.status, "ok");
        assert.equal(visitsRes?.value?.low, 77000);
        assert.equal(searchRes?.status, "failed");
        assert.equal(searchRes?.error_code, "SOURCE_UNAVAILABLE");
        assert.match(searchRes?.summary ?? "", /INSUFFICIENT_CREDITS/);

        // The answered Similarweb group MUST already be persisted in SQLite!
        const storedFindings = await rtFail.siteResearch.getFindings("acme.example");
        assert.equal(storedFindings.length, 1);
        assert.equal(storedFindings[0].question, "traffic.visits");
        assert.equal(storedFindings[0].extra?.provider, "similarweb");
      } finally {
        rtFail.close();
      }

      // Scenario B: the Quiet Winners data group comes first and returns pending, yet the Similarweb
      // group STILL executes and persists!
      const fakePending = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () => similarwebVisitsResponse(88000),
        [DATA_KEY_HOST]: async (_url, init) =>
          mcpJsonResponse(readRpc(init).id, {
            status: "pending",
            task_id: "task_mixed_pending_1",
            retry_after_seconds: 15,
          }),
      });
      const rtPending = fileKeyRuntime(providersPath, {
        providerWaitForCompletion: false,
        byokFetchImpl: fakePending.fetchImpl,
      });
      try {
        const out = await callChecked(rtPending.dispatch, "query_site_data", {
          site: "acme.example",
          questions: ["search.overview", "traffic.visits"],
        });
        assert.equal(
          fakePending.count(SIMILARWEB_HOST),
          1,
          "The Similarweb group must still execute when the Quiet Winners data group returns pending",
        );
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

    // 1. All 5 third-party adapters reject arbitrary hosts and unapproved loopback baseUrls with 0 HTTP calls.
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

    // 2. The Quiet Winners data client refuses a non-loopback http:// endpoint before sending the data key.
    const insecureClient = new QuietWinnersDataClient({
      apiUrl: "http://mcp.quietwinners.example/mcp",
      apiKey: "secret-data-key-do-not-send",
      fetchImpl: guardFetch,
    });
    const insecurePoll = await insecureClient.getTaskResult("task_x");
    assert.equal(insecurePoll.type, "error");
    assert.equal(insecurePoll.code, "INVALID_ARGUMENTS");
    const insecureQuery = await insecureClient.querySiteData({
      host: "acme.example",
      questions: ["traffic.visits"],
      maxCredits: 0,
    });
    assert.equal(insecureQuery.type, "error");
    assert.equal(insecureQuery.code, "INVALID_ARGUMENTS");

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

    const tmpDir = mkdtempSync(join(tmpdir(), "qw-json-noleak-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      // 4. providers.json refuses a Quiet Winners data baseUrl that is not the official host over https.
      const baseStore = new FileProviderConfigStore(join(tmpDir, "providers-base.json"));
      for (const baseUrl of ["https://evil.example/mcp", "http://mcp.quietwinners.com/mcp", "http://127.0.0.1:9999/mcp"]) {
        await assert.rejects(
          () =>
            baseStore.write(
              { version: 1, byok: { quietwinners: { enabled: true, apiKey: "k", baseUrl } } },
              { allowLoopbackByok: false },
            ),
          /byok\.quietwinners\.baseUrl/,
          baseUrl,
        );
      }
      await baseStore.write(
        { version: 1, byok: { quietwinners: { enabled: true, apiKey: "k", baseUrl: DEFAULT_QUIETWINNERS_DATA_URL } } },
        { allowLoopbackByok: false },
      );
      await baseStore.write(
        { version: 1, byok: { quietwinners: { enabled: true, apiKey: "k", baseUrl: "http://127.0.0.1:9999/mcp" } } },
        { allowLoopbackByok: true },
      );

      // 5. Malformed providers.json reports only line/column and NEVER leaks secret characters.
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

      const rt = fileKeyRuntime(providersPath);
      try {
        const mcpErr = await callExpectError(rt.dispatch, "query_site_data", {
          site: "acme.example",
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

  it("rejects unsupported free_public and quietwinners questionOverrides and the removed quietwinners_cloud id on save while accepting valid built-in overrides", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-builtin-overrides-"));
    const providersPath = join(tmpDir, "providers.json");
    try {
      const store = new FileProviderConfigStore(providersPath);

      await assert.rejects(
        () =>
          store.write({
            version: 1,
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
            questionOverrides: { "pricing.plans": "quietwinners" },
          }),
        (err) => {
          assert.ok(err instanceof ProvidersConfigError);
          assert.match(err.message, /"quietwinners" does not support research item "pricing\.plans"/);
          return true;
        },
      );

      await assert.rejects(
        () =>
          store.write({
            version: 1,
            questionOverrides: { "traffic.visits": "quietwinners_cloud" },
          }),
        (err) => {
          assert.ok(err instanceof ProvidersConfigError);
          assert.match(err.message, /unknown provider "quietwinners_cloud"/);
          return true;
        },
      );

      await store.write({
        version: 1,
        questionOverrides: {
          "admission.alive": "free_public",
          "ads.libraries": "quietwinners",
          "traffic.visits": "quietwinners",
        },
      });
      const saved = await store.read();
      assert.deepEqual(saved.questionOverrides, {
        "admission.alive": "free_public",
        "ads.libraries": "quietwinners",
        "traffic.visits": "quietwinners",
      });
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("surfaces PARTIAL_FAILURE and guidance on pending multi-provider queries and prefers local remoteTask.host on get_task_result persistence", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-pending-partial-host-"));
    try {
      const providersPath = await writeProvidersConfig(tmpDir, {
        version: 1,
        byok: {
          similarweb: { enabled: true, apiKey: "sw-bad-auth-key" },
          quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
        },
      });

      const fake = hostRoutedFetch({
        [SIMILARWEB_HOST]: async () => new Response("Unauthorized", { status: 401 }),
        [DATA_KEY_HOST]: async (_url, init) => {
          const req = readRpc(init);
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
              site: "spoofed.other.example",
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
      });
      const rt = fileKeyRuntime(providersPath, {
        now: () => new Date("2026-12-11T12:00:00.000Z"),
        providerWaitForCompletion: false,
        byokFetchImpl: fake.fetchImpl,
      });

      try {
        // 1. Mixed query: Quiet Winners data returns pending while the Similarweb group fails with AUTH_INVALID.
        const out = await callChecked(rt.dispatch, "query_site_data", {
          site: "acme.example",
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
        assert.match(checkStep.message ?? "", /AUTH_INVALID/);
        assert.equal(fake.count(SIMILARWEB_HOST), 1);
        assert.equal(fake.count(DATA_KEY_HOST), 1);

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
