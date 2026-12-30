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
  citeLeadLength,
  coverRestArea,
  DEFAULT_MESSAGES,
  excerptClip,
  fitRows,
  marginPiles,
  PlaybookCardView,
  RendererProvider,
} from "../dist/index.js";
import { getLocaleMessages, RENDERER_LOCALES, SUPPORTED_LOCALES } from "../dist/locales/index.js";
import {
  DOCUMENT_SCRIPT_CSP_HASH,
  renderDashboardHtml,
  renderSiteResearchHtml,
  WORKSPACE_CSS,
} from "../dist/ssr.js";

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
      { id: "plan-42", preset: "standard", status: "completed", createdAt: "2026-11-20" },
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

test("viewer pages allow their own script and nothing else, and load nothing from outside", () => {
  assert.match(DOCUMENT_SCRIPT_CSP_HASH, /^'sha256-[A-Za-z0-9+/=]+'$/);
  const policy = (images) =>
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src ${DOCUMENT_SCRIPT_CSP_HASH}; img-src ${images}; base-uri 'none'; form-action 'none'" />`;
  const dash = { sites: [], teardowns: [] };
  const research = {
    site: "acme-tools.example",
    findings: [
      {
        unit: "traffic",
        question: "traffic.note",
        layer: "local",
        status: "answered",
        freshness: "fresh",
        statement: "Before ![leak](https://attacker.example/pixel) <script>alert(1)</script> after.",
      },
    ],
    evidence: [{ id: "e1", title: "<script>alert(2)</script>", url: "javascript:alert(3)" }],
  };
  for (const html of [renderDashboardHtml(dash), renderSiteResearchHtml(research)]) {
    assert.ok(html.includes(policy("data:")));
    const [, script] = /<script>([\s\S]*?)<\/script>/.exec(html);
    const hash = createHash("sha256").update(script, "utf8").digest("base64");
    assert.equal(`'sha256-${hash}'`, DOCUMENT_SCRIPT_CSP_HASH);
    assert.equal(html.split("<script").length, 2, "one script");
    assert.equal(/<img|<link|href="javascript:/i.test(html), false);
  }

  const options = { cspImgSrc: "'self' data:" };
  assert.ok(renderDashboardHtml(dash, options).includes(policy("'self' data:")));
  assert.ok(renderSiteResearchHtml(research, options).includes(policy("'self' data:")));
  // A value cannot smuggle in a directive, and a stylesheet cannot close its own tag
  const smuggled = renderDashboardHtml(dash, {
    cspImgSrc: "data:; script-src *",
    inlineCss: "body { color: red; } </style><script>alert(7)</script>",
  });
  assert.ok(smuggled.includes(policy("data:")));
  assert.equal(smuggled.includes("</style><script>alert(7)"), false);
});

test("browser entry dist/index.js is browser-safe with zero ssr or node:* imports", () => {
  const distDir = resolve(dirname(fileURLToPath(import.meta.url)), "../dist");
  const indexPath = resolve(distDir, "index.js");
  const indexSource = readFileSync(indexPath, "utf8");

  assert.equal(indexSource.includes("./ssr.js"), false);
  assert.equal(indexSource.includes("node:fs"), false);
  assert.equal("exportTeardownHtml" in browserEntry, false);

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

function buildStructuredPlaybookContent(overrides = {}) {
  return {
    entry_kind: "tactic",
    knowledge_status: "proven",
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
        origin: "observed_external",
        published_at: "2026-10-15",
        verified_at: "2026-12-01",
        note: "Domain already had 3-year age before scaling pages.",
      },
    ],
    objections: [
      {
        by: "Ben Cole",
        says: "Gated tools bring back more people later.",
        quotes: [{ ref: "R1", text: "Email-gated flows improved follow-up recovery." }],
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
    knowledge_status: "proven",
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
  knowledgeStatus: "proven",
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

/** What readers see for each status, in English. */
const STATUS_PILLS = { idea: "Idea", has_cases: "From experience", proven: "Measured", superseded: "Superseded" };

const visibleText = (html) => html.replace(/<[^>]+>/g, " ");

test("PlaybookCardView list rows show tags, conditions and counts, and say how far each playbook is proven", () => {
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
  assert.doesNotMatch(list({ stepsCount: 1 }), /\d steps?\b/);
  assert.match(html, /3 real examples/);

  for (const [status, label] of Object.entries(STATUS_PILLS)) {
    assert.match(list({ knowledgeStatus: status }), new RegExp(`data-knowledge-status="${status}"[^>]*>${label}<`));
  }
  assert.equal(list({ knowledgeStatus: null }).includes("data-knowledge-status"), false);
  // Pointing at it brings up the entry's own sentence, and nothing where it has none or was replaced.
  const basis = "Example Ski, a ski tracking app, ran a controlled test in 2021.";
  assert.match(list({ knowledgeStatus: "proven", basis }), /data-knowledge-status="proven" title="Example Ski, a ski tracking app, ran a controlled test in 2021\."/);
  for (const item of [{ knowledgeStatus: "proven" }, { knowledgeStatus: "superseded", basis }]) {
    assert.doesNotMatch(list(item), /data-knowledge-status="[a-z]+" title=/);
  }
});

test("the single playbook page says how far it is proven and where that comes from, on a row of its own", () => {
  const content = { tags: [], why_it_works: [], proof: [], how_to: { steps: [] }, sources: [] };
  const page = (kind, status, basis) =>
    renderPlaybook({
      playbook: { ...PLAYBOOK_SUMMARY, entryKind: kind, knowledgeStatus: status },
      detail: {
        content: {
          ...content,
          entry_kind: kind,
          knowledge_status: status,
          ...(basis ? { basis } : {}),
          at_a_glance: { best_for: "Solo founders with no budget" },
          conditions: { time_to_results: "short_term" },
          ...(kind === "claim_check"
            ? { claim_verdict: { statement: "More pages rank better", verdict: "contradicted", reasoning: "Thin pages do not." } }
            : {}),
        },
      },
    });
  const rowsOf = (html) => [...html.matchAll(/data-fact="([^"]+)"/g)].map((match) => match[1]);
  const evidence = (html) => /data-fact="evidence"><dt>([^<]*)<\/dt><dd>(.*?)<\/dd>/.exec(html);

  const row = (html) => visibleText(evidence(html)[2]).replace(/\s+/g, " ").trim();

  const basis = "Example Ski, a ski tracking app, ran a controlled test in 2021.";
  const tactic = page("tactic", "proven", basis);
  assert.deepEqual(rowsOf(tactic), ["best-for", "time", "evidence"]);
  assert.match(tactic, /class="qw-pb-facts qw-pb-facts--rows"/);
  assert.equal(evidence(tactic)[1], "Evidence");
  assert.equal(row(tactic), `Measured ${basis}`);
  // The word itself is not on the page a second time, next to the categories.
  assert.equal(tactic.includes("data-knowledge-status"), false);

  const claim = page("claim_check", "has_cases", "Google's own documentation says so.");
  assert.deepEqual(rowsOf(claim), ["claim", "reality", "evidence"]);
  assert.match(row(claim), /^From experience Google(?:'|&#x27;)s own documentation says so\.$/);

  // Without a sentence of its own it says the status and nothing that would fit any entry of it.
  for (const [status, label] of Object.entries(STATUS_PILLS)) {
    if (status !== "superseded") assert.equal(row(page("tactic", status)), label);
  }

  // A superseded playbook has a banner of its own, and an unknown status says nothing.
  assert.equal(rowsOf(page("tactic", "superseded")).includes("evidence"), false);
  assert.equal(rowsOf(page("tactic", "draft")).includes("evidence"), false);
  // Before the full text is open there is only the summary to go by.
  const summaryOnly = renderPlaybook({ playbook: { ...PLAYBOOK_SUMMARY, knowledgeStatus: "has_cases", basis: "Example Puzzle does this." } });
  assert.equal(row(summaryOnly), "From experience Example Puzzle does this.");
});

test("the overview says which products a tactic suits and which not", () => {
  const page = (at_a_glance, over = {}) =>
    renderPlaybook({ playbook: PLAYBOOK_SUMMARY, detail: { content: buildStructuredPlaybookContent({ at_a_glance, ...over }) } });
  const fact = (html, key) => new RegExp(`data-fact="${key}"><dt>([^<]*)</dt><dd>(.*?)</dd>`).exec(html)?.slice(1).map((part) => visibleText(part).replace(/\s+/g, " ").trim());
  const best = "Products that have little to do with [Christmas](R1)";
  const skip = "Christmas gifts: ads only cost more";

  const both = page({ best_for: best, skip_if: skip });
  assertOrder(both, ['data-fact="best-for"', 'data-fact="skip-if"', 'data-fact="time"', 'data-fact="evidence"']);
  assert.deepEqual(fact(both, "best-for"), ["Best for", "Products that have little to do with Christmas"]);
  // The two rows hold what the entry says, and nothing else
  assert.match(both, /data-fact="skip-if"><dt>Not for<\/dt><dd>Christmas gifts: ads only cost more<\/dd>/);
  // A link to a source works there as it does in the rest of the text.
  assert.match(both, /data-fact="best-for"><dt>Best for<\/dt><dd>[^<]*<a[^>]*href="https:\/\/safe-source\.example\/converter-analysis"/);

  // Nobody to warn off: no row for it.
  for (const glance of [{ best_for: skip }, { best_for: skip, skip_if: "  " }]) {
    const one = page(glance);
    assert.deepEqual([fact(one, "best-for"), fact(one, "skip-if")], [["Best for", skip], undefined]);
  }
  assert.equal(/data-fact="(?:best-for|skip-if)"/.test(page({})), false);
  // Before the full text is open, the summary has both.
  const summaryOnly = renderPlaybook({ playbook: { ...PLAYBOOK_SUMMARY, atAGlance: { best_for: "Invoicing tools", skip_if: skip } } });
  assert.deepEqual([fact(summaryOnly, "best-for"), fact(summaryOnly, "skip-if")], [["Best for", "Invoicing tools"], ["Not for", skip]]);
  // A claim check has nothing to carry over to another product.
  const claim = page({ best_for: "Teams that report page views" }, { entry_kind: "claim_check", claim_verdict: { statement: "Longer is better.", verdict: "contradicted", reasoning: "It is not." } });
  assert.equal(/data-fact="(?:best-for|skip-if)"/.test(claim), false);
  const keys = ["atAGlance.bestFor", "atAGlance.skipIf"].map((key) => `workspace.playbooks.${key}`);
  for (const [locale, messages] of Object.entries(RENDERER_LOCALES)) {
    assert.equal(new Set(keys.map((key) => messages[key]).filter(Boolean)).size, keys.length, locale);
  }
});

test("every language names the four statuses, each in its own words", () => {
  const keys = Object.keys(STATUS_PILLS).map((status) => `workspace.playbooks.knowledgeStatus.${status}`);
  for (const [locale, messages] of Object.entries(RENDERER_LOCALES)) {
    const words = keys.map((key) => messages[key]);
    assert.ok(words.every(Boolean), locale);
    assert.equal(new Set(words).size, keys.length, locale);
    assert.equal(messages["workspace.playbooks.knowledgeStatus.draft"], undefined, locale);
  }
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
    headerActionsSlot: createElement("button", { type: "button", "data-export-btn": "yaml" }, "Export .yaml"),
  });

  assertOrder(html, [
    'class="qw-pb-top-line"',
    'class="qw-pb-overview"',
    "Single-Purpose Free Tool Pages</h1>",
    'class="qw-pb-meta-line"',
    'class="qw-pb-lead"',
    "</header>",
    'class="qw-pb-glance"',
    'data-fact="best-for"',
    'data-fact="skip-if"',
    'data-fact="time"',
    'data-section-kind="my-runs"',
    'data-section-kind="why"',
    'data-section-kind="examples"',
    'data-section-kind="comparison"',
    'data-section-kind="objections"',
    'data-section-kind="how-to"',
    'data-section-kind="first-test"',
    'class="qw-pb-closing"',
    'data-section-kind="related"',
    'data-section-kind="sources"',
  ]);
  assert.match(html, /href="\/playbooks"/);
  assert.match(html, /data-export-btn="yaml"/);

  // What it takes stays in the data, for assistants and the list filters.
  assert.doesNotMatch(html, /data-fact="requirements"/);
  assert.doesNotMatch(visibleText(html), /Zero budget|1-2 weeks build/);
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

  // Whoever disagrees is named, with a link to their own words.
  assert.match(
    html,
    /data-section-kind="objections"><h2[^>]*>Opposing views<\/h2>[\s\S]*<a href="https:\/\/safe-source\.example\/converter-analysis#:~:text=[^"]*" class="qw-pb-case-name"[^>]*>Ben Cole<\/a>[\s\S]*Gated tools bring back more people later\./,
  );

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

test("PlaybookCardView shows a quick idea's raw note until the body is written", () => {
  const draft = {
    entry_kind: "tactic",
    knowledge_status: "idea",
    tags: [],
    why_it_works: [],
    proof: [],
    how_to: { steps: [] },
    sources: [],
    notes: "Ask returning readers to add the site.\n\n- Try the footer first",
  };
  const playbook = { ...PLAYBOOK_SUMMARY, knowledgeStatus: "idea", tags: [], conditions: null };
  const html = renderPlaybook({ playbook, detail: { content: draft } });
  assert.match(html, /data-fact="evidence"><dt>Evidence<\/dt><dd><strong [^>]*>Idea<\/strong><\/dd>/);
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

test("the cases are one list: who, what product, when it happened, and the number", () => {
  const aCase = (subject, over = {}) => ({
    subject,
    outcome: "positive",
    takeaway: `${subject} tried it.`,
    quotes: [{ ref: "R1", text: "Browser-only conversions doubled repeat visits within two weeks." }],
    ...over,
  });
  const page = (proof, over = {}) =>
    renderPlaybook({ playbook: PLAYBOOK_SUMMARY, detail: { content: buildStructuredPlaybookContent({ proof, ...over }), examples: [] } });
  const html = page([
    aCase("Example Puzzle", { product: "daily word game", when: "2023-02", metric: "+12% subscribers" }),
    aCase("Example Ski", { outcome: "cautionary" }),
  ], { objections: [] });
  assertOrder(html, [">Example Puzzle<", ">daily word game<", ">2023<", "+12% subscribers", ">Example Ski<", "Example Ski tried it."]);
  // The source came out in some year, which is not when Example Ski tried it.
  assert.equal(html.match(/data-proof-meta="true"/g).length, 1);

  // Nobody has done an idea: no cases, and no time to results. Who suggested it stays next to the status.
  const idea = page([aCase("Example Mail", { outcome: "reference" })], { knowledge_status: "idea", basis: "Ann Lee suggested it in 2025." });
  assert.equal(/Example Mail|data-section-kind="examples"|data-fact="time"/.test(idea), false);
  assert.match(idea, /data-proof="idea">Idea<\/strong>[\s\S]{0,60}Ann Lee suggested it in 2025\./);
  assert.match(html, /data-fact="time"/);
});

test("only a tactic out of reach of a few people says what it takes", () => {
  const row = (conditions) => {
    const html = renderPlaybook({ playbook: PLAYBOOK_SUMMARY, detail: { content: buildStructuredPlaybookContent({ conditions: { cadence: "daily", ...conditions } }), examples: [] } });
    return /data-fact="requirements"><dt>(.*?)<\/dt><dd>(.*?)<\/dd>/.exec(html)?.slice(1).map((part) => part.replace(/<[^>]+>/g, ""));
  };
  assert.equal(row({ team_size: "solo", budget: "zero_budget" }), undefined);
  assert.equal(row({ team_size: "small_team", budget: "low_budget" }), undefined);
  assert.deepEqual(row({ team_size: "large_team", budget: "zero_budget" }), ["Requirements", "A team of 6 or more"]);
  assert.deepEqual(row({ team_size: "large_team", budget: "high_budget" }), ["Requirements", "A team of 6 or more and a budget over $1,000"]);
});

test("a host can add a note under the related playbooks, and the section stays for it when none can be shown", () => {
  const page = (relatedPlaybook, relatedNoteSlot) =>
    renderPlaybook({
      playbook: PLAYBOOK_SUMMARY,
      relatedHref: (id) => `/playbooks/${id}`,
      relatedPlaybook,
      relatedNoteSlot,
      detail: { content: buildStructuredPlaybookContent({ related: [{ id: "pb_other", why: "" }] }) },
    });
  const note = createElement("p", { "data-note": "" }, "3 more are in the full library.");
  const heading = `<h2 class="qw-pb-h2">${DEFAULT_MESSAGES["workspace.playbooks.relatedHeading"]}</h2>`;
  assertOrder(page((id) => ({ title: `Title of ${id}` }), note), [
    heading,
    "Title of pb_other",
    "3 more are in the full library.",
    'data-section-kind="sources"',
  ]);
  const alone = page(() => null, note);
  assertOrder(alone, [heading, "3 more are in the full library.", 'data-section-kind="sources"']);
  assert.equal(alone.includes('class="qw-pb-related"'), false);
  assert.equal(page(() => null, undefined).includes('data-section-kind="related"'), false);
});

test("other playbooks come at the end, in one list, each with what it is to this one in the corner", () => {
  const page = (related, extra) =>
    renderPlaybook({
      playbook: PLAYBOOK_SUMMARY,
      relatedHref: (id) => `/playbooks/${id}`,
      relatedPlaybook: (id) => ({ title: `Title of ${id}`, summary: `Summary of ${id}` }),
      detail: { content: buildStructuredPlaybookContent({ related, ...extra }) },
    });
  const html = page([
    { id: "pb_other", why: "Split from the same article." },
    { id: "pb_next", why: "Starts from what this one brings about.", relation: "next_step" },
    { id: "pb_first", why: "Without it there is [nothing](R1) to compare with.", relation: "prerequisite" },
    { id: "pb_way", why: "Reaches people who left.", relation: "alternative" },
    { id: "pb_instead", why: "For apps people try out of curiosity.", relation: "either_or" },
  ]);
  const word = (key) => `<span>${DEFAULT_MESSAGES[`workspace.playbooks.related.${key}`]}</span>`;
  assertOrder(html, [
    'data-section-kind="how-to"',
    'data-section-kind="related"',
    word("eitherOr"),
    "Title of pb_instead",
    "For apps people try out of curiosity.",
    word("alternative"),
    "Title of pb_way",
    "Reaches people who left.",
    word("prerequisite"),
    "Title of pb_first",
    "Without it there is nothing to compare with.",
    word("nextStep"),
    "Title of pb_next",
    "Starts from what this one brings about.",
    "Title of pb_other",
    "Summary of pb_other",
    'data-section-kind="sources"',
  ]);
  assert.equal(html.match(/<ul class="qw-pb-related">/g).length, 1);
  for (const id of ["pb_instead", "pb_way", "pb_first", "pb_next", "pb_other"]) {
    assert.equal(html.split(`Title of ${id}`).length, 2, id);
  }
  // With a word in the corner, readers need what the one is to the other; without one, what the playbook is about.
  assert.equal(/Summary of pb_(?:instead|way|first|next)|Split from the same article/.test(html), false);
  assert.equal(html.match(/qw-pb-related-kind/g).length, 4);
  // The list item holds it: a host that draws links with its own component may drop what it does not know
  const kinds = [...html.matchAll(/<li data-relation="([a-z_]+)"[\s\S]*?<span class="qw-pb-related-kind"><svg([^>]*)>/g)];
  assert.deepEqual(kinds.map(([, relation]) => relation), ["either_or", "alternative", "prerequisite", "next_step"]);
  // Each kind has a picture of its own, and the word next to it is what a screen reader says
  const icons = kinds.map(([, , attributes]) => /class="lucide ([^"]+)"/.exec(attributes)?.[1]);
  assert.equal(new Set(icons.filter(Boolean)).size, 4);
  assert.ok(kinds.every(([, , attributes]) => attributes.includes('aria-hidden="true"')));

  const plain = page([{ id: "pb_other", why: "Split from the same article." }]);
  assertOrder(plain, ['data-section-kind="related"', "Title of pb_other", "Summary of pb_other"]);
  assert.equal(plain.includes("qw-pb-related-kind"), false);
  assert.equal(page([]).includes('data-section-kind="related"'), false);

  // A long list starts with four and a button for the rest; five show whole
  const many = page(Array.from({ length: 7 }, (_, index) => ({ id: `pb_n${index}`, why: "" })));
  assert.equal(many.match(/class="qw-pb-related-card"/g).length, 4);
  assert.match(visibleText(many), /Show 3 more playbooks/);
  assert.equal(html.includes("qw-pb-related-more"), false);

  const keys = ["related.eitherOr", "related.alternative", "related.prerequisite", "related.nextStep", "howTo.prerequisites"];
  for (const [locale, messages] of Object.entries(RENDERER_LOCALES)) {
    const words = keys.map((key) => messages[`workspace.playbooks.${key}`]);
    assert.equal(new Set(words.filter(Boolean)).size, keys.length, locale);
  }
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

  const wsCss = WORKSPACE_CSS;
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
        knowledge_status: "has_cases",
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
        objections: undefined,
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

test("PlaybookCardView renders the year of a case, caveats, text-fragment quote links, collapsed quotes, objections, and my_notes across all 7 locales", () => {
  const v3Content = {
    entry_kind: "tactic",
    knowledge_status: "proven",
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
        origin: "observed_external",
        published_at: "2023-08-01",
        verified_at: "2026-12-20",
      },
    ],
    objections: [
      {
        by: "MarketPulse analyst",
        says: "A price on every card scares off people who are only looking around.",
        quotes: [{ ref: "R4", text: "Prices on every card put off visitors who had only come to look around." }],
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
          knowledgeStatus: "proven",
        },
        detail: {
          content: v3Content,
          myNotes,
          examples: [],
        },
      }),
    ),
  );

  // 1. Proof row extracts year from ISO YYYY-MM `when` (2018 instead of 2018-01 or 2020 published_at)
  assert.match(htmlEn, /LeafNote Health<\/a><span class="qw-pb-case-meta" data-proof-meta="true">2018<\/span>/);
  // 2. Second proof row has no `when`, so it gives no year: its source came out in 2025, which is not when it happened
  assert.match(htmlEn, /PhotoChart App<\/a><\/span>/);
  // 3. Non-ISO `when` ("2024 Q3") stays verbatim, and offline non-URL source renders plain <strong> subject
  assert.match(htmlEn, /<strong class="qw-pb-case-name">Founder Interview<\/strong><span class="qw-pb-case-meta" data-proof-meta="true">2024 Q3<\/span>/);
  // 3b. ISO YYYY-MM-DD `when` extracts year only (2023)
  assert.match(htmlEn, /MarketPulse Tracker<\/a><span class="qw-pb-case-meta" data-proof-meta="true">2023<\/span>/);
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
  // 7. Who disagrees sits between the examples and the steps, and changes no other heading
  assert.match(htmlEn, /data-fact="best-for"><dt>Best for<\/dt>/);
  assert.match(htmlEn, /data-fact="time"><dt>Time to results<\/dt>/);
  assert.match(htmlEn, /data-section-kind="why"><h2[^>]*>Why it works<\/h2>/);
  assert.match(htmlEn, /data-section-kind="examples"><h2[^>]*>Real examples<\/h2>/);
  assert.match(htmlEn, /data-section-kind="how-to"><h2[^>]*>Steps<\/h2>/);
  assert.match(htmlEn, /data-section-kind="objections"><h2[^>]*>Opposing views<\/h2>[\s\S]*href="https:\/\/marketpulse\.example\/pricing-study#:~:text=[\s\S]*MarketPulse analyst<\/a>[\s\S]*2023[\s\S]*A price on every card scares off/);
  assertOrder(htmlEn, ["why", "examples", "objections", "how-to"].map((kind) => `data-section-kind="${kind}"`));
  assert.equal(htmlEn.includes("\u2014"), false, "rendered EN must not contain em-dash");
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
  // 9b. Whatever the status, whoever disagrees is on the page
  for (const status of ["idea", "has_cases", "proven", "superseded"]) {
    const html = renderPlaybook({
      playbook: { ...PLAYBOOK_SUMMARY, knowledgeStatus: status },
      detail: { content: { ...v3Content, knowledge_status: status }, examples: [] },
    });
    assert.match(html, /data-section-kind="objections"[\s\S]*MarketPulse analyst[\s\S]*A price on every card scares off/, status);
  }
  // 10. Never shows dismissive boilerplate
  const plainEn = visibleText(htmlEn);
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
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.secObjections"]), `${locale} missing secObjections`);
    assert.ok(htmlLoc.includes(locMessages["workspace.playbooks.myNotes.deletedProject"]), `${locale} missing deleted project label`);
    if (locale === "zh-Hans") {
      assert.match(htmlLoc, /2018 \u5e74/);
      assert.match(htmlLoc, /2023 \u5e74/);
      assert.match(htmlLoc, /2024 Q3/);
      assert.doesNotMatch(htmlLoc, /\u7b2c\u4e09\u65b9\u89c2\u5bdf/);
      assert.match(htmlLoc, /\u6765\u6e90\uff1aMeasured on Acme App Stripe checkout funnel\./);
      assert.equal(htmlLoc.includes("2018-01"), false);
      assert.equal(htmlLoc.includes("2023-07-19"), false);
    }
    if (locale === "zh-Hant") {
      assert.doesNotMatch(htmlLoc, /\u7b2c\u4e09\u65b9\u89c0\u5bdf/);
      assert.match(htmlLoc, /\u4f86\u6e90\uff1aMeasured on Acme App Stripe checkout funnel\./);
    }

    // A claim check shows who disagrees right after its evidence, under the usual headings
    const claimHtml = renderToString(
      createElement(
        RendererProvider,
        { locale, messages: locMessages },
        createElement(PlaybookCardView, {
          mode: "detail",
          playbook: {
            ...PLAYBOOK_SUMMARY,
            id: "local_pb_trial-cards",
            slug: "trial-cards",
            title: "Trial cards always lift revenue",
            summary: "Results vary by billing cadence.",
            entryKind: "claim_check",
            knowledgeStatus: "proven",
          },
          detail: {
            content: {
              entry_kind: "claim_check",
              knowledge_status: "proven",
              tags: ["pricing_packaging"],
              claim_verdict: {
                statement: "Requiring a card upfront always raises trial revenue.",
                verdict: "contradicted",
                reasoning: "Results split sharply between self-serve tools and enterprise trials.",
                exceptions: "High-intent annual plans sometimes convert better with upfront cards.",
              },
              proof: [v3Content.proof[0]],
              objections: v3Content.objections,
              sources: v3Content.sources,
              history: v3Content.history,
            },
            examples: [],
          },
        }),
      ),
    );
    assert.equal(claimHtml.includes("workspace.playbooks."), false, `${locale} claim check leaked key`);
    assert.equal(claimHtml.includes("\u2014"), false, `${locale} claim check leaked em-dash`);
    for (const key of ["facts.myth", "facts.reality", "secClaimEvidence", "secObjections", "secExceptions"]) {
      const words = locMessages[`workspace.playbooks.${key}`].replaceAll("'", "&#x27;");
      assert.ok(claimHtml.includes(words), `${locale} claim check missing ${key}`);
    }
    assertOrder(claimHtml, ["claim-evidence", "objections", "exceptions"].map((kind) => `data-section-kind="${kind}"`));
  }
});

test("PlaybookCardView renders proof data_sources distinctly from cited external sources across all 7 locales", () => {
  const allDataSourceTokens = [
    "live_traffic_lookup",
    "traffic_history",
    "leaderboard",
    "site_research",
    "official_report",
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
        takeaway: "Tracked directly in Quiet Winners across traffic, research, reports, and playbook stats.",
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
    /data-proof-data-sources="traffic_history,leaderboard,site_research,official_report,public_playbook_stats"[\s\S]*Data from Quiet Winners: Traffic history, Rising sites, Site research, Official report, Playbook stats/,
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
