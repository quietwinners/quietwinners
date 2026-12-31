import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import * as browserEntry from "../dist/browser.js";
import {
  applyReviewerUnreadableSources,
  buildBoundedInspectPayload,
  collectFetchableSourceUrls,
  collectPlaybookQuotes,
  DEFAULT_SOURCE_PAGE_CHARS,
  evolveChangesCheckedText,
  evolveRequiresPlaybookVerification,
  findQuote,
  hasEllipsis,
  isEligibleForSaveCatchupNudge,
  MAX_VERIFY_RESPONSE_CHARS,
  needle,
  normText,
  normWithOffsets,
  normalizeSourceFetchUrl,
  paginateSourcePage,
  PLAYBOOK_REVIEW_CHECKLIST,
  PLAYBOOK_REVIEW_QUESTION_IDS,
  PLAYBOOK_VERIFICATION_MAX_NUDGES,
  PLAYBOOK_VERIFICATION_NEW_READ_GRACE_MS,
  PLAYBOOK_VERIFICATION_READ_NUDGE_COOLDOWN_MS,
  PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS,
  sanitizePlaybookForReview,
  sanitizeProjectsForReview,
  saveRequiresPlaybookVerification,
  shouldIncrementReadNudge,
  shouldWithholdPrivatePlaybookUrl,
  sourceWithOffsets,
  splitEllipsisSegments,
  validatePlaybookContent,
  validatePlaybookReviewChecks,
  verifyPlaybookQuotesAgainstPages,
} from "../dist/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "../../..");

function samplePlaybookContent(overrides = {}) {
  return {
    entry_kind: "tactic",
    knowledge_status: "proven",
    tags: ["pricing_packaging"],
    conditions: {
      budget: "zero_budget",
      cadence: "one_off",
      team_size: "solo",
      time_to_results: "short_term",
    },
    at_a_glance: {
      best_for: "Subscription apps updating store pricing.",
    },
    why_it_works: ["Regional pricing adjusts for local purchasing power."],
    why_it_works_quotes: [
      { ref: "R1", text: "Regional pricing lets you adjust prices for local purchasing power." },
    ],
    proof: [
      {
        subject: "App Store",
        outcome: "reference",
        takeaway: "Price decreases renew existing subscribers at the lower price automatically.",
        quotes: [
          {
            ref: "R1",
            text: "When you decrease a subscription price, existing subscribers renew at the lower price.",
          },
        ],
      },
    ],
    how_to: {
      steps: [{ id: "s1", title: "Review both increase and decrease rules before editing prices" }],
    },
    sources: [
      {
        ref: "R1",
        title: "Managing subscription prices",
        author: "Platform Docs",
        publisher: "Platform",
        url: "https://docs.example.com/pricing",
        origin: "official_doc",
        published_at: "2026-10-01",
        verified_at: "2026-12-20",
        note: "Drafting provenance note from previous session",
      },
    ],
    related: [],
    history: [{ at: "2026-12-20", action: "NEW", summary: "Initial draft entry" }],
    ...overrides,
  };
}

describe("shared quote matcher (@quietwinners/core/quote)", () => {
  test("is exported from browser-safe entry point with zero node imports", () => {
    assert.equal(typeof browserEntry.findQuote, "function");
    assert.equal(typeof browserEntry.sourceWithOffsets, "function");
    assert.equal(typeof browserEntry.sanitizePlaybookForReview, "function");
    assert.equal(typeof browserEntry.paginateSourcePage, "function");
  });

  test("handles typography, NFC accents, emoji surrogate pairs, inline Markdown, and links", () => {
    const page =
      "We saw a **38% lift** in [annual plans](https://example.com/pricing) — café 🚀 conversion rose from “11%” to ‘15%’.\n";
    const match = findQuote(
      page.normalize("NFC"),
      '38% lift in annual plans - cafe\u0301 🚀 conversion rose from "11%" to \'15%\'.',
    );
    assert.ok(match, "expected typography + inline Markdown + link + emoji quote to match");
    assert.ok(match.text.includes("🚀"));
    assert.equal(normText("  “Hello” — world\u00a0 "), '"hello" - world');
    const offsets = normWithOffsets("A 🚀 B");
    assert.equal(offsets.text, "a 🚀 b");
  });

  test("strips line-leading Markdown headings, bullets, and blockquotes while preserving #1 and 1.", () => {
    const mdPage = [
      "# Subscription Price Rules ###",
      "> ## Important Exceptions",
      "- Price increases require consent in some regions.",
      "* Price decreases renew automatically at the lower price.",
      "+ Grace periods can be 3, 6, or 16 days.",
      "• Annual plans renew once per year.",
      "Ranked #1 in the store.",
      "1. First numbered step stays numbered.",
    ].join("\n");

    const headingAndBullet = findQuote(
      mdPage,
      "Subscription Price Rules Important Exceptions Price increases require consent in some regions. Price decreases renew automatically at the lower price.",
    );
    assert.ok(headingAndBullet, "quote crossing headings, blockquotes, and unordered bullets must match");

    const plusAndDot = findQuote(
      mdPage,
      "Grace periods can be 3, 6, or 16 days. Annual plans renew once per year.",
    );
    assert.ok(plusAndDot, "quote crossing + and • list bullets must match");

    // `#1` and `1. ` must NOT be stripped.
    assert.ok(findQuote(mdPage, "Ranked #1 in the store."));
    assert.equal(findQuote(mdPage, "Ranked 1 in the store."), null);
    assert.ok(findQuote(mdPage, "1. First numbered step stays numbered."));
    assert.equal(findQuote(mdPage, "First numbered step stays numbered.") !== null, true);
  });

  test("splits ellipsis-joined quotes in order, rejects out-of-order/missing/tiny segments, and keeps literal ellipses", () => {
    const page =
      "Opening paragraph explains the setup. Wait... what happened next? First, conversion reached 15% on annual plans. Later, refunds stayed under 2% across all cohorts. Closing summary.";

    assert.equal(hasEllipsis("conversion reached 15% ... refunds stayed under 2%"), true);
    assert.deepEqual(splitEllipsisSegments("First, conversion reached 15% [...] refunds stayed under 2%"), [
      "first, conversion reached 15%",
      "refunds stayed under 2%",
    ]);

    // Literal ellipsis matches contiguously.
    assert.ok(findQuote(page, "Wait... what happened next?"));

    // Ordered multi-segment match succeeds with `...`, `[...]`, `…`, `[…]`.
    for (const sep of ["...", "[...]", "…", "[…]"]) {
      const m = findQuote(page, `conversion reached 15% ${sep} refunds stayed under 2%`);
      assert.ok(m, `ellipsis separator ${sep} should match`);
      assert.ok(m.start > 0);
    }

    // Leading/trailing ellipsis trims cleanly.
    assert.ok(findQuote(page, "...conversion reached 15%..."));

    // Out-of-order segments must FAIL.
    assert.equal(
      findQuote(page, "refunds stayed under 2% ... conversion reached 15%"),
      null,
    );

    // Missing second segment must FAIL.
    assert.equal(
      findQuote(page, "conversion reached 15% ... fabricated 99% retention"),
      null,
    );

    // Tiny segments (< 2 chars or total < 6 chars) must FAIL to prevent false positives.
    assert.equal(findQuote(page, "a ... b"), null);
    assert.equal(findQuote(page, "..."), null);

    // CJK ellipsis match works cleanly (escaped to keep repo ASCII/English-only).
    const cjkPartA = "\u7528\u6237\u6ce8\u518c\u540e\u7b2c\u4e00\u5929\u6536\u5230\u6b22\u8fce\u90ae\u4ef6";
    const cjkPartB = "\u6700\u7ec8\u7559\u5b58\u7387\u63d0\u5347\u4e8624%";
    const cjkPage = `${cjkPartA}\uff0c\u5e76\u5728\u7b2c\u4e03\u5929\u6536\u5230\u6848\u4f8b\u62c6\u89e3\u3002${cjkPartB}\u3002`;
    assert.ok(findQuote(cjkPage, `${cjkPartA}\u2026${cjkPartB}`));
    assert.equal(findQuote(cjkPage, `${cjkPartB}\u2026${cjkPartA}`), null);
  });

  test("runs in linear time on 256 KB adversarial Markdown inputs", () => {
    const chunk = "- **unclosed `tick [link](not-closed **repeat " + "a".repeat(80) + "\n";
    const big = chunk.repeat(2200) + "\n## Target Heading\n- Exact target sentence worth verifying.\n";
    assert.ok(big.length > 250_000);
    const t0 = performance.now();
    const prepared = sourceWithOffsets(big);
    const m = findQuote(big, "Target Heading Exact target sentence worth verifying.", {
      preparedHaystack: prepared,
    });
    const elapsedMs = performance.now() - t0;
    assert.ok(m, "target quote must match in large document");
    assert.ok(elapsedMs < 500, `expected linear-time match (<500ms), took ${elapsedMs.toFixed(1)}ms`);
  });
});

describe("playbook verification engine (@quietwinners/core/playbook/review)", () => {
  test("checks a playbook on save only when it says it is proven", () => {
    const statuses = ["idea", "has_cases", "proven", "superseded"];
    assert.deepEqual(statuses.filter(saveRequiresPlaybookVerification), ["proven"]);
    assert.deepEqual(
      statuses.filter((resultingStatus) => evolveRequiresPlaybookVerification({ action: "fork", resultingStatus })),
      ["proven"],
    );
  });

  test("checks an edit when it changes the text of a proven playbook, or raises one to that status", () => {
    const edit = (over) =>
      evolveRequiresPlaybookVerification({
        action: "evolve",
        evolutionAction: "REFINE",
        previousStatus: "proven",
        resultingStatus: "proven",
        ...over,
      });
    // Archiving, rolling back, CHECK, and edits to tags, conditions or links leave the checked text alone.
    assert.equal(edit({ action: "archive", resultingArchived: true }), false);
    assert.equal(edit({ action: "rollback" }), false);
    assert.equal(edit({ evolutionAction: "CHECK", patch: { mark_official_checked: true } }), false);
    assert.equal(
      edit({
        patch: {
          set_tags: ["pricing_packaging"],
          set_conditions: { budget: "zero_budget" },
          set_related: [{ id: "pb_1", why: "Related." }],
        },
      }),
      false,
    );
    // The text changed.
    assert.equal(edit({ titleChanged: true }), true);
    assert.equal(edit({ summaryChanged: true }), true);
    assert.equal(edit({ evolutionAction: "REINFORCE", patch: { append_proof: [] } }), true);
    // Moving up asks for a check even when nothing else changed; moving down or retiring never does.
    for (const previousStatus of ["idea", "has_cases"]) {
      assert.equal(edit({ previousStatus, resultingStatus: "proven", patch: { knowledge_status: "proven" } }), true);
      assert.equal(
        edit({ previousStatus, resultingStatus: "superseded", evolutionAction: "SUPERSEDE", patch: { knowledge_status: "superseded" } }),
        false,
      );
    }
    for (const resultingStatus of ["idea", "has_cases", "superseded"]) {
      assert.equal(edit({ resultingStatus, titleChanged: true, patch: { set_steps: [{ title: "New step" }] } }), false, resultingStatus);
    }
  });

  test("tells an edit of the text from one of tags, status or links", () => {
    assert.equal(evolveChangesCheckedText({ patch: { set_steps: [{ title: "New step" }] } }), true);
    assert.equal(evolveChangesCheckedText({ titleChanged: true }), true);
    assert.equal(evolveChangesCheckedText({ patch: { knowledge_status: "has_cases", set_tags: ["seo"] } }), false);
    assert.equal(evolveChangesCheckedText({ patch: { set_steps: undefined } }), false);
    assert.equal(evolveChangesCheckedText({ evolutionAction: "CHECK", titleChanged: true }), false);
    assert.equal(evolveChangesCheckedText({}), false);
  });

  test("enforces URL withholding, 2-nudge cap, batch-save grace, and read-loop cooldown", () => {
    const baseMs = Date.parse("2026-12-21T10:00:00.000Z");
    const freshUnverified = {
      privatePlaybookId: "local_pb_test",
      status: "unverified",
      verifiedAt: null,
      nudgeCount: 0,
      lastNudgedAt: null,
      sourceState: null,
      updatedAt: new Date(baseMs).toISOString(),
    };

    // A link waits for the check only on the status that needs one, whether or not there is a record of it yet.
    for (const [status, waits] of Object.entries({ idea: false, has_cases: false, proven: true, superseded: false })) {
      for (const state of [freshUnverified, null]) {
        assert.equal(shouldWithholdPrivatePlaybookUrl(state, status, false), waits, status);
        assert.equal(shouldWithholdPrivatePlaybookUrl(state, status, true), false, `${status}, archived`);
      }
    }
    assert.equal(
      shouldWithholdPrivatePlaybookUrl(
        { ...freshUnverified, nudgeCount: PLAYBOOK_VERIFICATION_MAX_NUDGES },
        "proven",
        false,
      ),
      false,
    );

    // Immediate read within 60s grace must NOT burn a nudge.
    assert.equal(shouldIncrementReadNudge(freshUnverified, baseMs + 5_000), false);
    assert.equal(
      shouldIncrementReadNudge(freshUnverified, baseMs + PLAYBOOK_VERIFICATION_NEW_READ_GRACE_MS),
      true,
    );

    // Repeated reads within 5-minute cooldown must NOT burn the second nudge.
    const nudgedOnce = {
      ...freshUnverified,
      nudgeCount: 1,
      lastNudgedAt: new Date(baseMs + 120_000).toISOString(),
    };
    assert.equal(shouldIncrementReadNudge(nudgedOnce, baseMs + 125_000), false);
    assert.equal(
      shouldIncrementReadNudge(nudgedOnce, baseMs + 120_000 + PLAYBOOK_VERIFICATION_READ_NUDGE_COOLDOWN_MS),
      true,
    );

    // Sibling saves within 10-minute grace must NOT nudge earlier entries in the same batch.
    assert.equal(
      isEligibleForSaveCatchupNudge(freshUnverified, baseMs + 60_000, "local_pb_other"),
      false,
    );
    assert.equal(
      isEligibleForSaveCatchupNudge(
        freshUnverified,
        baseMs + PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS,
        "local_pb_test",
      ),
      false,
    );
    assert.equal(
      isEligibleForSaveCatchupNudge(
        freshUnverified,
        baseMs + PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS,
        "local_pb_other",
      ),
      true,
    );
  });

  test("sanitizes reviewer draft and projects strictly (zero private notes, history, logs, or URLs)", () => {
    const content = samplePlaybookContent();
    const detail = {
      privatePlaybookId: "local_pb_pricing",
      storage: "local",
      title: "Price rules",
      tags: ["pricing_packaging"],
      customTags: ["secret-custom-tag"],
      summary: "Check both increase and decrease rules.",
      entryKind: "tactic",
      knowledgeStatus: "proven",
      conditions: content.conditions,
      bestFor: content.at_a_glance.best_for,
      skipIf: null,
      appliesTo: { markets: ["US"] },
      sourceUrls: ["https://docs.example.com/pricing"],
      relatedIds: [],
      baseVersion: 2,
      versionLabel: "1.1",
      archived: false,
      archiveNote: "secret archive note",
      mergedInto: null,
      importKey: "secret_import_key",
      location: "pricing.yaml",
      updatedAt: "2026-12-20T10:00:00.000Z",
      content,
      bodyMarkdown: "# Price rules",
      revisions: [{ version: 1, versionLabel: "1.0", title: "Old" }],
    };

    const sanitized = sanitizePlaybookForReview(detail);
    assert.equal("history" in sanitized.content, false);
    assert.equal("note" in sanitized.content.sources[0], false);
    assert.equal("custom_tags" in sanitized, false);
    assert.equal("my_notes" in sanitized, false);
    assert.equal("revisions" in sanitized, false);
    assert.equal("url" in sanitized, false);
    assert.equal("location" in sanitized, false);
    assert.equal("import_key" in sanitized, false);
    assert.equal(JSON.stringify(sanitized).includes("Drafting provenance note"), false);
    assert.equal(JSON.stringify(sanitized).includes("Initial draft entry"), false);

    const projectBriefs = sanitizeProjectsForReview([
      {
        id: "proj_1",
        name: "Alpha App",
        myDomain: "alpha.example",
        pitch: "B2B invoicing tool",
        matrixColumns: ["traffic.visits"],
        status: "active",
        baseVersion: 1,
        updatedAt: "2026-12-20T10:00:00.000Z",
        updatedVia: "local_mcp",
      },
      {
        id: "proj_archived",
        name: "Old Archived App",
        myDomain: "old.example",
        pitch: "Should be hidden",
        matrixColumns: [],
        status: "archived",
        baseVersion: 1,
        updatedAt: "2026-12-20T10:00:00.000Z",
        updatedVia: "local_mcp",
      },
    ]);
    assert.deepEqual(projectBriefs, [
      {
        project_id: "proj_1",
        name: "Alpha App",
        my_domain: "alpha.example",
        pitch: "B2B invoicing tool",
      },
    ]);
  });

  test("paginates long source pages sequentially (~30k chars/page), bounds inspect strictly under 40,000 chars, and supports keyword-free digest and query filtering", () => {
    assert.equal(DEFAULT_SOURCE_PAGE_CHARS, 30_000);
    const source = samplePlaybookContent().sources[0];
    const paragraphs = [
      "Opening introduction explaining subscription pricing policy.",
      "Second opening paragraph with scope details.",
    ];
    for (let i = 0; i < 65; i += 1) {
      paragraphs.push(`Filler section ${i}: ${"general background wording ".repeat(22)}`);
    }
    paragraphs.push(
      "Key detail: When you decrease a subscription price, existing subscribers renew at the lower price automatically without opt-in.",
    );
    paragraphs.push("Numeric impact: 18% of annual plans renewed under the lower tier within 30 days.");
    for (let i = 65; i < 110; i += 1) {
      paragraphs.push(`Later section ${i}: ${"additional background wording ".repeat(22)}`);
    }
    paragraphs.push("Closing section summarizing how to verify regional tiers.");
    const fullText = paragraphs.join("\n\n");
    assert.ok(fullText.length > 65_000);

    const quoteOffset = fullText.indexOf("When you decrease a subscription price");
    const fetchedPage = {
      url: source.url,
      normalizedUrl: normalizeSourceFetchUrl(source.url),
      finalUrl: source.url,
      status: "ok",
      title: "Managing subscription prices",
      text: fullText,
      detail: null,
      fetchedAt: "2026-12-21T00:00:00.000Z",
    };

    // Sequential mode (default for read_source): page 1 starts at opening, last page has closing, each < 40,000 chars.
    const seq1 = paginateSourcePage(source, fetchedPage, { page: 1 });
    assert.equal(seq1.page, 1);
    assert.ok(seq1.total_pages >= 3);
    assert.equal(seq1.truncated, true);
    assert.ok(seq1.content.includes("Opening introduction"));
    assert.ok(JSON.stringify(seq1).length < 40_000);

    const seqLast = paginateSourcePage(source, fetchedPage, { page: seq1.total_pages });
    assert.equal(seqLast.page, seq1.total_pages);
    assert.ok(seqLast.content.includes("Closing section summarizing"));
    assert.ok(JSON.stringify(seqLast).length < 40_000);

    // Explicit digest mode keeps opening, matched quote, numeric paragraph, and closing without any keyword list.
    const digest = paginateSourcePage(source, fetchedPage, {
      page: 1,
      pageSize: 8000,
      mode: "digest",
      matchedOffsets: [quoteOffset],
    });
    assert.equal(digest.truncated, true);
    assert.ok(digest.content.includes("Opening introduction"));
    assert.ok(digest.content.includes("When you decrease a subscription price"));
    assert.ok(digest.content.includes("18% of annual plans"));
    assert.ok(digest.content.includes("Closing section summarizing"));

    const queried = paginateSourcePage(source, fetchedPage, {
      page: 1,
      query: "existing subscribers renew",
    });
    assert.equal(queried.query_matches, 1);
    assert.ok(queried.content.includes("existing subscribers renew at the lower price"));

    // Multi-source huge inspect payload MUST stay strictly under 40,000 chars!
    const manySources = Array.from({ length: 8 }, (_, idx) => ({
      ...source,
      ref: `R${idx + 1}`,
      url: `https://docs.example.com/pricing-${idx + 1}`,
    }));
    const manyPages = new Map(
      manySources.map((s) => {
        const norm = normalizeSourceFetchUrl(s.url);
        return [norm, { ...fetchedPage, url: s.url, normalizedUrl: norm, finalUrl: s.url }];
      }),
    );
    const bigContent = samplePlaybookContent({
      sources: manySources,
      proof: manySources.map((s) => ({
        subject: `Store ${s.ref}`,
        outcome: "reference",
        takeaway: "Decreases renew automatically at the lower price.",
        quotes: [
          {
            ref: s.ref,
            text: "When you decrease a subscription price, existing subscribers renew at the lower price automatically without opt-in.",
          },
        ],
      })),
    });
    const bigReport = verifyPlaybookQuotesAgainstPages(bigContent, manyPages);
    const inspectPayload = buildBoundedInspectPayload({
      storage: "local",
      privatePlaybookId: "local_pb_big",
      reviewToken: "rev_v1_abcdef123456_0011223344556677",
      playbook: {
        private_playbook_id: "local_pb_big",
        title: "Large multi-source playbook",
        summary: "Summary.",
        base_version: 1,
        version_label: "1.0",
        content: bigContent,
      },
      projects: [],
      sources: manySources,
      pagesByNormalizedUrl: manyPages,
      quoteReport: bigReport,
    });
    const inspectSerialized = JSON.stringify(inspectPayload);
    assert.ok(
      inspectSerialized.length <= MAX_VERIFY_RESPONSE_CHARS && inspectSerialized.length < 40_000,
      `expected inspect payload < 40,000 chars, got ${inspectSerialized.length}`,
    );
    assert.equal(inspectPayload.sources.length, 8);
    assert.ok(inspectPayload.sources.every((s) => s.truncated === true && s.total_pages >= 3));

    // The answer sheet uses the same key as the checklist, is refused when sent back blank, and is accepted once filled in.
    const template = inspectPayload.submit_template;
    assert.equal(template.private_playbook_id, "local_pb_big");
    assert.equal(template.review_token, "rev_v1_abcdef123456_0011223344556677");
    assert.deepEqual(template.checks.map((c) => c.question), [...PLAYBOOK_REVIEW_QUESTION_IDS]);
    assert.deepEqual(inspectPayload.checklist.questions.map((q) => q.question), [...PLAYBOOK_REVIEW_QUESTION_IDS]);
    const checkOptions = { hasAnyMutation: false, hasFetchedSourcePage: true, content: bigContent, pagesByNormalizedUrl: manyPages };
    assert.ok(validatePlaybookReviewChecks(template.checks, checkOptions).issues.length >= 9);
    const filledIn = template.checks.map((c) => ({ ...c, verdict: "ok", note: "Matches the page." }));
    assert.deepEqual(validatePlaybookReviewChecks(filledIn, checkOptions).issues, []);
  });

  test("says how much of a source was read when the server stopped before its end, and that a page past the last one is not there", () => {
    const source = samplePlaybookContent().sources[0];
    const whole = Array.from({ length: 1_200 }, (_, i) => `Clause ${i}. ${"Terms a reader has to know. ".repeat(18)}${i % 1_000 === 40 ? "Refunds" : ""}`).join("\n\n");
    const text = whole.slice(0, 250_000);
    const page = (over = {}) => ({
      url: source.url,
      normalizedUrl: normalizeSourceFetchUrl(source.url),
      finalUrl: source.url,
      status: "ok",
      title: "License agreement",
      text,
      unreadChars: whole.length - text.length,
      detail: null,
      fetchedAt: "2026-12-27T00:00:00.000Z",
      ...over,
    });
    const inspectRow = (fetched, quotes, maxResponseChars) => {
      const content = samplePlaybookContent({ why_it_works: [], why_it_works_quotes: [], proof: [{ subject: "Example Store", outcome: "reference", takeaway: "It says so.", quotes: quotes.map((q) => ({ ref: "R1", text: q })) }] });
      const pages = new Map([[fetched.normalizedUrl, fetched]]);
      const quoteReport = verifyPlaybookQuotesAgainstPages(content, pages);
      const payload = buildBoundedInspectPayload({
        storage: "local",
        privatePlaybookId: "local_pb_terms",
        reviewToken: "rev_v1_abcdef123456_0011223344556677",
        playbook: { private_playbook_id: "local_pb_terms", title: "Terms", summary: "Summary.", base_version: 1, version_label: "1.0", content },
        projects: [],
        sources: [source],
        pagesByNormalizedUrl: pages,
        quoteReport,
        maxResponseChars,
      });
      return { row: payload.sources[0], quoteReport };
    };

    const readOnly = `The server read only the first 250000 of the ${whole.length} characters of this source: no page or query here reaches the rest.`;
    const { row } = inspectRow(page(), ["Clause 3. Terms a reader has to know."]);
    assert.ok(row.total_pages > 1);
    assert.ok(row.detail.endsWith(readOnly), row.detail);
    assert.doesNotMatch(row.detail, /the full page/);

    // Every page inspect counts is there, and together they hold all that was read.
    const pages = Array.from({ length: row.total_pages }, (_, i) => paginateSourcePage(source, page(), { page: i + 1 }));
    assert.deepEqual(pages.map((p) => [p.page, p.total_pages]), pages.map((_, i) => [i + 1, row.total_pages]));
    for (const p of pages) assert.ok(p.content.length > 0 && p.truncated && p.detail.endsWith(readOnly), p.detail);
    assert.equal(pages.map((p) => p.content).join("").replace(/\s/g, ""), text.replace(/\s/g, ""));

    // Past the last page there is nothing, and the reply says that instead of giving the last page again.
    for (const n of [row.total_pages + 1, 22]) {
      const none = paginateSourcePage(source, page(), { page: n });
      assert.equal(none.content, null);
      assert.equal(none.page, n);
      assert.equal(none.total_pages, row.total_pages);
      assert.equal(none.detail, `There is no page ${n}: this source has ${row.total_pages} page(s). ${readOnly}`);
    }

    // A search covers what was read, and says so with or without a match.
    const searched = `Only the first 250000 of the ${whole.length} characters of this source were searched:`;
    const missed = paginateSourcePage(source, page(), { query: "Clause 1100." });
    assert.equal(missed.query_matches, 0);
    assert.equal(missed.truncated, true);
    assert.equal(missed.detail, `No paragraphs matched query "Clause 1100.". ${searched} the words may stand in the rest, which the server did not read.`);
    const hit = paginateSourcePage(source, page(), { query: "refunds" });
    assert.equal(hit.query_matches, 1);
    assert.equal(hit.detail, `${searched} there may be more in the rest, which the server did not read.`);
    assert.match(paginateSourcePage(source, page(), { query: "refunds", page: 2 }).detail, /^There is no page 2: what matched query "refunds" takes 1 page\(s\)\./);

    // A quote from the part nobody read is not told off as made up.
    const { quoteReport, row: unmatchedRow } = inspectRow(page(), ["Clause 3. Terms a reader has to know.", "Zebra crossings need a separate licence."]);
    assert.equal(quoteReport.unmatched_quotes.length, 1);
    assert.match(quoteReport.unmatched_quotes[0].detail, new RegExp(`in what the server read for R1: the first 250000 of the ${whole.length} characters of this source\\. If your task gives these words from the rest,`));
    assert.equal(unmatchedRow.possible_unreadable_page, undefined);
    const { quoteReport: near } = inspectRow(page(), ["Clause 3. Terms every reader has to know."]);
    assert.match(near.unmatched_quotes[0].detail, /so the words you sent may stand in the rest\. If closest\.text is the passage you meant/);

    // The short form of a reply that has no room left still says it.
    assert.ok(inspectRow(page(), ["Clause 3. Terms a reader has to know."], 8_000).row.detail.includes(readOnly));

    // How much follows is not always known; and a short beginning is still only the beginning.
    const cutPage = page({ text: "Clause 0. Terms a reader has to know.", unreadChars: null });
    const unknown = "The server read only the first 37 characters of this source: no page or query here reaches the rest.";
    assert.deepEqual(
      [paginateSourcePage(source, cutPage), inspectRow(cutPage, ["Clause 0. Terms a reader has to know."]).row].map((r) => [r.truncated, r.detail]),
      [[true, unknown], [true, unknown]],
    );

    // A source read to its end says nothing of the kind.
    const { unreadChars: _unread, ...full } = page();
    for (const reply of [inspectRow(full, ["Clause 3. Terms a reader has to know."]).row, paginateSourcePage(source, full, { page: 2 }), paginateSourcePage(source, full, { query: "Clause 1100." })])
      assert.doesNotMatch(reply.detail, /read only|were searched/);
    assert.equal(paginateSourcePage(source, { ...full, text: "One short page." }, { page: 2 }).detail, "There is no page 2: this source has 1 page(s).");
  });

  test("classifies dns_failed as source_unfetchable (not bad_source_url) and allows reviewer unreadable_sources ONLY for zero-match pages", () => {
    const content = samplePlaybookContent({
      sources: [
        {
          ref: "R1",
          title: "Unresolved host",
          author: "Docs",
          publisher: "Docs",
          url: "https://flaky.example.com/rules",
          origin: "official_doc",
          published_at: "2026-10-01",
          verified_at: "2026-12-20",
        },
        {
          ref: "R2",
          title: "Shell page",
          author: "Docs",
          publisher: "Docs",
          url: "https://shell.example.com/rules",
          origin: "official_doc",
          published_at: "2026-10-01",
          verified_at: "2026-12-20",
        },
      ],
      why_it_works: ["Test reason."],
      why_it_works_quotes: [{ ref: "R1", text: "Flaky host quote." }],
      proof: [
        {
          subject: "Shell Site",
          outcome: "reference",
          takeaway: "Shell quote.",
          quotes: [{ ref: "R2", text: "Paused subscriptions cannot be paused again." }],
        },
      ],
    });
    const norm1 = normalizeSourceFetchUrl("https://flaky.example.com/rules");
    const norm2 = normalizeSourceFetchUrl("https://shell.example.com/rules");
    const pages = new Map([
      [
        norm1,
        {
          url: "https://flaky.example.com/rules",
          normalizedUrl: norm1,
          finalUrl: null,
          status: "dns_failed",
          title: null,
          text: null,
          detail: "Temporary DNS error",
          fetchedAt: "2026-12-21T00:00:00.000Z",
        },
      ],
      [
        norm2,
        {
          url: "https://shell.example.com/rules",
          normalizedUrl: norm2,
          finalUrl: "https://shell.example.com/rules",
          status: "ok",
          title: "Support",
          text: "Products Pricing Docs Support Sign in Privacy Terms Cookies.",
          detail: null,
          fetchedAt: "2026-12-21T00:00:00.000Z",
        },
      ],
    ]);

    const baseReport = verifyPlaybookQuotesAgainstPages(content, pages);
    assert.equal(baseReport.quote_summary.bad_source_url, 0, "dns_failed must not be bad_source_url");
    assert.equal(baseReport.quote_summary.source_unfetchable, 1);
    assert.equal(baseReport.zeroMatchUrls.has(norm2), true);

    // Reviewer marks R2 unreadable -> accepted because zero quotes matched on R2!
    const marked = applyReviewerUnreadableSources(content, pages, baseReport, [
      { ref: "R2", reason: "empty_shell", detail: "Fetched text contained only nav links and footer." },
    ]);
    assert.equal(marked.issues.length, 0);
    assert.equal(marked.quoteReport.unmatched_quotes.length, 0);
    assert.equal(marked.quoteReport.quote_summary.source_unfetchable, 2);
    assert.equal(marked.quoteReport.sourceState, "no_fetchable_sources");

    // If a page HAS at least one matched quote, marking it unreadable MUST be rejected!
    const pagesWithMatch = new Map(pages);
    pagesWithMatch.set(norm2, {
      ...pages.get(norm2),
      text: "Paused subscriptions cannot be paused again. Extra real content.",
    });
    const matchedReport = verifyPlaybookQuotesAgainstPages(content, pagesWithMatch);
    assert.equal(matchedReport.matchedUrls.has(norm2), true);
    const rejected = applyReviewerUnreadableSources(content, pagesWithMatch, matchedReport, [
      { ref: "R2", reason: "empty_shell", detail: "Trying to bypass quote check." },
    ]);
    assert.ok(rejected.issues.some((i) => i.code === "SOURCE_HAS_MATCHED_QUOTES"));
  });

  test("validates all 9 checks, source_evidence verification, and quote collection", () => {
    const content = samplePlaybookContent();
    assert.equal(collectPlaybookQuotes(content).length, 2);
    assert.deepEqual(collectFetchableSourceUrls(content.sources), [
      "https://docs.example.com/pricing",
    ]);

    const normUrl = normalizeSourceFetchUrl("https://docs.example.com/pricing");
    const pages = new Map([
      [
        normUrl,
        {
          url: "https://docs.example.com/pricing",
          normalizedUrl: normUrl,
          finalUrl: "https://docs.example.com/pricing",
          status: "ok",
          title: "Pricing",
          text:
            "Regional pricing lets you adjust prices for local purchasing power.\n\nWhen you decrease a subscription price, existing subscribers renew at the lower price.",
          detail: null,
          fetchedAt: "2026-12-21T00:00:00.000Z",
        },
      ],
    ]);

    const quoteReport = verifyPlaybookQuotesAgainstPages(content, pages);
    assert.equal(quoteReport.quote_summary.matched, 2);
    assert.equal(quoteReport.unmatched_quotes.length, 0);
    assert.equal(quoteReport.sourceState, "all_fetched");

    // All 9 ok passes cleanly.
    const allOkChecks = PLAYBOOK_REVIEW_QUESTION_IDS.map((q) => ({
      question: q,
      verdict: "ok",
      note: "Checked against source; no misleading error found.",
    }));
    const okRes = validatePlaybookReviewChecks(allOkChecks, {
      hasAnyMutation: false,
      hasFetchedSourcePage: true,
      content,
      pagesByNormalizedUrl: pages,
    });
    assert.equal(okRes.issues.length, 0);
    assert.equal(okRes.unmatched_evidence.length, 0);

    // Fixed on q5 without mutation and without source_evidence fails hard.
    const badFixed = allOkChecks.map((c) =>
      c.question === "q5" ? { ...c, verdict: "fixed", note: "Added decrease exception." } : c,
    );
    const badRes = validatePlaybookReviewChecks(badFixed, {
      hasAnyMutation: false,
      hasFetchedSourcePage: true,
      content,
      pagesByNormalizedUrl: pages,
    });
    assert.ok(badRes.issues.some((i) => i.code === "MISSING_SOURCE_EVIDENCE"));
    assert.ok(badRes.issues.some((i) => i.code === "FIX_WITHOUT_CHANGES"));

    // Fixed on q5 with fabricated source_evidence reports unmatched_evidence.
    const fakeEvidence = allOkChecks.map((c) =>
      c.question === "q5"
        ? {
            ...c,
            verdict: "fixed",
            note: "Added exception.",
            source_evidence: [{ ref: "R1", text: "This sentence does not exist on the page." }],
          }
        : c,
    );
    const fakeRes = validatePlaybookReviewChecks(fakeEvidence, {
      hasAnyMutation: true,
      hasFetchedSourcePage: true,
      content,
      pagesByNormalizedUrl: pages,
    });
    assert.equal(fakeRes.issues.length, 0);
    assert.equal(fakeRes.unmatched_evidence.length, 1);
    assert.equal(fakeRes.unmatched_evidence[0].reason, "not_found");
  });

  test("the tools say which details of a source an entry is sent back without", () => {
    const [{ note: _note, ...source }] = samplePlaybookContent().sources;
    const sentBackFor = (over) =>
      validatePlaybookContent(samplePlaybookContent({ sources: [{ ...source, ...over }] }), {
        title: "Review both rules before editing prices",
        summary: "Review both rules before editing prices.",
        scope: "private",
        todayIso: "2026-12-27",
      })
        .issues.filter((issue) => issue.severity === "error")
        .map((issue) => issue.path.replace("content.sources[0].", ""));
    assert.deepEqual(sentBackFor({}), []);
    const missing = { author: { author: undefined }, date_note: { published_at: null } };
    // The server works these two out: the domain of the page and today.
    for (const filled of [{ publisher: undefined }, { verified_at: undefined }]) assert.deepEqual(sentBackFor(filled), []);
    // Each tool says so on the list itself, and the rubric what goes in each detail.
    const said = (tool) => {
      const path = tool === "save_my_playbook" ? "content.sources" : "patch.append_sources";
      const text = readFileSync(resolve(REPO_ROOT, `tools/text/${tool}.md`), "utf8");
      return text.split(`\n### ${path}\n\n`)[1]?.split("\n")[0] ?? "";
    };
    for (const over of Object.values(missing)) assert.equal(sentBackFor(over).length, 1);
    for (const [field, over] of Object.entries(missing)) assert.deepEqual(sentBackFor(over), [field]);
    for (const tool of ["save_my_playbook", "update_my_playbook", "verify_my_playbook"]) {
      assert.match(said(tool), /`author`.*`publisher` defaults to the domain of the page,? (and )?`verified_at` \(the YYYY-MM-DD day you read it\) to today/, tool);
      assert.match(said(tool), /`published_at` needs a `date_note` on what the page says about its date, unless it is a full YYYY-MM-DD date/, tool);
    }
    // A month without a day takes a note as well, and a page nobody signed goes by whoever is behind it.
    assert.deepEqual(sentBackFor({ published_at: "2026-09" }), ["date_note"]);
    assert.deepEqual(sentBackFor({ published_at: "2026-09", date_note: "Dated September 2026, no day given" }), []);
    assert.deepEqual(sentBackFor({ url: null }), ["locator"]);
    const rubric = readFileSync(resolve(REPO_ROOT, "plugin/skills/quietwinners-playbook/references/playbook-rubric.md"), "utf8");
    assert.match(rubric, /- `published_at`: `YYYY-MM-DD`\. When the page gives less, `YYYY-MM` or null, either one with a `date_note`/);
    assert.match(rubric, /- `author`: who signed the page or, when nobody did.*the organization behind it/);
    assert.match(rubric, /- `url`: the public address, or null with a `locator`/);
    assert.match(said("verify_my_playbook"), /whoever signed the page or, when nobody did, the organization behind it/);
    // The user's own notes go without: the server fills these in.
    for (const origin of ["first_party_internal", "synthesis"])
      assert.deepEqual(sentBackFor({ origin, author: undefined, publisher: undefined, verified_at: undefined, published_at: null, url: null }), []);
  });

  test("offers only what passes the bar of public playbooks after a teardown, and writes each from the research, with no metric where there is no result", () => {
    const read = (path) => readFileSync(resolve(REPO_ROOT, path), "utf8");
    const handoff = read("plugin/skills/quietwinners-playbook/references/teardown-handoff.md");
    const offer = handoff.slice(handoff.indexOf("## 1."), handoff.indexOf("## 2."));
    // The report lists every move; the bar is the one the rubric already has, not a second one.
    assert.match(offer, /all three baselines, at least one addition and no red flag \(\[playbook-rubric\.md\]\(playbook-rubric\.md\) §1\)/);
    const bar = read("plugin/skills/quietwinners-playbook/references/playbook-rubric.md");
    for (const part of ["**Baselines**", "**Additions** (at least one)", "**Red flags**"]) assert.ok(bar.includes(part), part);
    assert.match(offer, /then why it is worth keeping/);
    assert.match(offer, /A move they name that was not on your list is saved like the others/);
    assert.match(read("plugin/skills/quietwinners-teardown/SKILL.md"), /one line each: the move, and why it is worth keeping/);

    const saving = handoff.slice(handoff.indexOf("## 2."), handoff.indexOf("## 3."));
    assert.match(saving, /`detail` `findings`, and again with `evidence`/);
    assert.match(saving, /`statement` is what the case says/);
    assert.match(saving, /\*\*The title names an action and what it acts on\.\*\*/);
    assert.match(saving, /`has_cases`: `outcome` `reference` and no `metric`/);

    const method = read("plugin/skills/quietwinners-teardown/references/writing.md");
    const moves = method.slice(method.indexOf("### Moves worth borrowing"), method.indexOf("## Writing rules"));
    assert.match(moves, /`label`: the move, worded for any product/);
    assert.match(moves, /First column: how this site did it/);
    assert.match(moves, /Second column: what kind of product it suits/);

    const writerBrief = read("plugin/skills/quietwinners-teardown/references/writer-brief.md");
    const report = writerBrief.slice(writerBrief.indexOf("## What to report back"));
    assert.match(writerBrief, /When a reader could take one part and skip the others, give each its own row/);
    assert.match(report, /One line a row: its three cells as they stand there/);
    assert.match(report, /the moves among these that are worth a playbook/);
    // The main agent goes by the last line it reads, so nothing may follow it.
    assert.match(report.trimEnd(), /then ask with your choice tool which ones to save\."$/);
    assert.match(read("plugin/agents/writer.md"), /each with its three cells on a line of its own/);

    assert.match(bar, /`metric` is a result of this tactic, never overall site traffic; without one, leave it out/);
    assert.match(bar, /\*\*Metric:\*\* `Not measured` \| .*no `metric` \|/);
    for (const text of [read("plugin/skills/quietwinners-playbook/references/reviewer-brief.md"), PLAYBOOK_REVIEW_CHECKLIST.method.join(" ")])
      assert.match(text, /A case without a result of this move goes without a `?metric`?, never `?Not measured`?\./);
  });

  test("encodes source-URL quote matching, user chat language, and complete official rule conditions in checklist, agent, and skills", () => {
    // 1. Official rules condition completeness in checklist q5, rubric, and reviewer brief.
    const q5 = PLAYBOOK_REVIEW_CHECKLIST.questions.find((q) => q.question === "q5");
    assert.ok(q5);
    assert.match(q5.prompt, /official rules of platforms, card networks, or app stores/i);
    assert.match(q5.prompt, /price increases vs\. decreases/i);

    const skillMd = readFileSync(
      resolve(REPO_ROOT, "plugin/skills/quietwinners-playbook/SKILL.md"),
      "utf8",
    );
    const rubricMd = readFileSync(
      resolve(REPO_ROOT, "plugin/skills/quietwinners-playbook/references/playbook-rubric.md"),
      "utf8",
    );
    const reviewerBriefMd = readFileSync(
      resolve(REPO_ROOT, "plugin/skills/quietwinners-playbook/references/reviewer-brief.md"),
      "utf8",
    );
    const batchMd = readFileSync(
      resolve(REPO_ROOT, "plugin/skills/quietwinners-playbook/references/batch-intake.md"),
      "utf8",
    );
    const reviewerAgentMd = readFileSync(
      resolve(REPO_ROOT, "plugin/agents/playbook-reviewer.md"),
      "utf8",
    );

    // 2. Exact source page URL rule for quotes.
    assert.match(skillMd, /exact source page where that verbatim sentence appears/i);
    assert.match(rubricMd, /exact source page where that verbatim sentence actually appears/i);

    // 3. Reply in user's chat language (not just playbook fields).
    assert.match(skillMd, /every chat reply to the user.*in the language the user is using in this chat/i);
    assert.match(batchMd, /in the user's chat language/i);

    // 4. Official rules completeness & full-page read requirement in rubric & reviewer docs.
    assert.match(rubricMd, /official rules of platforms, card networks, or app stores/i);
    assert.match(reviewerBriefMd, /official rules of platforms, card networks, or app stores/i);
    assert.match(reviewerAgentMd, /official rules of platforms, card networks, or app stores/i);
    assert.match(reviewerAgentMd, /read every page of that source via `read_source` before answering `q5`/i);

    // 5. Generic subagent support (Antigravity/Codex) vs installed playbook-reviewer (Claude Code/Cursor).
    assert.match(reviewerBriefMd, /Clients with the installed `playbook-reviewer` subagent.*Claude Code, Cursor/i);
    assert.match(reviewerBriefMd, /Clients with generic subagents.*Antigravity/i);
    assert.match(reviewerBriefMd, /## Reviewer instructions/);
    assert.match(skillMd, /Clients with generic subagents|generic subagents.*Antigravity/i);

    // 6. Splitting rule (item #5) and same-source split linking rule in rubric & SKILL.md. Ways that cannot be
    // done at the same time are entries of their own, each linked to the other.
    for (const text of [rubricMd, skillMd]) assert.match(text, /cannot be done at the same time[^.]*`either_or`/i);
    assert.match(rubricMd, /would a builder adopt just one of them/i);
    assert.match(rubricMd, /can its effect be observed separately/i);
    assert.match(rubricMd, /guest checkout.*removing optional form fields.*showing total cost/i);
    assert.match(skillMd, /adopt just one of them.*effect can be observed separately/i);
    assert.match(skillMd, /entries split from the same source/i);

    // 7. Reviewer subagent is strictly restricted to verify_my_playbook only.
    const toolsLine = /^tools:\s*(.+)$/m.exec(reviewerAgentMd)?.[1] ?? "";
    assert.deepEqual(
      toolsLine.split(",").map((s) => s.trim()),
      [
        "mcp__plugin_quietwinners_quietwinners__verify_my_playbook",
        "mcp__quietwinners__verify_my_playbook",
      ],
    );

    // 8. Reviewer cross-checks every listed condition against applicability, steps, examples, and formulas,
    // and substitutes concrete cases (such as monthly and annual billing) into formulas in q4.
    const q4 = PLAYBOOK_REVIEW_CHECKLIST.questions.find((q) => q.question === "q4");
    assert.ok(q4);
    // 9. No claim reaches further than the cases (q1), and every case says who, what product and when (q2).
    const promptOf = (id) => PLAYBOOK_REVIEW_CHECKLIST.questions.find((q) => q.question === id).prompt;
    assert.match(promptOf("q1"), /reach further than the cases/i);
    assert.match(promptOf("q1"), /Does the summary name a company or a person\?/i);
    // The day an article came out is no year for a case, and advice nobody followed is no case.
    assert.match(promptOf("q2"), /subject the name alone.*when the time it happened, not the day the article came out.*An idea has no cases.*patch\.set_proof \[\]/i);
    assert.match(reviewerBriefMd, /`title` and `summary` that reach no further than the cases.*names no company or person \(`q1`\).*a `when`, written as `2021`, `2021-02` or, for something that ran across years, `2021-2022`, where the source says when it happened, never the day the article came out.*an `idea` has no cases and no `time_to_results`.*\(`q2`\)/i);
    // An official rule tells how, and nobody tried it: on a tactic it goes with the step it governs, the status goes
    // by the cases that are left, and what a platform counted is one of those. On a claim check the rule is the evidence.
    assert.match(promptOf("q2"), /On a tactic, is an official rule listed as a case, such as a platform's policy.*Nobody tried it there.*into the step it governs \(patch\.update_steps\).*with a link on its name.*patch\.set_proof, and set the status by those\..*Somebody who did the move stays a case, also when a company tells of its own product on its own pages, and so does what a platform counted.*On a claim_check a rule stays in proof/);
    assert.match(reviewerBriefMd, /take official rules out of the cases as part of `q2`.*nobody tried it there.*Somebody who did the move is one, also when a company tells of its own product on its own pages.*`patch\.update_steps`.*`\[the store's subscription rules\]\(R2\)`.*`patch\.set_proof`.*With none left it is an `idea`.*What a platform counted on its own customers is a case too.*On a `claim_check` an official rule is the evidence: leave it in `proof`/s);
    assert.match(rubricMd, /An official rule is no case on a `tactic`, and what a platform counted is one.*On a `claim_check` an official rule settles the belief/);
    assert.match(rubricMd, /\]\(#official-rules-reports-and-a-platforms-own-numbers\)/);
    assert.match(rubricMd, /\n### Official rules, reports, and a platform's own numbers\n[\s\S]*Somebody did it: a case.*[\s\S]*It tells others how: an official rule, and no case[\s\S]*Somebody counted it: a case/);
    // The status goes where the evidence points, up as well as down: told only when to lower it, a reviewer never raised one
    assert.match(promptOf("q3"), /which number in the entry did this move itself bring about\? Set patch\.knowledge_status by the answer, up as well as down: proven with such a number .*has_cases with none but a real site doing it, idea with neither\. Up: .* Down: /);
    assert.match(reviewerBriefMd, /on a tactic, which number this move itself brought about: set `patch\.knowledge_status` by it, up or down: `proven` with one, `has_cases` with none but a real site doing it, else `idea`/);
    const statusText = readFileSync(resolve(REPO_ROOT, "tools/text/verify_my_playbook.md"), "utf8");
    assert.match(statusText, /The status the evidence bears out, higher or lower than the one saved\./);
    // An official rule holds no number, and still settles a belief: a reviewer looking for one leaves that status alone.
    assert.match(promptOf("q3"), /A claim_check needs no number: it is proven when a test or an official rule settles the belief\./);
    for (const text of [reviewerBriefMd, statusText]) assert.match(text, /`claim_check` is `proven` when a test or an official rule settles the belief/);
    // The quote behind a fix goes inside the check it backs: every place that asks for it says so.
    assert.match(PLAYBOOK_REVIEW_CHECKLIST.method.join(" "), /source_evidence \[\{ ref, text \}\] inside that same check, next to its note/);
    for (const text of [reviewerBriefMd, reviewerAgentMd]) assert.match(text, /It goes inside that check, never beside `checks` or in `patch`: `\{ "question": "q2", "verdict": "fixed"[^`]*"source_evidence": \[\{ "ref"/);
    // First-party data is the user's own and unpublished. A founder writing about their own app is an author, and a review
    // that took the two for one would let a single author settle a belief.
    assert.match(rubricMd, /`first_party_internal` is only the user's own unpublished data.*nothing that stands on a public page: a founder's post .* is an `author_claim`, or a `controlled_test` when it reports one\./);
    for (const text of [reviewerBriefMd, reviewerAgentMd]) assert.match(text, /Leave the `origin` of a source as it is unless it is plainly wrong.*never `first_party_internal`, which is the user's own unpublished data\./);
    // A report goes by the name of whoever published it, and what ran across years has both of them.
    for (const text of [promptOf("q2"), reviewerBriefMd]) assert.match(text, /the name alone \(for a report, a survey or a platform's own numbers, whoever published it/);
    const fieldOf = (name) => rubricMd.split("\n").find((line) => line.startsWith(`| \`proof[].${name}\` |`)) ?? "";
    assert.match(fieldOf("subject"), /for a report, whoever published it/);
    assert.match(rubricMd, /A case named `Example Billing subscription app report`.*\*\*Case:\*\* `Example Billing`/);
    assert.match(fieldOf("when"), /`2021`, `2021-02`.* `2021-2022` when it ran across years/);
    assert.match(rubricMd, /`when` the time the numbers cover, not the day the report came out/);
    assert.doesNotMatch(fieldOf("product"), /when `subject` is a study or a platform/);
    assert.match(rubricMd, /Write `caution` only for an official rule the step has to follow/);
    // A reviewer has the brief or the checklist, and neither the rubric nor more than a line on each parameter
    for (const text of [PLAYBOOK_REVIEW_CHECKLIST.method.join(" "), reviewerBriefMd, reviewerAgentMd]) {
      assert.match(text, /A step's `?caution`? is only an official rule the step has to follow, linked to its source, a trap the source names, or a mistake that causes real loss, and its numbers come from a platform rule or a quote in `?proof`?/);
      for (const origin of [/`?official_doc`? is a platform's own rules or docs/, /`?observed_external`? something seen live or measured from outside/, /`?synthesis`? deduced from several sources/]) assert.match(text, origin);
    }
    for (const text of [promptOf("q2"), reviewerBriefMd]) {
      assert.match(text, /in a few words such as `?ski tracking app, subscription`?, or `?billing service for subscription apps`? for whoever published a report/);
      assert.match(text, /for a report, the time its numbers cover/);
    }
    // However old the source, the question is whether a builder can still do it (q5).
    assert.match(promptOf("q5"), /Can a builder still do this today, however old the source\?/i);
    assert.match(reviewerBriefMd, /whether a builder can still do this today, however old the source/i);
    assert.match(rubricMd, /age alone is no reason to skip/i);
    // The sentence readers see next to the status is read against the cases too (q2), and written when there is none.
    assert.match(promptOf("q2"), /Does basis, .* tell who tried it, on what product.*three or more cases as a whole.*Write it when the draft has none/i);
    assert.match(reviewerBriefMd, /`basis`, .*tells who tried it, on what product.*three or more cases as a whole.*write it when the draft has none.*`patch\.set_basis` \(`q2`\)/i);
    assert.match(PLAYBOOK_REVIEW_CHECKLIST.method.join(" "), /filled in when the draft lacks them: a case's product, its site and when it happened.*and basis\./i);
    // The page takes the logo of a case from its site. A reviewer opens no website, so it goes by the source and by
    // the addresses its task gives, and leaves the rest out: a guess could show somebody else's logo.
    for (const text of [PLAYBOOK_REVIEW_CHECKLIST.method.join(" "), reviewerBriefMd, reviewerAgentMd]) {
      assert.match(text, /proof\[\]\.site`? is the website of exactly what `?subject`? names \(a product, a company or a platform\).*The site hosting the article is not theirs unless they wrote it/);
      // A company that is the case itself has its own; the one that makes an app does not lend it its logo.
      assert.match(text, /An app that has none goes without, even when the company that makes it has one.*Right: example-billing\.com for `?Example Billing`?, a company that is the case itself\. Wrong: example-studio\.com for `?Example Puzzle`?/);
      assert.match(text, /when the source gives the address, in the text, as the link on the name.* or by being their own page, or when your task does\. Otherwise leave it out/);
      assert.match(text, /guessed from the name may be somebody else's/);
    }
    assert.match(reviewerBriefMd, /Cases with no `site`.*the reviewer opens no website\. Include the subject's own website, not that of the company behind an app, once you have opened it/);
    assert.match(rubricMd, /an app that has none goes without, even when the company that makes it has one[\s\S]*\*\*Case website\*\*[^\n]*`example-studio\.com` for `Example Puzzle`[^\n]*`example-studio\.com` for a case on `Example Studio` itself/);
    assert.match(fieldOf("site"), /exactly what `subject` names.*Leave it out when you cannot tell/);
    assert.match(rubricMd, /\*\*Case website\*\*[^\n]*`example-focus\.com` for `Example Focus`, guessed from the name[^\n]*`example-ski\.com` for `Example Ski`, the link on its name/);
    // A source the server read only in part is checked like one it could not fetch, for the part that is missing.
    for (const text of [PLAYBOOK_REVIEW_CHECKLIST.method.join(" "), reviewerBriefMd, reviewerAgentMd])
      assert.match(text, /could not be fetched.*detail`? says the server read only the beginning, check what is missing against.*raw source excerpts.*say in the `?note`? what you could not read/);
    assert.match(readFileSync(resolve(REPO_ROOT, "tools/text/verify_my_playbook.md"), "utf8"), /Of a very long source the server reads only the beginning: `detail` says how much that was\./);
    // Which products a tactic suits is a judgment (q1): it stays though no source says it, unless it goes against
    // one, and gains what is plainly missing, but never a line for the sake of having one.
    assert.match(promptOf("q1"), /best_for and skip_if are a judgment, not evidence.*never take a point out or weaken it because no source says it.*go against the source or a case.*as something a product did.*plainly turns around.*Add it.*Take out a line that would fit any playbook or only turns best_for around, and add none/i);
    assert.doesNotMatch(promptOf("q1"), /the summary, or best_for reach/i);
    assert.match(reviewerBriefMd, /go over `best_for` and `skip_if` as part of `q1`.*never take a point out or weaken it because no source says it/i);
    assert.match(reviewerBriefMd, /take out a line that would fit any playbook.*never add one for the sake of having it/i);
    for (const text of [reviewerBriefMd, PLAYBOOK_REVIEW_CHECKLIST.method.join(" ")]) assert.match(text, /set_at_a_glance`? \(?(?:it )?replaces/i);
    assert.match(reviewerBriefMd, /Completing older entries.*you are the first to check them/i);
    assert.equal(PLAYBOOK_REVIEW_CHECKLIST.questions.length, 9);
    assert.match(q4.prompt, /formula or calculation/i);
    assert.match(q4.prompt, /monthly and annual/i);
    assert.match(q5.prompt, /cross-check every condition/i);
    assert.match(q5.prompt, /applicability.*every step.*every example.*formula/i);
    assert.match(PLAYBOOK_REVIEW_CHECKLIST.method[0], /cross-check each listed condition/i);
    assert.match(reviewerBriefMd, /cross-check it one by one against every actionable part/i);
    assert.match(reviewerBriefMd, /monthly AND annual/i);
    assert.match(reviewerAgentMd, /cross-check it one by one against every actionable part/i);
    assert.match(reviewerAgentMd, /monthly AND annual/i);

    // Every place that instructs the reviewer says how to answer, to edit single fields, and to start one reviewer per article.
    const method = PLAYBOOK_REVIEW_CHECKLIST.method.join(" ");
    for (const text of [method, reviewerBriefMd, reviewerAgentMd]) {
      assert.match(text, /submit_template/);
      assert.match(text, /update_proof/);
      assert.match(text, /update_steps/);
      assert.match(text, /comparison_table/);
    }
    // Patch keys and unreadable-page reasons named in those instructions are the ones the tool accepts.
    const { $defs } = JSON.parse(readFileSync(resolve(REPO_ROOT, "tools/shared.json"), "utf8"));
    const patchKeys = Object.keys($defs.playbook_evolution_patch.properties);
    for (const text of [method, reviewerBriefMd, reviewerAgentMd]) {
      const named = new Set(text.match(/\b(?:set|update|append)_[a-z_]+/g).filter((k) => !existsSync(resolve(REPO_ROOT, `tools/${k}.json`))));
      assert.ok(named.size >= 5, [...named].join(", "));
      for (const key of named) assert.ok(patchKeys.includes(key), `${key} is not a patch key`);
      for (const reason of $defs.playbook_review_unreadable_source.properties.reason.enum) {
        assert.match(text, new RegExp(`\\b${reason}\\b`));
      }
    }
    assert.match(reviewerBriefMd, /One reviewer per article/);
    assert.match(skillMd, /one fresh subagent per article/);

    // 9. Reply guidance focuses on results (linked titles) and answers plainly when asked.
    const phrasingFiles = [
      "tools/text/get_my_playbooks.md",
      "tools/text/hints.md",
      "tools/text/save_my_playbook.md",
      "tools/text/update_my_playbook.md",
      "tools/text/verify_my_playbook.md",
      "docs/tools.md",
      "plugin/skills/quietwinners-playbook/SKILL.md",
      "plugin/skills/quietwinners-playbook/references/reviewer-brief.md",
      "plugin/skills/quietwinners-playbook/references/editing-playbooks.md",
      "plugin/skills/quietwinners-playbook/references/batch-intake.md",
    ];
    const disallowedReplyPhrases = new RegExp(
      [
        "never mention verification",
        "without mentioning verification",
        "mentioning verification",
        "verification invisible",
        "verify silently",
        "verification silently",
      ].join("|"),
      "i",
    );
    // How to talk about it belongs to the skill; a tool description only says what the tool does.
    const plainAnswer = /if the user asks, say plainly that playbooks with a measured result are checked against their original source when they are saved, and that you can check any other one too/i;
    for (const relPath of phrasingFiles) {
      const content = readFileSync(resolve(REPO_ROOT, relPath), "utf8");
      assert.doesNotMatch(
        content,
        disallowedReplyPhrases,
        `${relPath} must keep reply guidance result-focused and plain when asked`,
      );
      assert.equal(plainAnswer.test(content), relPath.startsWith("plugin/skills/"), `${relPath}: the plain answer when the user asks`);
    }
  });

  test("a place where a first-time reader gets stuck is an error to fix, wherever the review is described", () => {
    const text = (path) => readFileSync(resolve(REPO_ROOT, path), "utf8");
    const [rubric, brief] = ["playbook-rubric", "reviewer-brief"].map((name) => text(`plugin/skills/quietwinners-playbook/references/${name}.md`));
    const method = PLAYBOOK_REVIEW_CHECKLIST.method.join(" ");
    const q8 = PLAYBOOK_REVIEW_CHECKLIST.questions.find((q) => q.question === "q8").prompt;
    // Told to skip polish, a reviewer left what nobody could follow. The two are told apart in one sentence.
    for (const said of [method, brief]) assert.match(said, /Fix only what would mislead a reader, cause wrong execution or leave a first-time reader stuck[^.]*optional polish/);
    // The first read comes before the source: whoever knows the source no longer sees what is missing.
    assert.match(PLAYBOOK_REVIEW_CHECKLIST.method[0], /^Before you open any source, read the draft once as q8 says\. Then do q5 first/);
    assert.match(brief, /Before you open a source, read each draft once as someone new to it and to this field[^.]*`q8`/);
    assert.match(q8, /^Where would someone who never saw the source, and may not work in this field, have to stop or take the draft the wrong way\?/);
    // What a reviewer adds with the source in mind is where the next reader gets stuck
    assert.match(q8, /read your own fixes that way before you submit: once you know the source, you no longer notice/);
    assert.match(brief, /\*\*Submit\*\*: first read your own fixes as you read the draft in step 3/);
    // What a fix may not touch, and where it stops
    assert.match(q8, /Numbers, conditions, qualifiers \(about, some, in one test\) and who said it stay as they are\. Bring in no action, time or reason that the source does not give, explain no word that every builder knows \(SEO, API\), and leave alone what reads clearly/);
    // Whoever writes the entry gets the same places named, with an example of each
    const example = (from, to) => `\`${from}\`[^\n]*\`${to}`;
    assert.match(rubric, new RegExp(`### Clear on the first read\n[\\s\\S]*${example("Start dunning within a day", "Start dunning \\(")}[\\s\\S]*${example("Sign-ups rose 3% to 5%", "Sign-ups rose from 3% to 5% of visitors")}`));
    assert.match(rubric, /\*\*Clear on the first read\*\*: Would someone from another field have to stop anywhere/);
    // Readers see why a link is there once it has a relation, and get no note between editors
    assert.match(text("tools/text/save_my_playbook.md"), /With a `relation`, readers see `why` under the title, so write it for them\./);
    const q6 = PLAYBOOK_REVIEW_CHECKLIST.questions.find((q) => q.question === "q6").prompt;
    for (const said of [rubric, brief, q6]) {
      assert.match(said, /write it for them, never as a note (?:to yourself )?such as `?Sibling tactic from the same article`?/i);
      assert.match(said, /on an `?either_or`? it says which products should pick that one|on an `?either_or`?, which products should pick that one/i);
      assert.match(said, /on an `?alternative`?,? how that way differs and when it is the better pick/i);
    }
  });
});
