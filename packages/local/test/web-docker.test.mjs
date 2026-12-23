import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { request as httpRequest } from "node:http";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CLOUD_ONLY_TOOL_NAMES,
  isMcpToolName,
  MCP_CONTRACT,
  SELF_HOSTED_TOOL_NAMES,
} from "@quietwinners/core";
import * as localPackage from "../dist/index.js";
import {
  createLocalRuntime,
  getSqliteUserVersion,
  LATEST_SCHEMA_VERSION,
  loadLocalConfig,
  runSqliteMigrations,
  SQLITE_MIGRATIONS,
  SqliteSiteResearchStore,
  startLocalHttpServer,
} from "../dist/index.js";
import {
  IpRateLimiter,
  isExactMatchingLocalOrigin,
  parsePublicOriginUrl,
  parseTrustedProxyConfig,
  resolveClientIp,
  validateAuthToken,
} from "../dist/server/security.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST_INDEX_PATH = join(HERE, "..", "dist", "index.js");
const CLI_PATH = join(HERE, "..", "dist", "cli.js");

// Not in the contract yet, so every server answers them as unknown tools.
const WATCH_TOOL_NAMES = [
  "get_watch_updates",
  "get_watchlist",
  "update_watchlist",
  "record_watch_feedback",
];
const LOCAL_CONFIG_KEYS = [
  "dataDir",
  "dbPath",
  "mediaDir",
  "playbooksDir",
  "providersConfigPath",
  "publicDns",
  "viewerOrigin",
];

function rawHttpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(options, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          text: Buffer.concat(chunks).toString("utf8"),
        });
      });
    });
    req.on("error", reject);
    if (body !== null) {
      req.write(typeof body === "string" ? body : JSON.stringify(body));
    }
    req.end();
  });
}

/** POSTs a JSON body to the dashboard API with a same-origin Origin header unless another origin is given. */
function postJson(baseUrl, path, body, origin = baseUrl) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function privateFinding(question, findingId, value, statement, asOf) {
  return {
    layer: "private",
    findingId,
    question,
    param: null,
    level: "quick",
    status: "supported",
    state: "valid",
    claimType: "verified",
    value,
    statement,
    subItems: null,
    extra: null,
    evidenceNos: [],
    source: "local",
    planId: null,
    assignmentId: null,
    asOf,
    registryVersion: "1.4.0",
  };
}

/**
 * Stands in for the hosted data endpoint: records where each key was sent and rejects it,
 * so nothing ever leaves the machine.
 */
function recordingDataFetch() {
  const calls = [];
  return {
    calls,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), authorization: init?.headers?.authorization ?? null });
      return new Response("Unauthorized", { status: 401 });
    },
  };
}

/** Waits for `quietwinners serve --mcp` to print its MCP endpoint and loopback Bearer token. */
function waitForServeMcp(child, timeoutMs = 15_000) {
  return new Promise((resolveReady, rejectReady) => {
    let stdout = "";
    let stderr = "";
    let timer = null;
    const onStderr = (chunk) => {
      stderr += chunk.toString("utf8");
    };
    const finish = (error, value) => {
      clearTimeout(timer);
      child.stdout.off("data", onStdout);
      child.stderr.off("data", onStderr);
      child.off("exit", onExit);
      if (error) rejectReady(error);
      else resolveReady(value);
    };
    // Require the trailing newline so a token split across two chunks is never read half-way.
    const onStdout = (chunk) => {
      stdout += chunk.toString("utf8");
      const mcpUrl = /Local Streamable HTTP MCP endpoint enabled at (\S+)\n/.exec(stdout)?.[1];
      const token = /MCP Authorization header: Bearer (\S+)\n/.exec(stdout)?.[1];
      if (mcpUrl && token) finish(null, { mcpUrl, token });
    };
    const onExit = (code) =>
      finish(new Error(`serve --mcp exited early with code ${code}: ${stdout}${stderr}`));
    timer = setTimeout(
      () => finish(new Error(`serve --mcp did not start in ${timeoutMs} ms: ${stdout}${stderr}`)),
      timeoutMs,
    );
    child.stdout.on("data", onStdout);
    child.stderr.on("data", onStderr);
    child.on("exit", onExit);
  });
}

async function stopChild(child, timeoutMs = 5_000) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolveExit) => child.once("exit", resolveExit));
  child.kill("SIGTERM");
  const killTimer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
  await exited;
  clearTimeout(killTimer);
}

describe("SQLite schema migrations and local comparison diffs", () => {
  it("migrates a v1 database to the latest schema (v7) without data loss, creates no local watch tables, and adds remote_tasks.max_credits, playbook_notes, playbook_verifications, and teardowns.timeline_json", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-sqlite-v3-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      assert.equal(LATEST_SCHEMA_VERSION, 7);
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

      // Create a genuine v1 database using only migration v1.
      const v1Db = new DatabaseSync(dbPath);
      const v1Only = SQLITE_MIGRATIONS.filter((m) => m.version === 1);
      assert.equal(runSqliteMigrations(v1Db, v1Only), 1);
      v1Db
        .prepare("INSERT INTO meta (key, value) VALUES (?, ?)")
        .run("billing_hmac_secret", "v1-secret-preserved");
      v1Db
        .prepare(
          `INSERT INTO projects VALUES (
            'proj_v1keep', 'V1 Project', 'v1.example', 'Preserved pitch', 'launched',
            '["US"]', '["en"]', 'low', '["seo"]', '{}', '[]', 'active', 1,
            '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'local_mcp'
          )`,
        )
        .run();
      v1Db
        .prepare(
          `INSERT INTO remote_tasks VALUES (
            'task_v1_keep', 'query_site_data', 'v1.example', '["traffic.visits"]', '{}',
            'pending', 15, NULL, '2026-12-11T09:00:00.000Z', '2026-12-11T09:00:00.000Z'
          )`,
        )
        .run();
      v1Db
        .prepare(
          `INSERT INTO plans VALUES (
            'plan_v1', 'v1.example', 'jti_v1', 'active', 'full', '[]', '[]', '{"browser":false,"subagents":false}',
            NULL, '1.0.0', 'local', 0, 0, 0, 0, '{"required":{},"background":{},"not_tested":{},"cards":[],"notes":[]}',
            NULL, NULL, NULL, '2026-12-10T08:00:00.000Z', NULL
          )`,
        )
        .run();
      assert.equal(getSqliteUserVersion(v1Db), 1);
      assert.equal(
        v1Db
          .prepare("PRAGMA table_info(remote_tasks)")
          .all()
          .some((c) => c.name === "max_credits"),
        false,
      );
      v1Db.close();

      // Opening with the current store applies v2 (graph tables and site diffs), v3 (max_credits), and v4 (playbook_notes).
      const store = new SqliteSiteResearchStore({ dbPath });
      try {
        assert.equal(store.getSchemaVersion(), LATEST_SCHEMA_VERSION);
        assert.equal(store.getOrCreateSecret("billing_hmac_secret"), "v1-secret-preserved");
        assert.equal((await store.getProjectById("proj_v1keep"))?.name, "V1 Project");
        const keptPlan = await store.findOpenPlan("v1.example");
        assert.equal(keptPlan?.id, "plan_v1");
        assert.equal(keptPlan?.lastActiveAt, "2026-12-10T08:00:00.000Z", "Plans from before v7 were last active when they were made");
        const keptTask = store.getRemoteTask("task_v1_keep");
        assert.equal(keptTask?.host, "v1.example");
        assert.equal(keptTask?.status, "pending");
        assert.deepEqual(keptTask?.questions, ["traffic.visits"]);
        assert.equal(keptTask?.maxCredits, null, "Rows from before v3 have no recorded credit cap");
        assert.ok(
          store.db
            .prepare("PRAGMA table_info(remote_tasks)")
            .all()
            .some((c) => c.name === "max_credits"),
          "Migration v3 must add remote_tasks.max_credits",
        );

        const schemaObjects = store.db
          .prepare("SELECT type, name FROM sqlite_master WHERE type IN ('table', 'index')")
          .all();
        const tables = schemaObjects.filter((r) => r.type === "table").map((r) => String(r.name));
        for (const t of ["site_observations", "site_diffs", "site_aliases"]) {
          assert.ok(tables.includes(t), `Expected v2 table ${t} to exist`);
          const count = store.db.prepare(`SELECT COUNT(*) AS cnt FROM ${t}`).get().cnt;
          assert.equal(Number(count), 0, `Table ${t} must be empty after fresh migration`);
        }
        assert.deepEqual(
          schemaObjects.map((r) => String(r.name)).filter((name) => /watch/i.test(name)),
          [],
          "No migration may create local watch tables or indexes",
        );

        // The new column is usable on the migrated table.
        store.saveRemoteTask({
          taskId: "task_v3_capped",
          toolName: "query_site_data",
          host: "v1.example",
          questions: ["traffic.visits"],
          params: {},
          maxCredits: 25,
          status: "pending",
          retryAfterSeconds: 15,
          result: null,
          createdAt: "2026-12-12T09:00:00.000Z",
          updatedAt: "2026-12-12T09:00:00.000Z",
        });
        assert.equal(store.getRemoteTask("task_v3_capped")?.maxCredits, 25);

        // Verify site_aliases canonical resolution.
        store.upsertSiteAlias("app.acme.example", "acme.example", "subdomain_alias");
        assert.equal(store.resolveCanonicalHost("app.acme.example"), "acme.example");
        assert.equal(store.listSiteAliases("acme.example").length, 1);

        // Verify local comparison diff recording writes clean site_diffs only on change.
        await store.writeFinding(
          "acme.example",
          privateFinding(
            "pricing.plans",
            "d-pricing-plans",
            [
              { plan: "Free", price: 0, currency: "USD", period: "month" },
              { plan: "Pro", price: 29, currency: "USD", period: "month" },
            ],
            "Free $0/mo and Pro $29/mo.",
            "2026-11-15",
          ),
        );

        // First comparison establishes baseline observation only (0 diffs).
        const firstDiffs = store.recordLocalComparisonDiffs("acme.example", {
          now: new Date("2026-11-15T12:00:00.000Z"),
        });
        assert.equal(firstDiffs.length, 0);
        assert.equal(store.listSiteObservations("acme.example").length, 1);

        // Re-run with updated pricing -> records structured pricing_changed diff.
        await store.writeFinding(
          "acme.example",
          privateFinding(
            "pricing.plans",
            "d-pricing-plans",
            [{ plan: "Pro", price: 49, currency: "USD", period: "month" }],
            "Pro increased to $49/mo and Free tier removed.",
            "2026-12-11",
          ),
        );
        const secondDiffs = store.recordLocalComparisonDiffs("acme.example", {
          now: new Date("2026-12-11T12:00:00.000Z"),
        });
        assert.equal(secondDiffs.length, 1);
        assert.equal(secondDiffs[0].diffType, "pricing_changed");
        assert.equal(secondDiffs[0].dataMonth, "2026-12");
        assert.ok(secondDiffs[0].structuredDiff);
        assert.equal(secondDiffs[0].structuredDiff.rows.length, 2);

        // Running comparison again without further changes is idempotent (0 new diffs).
        const thirdDiffs = store.recordLocalComparisonDiffs("acme.example", {
          now: new Date("2026-12-11T13:00:00.000Z"),
        });
        assert.equal(thirdDiffs.length, 0);
      } finally {
        store.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("migrates a v2 database to v3 keeping remote tasks and recorded diffs", () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-sqlite-v2-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      const v2Db = new DatabaseSync(dbPath);
      assert.equal(
        runSqliteMigrations(
          v2Db,
          SQLITE_MIGRATIONS.filter((m) => m.version <= 2),
        ),
        2,
      );
      v2Db
        .prepare(
          `INSERT INTO remote_tasks VALUES (
            'task_v2_keep', 'query_site_data', 'v2.example', '["search.overview"]', '{}',
            'done', NULL, '{"status":"done"}', '2026-12-11T09:00:00.000Z', '2026-12-11T09:05:00.000Z'
          )`,
        )
        .run();
      v2Db
        .prepare(
          `INSERT INTO site_diffs (id, host, diff_type, question, data_month, summary, created_at)
           VALUES ('ldiff_v2_keep', 'v2.example', 'pricing_changed', 'pricing.plans', '2026-12',
                   'Pro went from $29 to $49.', '2026-12-11T09:00:00.000Z')`,
        )
        .run();
      v2Db.close();

      const store = new SqliteSiteResearchStore({ dbPath });
      try {
        assert.equal(store.getSchemaVersion(), LATEST_SCHEMA_VERSION);
        const kept = store.getRemoteTask("task_v2_keep");
        assert.equal(kept?.status, "done");
        assert.deepEqual(kept?.result, { status: "done" });
        assert.equal(kept?.maxCredits, null);
        assert.deepEqual(
          store.listSiteDiffs({ host: "v2.example" }).map((d) => [d.id, d.summary]),
          [["ldiff_v2_keep", "Pro went from $29 to $49."]],
        );
      } finally {
        store.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Self-hosted MCP boundary: watch tools are part of the cloud version", () => {
  it("serve --mcp lists only the self-hosted tools with local instructions and answers watch tool calls as unknown tools", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-serve-mcp-"));
    // A clean environment keeps any keys from the developer's shell out of the child process.
    const child = spawn(
      process.execPath,
      [CLI_PATH, "serve", "--mcp", "--port", "0", "--db", join(tmpDir, "quietwinners.db")],
      {
        env: {
          PATH: process.env.PATH ?? "",
          ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
          QUIETWINNERS_HOME: tmpDir,
          QUIETWINNERS_NO_UPDATE_CHECK: "1",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    try {
      const { mcpUrl, token } = await waitForServeMcp(child);
      const rpc = async (id, method, params) => {
        const res = await fetch(mcpUrl, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) }),
        });
        assert.equal(res.status, 200, `${method} must answer 200`);
        return res.json();
      };

      const init = await rpc(1, "initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "self-host-test", version: "0.0.0" },
      });
      assert.equal(init.result.instructions, MCP_CONTRACT.localInstructions);

      const listed = (await rpc(2, "tools/list")).result.tools.map((t) => t.name);
      assert.equal(listed.length, 18);
      assert.deepEqual([...listed].sort(), [...SELF_HOSTED_TOOL_NAMES].sort());
      for (const name of CLOUD_ONLY_TOOL_NAMES) {
        assert.equal(listed.includes(name), false, `serve --mcp must not list cloud-only tool ${name}`);
      }

      let id = 3;
      for (const name of WATCH_TOOL_NAMES) {
        const args = name === "update_watchlist" ? { action: "upsert", site: "rival.example" } : {};
        const reply = await rpc(id, "tools/call", { name, arguments: args });
        id += 1;
        assert.equal(reply.result, undefined, `${name} must not run on a self-hosted server`);
        assert.equal(reply.error?.code, -32602);
        assert.equal(reply.error?.message, `Unknown tool: ${name}`);
      }
    } finally {
      await stopChild(child);
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("knows no watch tools and keeps no hosted-account or local watchlist surface", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-no-watch-"));
    const dataFetch = recordingDataFetch();
    const ambientEnv = {
      QUIETWINNERS_TOKEN: "fake-ambient-token-0001",
      QUIETWINNERS_API_URL: "https://mcp.quietwinners.com/mcp",
    };
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: join(tmpDir, "providers.json"),
      playbooksDir: join(tmpDir, "playbooks"),
      env: ambientEnv,
      byokFetchImpl: dataFetch.fetchImpl,
    });
    try {
      for (const name of WATCH_TOOL_NAMES) assert.equal(isMcpToolName(name), false, name);

      // No hosted-account connection: no token or endpoint in the config and no cloud client.
      assert.deepEqual(Object.keys(rt.config).sort(), LOCAL_CONFIG_KEYS);
      assert.deepEqual(Object.keys(loadLocalConfig({}, ambientEnv)).sort(), LOCAL_CONFIG_KEYS);
      assert.equal(rt.remote, undefined);
      assert.equal(rt.updateCloudCredentials, undefined);
      for (const removed of [
        "writeStoredConfig",
        "RemoteMcpClient",
        "applyCloudSettingsUpdate",
        "buildWatchlistPayload",
      ]) {
        assert.equal(localPackage[removed], undefined, `${removed} must no longer be exported`);
      }
      for (const removed of [
        "upsertLocalWatch",
        "listLocalWatches",
        "getLocalWatchByHost",
        "getLocalWatchById",
        "getLinkedProjectIdsForHost",
      ]) {
        assert.equal(rt.siteResearch[removed], undefined, `${removed} must no longer exist`);
      }

      // A paid question without a data key is refused and nothing is sent anywhere.
      const out = await rt.dispatch("query_site_data", {
        site: "rival.example",
        questions: ["team_data.headcount"],
      });
      assert.equal(out.type, "error");
      assert.equal(out.code, "SERVICE_UNAVAILABLE");
      assert.equal(dataFetch.calls.length, 0);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Local dashboard JSON APIs, secret redaction, and non-loopback HTTP security", () => {
  it("enforces strict /health payload, POST+Origin on all mutations, secret redaction, and SPA serving in loopback mode", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-web-api-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const providersPath = join(tmpDir, "providers.json");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });
    writeFileSync(
      join(playbooksDir, "seo-tools.md"),
      "---\ntitle: Free SEO Tools\nsummary: Build focused utility pages.\ntags: [programmatic_seo]\n---\n\n# Free SEO Tools\n\nShip utilities.\n",
      "utf8",
    );

    const rt = createLocalRuntime({
      dbPath,
      providersConfigPath: providersPath,
      playbooksDir,
      env: {},
    });
    const srv = await startLocalHttpServer(rt, {
      host: "127.0.0.1",
      port: 0,
      enableMcp: true,
      env: {},
    });

    try {
      // 1. /health returns strictly { "ok": true } with zero extra keys.
      const healthRes = await fetch(`${srv.url}/health`);
      assert.equal(healthRes.status, 200);
      assert.deepEqual(await healthRes.json(), { ok: true });

      // 2. SPA routes return 200 HTML referencing built /assets/ bundle.
      for (const path of ["/", "/matrix", "/brief", "/sites", "/library", "/playbooks", "/settings"]) {
        const res = await fetch(`${srv.url}${path}`);
        assert.equal(res.status, 200, `Expected 200 on ${path}`);
        const html = await res.text();
        assert.ok(html.includes('<div id="root"></div>'));
        const jsMatch = html.match(/src="(\/assets\/[^"]+\.js)"/);
        assert.ok(jsMatch?.[1], `Expected built JS asset link on ${path}`);
        if (path === "/") {
          const assetRes = await fetch(`${srv.url}${jsMatch[1]}`);
          assert.equal(assetRes.status, 200);
          assert.match(assetRes.headers.get("content-type") ?? "", /javascript/);
          // The shipped dashboard only calls API routes that still exist.
          const bundle = await assetRes.text();
          for (const removedRoute of ["/api/watchlist", "/api/watch-feedback", "/api/settings/cloud"]) {
            assert.equal(bundle.includes(removedRoute), false, `Bundle must not call ${removedRoute}`);
          }
          assert.ok(bundle.includes("/api/site-diffs/archive"));
        }
      }

      // The watchlist page is gone: /watchlist falls through like any unknown path.
      const unknownPage = await fetch(`${srv.url}/no-such-page`);
      const watchlistPage = await fetch(`${srv.url}/watchlist`);
      assert.equal(unknownPage.status, 404);
      assert.equal(watchlistPage.status, unknownPage.status);
      assert.equal(await watchlistPage.text(), await unknownPage.text());

      // 3. State-mutating and config-writing endpoints reject GET/PUT with 405 and missing/bad Origin with 403.
      for (const mutPath of [
        "/api/settings/providers",
        "/api/site-diffs/archive",
        "/api/preferences",
        "/api/sites/example.com/query",
        "/api/sites/example.com/compare",
        "/api/projects/proj_1/update",
        "/api/projects/proj_1/dispositions",
        "/api/projects/proj_1/logs",
      ]) {
        const getRes = await fetch(`${srv.url}${mutPath}`, { method: "GET" });
        assert.equal(getRes.status, 405, `GET ${mutPath} must return 405`);
        const putRes = await fetch(`${srv.url}${mutPath}`, {
          method: "PUT",
          headers: { origin: srv.url, "content-type": "application/json" },
          body: "{}",
        });
        assert.equal(putRes.status, 405, `PUT ${mutPath} must return 405`);

        const noOrigin = await fetch(`${srv.url}${mutPath}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        assert.equal(noOrigin.status, 403, `POST ${mutPath} without Origin must return 403`);

        const badOrigin = await fetch(`${srv.url}${mutPath}`, {
          method: "POST",
          headers: { origin: "https://evil.example", "content-type": "application/json" },
          body: "{}",
        });
        assert.equal(badOrigin.status, 403, `POST ${mutPath} with bad Origin must return 403`);
      }
      // Creating a project (the GET side lists them) needs a same-origin Origin too.
      const noOriginProject = await fetch(`${srv.url}/api/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "No Origin Project" }),
      });
      assert.equal(noOriginProject.status, 403);

      // 4. Create project, list local playbooks, and update provider keys without echoing plaintext.
      const createProj = await fetch(`${srv.url}/api/projects`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ name: "Dashboard Test Project", color: "#783afb" }),
      });
      assert.equal(createProj.status, 200);
      const createdJson = await createProj.json();
      assert.ok(createdJson.project_id.startsWith("proj_"));

      // The bootstrap payload carries no hosted-account connection and no watchlist count.
      const boot = await (await fetch(`${srv.url}/api/bootstrap`)).json();
      assert.equal(boot.schemaVersion, LATEST_SCHEMA_VERSION);
      assert.equal("connection" in boot, false);
      assert.equal("watchesCount" in boot, false);
      assert.equal(boot.diffsCount, 0);
      assert.ok(boot.projects.some((p) => p.project_id === createdJson.project_id));

      const pbList = await (await fetch(`${srv.url}/api/playbooks`)).json();
      assert.equal(pbList.items.length, 1);
      assert.equal(pbList.items[0].slug, "seo-tools");
      assert.deepEqual(pbList.items[0].tags.map((t) => t.key), ["programmatic_seo"]);
      assert.ok(pbList.audit && pbList.audit.total_playbooks === 1);
      assert.equal(pbList.audit.draft_count, 1);

      const pbDetail = await (await fetch(`${srv.url}/api/playbooks/seo-tools`)).json();
      assert.equal(pbDetail.playbook.title, "Free SEO Tools");
      assert.ok(pbDetail.content && Array.isArray(pbDetail.content.tags));
      assert.ok(pbDetail.detail && pbDetail.detail.content);
      assert.equal(pbDetail.baseVersion, 1);
      assert.equal(pbDetail.location, "seo-tools.md");

      // Private ID resolution also works cleanly on GET /api/playbooks/:id
      const pbDetailByPrivateId = await (
        await fetch(`${srv.url}/api/playbooks/${encodeURIComponent(pbDetail.playbook.id)}`)
      ).json();
      assert.equal(pbDetailByPrivateId.playbook.title, "Free SEO Tools");

      // A page names the playbooks it links to, the one that replaced it included, and only local ones.
      const draft = { entry_kind: "tactic", knowledge_status: "draft", evidence_level: "L5", tags: [] };
      const successor = await rt.ports.privatePlaybooks.createPrivatePlaybook({
        title: "Calculator pages",
        summary: "Answer the query on the page.",
        content: { ...draft, notes: "Second take." },
      });
      assert.equal(successor.ok, true, JSON.stringify(successor));
      const successorId = successor.playbook.privatePlaybookId;
      const retired = await rt.ports.privatePlaybooks.createPrivatePlaybook({
        title: "Static guides",
        summary: "Publish guides.",
        content: {
          ...draft,
          knowledge_status: "superseded",
          notes: "First take.",
          superseded: { at: "2026-12-01", reason: "Calculators convert better.", by: successorId },
          related: [{ id: pbDetail.playbook.id, why: "Same audience" }, { id: "pb_official_one", why: "Forked" }],
        },
      });
      assert.equal(retired.ok, true, JSON.stringify(retired));
      const retiredDetail = await (
        await fetch(`${srv.url}/api/playbooks/${encodeURIComponent(retired.playbook.privatePlaybookId)}`)
      ).json();
      assert.deepEqual(
        Object.entries(retiredDetail.related).map(([id, item]) => [id, item.title]).sort(),
        [[pbDetail.playbook.id, "Free SEO Tools"], [successorId, "Calculator pages"]].sort(),
      );

      // Lossless YAML and Markdown export endpoints with strict validation & security headers
      const yamlExportRes = await fetch(`${srv.url}/api/playbooks/seo-tools/export?format=yaml`);
      assert.equal(yamlExportRes.status, 200);
      assert.match(yamlExportRes.headers.get("content-type") ?? "", /yaml/i);
      assert.match(yamlExportRes.headers.get("content-disposition") ?? "", /attachment; filename="seo-tools\.yaml"/);
      assert.equal(yamlExportRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(yamlExportRes.headers.get("content-security-policy"), "default-src 'none'; sandbox");
      const yamlBody = await yamlExportRes.text();
      assert.ok(yamlBody.includes("title: Free SEO Tools") || yamlBody.includes('title: "Free SEO Tools"'));

      const mdExportRes = await fetch(`${srv.url}/api/playbooks/seo-tools/export?format=md`);
      assert.equal(mdExportRes.status, 200);
      assert.match(mdExportRes.headers.get("content-type") ?? "", /text\/markdown/i);
      assert.match(mdExportRes.headers.get("content-disposition") ?? "", /attachment; filename="seo-tools\.md"/);
      const mdBody = await mdExportRes.text();
      assert.ok(mdBody.includes("---"));
      assert.ok(mdBody.includes("Free SEO Tools"));

      // Invalid export format, invalid traversal ID, missing playbook, and non-GET method are rejected
      const badFormatRes = await fetch(`${srv.url}/api/playbooks/seo-tools/export?format=html`);
      assert.equal(badFormatRes.status, 400);
      const badIdRes = await fetch(`${srv.url}/api/playbooks/..%2Fetc/export?format=yaml`);
      assert.equal(badIdRes.status, 400);
      const missingExportRes = await fetch(`${srv.url}/api/playbooks/does-not-exist/export?format=yaml`);
      assert.equal(missingExportRes.status, 404);
      const postExportRes = await fetch(`${srv.url}/api/playbooks/seo-tools/export?format=yaml`, {
        method: "POST",
        headers: { origin: srv.url },
      });
      assert.equal(postExportRes.status, 405);

      const secretByokKey = "similarweb_fake_secret_key_xyz123456";
      const saveByokRes = await postJson(srv.url, "/api/settings/providers", {
        providerId: "similarweb",
        enabled: true,
        apiKey: secretByokKey,
      });
      assert.equal(saveByokRes.status, 200);
      const saveByokText = await saveByokRes.text();
      assert.equal(saveByokText.includes(secretByokKey), false, "BYOK API key must never be echoed");

      const secretDataKey = "data_key_fake_secret_key_abc987654";
      const saveDataKeyRes = await postJson(srv.url, "/api/settings/providers", {
        providerId: "quietwinners",
        enabled: true,
        apiKey: secretDataKey,
      });
      assert.equal(saveDataKeyRes.status, 200);
      const saveDataKeyText = await saveDataKeyRes.text();
      assert.equal(saveDataKeyText.includes(secretDataKey), false, "Quiet Winners data key must never be echoed");

      const settingsReadText = await (await fetch(`${srv.url}/api/settings`)).text();
      assert.equal(settingsReadText.includes(secretByokKey), false);
      assert.equal(settingsReadText.includes(secretDataKey), false);
      const parsedSettings = JSON.parse(settingsReadText);
      assert.deepEqual(Object.keys(parsedSettings).sort(), ["byokDetails", "providers", "storage"]);
      assert.equal("cloud" in parsedSettings.providers, false);
      assert.equal(parsedSettings.byokDetails.find((b) => b.id === "similarweb")?.configured, true);
      const dataDetail = parsedSettings.byokDetails.find((b) => b.id === "quietwinners");
      assert.equal(dataDetail?.displayName, "Quiet Winners data");
      assert.equal(dataDetail?.envVar, "QUIETWINNERS_API_KEY");
      assert.equal(dataDetail?.keyUrl, "https://quietwinners.com/api-tokens");
      assert.equal(dataDetail?.configured, true);
      assert.equal(dataDetail?.source, "config");
      assert.equal(parsedSettings.providers.byok.quietwinners?.configured, true);
      assert.equal(parsedSettings.storage.schemaVersion, LATEST_SCHEMA_VERSION);
      if (process.platform !== "win32") {
        assert.equal(statSync(providersPath).mode & 0o777, 0o600);
      }
      // Nothing writes a hosted-account config file any more.
      assert.equal(existsSync(join(tmpDir, "config.json")), false);
    } finally {
      await srv.close();
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces non-loopback startup requirements, Host/Origin validation, Secure cookies, login rate limits, and Bearer /mcp", async () => {
    const rt = createLocalRuntime({ dbPath: ":memory:", env: {} });
    const strongToken = "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0";

    try {
      // 1. Refuse non-loopback startup when missing either QUIETWINNERS_AUTH_TOKEN or QUIETWINNERS_PUBLIC_URL or invalid values.
      await assert.rejects(
        () => startLocalHttpServer(rt, { host: "0.0.0.0", port: 0, env: {} }),
        /Refusing to bind local viewer to non-loopback address/,
      );
      await assert.rejects(
        () =>
          startLocalHttpServer(rt, {
            host: "0.0.0.0",
            port: 0,
            authToken: strongToken,
            env: {},
          }),
        /QUIETWINNERS_PUBLIC_URL/,
      );
      await assert.rejects(
        () =>
          startLocalHttpServer(rt, {
            host: "0.0.0.0",
            port: 0,
            publicUrl: "https://qw.example.com",
            env: {},
          }),
        /QUIETWINNERS_AUTH_TOKEN/,
      );
      await assert.rejects(
        () =>
          startLocalHttpServer(rt, {
            host: "0.0.0.0",
            port: 0,
            authToken: "too-short-token-under-32-chars",
            publicUrl: "https://qw.example.com",
            env: {},
          }),
        /QUIETWINNERS_AUTH_TOKEN/,
      );
      await assert.rejects(
        () =>
          startLocalHttpServer(rt, {
            host: "0.0.0.0",
            port: 0,
            authToken: strongToken,
            publicUrl: "https://qw.example.com/subpath",
            env: {},
          }),
        /QUIETWINNERS_PUBLIC_URL/,
      );

      // Seed a private site to verify unauthenticated / does not leak it.
      await rt.siteResearch.writeFinding("secret-rival.example", {
        layer: "private",
        findingId: "f-sec",
        question: "admission.identity",
        param: null,
        level: "quick",
        status: "supported",
        state: "valid",
        claimType: "verified",
        value: "Secret",
        statement: "Private research record",
        subItems: null,
        extra: null,
        evidenceNos: [],
        source: "local",
        planId: null,
        assignmentId: null,
        asOf: "2026-12-11",
        registryVersion: "1.4.0",
      });

      // 2. Start hardened non-loopback server with HTTPS QUIETWINNERS_PUBLIC_URL.
      const srv = await startLocalHttpServer(rt, {
        host: "0.0.0.0",
        port: 0,
        enableMcp: true,
        authToken: strongToken,
        publicUrl: "https://qw.example.com",
        loginRateLimitMax: 3,
        loginRateLimitWindowMs: 60_000,
        env: {},
      });

      try {
        assert.equal(srv.mode, "remote");
        assert.equal(srv.url, "https://qw.example.com");

        // Host header mismatch -> 403 on /, /api/*, /mcp, and forged /health.
        const badHost = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/",
          method: "GET",
          headers: { Host: "evil.example.com" },
        });
        assert.equal(badHost.status, 403);

        const loopbackHostOnRoot = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/",
          method: "GET",
          headers: { Host: `127.0.0.1:${srv.port}` },
        });
        assert.equal(loopbackHostOnRoot.status, 403);

        const forgedHealth = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/health",
          method: "GET",
          headers: { Host: "evil.example.com" },
        });
        assert.equal(forgedHealth.status, 403);

        // /health accepts public host AND loopback probe, always returning strictly { "ok": true }.
        const publicHealth = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/health",
          method: "GET",
          headers: { Host: "qw.example.com" },
        });
        assert.equal(publicHealth.status, 200);
        assert.deepEqual(JSON.parse(publicHealth.text), { ok: true });

        const containerProbeHealth = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/health",
          method: "GET",
          headers: { Host: `127.0.0.1:${srv.port}` },
        });
        assert.equal(containerProbeHealth.status, 200);
        assert.deepEqual(JSON.parse(containerProbeHealth.text), { ok: true });

        // Unauthenticated GET / leaks zero private hosts; /api/bootstrap returns 401.
        const unauthRoot = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/",
          method: "GET",
          headers: { Host: "qw.example.com" },
        });
        assert.equal(unauthRoot.status, 200);
        assert.equal(unauthRoot.text.includes("secret-rival.example"), false);

        const unauthApi = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/api/bootstrap",
          method: "GET",
          headers: { Host: "qw.example.com" },
        });
        assert.equal(unauthApi.status, 401);

        // Login rejects GET (405), missing Origin (403), mismatched Origin (403).
        const getLogin = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/api/auth/login",
          method: "GET",
          headers: { Host: "qw.example.com" },
        });
        assert.equal(getLogin.status, 405);

        const noOriginLogin = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/api/auth/login",
            method: "POST",
            headers: { Host: "qw.example.com", "Content-Type": "application/json" },
          },
          { token: strongToken },
        );
        assert.equal(noOriginLogin.status, 403);

        const badOriginLogin = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/api/auth/login",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              Origin: "https://attacker.example",
              "Content-Type": "application/json",
            },
          },
          { token: strongToken },
        );
        assert.equal(badOriginLogin.status, 403);

        // Valid login sets HttpOnly; SameSite=Lax; Secure cookie on https:// public URL.
        const goodLogin = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/api/auth/login",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              Origin: "https://qw.example.com",
              "Content-Type": "application/json",
            },
          },
          { token: strongToken },
        );
        assert.equal(goodLogin.status, 200);
        const setCookie = String(goodLogin.headers["set-cookie"]?.[0] ?? "");
        assert.ok(setCookie.startsWith("quietwinners_session="));
        assert.ok(setCookie.includes("HttpOnly"));
        assert.ok(setCookie.includes("SameSite=Lax"));
        assert.ok(setCookie.includes("Secure"), `Expected Secure cookie on https://, got: ${setCookie}`);
        const cookiePair = setCookie.split(";")[0];

        // Authenticated request with session cookie succeeds.
        const authedBoot = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/api/bootstrap",
          method: "GET",
          headers: { Host: "qw.example.com", Cookie: cookiePair },
        });
        assert.equal(authedBoot.status, 200);
        assert.ok(authedBoot.text.includes("secret-rival.example"));

        // /mcp requires constant-time Authorization: Bearer <QUIETWINNERS_AUTH_TOKEN>.
        // Test /mcp valid Bearer before exhausting the shared auth failure bucket for this IP.
        const mcpRequest = (headers) => ({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/mcp",
          method: "POST",
          headers: { Host: "qw.example.com", "Content-Type": "application/json", ...headers },
        });
        const authedMcp = await rawHttpRequest(
          mcpRequest({ Authorization: `Bearer ${strongToken}` }),
          { jsonrpc: "2.0", id: 1, method: "ping" },
        );
        assert.equal(authedMcp.status, 200);

        // The container's /mcp lists only the self-hosted tools and treats watch tools as unknown.
        const remoteToolsList = await rawHttpRequest(
          mcpRequest({ Authorization: `Bearer ${strongToken}` }),
          { jsonrpc: "2.0", id: 2, method: "tools/list" },
        );
        assert.equal(remoteToolsList.status, 200);
        assert.deepEqual(
          JSON.parse(remoteToolsList.text).result.tools.map((t) => t.name).sort(),
          [...SELF_HOSTED_TOOL_NAMES].sort(),
        );
        const remoteWatchCall = await rawHttpRequest(
          mcpRequest({ Authorization: `Bearer ${strongToken}` }),
          {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: { name: "update_watchlist", arguments: { action: "upsert", site: "rival.example" } },
          },
        );
        assert.equal(remoteWatchCall.status, 200);
        assert.equal(JSON.parse(remoteWatchCall.text).error?.message, "Unknown tool: update_watchlist");

        const unauthMcp = await rawHttpRequest(mcpRequest({}), { jsonrpc: "2.0", id: 1, method: "ping" });
        assert.equal(unauthMcp.status, 401);

        // Unified auth failure rate limit (limit=3; 1 failure from unauthApi + 1 from unauthMcp -> 1 more failure allowed, next returns 429 across login, /api, and /mcp).
        const wrong1 = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/api/auth/login",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              Origin: "https://qw.example.com",
              "Content-Type": "application/json",
            },
          },
          { token: "wrong-token-value" },
        );
        assert.equal(wrong1.status, 401);

        const rateLimitedLogin = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/api/auth/login",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              Origin: "https://qw.example.com",
              "Content-Type": "application/json",
            },
          },
          { token: strongToken },
        );
        assert.equal(rateLimitedLogin.status, 429);
        assert.ok(Number(rateLimitedLogin.headers["retry-after"]) >= 1);

        // Once throttled, /api/* and /mcp Bearer guesses MUST also return 429 (cannot bypass login limiter).
        const rateLimitedApi = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/api/bootstrap",
          method: "GET",
          headers: {
            Host: "qw.example.com",
            Authorization: "Bearer wrong-bearer-guess",
          },
        });
        assert.equal(rateLimitedApi.status, 429);

        const rateLimitedMcp = await rawHttpRequest(
          mcpRequest({ Authorization: "Bearer wrong-bearer-guess" }),
          { jsonrpc: "2.0", id: 2, method: "ping" },
        );
        assert.equal(rateLimitedMcp.status, 429);
      } finally {
        await srv.close();
      }

      // 3. Verify HTTP (non-HTTPS) public URL sets HttpOnly + SameSite=Lax without Secure flag.
      const httpRemote = await startLocalHttpServer(rt, {
        host: "0.0.0.0",
        port: 0,
        authToken: strongToken,
        publicUrl: "http://192.168.1.50:3478",
        env: {},
      });
      try {
        const loginHttp = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: httpRemote.port,
            path: "/api/auth/login",
            method: "POST",
            headers: {
              Host: "192.168.1.50:3478",
              Origin: "http://192.168.1.50:3478",
              "Content-Type": "application/json",
            },
          },
          { token: strongToken },
        );
        assert.equal(loginHttp.status, 200);
        const setCookie = String(loginHttp.headers["set-cookie"]?.[0] ?? "");
        assert.ok(setCookie.includes("HttpOnly"));
        assert.ok(setCookie.includes("SameSite=Lax"));
        assert.equal(setCookie.includes("Secure"), false);
      } finally {
        await httpRemote.close();
      }
    } finally {
      rt.close();
    }
  });

  it("enforces remote authentication on /api/playbooks and /api/playbooks/:id/export with structured YAML audit", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-pb-remote-"));
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: join(tmpDir, "providers.json"),
      playbooksDir,
      env: {},
    });
    const strongToken = "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0";

    try {
      const created = await rt.ports.privatePlaybooks.createPrivatePlaybook({
        title: "Structured Pricing Toggle",
        summary: "Test default annual billing toggle on self-serve pricing page.",
        customTags: ["annual"],
        appliesTo: { markets: ["US"], languages: ["en"] },
        source: "user_ui",
        nowIso: "2026-12-12T10:00:00.000Z",
        content: {
          entry_kind: "tactic",
          knowledge_status: "active",
          evidence_level: "L3",
          tags: ["pricing", "billing_models"],
          conditions: {
            budget: "zero_budget",
            cadence: "one_off",
            team_size: "solo",
            time_to_results: "short_term",
          },
          at_a_glance: {
            best_for: "Self-serve SaaS with steady checkout volume",
            skip_if: "High-churn seasonal tool without refund clarity",
          },
          why_it_works: ["Defaulting to annual billing increases prepaid cash flow."],
          why_it_works_quotes: [
            { ref: "R1", text: "Annual checkout share increased from 24% to 39%." },
          ],
          proof: [
            {
              subject: "Internal Checkout",
              outcome: "positive",
              metric: "24% -> 39% annual share",
              takeaway: "Defaulting the billing toggle raised annual plan share from 24% to 39%.",
              quotes: [{ ref: "R1", text: "Annual checkout share increased from 24% to 39%." }],
            },
          ],
          how_to: {
            prerequisites: "Baseline monthly vs annual conversion rate.",
            steps: [
              {
                title: "Set annual as default tab",
                detail: "Show effective monthly equivalent clearly.",
                caution: "Aggressive hidden toggles trigger chargebacks and support churn.",
              },
            ],
          },
          sources: [
            {
              ref: "R1",
              title: "Internal Billing Experiment",
              author: "Founder",
              publisher: "First-party log",
              url: null,
              locator: "Internal billing log 2026-Q4",
              evidence_level: "L3",
              origin: "first_party_internal",
              published_at: "2026-11-10",
              verified_at: "2026-12-01",
              note: "Single SaaS checkout funnel with seasonal traffic variation.",
            },
          ],
          conflicts: [],
          related: [],
          history: [{ at: "2026-12-12", action: "NEW", summary: "Created structured pricing tactic." }],
        },
      });
      assert.equal(created.ok, true);

      const srv = await startLocalHttpServer(rt, {
        host: "0.0.0.0",
        port: 0,
        authToken: strongToken,
        publicUrl: "https://qw.example.com",
        env: {},
      });

      try {
        // Unauthenticated requests are blocked with 401
        const unauthList = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/api/playbooks",
          method: "GET",
          headers: { Host: "qw.example.com" },
        });
        assert.equal(unauthList.status, 401);

        const unauthExport = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: `/api/playbooks/${encodeURIComponent(created.playbook.privatePlaybookId)}/export?format=yaml`,
          method: "GET",
          headers: { Host: "qw.example.com" },
        });
        assert.equal(unauthExport.status, 401);

        // Authenticated list + detail + lossless YAML/MD export succeed
        const authedList = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/api/playbooks",
          method: "GET",
          headers: {
            Host: "qw.example.com",
            Authorization: `Bearer ${strongToken}`,
          },
        });
        assert.equal(authedList.status, 200);
        const listJson = JSON.parse(authedList.text);
        assert.equal(listJson.items.length, 1);
        assert.deepEqual(listJson.items[0].tags.map((t) => t.key), ["pricing", "billing_models"]);
        assert.deepEqual(listJson.items[0].customTags, ["annual"]);
        assert.equal(listJson.items[0].conditions.budget, "zero_budget");
        assert.equal(listJson.items[0].evidenceLevel, "L3");
        assert.equal(listJson.items[0].stepsCount, 1);
        assert.equal(listJson.audit.active_count, 1);

        const authedExport = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: `/api/playbooks/${encodeURIComponent(created.playbook.privatePlaybookId)}/export?format=yaml`,
          method: "GET",
          headers: {
            Host: "qw.example.com",
            Authorization: `Bearer ${strongToken}`,
          },
        });
        assert.equal(authedExport.status, 200);
        assert.match(String(authedExport.headers["content-type"] ?? ""), /yaml/i);
        assert.ok(authedExport.text.includes("Structured Pricing Toggle"));
        assert.ok(authedExport.text.includes("billing_models"));
      } finally {
        await srv.close();
      }
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("archives and restores a recorded comparison diff with POST /api/site-diffs/archive under the same Origin and auth checks as other mutations", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-diff-archive-"));
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: join(tmpDir, "providers.json"),
      playbooksDir: join(tmpDir, "playbooks"),
      env: {},
    });
    const host = "archive-rival.example";
    const strongToken = "m3n8b1v6c4x9z2l7k5j0h3g8f1d6s4a9q2w7e5r0t3y8";

    try {
      const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: {} });
      let diffId;
      try {
        const siteDiffStates = async () =>
          (await (await fetch(`${srv.url}/api/sites/${host}`)).json()).diffs.map((d) => [d.id, d.archived]);
        const openDiffsCount = async () =>
          (await (await fetch(`${srv.url}/api/bootstrap`)).json()).diffsCount;
        const archive = (body, origin) => postJson(srv.url, "/api/site-diffs/archive", body, origin);

        // Record one diff with the dashboard's "Compare & Record Diffs" action.
        await rt.siteResearch.writeFinding(
          host,
          privateFinding(
            "pricing.plans",
            "f-archive-pricing",
            [{ plan: "Pro", price: 29, currency: "USD", period: "month" }],
            "Pro $29/mo.",
            "2026-11-15",
          ),
        );
        const baseline = await postJson(srv.url, `/api/sites/${host}/compare`, {});
        assert.equal(baseline.status, 200);
        assert.equal((await baseline.json()).recordedDiffs, 0);
        await rt.siteResearch.writeFinding(
          host,
          privateFinding(
            "pricing.plans",
            "f-archive-pricing",
            [{ plan: "Pro", price: 49, currency: "USD", period: "month" }],
            "Pro $49/mo.",
            "2026-12-11",
          ),
        );
        const compared = await postJson(srv.url, `/api/sites/${host}/compare`, {});
        assert.equal(compared.status, 200);
        const comparedJson = await compared.json();
        assert.equal(comparedJson.recordedDiffs, 1);
        diffId = comparedJson.diffs[0].id;
        assert.ok(typeof diffId === "string" && diffId.length > 0);

        const detail = await (await fetch(`${srv.url}/api/sites/${host}`)).json();
        assert.equal("watch" in detail, false, "Site detail no longer carries a watch entry");
        assert.deepEqual(detail.diffs.map((d) => [d.id, d.archived]), [[diffId, false]]);
        assert.equal(await openDiffsCount(), 1);

        // Only POST is accepted.
        const getRes = await fetch(`${srv.url}/api/site-diffs/archive`);
        assert.equal(getRes.status, 405);
        assert.equal(getRes.headers.get("allow"), "POST");

        // A cross-origin POST is refused and changes nothing.
        const crossOrigin = await archive({ diff_id: diffId }, "https://evil.example");
        assert.equal(crossOrigin.status, 403);
        assert.deepEqual(await siteDiffStates(), [[diffId, false]]);

        // Malformed bodies are rejected and change nothing.
        for (const badBody of [
          {},
          { diff_id: "" },
          { diff_id: 42 },
          { diff_id: "x".repeat(129) },
          { diff_id: diffId, archived: "yes" },
          { diff_id: diffId, archived: null },
        ]) {
          const res = await archive(badBody);
          assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(badBody).slice(0, 60)}`);
        }
        assert.deepEqual(await siteDiffStates(), [[diffId, false]]);

        // An unknown diff is 404.
        const unknown = await archive({ diff_id: "ldiff_does_not_exist" });
        assert.equal(unknown.status, 404);
        assert.deepEqual(await unknown.json(), { error: "Comparison diff not found." });

        // archived defaults to true: the diff stays on the site page, marked archived, and leaves the open count.
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const archivedRes = await archive({ diff_id: diffId });
          assert.equal(archivedRes.status, 200, "Archiving is repeatable");
          assert.deepEqual(await archivedRes.json(), { diff_id: diffId, archived: true });
        }
        assert.deepEqual(await siteDiffStates(), [[diffId, true]]);
        assert.equal(await openDiffsCount(), 0);

        // archived: false restores it.
        const restoredRes = await archive({ diff_id: diffId, archived: false });
        assert.equal(restoredRes.status, 200);
        assert.deepEqual(await restoredRes.json(), { diff_id: diffId, archived: false });
        assert.deepEqual(await siteDiffStates(), [[diffId, false]]);
        assert.equal(await openDiffsCount(), 1);
      } finally {
        await srv.close();
      }

      // On a non-loopback server the route needs authentication like every other mutation.
      const remote = await startLocalHttpServer(rt, {
        host: "0.0.0.0",
        port: 0,
        authToken: strongToken,
        publicUrl: "https://qw.example.com",
        env: {},
      });
      try {
        const archiveRequest = (headers) => ({
          hostname: "127.0.0.1",
          port: remote.port,
          path: "/api/site-diffs/archive",
          method: "POST",
          headers: {
            Host: "qw.example.com",
            Origin: "https://qw.example.com",
            "Content-Type": "application/json",
            ...headers,
          },
        });
        const unauth = await rawHttpRequest(archiveRequest({}), { diff_id: diffId });
        assert.equal(unauth.status, 401);
        assert.equal(rt.siteResearch.listSiteDiffs({ host, includeArchived: true })[0].archivedAt, null);

        const authed = await rawHttpRequest(
          archiveRequest({ Authorization: `Bearer ${strongToken}` }),
          { diff_id: diffId },
        );
        assert.equal(authed.status, 200);
        assert.deepEqual(JSON.parse(authed.text), { diff_id: diffId, archived: true });
        assert.notEqual(rt.siteResearch.listSiteDiffs({ host, includeArchived: true })[0].archivedAt, null);
      } finally {
        await remote.close();
      }
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("answers GET on the removed watchlist and cloud settings routes with 404 API route not found", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-removed-routes-"));
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: join(tmpDir, "providers.json"),
      playbooksDir: join(tmpDir, "playbooks"),
      env: {},
    });
    const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: {} });
    try {
      for (const removed of ["/api/watchlist", "/api/watch-feedback", "/api/settings/cloud"]) {
        const res = await fetch(`${srv.url}${removed}`);
        assert.equal(res.status, 404, `GET ${removed} must be 404`);
        assert.deepEqual(await res.json(), { error: "API route not found." });
      }
    } finally {
      await srv.close();
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it(
    "answers POST on the removed watchlist and cloud settings routes with 404 API route not found",
    async () => {
      const tmpDir = mkdtempSync(join(tmpdir(), "qw-removed-posts-"));
      const rt = createLocalRuntime({
        dbPath: join(tmpDir, "quietwinners.db"),
        providersConfigPath: join(tmpDir, "providers.json"),
        playbooksDir: join(tmpDir, "playbooks"),
        env: {},
      });
      const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: {} });
      try {
        for (const removed of ["/api/settings/cloud", "/api/watchlist", "/api/watch-feedback"]) {
          const res = await postJson(srv.url, removed, { action: "save" });
          assert.equal(res.status, 404, `POST ${removed} must be 404, got ${res.status}`);
          assert.deepEqual(await res.json(), { error: "API route not found." });
        }

        // A providers.json that still carries the old cloud key is reported as a 400 the user can act on.
        writeFileSync(
          join(tmpDir, "providers.json"),
          JSON.stringify({ version: 1, cloud: { enabled: true }, byok: {} }),
        );
        const settings = await fetch(`${srv.url}/api/settings`);
        assert.equal(settings.status, 400);
        const settingsBody = await settings.json();
        assert.match(settingsBody.error, /Invalid providers configuration/);
        assert.match(settingsBody.error, /Fix or remove the file/);
      } finally {
        await srv.close();
        rt.close();
        rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  );
});

function sendRawTcpRequest(port, rawRequest) {
  return new Promise((resolveReq, rejectReq) => {
    const socket = createConnection({ host: "127.0.0.1", port }, () => {
      socket.write(rawRequest);
    });
    const chunks = [];
    socket.on("data", (chunk) => chunks.push(chunk));
    socket.on("end", () => resolveReq(Buffer.concat(chunks).toString("utf8")));
    socket.on("error", rejectReq);
  });
}

describe("Security and correctness regressions", () => {
  it("validates public origin URLs and loopback origins strictly and bounds IpRateLimiter memory", () => {
    for (const badPublicUrl of [
      "https:qw.example.com",
      "https://qw.example.com?",
      "https://qw.example.com#",
      "https://@qw.example.com",
      "https://user:pass@qw.example.com",
      "https://qw.example.com\\",
      "https://qw.example.com/",
      "https://qw.example.com/subpath",
      "ftp://qw.example.com",
    ]) {
      assert.equal(
        parsePublicOriginUrl(badPublicUrl),
        null,
        `parsePublicOriginUrl must reject ${badPublicUrl}`,
      );
    }
    assert.equal(parsePublicOriginUrl("https://qw.example.com")?.origin, "https://qw.example.com");
    assert.equal(
      parsePublicOriginUrl("http://192.168.1.50:3478")?.origin,
      "http://192.168.1.50:3478",
    );

    for (const badLocalOrigin of [
      "https://127.0.0.1:3478",
      "http:127.0.0.1:3478",
      "http://127.0.0.1:3478/",
      "http://127.0.0.1:3478?",
      "http://127.0.0.1:3478#",
      "http://@127.0.0.1:3478",
      "http://user@127.0.0.1:3478",
      "http://127.0.0.1:3478\\",
      "http://127.0.0.1:9999",
    ]) {
      assert.equal(
        isExactMatchingLocalOrigin(badLocalOrigin, 3478),
        false,
        `isExactMatchingLocalOrigin must reject ${badLocalOrigin}`,
      );
    }
    assert.equal(isExactMatchingLocalOrigin("http://127.0.0.1:3478", 3478), true);
    assert.equal(isExactMatchingLocalOrigin("http://localhost:3478", 3478), true);

    const limiter = new IpRateLimiter(5, 60_000, 50);
    for (let i = 0; i < 200; i += 1) {
      const res = limiter.checkAndConsume(`198.51.100.${i}`, 10_000);
      assert.equal(res.allowed, true);
    }
    assert.ok(limiter.size <= 50, `Expected limiter size <= 50, got ${limiter.size}`);
  });

  it("handles malformed request URLs with 400 without crashing and prevents unauth fallback data leaks", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-sec-regress-"));
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: join(tmpDir, "providers.json"),
      env: {},
    });
    const strongToken = "x9k2m7p4q1w8e5r3t6y0u2i4o7p9a1s3d5f7g9h2j4k6l8z0";

    try {
      await rt.siteResearch.writeFinding("private-rival.example", {
        layer: "private",
        findingId: "f-traffic-visits",
        question: "traffic.visits",
        param: null,
        level: "quick",
        status: "supported",
        state: "valid",
        claimType: "verified",
        value: { low: 50000 },
        statement: "Secret Rival Traffic",
        subItems: null,
        extra: null,
        evidenceNos: [],
        source: "local",
        planId: null,
        assignmentId: null,
        asOf: "2026-12-01",
        registryVersion: "1.4.0",
      });
      await rt.siteResearch.saveTeardown({
        id: "td_priv_1",
        host: "private-rival.example",
        planId: "plan_priv_1",
        idempotencyKey: "idem_priv_1",
        draftSha256: "sha_priv_1",
        language: "en",
        mode: "quick",
        focus: [],
        onePager: {
          headline: "Secret Rival Revenue Breakdown",
          takeaways: ["Private notes."],
        },
        keyFacts: {},
        chapters: [
          {
            key: "overview",
            title: "Overview",
            sections: [{ heading: "Summary", body: "Private notes." }],
          },
        ],
        figures: [],
        dataBlocks: {},
        scorecard: null,
        coverage: {
          questionsAnswered: 0,
          questionsTotal: 0,
          units: [],
          handsOn: "not_in_scope",
          missing: [],
          expired: [],
        },
        evidenceNos: [],
        versions: { registry: "1.4.0", interface: "1.4.0", minSkillVersion: null },
        createdAt: "2026-12-11T10:00:00.000Z",
      });

      // 1. Loopback server survives malformed request targets cleanly with 400.
      const loopSrv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: {} });
      try {
        for (const badTarget of ["//[bad", "//127.0.0.1:99999/", "//evil.example/health"]) {
          const rawRes = await sendRawTcpRequest(
            loopSrv.port,
            `GET ${badTarget} HTTP/1.1\r\nHost: 127.0.0.1:${loopSrv.port}\r\nConnection: close\r\n\r\n`,
          );
          assert.match(rawRes, /^HTTP\/1\.1 400 /, `Expected 400 for ${badTarget}, got: ${rawRes.slice(0, 120)}`);
          assert.ok(rawRes.includes("Malformed request URL"));
        }
        const alive = await fetch(`${loopSrv.url}/health`);
        assert.equal(alive.status, 200);
        assert.deepEqual(await alive.json(), { ok: true });
      } finally {
        await loopSrv.close();
      }

      // 2. Non-loopback server with webDistDir: null returns 401 and leaks zero private data when unauthenticated.
      const remoteNoSpa = await startLocalHttpServer(rt, {
        host: "0.0.0.0",
        port: 0,
        authToken: strongToken,
        publicUrl: "https://qw.example.com",
        webDistDir: null,
        env: {},
      });
      try {
        const unauthRoot = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: remoteNoSpa.port,
          path: "/",
          method: "GET",
          headers: { Host: "qw.example.com" },
        });
        assert.equal(unauthRoot.status, 401);
        assert.equal(unauthRoot.text.includes("private-rival.example"), false);
        assert.equal(unauthRoot.text.includes("Secret Rival Revenue Breakdown"), false);

        const unauthSite = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: remoteNoSpa.port,
          path: "/sites/private-rival.example",
          method: "GET",
          headers: { Host: "qw.example.com" },
        });
        assert.equal(unauthSite.status, 401);
        assert.equal(unauthSite.text.includes("private-rival.example"), false);

        const authedRoot = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: remoteNoSpa.port,
          path: "/",
          method: "GET",
          headers: { Host: "qw.example.com", Authorization: `Bearer ${strongToken}` },
        });
        assert.equal(authedRoot.status, 200);
        assert.ok(authedRoot.text.includes("private-rival.example"));
        // The server-rendered fallback pages show no connection badge.
        assert.equal(authedRoot.text.includes('class="qw-viewer-conn'), false);

        const authedSite = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: remoteNoSpa.port,
          path: "/sites/private-rival.example",
          method: "GET",
          headers: { Host: "qw.example.com", Authorization: `Bearer ${strongToken}` },
        });
        assert.equal(authedSite.status, 200);
        assert.ok(authedSite.text.includes("private-rival.example"));
        assert.equal(authedSite.text.includes('class="qw-viewer-conn'), false);
      } finally {
        await remoteNoSpa.close();
      }

      // 3. Without signing in nothing of a saved teardown shows, not even whether there is one. With
      // the web app its page is the login screen; everything else is refused.
      for (const [webDistDir, page] of [
        [undefined, 200],
        [null, 401],
      ]) {
        const remote = await startLocalHttpServer(rt, {
          host: "0.0.0.0",
          port: 0,
          authToken: strongToken,
          publicUrl: "https://qw.example.com",
          webDistDir,
          loginRateLimitMax: 100,
          env: {},
        });
        const get = (path, headers) =>
          rawHttpRequest({
            hostname: "127.0.0.1",
            port: remote.port,
            path,
            method: "GET",
            headers: { Host: "qw.example.com", ...headers },
          });
        const signedIn = { Authorization: `Bearer ${strongToken}` };
        try {
          for (const [pathOf, status] of [
            [(id) => `/teardowns/${id}`, page],
            [(id) => `/teardowns/${id}/print`, 401],
            [(id) => `/teardowns/${id}/export`, 401],
            [(id) => `/api/teardowns/${id}`, 401],
          ]) {
            const [saved, unknown] = [pathOf("td_priv_1"), pathOf("td_none")];
            assert.equal((await get(saved, signedIn)).status, 200, saved);
            assert.equal((await get(unknown, signedIn)).status, 404, unknown);
            const refused = await get(saved);
            assert.equal(refused.status, status, saved);
            assert.doesNotMatch(refused.text, /private-rival|Secret Rival|Private notes/, saved);
            const other = await get(unknown);
            assert.deepEqual([other.status, other.text], [refused.status, refused.text], unknown);
          }
        } finally {
          await remote.close();
        }
      }
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("validates /api/* POST args, maps McpToolError and ProvidersConfigError cleanly, and guards decodeURIComponent", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-api-errors-"));
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: join(tmpDir, "providers.json"),
      playbooksDir: join(tmpDir, "playbooks"),
      env: {},
    });
    const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: {} });

    try {
      // Removed/unknown project field -> 400 INVALID_ARGUMENTS (not 500).
      const badStage = await fetch(`${srv.url}/api/projects`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ name: "Invalid Field Project", stage: "launched" }),
      });
      assert.equal(badStage.status, 400);
      const badStageBody = await badStage.json();
      assert.equal(badStageBody.code, "INVALID_ARGUMENTS");

      // Valid project + stale base_version -> 409 PROJECT_VERSION_CONFLICT; unknown project -> 404.
      const createdRes = await fetch(`${srv.url}/api/projects`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ name: "Conflict Test Project" }),
      });
      assert.equal(createdRes.status, 200);
      const created = await createdRes.json();

      const conflictRes = await fetch(
        `${srv.url}/api/projects/${encodeURIComponent(created.project_id)}/update`,
        {
          method: "POST",
          headers: { origin: srv.url, "content-type": "application/json" },
          body: JSON.stringify({ base_version: 99, name: "Stale Update" }),
        },
      );
      assert.equal(conflictRes.status, 409);
      assert.equal((await conflictRes.json()).code, "PROJECT_VERSION_CONFLICT");

      const missingRes = await fetch(`${srv.url}/api/projects/proj_missing_xyz/update`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ base_version: 1, name: "Missing" }),
      });
      assert.equal(missingRes.status, 404);
      assert.equal((await missingRes.json()).code, "PROJECT_NOT_FOUND");

      // Malformed percent-encoding on all 5 POST parameterized routes -> 400 (never 500).
      for (const badPath of [
        "/api/projects/%E0%A4%A/update",
        "/api/projects/%E0%A4%A/dispositions",
        "/api/projects/%E0%A4%A/logs",
        "/api/sites/%E0%A4%A/query",
        "/api/sites/%E0%A4%A/compare",
      ]) {
        const res = await fetch(`${srv.url}${badPath}`, {
          method: "POST",
          headers: { origin: srv.url, "content-type": "application/json" },
          body: JSON.stringify({}),
        });
        assert.equal(res.status, 400, `Expected 400 for malformed path ${badPath}`);
      }

      // Overlong BYOK key and Quiet Winners data baseUrl -> ProvidersConfigError mapped to 400 (not 500).
      const overlongByok = await fetch(`${srv.url}/api/settings/providers`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ providerId: "ahrefs", enabled: true, apiKey: "k".repeat(600) }),
      });
      assert.equal(overlongByok.status, 400);

      const overlongDataUrl = await postJson(srv.url, "/api/settings/providers", {
        providerId: "quietwinners",
        enabled: true,
        apiKey: "data-key-fake-key-overlong",
        baseUrl: `https://mcp.quietwinners.com/${"a".repeat(600)}`,
      });
      assert.equal(overlongDataUrl.status, 400);
      assert.match((await overlongDataUrl.json()).error, /baseUrl/);
      const afterOverlong = await (await fetch(`${srv.url}/api/settings`)).json();
      assert.equal(afterOverlong.byokDetails.find((b) => b.id === "quietwinners")?.configured, false);

      // Disposition-only and aliased /sites/:host refresh routes return 200; export sets cache-control: no-store.
      const addDisp = await fetch(
        `${srv.url}/api/projects/${encodeURIComponent(created.project_id)}/dispositions`,
        {
          method: "POST",
          headers: { origin: srv.url, "content-type": "application/json" },
          body: JSON.stringify({ site: "disp-only.example", status: "core_rival" }),
        },
      );
      assert.equal(addDisp.status, 200);
      rt.siteResearch.upsertSiteAlias("old-disp-alias.example", "disp-only.example", "redirect");

      const dispPage = await fetch(`${srv.url}/sites/disp-only.example`);
      assert.equal(dispPage.status, 200);
      const aliasPage = await fetch(`${srv.url}/sites/old-disp-alias.example`);
      assert.equal(aliasPage.status, 200);
      const missingPage = await fetch(`${srv.url}/sites/does-not-exist-anywhere.example`);
      assert.equal(missingPage.status, 404);

      const td = await rt.siteResearch.saveTeardown({
        id: "td_export_1",
        host: "disp-only.example",
        planId: "plan_export_1",
        idempotencyKey: "idem_export_1",
        draftSha256: "sha_export_1",
        language: "en",
        mode: "quick",
        focus: [],
        onePager: { headline: "Export Header Check", takeaways: ["Body."] },
        keyFacts: {},
        chapters: [
          {
            key: "overview",
            title: "Overview",
            sections: [{ heading: "Summary", body: "Body." }],
          },
        ],
        figures: [],
        dataBlocks: {},
        scorecard: null,
        coverage: {
          questionsAnswered: 0,
          questionsTotal: 0,
          units: [],
          handsOn: "not_in_scope",
          missing: [],
          expired: [],
        },
        evidenceNos: [],
        versions: { registry: "1.4.0", interface: "1.4.0", minSkillVersion: null },
        createdAt: "2026-12-11T10:00:00.000Z",
      });
      const exportRes = await fetch(`${srv.url}/teardowns/${encodeURIComponent(td.id)}/export`);
      assert.equal(exportRes.status, 200);
      assert.equal(exportRes.headers.get("cache-control"), "no-store");
    } finally {
      await srv.close();
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("prefers an environment QUIETWINNERS_API_KEY over a saved data key, never echoes either, and stops sending it once the provider is disabled", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "data-key-key-env-"));
    const envDataKey = "env_fake_data_key_value_1234";
    const envWithDataKey = { QUIETWINNERS_API_KEY: envDataKey };
    const dataFetch = recordingDataFetch();
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: join(tmpDir, "providers.json"),
      playbooksDir: join(tmpDir, "playbooks"),
      env: envWithDataKey,
      byokFetchImpl: dataFetch.fetchImpl,
    });
    const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: envWithDataKey });
    const dataDetail = (settings) => settings.byokDetails.find((b) => b.id === "quietwinners");
    const queryHeadcount = () =>
      postJson(srv.url, "/api/sites/rival.example/query", { questions: ["team_data.headcount"] });

    try {
      const initialText = await (await fetch(`${srv.url}/api/settings`)).text();
      assert.equal(initialText.includes(envDataKey), false);
      assert.equal(dataDetail(JSON.parse(initialText)).configured, true);
      assert.equal(dataDetail(JSON.parse(initialText)).source, "env");

      const savedDataKey = "ui_fake_data_key_value_5678";
      const savedRes = await postJson(srv.url, "/api/settings/providers", {
        providerId: "quietwinners",
        enabled: true,
        apiKey: savedDataKey,
      });
      assert.equal(savedRes.status, 200);
      const savedText = await savedRes.text();
      assert.equal(savedText.includes(savedDataKey), false);
      assert.equal(savedText.includes(envDataKey), false);
      assert.equal(dataDetail(JSON.parse(savedText)).source, "env");

      // The environment key wins on the official endpoint, and the response never repeats it.
      const queryText = await (await queryHeadcount()).text();
      assert.equal(queryText.includes(envDataKey), false);
      assert.equal(queryText.includes(savedDataKey), false);
      assert.deepEqual(dataFetch.calls, [
        { url: "https://mcp.quietwinners.com/mcp", authorization: `Bearer ${envDataKey}` },
      ]);

      // Disabling the provider turns the environment key off too.
      const disabledRes = await postJson(srv.url, "/api/settings/providers", {
        providerId: "quietwinners",
        enabled: false,
      });
      assert.equal(disabledRes.status, 200);
      const disabled = dataDetail(await disabledRes.json());
      assert.equal(disabled.configured, false);
      assert.equal(disabled.source, "disabled");
      const disabledQuery = await queryHeadcount();
      assert.equal((await disabledQuery.json()).code, "SERVICE_UNAVAILABLE");
      assert.equal(dataFetch.calls.length, 1, "A disabled provider must send no key");
    } finally {
      await srv.close();
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("records no spurious comparison diff when a re-run finding only differs by undefined keys", async () => {
    const store = new SqliteSiteResearchStore({ dbPath: ":memory:" });
    try {
      // stableSerialize omits undefined keys so JSON round-tripping produces zero spurious diffs.
      await store.writeFinding(
        "stable.example",
        privateFinding("pricing.plans", "f-pricing-1", { plan: "Starter", price: 10 }, "Starter $10/mo", "2026-12-01"),
      );
      assert.equal(store.recordLocalComparisonDiffs("stable.example").length, 0);

      await store.writeFinding(
        "stable.example",
        privateFinding(
          "pricing.plans",
          "f-pricing-1",
          { plan: "Starter", price: 10, unused: undefined },
          "Starter $10/mo",
          "2026-12-02",
        ),
      );
      assert.equal(store.recordLocalComparisonDiffs("stable.example").length, 0);
      assert.equal(store.listSiteDiffs({ host: "stable.example", includeArchived: true }).length, 0);
    } finally {
      store.close();
    }
  });

  it("wipes stored keys when a BYOK baseUrl changes, accepts only official https hosts (Quiet Winners data included), and rejects invalid dashboard questionOverrides", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-endpoint-wipe-"));
    const providersPath = join(tmpDir, "providers.json");
    const dataFetch = recordingDataFetch();
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: providersPath,
      playbooksDir: join(tmpDir, "playbooks"),
      env: {},
      byokFetchImpl: dataFetch.fetchImpl,
    });
    const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: {} });
    const storedByok = () => JSON.parse(readFileSync(providersPath, "utf8")).byok ?? {};
    const byokDetail = async (id) =>
      (await (await fetch(`${srv.url}/api/settings`)).json()).byokDetails.find((b) => b.id === id);
    const queryHeadcount = () =>
      postJson(srv.url, "/api/sites/rival.example/query", { questions: ["team_data.headcount"] });

    try {
      // 1. BYOK: save valid Similarweb key on default host, then reject arbitrary third-party baseUrl and default loopback baseUrl.
      const saveSw = await postJson(srv.url, "/api/settings/providers", {
        providerId: "similarweb",
        enabled: true,
        apiKey: "sw-orig-secret",
      });
      assert.equal(saveSw.status, 200);

      for (const badByokUrl of ["https://attacker.example", "http://api.similarweb.com", "http://127.0.0.1:18888"]) {
        const res = await postJson(srv.url, "/api/settings/providers", {
          providerId: "similarweb",
          enabled: true,
          baseUrl: badByokUrl,
          apiKey: "sw-new",
        });
        assert.equal(res.status, 400, `Expected 400 for BYOK baseUrl ${badByokUrl}`);
      }
      assert.equal(storedByok().similarweb?.apiKey, "sw-orig-secret", "Rejected endpoints must not replace the key");

      // Changing BYOK baseUrl to an official path override without apiKey wipes stored key and returns 400.
      const byokChangeNoKey = await postJson(srv.url, "/api/settings/providers", {
        providerId: "similarweb",
        enabled: true,
        baseUrl: "https://api.similarweb.com/custom-proxy",
      });
      assert.equal(byokChangeNoKey.status, 400);
      assert.equal(
        (await byokDetail("similarweb"))?.configured,
        false,
        "Stored BYOK API key must be wiped when changing baseUrl without a new key",
      );

      // 2. The Quiet Winners data key follows the same rules: its key goes only to the official host.
      const firstDataKey = "data-key-fake-key-alpha";
      const saveData = await postJson(srv.url, "/api/settings/providers", {
        providerId: "quietwinners",
        enabled: true,
        apiKey: firstDataKey,
      });
      assert.equal(saveData.status, 200);
      const firstQueryText = await (await queryHeadcount()).text();
      assert.equal(firstQueryText.includes(firstDataKey), false, "Provider errors must not echo the key");
      assert.deepEqual(dataFetch.calls, [
        { url: "https://mcp.quietwinners.com/mcp", authorization: `Bearer ${firstDataKey}` },
      ]);

      for (const badDataUrl of [
        "https://attacker.example/mcp",
        "http://mcp.quietwinners.com/mcp",
        "http://127.0.0.1:18888/mcp",
        "https://quietwinners.com/mcp",
        "https://mcp.quietwinners.com.attacker.example/mcp",
      ]) {
        const res = await postJson(srv.url, "/api/settings/providers", {
          providerId: "quietwinners",
          enabled: true,
          baseUrl: badDataUrl,
          apiKey: "data-key-fake-key-rejected",
        });
        assert.equal(res.status, 400, `Expected 400 for Quiet Winners data baseUrl ${badDataUrl}`);
      }
      assert.deepEqual(
        storedByok().quietwinners,
        { enabled: true, apiKey: firstDataKey },
        "Rejected endpoints must leave the saved data key and endpoint untouched",
      );

      // Changing the baseUrl without a key wipes the saved key, so it is never sent to the new endpoint.
      const dataUrlNoKey = await postJson(srv.url, "/api/settings/providers", {
        providerId: "quietwinners",
        enabled: true,
        baseUrl: "https://mcp.quietwinners.com/v2/mcp",
      });
      assert.equal(dataUrlNoKey.status, 400);
      assert.match((await dataUrlNoKey.json()).error, /clears any stored API key/);
      assert.equal(storedByok().quietwinners?.apiKey, undefined);
      assert.equal((await byokDetail("quietwinners"))?.configured, false);
      const afterWipe = await queryHeadcount();
      assert.equal((await afterWipe.json()).code, "SERVICE_UNAVAILABLE");
      assert.equal(dataFetch.calls.length, 1, "A wiped data key must never be sent again");

      // Changing the baseUrl with a new key sends only the new key, and only to the new official endpoint.
      const secondDataKey = "data-key-fake-key-beta";
      const dataUrlWithKey = await postJson(srv.url, "/api/settings/providers", {
        providerId: "quietwinners",
        enabled: true,
        baseUrl: "https://mcp.quietwinners.com/v2/mcp",
        apiKey: secondDataKey,
      });
      assert.equal(dataUrlWithKey.status, 200);
      await (await queryHeadcount()).text();
      assert.deepEqual(dataFetch.calls.slice(1), [
        { url: "https://mcp.quietwinners.com/v2/mcp", authorization: `Bearer ${secondDataKey}` },
      ]);

      // 3. Dashboard rejects unsupported or typo questionOverrides with 400.
      const badOverrideRes = await postJson(srv.url, "/api/settings/providers", {
        questionOverrides: { "traffic.visits": "ahrefs" },
      });
      assert.equal(badOverrideRes.status, 400);

      const typoOverrideRes = await postJson(srv.url, "/api/settings/providers", {
        questionOverrides: { "traffic.visits": "similar_web" },
      });
      assert.equal(typoOverrideRes.status, 400);

      const unsupportedDataOverride = await postJson(srv.url, "/api/settings/providers", {
        questionOverrides: { "admission.identity": "quietwinners" },
      });
      assert.equal(unsupportedDataOverride.status, 400);
      assert.equal(JSON.stringify(storedByok()).includes("admission.identity"), false);

      const dataOverride = await postJson(srv.url, "/api/settings/providers", {
        questionOverrides: { "traffic.visits": "quietwinners" },
      });
      assert.equal(dataOverride.status, 200);
      assert.deepEqual((await dataOverride.json()).providers.questionOverrides, {
        "traffic.visits": "quietwinners",
      });
    } finally {
      await srv.close();
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("rejects low-entropy auth tokens and isolates reverse-proxied clients using trusted proxy headers", async () => {
    // 1. Token entropy checks reject repeated chars, repeated substrings, and low-diversity strings.
    for (const weak of [
      "a".repeat(32),
      "b".repeat(48),
      "ab".repeat(20),
      "12345678".repeat(4),
      "0000000000000000000000000abcdefg",
      "short",
    ]) {
      assert.equal(validateAuthToken(weak), null, `Expected validateAuthToken to reject weak token "${weak}"`);
    }
    const validHighEntropy = "k8m2p9q4w1e7r3t5y0u6i8o2p4a9s1d3f5g7h9j2k4l6z8x0";
    assert.equal(validateAuthToken(validHighEntropy), validHighEntropy);

    // 2. Trusted proxy IP resolution ignores X-Forwarded-For when unconfigured and resists leftmost spoofing when configured.
    const fakeReq = {
      headers: { "x-forwarded-for": "198.51.100.99, 203.0.113.10" },
      socket: { remoteAddress: "127.0.0.1" },
    };
    assert.equal(resolveClientIp(fakeReq, null), "127.0.0.1");
    const proxyCfg = parseTrustedProxyConfig({ trustedProxyHeader: "x-forwarded-for" }, {});
    assert.equal(resolveClientIp(fakeReq, proxyCfg), "203.0.113.10");

    const rt = createLocalRuntime({ dbPath: ":memory:", env: {} });
    try {
      // Weak token refused on non-loopback startup.
      await assert.rejects(
        () =>
          startLocalHttpServer(rt, {
            host: "0.0.0.0",
            port: 0,
            authToken: "a".repeat(32),
            publicUrl: "https://qw.example.com",
            env: {},
          }),
        /QUIETWINNERS_AUTH_TOKEN/,
      );

      // With trustedProxyHeader configured, two proxied clients have independent rate-limit buckets.
      const srv = await startLocalHttpServer(rt, {
        host: "0.0.0.0",
        port: 0,
        enableMcp: true,
        authToken: validHighEntropy,
        publicUrl: "https://qw.example.com",
        loginRateLimitMax: 2,
        loginRateLimitWindowMs: 60_000,
        trustedProxyHeader: "x-forwarded-for",
        env: {},
      });
      try {
        // Client A exhausts its limit of 2 via /api/bootstrap and /mcp wrong Bearer attempts.
        const a1 = await rawHttpRequest({
          hostname: "127.0.0.1",
          port: srv.port,
          path: "/api/bootstrap",
          method: "GET",
          headers: {
            Host: "qw.example.com",
            "X-Forwarded-For": "203.0.113.10",
            Authorization: "Bearer bad-a-1",
          },
        });
        assert.equal(a1.status, 401);

        const a2 = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/mcp",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              "X-Forwarded-For": "203.0.113.10",
              Authorization: "Bearer bad-a-2",
              "Content-Type": "application/json",
            },
          },
          { jsonrpc: "2.0", id: 1, method: "ping" },
        );
        assert.equal(a2.status, 401);

        // Client A is now locked out on login even if it tries to spoof a leftmost X-Forwarded-For entry!
        const a3 = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/api/auth/login",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              Origin: "https://qw.example.com",
              "X-Forwarded-For": "198.51.100.77, 203.0.113.10",
              "Content-Type": "application/json",
            },
          },
          { token: validHighEntropy },
        );
        assert.equal(a3.status, 429);

        // Client B (different real IP behind same proxy) is NOT locked out and logs in cleanly!
        const bLogin = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/api/auth/login",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              Origin: "https://qw.example.com",
              "X-Forwarded-For": "203.0.113.20",
              "Content-Type": "application/json",
            },
          },
          { token: validHighEntropy },
        );
        assert.equal(bLogin.status, 200);
      } finally {
        await srv.close();
      }
    } finally {
      rt.close();
    }
  });

  it("handles concurrent multi-process SQLite startup cleanly, enforces 0700/0600 permissions, and preserves auto-rolled-back migration errors", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-sqlite-concurrent-"));
    const dataDir = join(tmpDir, "data");
    mkdirSync(dataDir, { recursive: true, mode: 0o755 });
    if (process.platform !== "win32") {
      chmodSync(dataDir, 0o755);
    }
    const dbPath = join(dataDir, "quietwinners.db");

    const runConcurrentWorkers = (count) =>
      Promise.all(
        Array.from({ length: count }, () =>
          new Promise((resolveProc) => {
            const child = spawn(
              process.execPath,
              [
                "--input-type=module",
                "-e",
                `import { SqliteSiteResearchStore } from ${JSON.stringify(DIST_INDEX_PATH)};
                 const store = new SqliteSiteResearchStore({ dbPath: ${JSON.stringify(dbPath)} });
                 const v = store.getSchemaVersion();
                 const s = store.getOrCreateSecret("concurrent_secret");
                 store.close();
                 if (v !== ${LATEST_SCHEMA_VERSION} || !s) process.exit(2);`,
              ],
              { stdio: ["ignore", "pipe", "pipe"] },
            );
            let stderr = "";
            child.stderr.on("data", (c) => {
              stderr += c.toString("utf8");
            });
            child.on("close", (code) => resolveProc({ code, stderr }));
          }),
        ),
      );

    try {
      // 1. Fresh DB concurrent startup across 4 processes (no SQLITE_BUSY / database is locked).
      const freshResults = await runConcurrentWorkers(4);
      for (const r of freshResults) {
        assert.equal(r.code, 0, `Fresh concurrent startup failed: ${r.stderr}`);
      }

      // 2. Existing DB concurrent startup across 4 processes.
      const existingResults = await runConcurrentWorkers(4);
      for (const r of existingResults) {
        assert.equal(r.code, 0, `Existing concurrent startup failed: ${r.stderr}`);
      }

      // 3. Enforce 0700 on pre-existing data dir and 0600 on SQLite DB file.
      if (process.platform !== "win32") {
        assert.equal(statSync(dataDir).mode & 0o777, 0o700, "Data directory must be tightened to 0700");
        assert.equal(statSync(dbPath).mode & 0o777, 0o600, "SQLite DB file must be hardened to 0600");
      }

      // 4. Migration failure after an auto-rollback (ON CONFLICT ROLLBACK) preserves the original constraint error.
      const memDb = new DatabaseSync(":memory:");
      try {
        assert.throws(
          () =>
            runSqliteMigrations(memDb, [
              {
                version: 1,
                name: "auto_rollback_conflict",
                sql: `
                  CREATE TABLE t_rb (id INTEGER PRIMARY KEY ON CONFLICT ROLLBACK);
                  INSERT INTO t_rb (id) VALUES (1);
                  INSERT INTO t_rb (id) VALUES (1);
                `,
              },
            ]),
          (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.match(msg, /UNIQUE constraint failed/i);
            assert.equal(/cannot rollback/i.test(msg), false, `Original error was masked: ${msg}`);
            return true;
          },
        );
      } finally {
        memDb.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("never sends an ambient QUIETWINNERS_API_KEY to a non-official baseUrl, refuses a leftover cloud key, and answers a key wipe on a stored loopback baseUrl with 400 (never 500)", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-env-noleak-"));
    const providersPath = join(tmpDir, "providers.json");
    const ambientDataKey = "env_ambient_fake_data_key_do_not_leak";
    const envWithAmbient = { QUIETWINNERS_API_KEY: ambientDataKey };
    const dataFetch = recordingDataFetch();
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      providersConfigPath: providersPath,
      playbooksDir: join(tmpDir, "playbooks"),
      env: envWithAmbient,
      // The provider may use a loopback endpoint here, so only the key rules decide what is sent.
      allowLoopbackByokBaseUrl: true,
      byokFetchImpl: dataFetch.fetchImpl,
    });
    const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: envWithAmbient });
    const writeProviders = (config) =>
      writeFileSync(providersPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
    const queryHeadcount = () =>
      postJson(srv.url, "/api/sites/rival.example/query", { questions: ["team_data.headcount"] });

    try {
      // 1. A providers.json that still carries the removed cloud key is refused, not silently ignored.
      writeProviders({ version: 1, cloud: { enabled: true }, byok: {} });
      const leftoverSave = await postJson(srv.url, "/api/settings/providers", {
        providerId: "similarweb",
        enabled: true,
        apiKey: "sw-fake-leftover",
      });
      assert.equal(leftoverSave.status, 400);
      assert.match((await leftoverSave.json()).error, /cloud/);
      const leftoverSettings = await fetch(`${srv.url}/api/settings`);
      assert.notEqual(leftoverSettings.status, 200);
      assert.match((await leftoverSettings.json()).error, /cloud/);

      // 2. A hand-written loopback baseUrl without a stored key: the ambient key is neither applied nor sent.
      writeProviders({
        version: 1,
        byok: { quietwinners: { enabled: true, baseUrl: "http://127.0.0.1:18766/mcp" } },
      });
      const settingsText = await (await fetch(`${srv.url}/api/settings`)).text();
      assert.equal(settingsText.includes(ambientDataKey), false);
      const dataDetail = JSON.parse(settingsText).byokDetails.find((b) => b.id === "quietwinners");
      assert.equal(dataDetail.configured, false);
      assert.equal(dataDetail.source, "none");
      assert.equal(dataDetail.baseUrl, "http://127.0.0.1:18766/mcp");
      const unconfiguredQuery = await queryHeadcount();
      const unconfiguredText = await unconfiguredQuery.text();
      assert.equal(unconfiguredText.includes(ambientDataKey), false);
      assert.equal(JSON.parse(unconfiguredText).code, "SERVICE_UNAVAILABLE");
      assert.equal(dataFetch.calls.length, 0, "The ambient data key must never go to a non-official baseUrl");

      // With a key stored for that endpoint, only the stored key is sent there.
      const storedLoopbackKey = "data-key-fake-key-stored-loopback";
      writeProviders({
        version: 1,
        byok: {
          quietwinners: { enabled: true, apiKey: storedLoopbackKey, baseUrl: "http://127.0.0.1:18766/mcp" },
        },
      });
      await (await queryHeadcount()).text();
      assert.deepEqual(dataFetch.calls, [
        { url: "http://127.0.0.1:18766/mcp", authorization: `Bearer ${storedLoopbackKey}` },
      ]);

      // 3. Pre-existing loopback BYOK baseUrl with QUIETWINNERS_ALLOW_LOOPBACK_BYOK unset returns 400 (never 500) on key wipe.
      writeProviders({
        version: 1,
        byok: {
          similarweb: {
            enabled: true,
            apiKey: "sw-loopback-existing",
            baseUrl: "http://127.0.0.1:18765",
          },
        },
      });
      const wipeLoopbackRes = await postJson(srv.url, "/api/settings/providers", {
        providerId: "similarweb",
        baseUrl: null,
      });
      assert.equal(wipeLoopbackRes.status, 400);
      const wipeBody = await wipeLoopbackRes.json();
      assert.match(wipeBody.error, /baseUrl|loopback/i);
    } finally {
      await srv.close();
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("resists leftmost X-Forwarded-For spoofing under wildcard trusted proxy IPs and fails closed on invalid proxy allowlists", () => {
    // 1. Wildcard "*" trusts any peer TCP IP, yet NEVER strips public forwarded hops (no leftmost spoofing).
    const wildcardCfg = parseTrustedProxyConfig(
      { trustedProxyHeader: "x-forwarded-for", trustedProxyIps: ["*"] },
      {},
    );
    assert.ok(wildcardCfg);
    assert.equal(
      resolveClientIp(
        {
          headers: { "x-forwarded-for": "198.51.100.99, 203.0.113.10" },
          socket: { remoteAddress: "198.51.100.5" },
        },
        wildcardCfg,
      ),
      "203.0.113.10",
    );
    assert.equal(
      resolveClientIp(
        {
          headers: { "x-forwarded-for": "198.51.100.99, 203.0.113.10, 10.0.0.5" },
          socket: { remoteAddress: "198.51.100.5" },
        },
        wildcardCfg,
      ),
      "203.0.113.10",
    );

    // 2. Explicit allowlist containing only invalid entries (e.g. CIDR notation) fails closed (trusts NO peer).
    const invalidAllowlistCfg = parseTrustedProxyConfig(
      {},
      {
        QUIETWINNERS_TRUSTED_PROXY_HEADER: "x-forwarded-for",
        QUIETWINNERS_TRUSTED_PROXY_IPS: "10.0.0.1/32",
      },
    );
    assert.ok(invalidAllowlistCfg);
    assert.equal(invalidAllowlistCfg.trustedIps?.size, 0);
    assert.equal(
      resolveClientIp(
        {
          headers: { "x-forwarded-for": "203.0.113.10" },
          socket: { remoteAddress: "127.0.0.1" },
        },
        invalidAllowlistCfg,
      ),
      "127.0.0.1",
    );
    assert.equal(
      resolveClientIp(
        {
          headers: { "x-forwarded-for": "203.0.113.10" },
          socket: { remoteAddress: "10.0.0.1" },
        },
        invalidAllowlistCfg,
      ),
      "10.0.0.1",
    );
  });
});
