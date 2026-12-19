import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { createElement } from "react";
import { renderToString } from "react-dom/server";

import {
  bracketMatchesEvidenceKey,
  classifyTimelineDiffType,
  ComparisonMatrixTable,
  computeNewSinceDividerIndex,
  computeThreeMonthTrafficDelta,
  DEFAULT_MESSAGES,
  EvidenceHighlightedText,
  formatMatrixTrafficDelta,
  formatTimelineDiffLabel,
  groupMatrixColumns,
  hasKeyboardModifier,
  isEditableKeyboardTarget,
  isInteractiveTarget,
  PlaybookCardView,
  RendererLink,
  RendererProvider,
  resolveNextTimelineSelection,
  resolveOverflowMenuKeyIndex,
  resolveTimelineQueueKeySelection,
  safeCssColor,
  safeFaviconSrc,
  sanitizeRendererHref,
  shouldTriggerInspectClick,
  shouldTriggerSpacePeek,
  shouldTriggerTimelineRowKeyActivation,
  SiteLiveCardGrid,
  SiteTimelineFeed,
  useRendererContext,
} from "../dist/index.js";
import { exportTeardownHtml, getWorkspaceCss, WORKSPACE_CSS } from "../dist/ssr.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = resolve(HERE, "..");
const REPO_ROOT = resolve(PKG_ROOT, "../..");

/**
 * Renders a React tree with renderToString under both a pure SSR environment
 * (window/document undefined) and a simulated client environment, asserting
 * byte-for-byte hydration parity and zero React console errors or warnings.
 */
function assertSsrAndHydrationParity(elementFactory) {
  const errors = [];
  const origError = console.error;
  const origWarn = console.warn;
  console.error = (...args) => errors.push(args.map(String).join(" "));
  console.warn = (...args) => errors.push(args.map(String).join(" "));

  const hadWindow = "window" in globalThis;
  const origWindow = globalThis.window;
  const hadDocument = "document" in globalThis;
  const origDocument = globalThis.document;

  try {
    // Pass 1: Pure server render
    delete globalThis.window;
    delete globalThis.document;
    const serverHtml = renderToString(elementFactory());

    // Pass 2: Repeat server render to confirm determinism (no Date.now/Math.random drift)
    const serverHtmlRepeat = renderToString(elementFactory());
    assert.equal(serverHtml, serverHtmlRepeat, "SSR output must be deterministic");

    // Pass 3: Simulated client initial render for React hydration consistency
    globalThis.window = {
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    };
    globalThis.document = {
      getElementById: () => null,
    };
    const clientHtml = renderToString(elementFactory());

    assert.equal(
      clientHtml,
      serverHtml,
      "Initial client render must match SSR HTML byte-for-byte to avoid React hydration mismatches",
    );
    assert.deepEqual(errors, [], `Unexpected console errors/warnings during render: ${errors.join("; ")}`);
    return serverHtml;
  } finally {
    console.error = origError;
    console.warn = origWarn;
    if (hadWindow) globalThis.window = origWindow;
    else delete globalThis.window;
    if (hadDocument) globalThis.document = origDocument;
    else delete globalThis.document;
  }
}

/**
 * Extracts all style rule selectors and @keyframes names from CSS text,
 * descending into @media and @supports blocks while skipping comments.
 */
function parseCssStructure(cssText) {
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [];
  const keyframeNames = [];
  const customPropDecls = [];
  const customPropRefs = [];

  for (const m of stripped.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) {
    customPropRefs.push(m[1]);
  }

  function walkBlock(src, startIndex, insideKeyframes) {
    let i = startIndex;
    let buf = "";
    while (i < src.length) {
      const ch = src[i];
      if (ch === "}") {
        return i + 1;
      }
      if (ch === "{") {
        const prelude = buf.trim();
        buf = "";
        if (prelude.startsWith("@keyframes") || prelude.startsWith("@-webkit-keyframes")) {
          const name = prelude.replace(/^@(?:-webkit-)?keyframes\s+/, "").trim();
          keyframeNames.push(name);
          i = walkBlock(src, i + 1, true);
        } else if (prelude.startsWith("@media") || prelude.startsWith("@supports") || prelude.startsWith("@layer")) {
          i = walkBlock(src, i + 1, false);
        } else {
          if (!insideKeyframes && prelude.length > 0) {
            // Split selector list on top-level commas (outside [...] and (...))
            let depthBracket = 0;
            let depthParen = 0;
            let current = "";
            for (const c of prelude) {
              if (c === "[") depthBracket += 1;
              else if (c === "]") depthBracket = Math.max(0, depthBracket - 1);
              else if (c === "(") depthParen += 1;
              else if (c === ")") depthParen = Math.max(0, depthParen - 1);
              if (c === "," && depthBracket === 0 && depthParen === 0) {
                if (current.trim()) selectors.push(current.trim());
                current = "";
              } else {
                current += c;
              }
            }
            if (current.trim()) selectors.push(current.trim());
          }
          // Inspect declaration body for CSS custom property definitions
          const bodyStart = i + 1;
          let depth = 1;
          i += 1;
          while (i < src.length && depth > 0) {
            if (src[i] === "{") depth += 1;
            else if (src[i] === "}") depth -= 1;
            i += 1;
          }
          const body = src.slice(bodyStart, i - 1);
          for (const decl of body.split(";")) {
            const m = /^\s*(--[A-Za-z0-9_-]+)\s*:/.exec(decl);
            if (m) customPropDecls.push(m[1]);
          }
        }
        continue;
      }
      if (ch === ";" && buf.trim().startsWith("@")) {
        buf = "";
        i += 1;
        continue;
      }
      buf += ch;
      i += 1;
    }
    return i;
  }

  walkBlock(stripped, 0, false);
  return { selectors, keyframeNames, customPropDecls, customPropRefs };
}

test("RendererProvider & useRendererContext inject renderLink, ScrollContainer, formatters, and messages", () => {
  function Probe() {
    const ctx = useRendererContext();
    return createElement(
      "div",
      { className: "qw-ui" },
      createElement(
        ctx.ScrollContainer,
        { axis: "x", "data-test-scroll": "yes" },
        ctx.renderLink({ href: "/sites/acme", children: ctx.t("workspace.matrix.siteColumn") }),
        createElement("span", { "data-num": "1" }, ctx.formatters.formatNumber(13000)),
        createElement("span", { "data-cur": "1" }, ctx.formatters.formatCurrency(49, "USD")),
        createElement("span", { "data-pct": "1" }, ctx.formatters.formatPercent(14.5)),
        createElement("span", { "data-date": "1" }, ctx.formatters.formatDate("2026-11-15")),
        createElement("span", { "data-month": "1" }, ctx.formatters.formatMonth("2026-11")),
      ),
    );
  }

  const CustomScroll = ({ children, ...rest }) =>
    createElement("section", { ...rest, "data-custom-scroll": "smooth" }, children);

  const html = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      {
        locale: "en",
        messages: { "workspace.matrix.siteColumn": "Target Domain" },
        ScrollContainer: CustomScroll,
        renderLink: ({ href, children }) =>
          createElement("a", { href: `/en${href}`, "data-framework-link": "router" }, children),
        formatters: {
          formatMonth: (val) => `M(${String(val)})`,
        },
      },
      createElement(Probe),
    ),
  );

  assert.match(html, /data-custom-scroll="smooth"/);
  assert.match(html, /data-framework-link="router"/);
  assert.match(html, /href="\/en\/sites\/acme"/);
  assert.match(html, /Target Domain/);
  assert.match(html, /13,000/);
  assert.match(html, /\$49/);
  assert.match(html, /14\.5%/);
  assert.match(html, /Nov 15, 2026/);
  assert.match(html, /M\(2026-11\)/);
});

test("ComparisonMatrixTable renders sticky spec table, all 4 cellStatus states, sparklines, data bars, slots, and mobile cards with SSR/hydration parity", () => {
  const columns = [
    {
      key: "traffic.visits",
      label: "Monthly Visits",
      columnType: "traffic",
      period: "2026-11",
      watchActive: true,
      watchFrequencyLabel: "1x/mo",
    },
    {
      key: "pricing.plans",
      label: "Pricing",
      columnType: "pricing",
      period: "2026-11",
      watchActive: true,
      watchFrequencyLabel: "4x/mo",
    },
    {
      key: "search.overview",
      label: "Organic Keywords",
      columnType: "seo",
      period: "2026-11",
    },
    {
      key: "ads.libraries",
      label: "Active Ads",
      columnType: "ads",
    },
  ];

  const rows = [
    {
      host: "mytool.example",
      isOwnSite: true,
      href: "/sites/mytool",
      cells: {
        "traffic.visits": {
          layer: "official",
          display: "42k",
          period: "2026-11",
          sparkline: [18000, 22000, 27000, 31000, 38000, 42000],
          relativeRatio: 0.25,
          cellStatus: "idle",
        },
        "pricing.plans": {
          layer: "local",
          display: "$19/mo",
          period: "2026-11",
          cellStatus: "fresh",
        },
        "search.overview": {
          layer: "official",
          numericValue: 120,
          numericKind: "number",
          relativeRatio: 0.14,
          cellStatus: "running",
        },
        "ads.libraries": {
          layer: "empty",
          cellStatus: "failed_refunded",
        },
      },
    },
    {
      host: "rival.example",
      slug: "rival-example",
      href: "/sites/rival-example",
      riskIndicator: { tone: "risk", label: "Pricing changed this month" },
      cells: {
        "traffic.visits": {
          layer: "official",
          display: "180k",
          period: "2026-11",
          sparkline: [90000, 110000, 125000, 145000, 165000, 180000],
          relativeRatio: 1.0,
          cellStatus: "idle",
          evidence: [{ ref: "e1", label: "Traffic panel", url: "https://rival.example/stats" }],
        },
        "pricing.plans": {
          layer: "your_ai",
          display: "$49/mo",
          period: "2026-11",
          evidence: [{ ref: "e2", label: "Pricing page", url: "https://rival.example/pricing" }],
        },
        "search.overview": {
          layer: "official",
          numericValue: 840,
          numericKind: "number",
          relativeRatio: 1.0,
        },
        "ads.libraries": {
          layer: "empty",
        },
      },
    },
  ];

  const html = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      {
        renderLink: ({ href, children, className }) =>
          createElement("a", { href, className, "data-link-slot": "custom" }, children),
      },
      createElement(ComparisonMatrixTable, {
        columns,
        rows,
        dispositionTabs: [
          { id: "core_rival", label: "Core Rivals", count: 5 },
          { id: "reference", label: "Reference", count: 2 },
        ],
        activeDisposition: "core_rival",
        columnPresets: [
          {
            id: "overview",
            label: "Overview",
            columns: ["traffic.visits", "pricing.plans", "search.overview", "ads.libraries"],
          },
          { id: "pricing", label: "Pricing", columns: ["pricing.plans"] },
        ],
        activePresetId: "overview",
        onInspect: () => {},
        onPeek: () => {},
        headerActionSlot: (col) =>
          createElement("button", { type: "button", "data-col-action": col.key }, "Refresh"),
        cellActionSlot: ({ row, column }) =>
          createElement("button", { type: "button", "data-cell-action": `${row.host}:${column.key}` }, "Act"),
        rowHoverActionsSlot: (row) =>
          createElement("button", { type: "button", "data-row-hover": row.host }, "Compare"),
        sharedWatchBadgeSlot: (row) =>
          row.host === "rival.example"
            ? createElement("span", { "data-shared-watch": "true" }, "Watched in 2 projects")
            : null,
        libraryMatchBannerSlot: createElement("div", { "data-library-banner": "true" }, "2 reports in library"),
        actionBridgeSlot: createElement("button", { type: "button", "data-action-bridge": "true" }, "Act with AI"),
        accessNoticeSlot: createElement("div", { "data-access-notice": "true" }, "Workspace notice"),
      }),
    ),
  );

  // Scoped root + desktop & mobile views
  assert.match(html, /class="qw-ui qw-matrix"/);
  assert.match(html, /qw-matrix-desktop/);
  assert.match(html, /qw-matrix-mobile/);

  // Tabs, presets, watch dots, risk dot, sparkline, 3px data bar
  assert.match(html, /Core Rivals/);
  assert.match(html, /qw-watch-dot/);
  assert.match(html, /4x\/mo/);
  assert.match(html, /qw-risk-dot--risk/);
  assert.match(html, /qw-sparkline--up/);
  assert.match(html, /qw-matrix-databar-fill" style="width:100%"/);

  // 2px layer accents
  assert.match(html, /data-layer="official"/);
  assert.match(html, /data-layer="local"/);

  // All 4 cellStatus states
  assert.match(html, /data-cell-status="idle"/);
  assert.match(html, /data-cell-status="running"/);
  assert.match(html, /data-cell-status="fresh"/);
  assert.match(html, /data-cell-status="failed_refunded"/);
  assert.match(html, /Updating\.\.\./);
  assert.match(html, /Unavailable \(refunded\)/);

  // All 7 slot families
  assert.match(html, /data-col-action="traffic\.visits"/);
  assert.match(html, /data-cell-action="rival\.example:pricing\.plans"/);
  assert.match(html, /data-row-hover="rival\.example"/);
  assert.match(html, /data-shared-watch="true"/);
  assert.match(html, /data-library-banner="true"/);
  assert.match(html, /data-action-bridge="true"/);
  assert.match(html, /data-access-notice="true"/);
  assert.match(html, /data-link-slot="custom"/);
});

test("SiteLiveCardGrid places objective hard data strictly above summary insights and separates official vs private layers", () => {
  const html = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(SiteLiveCardGrid, {
        site: {
          host: "converter.example",
          title: "Converter Studio",
          summary: "Browser-based document utility.",
          category: "Utility",
          period: "2026-11",
        },
        metrics: [
          {
            id: "m-visits",
            label: "Monthly Visits",
            value: "1.45M",
            delta: "+24%",
            deltaTone: "positive",
            period: "2026-11",
            source: "official",
            sparkline: [800000, 920000, 1100000, 1200000, 1340000, 1450000],
            evidence: [{ ref: "e1", label: "Traffic snapshot", url: "https://converter.example/stats" }],
          },
        ],
        findings: [
          {
            id: "f-seo",
            question: "search.overview",
            label: "Organic Search Footprint",
            section: "Acquisition & SEO",
            displayValue: "18,400 keywords",
            summary: "Non-branded utility pages drive 82% of traffic [e1].",
            source: "official",
            period: "2026-11",
            evidence: [{ ref: "e1", label: "Keyword export", url: "https://converter.example/seo" }],
          },
        ],
        summaryInsights: [
          {
            id: "ins-1",
            heading: "Growth Pattern Summary",
            body: "Programmatic utility templates scale cleanly with low maintenance [e1].",
            period: "2026-11",
            evidence: [{ ref: "e1", label: "Keyword export", url: "https://converter.example/seo" }],
          },
        ],
        operators: [
          {
            name: "Studio North LLC",
            tier: "confirmed",
            summary: "Listed in checkout footer and terms page.",
            period: "2026-11",
            evidence: [{ ref: "e2", label: "Terms page", url: "https://converter.example/terms" }],
          },
          {
            name: "Alex Mercer",
            tier: "likely",
            summary: "Two independent build threads match domain launch dates.",
            period: "2026-11",
            evidence: [{ ref: "e3", label: "Launch post", url: "https://forum.example/p/1" }],
          },
        ],
        privateFindings: [
          {
            id: "pf-1",
            question: "pricing.plans",
            label: "Local Pricing Notes",
            summary: "Tested annual checkout flow; 20% discount applied automatically [e4].",
            source: "local",
            period: "2026-11",
            evidence: [{ ref: "e4", label: "Local check" }],
          },
        ],
        onInspect: () => {},
        onPeek: () => {},
        cellActionSlot: (finding) =>
          createElement("button", { type: "button", "data-finding-action": finding.id }, "Refresh"),
        sharedWatchBadgeSlot: createElement("span", { "data-shared-watch": "live" }, "Watched"),
        actionBridgeSlot: createElement("button", { type: "button", "data-bridge": "live" }, "Export"),
        accessNoticeSlot: createElement("div", { "data-notice": "live" }, "Snapshot notice"),
      }),
    ),
  );

  assert.match(html, /class="qw-ui qw-live-card"/);

  // Strict ordering: objective hard metrics -> official findings -> summary insights -> private layer
  const metricsPos = html.indexOf('data-section-kind="metrics"');
  const findingsPos = html.indexOf('data-section-kind="findings"');
  const insightsPos = html.indexOf('data-section-kind="insights"');
  const privateDividerPos = html.indexOf("qw-live-layer-divider");
  const privateSectionPos = html.indexOf('data-section-kind="private"');

  assert.ok(metricsPos > 0, "metrics section must render");
  assert.ok(findingsPos > metricsPos, "findings section must follow metrics");
  assert.ok(insightsPos > findingsPos, "summary insights must render strictly after objective hard data");
  assert.ok(privateDividerPos > insightsPos, "private layer divider must separate official and private layers");
  assert.ok(privateSectionPos > privateDividerPos, "private section must follow divider");

  // Evidence chips, attribution tiers, and slots
  assert.match(html, /\[e1\]/);
  assert.match(html, /qw-tier-badge--confirmed/);
  assert.match(html, /qw-tier-badge--likely/);
  assert.match(html, /data-finding-action="f-seo"/);
  assert.match(html, /data-shared-watch="live"/);
  assert.match(html, /data-bridge="live"/);
  assert.match(html, /data-notice="live"/);
});

test("PlaybookCardView renders list/grid and detail views with prevalence bars, trajectory bars, and proof examples", () => {
  const samplePlaybook = {
    id: "pb-001",
    slug: "programmatic-tool-pages",
    title: "Programmatic Single-Purpose Tool Pages",
    summary: "Ship dedicated conversion routes for each format pair to capture non-branded search intent.",
    version: 3,
    source: "official",
    href: "/playbooks/programmatic-tool-pages",
    tags: [
      { key: "type:utility", label: "Utilities" },
      { key: "stage:seeking_growth", label: "Seeking growth" },
    ],
    latestStats: {
      period: "2026-11",
      candidateDenominator: 13000,
      adoptedCount: 1840,
      adoptedBoardRate: 0.184,
      nonAdoptedBoardRate: 0.062,
      trackGrowingPct: 0.42,
      trackCrashPct: 0.19,
      trackRecoveryPct: 0.11,
    },
  };

  const listHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "list",
        layout: "grid",
        items: [samplePlaybook],
        itemBadgeSlot: () => createElement("span", { "data-item-badge": "1" }, "Featured"),
        accessNoticeSlot: createElement("div", { "data-list-notice": "1" }, "List note"),
      }),
    ),
  );

  assert.match(listHtml, /class="qw-ui qw-playbook qw-playbook--list"/);
  assert.match(listHtml, /qw-pb-list--grid/);
  assert.match(listHtml, /Programmatic Single-Purpose Tool Pages/);
  assert.match(listHtml, /1,840 of 13,000 observed sites/);
  assert.match(listHtml, /18\.4%/);
  assert.match(listHtml, /6\.2%/);
  assert.match(listHtml, /data-item-badge="1"/);

  const detailHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: samplePlaybook,
        backHref: "/playbooks",
        statusSelectorSlot: createElement("select", { "data-status-selector": "working" }),
        actionBridgeSlot: createElement("button", { type: "button", "data-pb-bridge": "1" }, "Export Spec"),
        accessNoticeSlot: createElement("div", { "data-pb-notice": "1" }, "Detail notice"),
        onInspect: () => {},
        detail: {
          mechanismMd: "Build static landing pages around **high-intent format pairs**.",
          prerequisites: ["Client-side processing keeps per-visit compute near zero."],
          steps: [
            { title: "Map top 50 format pairs", detailMd: "Validate search demand before coding templates." },
          ],
          boundaries: ["Thin boilerplate pages lose rankings during core updates."],
          risksMd: "Search updates can compress long-tail traffic quickly.",
          examples: [
            {
              period: "2026-11",
              host: "fastpdf.example",
              href: "/sites/fastpdf",
              role: "benchmark",
              summary: "Scaled to 1.2M visits across 280 converter pages [e1].",
              detail: { monthly_visits: "1.2M", pages: 280 },
              evidenceRefs: [{ ref: "e1", label: "Traffic panel", url: "https://fastpdf.example/stats" }],
            },
            {
              period: "2026-11",
              host: "thinconv.example",
              role: "crash",
              summary: "Lost 64% organic traffic after template duplication [e2].",
              evidenceRefs: [{ ref: "e2", label: "Traffic history", url: "https://thinconv.example/hist" }],
            },
            {
              period: "2026-11",
              host: "reboundtool.example",
              role: "recovery",
              summary: "Pruned low-use routes and recovered 48% of prior traffic [e3].",
              evidenceRefs: [{ ref: "e3", label: "Recovery snapshot" }],
            },
          ],
        },
      }),
    ),
  );

  assert.match(detailHtml, /class="qw-ui qw-playbook qw-playbook--detail"/);
  assert.match(detailHtml, /Adoption &amp; leaderboard rate/);
  assert.match(detailHtml, /Post-board trajectory/);
  assert.match(detailHtml, /42%/);
  assert.match(detailHtml, /19%/);
  assert.match(detailHtml, /11%/);
  assert.match(detailHtml, /Through Nov 2026/);
  // Zero win-rate or causal claims
  assert.equal(/win[\s-]?rate/i.test(detailHtml), false);
  // Monthly examples share the evidence rows and say what happened to each site
  assert.match(detailHtml, /data-example-role="benchmark"[\s\S]*fastpdf\.example[\s\S]*Benchmark/);
  assert.match(detailHtml, /data-example-role="crash"[\s\S]*thinconv\.example[\s\S]*Decline/);
  assert.match(detailHtml, /data-example-role="recovery"[\s\S]*reboundtool\.example[\s\S]*Rebound/);
  // Slots rendered inside single-column editorial layout (no left rail, no repeating right margin)
  assert.match(detailHtml, /data-status-selector="working"/);
  assert.match(detailHtml, /data-pb-bridge="1"/);
  assert.match(detailHtml, /data-pb-notice="1"/);
  assert.equal(detailHtml.includes("qw-pb-rail"), false);
  assert.equal(detailHtml.includes("qw-pb-detail-layout"), false);
  assert.equal(detailHtml.includes("qw-margin"), false);

  // Compact single-column drawer mode: headingLevel=2, hideTopLine=true; <= 10 sources hides inline pills and footnote numbers
  const citedDrawerHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        headingLevel: 2,
        hideTopLine: true,
        backHref: "/playbooks",
        headerActionsSlot: createElement("button", { type: "button", "data-drawer-act": "1" }, "Copy"),
        playbook: {
          ...samplePlaybook,
          tags: [{ key: "programmatic_seo", label: "Programmatic SEO" }],
          evidenceLevel: "L2",
        },
        detail: {
          content: {
            entry_kind: "tactic",
            knowledge_status: "active",
            evidence_level: "L2",
            tags: ["programmatic_seo"],
            why_it_works: ["Single-purpose pages capture exact query intent [R1]."],
            sources: [
              {
                ref: "R1",
                title: "Search Intent Study",
                url: "https://study.example/seo",
                excerpt: "Single-purpose landing pages outperformed broad hubs.",
              },
            ],
          },
        },
      }),
    ),
  );
  assert.match(citedDrawerHtml, /<h2 class="qw-pb-detail-title">/);
  assert.match(citedDrawerHtml, /<h3 class="qw-pb-h2">Why it works<\/h3>/);
  assert.match(citedDrawerHtml, /qw-pb-inline-slots[\s\S]*data-drawer-act="1"/);
  assert.equal(citedDrawerHtml.includes("<h1 "), false);
  assert.equal(citedDrawerHtml.includes("qw-pb-top-line"), false);
  assert.equal(citedDrawerHtml.includes("qw-cite-pill"), false);
  assert.equal(citedDrawerHtml.includes("[R1]"), false);
  assert.match(citedDrawerHtml, /Single-purpose pages capture exact query intent\./);
  assert.match(citedDrawerHtml, /qw-pb-sources" data-numbered="false"/);
  assert.equal(citedDrawerHtml.includes("qw-margin"), false);
  assert.equal(citedDrawerHtml.includes("qw-pb-rail"), false);

  // Drawer mode with > 10 sources turns inline citation pills and numbered footnotes on
  const elevenSourceDrawerHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        headingLevel: 2,
        hideTopLine: true,
        backHref: "/playbooks",
        playbook: {
          ...samplePlaybook,
          tags: [{ key: "programmatic_seo", label: "Programmatic SEO" }],
          evidenceLevel: "L2",
        },
        detail: {
          content: {
            entry_kind: "tactic",
            knowledge_status: "active",
            evidence_level: "L2",
            tags: ["programmatic_seo"],
            why_it_works: ["Eleventh cohort study confirms retention lift [R11]."],
            sources: Array.from({ length: 11 }, (_, idx) => ({
              ref: `R${idx + 1}`,
              title: `Search Intent Study ${idx + 1}`,
              url: `https://study.example/seo-${idx + 1}`,
              excerpt: "Single-purpose landing pages outperformed broad hubs.",
            })),
          },
        },
      }),
    ),
  );
  assert.match(elevenSourceDrawerHtml, /qw-cite-pill/);
  assert.match(elevenSourceDrawerHtml, /data-citation-ref="R11"/);
  assert.match(elevenSourceDrawerHtml, /class="qw-src-n">11<\/span>/);
  assert.match(elevenSourceDrawerHtml, /data-numbered="true"/);
});

test("SiteTimelineFeed renders pricing structuredDiff, variants, collapsible promos, unknown diff_type fallback, insight split, divider, and keyboard navigation", () => {
  const items = [
    {
      id: "diff-1",
      host: "rival.example",
      siteHref: "/sites/rival",
      diffType: "pricing_changed",
      questionOrMetric: "Pricing Page",
      period: "2026-11",
      occurredAt: "2026-11-20T12:00:00Z",
      summary: "Pro tier rose from $29 to $49 and free tier was removed [e1].",
      beforeText: "Free + Pro $29/mo",
      afterText: "Pro $49/mo only",
      structuredDiff: {
        headline: "Pro plan increased 69%; Free plan removed",
        rows: [
          { plan: "Free", before: "$0/mo", after: "Removed", changeKind: "removed" },
          { plan: "Pro", before: "$29/mo", after: "$49/mo", changeKind: "increased" },
        ],
      },
      objectiveInsight: "Moving upmarket increases average revenue per account while narrowing top-of-funnel signup volume [e1].",
      contextTakeaway: "Consider highlighting your $19 starter plan in comparison landing pages.",
      source: "official",
      projectTag: { name: "PDF Tool", color: "#783afb" },
      evidence: [
        {
          ref: "e1",
          label: "Pricing page capture",
          url: "https://rival.example/pricing",
          excerpt: "Pro plan is now $49 per month billed monthly.",
        },
      ],
    },
    {
      id: "diff-2",
      host: "splitprice.example",
      diffType: "pricing_variants_detected",
      variantKind: "suspected_ab_test",
      period: "2026-11",
      occurredAt: "2026-11-18T08:00:00Z",
      summary: "Two distinct Pro prices ($19 and $29) observed on repeated direct checks.",
      source: "official",
    },
    {
      id: "diff-3",
      host: "globalapp.example",
      diffType: "pricing_variants_detected",
      variantKind: "regional_or_variant_pricing",
      period: "2026-11",
      occurredAt: "2026-11-12T08:00:00Z",
      summary: "Different price sets observed across request profiles.",
      source: "official",
    },
    {
      id: "diff-4",
      host: "future.example",
      diffType: "future_checkout_funnel_shift_2028",
      period: "2026-11",
      occurredAt: "2026-11-05T08:00:00Z",
      summary: "Checkout switched to annual-first toggle.",
      source: "official",
    },
    {
      id: "diff-5",
      host: "flashsale.example",
      diffType: "pricing_promo_detected",
      period: "2026-11",
      occurredAt: "2026-11-04T08:00:00Z",
      summary: "24-hour holiday banner reverted to baseline pricing.",
      source: "official",
    },
  ];

  // Test helper classification + divider + keyboard triage logic directly
  assert.equal(classifyTimelineDiffType("pricing_changed").known, true);
  assert.equal(classifyTimelineDiffType("pricing_promo_detected").lowPriority, true);
  const unknownMeta = classifyTimelineDiffType("future_checkout_funnel_shift_2028");
  assert.equal(unknownMeta.known, false);
  assert.equal(unknownMeta.tone, "neutral");

  assert.equal(computeNewSinceDividerIndex(items, "2026-11-15T00:00:00Z"), 2);
  assert.equal(
    computeNewSinceDividerIndex([
      { ...items[0], isNewAfterDivider: true },
      { ...items[1], isNewAfterDivider: false },
    ]),
    1,
  );

  assert.equal(resolveNextTimelineSelection(items, "diff-1", "ArrowDown")?.id, "diff-2");
  assert.equal(resolveNextTimelineSelection(items, "diff-2", "j")?.id, "diff-3");
  assert.equal(resolveNextTimelineSelection(items, "diff-2", "ArrowUp")?.id, "diff-1");
  assert.equal(resolveNextTimelineSelection(items, "diff-2", "k")?.id, "diff-1");
  assert.equal(resolveNextTimelineSelection(items, "diff-1", "ArrowUp")?.id, "diff-1");

  // Split triage view with SSR/hydration parity
  const splitHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        items,
        layout: "split",
        selectedId: "diff-1",
        lastVisitAt: "2026-11-15T00:00:00Z",
        onSelect: () => {},
        onInspect: () => {},
        itemActionSlot: (item) =>
          createElement("button", { type: "button", "data-item-action": item.id }, "Archive"),
        actionBridgeSlot: (item) =>
          createElement("button", { type: "button", "data-bridge-item": item.id }, "Act with AI"),
        accessNoticeSlot: createElement("div", { "data-feed-notice": "1" }, "Feed notice"),
      }),
    ),
  );

  assert.match(splitHtml, /class="qw-ui qw-timeline"/);
  assert.match(splitHtml, /qw-timeline-split/);
  // New since your last visit divider
  assert.match(splitHtml, /New since your last visit/);
  // 3-column structuredDiff table
  assert.match(splitHtml, /qw-pricing-diff-table/);
  assert.match(splitHtml, /<th scope="col">Plan<\/th>/);
  assert.match(splitHtml, /<th scope="col">Before<\/th>/);
  assert.match(splitHtml, /<th scope="col">After<\/th>/);
  assert.match(splitHtml, /Removed/);
  assert.match(splitHtml, /\$49\/mo/);
  // Physical split between objective analysis and project-context takeaway
  assert.match(splitHtml, /data-insight-layer="objective"/);
  assert.match(splitHtml, /data-insight-layer="context"/);
  // Variant distinction
  assert.match(splitHtml, /possible A\/B test/);
  assert.match(splitHtml, /variant pricing/);
  // Unknown future diff_type rendered gracefully with neutral badge
  assert.match(splitHtml, /Observed update: Future checkout funnel shift 2028/);
  // Low-priority promo collapsed behind toggle
  assert.match(splitHtml, /Show 1 temporary promo update/);
  assert.equal(splitHtml.includes("24-hour holiday banner"), false);
  // Slots
  assert.match(splitHtml, /data-item-action="diff-1"/);
  assert.match(splitHtml, /data-bridge-item="diff-1"/);
  assert.match(splitHtml, /data-feed-notice="1"/);

  // Unknown diff_type selected directly in detail pane
  const unknownSelectedHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        items,
        selectedId: "diff-4",
      }),
    ),
  );
  assert.match(unknownSelectedHtml, /data-diff-known="false"/);
  assert.match(unknownSelectedHtml, /data-diff-tone="neutral"/);
  assert.match(unknownSelectedHtml, /Checkout switched to annual-first toggle/);
});

test("All 4 workspace components escape untrusted XSS payloads and block unsafe URLs and Markdown images", () => {
  const xss = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
  const badUrl = "javascript:alert(2)";
  const badDataUrl = "data:text/html,<script>alert(3)</script>";

  const matrixHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(ComparisonMatrixTable, {
        viewMode: "change",
        columns: [{ key: "pricing", label: xss, group: xss }],
        rows: [
          {
            host: `evil.example${xss}`,
            href: badUrl,
            cells: {
              pricing: {
                layer: "official",
                display: xss,
                hasRecentChange: true,
                changeDisplay: xss,
                evidence: [{ ref: "e1", label: xss, url: badDataUrl }],
              },
            },
          },
        ],
      }),
    ),
  );

  const liveHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(SiteLiveCardGrid, {
        site: { host: "evil.example", title: xss, summary: xss },
        findings: [
          {
            id: "f1",
            question: "pricing.plans",
            label: xss,
            summary: xss,
            source: "official",
            evidence: [{ ref: "e1", label: xss, url: badUrl }],
          },
        ],
      }),
    ),
  );

  const playbookHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        backHref: badUrl,
        playbook: { id: "p1", slug: "p1", title: xss, summary: xss },
        detail: {
          mechanismMd: `Hello ${xss} ![tracker](https://attacker.example/pixel.gif) [Bad](javascript:alert(4)) [Good](https://safe.example/doc)`,
          prerequisites: [xss],
          steps: [{ title: xss, detailMd: `![img](https://attacker.example/a.png) ${xss}` }],
          boundaries: [xss],
          examples: [
            {
              period: "2026-11",
              host: "ex.example",
              href: badUrl,
              role: "benchmark",
              summary: xss,
              evidenceRefs: [{ ref: "e1", label: xss, url: "vbscript:msgbox(1)" }],
            },
          ],
        },
      }),
    ),
  );

  const timelineHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        items: [
          {
            id: "t1",
            host: "evil.example",
            siteHref: badUrl,
            diffType: xss,
            period: "2026-11",
            timestampLabel: xss,
            delta: xss,
            summary: xss,
            objectiveInsight: xss,
            contextTakeaway: xss,
            structuredDiff: {
              headline: xss,
              rows: [{ plan: xss, before: xss, after: xss }],
            },
            evidence: [{ ref: "e1", label: xss, url: badDataUrl, excerpt: xss }],
          },
        ],
      }),
    ),
  );

  const timelineObsHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        layout: "observatory",
        items: [
          {
            id: "t-obs-1",
            host: `evil.example${xss}`,
            siteHref: badUrl,
            diffType: xss,
            period: "2026-11",
            timestampLabel: xss,
            delta: xss,
            summary: "Safe summary",
          },
        ],
        onMarkIrrelevant: () => {},
        irrelevantLabel: xss,
        secondaryActions: () => [{ id: "act", label: xss, onSelect: () => {} }],
      }),
    ),
  );

  for (const [name, html] of [
    ["ComparisonMatrixTable", matrixHtml],
    ["SiteLiveCardGrid", liveHtml],
    ["PlaybookCardView", playbookHtml],
    ["SiteTimelineFeed", timelineHtml],
    ["SiteTimelineFeed(observatory)", timelineObsHtml],
  ]) {
    assert.equal(html.includes("<script"), false, `${name} must escape <script>`);
    assert.equal(html.includes("<img"), false, `${name} must not render untrusted <img>`);
    assert.equal(/<[^>]*\bonerror\s*=/i.test(html), false, `${name} must not emit onerror attr`);
    assert.equal(html.includes('href="javascript:'), false, `${name} must block javascript: href`);
    assert.equal(html.includes('href="data:'), false, `${name} must block data: href`);
    assert.equal(html.includes('href="vbscript:'), false, `${name} must block vbscript: href`);
    assert.equal(html.includes("attacker.example"), false, `${name} must strip remote Markdown images`);
  }

  // Verify attribute values (recentChangeLabel, observatory title) HTML-escape quotes and tags
  const attrXssHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(ComparisonMatrixTable, {
        columns: [{ key: "pricing", label: "Pricing" }],
        rows: [
          {
            host: "safe.example",
            cells: {
              pricing: {
                layer: "official",
                display: "$19",
                hasRecentChange: true,
                recentChangeLabel: `" onmouseover="alert(1)" <script>x</script>`,
              },
            },
          },
        ],
      }),
    ),
  );
  assert.equal(attrXssHtml.includes("<script"), false);
  const strippedQuotedAttrHtml = attrXssHtml.replace(/="[^"]*"/g, '=""');
  assert.equal(/\bonmouseover\s*=/i.test(strippedQuotedAttrHtml), false);
  assert.match(playbookHtml, /href="https:\/\/safe\.example\/doc"/);
});

test("dist/workspace.css enforces strict .qw-ui CSS isolation with zero :root, zero legacy classes, and only --qw-* variables", () => {
  const cssPath = join(PKG_ROOT, "dist", "workspace.css");
  assert.ok(existsSync(cssPath), "dist/workspace.css must be built");
  const css = readFileSync(cssPath, "utf8");
  assert.ok(css.length > 2000, "dist/workspace.css should contain workspace styles");
  assert.equal(getWorkspaceCss(), css);
  assert.equal(WORKSPACE_CSS, css);

  // Zero :root declarations anywhere
  assert.equal(/:root\b/.test(css), false, "dist/workspace.css must contain zero :root rules");

  // Zero legacy report/teardown class prefixes
  assert.equal(/\.(?:mt|rq)-[a-z0-9_-]+/i.test(css), false, "dist/workspace.css must not contain .mt- or .rq- classes");

  // Zero global variable definitions like --card-radius, --font-sans, --button-radius
  assert.equal(/--(?:card-radius|button-radius|font-sans|font-display|font-mono)\s*:/.test(css), false);

  const parsed = parseCssStructure(css);
  assert.ok(parsed.selectors.length > 50, "expected parsed workspace CSS rules");

  // Every single rule selector (top-level and inside @media) must start with .qw-ui
  for (const selector of parsed.selectors) {
    assert.ok(
      selector.startsWith(".qw-ui"),
      `Unscoped selector found in dist/workspace.css: "${selector}"`,
    );
  }

  // Every @keyframes name must be prefixed qw-ui-
  for (const name of parsed.keyframeNames) {
    assert.ok(
      name.startsWith("qw-ui-"),
      `Unscoped @keyframes name found in dist/workspace.css: "${name}"`,
    );
  }

  // Every declared and referenced CSS custom property must start with --qw-
  for (const prop of [...parsed.customPropDecls, ...parsed.customPropRefs]) {
    assert.ok(
      prop.startsWith("--qw-"),
      `Non --qw-* CSS custom property found in dist/workspace.css: "${prop}"`,
    );
  }
});

test("Default workspace English messages contain zero em-dash characters", () => {
  for (const [key, value] of Object.entries(DEFAULT_MESSAGES)) {
    if (!key.startsWith("workspace.")) continue;
    assert.equal(
      value.includes("\u2014"),
      false,
      `Workspace message "${key}" must not contain em-dash characters`,
    );
  }
});

test("scripts/sync-packages.mjs copies dist/workspace.css and rewrites ./workspace.css export cleanly", () => {
  const target = mkdtempSync(join(tmpdir(), "qw-renderer-sync-"));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  try {
    const res = spawnSync(
      process.execPath,
      [join(REPO_ROOT, "scripts", "sync-packages.mjs"), "--to", target, "--packages", "renderer"],
      { encoding: "utf8", env },
    );
    assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);

    const syncedPkg = JSON.parse(readFileSync(join(target, "renderer", "package.json"), "utf8"));
    assert.equal(syncedPkg.exports["./styles.css"], "./compiled/styles.css");
    assert.equal(syncedPkg.exports["./workspace.css"], "./compiled/workspace.css");
    assert.ok(existsSync(join(target, "renderer", "compiled", "workspace.css")));

    const manifest = JSON.parse(readFileSync(join(target, "renderer", "manifest.json"), "utf8"));
    assert.ok("compiled/workspace.css" in manifest.files);

    const check = spawnSync(
      process.execPath,
      [join(REPO_ROOT, "scripts", "sync-packages.mjs"), "--check", target, "--packages", "renderer"],
      { encoding: "utf8", env },
    );
    assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  } finally {
    rmSync(target, { recursive: true, force: true });
  }
});

test("sanitizeRendererHref, RendererLink, and ssr.ts reject control-char, backslash, and origin-bypass URLs without leaking target=_blank", () => {
  const maliciousUrls = [
    "/\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "\u0001https://evil.com",
    "java\tscript:alert(1)",
    "//evil.com/path",
    "/\\example.com/ok",
    "?q=1\\evil",
  ];

  for (const url of maliciousUrls) {
    assert.equal(sanitizeRendererHref(url, false), null, `expected null for relative check on ${JSON.stringify(url)}`);
    assert.equal(sanitizeRendererHref(url, true), null, `expected null for external check on ${JSON.stringify(url)}`);

    const html = renderToString(
      createElement(
        RendererProvider,
        null,
        createElement(RendererLink, { href: url }, "Link text"),
      ),
    );
    assert.equal(html.includes("<a "), false, `must not emit <a> for ${JSON.stringify(url)}`);
    assert.equal(html.includes('target="_blank"'), false, `must not leak target="_blank" for ${JSON.stringify(url)}`);
    assert.match(html, /<span>Link text<\/span>/);
  }

  // Valid relative paths and http(s) URLs pass and compute external target strictly after sanitization
  assert.equal(sanitizeRendererHref("/sites/acme?tab=live"), "/sites/acme?tab=live");
  assert.equal(sanitizeRendererHref("?tab=matrix"), "?tab=matrix");
  assert.equal(sanitizeRendererHref("#section-1"), "#section-1");
  assert.equal(sanitizeRendererHref("https://safe.example/page"), "https://safe.example/page");

  const validExternalHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(RendererLink, { href: "https://safe.example/page" }, "Safe"),
    ),
  );
  assert.match(validExternalHtml, /href="https:\/\/safe\.example\/page"/);
  assert.match(validExternalHtml, /target="_blank"/);

  // ssr.ts reuses the exact same hardened href sanitizer on backHref and siteResearchHref
  const exported = exportTeardownHtml(
    { id: "td-1", site: "acme.example", title: "Test", chapters: [] },
    { backHref: "/\\evil.com", siteResearchHref: "/\t/evil.com" },
  );
  assert.equal(exported.includes("evil.com"), false, "ssr.ts must reject backslash/control-char hrefs");
});

test("safeCssColor strictly validates projectTag.color and strips malicious inline CSS in SiteTimelineFeed SSR", () => {
  assert.equal(safeCssColor("#fff"), "#fff");
  assert.equal(safeCssColor("#783afb"), "#783afb");
  assert.equal(safeCssColor("#783afbcc"), "#783afbcc");
  assert.equal(safeCssColor("rgb(120, 58, 251)"), "rgb(120, 58, 251)");
  assert.equal(safeCssColor("rgba(120, 58, 251, 0.5)"), "rgba(120, 58, 251, 0.5)");
  assert.equal(safeCssColor("hsl(260, 95%, 60%)"), "hsl(260, 95%, 60%)");
  assert.equal(safeCssColor("var(--qw-cta)"), "var(--qw-cta)");

  for (const bad of [
    "red; background-image: url(https://evil.example/a.png)",
    "red",
    "url(javascript:alert(1))",
    "expression(alert(1))",
    "var(--other-token)",
    "#12345",
    "#zzzzzz",
    "#783afb\ncolor:red",
  ]) {
    assert.equal(safeCssColor(bad), undefined, `expected undefined for unsafe color ${JSON.stringify(bad)}`);
  }

  const html = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        items: [
          {
            id: "c1",
            host: "a.example",
            diffType: "pricing_changed",
            period: "2026-11",
            summary: "Safe color dot",
            projectTag: { name: "Safe", color: "#783afb" },
          },
          {
            id: "c2",
            host: "b.example",
            diffType: "pricing_changed",
            period: "2026-11",
            summary: "Malicious color dot",
            projectTag: { name: "Evil", color: "red; background-image: url(https://evil.example/x)" },
          },
        ],
        selectedId: "c2",
      }),
    ),
  );

  assert.match(html, /background-color:#783afb/);
  assert.equal(html.includes("background-image"), false, "malicious CSS payload must be stripped");
  assert.equal(html.includes("evil.example"), false, "malicious URL in color must be stripped");
});

test("Keyboard guards ignore Cmd/Ctrl/Alt chords and nested editable/interactive ancestors across Timeline, Matrix, and Playbook", () => {
  const items = [
    { id: "d1", host: "a.example", diffType: "pricing_changed", period: "2026-11", summary: "One" },
    { id: "d2", host: "b.example", diffType: "pricing_changed", period: "2026-11", summary: "Two" },
  ];

  const plainTarget = {
    tagName: "DIV",
    closest: () => null,
  };
  const nestedInEditable = {
    tagName: "SPAN",
    closest: (sel) => (sel.includes('[contenteditable="true"]') ? { tagName: "DIV" } : null),
  };
  const nestedInRoleTextbox = {
    tagName: "SPAN",
    closest: (sel) => (sel.includes('[role="textbox"]') ? { tagName: "DIV" } : null),
  };
  const nestedInButton = {
    tagName: "SVG",
    closest: (sel) => (sel.includes("button") ? { tagName: "BUTTON" } : null),
  };
  const nestedInLink = {
    tagName: "SPAN",
    closest: (sel) => (sel.includes("a,") ? { tagName: "A" } : null),
  };

  assert.equal(hasKeyboardModifier({ metaKey: true }), true);
  assert.equal(hasKeyboardModifier({ ctrlKey: true }), true);
  assert.equal(hasKeyboardModifier({ altKey: true }), true);
  assert.equal(hasKeyboardModifier({}), false);

  assert.equal(isEditableKeyboardTarget(nestedInEditable), true);
  assert.equal(isEditableKeyboardTarget(nestedInRoleTextbox), true);
  assert.equal(isEditableKeyboardTarget(plainTarget), false);

  assert.equal(isInteractiveTarget(nestedInButton), true);
  assert.equal(isInteractiveTarget(nestedInLink), true);
  assert.equal(isInteractiveTarget(nestedInEditable), true);
  assert.equal(isInteractiveTarget(plainTarget), false);

  // Timeline keyboard nav must NOT hijack Cmd+K / Ctrl+K / Alt+ArrowDown or editable descendants
  assert.equal(
    resolveTimelineQueueKeySelection(items, "d2", { key: "k", metaKey: true, target: plainTarget }),
    null,
  );
  assert.equal(
    resolveTimelineQueueKeySelection(items, "d2", { key: "k", ctrlKey: true, target: plainTarget }),
    null,
  );
  assert.equal(
    resolveTimelineQueueKeySelection(items, "d1", { key: "ArrowDown", altKey: true, target: plainTarget }),
    null,
  );
  assert.equal(
    resolveTimelineQueueKeySelection(items, "d1", { key: "j", target: nestedInEditable }),
    null,
  );
  assert.equal(
    resolveTimelineQueueKeySelection(items, "d1", { key: "j", target: nestedInRoleTextbox }),
    null,
  );
  assert.equal(
    resolveTimelineQueueKeySelection(items, "d1", { key: "j", target: plainTarget })?.id,
    "d2",
  );

  // Space peek guard ignores modifiers and interactive/editable children
  assert.equal(shouldTriggerSpacePeek({ key: " ", metaKey: true, target: plainTarget }), false);
  assert.equal(shouldTriggerSpacePeek({ key: " ", ctrlKey: true, target: plainTarget }), false);
  assert.equal(shouldTriggerSpacePeek({ key: " ", altKey: true, target: plainTarget }), false);
  assert.equal(shouldTriggerSpacePeek({ key: " ", target: nestedInButton }), false);
  assert.equal(shouldTriggerSpacePeek({ key: " ", target: nestedInLink }), false);
  assert.equal(shouldTriggerSpacePeek({ key: " ", target: nestedInEditable }), false);
  assert.equal(shouldTriggerSpacePeek({ key: " ", target: plainTarget }), true);

  // Click bubbling guard blocks clicks inside nested buttons/links (e.g. cellActionSlot or nested RendererLink)
  assert.equal(shouldTriggerInspectClick({ target: nestedInButton }), false);
  assert.equal(shouldTriggerInspectClick({ target: nestedInLink }), false);
  assert.equal(shouldTriggerInspectClick({ target: plainTarget, defaultPrevented: true }), false);
  assert.equal(shouldTriggerInspectClick({ target: plainTarget }), true);

  // PlaybookCardView list items expose tabIndex="0" when onPeek is provided, and omit it otherwise
  const sampleItem = {
    id: "pb-1",
    slug: "pb-1",
    title: "Test Playbook",
    summary: "Summary",
  };
  const focusableHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, { mode: "list", items: [sampleItem], onPeek: () => {} }),
    ),
  );
  assert.match(focusableHtml, /<li class="qw-pb-item" tabindex="0">/);

  const nonFocusableHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, { mode: "list", items: [sampleItem] }),
    ),
  );
  assert.match(nonFocusableHtml, /<li class="qw-pb-item">/);
  assert.equal(nonFocusableHtml.includes('tabindex="0"'), false);
});

test("EvidenceHighlightedText matches exact comma-separated tokens so [e1] never highlights [e10]", () => {
  assert.equal(bracketMatchesEvidenceKey("[e1]", "e1"), true);
  assert.equal(bracketMatchesEvidenceKey("[e1, e2]", "e1"), true);
  assert.equal(bracketMatchesEvidenceKey("[e2, e1]", "e1"), true);
  assert.equal(bracketMatchesEvidenceKey("[e10]", "e1"), false);
  assert.equal(bracketMatchesEvidenceKey("[e11, e19]", "e1"), false);

  const html = renderToString(
    createElement(EvidenceHighlightedText, {
      text: "Check [e1], [e1, e2], [e10], and [e11, e19].",
      highlightedRef: "e1",
    }),
  );

  assert.match(html, /class="qw-inline-ref qw-inline-ref--lit">\[e1\]<\/span>/);
  assert.match(html, /class="qw-inline-ref qw-inline-ref--lit">\[e1, e2\]<\/span>/);
  assert.match(html, /class="qw-inline-ref">\[e10\]<\/span>/);
  assert.match(html, /class="qw-inline-ref">\[e11, e19\]<\/span>/);
});

test("Minor polish regressions: safeFaviconSrc SVG rejection, SiteLiveCardGrid diffType labels, Matrix preset fallback, Timeline trailing divider & listbox ARIA", () => {
  // 1. safeFaviconSrc rejects SVG data URIs and control-char/backslash bypasses
  assert.equal(safeFaviconSrc("data:image/svg+xml,<svg onload=alert(1)/>"), null);
  assert.equal(safeFaviconSrc("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="), null);
  assert.equal(safeFaviconSrc("/\\evil.com/icon.png"), null);
  assert.equal(safeFaviconSrc("/\t/evil.com/icon.png"), null);
  assert.equal(safeFaviconSrc("\u0001https://evil.com/icon.png"), null);
  assert.equal(safeFaviconSrc("/favicons/acme.png"), "/favicons/acme.png");
  assert.equal(safeFaviconSrc("https://safe.example/icon.png"), "https://safe.example/icon.png");
  assert.equal(safeFaviconSrc("data:image/png;base64,iVBORw0KGgo="), "data:image/png;base64,iVBORw0KGgo=");

  // 2. SiteLiveCardGrid formats diffType through classifyTimelineDiffType instead of raw snake_case
  const liveHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(SiteLiveCardGrid, {
        site: { host: "acme.example" },
        findings: [],
        recentChanges: [
          {
            id: "rc-1",
            host: "acme.example",
            diffType: "pricing_changed",
            period: "2026-11",
            summary: "Pro price updated.",
          },
          {
            id: "rc-2",
            host: "acme.example",
            diffType: "future_banner_shift",
            period: "2026-11",
            summary: "Banner moved.",
          },
        ],
      }),
    ),
  );
  assert.match(liveHtml, /Pricing changed/);
  assert.equal(liveHtml.includes(">pricing_changed<"), false);
  assert.match(liveHtml, /Observed update: Future banner shift/);

  // 3. ComparisonMatrixTable gracefully falls back when activePresetId is stale/missing from presets
  const matrixHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(ComparisonMatrixTable, {
        columns: [
          { key: "traffic.visits", label: "Monthly Visits" },
          { key: "pricing.plans", label: "Pricing" },
        ],
        rows: [
          {
            host: "acme.example",
            cells: { "traffic.visits": { layer: "official", display: "50k" } },
          },
        ],
        columnPresets: [{ id: "overview", label: "Overview", columns: ["traffic.visits"] }],
        activePresetId: "stale_removed_preset",
      }),
    ),
  );
  assert.match(matrixHtml, /qw-preset-btn is-active[^>]*>Overview<\/button>/);
  assert.match(matrixHtml, /Monthly Visits/);

  // 4. SiteTimelineFeed trims diffType/variantKind, hides trailing divider when all items are new,
  //    and places promo toggle button strictly outside role="listbox"
  assert.equal(
    formatTimelineDiffLabel(
      { diffType: "  pricing_variants_detected  ", variantKind: " suspected_ab_test " },
      (k) => DEFAULT_MESSAGES[k] ?? k,
    ),
    "Multiple prices observed (possible A/B test)",
  );

  const allNewItems = [
    {
      id: "n1",
      host: "a.example",
      diffType: "  pricing_variants_detected  ",
      variantKind: " suspected_ab_test ",
      period: "2026-11",
      occurredAt: "2026-11-20T00:00:00Z",
      summary: "Item 1",
    },
    {
      id: "n2",
      host: "b.example",
      diffType: "traffic_surge",
      period: "2026-11",
      occurredAt: "2026-11-19T00:00:00Z",
      summary: "Item 2",
    },
    {
      id: "p1",
      host: "c.example",
      diffType: "pricing_promo_detected",
      period: "2026-11",
      occurredAt: "2026-11-18T00:00:00Z",
      summary: "Promo",
    },
  ];

  // Trailing divider hidden when every visible item is newer than lastVisitAt
  assert.equal(computeNewSinceDividerIndex(allNewItems.slice(0, 2), "2026-11-01T00:00:00Z"), -1);

  const feedHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        items: allNewItems,
        lastVisitAt: "2026-11-01T00:00:00Z",
      }),
    ),
  );
  assert.equal(feedHtml.includes("New since your last visit"), false, "trailing divider must be hidden");
  assert.match(feedHtml, /possible A\/B test/);

  // Verify promo toggle button sits OUTSIDE the role="listbox" element
  const listboxStart = feedHtml.indexOf('role="listbox"');
  const promoTogglePos = feedHtml.indexOf("qw-timeline-promo-toggle-wrap");
  assert.ok(listboxStart > 0 && promoTogglePos > listboxStart);
  const between = feedHtml.slice(listboxStart, promoTogglePos);
  assert.match(between, /<\/div>\s*<div class="$/, "promo toggle must appear after listbox closing tag");
});

test("PlaybookCardView handles malformed hand-edited v3 fields, unknown enums, and bodyMarkdown fallback without crashing", () => {
  const malformedContent = {
    entry_kind: "future_kind",
    knowledge_status: "superseded",
    evidence_level: "L9",
    tags: ["future_tag", { bad: true }],
    conditions: { budget: "future_budget", cadence: 42, time_to_results: "future_range" },
    at_a_glance: {
      best_for: { bad: 1 },
      skip_if: null,
      cost_note: 14,
    },
    why_it_works: ["Valid line [R1]", 12345, { invalid: true }],
    flow: [{ label: { bad: 1 } }, "bad"],
    proof: [{ subject: "example.com", host: "example.com", outcome: "unknown", takeaway: { bad: 1 } }],
    comparison_table: { columns: ["A"], rows: "not-array" },
    first_test: {
      experiment: "Test",
      pass_signal: 100,
      kill_criteria: "Stop",
    },
    how_to: {
      prerequisites: ["Valid prep [R1]", { nested: 1 }],
      steps: [
        {
          title: { bad: 1 },
          detail: 99,
          caution: ["bad"],
          examples: [{ kind: "compare", bad: 123, good: { bad: 1 } }, { kind: "snippet", text: 99 }],
        },
        "not-an-object",
      ],
      checks: [{ what: { bad: 1 }, verify: [42] }],
    },
    sources: [{ ref: "R1", title: { bad: 1 }, url: 999, origin: "unknown_origin" }],
    my_runs: [{ date: 20261213, outcome: "unknown", summary: { bad: 1 } }],
    claim_verdict: { statement: "Claim", verdict: "unknown_verdict", reasoning: 42, exceptions: { bad: 1 } },
    superseded: {
      at: 20261213,
      by: { bad: 1 },
      reason: { nested: "bad" },
    },
    conflicts: [{ side_a: 1, side_b: { bad: 1 }, open_question: "Still open?" }],
    related: [{ id: "pb_other", why: { bad: 1 } }],
    history: [{ at: 20261213, action: { nested: 1 }, summary: ["not-string"] }],
  };

  const malformedHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: {
          id: "local_pb_malformed",
          slug: "malformed",
          title: "Malformed Hand-Edited Card",
          summary: "Summary",
          source: "local",
        },
        detail: {
          content: malformedContent,
          examples: [],
        },
      }),
    ),
  );
  assert.match(malformedHtml, /Malformed Hand-Edited Card/);
  assert.match(malformedHtml, /Future Tag/);
  assert.match(malformedHtml, /Future Range/);
  assert.equal(malformedHtml.includes("workspace.playbooks.timeRange.future_range"), false);

  const malformedRow = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "list",
        items: [
          {
            id: "local_pb_malformed",
            slug: "malformed",
            title: "Malformed Hand-Edited Card",
            summary: "Summary",
            source: "local",
            conditions: malformedContent.conditions,
          },
        ],
      }),
    ),
  );
  assert.match(malformedRow, /Future Budget/);
  assert.equal(malformedRow.includes("workspace.playbooks.condition.budget.future_budget"), false);

  const fallbackHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: {
          id: "pb_fallback",
          slug: "fallback",
          title: "Markdown Fallback Card",
          summary: "Summary",
          source: "local",
        },
        detail: {
          content: null,
          bodyMarkdown: "Fallback body copy rendered cleanly.",
          examples: [],
        },
      }),
    ),
  );
  assert.match(fallbackHtml, /Fallback body copy rendered cleanly/);
  assert.equal(fallbackHtml.includes('data-section-kind="proof"'), false);
});

test("ComparisonMatrixTable supports now/change toggle, 3-month traffic delta, hasRecentChange dot, and grouped headers", () => {
  // 1. Pure 3-month traffic delta computation & fallback behavior
  const sixPtDelta = computeThreeMonthTrafficDelta([18000, 22000, 27000, 31000, 38000, 42000]);
  assert.ok(sixPtDelta);
  assert.equal(sixPtDelta.baseline, 31000);
  assert.equal(sixPtDelta.latest, 42000);
  assert.equal(sixPtDelta.absolute, 11000);
  assert.equal(sixPtDelta.tone, "positive");
  assert.equal(sixPtDelta.pointsUsed, 3);
  assert.equal(
    formatMatrixTrafficDelta(sixPtDelta, { formatPercent: (v) => `${v}%` }, "en"),
    "+35% (+11K)",
  );

  const twoPtFallback = computeThreeMonthTrafficDelta([10000, 8000]);
  assert.ok(twoPtFallback);
  assert.equal(twoPtFallback.tone, "negative");
  assert.equal(twoPtFallback.pointsUsed, 2);
  assert.equal(
    formatMatrixTrafficDelta(twoPtFallback, { formatPercent: (v) => `${v}%` }, "en"),
    "-20% (-2K)",
  );

  const zeroBaseDelta = computeThreeMonthTrafficDelta([0, 0, 12000]);
  assert.ok(zeroBaseDelta);
  assert.equal(zeroBaseDelta.percent, null);
  assert.equal(
    formatMatrixTrafficDelta(zeroBaseDelta, { formatPercent: (v) => `${v}%` }, "en"),
    "+12K",
  );

  const flatDelta = computeThreeMonthTrafficDelta([5000, 5000, 5000]);
  assert.ok(flatDelta);
  assert.equal(flatDelta.tone, "neutral");
  assert.equal(
    formatMatrixTrafficDelta(flatDelta, { formatPercent: (v) => `${v}%` }, "en"),
    "0%",
  );

  // Negative baseline to zero must not yield misleading 0%
  const negativeToZero = computeThreeMonthTrafficDelta([-100, -50, 0]);
  assert.ok(negativeToZero);
  assert.equal(negativeToZero.percent, null);
  assert.equal(negativeToZero.absolute, 100);
  assert.equal(negativeToZero.tone, "positive");
  assert.equal(
    formatMatrixTrafficDelta(negativeToZero, { formatPercent: (v) => `${v}%` }, "en"),
    "+100",
  );

  // Injected formatters.formatNumber is preferred for compact volume formatting
  assert.equal(
    formatMatrixTrafficDelta(
      sixPtDelta,
      {
        formatPercent: (v) => `${v}%`,
        formatNumber: (v, opts) => `FMT(${v},${opts?.notation ?? "std"})`,
      },
      "en",
    ),
    "+35% (+FMT(11000,compact))",
  );

  assert.equal(computeThreeMonthTrafficDelta([10000]), null);
  assert.equal(computeThreeMonthTrafficDelta([null, 10000]), null);
  assert.equal(computeThreeMonthTrafficDelta([]), null);
  assert.equal(computeThreeMonthTrafficDelta(undefined), null);

  // 2. Column grouping collapses adjacent groups and skips grouping when omitted
  assert.equal(
    groupMatrixColumns([{ key: "traffic.visits", label: "Visits" }]).hasGroups,
    false,
  );
  const groupedCols = [
    { key: "traffic.visits", label: "Monthly Visits", group: "Traffic", columnType: "traffic", watchActive: true },
    { key: "traffic.channels", label: "Top Channel", group: "Traffic", columnType: "traffic" },
    { key: "pricing.plans", label: "Entry Plan", group: "Pricing", columnType: "pricing" },
    { key: "search.overview", label: "Keywords", group: "SEO", columnType: "seo" },
    { key: "search.backlinks", label: "Ref Domains", group: "Backlinks", columnType: "seo" },
    { key: "ads.libraries", label: "Active Ads", group: "Ads", columnType: "ads" },
  ];
  const groupInfo = groupMatrixColumns(groupedCols);
  assert.equal(groupInfo.hasGroups, true);
  assert.deepEqual(
    groupInfo.groups.map((g) => [g.label, g.span]),
    [
      ["Traffic", 2],
      ["Pricing", 1],
      ["SEO", 1],
      ["Backlinks", 1],
      ["Ads", 1],
    ],
  );
  assert.equal(groupInfo.groupStartKeys.has("pricing.plans"), true);
  assert.equal(groupInfo.groupStartKeys.has("traffic.channels"), false);

  const rows = [
    {
      host: "own.example",
      isOwnSite: true,
      cells: {
        "traffic.visits": {
          layer: "official",
          display: "42k",
          sparkline: [18000, 22000, 27000, 31000, 38000, 42000],
          hasRecentChange: true,
        },
        "traffic.channels": {
          layer: "official",
          display: "Organic 78%",
        },
        "pricing.plans": {
          layer: "official",
          display: "$15/mo",
          changeDisplay: "$9 -> $15",
          changeTone: "neutral",
          hasRecentChange: true,
          recentChangeLabel: "Pricing updated on Nov 12",
        },
      },
    },
    {
      host: "sparse.example",
      cells: {
        "traffic.visits": {
          layer: "official",
          display: "9k",
          sparkline: [9000],
        },
        "pricing.plans": {
          layer: "empty",
        },
      },
    },
  ];

  // 3. Default "now" mode renders toggle, grouped header row, and accessible coral dots without change deltas
  const nowHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(ComparisonMatrixTable, {
        columns: groupedCols,
        rows,
      }),
    ),
  );
  assert.match(nowHtml, /data-view-mode="now"/);
  assert.match(nowHtml, /aria-pressed="true"[^>]*data-view-mode-option="now"/);
  assert.match(nowHtml, /aria-pressed="false"[^>]*data-view-mode-option="change"/);
  assert.match(nowHtml, /class="qw-matrix-group-row"/);
  assert.match(nowHtml, /<colgroup><col\/><\/colgroup><colgroup span="2"><\/colgroup>/);
  assert.match(nowHtml, /<th class="qw-matrix-group-th qw-matrix-group-th--site" aria-hidden="true"><\/th>/);
  assert.equal(nowHtml.includes('scope="col" class="qw-matrix-group-th qw-matrix-group-th--site"'), false);
  assert.match(nowHtml, /scope="colgroup" colspan="2"[^>]*>Traffic<\/th>/i);
  assert.match(nowHtml, /scope="colgroup" colspan="1"[^>]*>Pricing<\/th>/i);
  assert.match(nowHtml, /scope="colgroup" colspan="1"[^>]*>Backlinks<\/th>/i);
  assert.match(nowHtml, /class="qw-matrix-change-dot"[^>]*title="Changed in the last 30 days"[^>]*aria-label="Changed in the last 30 days"/);
  assert.match(nowHtml, /class="qw-matrix-change-dot"[^>]*title="Pricing updated on Nov 12"[^>]*aria-label="Pricing updated on Nov 12"/);
  assert.equal(nowHtml.includes("qw-matrix-cell-delta"), false);

  // 4. Controlled "change" mode displays computed 3-month traffic delta, explicit changeDisplay, and graceful fallback
  const changeHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(ComparisonMatrixTable, {
        columns: groupedCols,
        rows,
        viewMode: "change",
      }),
    ),
  );
  assert.match(changeHtml, /data-view-mode="change"/);
  assert.match(changeHtml, /aria-pressed="true"[^>]*data-view-mode-option="change"/);
  assert.match(changeHtml, /data-delta-tone="positive" data-delta-points="3">\+35% \(\+11K\)<\/span>/);
  assert.match(changeHtml, /\$9 -&gt; \$15/);
  assert.match(changeHtml, /data-delta-fallback="true">No 3m history<\/span>/);

  // Non-visits traffic columns (traffic.channels) must NOT show data-delta-fallback="true"
  const fallbackCount = (changeHtml.match(/data-delta-fallback="true"/g) ?? []).length;
  // Appears once in desktop table + once in mobile active column (traffic.visits for sparse.example), never on traffic.channels
  assert.equal(fallbackCount, 2);
  const channelsTdMatch = /Organic 78%[\s\S]*?<\/td>/.exec(changeHtml);
  assert.ok(channelsTdMatch, "expected traffic.channels cell");
  assert.equal(channelsTdMatch[0].includes("data-delta-fallback"), false);

  // Custom injected formatters.formatNumber flows through ComparisonMatrixTable in change mode
  const customFmtHtml = renderToString(
    createElement(
      RendererProvider,
      {
        formatters: {
          formatNumber: (v, opts) => (opts?.notation === "compact" ? `${v / 1000}w` : String(v)),
        },
      },
      createElement(ComparisonMatrixTable, {
        columns: [{ key: "traffic.visits", label: "Monthly Visits", columnType: "traffic" }],
        rows: [rows[0]],
        viewMode: "change",
      }),
    ),
  );
  assert.match(customFmtHtml, /\+35% \(\+11w\)/);

  // 5. Omitting group metadata keeps default single-row thead intact
  const ungroupedHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(ComparisonMatrixTable, {
        columns: [{ key: "traffic.visits", label: "Monthly Visits", columnType: "traffic" }],
        rows,
      }),
    ),
  );
  assert.equal(ungroupedHtml.includes("qw-matrix-group-row"), false);

  // 6. Workspace CSS uses Observatory tokens for own-site mint highlight and coral signal dot
  const workspaceCss = getWorkspaceCss();
  assert.match(workspaceCss, /\.qw-matrix-row--own[\s\S]*var\(--qw-mark,\s*#dff9e5\)/);
  assert.match(workspaceCss, /\.qw-matrix-change-dot[\s\S]*var\(--qw-signal/);
});

test("SiteTimelineFeed supports layout=observatory, layout=default, and simplified bottom actions with accessible overflow menu", () => {
  const items = [
    {
      id: "obs-1",
      host: "pagemerge.io",
      siteHref: "/sites/pagemerge",
      diffType: "traffic_surge",
      period: "2026-11",
      occurredAt: "2026-11-20T12:00:00Z",
      timestampLabel: "2d ago",
      summary: "Added 18 split-format landing pages entering top 5 search results.",
      delta: "+34%",
      deltaTone: "positive",
      sparkline: [8000, 12000, 20000, 39000, 61000, 82000],
      source: "official",
    },
    {
      id: "obs-2",
      host: "docslice.co",
      diffType: "pricing_changed",
      period: "2026-11",
      occurredAt: "2026-11-16T08:00:00Z",
      summary: "Removed free export tier and raised Pro from $9 to $15.",
      delta: "-12%",
      source: "official",
    },
    {
      id: "obs-promo",
      host: "promo.example",
      diffType: "pricing_promo_detected",
      period: "2026-11",
      occurredAt: "2026-11-10T08:00:00Z",
      summary: "Weekend discount banner.",
      source: "official",
    },
  ];

  const obsHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        items,
        layout: "observatory",
        lastVisitAt: "2026-11-18T00:00:00Z",
        primaryActionSlot: (item) =>
          createElement("button", { type: "button", "data-primary-act": item.id }, "Send to AI"),
        onMarkIrrelevant: () => {},
        secondaryActions: (item) => [
          { id: "wrong_fact", label: "Report wrong fact", onSelect: () => {} },
          { id: "mute_similar", label: `Mute ${item.host}`, onSelect: () => {} },
        ],
      }),
    ),
  );

  assert.match(obsHtml, /qw-timeline--observatory/);
  assert.match(obsHtml, /data-timeline-layout="observatory"/);
  assert.match(obsHtml, /qw-timeline-obs-row/);
  assert.match(obsHtml, /pagemerge\.io/);
  assert.match(obsHtml, /Traffic surge/);
  assert.match(obsHtml, /qw-sparkline--up/);
  assert.match(obsHtml, /qw-delta-tag--positive">\+34%<\/span>/);
  assert.match(obsHtml, /qw-delta-tag--negative">-12%<\/span>/);
  assert.match(obsHtml, /2d ago/);
  assert.match(obsHtml, /New since your last visit/);
  assert.match(obsHtml, /Show 1 temporary promo update/);
  assert.equal(obsHtml.includes("qw-timeline-split"), false);

  // Simplified bottom actions: primary + subtle "Not relevant" + accessible overflow menu
  assert.match(obsHtml, /data-primary-act="obs-1"/);
  assert.match(obsHtml, /data-timeline-action="not-relevant"[^>]*>Not relevant<\/button>/);
  assert.match(obsHtml, /aria-haspopup="menu"[^>]*aria-expanded="false"[^>]*aria-label="More actions"/);
  assert.match(obsHtml, /role="menu"[^>]*hidden=""/);
  assert.match(obsHtml, /role="menuitem"[^>]*data-overflow-action="wrong_fact"[^>]*>Report wrong fact<\/button>/);
  assert.match(obsHtml, /role="menuitem"[^>]*data-overflow-action="mute_similar"[^>]*>Mute pagemerge\.io<\/button>/);

  // layout="default" preserves split triage view cleanly
  const defaultLayoutHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        items,
        layout: "default",
        selectedId: "obs-1",
      }),
    ),
  );
  assert.match(defaultLayoutHtml, /qw-timeline-split/);
  assert.match(defaultLayoutHtml, /data-timeline-layout="split"/);

  // Unique menuId for >48-char IDs sharing a prefix, whitespace occurredAt fallback, and interactive row tabindex
  const longPrefix = "project_radar_items:01941234-5678-7abc-def0-1234567890";
  const longItems = [
    {
      id: `${longPrefix}aa`,
      host: "alpha.example",
      diffType: "traffic_surge",
      period: "2026-11",
      occurredAt: "   ",
      summary: "Alpha traffic grew.",
    },
    {
      id: `${longPrefix}bb`,
      host: "beta.example",
      diffType: "pricing_changed",
      period: "2026-11",
      occurredAt: "2026-11-18T00:00:00Z",
      summary: "Beta raised prices.",
    },
  ];
  const interactiveObsHtml = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(SiteTimelineFeed, {
        items: longItems,
        layout: "observatory",
        onInspect: () => {},
        secondaryActions: () => [{ id: "mute", label: "Mute", onSelect: () => {} }],
      }),
    ),
  );
  const ariaControls = Array.from(
    interactiveObsHtml.matchAll(/aria-controls="([^"]+)"/g),
    (m) => m[1],
  );
  const menuIds = Array.from(
    interactiveObsHtml.matchAll(/id="([^"]+)" role="menu"/g),
    (m) => m[1],
  );
  assert.equal(ariaControls.length, 2);
  assert.deepEqual(ariaControls, menuIds);
  assert.notEqual(ariaControls[0], ariaControls[1], "overflow menu IDs must be unique for >48-char IDs");

  // Whitespace-only occurredAt omits datetime attr and falls back to formatted period
  assert.match(interactiveObsHtml, /<time class="qw-timeline-obs-time qw-meta-period">Nov 2026<\/time>/);
  assert.match(interactiveObsHtml, /<time class="qw-timeline-obs-time qw-meta-period" dateTime="2026-11-18T00:00:00Z">/i);

  // Interactive observatory rows are keyboard focusable; non-interactive rows omit tabindex
  assert.match(interactiveObsHtml, /qw-timeline-obs-row--interactive[^>]*tabindex="0"/);
  assert.equal(obsHtml.includes('tabindex="0"'), false);

  // Keyboard helpers for observatory rows & ARIA menu navigation
  const plainTarget = { tagName: "ARTICLE", closest: () => null };
  const nestedBtn = { tagName: "BUTTON", closest: (sel) => (sel.includes("button") ? {} : null) };
  assert.equal(shouldTriggerTimelineRowKeyActivation({ key: "Enter", target: plainTarget }), true);
  assert.equal(shouldTriggerTimelineRowKeyActivation({ key: " ", target: plainTarget }), true);
  assert.equal(shouldTriggerTimelineRowKeyActivation({ key: "Enter", metaKey: true, target: plainTarget }), false);
  assert.equal(shouldTriggerTimelineRowKeyActivation({ key: "Enter", target: nestedBtn }), false);
  assert.equal(shouldTriggerTimelineRowKeyActivation({ key: "a", target: plainTarget }), false);

  assert.equal(resolveOverflowMenuKeyIndex(3, -1, "ArrowDown"), 0);
  assert.equal(resolveOverflowMenuKeyIndex(3, 2, "ArrowDown"), 0);
  assert.equal(resolveOverflowMenuKeyIndex(3, 0, "ArrowUp"), 2);
  assert.equal(resolveOverflowMenuKeyIndex(3, 1, "Home"), 0);
  assert.equal(resolveOverflowMenuKeyIndex(3, 0, "End"), 2);
  assert.equal(resolveOverflowMenuKeyIndex(0, 0, "ArrowDown"), null);
  assert.equal(resolveOverflowMenuKeyIndex(3, 0, "Escape"), null);

  // Mobile observatory body wraps cleanly below 768px
  assert.match(getWorkspaceCss(), /\.qw-timeline-obs-body\s*\{[^}]*flex-wrap:\s*wrap/);
});

test("PlaybookCardView renders right-aligned itemActionsSlot as a sibling outside links alongside itemBadgeSlot", () => {
  const sampleItem = {
    id: "pb-obs-1",
    slug: "format-split-pages",
    title: "Format-Specific Converter Pages",
    summary: "Split one utility into dedicated format-pair landing pages.",
    primaryGoal: "acquisition",
    evidenceLevel: "L2",
    href: "/playbooks/format-split-pages",
  };

  const html = assertSsrAndHydrationParity(() =>
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "list",
        items: [sampleItem],
        itemBadgeSlot: () => createElement("span", { "data-fit-badge": "good_fit" }, "Good fit"),
        itemActionsSlot: (item) =>
          createElement("button", { type: "button", "data-check-fit": item.id }, "Check fit"),
      }),
    ),
  );

  assert.match(html, /qw-pb-item--with-actions/);
  assert.match(html, /qw-pb-item-row/);
  assert.match(html, /data-fit-badge="good_fit"/);
  assert.match(html, /data-slot="item-actions"[^>]*><button type="button" data-check-fit="pb-obs-1">Check fit<\/button>/);

  // Ensure action button sits outside the <a> link (no nested interactive elements)
  const linkCloseIdx = html.indexOf("</a>");
  const actionSlotIdx = html.indexOf('data-slot="item-actions"');
  assert.ok(linkCloseIdx > 0 && actionSlotIdx > linkCloseIdx, "itemActionsSlot must render after closing </a>");
});

test("English renderer labels use Monitoring/Traffic drop alert while preserving MCP tool names", () => {
  assert.equal(DEFAULT_MESSAGES["workspace.matrix.watchActive"], "Monitoring");
  assert.equal(DEFAULT_MESSAGES["workspace.timeline.diffType.crash_watch_entered"], "Traffic drop alert");

  const matrixHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(ComparisonMatrixTable, {
        columns: [
          {
            key: "pricing.plans",
            label: "Pricing",
            columnType: "pricing",
            watchActive: true,
            watchFrequencyLabel: "4x/mo",
          },
        ],
        rows: [
          {
            host: "acme.example",
            cells: { "pricing.plans": { layer: "official", display: "$29/mo" } },
          },
        ],
      }),
    ),
  );
  assert.match(matrixHtml, /class="qw-watch-dot-badge" title="Monitoring"/);
  assert.equal(matrixHtml.includes('title="Watched"'), false);
  assert.equal(matrixHtml.includes('title="Tracked"'), false);

  const hostsJson = readFileSync(join(REPO_ROOT, "install", "hosts.json"), "utf8");
  assert.equal(/\bwatched-site\b/i.test(hostsJson), false);
  assert.equal(/\bwatchlists\b/i.test(hostsJson), false);
  assert.equal(hostsJson.includes("Scheduled watch checks"), false);
  assert.match(hostsJson, /get_watch_updates/);
});
