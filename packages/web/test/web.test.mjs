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
      // The local watchlist page is gone; its old path falls back like any unknown path.
      assert.deepEqual(parseWorkspaceRoute("/watchlist", true), { page: "matrix" });
      assert.equal(isSpaInternalPath("/watchlist"), false);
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
          sitesCount: 2,
          teardownsCount: 1,
          playbooksCount: 3,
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
      assert.ok(sidebarHtml.includes("/settings"));
      assert.equal(sidebarHtml.includes("/watchlist"), false);
      assert.equal(/cloud|sign in/i.test(sidebarHtml), false);

      // SSR render LoginGate
      const loginHtml = renderToString(
        React.createElement(LoginGate, { onAuthenticated: () => {} }),
      );
      assert.ok(loginHtml.includes("QUIETWINNERS_AUTH_TOKEN"));
      assert.ok(loginHtml.includes("Unlock this server"));
      assert.equal(loginHtml.includes("Sign in to Quiet Winners"), false);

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

      // PlaybooksView tag + condition auto-hiding, health audit drawer, and detail export actions
      const {
        PlaybooksView,
        computePlaybookFacetCounts,
        filterLocalPlaybooks,
      } = await vite.ssrLoadModule("/src/views/PlaybooksView.tsx");

      const samplePlaybooks = [
        {
          id: "local_pb_free-tools",
          slug: "free-tools",
          title: "Free Utility Landing Pages",
          summary: "Capture high-intent search queries with fast browser utilities.",
          version: 2,
          source: "local",
          href: "/playbooks/free-tools",
          entryKind: "tactic",
          knowledgeStatus: "active",
          evidenceLevel: "L3",
          tags: [
            { key: "free_tools", label: "Free tools" },
            { key: "programmatic_seo", label: "Programmatic SEO" },
          ],
          customTags: ["q4_sprint"],
          conditions: {
            budget: "zero_budget",
            cadence: "one_off",
            team_size: "solo",
            time_to_results: "mid_term",
          },
          stepsCount: 2,
        },
        {
          id: "local_pb_annual-toggle",
          slug: "annual-toggle",
          title: "Default Annual Billing Toggle",
          summary: "Test default annual pricing presentation with clear savings breakdown.",
          version: 1,
          source: "local",
          href: "/playbooks/annual-toggle",
          entryKind: "tactic",
          knowledgeStatus: "contested",
          evidenceLevel: "L4",
          tags: [{ key: "pricing", label: "Pricing" }],
          customTags: [],
          conditions: {
            budget: "zero_budget",
            cadence: "one_off",
            time_to_results: "short_term",
          },
          stepsCount: 1,
        },
        {
          id: "local_pb_draft-note",
          slug: "draft-note",
          title: "Unclassified Rough Draft",
          summary: "Inbox note without tags yet.",
          version: 1,
          source: "local",
          href: "/playbooks/draft-note",
          entryKind: "tactic",
          knowledgeStatus: "draft",
          evidenceLevel: "L5",
          tags: [],
          customTags: [],
          conditions: {},
          stepsCount: 0,
        },
      ];

      // Auto-hide tags and conditions with 0 local playbooks
      const allCounts = computePlaybookFacetCounts(samplePlaybooks, "all");
      assert.deepEqual(
        allCounts.tags.map((t) => t.id),
        ["free_tools", "pricing", "programmatic_seo", "q4_sprint"],
      );
      assert.deepEqual(
        allCounts.budgets.map((b) => b.id),
        ["zero_budget"],
      );
      assert.deepEqual(
        allCounts.timeToResults.map((t) => t.id),
        ["short_term", "mid_term"],
      );

      const pricingCounts = computePlaybookFacetCounts(samplePlaybooks, "pricing");
      assert.equal(pricingCounts.effectiveTag, "pricing");
      assert.deepEqual(
        pricingCounts.timeToResults.map((t) => t.id),
        ["short_term"],
      );

      // Zero-count activeTag falls back to "all" BEFORE scoping conditions
      const staleTagCounts = computePlaybookFacetCounts(samplePlaybooks, "nonexistent_tag");
      assert.equal(staleTagCounts.effectiveTag, "all");
      assert.deepEqual(
        staleTagCounts.timeToResults.map((t) => t.id),
        ["short_term", "mid_term"],
      );

      // Tag + condition filtering
      const filtered = filterLocalPlaybooks(samplePlaybooks, {
        tag: "programmatic_seo",
        budget: "zero_budget",
        query: "",
      });
      assert.deepEqual(
        filtered.map((p) => p.slug),
        ["free-tools"],
      );

      const sampleAudit = {
        ok: true,
        total_playbooks: 2,
        active_count: 1,
        draft_count: 0,
        contested_count: 1,
        superseded_count: 0,
        archived_count: 0,
        contested_ids: ["local_pb_annual-toggle"],
        stale_ids: ["local_pb_free-tools"],
        high_inference_ids: ["local_pb_annual-toggle"],
        superseded_ids: [],
        issues: [],
      };

      const playbooksListHtml = renderToString(
        React.createElement(PlaybooksView, {
          playbookId: null,
          onNavigate: () => {},
          onInspect: () => {},
          onPeek: () => {},
          initialListData: {
            playbooksDir: "/tmp/playbooks",
            items: samplePlaybooks,
            audit: sampleAudit,
          },
          defaultAuditOpen: true,
        }),
      );

      // Tag + condition chips: present facets rendered, zero-count facets hidden
      assert.ok(playbooksListHtml.includes('data-tag-chip="all"'));
      assert.ok(playbooksListHtml.includes('data-tag-chip="free_tools"'));
      assert.ok(playbooksListHtml.includes('data-tag-chip="pricing"'));
      assert.ok(playbooksListHtml.includes('data-tag-chip="q4_sprint"'));
      assert.ok(playbooksListHtml.includes('data-condition-chip="budget:zero_budget"'));
      assert.equal(playbooksListHtml.includes('data-condition-chip="budget:high_budget"'), false);
      assert.ok(playbooksListHtml.includes("Unclassified Rough Draft"));

      // Audit banner + open drawer with clickable IDs
      assert.ok(playbooksListHtml.includes("Library Health Audit"));
      assert.ok(playbooksListHtml.includes('data-audit-drawer="open"'));
      assert.ok(playbooksListHtml.includes("local_pb_annual-toggle"));
      assert.ok(playbooksListHtml.includes("local_pb_free-tools"));

      // Detail mode with editorial v3 PlaybookCardView and one-click YAML/MD export buttons
      const structuredContent = {
        entry_kind: "tactic",
        knowledge_status: "active",
        evidence_level: "L3",
        tags: ["free_tools", "programmatic_seo"],
        conditions: {
          budget: "zero_budget",
          cadence: "one_off",
          team_size: "solo",
          time_to_results: "mid_term",
        },
        at_a_glance: {
          best_for: "Zero-upload client-side utilities",
          skip_if: "Each page needs manual writing",
          cost_note: "1-2 weeks build",
        },
        why_it_works: ["Focused tool pages capture non-branded search intent [R1]."],
        proof: [
          {
            subject: "fasttool.example",
            host: "fasttool.example",
            outcome: "positive",
            metric: "78% organic visits",
            takeaway: "Utility routes drove 78% of organic visits [R1].",
          },
        ],
        first_test: {
          experiment: "Ship 5 converters and measure completions over 14 days [R1].",
          pass_signal: "200 impressions and 10% completion rate.",
          kill_criteria: "Under 20 impressions after 28 days.",
        },
        how_to: {
          prerequisites: "Top 20 format conversion pairs [R1].",
          steps: [
            {
              title: "Ship MVP routes",
              detail: "Publish 5 client-side converters [R1].",
              caution: "Duplicate routes without distinct utility lose rankings quickly [R1].",
            },
          ],
          checks: [
            {
              what: "Indexation check",
              verify: "Inspect coverage in Search Console; 4 of 5 routes indexed within 14 days.",
            },
          ],
        },
        sources: [
          {
            ref: "R1",
            title: "Field Notes",
            author: "Local Builder",
            url: "https://notes.example/tools",
            publisher: "Field Archive",
            evidence_level: "L3",
            origin: "observed_external",
            published_at: "2026-11-01",
            verified_at: "2026-12-01",
            excerpt: "Utility routes drove 78% of organic visits.",
            note: "Established domain authority.",
          },
        ],
        conflicts: [],
        related: [{ id: "local_pb_annual-toggle", why: "Runs after this one" }],
        history: [{ at: "2026-12-01", action: "NEW", summary: "Initial distillation." }],
      };

      const playbookDetailHtml = renderToString(
        React.createElement(PlaybooksView, {
          playbookId: "free-tools",
          onNavigate: () => {},
          onInspect: () => {},
          onPeek: () => {},
          initialDetailData: {
            playbook: samplePlaybooks[0],
            detail: { content: structuredContent, appliesTo: {}, examples: [] },
            related: { "local_pb_annual-toggle": { title: "Default to annual billing" } },
            content: structuredContent,
            appliesTo: {},
            baseVersion: 2,
            location: "free-tools.yaml",
          },
        }),
      );

      assert.match(
        playbookDetailHtml,
        /data-section-kind="related"[\s\S]*href="\/playbooks\/local_pb_annual-toggle"[^>]*>[\s\S]*Default to annual billing/,
      );
      assert.ok(playbookDetailHtml.includes('data-section-kind="why"'));
      assert.ok(playbookDetailHtml.includes('data-section-kind="examples"'));
      assert.ok(playbookDetailHtml.includes('data-section-kind="how-to"'));
      assert.ok(playbookDetailHtml.includes("Duplicate routes without distinct utility"));
      assert.ok(playbookDetailHtml.includes('data-section-kind="sources"'));
      assert.ok(playbookDetailHtml.includes('href="/api/playbooks/free-tools/export?format=yaml"'));
      assert.ok(playbookDetailHtml.includes('href="/api/playbooks/free-tools/export?format=md"'));
      assert.ok(playbookDetailHtml.includes("Export .yaml"));
      assert.ok(playbookDetailHtml.includes("Export .md"));
      assert.ok(playbookDetailHtml.includes("free-tools.yaml"));

      // Mismatched initialDetailData must not render stale playbook or stale export links
      const staleDetailHtml = renderToString(
        React.createElement(PlaybooksView, {
          playbookId: "annual-toggle",
          onNavigate: () => {},
          onInspect: () => {},
          onPeek: () => {},
          initialDetailData: {
            playbook: samplePlaybooks[0],
            detail: { content: structuredContent, appliesTo: {}, examples: [] },
            content: structuredContent,
            appliesTo: {},
            baseVersion: 2,
            location: "free-tools.yaml",
          },
        }),
      );
      assert.equal(staleDetailHtml.includes("Free Utility Landing Pages"), false);
      assert.equal(staleDetailHtml.includes("free-tools/export"), false);
    } finally {
      await vite.close();
    }
  });
});
