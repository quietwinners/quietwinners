import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import React from "react";
import { renderToString } from "react-dom/server";
import { createServer as createViteServer } from "vite";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = join(HERE, "..");
const DIST_DIR = join(WEB_DIR, "dist");

describe("@quietwinners/web built bundle and SSR checks", () => {
  it("produces clean static dist/ assets with .qw-ui isolation and zero node:* imports", () => {
    const indexHtmlPath = join(DIST_DIR, "index.html");
    assert.ok(existsSync(indexHtmlPath), "packages/web/dist/index.html must exist after build");
    const html = readFileSync(indexHtmlPath, "utf8");
    assert.ok(html.includes('<div id="root"></div>'));
    assert.match(html, /\/assets\/index-[^"']+\.js/);
    assert.match(html, /\/assets\/index-[^"']+\.css/);

    const assetsDir = join(DIST_DIR, "assets");
    const files = readdirSync(assetsDir);
    const jsFiles = files.filter((f) => f.endsWith(".js"));
    const cssFiles = files.filter((f) => f.endsWith(".css"));
    assert.ok(jsFiles.length >= 1, "Expected at least one built JS asset");
    assert.ok(cssFiles.length >= 1, "Expected at least one built CSS asset");

    for (const jsFile of jsFiles) {
      const code = readFileSync(join(assetsDir, jsFile), "utf8");
      for (const forbidden of [
        "node:sqlite",
        "node:fs",
        "node:crypto",
        "node:http",
        "node:child_process",
        "QUIETWINNERS_AUTH_TOKEN_PLAINTEXT",
      ]) {
        assert.equal(
          code.includes(forbidden),
          false,
          `Built browser bundle ${jsFile} must not reference ${forbidden}`,
        );
      }
    }

    const combinedCss = cssFiles.map((f) => readFileSync(join(assetsDir, f), "utf8")).join("\n");
    assert.ok(combinedCss.includes(".qw-ui"), "Built CSS must include .qw-ui scoped workspace styles");
    assert.ok(combinedCss.includes(".qw-sidebar"), "Built CSS must include 240px sidebar styles");
    assert.ok(combinedCss.includes("240px"), "Built CSS must define 240px sidebar width");
    assert.equal(
      /:root\s*\{[^}]*--card-radius/.test(combinedCss),
      false,
      "Built CSS must not pollute :root with global card variables",
    );
  });

  it("routes SPA paths cleanly and renders Project Matrix, Account Settings, Sidebar, and LoginGate via SSR", async () => {
    const vite = await createViteServer({
      root: WEB_DIR,
      logLevel: "silent",
      server: { middlewareMode: true },
      appType: "custom",
    });
    try {
      const { parseWorkspaceRoute, isSpaInternalPath } = await vite.ssrLoadModule("/src/routes.ts");
      const { buildMatrixViewModel } = await vite.ssrLoadModule("/src/matrixAdapter.ts");
      const { Sidebar } = await vite.ssrLoadModule("/src/components/Sidebar.tsx");
      const { LoginGate } = await vite.ssrLoadModule("/src/components/LoginGate.tsx");
      const { InspectorDrawer } = await vite.ssrLoadModule("/src/components/InspectorDrawer.tsx");
      const { App } = await vite.ssrLoadModule("/src/App.tsx");

      // Routing checks
      assert.deepEqual(parseWorkspaceRoute("/", true), { page: "matrix" });
      assert.deepEqual(parseWorkspaceRoute("/", false), { page: "library" });
      assert.deepEqual(parseWorkspaceRoute("/matrix", true), { page: "matrix" });
      assert.deepEqual(parseWorkspaceRoute("/brief", true), { page: "brief" });
      assert.deepEqual(parseWorkspaceRoute("/sites/Acme.Example", true), {
        page: "sites",
        host: "acme.example",
      });
      assert.deepEqual(parseWorkspaceRoute("/playbooks/free-tools", true), {
        page: "playbooks",
        playbookId: "free-tools",
      });
      assert.deepEqual(parseWorkspaceRoute("/watchlist", true), { page: "watchlist" });
      assert.deepEqual(parseWorkspaceRoute("/settings", true), { page: "settings" });

      // /teardowns/* and /api/* stay standard server links, not intercepted by SPA router.
      assert.equal(isSpaInternalPath("/matrix"), true);
      assert.equal(isSpaInternalPath("/sites/acme.example"), true);
      assert.equal(isSpaInternalPath("/teardowns/td_123"), false);
      assert.equal(isSpaInternalPath("/api/settings"), false);

      // Matrix view model adapter
      const sampleProject = {
        project_id: "proj_sample1",
        name: "PDF Tools",
        my_domain: "mypdf.example",
        pitch: "Fast browser PDF utilities",
        stage: "launched",
        markets: ["US"],
        languages: ["en"],
        budget_tier: "bootstrapped",
        channels: ["seo"],
        exclusions: {},
        matrix_columns: ["traffic.visits", "pricing.plans"],
        status: "active",
        base_version: 1,
        updated_at: "2026-12-11T10:00:00.000Z",
        updated_via: "local_mcp",
        dispositions: [
          {
            site: "rival.example",
            status: "core_rival",
            reason: "Direct rival",
            updated_at: "2026-12-11T10:00:00.000Z",
          },
        ],
        recent_logs: [],
        context_packet: {
          text: "# Project: PDF Tools",
          approx_tokens: 10,
          updated_at: "2026-12-11T10:00:00.000Z",
          updated_via: "local_mcp",
        },
        matrix_snapshot: {
          columns: ["traffic.visits", "pricing.plans"],
          rows: [
            {
              site: "mypdf.example",
              is_self: true,
              disposition: null,
              cells: [
                {
                  question: "traffic.visits",
                  status: "available",
                  by: "you",
                  statement: "40k/mo",
                  value: { low: 40000 },
                  as_of: "2026-11-30",
                },
              ],
            },
            {
              site: "rival.example",
              is_self: false,
              disposition: "core_rival",
              cells: [
                {
                  question: "traffic.visits",
                  status: "available",
                  by: "you",
                  statement: "160k/mo",
                  value: { low: 160000 },
                  as_of: "2026-11-30",
                },
                {
                  question: "pricing.plans",
                  status: "available",
                  by: "you",
                  statement: "Pro $29/mo",
                  value: [{ plan: "Pro", price: 29, currency: "USD", period: "month" }],
                  as_of: "2026-11-30",
                },
              ],
            },
          ],
        },
      };

      const vm = buildMatrixViewModel(sampleProject, {
        activeDisposition: "core_rival",
        activePresetId: "overview",
      });
      assert.equal(vm.rows.length, 2);
      assert.equal(vm.rows[0].isOwnSite, true);
      assert.equal(vm.rows[0].cells["traffic.visits"].relativeRatio, 0.25);
      assert.equal(vm.rows[1].cells["traffic.visits"].relativeRatio, 1);
      assert.equal(vm.rows[1].cells["pricing.plans"].display, "Pro $29/month");
      assert.equal(vm.dispositionTabs.find((t) => t.id === "core_rival")?.count, 1);

      // SSR render Sidebar (240px collapsible Project + Account nav)
      const sidebarHtml = renderToString(
        React.createElement(Sidebar, {
          collapsed: false,
          mobileOpen: false,
          onToggleCollapsed: () => {},
          onCloseMobile: () => {},
          route: { page: "matrix" },
          onNavigate: () => {},
          projects: [sampleProject],
          activeProjectId: sampleProject.project_id,
          projectColors: { proj_sample1: "#783afb" },
          onSelectProject: () => {},
          onOpenNewProject: () => {},
          connection: {
            connected: false,
            label: "Offline local mode",
            apiUrl: "https://mcp.quietwinners.com/mcp",
          },
          sitesCount: 2,
          teardownsCount: 1,
          playbooksCount: 3,
          watchesCount: 1,
          authRequired: false,
          onLogout: () => {},
        }),
      );
      assert.ok(sidebarHtml.includes("PDF Tools"));
      assert.ok(sidebarHtml.includes("#783afb"));
      assert.ok(sidebarHtml.includes("/matrix"));
      assert.ok(sidebarHtml.includes("/brief"));
      assert.ok(sidebarHtml.includes("/sites"));
      assert.ok(sidebarHtml.includes("/library"));
      assert.ok(sidebarHtml.includes("/playbooks"));
      assert.ok(sidebarHtml.includes("/watchlist"));
      assert.ok(sidebarHtml.includes("/settings"));

      // SSR render LoginGate
      const loginHtml = renderToString(
        React.createElement(LoginGate, { onAuthenticated: () => {} }),
      );
      assert.ok(loginHtml.includes("QUIETWINNERS_AUTH_TOKEN"));
      assert.ok(loginHtml.includes("Sign in"));

      // SSR render App shell cleanly inside .qw-ui container
      const appHtml = renderToString(React.createElement(App));
      assert.ok(appHtml.includes("qw-ui"));
      assert.ok(appHtml.includes("Quiet Winners"));

      // InspectorDrawer must reject javascript:, data:, and file: URIs while rendering safe https: links.
      const findingInspectorHtml = renderToString(
        React.createElement(InspectorDrawer, {
          payload: {
            kind: "live_finding",
            host: "acme.example",
            finding: {
              id: "f_1",
              question: "pricing.plans",
              label: "Pricing",
              summary: "Pro tier at $29/mo",
              section: "Pricing",
              source: "local",
              period: "2026-12",
              evidence: [
                { id: "e1", ref: "e1", label: "JS XSS", url: "javascript:alert(1)" },
                { id: "e2", ref: "e2", label: "Data URI", url: "data:text/html,<script>alert(1)</script>" },
                { id: "e3", ref: "e3", label: "File URI", url: "file:///etc/passwd" },
                { id: "e4", ref: "e4", label: "Valid HTTPS", url: "https://acme.example/pricing" },
              ],
            },
          },
          onClose: () => {},
          onNavigate: () => {},
        }),
      );
      assert.equal(findingInspectorHtml.includes('href="javascript:'), false);
      assert.equal(findingInspectorHtml.includes('href="data:'), false);
      assert.equal(findingInspectorHtml.includes('href="file:'), false);
      assert.ok(findingInspectorHtml.includes('href="https://acme.example/pricing"'));

      const unsafeEvidenceHtml = renderToString(
        React.createElement(InspectorDrawer, {
          payload: {
            kind: "evidence",
            ref: { id: "e5", ref: "e5", label: "Unsafe Ref", url: "javascript:alert(2)" },
          },
          onClose: () => {},
          onNavigate: () => {},
        }),
      );
      assert.equal(unsafeEvidenceHtml.includes("href="), false);
      assert.ok(unsafeEvidenceHtml.includes("javascript:alert(2)"));

      const safeEvidenceHtml = renderToString(
        React.createElement(InspectorDrawer, {
          payload: {
            kind: "evidence",
            ref: { id: "e6", ref: "e6", label: "Safe Ref", url: "https://acme.example/proof" },
          },
          onClose: () => {},
          onNavigate: () => {},
        }),
      );
      assert.ok(safeEvidenceHtml.includes('href="https://acme.example/proof"'));
    } finally {
      await vite.close();
    }
  });
});
