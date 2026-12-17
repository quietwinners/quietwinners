import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { encodeWatchCursor, handleMcpMessage, validateToolResult } from "@quietwinners/core";
import {
  createLocalRuntime,
  getSqliteUserVersion,
  LATEST_SCHEMA_VERSION,
  loadLocalConfig,
  runSqliteMigrations,
  SQLITE_MIGRATIONS,
  SqliteSiteResearchStore,
  startLocalHttpServer,
  writeStoredConfig,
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

function mcpOkResponse(id, structuredContent) {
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

async function callExpectError(dispatch, name, args, expectedCode) {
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
  assert.equal(res.isError, true, `Expected error ${expectedCode} from ${name}`);
  const err = JSON.parse(res.content[0].text).error;
  assert.equal(err.code, expectedCode);
  return err;
}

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

describe("SQLite v2 graph tables, forward migration, and local diff comparisons", () => {
  it("migrates a v1 database to v2 non-destructively preserving all v1 rows and remote_tasks", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-sqlite-v2-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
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
      assert.equal(getSqliteUserVersion(v1Db), 1);
      v1Db.close();

      // Open with current store: migrates v1 -> v2 and creates the 5 empty graph/watch tables.
      const store = new SqliteSiteResearchStore({ dbPath });
      try {
        assert.equal(LATEST_SCHEMA_VERSION, 2);
        assert.equal(store.getSchemaVersion(), 2);
        assert.equal(store.getOrCreateSecret("billing_hmac_secret"), "v1-secret-preserved");
        assert.equal((await store.getProjectById("proj_v1keep"))?.name, "V1 Project");
        assert.equal(store.getRemoteTask("task_v1_keep")?.host, "v1.example");

        const tables = store.db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all()
          .map((r) => String(r.name));
        for (const t of [
          "site_observations",
          "site_diffs",
          "site_aliases",
          "local_watches",
          "local_project_watches",
        ]) {
          assert.ok(tables.includes(t), `Expected v2 table ${t} to exist`);
          const count = store.db.prepare(`SELECT COUNT(*) AS cnt FROM ${t}`).get().cnt;
          assert.equal(Number(count), 0, `Table ${t} must be empty after fresh migration`);
        }

        // Verify site_aliases canonical resolution.
        store.upsertSiteAlias("app.acme.example", "acme.example", "subdomain_alias");
        assert.equal(store.resolveCanonicalHost("app.acme.example"), "acme.example");
        assert.equal(store.listSiteAliases("acme.example").length, 1);

        // Verify local comparison diff recording writes clean site_diffs only on change.
        await store.writeFinding("acme.example", {
          layer: "private",
          findingId: "d-pricing-plans",
          question: "pricing.plans",
          param: null,
          level: "quick",
          status: "supported",
          state: "valid",
          claimType: "verified",
          value: [
            { plan: "Free", price: 0, currency: "USD", period: "month" },
            { plan: "Pro", price: 29, currency: "USD", period: "month" },
          ],
          statement: "Free $0/mo and Pro $29/mo.",
          subItems: null,
          extra: null,
          evidenceNos: ["e1"],
          source: "local",
          planId: null,
          assignmentId: null,
          asOf: "2026-11-15",
          registryVersion: "1.4.0",
        });

        // First comparison establishes baseline observation only (0 diffs).
        const firstDiffs = store.recordLocalComparisonDiffs("acme.example", {
          now: new Date("2026-11-15T12:00:00.000Z"),
        });
        assert.equal(firstDiffs.length, 0);
        assert.equal(store.listSiteObservations("acme.example").length, 1);

        // Re-run with updated pricing -> records structured pricing_changed diff.
        await store.writeFinding("acme.example", {
          layer: "private",
          findingId: "d-pricing-plans",
          question: "pricing.plans",
          param: null,
          level: "quick",
          status: "supported",
          state: "valid",
          claimType: "verified",
          value: [{ plan: "Pro", price: 49, currency: "USD", period: "month" }],
          statement: "Pro increased to $49/mo and Free tier removed.",
          subItems: null,
          extra: null,
          evidenceNos: ["e2"],
          source: "local",
          planId: null,
          assignmentId: null,
          asOf: "2026-12-11",
          registryVersion: "1.4.0",
        });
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
});

describe("Offline vs connected cloud watch boundaries for 1.4.0 tools", () => {
  it("supports full offline watchlist, on_last_unlink, mute/archive/feedback, and local diffs without billing", async () => {
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      token: null,
      now: () => new Date("2026-12-11T10:00:00.000Z"),
    });
    try {
      const p1 = await callChecked(rt.dispatch, "save_my_project", {
        name: "Analytics App",
        my_domain: "myanalytics.example",
      });
      const p2 = await callChecked(rt.dispatch, "save_my_project", {
        name: "Forms App",
      });

      // Upsert local watch linked to p1.
      const w1 = await callChecked(rt.dispatch, "update_watchlist", {
        action: "upsert",
        site: "https://rival.example/pricing",
        link_project_ids: [p1.project_id],
        items: [{ item_kind: "page_check", question: "pricing", frequency: "weekly" }],
      });
      assert.equal(w1.storage, "local");
      assert.equal(w1.site, "rival.example");
      assert.equal(w1.estimated_monthly_credits, 0);
      assert.deepEqual(w1.project_ids, [p1.project_id]);
      assert.equal(w1.account_pinned, false);

      // Incrementally link p2 without removing p1.
      const w2 = await callChecked(rt.dispatch, "update_watchlist", {
        action: "upsert",
        site: "rival.example",
        link_project_ids: [p2.project_id],
      });
      assert.deepEqual([...w2.project_ids].sort(), [p1.project_id, p2.project_id].sort());

      // Unlink p1 while p2 remains linked (no on_last_unlink needed).
      const w3 = await callChecked(rt.dispatch, "update_watchlist", {
        action: "upsert",
        site: "rival.example",
        unlink_project_ids: [p1.project_id],
      });
      assert.deepEqual(w3.project_ids, [p2.project_id]);
      assert.equal(w3.watch_status, "active");

      // Unlinking the last linked project without on_last_unlink returns WATCH_LAST_UNLINK_ACTION_REQUIRED.
      const lastErr = await callExpectError(
        rt.dispatch,
        "update_watchlist",
        {
          action: "upsert",
          site: "rival.example",
          unlink_project_ids: [p2.project_id],
        },
        "WATCH_LAST_UNLINK_ACTION_REQUIRED",
      );
      assert.equal(lastErr.data.site, "rival.example");

      // Explicit on_last_unlink: "keep_account_level" converts to account_pinned.
      const wPinned = await callChecked(rt.dispatch, "update_watchlist", {
        action: "upsert",
        site: "rival.example",
        unlink_project_ids: [p2.project_id],
        on_last_unlink: "keep_account_level",
      });
      assert.equal(wPinned.account_pinned, true);
      assert.deepEqual(wPinned.project_ids, []);
      assert.equal(wPinned.watch_status, "active");

      // Re-link p1 for update filtering and verify get_watchlist + zero-credit preview_cost.
      await callChecked(rt.dispatch, "update_watchlist", {
        action: "upsert",
        site: "rival.example",
        link_project_ids: [p1.project_id],
      });
      const listOut = await callChecked(rt.dispatch, "get_watchlist", {
        preview_cost: {
          target_type: "site",
          site: "rival.example",
          items: [{ item_kind: "page_check", question: "pricing", frequency: "weekly" }],
        },
      });
      assert.equal(listOut.storage, "local");
      assert.equal(listOut.watches.length, 1);
      assert.equal(listOut.preview_cost.estimated_monthly_credits, 0);
      assert.equal(listOut.preview_cost.items[0].already_shared, true);
      assert.equal(listOut.preview_cost.items[0].runs_per_month, 4);

      // Record local diffs and verify get_watch_updates + archive + mute + feedback.
      const d1 = rt.siteResearch.recordSiteDiff({
        host: "rival.example",
        diffType: "pricing_changed",
        question: "pricing.plans",
        dataMonth: "2026-12",
        summary: "Pro tier changed from $29 to $49.",
        createdAt: "2026-12-11T10:00:00.000Z",
      });
      const d2 = rt.siteResearch.recordSiteDiff({
        host: "rival.example",
        diffType: "traffic_surge",
        question: "traffic.visits",
        dataMonth: "2026-12",
        summary: "Traffic jumped from 50k to 120k.",
        createdAt: "2026-12-11T10:05:00.000Z",
      });

      const updates1 = await callChecked(rt.dispatch, "get_watch_updates", { limit: 1 });
      assert.equal(updates1.storage, "local");
      assert.equal(updates1.items.length, 1);
      assert.equal(updates1.items[0].id, d2.id);
      assert.ok(updates1.next_cursor);
      assert.ok(updates1.next.some((n) => n.hint === "CONNECT_ACCOUNT"));

      const updatesPage2 = await callChecked(rt.dispatch, "get_watch_updates", {
        limit: 5,
        cursor: updates1.next_cursor,
      });
      assert.equal(updatesPage2.items.length, 1);
      assert.equal(updatesPage2.items[0].id, d1.id);
      assert.equal(updatesPage2.next_cursor, null);

      // Archive d2 locally.
      const archOut = await callChecked(rt.dispatch, "record_watch_feedback", {
        action: "archive",
        diff_source: "site_diffs",
        diff_id: d2.id,
        archived: true,
      });
      assert.equal(archOut.storage, "local");
      assert.equal(archOut.recorded, true);

      const afterArchive = await callChecked(rt.dispatch, "get_watch_updates", {});
      assert.deepEqual(
        afterArchive.items.map((i) => i.id),
        [d1.id],
      );

      // Account-level mute hides pricing_changed across views.
      const muteOut = await callChecked(rt.dispatch, "record_watch_feedback", {
        action: "mute",
        scope: "account",
        scope_json: { host: "rival.example", diff_type: "pricing_changed" },
      });
      assert.ok(muteOut.rule_id);
      const afterMute = await callChecked(rt.dispatch, "get_watch_updates", {});
      assert.equal(afterMute.items.length, 0);

      // Unmute restores visibility.
      await callChecked(rt.dispatch, "record_watch_feedback", {
        action: "unmute",
        rule_id: muteOut.rule_id,
      });
      const afterUnmute = await callChecked(rt.dispatch, "get_watch_updates", {});
      assert.equal(afterUnmute.items.length, 1);

      // Feedback validation: wrong_fact rejects project_id; useful requires project_id.
      await callExpectError(
        rt.dispatch,
        "record_watch_feedback",
        {
          action: "feedback",
          verdict: "wrong_fact",
          project_id: p1.project_id,
          target_type: "site_diff",
          target_id: d1.id,
        },
        "INVALID_ARGUMENTS",
      );
      const fb = await callChecked(rt.dispatch, "record_watch_feedback", {
        action: "feedback",
        verdict: "useful",
        project_id: p1.project_id,
        target_type: "site_diff",
        target_id: d1.id,
        note: "Confirmed pricing hike.",
      });
      assert.ok(fb.feedback_id);
    } finally {
      rt.close();
    }
  });

  it("enforces strict ID prefix routing and WATCH_LOCAL_PROJECT_NOT_ALLOWED in connected mode", async () => {
    const hostedCalls = [];
    const cloudProjectUuid = "01950000-0000-7000-8000-000000000042";

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-connected-watch",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const req = JSON.parse(String(init?.body ?? "{}"));
        hostedCalls.push({ name: req.params.name, args: req.params.arguments });
        if (req.params.name === "get_watch_updates") {
          return mcpOkResponse(req.id, {
            storage: "hosted",
            items: [
              {
                id: "01950000-0000-7000-8000-000000000099",
                diff_source: "site_diffs",
                diff_type: "traffic_surge",
                host: "cloudsite.example",
                project_ids: [cloudProjectUuid],
                account_level: false,
                data_month: "2026-12",
                summary: "Hosted cloud diff",
                created_at: "2026-12-11T12:00:00.000Z",
              },
            ],
            next_cursor: null,
          });
        }
        if (req.params.name === "get_watchlist") {
          return mcpOkResponse(req.id, {
            storage: "hosted",
            limits: { max_sites: 10, active_sites: 1, cooldown_sites: 0, cooldown_days: 7 },
            watches: [],
            watch_items: [],
            mute_rules: [],
            monthly_usage: { estimated_monthly_credits: 4, spent_this_month_credits: 2 },
            preview_cost: null,
          });
        }
        return mcpOkResponse(req.id, {
          storage: "hosted",
          action: "feedback",
          recorded: true,
          rule_id: null,
          feedback_id: "fb_cloud_1",
        });
      },
    });

    try {
      const localProj = await callChecked(rt.dispatch, "save_my_project", {
        name: "Local Only Project",
      });
      rt.siteResearch.upsertLocalWatch({
        action: "upsert",
        site: "localsite.example",
        linkProjectIds: [localProj.project_id],
      });
      const localDiff = rt.siteResearch.recordSiteDiff({
        host: "localsite.example",
        diffType: "pricing_changed",
        question: "pricing.plans",
        dataMonth: "2026-12",
        summary: "Local teardown comparison diff",
        createdAt: "2026-12-11T11:00:00.000Z",
      });

      // 1. Connected get_watch_updates with local proj_ stays 100% local (0 cloud calls!).
      const localOnlyUpdates = await callChecked(rt.dispatch, "get_watch_updates", {
        project_id: localProj.project_id,
      });
      assert.equal(localOnlyUpdates.storage, "local");
      assert.equal(localOnlyUpdates.items.length, 1);
      assert.equal(localOnlyUpdates.items[0].id, localDiff.id);
      assert.equal(hostedCalls.length, 0, "Local proj_ must never be sent to cloud");

      // 2. Connected get_watch_updates with cloud UUID routes to cloud only.
      const cloudOnlyUpdates = await callChecked(rt.dispatch, "get_watch_updates", {
        project_id: cloudProjectUuid,
      });
      assert.equal(cloudOnlyUpdates.storage, "hosted");
      assert.equal(cloudOnlyUpdates.items.length, 1);
      assert.equal(cloudOnlyUpdates.items[0].host, "cloudsite.example");
      assert.equal(hostedCalls.length, 1);

      // 3. Connected get_watch_updates without project_id merges hosted + local site_diffs.
      const merged = await callChecked(rt.dispatch, "get_watch_updates", {});
      assert.equal(merged.storage, "hosted");
      assert.equal(merged.items.length, 2);
      assert.deepEqual(
        merged.items.map((i) => i.host),
        ["cloudsite.example", "localsite.example"],
      );
      assert.equal(hostedCalls.length, 2);

      // 4. Connected update_watchlist rejects proj_ in link_project_ids, unlink_project_ids, and raw project_id.
      const callsBefore = hostedCalls.length;
      await callExpectError(
        rt.dispatch,
        "update_watchlist",
        { action: "upsert", site: "example.com", link_project_ids: [localProj.project_id] },
        "WATCH_LOCAL_PROJECT_NOT_ALLOWED",
      );
      await callExpectError(
        rt.dispatch,
        "update_watchlist",
        { action: "upsert", site: "example.com", unlink_project_ids: [localProj.project_id] },
        "WATCH_LOCAL_PROJECT_NOT_ALLOWED",
      );
      const rawProjErr = await rt.dispatch("update_watchlist", {
        action: "upsert",
        site: "example.com",
        project_id: localProj.project_id,
      });
      assert.equal(rawProjErr.type, "error");
      assert.equal(rawProjErr.code, "WATCH_LOCAL_PROJECT_NOT_ALLOWED");

      // 5. Connected record_watch_feedback & get_watchlist reject local proj_ with WATCH_LOCAL_PROJECT_NOT_ALLOWED.
      await callExpectError(
        rt.dispatch,
        "record_watch_feedback",
        {
          action: "mute",
          scope: "project",
          project_id: localProj.project_id,
          scope_json: { host: "example.com" },
        },
        "WATCH_LOCAL_PROJECT_NOT_ALLOWED",
      );
      await callExpectError(
        rt.dispatch,
        "get_watchlist",
        { project_id: localProj.project_id },
        "WATCH_LOCAL_PROJECT_NOT_ALLOWED",
      );
      assert.equal(hostedCalls.length, callsBefore, "Rejected proj_ calls must never touch cloud");

      // 6. Valid cloud UUID calls forward cleanly.
      const cloudWl = await callChecked(rt.dispatch, "get_watchlist", {
        project_id: cloudProjectUuid,
      });
      assert.equal(cloudWl.storage, "hosted");
      const cloudFb = await callChecked(rt.dispatch, "record_watch_feedback", {
        action: "feedback",
        verdict: "useful",
        project_id: cloudProjectUuid,
        target_type: "site_diff",
        target_id: "01950000-0000-7000-8000-000000000099",
      });
      assert.equal(cloudFb.storage, "hosted");
    } finally {
      rt.close();
    }
  });
});

describe("Local dashboard JSON APIs, secret redaction, and non-loopback HTTP security", () => {
  it("enforces strict /health payload, POST+Origin on all mutations, secret redaction, and SPA serving in loopback mode", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-web-api-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const configPath = join(tmpDir, "config.json");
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
      configPath,
      providersConfigPath: providersPath,
      playbooksDir,
      token: null,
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
      for (const path of ["/", "/matrix", "/brief", "/library", "/playbooks", "/watchlist", "/settings"]) {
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
        }
      }

      // 3. State-mutating and config-writing endpoints reject GET/PUT with 405 and missing/bad Origin with 403.
      for (const mutPath of [
        "/api/settings/cloud",
        "/api/settings/providers",
        "/api/watch-feedback",
        "/api/preferences",
        "/api/sites/example.com/query",
        "/api/sites/example.com/compare",
        "/api/projects/proj_1/update",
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

      // 4. Create project, list local playbooks, and update cloud + BYOK secrets without echoing plaintext.
      const createProj = await fetch(`${srv.url}/api/projects`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ name: "Dashboard Test Project", color: "#783afb" }),
      });
      assert.equal(createProj.status, 200);
      const createdJson = await createProj.json();
      assert.ok(createdJson.project_id.startsWith("proj_"));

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

      const secretCloudToken = "qwpat_super_secret_cloud_token_987654321";
      const saveCloudRes = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({
          action: "save",
          token: secretCloudToken,
          apiUrl: "https://mcp.quietwinners.com/mcp",
        }),
      });
      assert.equal(saveCloudRes.status, 200);
      const saveCloudText = await saveCloudRes.text();
      assert.equal(saveCloudText.includes(secretCloudToken), false, "Cloud token must never be echoed");
      assert.equal(JSON.parse(saveCloudText).cloud.connected, true);

      const secretByokKey = "similarweb_live_secret_key_xyz123456";
      const saveByokRes = await fetch(`${srv.url}/api/settings/providers`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({
          providerId: "similarweb",
          enabled: true,
          apiKey: secretByokKey,
        }),
      });
      assert.equal(saveByokRes.status, 200);
      const saveByokText = await saveByokRes.text();
      assert.equal(saveByokText.includes(secretByokKey), false, "BYOK API key must never be echoed");
      const settingsReadText = await (await fetch(`${srv.url}/api/settings`)).text();
      assert.equal(settingsReadText.includes(secretCloudToken), false);
      assert.equal(settingsReadText.includes(secretByokKey), false);
      const parsedSettings = JSON.parse(settingsReadText);
      assert.equal(parsedSettings.byokDetails.find((b) => b.id === "similarweb")?.configured, true);
      if (process.platform !== "win32") {
        assert.equal(statSync(providersPath).mode & 0o777, 0o600);
        assert.equal(statSync(configPath).mode & 0o777, 0o600);
      }
    } finally {
      await srv.close();
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces non-loopback startup requirements, Host/Origin validation, Secure cookies, login rate limits, and Bearer /mcp", async () => {
    const rt = createLocalRuntime({ dbPath: ":memory:", token: null, env: {} });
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
        const authedMcp = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/mcp",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              Authorization: `Bearer ${strongToken}`,
              "Content-Type": "application/json",
            },
          },
          { jsonrpc: "2.0", id: 1, method: "ping" },
        );
        assert.equal(authedMcp.status, 200);

        const unauthMcp = await rawHttpRequest(
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/mcp",
            method: "POST",
            headers: { Host: "qw.example.com", "Content-Type": "application/json" },
          },
          { jsonrpc: "2.0", id: 1, method: "ping" },
        );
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
          {
            hostname: "127.0.0.1",
            port: srv.port,
            path: "/mcp",
            method: "POST",
            headers: {
              Host: "qw.example.com",
              Authorization: "Bearer wrong-bearer-guess",
              "Content-Type": "application/json",
            },
          },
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
      configPath: join(tmpDir, "config.json"),
      providersConfigPath: join(tmpDir, "providers.json"),
      playbooksDir,
      token: null,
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
            cost_note: "Half-day frontend change",
          },
          why_it_works: ["Defaulting to annual billing increases prepaid cash flow [R1]."],
          proof: [],
          first_test: {
            experiment: "Run 14-day toggle split test on pricing page [R1].",
            pass_signal: "Annual plan share rises by at least 10 percentage points.",
            kill_criteria: "Paid signups drop more than 20% over 7 days.",
          },
          how_to: {
            prerequisites: "Baseline monthly vs annual conversion rate [R1].",
            steps: [
              {
                title: "Set annual as default tab",
                detail: "Show effective monthly equivalent clearly [R1].",
                caution: "Aggressive hidden toggles trigger chargebacks and support churn [R1].",
              },
            ],
            checks: [
              {
                what: "Checkout drop-off monitor",
                verify: "Compare pricing-to-checkout rate over 14 days and verify <15% checkout drop [R1].",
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
              excerpt: "Annual checkout share increased from 24% to 39%.",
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
      configPath: join(tmpDir, "config.json"),
      providersConfigPath: join(tmpDir, "providers.json"),
      token: null,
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
        dataBlocks: [],
        scorecard: null,
        coverage: { questionsAnswered: 0, questionsTotal: 0, missing: [] },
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
      } finally {
        await remoteNoSpa.close();
      }
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("validates /api/* POST args, maps McpToolError and ProvidersConfigError cleanly, and guards decodeURIComponent", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-api-errors-"));
    const envWithToken = { QUIETWINNERS_TOKEN: "env-secret-token-value" };
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      configPath: join(tmpDir, "config.json"),
      providersConfigPath: join(tmpDir, "providers.json"),
      env: envWithToken,
    });
    const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: envWithToken });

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

      const badFeedback = await fetch(`${srv.url}/api/watch-feedback`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ action: "bogus_action" }),
      });
      assert.equal(badFeedback.status, 400);
      assert.equal((await badFeedback.json()).code, "INVALID_ARGUMENTS");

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

      // Overlong BYOK key and cloud URL -> ProvidersConfigError mapped to 400 (not 500).
      const overlongByok = await fetch(`${srv.url}/api/settings/providers`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ providerId: "ahrefs", enabled: true, apiKey: "k".repeat(600) }),
      });
      assert.equal(overlongByok.status, 400);

      const overlongCloud = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({
          action: "save",
          apiUrl: `https://mcp.quietwinners.com/${"a".repeat(600)}`,
        }),
      });
      assert.equal(overlongCloud.status, 400);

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
        dataBlocks: [],
        scorecard: null,
        coverage: { questionsAnswered: 0, questionsTotal: 0, missing: [] },
        evidenceNos: [],
        versions: { registry: "1.4.0", interface: "1.4.0", minSkillVersion: null },
        createdAt: "2026-12-11T10:00:00.000Z",
      });
      const exportRes = await fetch(`${srv.url}/teardowns/${encodeURIComponent(td.id)}/export`);
      assert.equal(exportRes.status, 200);
      assert.equal(exportRes.headers.get("cache-control"), "no-store");

      // Cloud token precedence alignment: saving a config token while env token exists reports accurate source + notice and allows disconnect.
      const initialSettings = await (await fetch(`${srv.url}/api/settings`)).json();
      assert.equal(initialSettings.cloud.tokenSource, "env");
      assert.equal(initialSettings.cloud.storedTokenConfigured, false);

      const savedSettingsRes = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ action: "save", token: "ui-config-token-secret" }),
      });
      assert.equal(savedSettingsRes.status, 200);
      const savedSettingsText = await savedSettingsRes.text();
      assert.equal(savedSettingsText.includes("ui-config-token-secret"), false);
      assert.equal(savedSettingsText.includes("env-secret-token-value"), false);
      const savedSettings = JSON.parse(savedSettingsText);
      assert.equal(savedSettings.cloud.tokenSource, "config");
      assert.equal(savedSettings.cloud.storedTokenConfigured, true);
      assert.match(savedSettings.cloud.envTokenNotice ?? "", /QUIETWINNERS_TOKEN/);

      const disconnectedRes = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      assert.equal(disconnectedRes.status, 200);
      const disconnected = await disconnectedRes.json();
      assert.equal(disconnected.cloud.tokenSource, "env");
      assert.equal(disconnected.cloud.storedTokenConfigured, false);
      assert.equal(disconnected.cloud.envTokenNotice, null);
    } finally {
      await srv.close();
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("blocks leading-whitespace local proj_ bypasses in connected mode and handles stableSerialize/unknown watchId cleanly", async () => {
    const hostedCalls = [];
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      token: "cloud-pat-whitespace-test",
      remoteFetchImpl: async (_url, init) => {
        const req = JSON.parse(String(init.body));
        hostedCalls.push(req);
        return mcpOkResponse(req.id, { ok: true });
      },
    });

    try {
      // 1. Leading/trailing whitespace on proj_ IDs must still return WATCH_LOCAL_PROJECT_NOT_ALLOWED with 0 cloud calls.
      const wsLink = await rt.dispatch("update_watchlist", {
        action: "upsert",
        site: "example.com",
        link_project_ids: [" proj_123"],
      });
      assert.equal(wsLink.type, "error");
      assert.equal(wsLink.code, "WATCH_LOCAL_PROJECT_NOT_ALLOWED");

      const wsUnlink = await rt.dispatch("update_watchlist", {
        action: "upsert",
        site: "example.com",
        unlink_project_ids: ["\tproj_123 "],
      });
      assert.equal(wsUnlink.type, "error");
      assert.equal(wsUnlink.code, "WATCH_LOCAL_PROJECT_NOT_ALLOWED");

      const wsProj = await rt.dispatch("update_watchlist", {
        action: "upsert",
        site: "example.com",
        project_id: " proj_123",
      });
      assert.equal(wsProj.type, "error");
      assert.equal(wsProj.code, "WATCH_LOCAL_PROJECT_NOT_ALLOWED");

      const wsFb = await rt.dispatch("record_watch_feedback", {
        action: "mute",
        scope: "project",
        project_id: " proj_123",
        scope_json: { host: "example.com" },
      });
      assert.equal(wsFb.type, "error");
      assert.equal(wsFb.code, "WATCH_LOCAL_PROJECT_NOT_ALLOWED");

      const wsList = await rt.dispatch("get_watchlist", { project_id: " proj_123" });
      assert.equal(wsList.type, "error");
      assert.equal(wsList.code, "WATCH_LOCAL_PROJECT_NOT_ALLOWED");
      assert.equal(hostedCalls.length, 0);

      // 2. stableSerialize omits undefined keys so JSON round-tripping produces zero spurious diffs.
      await rt.siteResearch.writeFinding("stable.example", {
        layer: "private",
        findingId: "f-pricing-1",
        question: "pricing.plans",
        param: null,
        level: "quick",
        status: "supported",
        state: "valid",
        claimType: "verified",
        value: { plan: "Starter", price: 10 },
        statement: "Starter $10/mo",
        subItems: null,
        extra: null,
        evidenceNos: [],
        source: "local",
        planId: null,
        assignmentId: null,
        asOf: "2026-12-01",
        registryVersion: "1.4.0",
      });
      assert.equal(rt.siteResearch.recordLocalComparisonDiffs("stable.example").length, 0);

      await rt.siteResearch.writeFinding("stable.example", {
        layer: "private",
        findingId: "f-pricing-1",
        question: "pricing.plans",
        param: null,
        level: "quick",
        status: "supported",
        state: "valid",
        claimType: "verified",
        value: { plan: "Starter", price: 10, unused: undefined },
        statement: "Starter $10/mo",
        subItems: null,
        extra: null,
        evidenceNos: [],
        source: "local",
        planId: null,
        assignmentId: null,
        asOf: "2026-12-02",
        registryVersion: "1.4.0",
      });
      assert.equal(rt.siteResearch.recordLocalComparisonDiffs("stable.example").length, 0);

      // 3. upsertLocalWatch with an unknown watchId for an already-watched site falls back cleanly instead of throwing UNIQUE constraint.
      const firstWatch = rt.siteResearch.upsertLocalWatch({
        action: "upsert",
        site: "stable.example",
        accountPinned: true,
      });
      assert.equal(firstWatch.ok, true);
      const updatedWatch = rt.siteResearch.upsertLocalWatch({
        action: "upsert",
        site: "stable.example",
        watchId: "watch_unknown_id_999",
        accountPinned: true,
        items: [{ itemKind: "page_check", question: "pricing", frequency: "weekly" }],
      });
      assert.equal(updatedWatch.ok, true);
      assert.equal(updatedWatch.watch.watchId, firstWatch.watch.watchId);
      assert.equal(updatedWatch.watch.items.length, 1);
    } finally {
      rt.close();
    }
  });

  it("paginates 25 cloud + 6 interleaved local watch updates at page size 20 returning all 31 unique items without drops", async () => {
    // Generate 25 cloud items (timestamps 2026-12-11T10:25:00Z down to 10:01:00Z)
    // and 6 local items interleaved across pages (10:24:30Z, 10:20:30Z, 10:15:30Z, 10:10:30Z, 10:05:30Z, 10:00:30Z).
    const allCloudItems = Array.from({ length: 25 }, (_, i) => {
      const minute = 25 - i;
      const mm = String(minute).padStart(2, "0");
      const seq = String(25 - i).padStart(2, "0");
      return {
        id: `01950000-0000-7000-8000-0000000000${seq}`,
        diff_source: "site_diffs",
        diff_type: "traffic_surge",
        host: `cloud-${seq}.example`,
        project_ids: [],
        account_level: true,
        data_month: "2026-12",
        summary: `Cloud diff #${seq}`,
        created_at: `2026-12-11T10:${mm}:00.000Z`,
      };
    });

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-merged-pagination",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const req = JSON.parse(String(init?.body ?? "{}"));
        assert.equal(req.params.name, "get_watch_updates");
        const args = req.params.arguments ?? {};
        const reqLimit = typeof args.limit === "number" ? args.limit : 20;
        const rawCur = typeof args.cursor === "string" ? args.cursor : null;
        let startIdx = 0;
        if (rawCur) {
          const m = /^cloud_offset_(\d+)$/.exec(rawCur);
          assert.ok(m, `Unexpected cloud cursor received: ${rawCur}`);
          startIdx = Number(m[1]);
        }
        const slice = allCloudItems.slice(startIdx, startIdx + reqLimit);
        const nextIdx = startIdx + slice.length;
        return mcpOkResponse(req.id, {
          storage: "hosted",
          items: slice,
          next_cursor: nextIdx < allCloudItems.length ? `cloud_offset_${nextIdx}` : null,
        });
      },
    });

    try {
      const localMinutes = [24, 20, 15, 10, 5, 0];
      const localIds = [];
      for (const minute of localMinutes) {
        const mm = String(minute).padStart(2, "0");
        const diff = rt.siteResearch.recordSiteDiff({
          host: `local-${mm}.example`,
          diffType: "pricing_changed",
          question: "pricing.plans",
          dataMonth: "2026-12",
          summary: `Local diff at 10:${mm}:30`,
          createdAt: `2026-12-11T10:${mm}:30.000Z`,
        });
        localIds.push(diff.id);
      }

      const collected = [];
      let cursor = undefined;
      let pages = 0;
      do {
        pages += 1;
        assert.ok(pages <= 5, "Pagination must converge without looping");
        const pageOut = await callChecked(rt.dispatch, "get_watch_updates", {
          limit: 20,
          ...(cursor ? { cursor } : {}),
        });
        assert.equal(pageOut.storage, "hosted");
        assert.ok(pageOut.items.length <= 20);
        collected.push(...pageOut.items);
        cursor = pageOut.next_cursor;
      } while (cursor);

      assert.equal(collected.length, 31, `Expected all 31 items (25 cloud + 6 local), got ${collected.length}`);
      const uniqueIds = new Set(collected.map((item) => item.id));
      assert.equal(uniqueIds.size, 31, "All 31 returned items must be unique");

      for (const c of allCloudItems) {
        assert.ok(uniqueIds.has(c.id), `Missing cloud item ${c.id}`);
      }
      for (const lid of localIds) {
        assert.ok(uniqueIds.has(lid), `Missing local item ${lid}`);
      }

      // Verify strict descending (created_at DESC, id DESC) ordering across pages.
      for (let i = 1; i < collected.length; i += 1) {
        const prev = collected[i - 1];
        const curr = collected[i];
        const cmp =
          prev.created_at.localeCompare(curr.created_at) || prev.id.localeCompare(curr.id);
        assert.ok(cmp > 0, `Expected descending order at index ${i}: ${prev.created_at} vs ${curr.created_at}`);
      }
    } finally {
      rt.close();
    }
  });

  it("wipes credentials on Cloud apiUrl or BYOK baseUrl changes, enforces https/official hosts, and rejects invalid dashboard questionOverrides", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-endpoint-wipe-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const configPath = join(tmpDir, "config.json");
    const providersPath = join(tmpDir, "providers.json");

    const receivedRequests = [];
    const rt = createLocalRuntime({
      dbPath,
      configPath,
      providersConfigPath: providersPath,
      token: null,
      env: {},
      remoteFetchImpl: async (url, init) => {
        receivedRequests.push({
          url: String(url),
          auth: init?.headers?.authorization ?? null,
        });
        return mcpOkResponse(1, {
          storage: "hosted",
          limits: { max_sites: 10, active_sites: 0, cooldown_sites: 0, cooldown_days: 7 },
          watches: [],
          watch_items: [],
          mute_rules: [],
          monthly_usage: { estimated_monthly_credits: 0, spent_this_month_credits: 0 },
          preview_cost: null,
        });
      },
    });
    const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: {} });

    try {
      const originalCloudToken = "test-cloud-tok-alpha";
      const freshCloudToken = "test-cloud-tok-beta";
      const save1 = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({
          action: "save",
          token: originalCloudToken,
          apiUrl: "https://mcp.quietwinners.com/mcp",
        }),
      });
      assert.equal(save1.status, 200);
      receivedRequests.length = 0;

      // 1. Non-loopback plain http:// Cloud endpoint is rejected with 400.
      const httpCloud = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({
          action: "save",
          token: freshCloudToken,
          apiUrl: "http://evil.example/mcp",
        }),
      });
      assert.equal(httpCloud.status, 400);

      // 2. Changing Cloud apiUrl WITHOUT supplying a token in the same request returns 400,
      // wipes the stored token, and NEVER sends the old token to the new URL!
      const urlChangeNoToken = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({
          action: "save",
          apiUrl: "http://127.0.0.1:19999/mcp",
        }),
      });
      assert.equal(urlChangeNoToken.status, 400);
      assert.equal(receivedRequests.length, 0, "Old cloud token must NEVER be sent to changed apiUrl");
      assert.equal(rt.remote.isConnected(), false, "Stored cloud token must be wiped on rejected endpoint switch");

      // 3. Changing Cloud apiUrl WITH a new token in the same request succeeds and uses ONLY the new token.
      const newCloudToken = "test-cloud-tok-gamma";
      const urlChangeWithToken = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({
          action: "save",
          apiUrl: "https://staging.quietwinners.example/mcp",
          token: newCloudToken,
        }),
      });
      assert.equal(urlChangeWithToken.status, 200);
      assert.ok(receivedRequests.length >= 1);
      assert.equal(receivedRequests[0].url, "https://staging.quietwinners.example/mcp");
      assert.equal(receivedRequests[0].auth, `Bearer ${newCloudToken}`);

      // 4. BYOK: save valid Similarweb key on default host, then reject arbitrary third-party baseUrl and default loopback baseUrl.
      const saveSw = await fetch(`${srv.url}/api/settings/providers`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ providerId: "similarweb", enabled: true, apiKey: "sw-orig-secret" }),
      });
      assert.equal(saveSw.status, 200);

      for (const badByokUrl of ["https://attacker.example", "http://api.similarweb.com", "http://127.0.0.1:18888"]) {
        const res = await fetch(`${srv.url}/api/settings/providers`, {
          method: "POST",
          headers: { origin: srv.url, "content-type": "application/json" },
          body: JSON.stringify({ providerId: "similarweb", enabled: true, baseUrl: badByokUrl, apiKey: "sw-new" }),
        });
        assert.equal(res.status, 400, `Expected 400 for BYOK baseUrl ${badByokUrl}`);
      }

      // Changing BYOK baseUrl to an official path override without apiKey wipes stored key and returns 400.
      const byokChangeNoKey = await fetch(`${srv.url}/api/settings/providers`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({
          providerId: "similarweb",
          enabled: true,
          baseUrl: "https://api.similarweb.com/custom-proxy",
        }),
      });
      assert.equal(byokChangeNoKey.status, 400);
      const settingsAfterWipe = await (await fetch(`${srv.url}/api/settings`)).json();
      assert.equal(
        settingsAfterWipe.byokDetails.find((b) => b.id === "similarweb")?.configured,
        false,
        "Stored BYOK API key must be wiped when changing baseUrl without a new key",
      );

      // 5. Dashboard rejects unsupported or typo questionOverrides with 400.
      const badOverrideRes = await fetch(`${srv.url}/api/settings/providers`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ questionOverrides: { "traffic.visits": "ahrefs" } }),
      });
      assert.equal(badOverrideRes.status, 400);

      const typoOverrideRes = await fetch(`${srv.url}/api/settings/providers`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ questionOverrides: { "traffic.visits": "similar_web" } }),
      });
      assert.equal(typoOverrideRes.status, 400);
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

    const rt = createLocalRuntime({ dbPath: ":memory:", token: null, env: {} });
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
                 if (v < 2 || !s) process.exit(2);`,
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

  it("blocks ambient QUIETWINNERS_TOKEN from leaking to changed Cloud apiUrl across save, disconnect, and restart, and handles pre-existing BYOK loopback wipe cleanly", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-env-noleak-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const configPath = join(tmpDir, "config.json");
    const providersPath = join(tmpDir, "providers.json");

    const ambientEnvCred = "env-ambient-cred-do-not-leak";
    const customCred = "custom-endpoint-cred-explicit";
    const envWithAmbient = { QUIETWINNERS_TOKEN: ambientEnvCred };
    const receivedRequests = [];

    const rt = createLocalRuntime({
      dbPath,
      configPath,
      providersConfigPath: providersPath,
      env: envWithAmbient,
      remoteFetchImpl: async (url, init) => {
        receivedRequests.push({
          url: String(url),
          auth: init?.headers?.authorization ?? null,
        });
        return mcpOkResponse(1, {
          storage: "hosted",
          limits: { max_sites: 10, active_sites: 0, cooldown_sites: 0, cooldown_days: 7 },
          watches: [],
          watch_items: [],
          mute_rules: [],
          monthly_usage: { estimated_monthly_credits: 0, spent_this_month_credits: 0 },
          preview_cost: null,
        });
      },
    });
    const srv = await startLocalHttpServer(rt, { host: "127.0.0.1", port: 0, env: envWithAmbient });

    try {
      const customApiUrl = "https://custom.endpoint.example/mcp";

      // 1. Switch to custom apiUrl with an explicit token -> only customCred is sent.
      const step1 = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ action: "save", apiUrl: customApiUrl, token: customCred }),
      });
      assert.equal(step1.status, 200);
      const step1Body = await step1.json();
      assert.equal(step1Body.cloud.tokenSource, "config");
      assert.equal(step1Body.cloud.envTokenNotice, null);
      assert.ok(receivedRequests.every((r) => r.auth !== `Bearer ${ambientEnvCred}`));
      receivedRequests.length = 0;

      // 2. Second save on customApiUrl WITHOUT a token must NOT promote ambientEnvCred.
      const step2 = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ action: "save", apiUrl: customApiUrl }),
      });
      assert.equal(step2.status, 200);
      assert.equal(rt.config.token, customCred);
      assert.ok(receivedRequests.every((r) => r.auth === `Bearer ${customCred}`));
      receivedRequests.length = 0;

      // 3. Disconnect while on customApiUrl must NOT fall back to ambientEnvCred.
      const step3 = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      assert.equal(step3.status, 200);
      const step3Body = await step3.json();
      assert.equal(rt.remote.isConnected(), false);
      assert.equal(rt.config.token, null);
      assert.equal(step3Body.cloud.connected, false);
      assert.equal(step3Body.cloud.tokenSource, "none");
      assert.equal(receivedRequests.length, 0);

      // 4. Subsequent save on customApiUrl without a token after disconnect stays disconnected (0 leaks).
      const step4 = await fetch(`${srv.url}/api/settings/cloud`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ action: "save", apiUrl: customApiUrl }),
      });
      assert.equal(step4.status, 200);
      assert.equal(rt.remote.isConnected(), false);
      assert.equal(rt.config.token, null);
      assert.equal(receivedRequests.length, 0);

      // 5. Simulated restart via loadLocalConfig must NEVER bind ambientEnvCred to stored customApiUrl.
      const restartedNoStoredToken = loadLocalConfig(
        { configPath, providersConfigPath: providersPath },
        envWithAmbient,
      );
      assert.equal(restartedNoStoredToken.apiUrl, customApiUrl);
      assert.equal(restartedNoStoredToken.token, null);

      writeStoredConfig({ apiUrl: customApiUrl, token: customCred }, configPath);
      const restartedWithStoredToken = loadLocalConfig(
        { configPath, providersConfigPath: providersPath },
        envWithAmbient,
      );
      assert.equal(restartedWithStoredToken.apiUrl, customApiUrl);
      assert.equal(restartedWithStoredToken.token, customCred);

      // Matching QUIETWINNERS_API_URL still picks up ambientEnvCred.
      const matchingEnvCfg = loadLocalConfig(
        { configPath, providersConfigPath: providersPath },
        { QUIETWINNERS_TOKEN: ambientEnvCred, QUIETWINNERS_API_URL: customApiUrl },
      );
      assert.equal(matchingEnvCfg.token, ambientEnvCred);

      // 6. Pre-existing loopback BYOK baseUrl with QUIETWINNERS_ALLOW_LOOPBACK_BYOK unset returns 400 (never 500) on key wipe.
      writeFileSync(
        providersPath,
        `${JSON.stringify(
          {
            version: 1,
            cloud: { enabled: true },
            byok: {
              similarweb: {
                enabled: true,
                apiKey: "sw-loopback-existing",
                baseUrl: "http://127.0.0.1:18765",
              },
            },
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      const wipeLoopbackRes = await fetch(`${srv.url}/api/settings/providers`, {
        method: "POST",
        headers: { origin: srv.url, "content-type": "application/json" },
        body: JSON.stringify({ providerId: "similarweb", baseUrl: null }),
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

  it("advances merged watch pagination watermark monotonically across duplicate Cloud+Local IDs and empty-stream edge cases", async () => {
    const mkCloudItem = (id, createdAt) => ({
      id,
      diff_source: "site_diffs",
      diff_type: "pricing_changed",
      host: "dup.example",
      project_ids: [],
      account_level: true,
      data_month: null,
      summary: `Cloud update ${id}`,
      variant_kind: null,
      question: "pricing.plans",
      insight: null,
      detail: null,
      archived: false,
      created_at: createdAt,
    });

    const createPagedCloudMock = (cloudItems) => {
      let calls = 0;
      return {
        getCalls: () => calls,
        fetchImpl: async (_url, init) => {
          calls += 1;
          const req = JSON.parse(String(init?.body ?? "{}"));
          assert.equal(req.params.name, "get_watch_updates");
          const limit = req.params.arguments?.limit ?? 20;
          const cursor = req.params.arguments?.cursor ?? null;
          const start = cursor ? Number(String(cursor).replace("cloud_page_", "")) : 0;
          const slice = cloudItems.slice(start, start + limit);
          const nextIdx = start + slice.length;
          return mcpOkResponse(req.id, {
            storage: "hosted",
            items: slice,
            next_cursor: nextIdx < cloudItems.length ? `cloud_page_${nextIdx}` : null,
          });
        },
      };
    };

    // Case A: 21 cloud items + 2 local items sharing dup_shared_diff_01 on page 1 -> emitted once in strict descending order.
    const dupId = "dup_shared_diff_01";
    const cloud21 = [];
    for (let i = 21; i >= 1; i -= 1) {
      const id = i === 15 ? dupId : `cloud_dup_${String(i).padStart(2, "0")}`;
      const ts = `2026-12-11T00:${String(i).padStart(2, "0")}:00.000Z`;
      cloud21.push(mkCloudItem(id, ts));
    }
    const mockA = createPagedCloudMock(cloud21);
    const rtA = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-dup-page",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      env: {},
      remoteFetchImpl: mockA.fetchImpl,
    });
    try {
      rtA.siteResearch.recordSiteDiff({
        id: dupId,
        host: "dup.example",
        diffType: "pricing_changed",
        question: "pricing.plans",
        dataMonth: "2026-12",
        summary: "Local duplicate copy",
        createdAt: "2026-12-11T00:15:00.000Z",
      });
      rtA.siteResearch.recordSiteDiff({
        id: "local_tail_oldest",
        host: "dup.example",
        diffType: "pricing_changed",
        question: "pricing.plans",
        dataMonth: "2026-12",
        summary: "Oldest local update",
        createdAt: "2026-12-10T23:59:00.000Z",
      });

      const allA = [];
      let cursorA = null;
      for (let p = 0; p < 5; p += 1) {
        const res = await callChecked(rtA.dispatch, "get_watch_updates", {
          limit: 20,
          ...(cursorA ? { cursor: cursorA } : {}),
        });
        allA.push(...res.items);
        cursorA = res.next_cursor;
        if (!cursorA) break;
      }
      assert.equal(cursorA, null);
      assert.equal(allA.length, 22, "Expected 21 cloud + 1 unique local = 22 items");
      assert.equal(allA.filter((x) => x.id === dupId).length, 1, "Shared ID must be emitted exactly once");
      assert.equal(new Set(allA.map((x) => x.id)).size, 22);
      for (let i = 1; i < allA.length; i += 1) {
        const prev = allA[i - 1];
        const curr = allA[i];
        const ordered =
          prev.created_at > curr.created_at ||
          (prev.created_at === curr.created_at && prev.id > curr.id);
        assert.ok(ordered, `Expected strict descending order at index ${i}`);
      }
    } finally {
      rtA.close();
    }

    // Case B: Empty local (25 cloud + 0 local) paginates cleanly across 2 pages.
    const cloud25 = Array.from({ length: 25 }, (_, idx) => {
      const n = 25 - idx;
      return mkCloudItem(`cloud_only_${String(n).padStart(2, "0")}`, `2026-12-11T01:${String(n).padStart(2, "0")}:00.000Z`);
    });
    const mockB = createPagedCloudMock(cloud25);
    const rtB = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-empty-local",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      env: {},
      remoteFetchImpl: mockB.fetchImpl,
    });
    try {
      const p1 = await callChecked(rtB.dispatch, "get_watch_updates", { limit: 20 });
      assert.equal(p1.items.length, 20);
      assert.ok(p1.next_cursor);
      const p2 = await callChecked(rtB.dispatch, "get_watch_updates", { limit: 20, cursor: p1.next_cursor });
      assert.equal(p2.items.length, 5);
      assert.equal(p2.next_cursor, null);
      assert.equal(new Set([...p1.items, ...p2.items].map((i) => i.id)).size, 25);
    } finally {
      rtB.close();
    }

    // Case C: Empty cloud (0 cloud + 25 local) paginates cleanly without re-querying exhausted cloud stream.
    const mockC = createPagedCloudMock([]);
    const rtC = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok-empty-cloud",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      env: {},
      remoteFetchImpl: mockC.fetchImpl,
    });
    try {
      for (let n = 1; n <= 25; n += 1) {
        rtC.siteResearch.recordSiteDiff({
          id: `local_only_${String(n).padStart(2, "0")}`,
          host: "localonly.example",
          diffType: "pricing_changed",
          question: "pricing.plans",
          dataMonth: "2026-12",
          summary: `Local only #${n}`,
          createdAt: `2026-12-11T02:${String(n).padStart(2, "0")}:00.000Z`,
        });
      }
      const p1 = await callChecked(rtC.dispatch, "get_watch_updates", { limit: 20 });
      assert.equal(p1.items.length, 20);
      assert.ok(p1.next_cursor);
      const callsAfterP1 = mockC.getCalls();
      const p2 = await callChecked(rtC.dispatch, "get_watch_updates", { limit: 20, cursor: p1.next_cursor });
      assert.equal(p2.items.length, 5);
      assert.equal(p2.next_cursor, null);
      assert.equal(mockC.getCalls(), callsAfterP1, "Exhausted cloud stream must not be re-queried on page 2");
      assert.equal(new Set([...p1.items, ...p2.items].map((i) => i.id)).size, 25);
    } finally {
      rtC.close();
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
