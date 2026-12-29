// Unit tests for @quietwinners/core/playbook: vocab, validator, patches, YAML round-trip, and audit.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  FIRST_PLAYBOOK_VERSION_LABEL,
  PLAYBOOK_BUDGET_CONDITIONS,
  PLAYBOOK_CADENCE_CONDITIONS,
  PLAYBOOK_CHANGE_TYPES,
  PLAYBOOK_TAG_GROUPS,
  PLAYBOOK_TEAM_SIZE_CONDITIONS,
  PLAYBOOK_TIME_TO_RESULTS_CONDITIONS,
  alignPlaybookStepIds,
  applyPlaybookEvolutionPatch,
  auditPlaybooks,
  buildForkedPlaybookContent,
  derivePrivatePlaybookSummary,
  detectDuplicatePlaybook,
  ensurePlaybookStepIds,
  extractPlaybookContentMeta,
  findSameSourcePlaybooks,
  formatPlaybookVersionLabel,
  isPlaybookChangeType,
  mcpToolDefinition,
  mergePlaybookMyNotes,
  mergePlaybookStepNotes,
  nextPlaybookVersionLabel,
  normalizePlaybookSourceUrl,
  normalizePlaybookTagId,
  parsePlaybookVersionLabel,
  parsePlaybookYaml,
  parsePlaybookYamlWithError,
  parsePlaybookOfficialRelations,
  playbookDedupeSourceUrls,
  playbookLeadText,
  projectPlaybookContentFields,
  reconcileMyNotesStepIds,
  recordPlaybookHistory,
  renderPlaybookMarkdown,
  resolvePlaybookBudgetCondition,
  resolvePlaybookCadenceCondition,
  resolvePlaybookTagGroup,
  resolvePlaybookTeamSizeCondition,
  resolvePlaybookTimeToResultsCondition,
  rollbackChangeType,
  serializePlaybookDocumentMarkdown,
  stripCitationTags,
  unescapeLiteralNewlines,
  validateMyNotesStepIds,
  validateToolArguments,
  serializePlaybookYaml,
  serializeYamlObject,
  validatePlaybookContent,
  validatePlaybookMyNotes,
  playbookSizeProblem,
} from "../dist/browser.js";

function validActiveContent(overrides = {}) {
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
      best_for: "SaaS & utilities with clear math intent",
      skip_if: "Brand-new domain with zero backlinks",
    },
    basis: "Jamie Founder published the numbers of calcexample.com, a site of free calculators, in 2026.",
    why_it_works: [
      "Free single-purpose calculators rank for bottom-of-funnel queries and convert visitors directly because users finish the calculation and immediately want the fuller workflow.",
    ],
    why_it_works_quotes: [
      {
        ref: "R1",
        text: "Users finish the calculation and immediately want the full workflow.",
      },
    ],
    proof: [
      {
        subject: "calcexample.com",
        outcome: "positive",
        metric: "95k/mo organic",
        takeaway: "Observed 95k monthly visits with 78% organic search share across standalone calculators.",
        host: "calcexample.com",
        when: "2026 Q3",
        caveat: "Existing SaaS domain with 400 referring domains.",
        quotes: [
          {
            ref: "R1",
            text: "Our mortgage calculator brought in 120,000 visits/month with a 3.4% signup rate.",
          },
        ],
        verified_at: "2026-12-12",
        data_sources: ["live_traffic_lookup"],
      },
    ],
    how_to: {
      prerequisites: "Keyword list with >= 500 monthly searches and clear calculation intent.",
      steps: [
        {
          id: "s1",
          title: "Build interactive calculator page",
          detail: "Ship client-side calculator with instant output and shareable URL state.",
          caution: "Cloned calculators with no unique input or output get wiped in core updates.",
        },
        {
          id: "s2",
          title: "Attach contextual product CTA",
          detail: "Place an inline CTA beneath the calculated result rather than gating the tool.",
          examples: [
            {
              kind: "compare",
              label: "Result CTA placement",
              bad: "Sign up to see your calculation result.",
              good: "Your break-even point is 14 months. Export this breakdown to your workspace ->",
            },
          ],
        },
      ],
    },
    sources: [
      {
        ref: "R1",
        title: "How Free Calculators Drove 120k Monthly Visits",
        author: "Jamie Founder",
        publisher: "Indie Growth Notes",
        url: "https://example.com/posts/free-calculators?utm_source=twitter&ref=hn",
        origin: "first_party_internal",
        published_at: "2026-09",
        date_note: "Blog post shows month and year only.",
        verified_at: "2026-12-12",
        note: "Author already had an existing SaaS domain with 400 referring domains.",
      },
    ],
    related: [{ id: "pb_programmatic_seo", why: "Related official pSEO playbook." }],
    history: [{ at: "2026-12-12", action: "NEW", summary: "Distilled from founder case study." }],
    ...overrides,
  };
}

describe("@quietwinners/core/playbook engine", () => {
  test("validates complete active tactic, open-set tags, 4 conditions, optional flow/comparison_table, and slimmed applies_to", () => {
    assert.equal(PLAYBOOK_TAG_GROUPS.length, 8);
    assert.equal(PLAYBOOK_BUDGET_CONDITIONS.length, 3);
    assert.equal(PLAYBOOK_CADENCE_CONDITIONS.length, 4);
    assert.equal(PLAYBOOK_TEAM_SIZE_CONDITIONS.length, 3);
    assert.equal(PLAYBOOK_TIME_TO_RESULTS_CONDITIONS.length, 3);
    assert.equal(resolvePlaybookTagGroup("research").ok && resolvePlaybookTagGroup("research").value, "research");
    assert.equal(resolvePlaybookBudgetCondition("bootstrapped").ok && resolvePlaybookBudgetCondition("bootstrapped").value, "zero_budget");
    assert.equal(resolvePlaybookCadenceCondition("one-off").ok && resolvePlaybookCadenceCondition("one-off").value, "one_off");
    assert.equal(resolvePlaybookTeamSizeCondition("indie").ok && resolvePlaybookTeamSizeCondition("indie").value, "solo");
    assert.equal(resolvePlaybookTimeToResultsCondition("long-term").ok && resolvePlaybookTimeToResultsCondition("long-term").value, "long_term");
    assert.equal(normalizePlaybookTagId("Programmatic-SEO"), "programmatic_seo");

    const raw = validActiveContent({
      tags: ["Free-Tools", "programmatic_seo"],
      conditions: {
        budget: "bootstrapped",
        cadence: "one-off",
        team_size: "indie",
        time_to_results: "medium_term",
      },
      flow: [
        { label: "Search query", sub: "Task intent" },
        { label: "Free calculator", sub: "Zero-auth run" },
        { label: "Result CTA", sub: "Contextual upsell" },
      ],
      comparison_table: {
        caption: "Conversion by entry format",
        columns: ["Format", "Friction", "CTA CTR"],
        rows: [
          { cells: ["Static blog post", "Low", "0.5%"] },
          { cells: ["Free calculator", "None", "2.8%"] },
        ],
        quotes: [{ ref: "R1", text: "Calculators averaged 2.8% CTR versus 0.5% on static blog posts." }],
      },
    });
    const res = validatePlaybookContent(raw, {
      title: "Free Calculators for Organic Acquisition",
      summary: "Rank free interactive calculators on BOFU queries.",
      applies_to: {
        markets: ["us"],
        languages: ["en"],
      },
    });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(res.content.tags, ["free_tools", "programmatic_seo"]);
    assert.deepEqual(res.content.conditions, {
      budget: "zero_budget",
      cadence: "one_off",
      team_size: "solo",
      time_to_results: "mid_term",
    });
    assert.equal(res.content.flow?.length, 3);
    assert.equal(res.content.comparison_table?.rows.length, 2);
    assert.match(
      renderPlaybookMarkdown("Free calculators", "", res.content),
      /## Conversion by entry format\n\n\| Format \| Friction \| CTA CTR \|/,
    );
    // Cautions and examples stay with their step.
    assert.match(res.content.how_to.steps[0].caution, /core updates/);
    assert.equal(res.content.how_to.steps[1].examples?.[0].kind, "compare");
    assert.deepEqual(res.applies_to?.markets, ["US"]);
    assert.deepEqual(res.applies_to?.languages, ["en"]);
    assert.ok(res.normalizations.length >= 4);

    // Optional why_it_works, skip_if, and examples on an active tactic pass cleanly.
    const slimActive = validActiveContent({
      at_a_glance: { best_for: "Utilities with clear math intent" },
      why_it_works: [],
      why_it_works_quotes: undefined,
      how_to: {
        steps: [{ title: "Build interactive calculator page", detail: "Ship instant calculation." }],
      },
    });
    const slimRes = validatePlaybookContent(slimActive, { title: "Slim Active Tactic" });
    assert.equal(slimRes.ok, true, JSON.stringify(slimRes.issues));

    // A public idea takes a source readers can open. It need not be quoted, and notes next to it are no orphan.
    const publicIdea = {
      entry_kind: "tactic",
      knowledge_status: "idea",
      tags: ["programmatic_seo"],
      at_a_glance: { best_for: "Converters and calculators" },
      basis: "Ann Author argues for it on Example Blog.",
      why_it_works: ["Shared browser-side engines keep per-page hosting near zero."],
      proof: [],
      how_to: { steps: [{ title: "List exact tasks" }] },
      sources: [
        {
          ref: "R2",
          title: "Run the calculator in the browser",
          author: "Ann Author",
          publisher: "Example Blog",
          url: "https://blog.example/calculators",
          origin: "author_claim",
          published_at: "2026-06-01",
          verified_at: "2026-12-20",
        },
        {
          ref: "R1",
          title: "Internal research notes",
          author: "Editorial Team",
          publisher: "Internal Notes",
          url: null,
          locator: "Research notes",
          origin: "synthesis",
          published_at: null,
          date_note: "Ongoing synthesis",
          verified_at: "2026-12-20",
        },
      ],
      related: [],
      history: [{ at: "2026-12-20", action: "NEW", summary: "Draft created." }],
    };
    const publicIdeaRes = validatePlaybookContent(publicIdea, { title: "Public idea", scope: "public" });
    assert.equal(publicIdeaRes.ok, true, JSON.stringify(publicIdeaRes.issues));
    assert.deepEqual(publicIdeaRes.quality_report.warnings, []);
  });

  test("rejects dangling [R#] refs, orphan sources, missing date_note/locator, and secrets", () => {
    const fakeSecret = ["sk", "live", "1234567890abcdefghij"].join("-");
    const bad = validActiveContent({
      why_it_works: [`Cites nonexistent source [R9] and leaks ${fakeSecret}.`],
      why_it_works_quotes: [{ ref: "R9", text: "Quote from nonexistent ref." }],
      proof: [],
      how_to: {
        steps: [{ title: "Step", detail: "Do work." }],
      },
      sources: [
        {
          ref: "R1",
          title: "Unreferenced Source",
          author: "Someone",
          publisher: "Internal",
          url: null,
          origin: "author_claim",
          published_at: null,
          verified_at: "2026-12-12",
        },
      ],
    });
    const res = validatePlaybookContent(bad, { title: "Bad Tactic" });
    assert.equal(res.ok, false);
    const codes = new Set(res.issues.filter((i) => i.severity === "error").map((i) => i.code));
    assert.ok(codes.has("DANGLING_REFERENCE"), `expected DANGLING_REFERENCE, got ${[...codes]}`);
    assert.ok(codes.has("ORPHAN_SOURCE"), `expected ORPHAN_SOURCE, got ${[...codes]}`);
    assert.ok(codes.has("SECRET_DETECTED"), `expected SECRET_DETECTED, got ${[...codes]}`);
    assert.ok(codes.has("MISSING_LOCATOR"), `expected MISSING_LOCATOR, got ${[...codes]}`);
    assert.ok(codes.has("MISSING_DATE_NOTE"), `expected MISSING_DATE_NOTE, got ${[...codes]}`);
  });

  test("keeps quality_report to warnings only with no inference ratio warnings or counters", () => {
    const content = validActiveContent({
      how_to: {
        steps: [
          { title: "Check the domain", detail: "Needs a domain.", caution: "May take months." },
        ],
      },
    });
    const res = validatePlaybookContent(content, { title: "No Inference Ratio Warning" });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(Object.keys(res.quality_report), ["warnings"]);
    assert.equal(res.quality_report.warnings.length, 0);
  });

  test("lets a private case be as rough as an idea, and asks a public one for all its parts", () => {
    const at = { title: "Play first", summary: "Let visitors play first.", todayIso: "2026-12-24" };
    const codes = (content, scope) =>
      validatePlaybookContent(content, { ...at, scope })
        .issues.filter((i) => i.severity === "error")
        .map((i) => `${i.code} ${i.path}`);
    const whole = (knowledge_status) => validActiveContent({ knowledge_status });
    const rough = (knowledge_status) => ({
      entry_kind: "tactic",
      knowledge_status,
      proof: [{ subject: "Example Puzzle", outcome: "reference", takeaway: "Lets visitors play first." }],
    });
    assert.deepEqual(codes(rough("idea"), "private"), []);
    assert.deepEqual(codes(rough("has_cases"), "private"), []);
    const missing = [
      "REQUIRED_FIELD content.tags",
      "INCOMPLETE_PLAYBOOK content.at_a_glance",
      "INCOMPLETE_PLAYBOOK content.how_to.steps",
      "MISSING_QUOTES content.proof[0].quotes",
      "INCOMPLETE_PLAYBOOK content.proof",
    ];
    assert.deepEqual(codes(rough("proven"), "private"), missing);
    assert.deepEqual(
      codes(rough("has_cases"), "public").filter((code) => !/sources|history/.test(code)),
      missing,
    );
    for (const status of ["has_cases", "proven"]) assert.deepEqual(codes(whole(status), "public"), [], status);
    // A source that nothing cites is a mistake in public and a leftover in private.
    const spare = { ...whole("has_cases").sources[0], ref: "R9", url: "https://example.com/spare" };
    const withSpare = { ...whole("has_cases"), sources: [...whole("has_cases").sources, spare] };
    assert.ok(codes(withSpare, "public").some((code) => code.startsWith("ORPHAN_SOURCE")));
    assert.equal(validatePlaybookContent(withSpare, { ...at, scope: "private" }).quality_report.warnings.length, 0);
  });

  test("files has_cases without a case as an idea, in private only", () => {
    const at = { title: "Play first", summary: "Let visitors play first.", todayIso: "2026-12-24" };
    const bare = { entry_kind: "tactic", knowledge_status: "has_cases", notes: "Someone must do this." };
    const filed = validatePlaybookContent(bare, { ...at, scope: "private" });
    assert.equal(filed.content.knowledge_status, "idea");
    assert.deepEqual(filed.normalizations, [{ field: "content.knowledge_status", from: "has_cases", to: "idea" }]);
    // A run of the user's own, or the table a claim check rests on, is something to show.
    const kept = [
      validatePlaybookContent(bare, { ...at, scope: "private", hasOwnRunEvidence: true }),
      validatePlaybookContent(
        { ...bare, entry_kind: "claim_check", comparison_table: { columns: ["Page", "Sign-ups"], rows: [{ cells: ["A", "94"] }, { cells: ["B", "96"] }] } },
        { ...at, scope: "private" },
      ),
    ];
    assert.deepEqual(kept.map((res) => res.content.knowledge_status), ["has_cases", "has_cases"]);
    // The other way round is left alone: an entry never claims more than it was given.
    const modest = validatePlaybookContent(validActiveContent({ knowledge_status: "idea" }), { ...at, scope: "private" });
    assert.deepEqual([modest.content.knowledge_status, modest.normalizations], ["idea", []]);
    assert.equal(validatePlaybookContent(bare, { ...at, scope: "public" }).content.knowledge_status, "has_cases");
  });

  test("names a tag the catalog lacks, and lets it be", () => {
    const tagCatalog = [
      { id: "paywall", aliases: ["pay wall"] },
      { id: "free_trial" },
      { id: "trials", merged_into_id: "free_trial" },
    ];
    const check = (tags, options) => validatePlaybookContent(validActiveContent({ tags }), { title: "Calculator pages", scope: "private", ...options });
    const said = (res) => res.issues.filter((issue) => issue.code === "UNKNOWN_TAG");
    const res = check(["Pay Wall", "trials", "pay-walls"], { tagCatalog });
    assert.deepEqual([res.ok, res.content.tags], [true, ["paywall", "free_trial", "pay_walls"]]);
    assert.deepEqual(said(res).map((issue) => `${issue.severity} ${issue.path}`), ["warning content.tags[2]"], "an alias or a merged tag is the catalog's own");
    assert.match(said(res)[0].message, /^"pay_walls" is not in the tag catalog/);
    assert.ok(res.quality_report.warnings.some((issue) => issue.code === "UNKNOWN_TAG"));
    assert.deepEqual(said(check(["pay-walls"])), [], "without a catalog there is nothing to compare with");
    assert.deepEqual(said(check(["pay-walls"], { tagCatalog, scope: "public" })), [], "publishing has its own word on new tags");
  });

  test("allows quick ideas while requiring complete fields for proven and superseded", () => {
    const draft = {
      entry_kind: "tactic",
      knowledge_status: "idea",
      tags: ["content_marketing"],
      why_it_works: ["Short rough capture idea."],
      proof: [],
      how_to: { steps: [] },
      sources: [
        {
          ref: "R1",
          title: "Quick Bookmark Post",
          author: "Founder",
          publisher: "Blog",
          url: "https://example.com/quick-post",
          origin: "author_claim",
          published_at: "2026-12-01",
          verified_at: "2026-12-12",
        },
      ],
      related: [],
      history: [{ at: "2026-12-12", action: "NEW", summary: "Quick capture." }],
      notes: "Raw bookmark link for later deep distill.",
    };
    const draftRes = validatePlaybookContent(draft, { title: "Quick Draft", scope: "private" });
    assert.equal(draftRes.ok, true, JSON.stringify(draftRes.issues));

    const activeMissing = { ...draft, knowledge_status: "proven" };
    const activeRes = validatePlaybookContent(activeMissing, { title: "Incomplete Active", scope: "private" });
    assert.equal(activeRes.ok, false);
    assert.ok(activeRes.issues.some((i) => i.path === "content.at_a_glance"));
    assert.ok(activeRes.issues.some((i) => i.path === "content.how_to.steps"));
    assert.ok(activeRes.issues.some((i) => i.path === "content.proof"));

    const supersededMissing = validActiveContent({ knowledge_status: "superseded" });
    assert.equal(validatePlaybookContent(supersededMissing, { title: "Missing Tombstone" }).ok, false);
  });

  test("records who disagrees next to any status, and has no status for it", () => {
    const words = { by: "Ben Cole", says: "They rank nowhere on a new domain." };
    const quotes = [{ ref: "R1", text: "Users finish the calculation and immediately want the full workflow." }];
    const check = (knowledge_status, objection, scope = "private") =>
      validatePlaybookContent(validActiveContent({ knowledge_status, objections: [objection] }), {
        title: "Ship standalone calculators",
        summary: "Build free calculators that rank for task searches.",
        scope,
        todayIso: "2026-12-18",
      });
    for (const knowledge_status of ["idea", "has_cases", "proven"]) {
      const kept = check(knowledge_status, { ...words, quotes }, "public");
      assert.equal(kept.ok, true, JSON.stringify(kept.issues));
      assert.deepEqual([kept.content.knowledge_status, kept.content.objections.length], [knowledge_status, 1]);
    }
    // Once an entry is written out in full, whoever disagrees is quoted.
    assert.equal(check("has_cases", words).ok, true);
    assert.deepEqual(
      check("proven", words).issues.map((i) => `${i.code} ${i.path}`),
      ["MISSING_QUOTES content.objections[0].quotes"],
    );
    const unknown = check("contested", { ...words, quotes });
    assert.ok(unknown.issues.some((i) => i.code === "INVALID_ENUM" && i.path === "content.knowledge_status"));
  });

  test("blocks duplicates only on high title similarity while returning non-blocking same-source matches", () => {
    assert.equal(
      normalizePlaybookSourceUrl("https://www.Example.com/posts/free-calculators/?utm_source=x&fbclid=1#top"),
      "https://example.com/posts/free-calculators",
    );
    const existing = [
      {
        id: "local_pb_free-calculators",
        title: "Free Calculators for Organic SEO Acquisition",
        source_urls: ["https://example.com/posts/free-calculators"],
      },
    ];
    // Same source URL with a distinct title does NOT block creation.
    const sameUrlDifferentTitle = detectDuplicatePlaybook(
      {
        title: "Embed Interactive Pricing Comparison Tables",
        source_urls: ["https://www.example.com/posts/free-calculators?utm_medium=social"],
      },
      existing,
    );
    assert.equal(sameUrlDifferentTitle, null);

    // Same source matches are returned as a non-blocking notice list.
    const sameSource = findSameSourcePlaybooks(
      { source_urls: ["https://www.example.com/posts/free-calculators?utm_medium=social"] },
      existing,
    );
    assert.equal(sameSource.length, 1);
    assert.equal(sameSource[0].private_playbook_id, "local_pb_free-calculators");
    assert.equal(sameSource[0].matched_url, "https://example.com/posts/free-calculators");

    // Only the same title counts, ignoring letter case and extra spaces.
    const titleDup = detectDuplicatePlaybook(
      {
        title: "  free calculators for  organic SEO acquisition ",
        source_urls: ["https://other.com/post"],
      },
      existing,
    );
    assert.equal(titleDup?.existing_playbook_id, "local_pb_free-calculators");
    assert.equal(titleDup.matched_url, null);
    assert.equal(
      detectDuplicatePlaybook({ title: existing[0].title, source_urls: ["https://example.com/posts/free-calculators#top"] }, existing)?.matched_url,
      "https://example.com/posts/free-calculators",
    );
    assert.equal(detectDuplicatePlaybook({ title: existing[0].title, source_urls: [] }, [{ ...existing[0], archived: true }]), null);
    assert.equal(detectDuplicatePlaybook({ title: "   ", source_urls: [] }, [{ ...existing[0], title: " " }]), null);

    // Close wording never blocks: the words may match while the advice is the opposite, or the other way round.
    for (const [title, other] of [
      ["Free Calculators for Organic Acquisition SEO", existing[0].title],
      ["Email trial users two days before their first charge", "Email trial users two days after their first charge"],
      ["Remove the free trial from monthly plans", "Drop free trials on the monthly plan"],
    ]) {
      assert.equal(detectDuplicatePlaybook({ title, source_urls: [] }, [{ id: "p", title: other, source_urls: [] }]), null, title);
    }
  });

  test("applies REINFORCE, REFINE, SUPERSEDE evolution patches and builds official-to-private forks", () => {
    const base = validActiveContent();

    const reinforced = applyPlaybookEvolutionPatch(
      base,
      {
        append_sources: [
          {
            ref: "R2",
            title: "Second Case Study",
            author: "Taylor",
            publisher: "Second Blog",
            url: "https://second.example.com/calc",
            origin: "first_party_internal",
            published_at: "2026-11-15",
            verified_at: "2026-12-12",
          },
        ],
        append_why_it_works: ["Confirmed across a second SaaS niche."],
        set_why_it_works_quotes: [
          { ref: "R1", text: "Users finish the calculation and immediately want the full workflow." },
          { ref: "R2", text: "Replicated 2.9% conversion from calculator pages." },
        ],
      },
      { action: "REINFORCE", changeReason: "Added second corroborating case study", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(reinforced.ok, true);
    if (reinforced.ok) {
      assert.equal(reinforced.content.sources.length, 2);
      assert.equal(reinforced.content.history.length, 2);
      const check = validatePlaybookContent(reinforced.content, { title: "Reinforced" });
      assert.equal(check.ok, true, JSON.stringify(check.issues));
    }

    // Duplicate ref is rejected.
    const dupRef = applyPlaybookEvolutionPatch(
      base,
      { append_sources: [base.sources[0]] },
      { action: "REINFORCE", changeReason: "Duplicate ref test", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(dupRef.ok, false);

    // Whoever disagrees joins the entry, and its status stays what the evidence shows.
    const disputed = applyPlaybookEvolutionPatch(
      base,
      { append_objections: [{ by: "Ben Cole", says: "A new domain ranks for none of these searches." }] },
      { action: "REFINE", changeReason: "Ben Cole argues against it", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(disputed.ok, true);
    if (disputed.ok) {
      assert.equal(disputed.content.knowledge_status, "proven");
      assert.equal(disputed.content.objections.length, 1);
    }

    // SUPERSEDE auto-fills tombstone from changeReason.
    const superseded = applyPlaybookEvolutionPatch(
      base,
      {},
      { action: "SUPERSEDE", changeReason: "Replaced by interactive AI widget strategy", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(superseded.ok, true);
    if (superseded.ok) {
      assert.equal(superseded.content.knowledge_status, "superseded");
      assert.equal(superseded.content.superseded?.at, "2026-12-13");
    }

    // Fork adds related back-link and history entry.
    const forked = buildForkedPlaybookContent("pb_free_tools", base, "2026-12-13T01:00:00Z");
    assert.ok(forked.related.some((r) => r.id === "pb_free_tools"));
    assert.equal(forked.history[forked.history.length - 1]?.action, "NEW");
    assert.equal(forked.history.at(-1).summary, "Forked from official playbook pb_free_tools.");

    // The reason behind the fork is what the history line says when there is one; blank counts as none.
    const reasoned = buildForkedPlaybookContent("pb_free_tools", base, "2026-12-13", 2, "  Added my own ad set split  ");
    assert.deepEqual(reasoned.history.at(-1), { at: "2026-12-13", action: "NEW", summary: "Added my own ad set split" });
    assert.equal(buildForkedPlaybookContent("pb_free_tools", base, "2026-12-13", 2, "  ").history.at(-1).summary, "Forked from official playbook pb_free_tools.");
  });

  test("round-trips structured YAML and Markdown frontmatter losslessly and renders readable Markdown", () => {
    const content = validActiveContent({
      notes: "Line 1: with colon\nLine 2: - leading dash & \"quotes\"",
    });
    const doc = {
      private_playbook_id: "local_pb_free-calculators",
      title: "Free Calculators: BOFU SEO",
      summary: "Build interactive calculators for high-intent queries.",
      custom_tags: ["bofu", "tools"],
      base_version: 2,
      archived: false,
      updated_at: "2026-12-12T10:00:00.000Z",
      applies_to: { markets: ["US"], languages: ["en"] },
      content,
    };

    const yaml = serializePlaybookYaml(doc);
    const parsed = parsePlaybookYaml(yaml);
    assert.ok(parsed);
    assert.equal(parsed.private_playbook_id, doc.private_playbook_id);
    assert.equal(parsed.title, doc.title);
    assert.equal(parsed.base_version, 2);
    assert.deepEqual(parsed.content, doc.content);

    const mdDoc = serializePlaybookDocumentMarkdown(doc);
    assert.match(mdDoc, /^---\n/);
    assert.match(mdDoc, /> \*\*Tags:\*\* free_tools, programmatic_seo/);
    assert.match(mdDoc, /## Why it works/);
    // Cautions and examples read inside their step, not in sections of their own.
    assert.match(mdDoc, /## Steps\n\n\*\*Prerequisites:\*\* [^\n]+\n\n1\. \*\*Build interactive calculator page\*\*[^\n]+\n   - Note: Cloned calculators/);
    assert.match(mdDoc, /\n2\. [^\n]+\n   - Result CTA placement\n     - Better: [^\n]+\n     - Avoid: /);
    assert.match(mdDoc, /## Sources/);

    const renderedOnly = renderPlaybookMarkdown(doc.title, doc.summary, content);
    assert.match(renderedOnly, /# Free Calculators: BOFU SEO/);

    const meta = extractPlaybookContentMeta(content);
    assert.deepEqual(meta.tags, ["free_tools", "programmatic_seo"]);
    assert.equal(meta.conditions.budget, "zero_budget");
    assert.deepEqual(meta.source_urls, ["https://example.com/posts/free-calculators"]);
  });

  test("audits playbooks for stale, superseded, and validation issues and projects fields", () => {
    const active = validActiveContent();
    const stale = validActiveContent({
      sources: [
        {
          ...active.sources[0],
          verified_at: "2025-01-01",
        },
      ],
      proof: [
        {
          ...active.proof[0],
          verified_at: "2025-01-01",
        },
      ],
    });
    const report = auditPlaybooks(
      [
        {
          id: "local_pb_fresh",
          title: "Fresh",
          summary: "Fresh tactic",
          archived: false,
          updatedAt: "2026-12-10T00:00:00Z",
          content: active,
        },
        {
          id: "local_pb_stale",
          title: "Stale",
          summary: "Old tactic",
          archived: false,
          updatedAt: "2025-01-10T00:00:00Z",
          content: stale,
        },
      ],
      { nowIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(report.ok, true, JSON.stringify(report.issues));
    assert.equal(report.total_playbooks, 2);
    assert.equal(report.proven_count, 2);
    assert.deepEqual(report.stale_ids, ["local_pb_stale"]);

    // One record stored without `proof` and `sources` is reported; it does not abort the audit for the rest.
    const { proof: _proof, sources: _sources, ...incomplete } = active;
    const mixed = auditPlaybooks(
      [
        {
          id: "local_pb_incomplete",
          title: "Incomplete",
          summary: "Stored before proof was recorded",
          archived: false,
          updatedAt: "2026-12-10T00:00:00Z",
          content: incomplete,
        },
        {
          id: "local_pb_fresh",
          title: "Fresh",
          summary: "Fresh tactic",
          archived: false,
          updatedAt: "2026-12-10T00:00:00Z",
          content: active,
        },
      ],
      { nowIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(mixed.total_playbooks, 2);
    assert.equal(mixed.ok, false);
    assert.deepEqual([...new Set(mixed.issues.map((i) => i.playbook_id))], ["local_pb_incomplete"]);

    const projected = projectPlaybookContentFields(active, ["why_it_works", "proof"]);
    assert.equal(projected.why_it_works.length, 1);
    assert.equal(projected.proof.length, 1);
    assert.equal(projected.how_to.steps.length, 0);
    assert.equal(projected.sources.length, 0);
  });

  test("regression coverage for Stripe/GitHub secrets, CJK title dedup, YAML edge cases, fork missing arrays, and strict validator", () => {
    // 1. Stripe sk_live_ / rk_live_ and GitHub fine-grained PATs detected.
    const stripeKey = ["sk", "live", "1234567890abcdef1234"].join("_");
    const restrictedKey = ["rk", "live", "1234567890abcdef1234"].join("_");
    const ghPat = ["github", "pat", "1234567890abcdefghij123"].join("_");
    for (const secret of [stripeKey, restrictedKey, ghPat]) {
      const check = validatePlaybookContent(validActiveContent({ notes: `Token: ${secret}` }), { title: "Secret Test" });
      assert.equal(check.ok, false, `Expected secret rejected`);
      assert.ok(check.issues.some((i) => i.code === "SECRET_DETECTED"));
    }

    // 2. Bilingual CJK title dedup: unrelated Chinese titles sharing "SEO" are NOT duplicates; near-identical pure-CJK ARE duplicates.
    const cjkExisting = [
      {
        id: "local_pb_cjk-1",
        title: "\u514d\u8d39\u5de5\u5177\u7ad9 SEO \u83b7\u5ba2\u6253\u6cd5",
        source_urls: ["https://a.example.com/1"],
      },
      {
        id: "local_pb_cjk-2",
        title: "\u514d\u8d39\u8ba1\u7b97\u5668\u83b7\u5ba2\u6253\u6cd5",
        source_urls: ["https://a.example.com/2"],
      },
    ];
    assert.equal(
      detectDuplicatePlaybook(
        {
          title: "\u5173\u4e8e SEO \u5b9a\u4ef7\u9875\u6539\u7248\u590d\u76d8",
          source_urls: ["https://b.example.com/1"],
        },
        cjkExisting,
      ),
      null,
    );
    // The same Chinese title blocks; one with two more characters does not.
    const cjkDup = detectDuplicatePlaybook({ title: cjkExisting[1].title, source_urls: ["https://b.example.com/2"] }, cjkExisting);
    assert.equal(cjkDup?.existing_playbook_id, "local_pb_cjk-2");
    assert.equal(
      detectDuplicatePlaybook({ title: `${cjkExisting[1].title}\u6307\u5357`, source_urls: ["https://b.example.com/2"] }, cjkExisting),
      null,
    );

    // 3. YAML edge cases: @handle quoting, [R1]...[R1] strings, block scalar # headings and blank lines.
    const edgeContent = validActiveContent({
      why_it_works: ["[R1] Leading citation with trailing citation [R1]"],
      sources: [
        {
          ...validActiveContent().sources[0],
          author: "@indiebuilder",
        },
      ],
    });
    const edgeYaml = serializePlaybookYaml({
      title: "YAML Edge",
      summary: "Edge test",
      tags: ["edge"],
      content: edgeContent,
    });
    assert.ok(edgeYaml.includes('"@indiebuilder"'), "Leading @ must be quoted for YAML 1.2 safety");
    const parsedEdge = parsePlaybookYaml(edgeYaml);
    assert.equal(parsedEdge.content.sources[0].author, "@indiebuilder");
    assert.equal(parsedEdge.content.why_it_works[0], "[R1] Leading citation with trailing citation [R1]");

    const handYaml = [
      "title: Hand Block",
      "notes: |",
      "  # Markdown heading inside block",
      "",
      "  Second paragraph.",
      "items:",
      "  - [R1] Unquoted inline citation [R1]",
    ].join("\n");
    const parsedHand = parsePlaybookYaml(handYaml);
    assert.equal(parsedHand.notes, "# Markdown heading inside block\n\nSecond paragraph.");
    assert.deepEqual(parsedHand.items, ["[R1] Unquoted inline citation [R1]"]);

    // 4. buildForkedPlaybookContent handles content omitting optional related/history arrays without throwing.
    const minimalOverride = { ...validActiveContent() };
    delete minimalOverride.related;
    delete minimalOverride.history;
    const forkedSafe = buildForkedPlaybookContent("pb_test", minimalOverride, "2026-12-13T00:00:00Z");
    assert.equal(forkedSafe.related[0].id, "pb_test");
    assert.equal(forkedSafe.history.length, 1);

    // 5. Strict validator catches string-instead-of-array, bad data_sources, and dangling inline link in secondary fields.
    const strictBad = validActiveContent({
      why_it_works: "not an array",
      proof: [
        {
          ...validActiveContent().proof[0],
          data_sources: ["live_traffic_lookup", "made_up_source"],
          takeaway: "Mentions [missing source](R9) which does not exist.",
        },
      ],
    });
    const strictRes = validatePlaybookContent(strictBad, { title: "Strict Check" });
    assert.equal(strictRes.ok, false);
    assert.ok(strictRes.issues.some((i) => i.code === "INVALID_TYPE" && i.path.includes("why_it_works")));
    assert.ok(strictRes.issues.some((i) => i.code === "INVALID_ENUM" && i.path.includes("data_sources")));
    assert.ok(strictRes.issues.some((i) => i.code === "DANGLING_REFERENCE" && i.path.includes("proof")));

    // 6. set_superseded: null clears superseded tombstone and preserves non-default port in URL normalization.
    const sup = applyPlaybookEvolutionPatch(
      validActiveContent(),
      {},
      { action: "SUPERSEDE", changeReason: "Retired temporarily", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(sup.ok, true);
    const revived = applyPlaybookEvolutionPatch(
      sup.content,
      { knowledge_status: "proven", set_superseded: null },
      { action: "REFINE", changeReason: "Revived with updated workflow", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(revived.ok, true);
    assert.equal(revived.content.superseded, undefined);
    assert.equal(normalizePlaybookSourceUrl("https://example.com:8443/guide/"), "https://example.com:8443/guide");
  });

  test("guards vocabulary alias lookups against Object.prototype keys", () => {
    for (const protoKey of ["constructor", "__proto__", "toString", "valueOf", "hasOwnProperty"]) {
      assert.equal(resolvePlaybookTagGroup(protoKey).ok, false, `group "${protoKey}" must not resolve`);
      assert.equal(resolvePlaybookBudgetCondition(protoKey).ok, false, `budget "${protoKey}" must not resolve`);
      assert.equal(resolvePlaybookCadenceCondition(protoKey).ok, false, `cadence "${protoKey}" must not resolve`);
      assert.equal(resolvePlaybookTeamSizeCondition(protoKey).ok, false, `team_size "${protoKey}" must not resolve`);
      assert.equal(resolvePlaybookTimeToResultsCondition(protoKey).ok, false, `time_to_results "${protoKey}" must not resolve`);
    }
  });

  test("avoids false positives on brand slugs with sk- prefix while blocking real secrets in tags, applies_to, and object keys", () => {
    const brandSlug1 = ["sk", "ii", "facial", "treatment", "essence", "review"].join("-");
    const brandSlug2 = ["sk", "hynix", "posts", "record", "profit", "2026"].join("-");
    const brandUrlsContent = validActiveContent({
      sources: [
        {
          ...validActiveContent().sources[0],
          url: `https://reviews.example.com/${brandSlug1}`,
          note: `Compare https://news.example.com/${brandSlug2} benchmarks.`,
        },
      ],
    });
    const brandRes = validatePlaybookContent(brandUrlsContent, {
      title: "Brand URL Review",
      custom_tags: ["sk-ii-case-study"],
    });
    assert.equal(brandRes.ok, true, `Unexpected validation errors: ${JSON.stringify(brandRes.issues)}`);

    const realSecretCases = [
      { label: "classic key", value: ["sk", "1234567890abcdef1234567890abcdef"].join("-") },
      { label: "project key", value: ["sk", "proj", "1234567890abcdef1234567890"].join("-") },
      { label: "AWS temporary key", value: ["ASIA", "1234567890ABCDEF"].join("") },
      { label: "webhook secret", value: ["whsec", "1234567890abcdef1234567890"].join("_") },
    ];
    for (const sc of realSecretCases) {
      const bad = validatePlaybookContent(
        validActiveContent({ notes: `Token ${sc.value}` }),
        { title: "Secret Test" },
      );
      assert.equal(bad.ok, false, `${sc.label} must fail validation`);
      assert.ok(bad.issues.some((i) => i.code === "SECRET_DETECTED"), `${sc.label} must report SECRET_DETECTED`);
    }

    const fakeGhToken = `ghp_${"x".repeat(24)}`;
    assert.equal(
      validatePlaybookContent(validActiveContent(), { title: "Tag Secret", custom_tags: [fakeGhToken] }).ok,
      false,
    );
    assert.equal(
      validatePlaybookContent(validActiveContent(), {
        title: "AppliesTo Secret",
        applies_to: { markets: [fakeGhToken] },
      }).ok,
      false,
    );
    const keySecretContent = validActiveContent({
      sources: [
        {
          ...validActiveContent().sources[0],
          note: `Leaked key ${fakeGhToken}`,
        },
      ],
    });
    assert.equal(
      validatePlaybookContent(keySecretContent, { title: "Source Note Secret" }).ok,
      false,
    );
  });

  test("rejects inline [R#]/[Inference]/[Unverified] on new writes, and keeps [label](R#)", () => {
    const base = validActiveContent();
    const withBracketRefs = validActiveContent({
      why_it_works: ["Combined insight from both sources [R1, R2]."],
      why_it_works_quotes: [
        { ref: "R1", text: "First corroborating quote." },
        { ref: "R2", text: "Second corroborating quote." },
      ],
      how_to: {
        prerequisites: "Input from first source [R1].",
        steps: [{ title: "Step 1", detail: "Action backed by both [R1, R2]." }],
      },
      sources: [
        base.sources[0],
        {
          ...base.sources[0],
          ref: "R2",
          title: "Second corroborating source",
          url: "https://example.org/second-study",
        },
      ],
    });

    // New writes reject [R1], [R1, R2], [Inference], and [Unverified] while keeping [linked text](R1).
    const rejectedNew = validatePlaybookContent(withBracketRefs, { title: "Grouped Ref New" });
    assert.equal(rejectedNew.ok, false);
    assert.ok(rejectedNew.issues.some((i) => i.code === "DEPRECATED_INLINE_TAG" && i.path === "content.why_it_works[0]"));

    const danglingLink = validActiveContent({
      why_it_works: ["Cites [missing link](R9)."],
    });
    const badRes = validatePlaybookContent(danglingLink, { title: "Dangling Link Ref" });
    assert.equal(badRes.ok, false);
    assert.ok(badRes.issues.some((i) => i.code === "DANGLING_REFERENCE" && i.message.includes("(R9)")));
  });

  test("accepts long and numerous content: how much to write is advice, not a limit", () => {
    const base = validActiveContent();
    const quotes = Array.from({ length: 14 }, (_, i) => ({ ref: "R1", text: `Passage ${i}: ${"words ".repeat(140)}end.` }));
    const generous = validActiveContent({
      why_it_works_quotes: quotes,
      flow: Array.from({ length: 9 }, (_, i) => ({ label: `Step ${i} ${"label ".repeat(20)}`, sub: "sub ".repeat(40) })),
      proof: [{ ...base.proof[0], when: "late in the year ".repeat(8), caveat: "One launch. ".repeat(60), quotes }],
      comparison_table: {
        columns: ["Metric", "A", "B", "C", "D", "E"],
        rows: Array.from({ length: 12 }, (_, i) => ({ cells: [`Row ${i}`, "1", "2", "3", "4", "5"] })),
        quotes,
      },
    });
    const res = validatePlaybookContent(generous, { title: "T".repeat(300), summary: "S".repeat(900), scope: "private" });
    assert.equal(res.ok, true, JSON.stringify(res.issues?.slice(0, 5)));
    assert.equal(res.content.proof[0].quotes.length, 14);
    assert.equal(res.content.comparison_table.rows.length, 12);

    // A table still has to be a table: every row has one cell per column, and there is something to compare.
    const codes = (table) =>
      validatePlaybookContent(validActiveContent({ comparison_table: { quotes: quotes.slice(0, 1), ...table } }), { title: "Table" }).issues.map(
        (i) => i.code,
      );
    assert.ok(codes({ columns: ["Metric", "A"], rows: [{ cells: ["x", "1"] }] }).includes("TOO_FEW_ITEMS"));
    assert.ok(codes({ columns: ["Metric", "A"], rows: [{ cells: ["x", "1"] }, { cells: ["y"] }] }).includes("COLUMN_MISMATCH"));

    // Total size is the only limit, and going over says by how much and what to do.
    assert.equal(playbookSizeProblem({ title: "Fits", summary: "", content: { ...generous, why_it_works_quotes: [], comparison_table: null } }), null);
    assert.match(
      playbookSizeProblem({ title: "Big", content: { proof: "x".repeat(40 * 1024) } }),
      /^is 41 KB in total, and a playbook holds at most 32 KB; shorten the quotes or split it into two playbooks$/,
    );
  });

  test("parses YAML document markers, wrapped plain scalars, inline comments, and flow mappings while rejecting malformed YAML", () => {
    const yamlText = [
      "---",
      "# Header comment",
      "title: Wrapped Playbook # inline comment",
      "summary: First line of a wrapped summary",
      "  continued on line two",
      "  and line three",
      "custom_meta: { owner: marketing, priority: high, url: \"https://example.com/p#frag\" }",
      "tags: [seo, growth] # tag comment",
      "content:",
      "  entry_kind: tactic # comment after enum",
      "  primary_phase: acquisition",
      "  sources:",
      "    - ref: R1",
      "      url: https://example.com/guide#anchor # keep fragment strip comment",
      "...",
    ].join("\n");

    const parsed = parsePlaybookYamlWithError(yamlText);
    assert.equal(parsed.ok, true, `Expected YAML to parse, got: ${parsed.ok ? "" : parsed.error}`);
    if (parsed.ok) {
      assert.equal(parsed.value.title, "Wrapped Playbook");
      assert.equal(
        parsed.value.summary,
        "First line of a wrapped summary continued on line two and line three",
      );
      assert.deepEqual(parsed.value.custom_meta, {
        owner: "marketing",
        priority: "high",
        url: "https://example.com/p#frag",
      });
      assert.deepEqual(parsed.value.tags, ["seo", "growth"]);
      assert.equal(parsed.value.content.entry_kind, "tactic");
      assert.equal(parsed.value.content.sources[0].url, "https://example.com/guide#anchor");
    }

    assert.equal(parsePlaybookYaml('title: "unclosed string\ncontent:\n  entry_kind: tactic'), null);
    assert.equal(parsePlaybookYaml("title: Good\n\tbad_tab: true"), null);
    assert.equal(parsePlaybookYaml("title: Good\nnot a valid mapping line"), null);
    assert.equal(parsePlaybookYaml("notes: |++\n  bad header"), null);

    // Next-line wrapped plain scalars, apostrophes before inline comments, same-indent sequences
    // inside sequence-of-mappings items, extra spaces after dash, and top-level flow mappings.
    const extendedYaml = [
      "title: Don't break this # inline comment",
      "summary:",
      "  First line on next line",
      "  second line folded cleanly",
      "meta: { note: Don't fail } # comment after flow mapping",
      "checks:",
      "  - how_to_check:",
      "    - Open homepage",
      "    - Submit input",
      "    what: First run",
      "steps:",
      "  -  title: Step 1",
      "     detail: Do thing",
    ].join("\n");
    const parsedExt = parsePlaybookYamlWithError(extendedYaml);
    assert.equal(parsedExt.ok, true, `Expected extended YAML to parse, got: ${parsedExt.ok ? "" : parsedExt.error}`);
    if (parsedExt.ok) {
      assert.equal(parsedExt.value.title, "Don't break this");
      assert.equal(parsedExt.value.summary, "First line on next line second line folded cleanly");
      assert.deepEqual(parsedExt.value.meta, { note: "Don't fail" });
      assert.deepEqual(parsedExt.value.checks, [
        { how_to_check: ["Open homepage", "Submit input"], what: "First run" },
      ]);
      assert.deepEqual(parsedExt.value.steps, [{ title: "Step 1", detail: "Do thing" }]);
    }

    const topFlow = parsePlaybookYamlWithError("{ title: Flow Root, tags: [seo, growth] } # trailing comment");
    assert.equal(topFlow.ok, true);
    if (topFlow.ok) {
      assert.deepEqual(topFlow.value, { title: "Flow Root", tags: ["seo", "growth"] });
    }

    // Over-indented sibling key inside a sequence mapping item must be rejected.
    assert.equal(parsePlaybookYaml('items:\n  - a: "1"\n      b: 2'), null);
  });

  test("round-trips U+2028/U+2029 separators, Obsidian property keys, BOM, __proto__ own properties, and bounds deep nesting", () => {
    const ls = "\u2028";
    const ps = "\u2029";
    const unicodeKey = "\u4f5c\u8005";

    const docWithSeparators = {
      title: `Line${ls}Sep Playbook`,
      summary: `Summary with${ps}paragraph sep`,
      tags: [`tag${ls}a`],
      content: validActiveContent({
        why_it_works: [`Mechanism with ${ls} and ${ps} [R1].`],
        how_to: {
          prerequisites: "Input one",
          steps: [{ title: "Step 1", detail: `Detail line${ls}part two [R1].` }],
        },
        notes: `Copied from PDF${ls}next line${ps}next para`,
      }),
    };

    const serialized = serializePlaybookYaml(docWithSeparators);
    assert.ok(!serialized.includes(ls), "Serialized YAML must escape U+2028");
    assert.ok(!serialized.includes(ps), "Serialized YAML must escape U+2029");
    const reparsed = parsePlaybookYamlWithError(serialized);
    assert.equal(reparsed.ok, true, `Expected U+2028/U+2029 round-trip, got: ${reparsed.ok ? "" : reparsed.error}`);
    if (reparsed.ok) {
      assert.equal(reparsed.value.title, docWithSeparators.title);
      assert.equal(reparsed.value.summary, docWithSeparators.summary);
      assert.equal(reparsed.value.content.notes, docWithSeparators.content.notes);
      assert.equal(
        reparsed.value.content.how_to.steps[0].detail,
        docWithSeparators.content.how_to.steps[0].detail,
      );
    }

    // Raw YAML containing literal unescaped U+2028/U+2029 (including in block scalar comments) must parse cleanly.
    const rawWithSep = `title: "Raw${ls}Title"\nnotes: | # comment${ls}sep\n  Raw${ps}Value\n`;
    const parsedRawSep = parsePlaybookYamlWithError(rawWithSep);
    assert.equal(parsedRawSep.ok, true);
    if (parsedRawSep.ok) {
      assert.equal(parsedRawSep.value.title, `Raw${ls}Title`);
      assert.equal(parsedRawSep.value.notes, `Raw${ps}Value`);
    }

    // Obsidian property names: spaces, non-ASCII Unicode, parentheses, commas, non-leading brackets/braces, quoted keys, uppercase variants, and leading BOM.
    const obsidianYaml = [
      "\uFEFF---",
      "title: Obsidian Card",
      "Title: Uppercase Custom",
      "date created: 2026-12-13",
      `${unicodeKey}: Alice`,
      "rating (1-5): 5",
      "Pros, cons: Fast setup, limited depth",
      "links [external]: https://example.com/obsidian",
      "status (draft, final): draft",
      "score{1-5}: 4",
      '"custom:key": "value:with:colons"',
      "tags: [seo, obsidian]",
    ].join("\n");
    const parsedObsidian = parsePlaybookYamlWithError(obsidianYaml);
    assert.equal(parsedObsidian.ok, true, `Expected Obsidian keys to parse, got: ${parsedObsidian.ok ? "" : parsedObsidian.error}`);
    if (parsedObsidian.ok) {
      assert.equal(parsedObsidian.value.title, "Obsidian Card");
      assert.equal(parsedObsidian.value.Title, "Uppercase Custom");
      assert.equal(parsedObsidian.value["date created"], "2026-12-13");
      assert.equal(parsedObsidian.value[unicodeKey], "Alice");
      assert.equal(parsedObsidian.value["rating (1-5)"], 5);
      assert.equal(parsedObsidian.value["Pros, cons"], "Fast setup, limited depth");
      assert.equal(parsedObsidian.value["links [external]"], "https://example.com/obsidian");
      assert.equal(parsedObsidian.value["status (draft, final)"], "draft");
      assert.equal(parsedObsidian.value["score{1-5}"], 4);
      assert.equal(parsedObsidian.value["custom:key"], "value:with:colons");
      const reserialized = serializeYamlObject(parsedObsidian.value);
      const reparsedObsidian = parsePlaybookYamlWithError(reserialized);
      assert.equal(reparsedObsidian.ok, true);
      if (reparsedObsidian.ok) {
        assert.deepEqual(reparsedObsidian.value, parsedObsidian.value);
      }
    }

    // Own __proto__ property must round-trip as an own property without mutating prototypes.
    const withProto = {};
    Object.defineProperty(withProto, "__proto__", {
      value: { polluted: true },
      writable: true,
      enumerable: true,
      configurable: true,
    });
    withProto.title = "Proto Safe";
    const protoYaml = serializeYamlObject(withProto);
    const parsedProto = parsePlaybookYamlWithError(protoYaml);
    assert.equal(parsedProto.ok, true);
    if (parsedProto.ok) {
      assert.equal(({}).polluted, undefined, "Object.prototype must not be polluted");
      assert.equal(Object.prototype.hasOwnProperty.call(parsedProto.value, "__proto__"), true);
      assert.deepEqual(Object.getOwnPropertyDescriptor(parsedProto.value, "__proto__")?.value, {
        polluted: true,
      });
    }

    // Deeply nested flow YAML and 50,000-level JSON must return a structured error rather than throwing RangeError.
    const deepFlow = `${"{a:".repeat(200)}1${"}".repeat(200)}`;
    const parsedDeep = parsePlaybookYamlWithError(deepFlow);
    assert.equal(parsedDeep.ok, false);
    if (!parsedDeep.ok) {
      assert.match(parsedDeep.error, /nesting depth/i);
    }
    const hugeJson = `${'{"a":'.repeat(50000)}1${"}".repeat(50000)}`;
    const parsedHuge = parsePlaybookYamlWithError(hugeJson);
    assert.equal(parsedHuge.ok, false);
    if (!parsedHuge.ok) {
      assert.match(parsedHuge.error, /nesting depth/i);
    }
  });

  test("round-trips 200 seeded fuzzed YAML objects with tricky keys, scalars, Unicode, and nesting losslessly", () => {
    let seed = 0x51a7c0de;
    const nextRand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const pick = (arr) => arr[Math.floor(nextRand() * arr.length)];

    const trickyFragments = [
      "plain",
      "hello: world",
      "url https://example.com/a#frag # not comment",
      "leading space",
      " trailing space ",
      "true",
      "false",
      "null",
      "~",
      "yes",
      "no",
      "0123",
      "-42.5",
      "1e5",
      "line1\nline2",
      "line1\n\nline3\n",
      "sep\u2028char",
      "para\u2029char",
      "quote 'single' and \"double\" \\ slash",
      "[bracketed] {braced}",
      "- dash prefix",
      "? question prefix",
      "@at `backtick` !bang &amp *star %pct |pipe >gt",
      "---",
      "...",
      "\u4f5c\u8005 \u6807\u7b7e \u{1F680}",
      "",
    ];
    const trickyKeys = [
      "alpha",
      "date created",
      "rating (1-5)",
      "\u4f5c\u8005",
      "custom:key",
      "Title",
      "key with # hash",
      "key\u2028sep",
      "true",
      "123",
      "-dash-key",
      "nested_obj",
    ];

    const genScalar = () => {
      const r = nextRand();
      if (r < 0.55) {
        const a = pick(trickyFragments);
        const b = pick(trickyFragments);
        return nextRand() < 0.5 ? a : `${a} ${b}`;
      }
      if (r < 0.7) return Math.floor(nextRand() * 2000) - 1000;
      if (r < 0.8) return Number(((nextRand() - 0.5) * 100).toFixed(3));
      if (r < 0.9) return nextRand() < 0.5;
      return null;
    };

    const genValue = (depth) => {
      if (depth >= 3) return genScalar();
      const r = nextRand();
      if (r < 0.5) return genScalar();
      if (r < 0.78) {
        const len = Math.floor(nextRand() * 4);
        return Array.from({ length: len }, () => genValue(depth + 1));
      }
      const obj = {};
      const keyCount = Math.floor(nextRand() * 4);
      for (let i = 0; i < keyCount; i += 1) {
        const k = `${pick(trickyKeys)}_${i}`;
        obj[k] = genValue(depth + 1);
      }
      return obj;
    };

    for (let iter = 0; iter < 200; iter += 1) {
      const root = {};
      const fieldCount = 1 + Math.floor(nextRand() * 5);
      for (let f = 0; f < fieldCount; f += 1) {
        const key = f === 0 ? pick(trickyKeys) : `${pick(trickyKeys)}_${f}`;
        root[key] = genValue(0);
      }
      const yamlText = serializeYamlObject(root);
      const parsed = parsePlaybookYamlWithError(yamlText);
      assert.equal(
        parsed.ok,
        true,
        `Fuzz iter ${iter} failed to parse: ${parsed.ok ? "" : parsed.error}\nYAML:\n${yamlText}`,
      );
      if (parsed.ok) {
        assert.deepEqual(
          parsed.value,
          root,
          `Fuzz iter ${iter} round-trip mismatch\nYAML:\n${yamlText}`,
        );
      }
    }
  });

  test("enforces three-tier admission gates across Tier 1 private idea, Tier 2 private proven, and Tier 3 public strict", () => {
    // ---- Tier 1: private + draft (zero-friction inbox) ----
    const minimalDraft = {
      entry_kind: "tactic",
      knowledge_status: "idea",
      notes: "Saw a founder enforce input and output moderation before accepting card payments.",
    };
    const tier1Ok = validatePlaybookContent(minimalDraft, {
      title: "Dual Moderation Guardrail Idea",
      scope: "private",
      todayIso: "2026-12-13T10:00:00.000Z",
    });
    assert.equal(tier1Ok.ok, true, `Tier 1 minimal draft should pass: ${JSON.stringify(tier1Ok.issues)}`);
    assert.deepEqual(tier1Ok.content.tags, []);
    assert.deepEqual(tier1Ok.content.sources, []);
    assert.equal(tier1Ok.content.history.length, 1);
    assert.equal(tier1Ok.content.history[0]?.at, "2026-12-13");
    assert.equal(tier1Ok.content.history[0]?.action, "NEW");

    // Tier 1 requires at least some body substance
    const emptyDraft = validatePlaybookContent(
      {
        entry_kind: "tactic",
        knowledge_status: "idea",
      },
      { title: "Empty Draft", scope: "private", todayIso: "2026-12-13" },
    );
    assert.equal(emptyDraft.ok, false);
    assert.ok(emptyDraft.issues.some((i) => i.code === "REQUIRED_FIELD" && i.path === "content"));

    // Tier 1 skips ORPHAN_SOURCE even when a source is attached without inline [R1],
    // but still hard-blocks DANGLING_REFERENCE and SECRET_DETECTED.
    const draftWithUncitedSrc = validatePlaybookContent(
      {
        entry_kind: "tactic",
        knowledge_status: "idea",
        notes: "Internal benchmark note without inline citation.",
        sources: [
          {
            ref: "R1",
            title: "My Billing Test",
            url: null,
            origin: "first_party_internal",
            published_at: null,
          },
        ],
      },
      { title: "Uncited Draft", scope: "private", todayIso: "2026-12-13" },
    );
    assert.equal(draftWithUncitedSrc.ok, true, JSON.stringify(draftWithUncitedSrc.issues));
    assert.equal(draftWithUncitedSrc.issues.some((i) => i.code === "ORPHAN_SOURCE"), false);
    assert.equal(draftWithUncitedSrc.content.sources[0]?.author, "Owner");
    assert.equal(draftWithUncitedSrc.content.sources[0]?.publisher, "First-party notes");
    assert.equal(draftWithUncitedSrc.content.sources[0]?.locator, "First-party note");
    assert.equal(draftWithUncitedSrc.content.sources[0]?.verified_at, "2026-12-13");

    const draftDanglingAndSecret = validatePlaybookContent(
      {
        entry_kind: "tactic",
        knowledge_status: "idea",
        notes: `Cites missing [source](R9) and leaks ${["sk", "live", "1234567890abcdef1234"].join("_")}`,
      },
      { title: "Unsafe Draft", scope: "private", todayIso: "2026-12-13" },
    );
    assert.equal(draftDanglingAndSecret.ok, false);
    assert.ok(draftDanglingAndSecret.issues.some((i) => i.code === "DANGLING_REFERENCE"));
    assert.ok(draftDanglingAndSecret.issues.some((i) => i.code === "SECRET_DETECTED"));

    // ---- Tier 2: private + active (personal execution card) ----
    // No-case pure methodology (empty proof) with auto-filled first-party source and warning-level ORPHAN_SOURCE.
    const privateActiveFirstParty = {
      entry_kind: "tactic",
      knowledge_status: "proven",
      tags: ["content_moderation", "payment_risk"],
      conditions: {
        budget: "zero_budget",
        cadence: "one_off",
        team_size: "solo",
        time_to_results: "short_term",
      },
      at_a_glance: {
        best_for: "Generative or UGC apps accepting cards",
        skip_if: "Static content sites with zero UGC",
      },
      why_it_works: [
        "Enforcing input and output moderation before accepting card payments prevents merchant blacklisting.",
      ],
      why_it_works_quotes: [
        { ref: "R1", text: "Blocked 100% of disallowed prompts before enabling card checkout." },
      ],
      proof: [],
      how_to: {
        prerequisites: "Moderation endpoint and webhook policy thresholds.",
        steps: [
          {
            title: "Screen user prompt and generated output",
            detail: "Reject disallowed prompts before generation and scan outputs before storage or delivery.",
            caution: "Output-only checks miss prompt injection; input-only checks miss unsafe outputs from harmless prompts.",
          },
        ],
      },
      sources: [
        {
          ref: "R1",
          title: "Launch Guardrail Log",
          url: null,
          origin: "first_party_internal",
          published_at: null,
        },
        {
          ref: "R2",
          title: "Synthesis Note",
          url: null,
          origin: "synthesis",
          published_at: null,
        },
      ],
      related: [],
    };
    const tier2Res = validatePlaybookContent(privateActiveFirstParty, {
      title: "Input+Output Moderation Before Card Payments",
      scope: "private",
      todayIso: "2026-12-13T12:00:00.000Z",
      hasOwnRunEvidence: true,
    });
    assert.equal(tier2Res.ok, true, `Tier 2 private active with own run evidence should pass: ${JSON.stringify(tier2Res.issues)}`);
    assert.equal(tier2Res.content.sources[0]?.author, "Owner");
    assert.equal(tier2Res.content.sources[0]?.publisher, "First-party notes");
    assert.equal(tier2Res.content.sources[0]?.locator, "First-party note");
    assert.equal(tier2Res.content.sources[1]?.publisher, "Personal synthesis");
    assert.equal(tier2Res.content.sources[1]?.locator, "Personal synthesis note");
    assert.equal(tier2Res.content.history.length, 1);

    // Without proof AND without own run evidence, an active tactic fails.
    const tier2NoEvidence = validatePlaybookContent(privateActiveFirstParty, {
      title: "Input+Output Moderation Before Card Payments",
      scope: "private",
      todayIso: "2026-12-13T12:00:00.000Z",
    });
    assert.equal(tier2NoEvidence.ok, false);
    assert.ok(tier2NoEvidence.issues.some((i) => i.code === "INCOMPLETE_PLAYBOOK" && i.path === "content.proof"));

    // Non-string source scalars must still be rejected rather than silently auto-filled.
    const tier2BadScalar = validatePlaybookContent(
      {
        ...privateActiveFirstParty,
        sources: [
          {
            ref: "R1",
            title: "Bad Scalar Log",
            author: 123,
            url: null,
            origin: "first_party_internal",
            published_at: null,
            verified_at: 20261213,
            note: 42,
          },
        ],
      },
      { title: "Bad Scalar Check", scope: "private", todayIso: "2026-12-13", hasOwnRunEvidence: true },
    );
    assert.equal(tier2BadScalar.ok, false);
    assert.ok(tier2BadScalar.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "content.sources[0].author"));
    assert.ok(tier2BadScalar.issues.some((i) => i.code === "INVALID_DATE" && i.path === "content.sources[0].verified_at"));
    assert.ok(tier2BadScalar.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "content.sources[0].note"));
    assert.ok(
      tier2Res.quality_report.warnings.some((w) => w.code === "ORPHAN_SOURCE" && w.path === "content.sources[1]"),
      "Tier 2 must downgrade ORPHAN_SOURCE to warning",
    );

    // Tier 2 with empty sources + own run evidence passes and emits NO_SOURCES warning.
    const tier2NoSources = validatePlaybookContent(
      {
        ...privateActiveFirstParty,
        why_it_works: [],
        why_it_works_quotes: undefined,
        how_to: {
          ...privateActiveFirstParty.how_to,
          steps: [
            {
              title: "Screen user prompt and generated output",
              detail: "Reject disallowed prompts before generation and scan outputs before delivery.",
            },
          ],
        },
        sources: [],
      },
      { title: "No-Source Private Active", scope: "private", todayIso: "2026-12-13", hasOwnRunEvidence: true },
    );
    assert.equal(tier2NoSources.ok, true, JSON.stringify(tier2NoSources.issues));
    assert.equal(tier2NoSources.quality_report.warnings.some((w) => w.code === "NO_SOURCES"), false);

    // Tier 2 still requires 1-3 catalog tags
    const tier2MissingClass = validatePlaybookContent(
      { ...privateActiveFirstParty, tags: [] },
      { title: "Unclassified Private Active", scope: "private", todayIso: "2026-12-13" },
    );
    assert.equal(tier2MissingClass.ok, false);
    assert.ok(tier2MissingClass.issues.some((i) => i.code === "REQUIRED_FIELD" && i.path === "content.tags"));

    // ---- Tier 3: public (default fail-closed) ----
    // The exact same Tier 2 payload MUST FAIL under default/public scope!
    const tier3Rejected = validatePlaybookContent(privateActiveFirstParty, {
      title: "Must Fail Public Strict",
      todayIso: "2026-12-13",
    });
    assert.equal(tier3Rejected.ok, false);
    const tier3ErrorCodes = new Set(tier3Rejected.issues.filter((i) => i.severity === "error").map((i) => i.code));
    assert.ok(tier3ErrorCodes.has("REQUIRED_FIELD"), "Public must require author/publisher/summary/history");
    assert.ok(tier3ErrorCodes.has("MISSING_LOCATOR"), "Public must require locator on url: null");
    assert.ok(tier3ErrorCodes.has("MISSING_DATE_NOTE"), "Public must require date_note on published_at: null");
    assert.ok(tier3ErrorCodes.has("ORPHAN_SOURCE"), "Public must enforce ORPHAN_SOURCE as error");

    // Public also rejects minimal draft without tags/sources/history
    const tier3DraftRejected = validatePlaybookContent(minimalDraft, { title: "Draft Rejected Public" });
    assert.equal(tier3DraftRejected.ok, false);
    assert.ok(tier3DraftRejected.issues.some((i) => i.path === "content.tags"));
    assert.ok(tier3DraftRejected.issues.some((i) => i.path === "content.sources"));
    assert.ok(tier3DraftRejected.issues.some((i) => i.path === "content.history"));

    // Audit defaults to private scope so private drafts audit cleanly, while explicit public scope flags them.
    const privateAudit = auditPlaybooks(
      [
        {
          id: "local_pb_inbox",
          title: "Inbox Draft",
          summary: "Quick note",
          archived: false,
          updatedAt: "2026-12-13T00:00:00Z",
          content: tier1Ok.content,
        },
      ],
      { nowIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(privateAudit.ok, true, JSON.stringify(privateAudit.issues));
    const publicAudit = auditPlaybooks(
      [
        {
          id: "pb_draft",
          title: "Inbox Draft",
          summary: "Quick note",
          archived: false,
          updatedAt: "2026-12-13T00:00:00Z",
          content: tier1Ok.content,
        },
      ],
      { nowIso: "2026-12-13T00:00:00Z", scope: "public" },
    );
    assert.equal(publicAudit.ok, false);
  });

  test("escapes raw HTML in Markdown while preserving backtick spans, fences, comparisons, and autolinks", () => {
    const content = validActiveContent({
      how_to: {
        prerequisites: "Button labeled Save",
        steps: [
          {
            title: "Embed snippet safely",
            detail:
              'Insert <script async src="https://example.com/widget.js"></script> and <div data-widget></div>, or keep `<script>inline()</script>` inside backticks (< 15s load, see <https://example.com/docs>).',
            caution: "Requires baseline traffic.",
          },
        ],
      },
      notes: 'Outside <img src=x onerror=alert(1)>\n```html\n<div data-raw>keep inside fence</div>\n```',
    });

    const res = validatePlaybookContent(content, {
      title: "HTML Safety Tactic",
      scope: "private",
      todayIso: "2026-12-14",
    });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(res.quality_report.warnings, []);

    // Markdown rendering escapes bare HTML openings while preserving backtick spans, fences, comparisons, and autolinks.
    const md = renderPlaybookMarkdown("HTML <script>alert(1)</script> Tactic", "Summary <b>bold</b>", res.content);
    assert.ok(md.includes("# HTML &lt;script>alert(1)&lt;/script> Tactic"));
    assert.ok(md.includes("Summary &lt;b>bold&lt;/b>"));
    assert.ok(md.includes('&lt;script async src="https://example.com/widget.js">&lt;/script>'));
    assert.ok(md.includes("&lt;div data-widget>&lt;/div>"));
    assert.ok(md.includes("`<script>inline()</script>`"), "Inline code span must stay unescaped");
    assert.ok(md.includes("(< 15s load, see <https://example.com/docs>)"), "Comparison and autolink must stay intact");
    assert.ok(md.includes("Outside &lt;img src=x onerror=alert(1)>"));
    assert.ok(md.includes("```html\n<div data-raw>keep inside fence</div>\n```"), "Fenced code block must stay intact");
  });

  test("blocks CommonMark fence/backslash/backtick-breakout HTML bypasses", () => {
    const content = validActiveContent({
      superseded: {
        at: "2026-12-14",
        by: "pb_y`<img src=x>`",
        reason: "Contact <mailto:ops@example.com> for replacement [R1].",
      },
      related: [
        {
          id: "pb_z`<b>x</b>`",
          why: "Pair with \\` <script>bypass()</script> \\` and \\\\`<script>kept()</script>` [R1].",
        },
      ],
      notes: "```<div>``` <script>bypass()</script>\nAfter <img src=x>",
    });

    const md = renderPlaybookMarkdown("CommonMark Edge Safety", "See <mailto:team@example.com>", content);
    // CommonMark 4.5: line starting with ```<div>``` has backticks in info string, so it is NOT a code fence.
    assert.ok(md.includes("```<div>``` &lt;script>bypass()&lt;/script>"));
    assert.ok(md.includes("After &lt;img src=x>"));
    // Backslash-escaped backticks do not open code spans; double-backslash before backtick does.
    assert.ok(md.includes("\\` &lt;script>bypass()&lt;/script> \\`"));
    assert.ok(md.includes("\\\\`<script>kept()</script>`"));
    // Superseded/related IDs with embedded backticks use longer fences so they cannot break out into raw HTML.
    assert.ok(md.includes("`` pb_y`<img src=x>` ``"));
    assert.ok(md.includes("`` pb_z`<b>x</b>` ``"));
    // mailto autolinks stay intact.
    assert.ok(md.includes("<mailto:ops@example.com>"));
    assert.ok(md.includes("<mailto:team@example.com>"));
  });

  test("changes single fields of a listed case or step and leaves everything else as it was", () => {
    const base = validActiveContent();
    base.proof.push({ subject: "second.example", outcome: "neutral", takeaway: "Kept as written.", quotes: base.proof[0].quotes });
    const before = structuredClone(base);
    const run = (patch) =>
      applyPlaybookEvolutionPatch(base, patch, { action: "REFINE", changeReason: "Fix one field", todayIso: "2026-12-22T00:00:00Z" });

    const fixed = run({
      update_proof: [{ index: 0, caveat: "One launch, no baseline given.", when: null }],
      update_steps: [{ id: "s2", detail: "Place one inline CTA beneath the result.", examples: null }],
    });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    const { when: _when, ...firstCase } = before.proof[0];
    assert.deepEqual(fixed.content.proof, [{ ...firstCase, caveat: "One launch, no baseline given." }, before.proof[1]]);
    const { examples: _examples, ...secondStep } = before.how_to.steps[1];
    assert.deepEqual(fixed.content.how_to.steps, [
      before.how_to.steps[0],
      { ...secondStep, detail: "Place one inline CTA beneath the result." },
    ]);
    assert.equal(fixed.content.how_to.prerequisites, before.how_to.prerequisites);
    assert.deepEqual(base, before, "the stored entry must not change in place");

    // Field changes and additions work together; an addition never shifts what an index or id points to.
    const grown = run({
      update_proof: [{ index: 1, outcome: "positive" }],
      append_proof: [{ subject: "third.example", outcome: "neutral", takeaway: "Added.", quotes: base.proof[0].quotes }],
      update_steps: [{ id: "s1", title: "Build one calculator page" }],
      append_steps: [{ title: "Link related calculators" }],
    });
    assert.equal(grown.ok, true, JSON.stringify(grown));
    assert.deepEqual(grown.content.proof.map((p) => [p.subject, p.outcome]), [
      ["calcexample.com", "positive"],
      ["second.example", "positive"],
      ["third.example", "neutral"],
    ]);
    assert.deepEqual(grown.content.how_to.steps.map((s) => [s.id, s.title]), [
      ["s1", "Build one calculator page"],
      ["s2", "Attach contextual product CTA"],
      ["s3", "Link related calculators"],
    ]);

    const codes = (patch) => {
      const result = run(patch);
      assert.equal(result.ok, false, JSON.stringify(patch));
      return result.issues.map((i) => `${i.code} ${i.path}`);
    };
    for (const index of [2, -1, 0.5, "0", undefined]) {
      assert.deepEqual(codes({ update_proof: [{ index, caveat: "x" }] }), ["INVALID_VALUE patch.update_proof[0].index"], String(index));
    }
    // A case added in the same patch cannot be addressed by index.
    assert.deepEqual(codes({ update_proof: [{ index: 2, caveat: "x" }], append_proof: [before.proof[0]] }), [
      "INVALID_VALUE patch.update_proof[0].index",
    ]);
    assert.deepEqual(codes({ update_proof: [{ index: 0, caveat: "x" }, { index: 0, metric: "y" }] }), ["DUPLICATE_REF patch.update_proof[1].index"]);
    assert.deepEqual(codes({ update_proof: [{ index: 0, caveats: "x" }] }), ["UNKNOWN_FIELD patch.update_proof[0].caveats"]);
    assert.deepEqual(codes({ update_proof: [{ index: 0 }] }), ["REQUIRED_FIELD patch.update_proof[0]"]);
    assert.deepEqual(codes({ update_proof: [{ index: 0, caveat: "x" }], set_proof: before.proof }), ["PATCH_CONFLICT patch.set_proof"]);
    assert.deepEqual(codes({ update_steps: [{ id: "s9", title: "x" }] }), ["INVALID_STEP_ID patch.update_steps[0].id"]);
    assert.deepEqual(codes({ update_steps: [{ title: "x" }] }), ["INVALID_STEP_ID patch.update_steps[0].id"]);
    assert.deepEqual(codes({ update_steps: [{ id: "s1", title: "x" }, { id: "s1", detail: "y" }] }), ["DUPLICATE_STEP_ID patch.update_steps[1].id"]);
    assert.deepEqual(codes({ update_steps: [{ id: "s1", title: "x" }], set_steps: before.how_to.steps }), ["PATCH_CONFLICT patch.set_steps"]);

    // A message only names patch keys the call takes: a review corrects the entry in place and adds no cases or steps.
    const reviewKeys = Object.keys(mcpToolDefinition("verify_my_playbook").inputSchema.properties.patch.properties);
    for (const patch of [{ update_proof: [{ index: 9, caveat: "x" }] }, { update_steps: [{ id: "s9", title: "x" }] }]) {
      const said = (recordHistory) =>
        applyPlaybookEvolutionPatch(base, patch, { action: "REFINE", changeReason: "Fix one field", todayIso: "2026-12-22T00:00:00Z", recordHistory })
          .issues[0].message;
      assert.match(said(true), /; use append_(proof|steps) for a new one\.$/);
      const named = said(false).match(/\b(?:append|add|set|update|mark)_\w+/g) ?? [];
      assert.deepEqual(named.filter((key) => !reviewKeys.includes(key)), [], said(false));
    }
    const unquoted = applyPlaybookEvolutionPatch(base, { set_why_it_works: ["A new point."] }, { action: "REFINE", changeReason: "Fix one field", todayIso: "2026-12-22T00:00:00Z", recordHistory: false });
    const missing = unquoted.issues.find((i) => i.code === "MISSING_QUOTES");
    assert.match(missing.message, /source quotes in patch\.set_why_it_works_quotes \(/);
    assert.ok(!missing.message.includes("append_"), missing.message);

    // Null clears optional fields only: clearing a required one is still refused when the entry is validated.
    const emptied = run({ update_proof: [{ index: 0, takeaway: null }] });
    assert.equal(validatePlaybookContent(emptied.content, { title: "Calculator pages" }).ok, false);
  });

  test("corrects a listed source, objections and related links in place without touching the rest", () => {
    const base = {
      ...validActiveContent(),
      objections: [{ by: "Ben Cole", says: "Old wording." }],
      related: [
        { id: "pb_one", why: "Old reason" },
        { id: "pb_two", why: "Kept" },
      ],
    };
    const before = structuredClone(base);
    const options = { action: "REFINE", changeReason: "Correct stale wording", todayIso: "2026-12-20T00:00:00Z" };
    const run = (patch, overrides) => applyPlaybookEvolutionPatch(base, patch, { ...options, ...overrides });

    const fixed = run({
      update_sources: [{ ref: base.sources[0].ref, note: "Updated December 14, 2025.", verified_at: "2026-12-20" }],
      set_objections: [{ by: "Ben Cole", says: "New wording." }],
      set_related: [{ id: " pb_one ", why: "New reason" }, { id: "pb_one", why: "Repeated" }],
    });
    assert.equal(fixed.ok, true, JSON.stringify(fixed));
    assert.equal(fixed.content.sources.length, base.sources.length);
    assert.equal(fixed.content.sources[0].note, "Updated December 14, 2025.");
    assert.equal(fixed.content.sources[0].verified_at, "2026-12-20");
    assert.equal(fixed.content.sources[0].url, base.sources[0].url);
    assert.equal(fixed.content.sources[0].title, base.sources[0].title);
    assert.deepEqual(fixed.content.objections, [{ by: "Ben Cole", says: "New wording." }]);
    assert.deepEqual(fixed.content.related, [{ id: "pb_one", why: "New reason" }]);
    assert.deepEqual(base, before, "the stored entry must not change in place");

    const cleared = run({ update_sources: [{ ref: base.sources[0].ref, note: null }], set_objections: null, set_related: [] });
    assert.equal(cleared.ok, true, JSON.stringify(cleared));
    assert.equal("note" in cleared.content.sources[0], false);
    assert.equal("objections" in cleared.content, false);
    assert.deepEqual(cleared.content.related, []);

    const codes = (patch, overrides) => {
      const result = run(patch, overrides);
      assert.equal(result.ok, false, JSON.stringify(patch));
      return result.issues.map((i) => `${i.code} ${i.path}`);
    };
    const ref = base.sources[0].ref;
    assert.ok(codes({ update_sources: [{ ref, url: "https://example.org/other" }] }).includes("PATCH_FORBIDDEN_FIELD patch.update_sources[0].url"));
    assert.ok(codes({ update_sources: [{ ref, notes: "typo" }] }).includes("UNKNOWN_FIELD patch.update_sources[0].notes"));
    assert.ok(codes({ update_sources: [{ ref: "R99", note: "x" }] }).includes("REQUIRED_FIELD patch.update_sources[0].ref"));
    assert.ok(codes({ update_sources: [{ note: "x" }] }).includes("REQUIRED_FIELD patch.update_sources[0].ref"));
    assert.ok(codes({ update_sources: [{ ref }] }).includes("REQUIRED_FIELD patch.update_sources[0]"));
    assert.ok(codes({ update_sources: [{ ref, note: "a" }, { ref, note: "b" }] }).includes("DUPLICATE_REF patch.update_sources[1].ref"));
    assert.ok(codes({ set_related: [{ why: "no id" }] }).includes("REQUIRED_FIELD patch.set_related[0].id"));
    assert.ok(codes({ set_related: [], append_related: [{ id: "pb_x", why: "x" }] }).includes("PATCH_CONFLICT patch.set_related"));
    assert.ok(codes({ set_objections: [], append_objections: [base.objections[0]] }).includes("PATCH_CONFLICT patch.set_objections"));
    // A source added in this patch is written right the first time; only sources already listed can be corrected.
    const added = { ...base.sources[0], ref: "R98", url: "https://example.org/new" };
    assert.ok(codes({ append_sources: [added], update_sources: [{ ref: "R98", note: "x" }] }).includes("REQUIRED_FIELD patch.update_sources[0].ref"));
  });

  test("supports block-level set_* replacement in evolve while rejecting paired keys, deprecated fields, and sources/history wipes", () => {
    const base = validActiveContent();
    const replaced = applyPlaybookEvolutionPatch(
      base,
      {
        set_tags: ["free_tools", "seo"],
        set_conditions: { budget: "low_budget", cadence: "monthly", team_size: "solo", time_to_results: "short_term" },
        set_at_a_glance: {
          best_for: "Sites with returning traffic",
          skip_if: "Zero baseline traffic",
        },
        set_why_it_works: ["Updated causal lever grounded in official docs."],
        set_why_it_works_quotes: [{ ref: "R1", text: "Updated causal quote from official docs." }],
        set_flow: [
          { label: "Step A", sub: "Input" },
          { label: "Step B", sub: "Output" },
        ],
        set_proof: base.proof,
        set_comparison_table: {
          columns: ["Option", "Result"],
          rows: [
            { cells: ["Baseline", "1%"] },
            { cells: ["Updated", "4%"] },
          ],
          quotes: [{ ref: "R1", text: "Baseline 1% vs updated 4%." }],
        },
        set_prerequisites: "Verified domain ownership",
        set_steps: [
          {
            id: "s1",
            title: "Step 1 fixed",
            detail: "Wrap `<div data-btn></div>` in backticks.",
            caution: "The site must already appear in the target index.",
            examples: [{ kind: "snippet", label: "Embed snippet", text: "<div data-btn></div>", style: "code" }],
          },
          { id: "s2", title: "Step 2 verified", detail: "Confirm rendering in incognito." },
        ],
      },
      { action: "REFINE", changeReason: "Rewrite steps and examples in place", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(replaced.ok, true, JSON.stringify(replaced));
    assert.deepEqual(replaced.content.tags, ["free_tools", "seo"]);
    assert.equal(replaced.content.conditions?.budget, "low_budget");
    assert.equal(replaced.content.flow?.length, 2);
    assert.equal(replaced.content.comparison_table?.rows.length, 2);
    assert.deepEqual(replaced.content.why_it_works, ["Updated causal lever grounded in official docs."]);
    assert.equal(replaced.content.how_to.steps.length, 2);
    assert.equal(replaced.content.how_to.steps[0].id, "s1");
    assert.equal(replaced.content.how_to.steps[0].title, "Step 1 fixed");
    assert.equal(replaced.content.how_to.steps[0].examples?.length, 1);
    assert.equal(replaced.content.proof.length, 1);

    // Clearing optional blocks with null works cleanly.
    const cleared = applyPlaybookEvolutionPatch(
      replaced.content,
      { set_flow: null, set_comparison_table: null, set_why_it_works_quotes: null },
      { action: "REFINE", changeReason: "Clear optional blocks", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(cleared.ok, true);
    assert.equal(cleared.content.flow, undefined);
    assert.equal(cleared.content.comparison_table, undefined);
    assert.equal(cleared.content.why_it_works_quotes, undefined);

    // Unknown patch keys fail with standard UNKNOWN_FIELD errors.
    const unknownPatch = applyPlaybookEvolutionPatch(
      base,
      { set_checks: [], set_first_test: null, append_unknown_block: [] },
      { action: "REFINE", changeReason: "Unknown patch keys", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(unknownPatch.ok, false);
    assert.equal(unknownPatch.issues.filter((i) => i.code === "UNKNOWN_FIELD").length, 3);
    // Sources and prior history entries are strictly preserved and the new REFINE entry is appended.
    assert.equal(replaced.content.sources.length, base.sources.length);
    assert.equal(replaced.content.history.length, base.history.length + 1);
    assert.equal(replaced.content.history.at(-1).action, "REFINE");

    const validated = validatePlaybookContent(replaced.content, {
      title: "In-Place Evolve Tactic",
      scope: "private",
      todayIso: "2026-12-14",
    });
    assert.equal(validated.ok, true, JSON.stringify(validated.issues));

    // Rejects simultaneous set_* and append_* on the same block.
    const conflict = applyPlaybookEvolutionPatch(
      base,
      {
        set_steps: [{ title: "Replace", detail: "Replaced [R1]" }],
        append_steps: [{ title: "Append", detail: "Appended [R1]" }],
      },
      { action: "REFINE", changeReason: "Conflicting step edit", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(conflict.ok, false);
    assert.ok(conflict.issues.some((i) => i.code === "PATCH_CONFLICT" && i.path === "patch.set_steps"));

    // Rejects forbidden sources/history replacement keys even when bypassed via untyped callers.
    const forbidden = applyPlaybookEvolutionPatch(
      base,
      { set_sources: [], history: [] },
      { action: "REFINE", changeReason: "Attempt audit wipe", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(forbidden.ok, false);
    assert.ok(forbidden.issues.some((i) => i.code === "PATCH_FORBIDDEN_FIELD" && i.path === "patch.set_sources"));
    assert.ok(forbidden.issues.some((i) => i.code === "PATCH_FORBIDDEN_FIELD" && i.path === "patch.history"));

    // Rejects non-array runtime values, null/malformed object-array elements, bad tags/conditions, and unknown keys cleanly.
    const badTypes = applyPlaybookEvolutionPatch(
      base,
      {
        set_why_it_works: "bare string",
        set_steps: [null],
        append_sources: [null, {}],
        append_related: [null, {}],
        set_tags: null,
        set_conditions: "zero_budget",
        set_step: [],
      },
      { action: "REFINE", changeReason: "Bad runtime types", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(badTypes.ok, false);
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_why_it_works"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_steps[0]"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.append_sources[0]"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.append_related[0]"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_tags"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_conditions"));
    assert.ok(badTypes.issues.some((i) => i.code === "UNKNOWN_FIELD" && i.path === "patch.set_step"));

    const missingRefAndId = applyPlaybookEvolutionPatch(
      base,
      { append_sources: [{}, {}], append_related: [{}, {}] },
      { action: "REFINE", changeReason: "Missing ref and id", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(missingRefAndId.ok, false);
    assert.ok(missingRefAndId.issues.some((i) => i.code === "REQUIRED_FIELD" && i.path === "patch.append_sources[0].ref"));
    assert.ok(missingRefAndId.issues.some((i) => i.code === "REQUIRED_FIELD" && i.path === "patch.append_related[0].id"));
    assert.equal(
      missingRefAndId.issues.some((i) => i.code === "DUPLICATE_REF"),
      false,
      "Missing refs must report REQUIRED_FIELD, not bogus DUPLICATE_REF for undefined",
    );

    const nonObjectPatch = applyPlaybookEvolutionPatch(
      base,
      null,
      { action: "REFINE", changeReason: "Null patch", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(nonObjectPatch.ok, false);
    assert.ok(nonObjectPatch.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch"));

    // Replacing required active block with empty array still fails downstream active validation.
    const emptied = applyPlaybookEvolutionPatch(
      base,
      { set_steps: [] },
      { action: "REFINE", changeReason: "Empty steps check", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(emptied.ok, true);
    const emptiedValidation = validatePlaybookContent(emptied.content, {
      title: "Empty Active Steps",
      scope: "private",
      todayIso: "2026-12-14",
    });
    assert.equal(emptiedValidation.ok, false);
  });

  test("escapes raw HTML in snippet examples with dynamic fences, enforces strict types on objections/superseded/related/examples, and validates rubric JSON with zero warnings", () => {
    // 1. A dynamic fence keeps code and multi-line wording literal, line breaks included, and
    //    one-line wording escapes raw HTML.
    const htmlAttackMd = renderPlaybookMarkdown(
      "Snippet Escape Check",
      "Verify snippet escaping.",
      validActiveContent({
        how_to: {
          steps: [
            {
              title: "Step 1",
              detail: "Detail [R1].",
              examples: [
                {
                  kind: "snippet",
                  label: "Code break attempt",
                  style: "code",
                  text: "ok\n```\n<script>alert(1)</script>\n```",
                },
                {
                  kind: "snippet",
                  label: "Prose fence attempt",
                  style: "prose",
                  text: "```\n<img src=x onerror=alert(1)>",
                },
                {
                  kind: "snippet",
                  label: "One-line attempt",
                  text: "Paste <img src=y onerror=alert(1)> here",
                },
              ],
            },
          ],
        },
      }),
    );
    assert.match(htmlAttackMd, /^ {5}````\n {5}ok\n {5}```\n {5}<script>alert\(1\)<\/script>\n {5}```\n {5}````$/m);
    assert.match(htmlAttackMd, /^ {5}````\n {5}```\n {5}<img src=x onerror=alert\(1\)>\n {5}````$/m);
    assert.match(htmlAttackMd, /One-line attempt: Paste &lt;img src=y onerror=alert\(1\)> here/);

    // 2. Wrong-type objections, superseded, related emit INVALID_TYPE; patch rejects bad set_superseded/set_notes.
    const badMeta = validatePlaybookContent(
      validActiveContent({
        objections: "bad",
        superseded: "bad",
        related: "bad",
      }),
      { title: "Bad Types", scope: "private", todayIso: "2026-12-14" },
    );
    assert.equal(badMeta.ok, false);
    assert.ok(badMeta.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "content.objections"));
    assert.ok(badMeta.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "content.superseded"));
    assert.ok(badMeta.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "content.related"));

    const badPatch = applyPlaybookEvolutionPatch(
      validActiveContent(),
      { set_superseded: "bad", set_notes: 123 },
      { action: "REFINE", changeReason: "Type check", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(badPatch.ok, false);
    assert.ok(badPatch.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_superseded"));
    assert.ok(badPatch.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_notes"));

    // 3. Cross-variant null fields on step examples are allowed while non-null cross-fields are rejected.
    const nullCrossOk = validatePlaybookContent(
      validActiveContent({
        how_to: {
          steps: [
            {
              title: "Step 1",
              detail: "Detail.",
              examples: [
                { kind: "compare", label: "Cmp", bad: "Old", good: "New", text: null, style: null },
                { kind: "snippet", label: "Snip", text: "Hello", style: "prose", bad: null, good: null },
              ],
            },
          ],
        },
      }),
      { title: "Null Cross Fields", scope: "private", todayIso: "2026-12-14" },
    );
    assert.equal(nullCrossOk.ok, true);

    const badCross = validatePlaybookContent(
      validActiveContent({
        how_to: {
          steps: [
            {
              title: "Step 1",
              detail: "Detail.",
              examples: [
                { kind: "compare", label: "Cmp", bad: "Old", good: "New", style: "code" },
                { kind: "snippet", label: "Snip", text: "Hello", good: "Disallowed on snippet" },
              ],
            },
          ],
        },
      }),
      { title: "Non-Null Cross Fields", scope: "private", todayIso: "2026-12-14" },
    );
    assert.equal(badCross.ok, false);
    assert.ok(badCross.issues.some((i) => i.code === "INVALID_FIELD" && i.path === "content.how_to.steps[0].examples[0].style"));
    assert.ok(badCross.issues.some((i) => i.code === "INVALID_FIELD" && i.path === "content.how_to.steps[0].examples[1]"));

    // 4. Both JSON examples in plugin/skills/quietwinners-playbook/references/playbook-rubric.md validate with 0 errors and 0 warnings.
    const rubricPath = join(
      dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "..",
      "plugin",
      "skills",
      "quietwinners-playbook",
      "references",
      "playbook-rubric.md",
    );
    const rubricMd = readFileSync(rubricPath, "utf8");
    const rubricExamples = [...rubricMd.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]));
    assert.deepEqual(rubricExamples.map((example) => example.entry_kind), ["tactic", "claim_check"]);
    for (const example of rubricExamples) {
      const check = validatePlaybookContent(example, {
        title: "Rubric Example",
        scope: "private",
        todayIso: "2026-12-14",
      });
      assert.equal(check.ok, true, JSON.stringify(check.issues));
      assert.deepEqual(check.issues, [], `${example.entry_kind} example must produce zero errors/warnings`);
      assert.deepEqual(check.quality_report.warnings, [], `${example.entry_kind} example must produce zero quality warnings`);
    }
  });

  test("keeps claim checks free of work to carry out, and tactics free of verdicts", () => {
    const claim = {
      entry_kind: "claim_check",
      knowledge_status: "proven",
      tags: ["analytics"],
      at_a_glance: { best_for: "Teams that report page views as growth" },
      claim_verdict: {
        statement: "More page views mean the product is growing",
        verdict: "contradicted",
        reasoning: "Page views count loads, so one confused visitor can add ten",
        exceptions: "Page views still help size ad inventory.",
      },
      proof: [
        {
          subject: "example-app.com",
          outcome: "cautionary",
          metric: "Views +60%, sign-ups -4%",
          takeaway: "A redesign split one page into five.",
          quotes: [{ ref: "R1", text: "Page views climbed 60% after splitting the flow, while sign-ups fell 4%." }],
        },
      ],
      sources: [validActiveContent().sources[0]],
      related: [],
    };
    const opts = { title: "Page views are not growth", scope: "private", todayIso: "2026-12-14" };
    const ok = validatePlaybookContent(claim, opts);
    assert.equal(ok.ok, true, JSON.stringify(ok.issues));
    assert.equal(ok.content.claim_verdict?.exceptions, "Page views still help size ad inventory.");

    // Anything to carry out belongs in a separate tactic.
    const tactic = validActiveContent();
    for (const field of ["conditions", "why_it_works", "how_to"]) {
      const res = validatePlaybookContent({ ...claim, [field]: tactic[field] }, opts);
      assert.equal(res.ok, false, field);
      assert.ok(res.issues.some((i) => i.code === "INVALID_FIELD" && i.path === `content.${field}`), field);
    }
    const withSkipIf = validatePlaybookContent(
      { ...claim, at_a_glance: { ...claim.at_a_glance, skip_if: "One afternoon" } },
      opts,
    );
    assert.ok(withSkipIf.issues.some((i) => i.code === "INVALID_FIELD" && i.path === "content.at_a_glance.skip_if"));
    const withVerdict = validatePlaybookContent(validActiveContent({ claim_verdict: claim.claim_verdict }), opts);
    assert.ok(withVerdict.issues.some((i) => i.code === "INVALID_FIELD" && i.path === "content.claim_verdict"));

    // A correction without evidence is not finished.
    const bare = validatePlaybookContent({ ...claim, proof: [] }, opts);
    assert.ok(bare.issues.some((i) => i.code === "INCOMPLETE_PLAYBOOK" && i.path === "content.proof"));

    const md = renderPlaybookMarkdown("Page views are not growth", "Look at sign-ups instead.", ok.content);
    assert.match(md, /- \*\*What is true:\*\* Page views count loads/);
    assert.match(md, /## Evidence/);
    assert.match(md, /## Where it still applies/);
    assert.doesNotMatch(md, /## Steps|Best for/);
  });

  test("checks citations wherever the page shows them, and says which ones it cannot read", () => {
    const opts = { title: "Free calculators", scope: "public", todayIso: "2026-12-14" };
    const base = validActiveContent();
    const proof = (overrides) => [{ ...base.proof[0], ...overrides }];
    const warned = (res, code) => res.issues.filter((i) => i.code === code).map((i) => i.path);

    // An extra source that is never referenced in quotes or text is reported as ORPHAN_SOURCE.
    const withUnusedSource = {
      ...base,
      sources: [
        base.sources[0],
        { ...base.sources[0], ref: "R2", url: "https://example.com/posts/unused" },
      ],
    };
    assert.deepEqual(warned(validatePlaybookContent(withUnusedSource, opts), "ORPHAN_SOURCE"), ["content.sources[1]"]);
    const inMetric = validatePlaybookContent(
      {
        ...withUnusedSource,
        proof: [
          {
            ...base.proof[0],
            metric: "+34% sign-ups [study](R2)",
            quotes: [...base.proof[0].quotes, { ref: "R2", text: "Sign-ups rose 34%." }],
          },
        ],
      },
      opts,
    );
    assert.equal(inMetric.ok, true, JSON.stringify(inMetric.issues));
    assert.deepEqual(warned(inMetric, "ORPHAN_SOURCE"), []);
    for (const content of [
      { ...base, proof: proof({ metric: "+34% [study](R9)" }) },
      { ...base, flow: [{ label: "Search [study](R9)" }, { label: "Result" }] },
      {
        ...base,
        comparison_table: {
          columns: ["Format", "CTR [study](R9)"],
          rows: [{ cells: ["A", "1%"] }, { cells: ["B", "2%"] }],
          quotes: [{ ref: "R1", text: "A 1% vs B 2%." }],
        },
      },
    ]) {
      assert.equal(validatePlaybookContent(content, opts).issues.filter((i) => i.code === "DANGLING_REFERENCE").length, 1);
    }

    // Code is code: neither a code span nor a code snippet cites anything.
    const code = validatePlaybookContent(
      {
        ...base,
        why_it_works: ["Read `rows[R9]` and `[text](https://example.com)` as code."],
        how_to: {
          steps: [
            { ...base.how_to.steps[0], examples: [{ kind: "snippet", label: "Lookup", style: "code", text: "rows[R9]" }] },
            base.how_to.steps[1],
          ],
        },
      },
      opts,
    );
    assert.deepEqual(code.issues, []);

    // A whole clause can carry the link, and it cites the source it points to.
    for (const length of [120, 121, 400]) {
      const words = "w".repeat(length);
      const linked = validatePlaybookContent(
        { ...withUnusedSource, how_to: { steps: [{ ...base.how_to.steps[0], detail: `Read [${words}](R2) first.` }, base.how_to.steps[1]] } },
        opts,
      );
      assert.deepEqual([linked.ok, linked.issues], [true, []], String(length));
      assert.equal(stripCitationTags(`Read [${words}](R2) first.`), `Read ${words} first.`);
    }

    const unreadable = ["[policy](R1, R2)", "[policy](https://example.com/policy)", "[R1-R3]", `[${"w".repeat(401)}](R1)`];
    for (const token of unreadable) {
      const res = validatePlaybookContent({ ...base, why_it_works: [`It ranks well, see ${token}.`] }, opts);
      assert.deepEqual(warned(res, "MALFORMED_CITATION"), ["content.why_it_works[0]"], token);
      assert.equal(res.ok, true);
    }
    const fine = validatePlaybookContent({ ...base, why_it_works: ["It ranks well, see [their `noindex` policy](R1)."] }, opts);
    assert.deepEqual(fine.issues, []);

    // Text people copy or scan stays free of inline source links.
    const tagged = validatePlaybookContent(
      {
        ...base,
        proof: proof({ subject: "calcexample.com [post](R1)" }),
        how_to: { steps: [{ ...base.how_to.steps[0], examples: [{ kind: "compare", label: "Button", bad: "Sign up [post](R1)", good: "Save result" }] }] },
      },
      { ...opts, title: "Free calculators [post](R1)", summary: "Build one [post](R1)." },
    );
    assert.equal(tagged.ok, true, JSON.stringify(tagged.issues));
    assert.deepEqual(warned(tagged, "MISPLACED_CITATION"), [
      "title",
      "summary",
      "content.proof[0].subject",
      "content.how_to.steps[0].examples[0].bad",
    ]);

    // A bracketed word in a title can be the user's own, so it never blocks the save.
    const bracketed = validatePlaybookContent(base, { ...opts, title: "Launch notes [R2 beta]" });
    assert.equal(bracketed.ok, true, JSON.stringify(bracketed.issues));
    assert.deepEqual(warned(bracketed, "MISPLACED_CITATION"), ["title"]);

    const { conditions: _conditions, ...unconditioned } = base;
    assert.deepEqual(warned(validatePlaybookContent(unconditioned, opts), "MISSING_CONDITIONS"), ["content.conditions"]);
  });

  test("falls back to a plain body sentence when an entry has no summary", () => {
    const tactic = validActiveContent();
    assert.match(derivePrivatePlaybookSummary("T", playbookLeadText(tactic)), /^Free single-purpose calculators .* fuller workflow\.$/);
    const claim = {
      ...tactic,
      why_it_works: [],
      how_to: { steps: [] },
      claim_verdict: { statement: "Views are growth", verdict: "contradicted", reasoning: "Views count [loads](R1), not people [R1, R2] [Inference]." },
    };
    assert.equal(derivePrivatePlaybookSummary("T", playbookLeadText(claim)), "Views count loads, not people.");
    assert.equal(derivePrivatePlaybookSummary("T", playbookLeadText({ ...claim, claim_verdict: undefined })), "T");
  });

  test("allows thorough complex playbooks without imposing per-field word or list length warnings", () => {
    const opts = { scope: "private", todayIso: "2026-12-20" };
    const words = (n) => Array.from({ length: n }, () => "word").join(" ");
    const cjk = (n) => "\u5b57".repeat(n);
    const bareSteps = validActiveContent().how_to.steps.map(({ id: _id, ...rest }) => rest);

    const thorough = validatePlaybookContent(
      validActiveContent({
        why_it_works: [words(65), words(60)],
        proof: Array.from({ length: 5 }, () => validActiveContent().proof[0]),
        how_to: { steps: [...bareSteps, ...bareSteps, ...bareSteps, { ...bareSteps[0], caution: cjk(100) }] },
      }),
      { ...opts, title: `${cjk(26)} AI ${cjk(6)}`, summary: cjk(120) },
    );
    assert.equal(thorough.ok, true, JSON.stringify(thorough.issues));
    assert.deepEqual(thorough.quality_report.warnings, []);
  });

  test("keeps the official base on private copies only, moves it with set_upstream, and records it on forks", () => {
    const base = validActiveContent();
    const withBase = { ...base, upstream: { playbook_id: "pb_free_tools", version: 3 } };

    const privateRes = validatePlaybookContent(withBase, { scope: "private", todayIso: "2026-12-18" });
    assert.equal(privateRes.ok, true, JSON.stringify(privateRes.issues));
    assert.deepEqual(privateRes.content.upstream, { playbook_id: "pb_free_tools", version: 3 });
    assert.deepEqual(extractPlaybookContentMeta(privateRes.content).upstream, { playbook_id: "pb_free_tools", version: 3 });

    const publicRes = validatePlaybookContent(withBase, { scope: "public", todayIso: "2026-12-18" });
    assert.ok(publicRes.issues.some((i) => i.path === "content.upstream" && i.code === "INVALID_FIELD"));

    const badVersion = validatePlaybookContent({ ...base, upstream: { playbook_id: "pb_free_tools", version: 0 } }, { scope: "private", todayIso: "2026-12-18" });
    assert.ok(badVersion.issues.some((i) => i.path === "content.upstream.version"));
    assert.equal(validatePlaybookContent({ ...base, upstream: null }, { scope: "private", todayIso: "2026-12-18" }).content.upstream, undefined);

    const moved = applyPlaybookEvolutionPatch(privateRes.content, { set_upstream: { playbook_id: "pb_free_tools", version: 5 } }, {
      action: "REFINE",
      changeReason: "Merged the official update",
      todayIso: "2026-12-18",
    });
    assert.equal(moved.ok, true);
    assert.deepEqual(moved.content.upstream, { playbook_id: "pb_free_tools", version: 5 });
    const kept = applyPlaybookEvolutionPatch(moved.content, { set_notes: "still mine" }, {
      action: "REFINE",
      changeReason: "Own note",
      todayIso: "2026-12-18",
    });
    assert.deepEqual(kept.content.upstream, { playbook_id: "pb_free_tools", version: 5 }, "other patches keep the base");
    const cleared = applyPlaybookEvolutionPatch(kept.content, { set_upstream: null }, {
      action: "REFINE",
      changeReason: "Detached from the official playbook",
      todayIso: "2026-12-18",
    });
    assert.equal(cleared.content.upstream, undefined);
    const rejected = applyPlaybookEvolutionPatch(kept.content, { set_upstream: { playbook_id: "pb_free_tools", version: 1.5 } }, {
      action: "REFINE",
      changeReason: "Bad version",
      todayIso: "2026-12-18",
    });
    assert.equal(rejected.ok, false);

    const forked = buildForkedPlaybookContent("pb_free_tools", base, "2026-12-18", 4);
    assert.deepEqual(forked.upstream, { playbook_id: "pb_free_tools", version: 4 });
    assert.equal(buildForkedPlaybookContent("pb_free_tools", withBase, "2026-12-18").upstream, undefined, "no version, no base");
  });

  test("records judgments about official playbooks on private entries only, with one per official playbook", () => {
    const base = validActiveContent();
    const relations = [
      { playbook_id: "pb_free_tools", version: 3, relation: "replaces", reason: "Our own run replaces it [R1]" },
      { playbook_id: "pb_old_seo", version: 1, relation: "disproves", reason: "The platform removed the feature" },
    ];
    const privateRes = validatePlaybookContent({ ...base, official_relations: relations }, { scope: "private", todayIso: "2026-12-18" });
    assert.equal(privateRes.ok, true, JSON.stringify(privateRes.issues));
    assert.deepEqual(privateRes.content.official_relations, relations);
    assert.deepEqual(extractPlaybookContentMeta(privateRes.content).official_relations, [
      { playbook_id: "pb_free_tools", version: 3, relation: "replaces" },
      { playbook_id: "pb_old_seo", version: 1, relation: "disproves" },
    ]);

    const publicRes = validatePlaybookContent({ ...base, official_relations: relations }, { scope: "public", todayIso: "2026-12-18" });
    assert.ok(publicRes.issues.some((i) => i.path === "content.official_relations" && i.code === "INVALID_FIELD"));

    // A copy cannot judge its own official base.
    const ownBase = validatePlaybookContent(
      { ...base, upstream: { playbook_id: "pb_free_tools", version: 2 }, official_relations: relations },
      { scope: "private", todayIso: "2026-12-18" },
    );
    assert.ok(ownBase.issues.some((i) => i.path === "content.official_relations" && i.code === "INVALID_FIELD"));

    const issues = [];
    const parsed = parsePlaybookOfficialRelations(
      [
        relations[0],
        { ...relations[0], reason: "Same playbook twice" },
        { playbook_id: "pb_x", version: 0, relation: "replaces", reason: "Bad version" },
        { playbook_id: "pb_y", version: 1, relation: "partly", reason: "Bad relation" },
        { playbook_id: "pb_z", version: 1, relation: "duplicates", reason: "no" },
      ],
      "patch.set_official_relations",
      issues,
    );
    assert.deepEqual(parsed.map((item) => item.playbook_id), ["pb_free_tools"]);
    assert.deepEqual(
      issues.map((i) => i.code),
      ["DUPLICATE_ITEM", "INVALID_TYPE", "INVALID_ENUM", "REQUIRED_FIELD"],
    );

    const set = applyPlaybookEvolutionPatch(privateRes.content, { set_official_relations: [relations[1]], mark_official_checked: true }, {
      action: "CHECK",
      changeReason: "Checked against the new official playbooks",
      todayIso: "2026-12-18",
    });
    assert.equal(set.ok, true, JSON.stringify(set.ok ? [] : set.issues));
    assert.deepEqual(set.content.official_relations, [relations[1]]);
    assert.equal(set.content.history.at(-1).action, "CHECK");
    const cleared = applyPlaybookEvolutionPatch(set.content, { set_official_relations: null }, {
      action: "REFINE",
      changeReason: "Dropped the judgment",
      todayIso: "2026-12-18",
    });
    assert.equal(cleared.content.official_relations, undefined);
    const badMark = applyPlaybookEvolutionPatch(set.content, { mark_official_checked: false }, {
      action: "CHECK",
      changeReason: "Wrong flag",
      todayIso: "2026-12-18",
    });
    assert.equal(badMark.ok, false);
    const judgesBase = applyPlaybookEvolutionPatch(
      set.content,
      { set_upstream: { playbook_id: "pb_old_seo", version: 1 } },
      { action: "REFINE", changeReason: "Rebased on the disproved playbook", todayIso: "2026-12-18" },
    );
    assert.equal(judgesBase.ok, false);

    // Archiving and restoring leave their reason in the history without touching anything else.
    const archived = recordPlaybookHistory(set.content, { action: "ARCHIVE", summary: "Merged into pb_free_tools", todayIso: "2026-12-18T10:00:00Z" });
    assert.deepEqual(archived.history.at(-1), { at: "2026-12-18", action: "ARCHIVE", summary: "Merged into pb_free_tools" });
    assert.deepEqual(archived.official_relations, set.content.official_relations);
    assert.equal(set.content.history.at(-1).action, "CHECK", "the input is not changed");
    const reread = validatePlaybookContent(archived, { scope: "private", todayIso: "2026-12-18" });
    assert.equal(reread.ok, true, JSON.stringify(reread.issues));
  });

  test("checks duplicates on what a playbook was distilled from, not on references many share", () => {
    const content = {
      sources: [
        { ref: "R1", url: "https://blog.example.com/trial-test?utm_source=x", origin: "controlled_test" },
        { ref: "R2", url: "https://founder.example.com/post", origin: "author_claim" },
        { ref: "R3", url: "https://docs.payments.example/trials", origin: "official_doc" },
        { ref: "R4", url: "https://app.example.com/pricing", origin: "observed_external" },
        { ref: "R5", url: "https://research.example.org/study", origin: "observed_external" },
        { ref: "R6", url: null, origin: "first_party_internal", locator: "Launch notes" },
      ],
    };
    assert.deepEqual(playbookDedupeSourceUrls(content), [
      "https://blog.example.com/trial-test",
      "https://founder.example.com/post",
    ]);
    // With no write-up to go by, the pages seen live count, and after them the official docs.
    const from = (...kinds) => playbookDedupeSourceUrls({ sources: content.sources.filter((src) => kinds.includes(src.origin)) });
    assert.deepEqual(from("official_doc", "observed_external"), [
      "https://app.example.com/pricing",
      "https://research.example.org/study",
    ]);
    assert.deepEqual(from("official_doc"), ["https://docs.payments.example/trials"]);
    assert.deepEqual(playbookDedupeSourceUrls(null), []);

    const existing = [
      { id: "p1", title: "Give annual plans the longest trial", source_urls: ["https://founder.example.com/post", "https://docs.payments.example/trials", "https://app.example.com/pricing"] },
    ];
    // Sharing only an official doc and a live page is not a duplicate.
    const other = {
      sources: [content.sources[2], content.sources[3], { ref: "R3", url: "https://another.example.com/case", origin: "author_claim" }],
    };
    assert.equal(
      detectDuplicatePlaybook({ title: "Remind trial users before the first charge", source_urls: playbookDedupeSourceUrls(other) }, existing),
      null,
    );
    // Distilling a second tactic with a distinct title from the same article no longer blocks;
    // instead findSameSourcePlaybooks surfaces the prior entry non-blockingly.
    assert.equal(
      detectDuplicatePlaybook({ title: "Something else entirely", source_urls: playbookDedupeSourceUrls(content) }, existing),
      null,
    );
    const sameSrc = findSameSourcePlaybooks({ source_urls: playbookDedupeSourceUrls(content) }, existing);
    assert.equal(sameSrc.length, 1);
    assert.equal(sameSrc[0].private_playbook_id, "p1");
  });

  test("asks public entries to quote every outside page they cite, and reminds past 1,500 quoted chars per source", () => {
    const outside = (extra = {}) => ({
      ref: "R1",
      title: "How Free Calculators Drove 120k Monthly Visits",
      author: "Jamie Founder",
      publisher: "Indie Growth Notes",
      url: "https://example.com/posts/free-calculators",
      origin: "author_claim",
      published_at: "2026-09-14",
      verified_at: "2026-12-12",
      ...extra,
    });
    const base = validActiveContent();
    const withSecondUnquoted = validatePlaybookContent(
      {
        ...base,
        sources: [
          outside({ ref: "R1" }),
          outside({ ref: "R2", url: "https://example.com/posts/second-article", title: "Second Article" }),
        ],
        why_it_works: ["Referenced [R2] in prose without any verbatim quote."],
      },
      {
        title: "Ship standalone calculators",
        summary: "Build free calculators that rank for task searches.",
        scope: "public",
        todayIso: "2026-12-18",
      },
    );
    assert.equal(withSecondUnquoted.ok, false);
    assert.ok(
      withSecondUnquoted.issues.some((i) => i.code === "MISSING_QUOTES" && i.path === "content.sources[1]"),
      JSON.stringify(withSecondUnquoted.issues),
    );

    // Past 1,500 characters from one source, counted across every field that quotes it, comes a reminder. It holds nothing back.
    const quoting = (inProof, scope = "public") =>
      validatePlaybookContent(
        {
          ...base,
          why_it_works_quotes: [{ ref: "R1", text: "w".repeat(500) }],
          proof: [
            {
              ...base.proof[0],
              quotes: [
                { ref: "R1", text: "a".repeat(500) },
                { ref: "R1", text: "b".repeat(inProof - 500) },
              ],
            },
          ],
        },
        {
          title: "Ship standalone calculators",
          summary: "Build free calculators that rank for task searches.",
          scope,
          todayIso: "2026-12-18",
        },
      );
    const longQuotes = (result) => result.issues.filter((i) => i.code === "LONG_QUOTES");
    assert.deepEqual(longQuotes(quoting(1_000)), []);
    const over = quoting(1_001);
    assert.equal(over.ok, true, JSON.stringify(over.issues));
    assert.deepEqual(longQuotes(over).map((i) => [i.severity, i.path]), [["warning", "content.sources[0]"]]);
    assert.match(longQuotes(over)[0].message, /The quotes from R1 come to 1501 characters/);
    assert.deepEqual(longQuotes(quoting(1_001, "private")), [], "a private playbook gets none");
  });

  test("3.0.0 intake rules: claim_check L4/L5 multi-source gate, deprecated fields, literal \\n unescape, stable step IDs, legacy reads, and my_notes validation", () => {
    const base = validActiveContent();

    // 1. Single-source L4/L5 active claim_check is rejected; 2 sources passes; draft with 1 source passes.
    const singleSourceClaim = {
      entry_kind: "claim_check",
      knowledge_status: "proven",
      tags: ["analytics"],
      at_a_glance: { best_for: "Teams relying on a single founder post" },
      claim_verdict: {
        statement: "Long trials always convert worse than short trials",
        verdict: "contradicted",
        reasoning: "One author claimed short trials beat long trials in their store.",
      },
      proof: [
        {
          subject: "Example App",
          outcome: "cautionary",
          takeaway: "Reported 7-day trials beat 14-day trials.",
          quotes: [{ ref: "R1", text: "7-day trials beat 14-day trials in our Q2 test." }],
        },
      ],
      sources: [
        {
          ref: "R1",
          title: "Single Founder Post",
          author: "Alex",
          publisher: "X",
          url: "https://example.com/post-1",
          origin: "author_claim",
          published_at: "2026-10-01",
          verified_at: "2026-12-12",
        },
      ],
    };
    const claimFail = validatePlaybookContent(singleSourceClaim, { title: "Trial Length Claim", scope: "private" });
    assert.equal(claimFail.ok, false);
    assert.ok(claimFail.issues.some((i) => i.code === "INCOMPLETE_PLAYBOOK" && i.path === "content.sources"));

    const claimDraftOk = validatePlaybookContent(
      { ...singleSourceClaim, knowledge_status: "idea" },
      { title: "Trial Length Claim Draft", scope: "private" },
    );
    assert.equal(claimDraftOk.ok, true, JSON.stringify(claimDraftOk.issues));

    const claimTwoSourcesOk = validatePlaybookContent(
      {
        ...singleSourceClaim,
        sources: [
          ...singleSourceClaim.sources,
          {
            ref: "R2",
            title: "Second Independent Post",
            author: "Sam",
            publisher: "Blog",
            url: "https://example.org/post-2",
            origin: "author_claim",
            published_at: "2026-11-01",
            verified_at: "2026-12-12",
          },
        ],
        proof: [
          {
            ...singleSourceClaim.proof[0],
            quotes: [
              ...singleSourceClaim.proof[0].quotes,
              { ref: "R2", text: "Observed the same pattern on our annual subscription funnel." },
            ],
          },
        ],
      },
      { title: "Trial Length Claim Multi-Source", scope: "private" },
    );
    assert.equal(claimTwoSourcesOk.ok, true, JSON.stringify(claimTwoSourcesOk.issues));

    // 2. Literal \n unescaping in examples (non-code converts; code preserves literal \n).
    const withEscapedNewlines = validActiveContent({
      how_to: {
        steps: [
          {
            title: "Use templates",
            examples: [
              {
                kind: "compare",
                label: "Email copy",
                bad: "Hi there,\\nBuy now.",
                good: "Hi there,\\r\\nHere is your report.",
              },
              {
                kind: "snippet",
                label: "Prose checklist",
                style: "prose",
                text: "Line 1\\nLine 2",
              },
              {
                kind: "snippet",
                label: "Regex code",
                style: "code",
                text: 'const lines = text.split("\\n");',
              },
            ],
          },
        ],
      },
    });
    const nlRes = validatePlaybookContent(withEscapedNewlines, { title: "Newline Unescape", scope: "private" });
    assert.equal(nlRes.ok, true, JSON.stringify(nlRes.issues));
    const ex = nlRes.content.how_to.steps[0].examples;
    assert.equal(ex[0].bad, "Hi there,\nBuy now.");
    assert.equal(ex[0].good, "Hi there,\nHere is your report.");
    assert.equal(ex[1].text, "Line 1\nLine 2");
    assert.equal(ex[2].text, 'const lines = text.split("\\n");');

    // 4. Stable step IDs: assigned monotonically, preserved on edit, deleted IDs never reused, note fallback to null.
    const noIdSteps = validActiveContent({
      how_to: {
        steps: [{ title: "Step A" }, { title: "Step B" }, { title: "Step C" }],
      },
    });
    const created = validatePlaybookContent(noIdSteps, { title: "Step IDs", scope: "private" });
    assert.equal(created.ok, true);
    assert.deepEqual(
      created.content.how_to.steps.map((s) => s.id),
      ["s1", "s2", "s3"],
    );
    const reserved = new Set(["s1", "s2", "s3"]);
    const evolved = applyPlaybookEvolutionPatch(
      created.content,
      {
        set_steps: [
          { id: "s1", title: "Step A updated" },
          { id: "s3", title: "Step C kept" },
          { title: "Step D added" },
        ],
      },
      { action: "REFINE", changeReason: "Remove s2 and add Step D", todayIso: "2026-12-20", reservedStepIds: reserved },
    );
    assert.equal(evolved.ok, true);
    assert.deepEqual(
      evolved.content.how_to.steps.map((s) => s.id),
      ["s1", "s3", "s4"],
    );
    const reconciled = reconcileMyNotesStepIds(
      [
        {
          playbook_id: "local_pb_steps",
          playbook_scope: "private",
          project_id: null,
          step_notes: [
            { step_id: "s1", note: "Stays on s1" },
            { step_id: "s2", note: "Deleted step falls back to playbook level" },
          ],
          first_test: null,
          runs: [],
          updated_at: "2026-12-20T00:00:00Z",
        },
      ],
      evolved.content.how_to.steps,
    );
    assert.deepEqual(
      reconciled[0].step_notes.map((n) => n.step_id),
      ["s1", null],
    );

    // 5. validatePlaybookMyNotes validates structure, rejects runs+append_runs conflict and secrets.
    const notesOk = validatePlaybookMyNotes({
      project_id: "proj_1",
      step_notes: [
        {
          step_id: "s1",
          note: "Apply to pricing calculator",
          examples: [{ kind: "snippet", label: "CTA", text: "Line 1\\nLine 2" }],
        },
      ],
      first_test: { experiment: "Ship 1 page", kill_criteria: "Under 10 clicks in 14 days" },
      append_runs: [{ date: "2026-12-20", outcome: "positive", summary: "Got 12 signups in week 1." }],
    });
    assert.equal(notesOk.ok, true, JSON.stringify(notesOk.issues));
    assert.equal(notesOk.hasRuns, true);
    assert.equal(notesOk.notes.step_notes[0].examples[0].text, "Line 1\nLine 2");

    const notesConflict = validatePlaybookMyNotes({
      runs: [{ date: "2026-12-20", outcome: "positive", summary: "Run 1" }],
      append_runs: [{ date: "2026-12-20", outcome: "mixed", summary: "Run 2" }],
    });
    assert.equal(notesConflict.ok, false);
  });
});

describe("@quietwinners/core/playbook version labels", () => {
  test("reads and writes major.minor labels and rejects anything else", () => {
    assert.deepEqual(parsePlaybookVersionLabel("1.0"), { major: 1, minor: 0 });
    assert.deepEqual(parsePlaybookVersionLabel("2.10"), { major: 2, minor: 10 });
    assert.deepEqual(parsePlaybookVersionLabel("02.3"), { major: 2, minor: 3 });
    assert.deepEqual(parsePlaybookVersionLabel("0.0"), { major: 0, minor: 0 });
    for (const bad of [
      "",
      "1",
      "1.",
      ".1",
      "1.0.0",
      "v2.1",
      " 2.1",
      "2.1 ",
      "2,1",
      "-1.0",
      "1.-1",
      "+1.0",
      "1e3.0",
      "2.1a",
      "99999999999999999999.1",
      null,
      undefined,
      2.1,
      {},
    ]) {
      assert.equal(parsePlaybookVersionLabel(bad), null, String(bad));
    }
    assert.equal(FIRST_PLAYBOOK_VERSION_LABEL, "1.0");
    assert.equal(formatPlaybookVersionLabel({ major: 3, minor: 0 }), "3.0");
    assert.equal(formatPlaybookVersionLabel(parsePlaybookVersionLabel("02.30")), "2.30");
    for (const bad of [
      { major: -1, minor: 0 },
      { major: 1, minor: 0.5 },
      { major: Number.NaN, minor: 0 },
      { major: 1, minor: Number.POSITIVE_INFINITY },
      { major: 2 ** 60, minor: 0 },
    ]) {
      assert.throws(() => formatPlaybookVersionLabel(bad), RangeError, JSON.stringify(bad));
    }
  });

  test("raises the major number for corrections and scope changes, the minor number for additions, and nothing for wording", () => {
    assert.equal(nextPlaybookVersionLabel(null, null), "1.0");
    assert.equal(nextPlaybookVersionLabel(null, "correction"), "1.0", "a first version is 1.0 whatever the type");
    assert.equal(nextPlaybookVersionLabel("2.1", "addition"), "2.2");
    assert.equal(nextPlaybookVersionLabel("2.9", "addition"), "2.10");
    assert.equal(nextPlaybookVersionLabel("2.1", "correction"), "3.0");
    assert.equal(nextPlaybookVersionLabel("2.1", "scope"), "3.0");
    assert.equal(nextPlaybookVersionLabel("2.1", "wording"), "2.1");
    assert.equal(nextPlaybookVersionLabel("2.1", null), "2.1", "no content change keeps the label");
    assert.equal(nextPlaybookVersionLabel("02.01", null), "2.1", "a kept label comes back in its plain form");
    assert.throws(() => nextPlaybookVersionLabel("v2", "addition"), RangeError);
    assert.throws(() => nextPlaybookVersionLabel("", null), RangeError);
    assert.throws(() => nextPlaybookVersionLabel("2.1", "major"), RangeError);
    assert.throws(() => nextPlaybookVersionLabel("2.1", "new"), RangeError, "official-only change types do not apply");

    let label = nextPlaybookVersionLabel(null, null);
    const seen = [label];
    for (const change of ["addition", "addition", "correction", "wording", "addition", "scope", null]) {
      label = nextPlaybookVersionLabel(label, change);
      seen.push(label);
    }
    assert.deepEqual(seen, ["1.0", "1.1", "1.2", "2.0", "2.0", "2.1", "3.0", "3.0"]);
  });

  test("rolls back with a minor step inside the same major version and a major step across major versions", () => {
    assert.equal(rollbackChangeType("2.1", "2.4"), "addition");
    assert.equal(nextPlaybookVersionLabel("2.4", rollbackChangeType("2.1", "2.4")), "2.5");
    assert.equal(rollbackChangeType("2.1", "3.2"), "correction");
    assert.equal(nextPlaybookVersionLabel("3.2", rollbackChangeType("2.1", "3.2")), "4.0");
    assert.equal(rollbackChangeType("1.3", "1.3"), "addition", "returning to the same label still makes a new version");
    assert.equal(nextPlaybookVersionLabel("1.3", rollbackChangeType("1.3", "1.3")), "1.4");
    assert.equal(rollbackChangeType("3.0", "2.5"), "correction", "a hand-edited label above the current one still moves forward");
    assert.equal(nextPlaybookVersionLabel("2.5", rollbackChangeType("3.0", "2.5")), "3.0");
    assert.equal(rollbackChangeType("02.1", "2.4"), "addition", "labels compare by number");
    assert.throws(() => rollbackChangeType("x", "2.1"), RangeError);
    assert.throws(() => rollbackChangeType("2.1", ""), RangeError);
  });

  test("names the four change types", () => {
    assert.deepEqual([...PLAYBOOK_CHANGE_TYPES], ["wording", "addition", "correction", "scope"]);
    for (const type of PLAYBOOK_CHANGE_TYPES) assert.equal(isPlaybookChangeType(type), true, type);
    for (const bad of ["new", "withdrawal", "Addition", "", null, undefined, 1]) {
      assert.equal(isPlaybookChangeType(bad), false, String(bad));
    }
  });
});

describe("@quietwinners/core/playbook review regression coverage", () => {
  test("merges step_notes per step_id without dropping unmentioned steps and supports explicit single-step clear", () => {
    const first = mergePlaybookMyNotes(
      null,
      {
        step_notes: [
          { step_id: "s1", note: "Note for s1" },
          { step_id: "s2", note: "Note for s2" },
        ],
      },
      { playbookId: "local_pb_demo", playbookScope: "private", projectId: "proj_1", nowIso: "2026-12-20T00:00:00Z" },
    );
    assert.deepEqual(
      first?.step_notes.map((s) => s.step_id),
      ["s1", "s2"],
    );

    // Adding s3 preserves s1 and s2 intact.
    const added = mergePlaybookMyNotes(
      first,
      { step_notes: [{ step_id: "s3", note: "Note for s3" }] },
      { playbookId: "local_pb_demo", playbookScope: "private", projectId: "proj_1", nowIso: "2026-12-20T01:00:00Z" },
    );
    assert.deepEqual(
      added?.step_notes.map((s) => [s.step_id, s.note]),
      [
        ["s1", "Note for s1"],
        ["s2", "Note for s2"],
        ["s3", "Note for s3"],
      ],
    );

    // Explicit clear tombstone deletes only s2 while keeping s1 and s3.
    const clearedOne = mergePlaybookStepNotes(added.step_notes, [{ step_id: "s2" }]);
    assert.deepEqual(
      clearedOne.map((s) => s.step_id),
      ["s1", "s3"],
    );

    // Passing [] clears all step_notes.
    assert.deepEqual(mergePlaybookStepNotes(added.step_notes, []), []);
  });

  test("aligns unnumbered steps by exact title on full-content replacement and rejects deleted/duplicate/invalid step IDs in set_steps", () => {
    const previous = [
      { id: "s1", title: "Step A" },
      { id: "s2", title: "Step B" },
    ];
    // Inserting a new step in the middle without IDs must NOT steal s2 from Step B.
    const aligned = alignPlaybookStepIds(
      [{ title: "Step A" }, { title: "Inserted Middle" }, { title: "Step B" }],
      previous,
      new Set(["s1", "s2", "s3"]),
    );
    assert.deepEqual(
      aligned.map((s) => [s.id, s.title]),
      [
        ["s1", "Step A"],
        ["s4", "Inserted Middle"],
        ["s2", "Step B"],
      ],
    );

    // Legacy unnumbered content receives sequential s1, s2 on read.
    const legacySteps = ensurePlaybookStepIds(
      validActiveContent({ how_to: { steps: [{ title: "First" }, { title: "Second" }] } }),
    );
    assert.deepEqual(
      legacySteps.how_to.steps.map((s) => s.id),
      ["s1", "s2"],
    );

    // validateMyNotesStepIds rejects unknown step_id and lists valid IDs.
    const badStepIssues = validateMyNotesStepIds(
      { step_notes: [{ step_id: "s99", note: "Bad step" }] },
      legacySteps.how_to.steps,
    );
    assert.equal(badStepIssues.length, 1);
    assert.equal(badStepIssues[0].code, "UNKNOWN_STEP_ID");
    assert.match(badStepIssues[0].message, /s1, s2/);

    // patch.set_steps rejects deleted, unknown, duplicate, and malformed step IDs; append_steps rejects explicit id.
    const base = validActiveContent({
      how_to: {
        steps: [
          { id: "s1", title: "Step 1" },
          { id: "s3", title: "Step 3" },
        ],
      },
    });
    const reusedDeleted = applyPlaybookEvolutionPatch(
      base,
      { set_steps: [{ id: "s1", title: "Step 1" }, { id: "s2", title: "Hijacked deleted s2" }] },
      { action: "REFINE", changeReason: "Try reusing s2", todayIso: "2026-12-20T00:00:00Z", reservedStepIds: new Set(["s1", "s2", "s3"]) },
    );
    assert.equal(reusedDeleted.ok, false);
    assert.ok(reusedDeleted.issues.some((i) => i.code === "INVALID_STEP_ID" && i.path === "patch.set_steps[1].id"));

    const dupSet = applyPlaybookEvolutionPatch(
      base,
      { set_steps: [{ id: "s1", title: "A" }, { id: "s1", title: "B" }] },
      { action: "REFINE", changeReason: "Duplicate id", todayIso: "2026-12-20T00:00:00Z" },
    );
    assert.equal(dupSet.ok, false);
    assert.ok(dupSet.issues.some((i) => i.code === "DUPLICATE_STEP_ID"));

    const malformedSet = applyPlaybookEvolutionPatch(
      base,
      { set_steps: [{ id: "BAD ID!", title: "A" }] },
      { action: "REFINE", changeReason: "Bad id", todayIso: "2026-12-20T00:00:00Z" },
    );
    assert.equal(malformedSet.ok, false);
    assert.ok(malformedSet.issues.some((i) => i.code === "INVALID_VALUE" && i.path === "patch.set_steps[0].id"));

    const appendWithId = applyPlaybookEvolutionPatch(
      base,
      { append_steps: [{ id: "s4", title: "New" }] },
      { action: "REFINE", changeReason: "Explicit id on append", todayIso: "2026-12-20T00:00:00Z" },
    );
    assert.equal(appendWithId.ok, false);
    assert.ok(appendWithId.issues.some((i) => i.code === "INVALID_FIELD" && i.path === "patch.append_steps[0].id"));
  });

  test("asks for a second source when a proven claim_check rests on one author (duplicate URL, unquoted second source)", () => {
    const baseSource = {
      ref: "R1",
      title: "Author blog post",
      author: "Founder",
      publisher: "Blog",
      url: "https://example.com/myth-post?utm_source=x",
      origin: "author_claim",
      published_at: "2026-10-01",
      verified_at: "2026-12-14",
    };
    const makeClaim = (overrides) => ({
      entry_kind: "claim_check",
      knowledge_status: "proven",
      tags: ["analytics"],
      at_a_glance: { best_for: "Teams testing the myth" },
      claim_verdict: {
        statement: "Long forms always cut conversions",
        verdict: "contradicted",
        reasoning: "One post reported flat conversions.",
      },
      proof: [
        {
          subject: "Example Store",
          outcome: "cautionary",
          takeaway: "Reported no drop.",
          quotes: [{ ref: "R1", text: "Conversions stayed flat across both forms." }],
        },
      ],
      sources: [baseSource],
      related: [],
      ...overrides,
    });

    // 1. One author alone does not prove it, and the message says which status fits instead.
    const oneAuthor = validatePlaybookContent(makeClaim({}), {
      title: "One Author Myth",
      scope: "private",
      todayIso: "2026-12-14",
    });
    assert.equal(oneAuthor.ok, false);
    assert.match(
      oneAuthor.issues.find((i) => i.code === "INCOMPLETE_PLAYBOOK" && i.path === "content.sources")?.message ?? "",
      /With one, its status is has_cases\.$/,
    );
    const asCases = validatePlaybookContent(makeClaim({ knowledge_status: "has_cases" }), {
      title: "One Author Myth",
      scope: "private",
      todayIso: "2026-12-14",
    });
    assert.equal(asCases.ok, true, JSON.stringify(asCases.issues));
    // A test or an official rule settles it with one source.
    for (const origin of ["controlled_test", "official_doc", "observed_external"]) {
      const settled = validatePlaybookContent(makeClaim({ sources: [{ ...baseSource, origin }] }), {
        title: "Settled Myth",
        scope: "private",
        todayIso: "2026-12-14",
      });
      assert.equal(settled.ok, true, origin);
    }

    // 2. Duplicating the same URL (even with different query params) under R1 and R2 must still be rejected.
    const sameUrlTwice = validatePlaybookContent(
      makeClaim({
        sources: [baseSource, { ...baseSource, ref: "R2", url: "https://example.com/myth-post/?utm_medium=y" }],
        proof: [
          {
            subject: "Example Store",
            outcome: "cautionary",
            takeaway: "Reported no drop.",
            quotes: [
              { ref: "R1", text: "Conversions stayed flat across both forms." },
              { ref: "R2", text: "Both variants finished at 4.1%." },
            ],
          },
        ],
      }),
      { title: "Same URL Twice Myth", scope: "private", todayIso: "2026-12-14" },
    );
    assert.equal(sameUrlTwice.ok, false);
    assert.ok(sameUrlTwice.issues.some((i) => i.code === "INCOMPLETE_PLAYBOOK" && i.path === "content.sources"));

    // 3. Second distinct URL that is NOT quoted must still be rejected.
    const unquotedSecond = validatePlaybookContent(
      makeClaim({
        sources: [baseSource, { ...baseSource, ref: "R2", url: "https://second.example.org/other-post" }],
      }),
      { title: "Unquoted Second Myth", scope: "private", todayIso: "2026-12-14" },
    );
    assert.equal(unquotedSecond.ok, false);
    assert.ok(unquotedSecond.issues.some((i) => i.code === "INCOMPLETE_PLAYBOOK" && i.path === "content.sources"));

    // 4. Two distinct URLs, both quoted -> passes.
    const twoQuotedDistinct = validatePlaybookContent(
      makeClaim({
        sources: [baseSource, { ...baseSource, ref: "R2", url: "https://second.example.org/other-post" }],
        proof: [
          {
            subject: "Example Store",
            outcome: "cautionary",
            takeaway: "Both posts reported flat conversion.",
            quotes: [
              { ref: "R1", text: "Conversions stayed flat across both forms." },
              { ref: "R2", text: "Adding two fields made no measurable difference." },
            ],
          },
        ],
      }),
      { title: "Corroborated Myth", scope: "private", todayIso: "2026-12-14" },
    );
    assert.equal(twoQuotedDistinct.ok, true, JSON.stringify(twoQuotedDistinct.issues));
  });

  test("rejects [R1], [Inference], [Unverified] on new writes, requires quotes on append_why_it_works, and preserves paths/code in unescapeLiteralNewlines", () => {
    const base = validActiveContent();

    // Rejects [R1], [Inference], [Unverified] on new writes while accepting [label](R1).
    for (const badText of ["Claim backed by source [R1].", "Own deduction [Inference].", "Author claim [Unverified]."]) {
      const res = validatePlaybookContent(
        { ...base, why_it_works: [badText] },
        { title: "No Inline Tags", scope: "private", todayIso: "2026-12-14" },
      );
      assert.equal(res.ok, false, badText);
      assert.ok(res.issues.some((i) => i.code === "DEPRECATED_INLINE_TAG"), badText);
    }

    // append_why_it_works requires new quotes even when why_it_works_quotes already exists.
    const missingQuotesOnAppend = applyPlaybookEvolutionPatch(
      base,
      { append_why_it_works: ["A brand-new causal claim with no new quote."] },
      { action: "REFINE", changeReason: "Add mechanism", todayIso: "2026-12-20T00:00:00Z" },
    );
    assert.equal(missingQuotesOnAppend.ok, false);
    assert.ok(missingQuotesOnAppend.issues.some((i) => i.code === "MISSING_QUOTES" && i.path === "patch.append_why_it_works_quotes"));

    const okWithAppendQuotes = applyPlaybookEvolutionPatch(
      base,
      {
        append_why_it_works: ["A brand-new causal claim backed by a quote."],
        append_why_it_works_quotes: [{ ref: "R1", text: "Users who finish a tool stay twice as long." }],
      },
      { action: "REFINE", changeReason: "Add quoted mechanism", todayIso: "2026-12-20T00:00:00Z" },
    );
    assert.equal(okWithAppendQuotes.ok, true, JSON.stringify(okWithAppendQuotes.issues));
    assert.equal(okWithAppendQuotes.content.why_it_works_quotes.length, 2);

    // unescapeLiteralNewlines unescapes English colon+newline prose while keeping backticked paths/code, fences, and \\n untouched.
    assert.equal(unescapeLiteralNewlines("Steps:\\n1. Open settings"), "Steps:\n1. Open settings");
    assert.equal(unescapeLiteralNewlines("Subject:\\nYour trial ends Friday"), "Subject:\nYour trial ends Friday");
    assert.equal(unescapeLiteralNewlines("Q:\\nWhat does it cost?"), "Q:\nWhat does it cost?");
    assert.equal(unescapeLiteralNewlines("Path `C:\\new\\notes` then\\nnext"), "Path `C:\\new\\notes` then\nnext");
    assert.equal(unescapeLiteralNewlines('Call `printf("a\\n")` then\\ncontinue'), 'Call `printf("a\\n")` then\ncontinue');
    assert.equal(unescapeLiteralNewlines("```js\nconst s = \"a\\nb\";\n```\nLine 1\\nLine 2"), "```js\nconst s = \"a\\nb\";\n```\nLine 1\nLine 2");

    // set_why_it_works enforces quotes on new/rewritten points consistently with append_why_it_works,
    // while allowing re-citing an existing quote when it supports the revised wording.
    const missingQuotesOnSet = applyPlaybookEvolutionPatch(
      base,
      { set_why_it_works: ["A completely rewritten mechanism with no quote passed."] },
      { action: "REFINE", changeReason: "Rewrite mechanism", todayIso: "2026-12-20T00:00:00Z" },
    );
    assert.equal(missingQuotesOnSet.ok, false);
    assert.ok(missingQuotesOnSet.issues.some((i) => i.code === "MISSING_QUOTES" && i.path === "patch.set_why_it_works_quotes"));

    const existingQuote = base.why_it_works_quotes[0];
    const okReciteExisting = applyPlaybookEvolutionPatch(
      base,
      {
        set_why_it_works: ["Rewritten takeaway still supported by the existing quote."],
        append_why_it_works_quotes: [existingQuote],
      },
      { action: "REFINE", changeReason: "Rewrite backed by existing quote", todayIso: "2026-12-20T00:00:00Z" },
    );
    assert.equal(okReciteExisting.ok, true, JSON.stringify(okReciteExisting.issues));
    assert.equal(okReciteExisting.content.why_it_works_quotes.length, 1, "Re-cited existing quote is deduplicated");

    // Tag checks avoid false positives on fenced code blocks, [R2 pricing page](R1) links, example UI copy, and CJK brackets.
    const noFalsePositives = validatePlaybookContent(
      {
        ...base,
        why_it_works: [
          "See [R2 pricing page](R1) for details and choose \u9009\u3010\u63a8\u7406\u3011\u6a21\u578b in settings.",
          "```js\nconst val = arr[R1];\n```",
        ],
        how_to: {
          steps: [
            {
              ...base.how_to.steps[0],
              examples: [
                { kind: "compare", label: "Badge label", bad: "[Unverified]", good: "Verified" },
              ],
            },
          ],
        },
      },
      { title: "Clean Tags Check", scope: "private", todayIso: "2026-12-14" },
    );
    assert.equal(noFalsePositives.ok, true, JSON.stringify(noFalsePositives.issues));

    // playbookLeadText handles minimal content with omitted why_it_works and how_to cleanly.
    assert.equal(playbookLeadText({ entry_kind: "tactic", knowledge_status: "proven", tags: ["pricing"] }), "");
    assert.equal(
      playbookLeadText({ entry_kind: "tactic", knowledge_status: "proven", tags: ["pricing"], how_to: { steps: [{ title: "Only step title" }] } }),
      "Only step title",
    );

    // mergePlaybookStepNotes preserves omitted fields (note vs examples), collapses deleted-step orphans before merge,
    // and supports same-call delete+clear cleanly.
    const exA = { kind: "snippet", label: "CTA", text: "Start free" };
    const exB = { kind: "snippet", label: "CTA v2", text: "Try it now" };
    const withEx = mergePlaybookStepNotes(
      [{ step_id: "s1", note: "Keep this text" }],
      [{ step_id: "s1", examples: [exA] }],
      new Set(["s1", "s2"]),
    );
    assert.deepEqual(withEx, [{ step_id: "s1", note: "Keep this text", examples: [exA] }]);

    const updatedNoteKeepEx = mergePlaybookStepNotes(
      withEx,
      [{ step_id: "s1", note: "Updated text" }],
      new Set(["s1", "s2"]),
    );
    assert.deepEqual(updatedNoteKeepEx, [{ step_id: "s1", note: "Updated text", examples: [exA] }]);

    const clearedNoteOnly = mergePlaybookStepNotes(
      updatedNoteKeepEx,
      [{ step_id: "s1", note: null }],
      new Set(["s1", "s2"]),
    );
    assert.deepEqual(clearedNoteOnly, [{ step_id: "s1", examples: [exA] }]);

    const clearedExamplesToo = mergePlaybookStepNotes(
      clearedNoteOnly,
      [{ step_id: "s1", examples: null }],
      new Set(["s1", "s2"]),
    );
    assert.deepEqual(clearedExamplesToo, []);

    // Orphaned s2 note collapses to step_id: null before merge so editing or clearing step_id: null works cleanly.
    const orphanEdited = mergePlaybookStepNotes(
      [{ step_id: "s2", note: "Old s2 note" }],
      [{ step_id: null, note: "Edited orphan note" }],
      new Set(["s1"]),
    );
    assert.deepEqual(orphanEdited, [{ step_id: null, note: "Edited orphan note" }]);

    const orphanCleared = mergePlaybookStepNotes(
      [{ step_id: "s2", note: "Old s2 note" }],
      [{ step_id: null, note: null }],
      new Set(["s1"]),
    );
    assert.deepEqual(orphanCleared, []);

    // Same-call delete s2 + clear s2 removes s2 without polluting step_id: null.
    const sameCallDeleteClear = mergePlaybookStepNotes(
      [
        { step_id: null, note: "General tip" },
        { step_id: "s2", note: "Removed step note", examples: [exB] },
      ],
      [{ step_id: "s2", note: null, examples: null }],
      new Set(["s1"]),
    );
    assert.deepEqual(sameCallDeleteClear, [{ step_id: null, note: "General tip" }]);

    // validateToolArguments guides callers who pass edit fields or actions to save_my_playbook toward update_my_playbook.
    const movedProblems = validateToolArguments("save_my_playbook", {
      action: "evolve",
      patch: { set_tags: ["seo"] },
    });
    assert.ok(movedProblems?.some((p) => p.path === "patch" && p.problem.includes("update_my_playbook")));
    assert.ok(movedProblems?.some((p) => p.path === "action" && p.problem.includes("update_my_playbook")));
  });

  test("renderPlaybookMarkdown renders proof data_sources with readable labels and distinguishes quoted rows", () => {
    const content = validActiveContent({
      proof: [
        {
          subject: "PulseNote",
          host: "pulsenote.example",
          outcome: "positive",
          metric: "180K monthly visits",
          takeaway: "In-app referral loop drove sign-ups; current traffic is 180K monthly visits.",
          quotes: [{ ref: "R1", text: "Referrals accounted for 35% of new sign-ups." }],
          verified_at: "2026-12-20",
          data_sources: ["live_traffic_lookup", "site_research"],
        },
        {
          subject: "BoardWave",
          host: "boardwave.example",
          outcome: "reference",
          takeaway: "Featured on the monthly board with an official report.",
          data_sources: ["leaderboard", "official_report"],
        },
      ],
    });
    const md = renderPlaybookMarkdown("Referral Loop", "Add an in-app referral prompt.", content);
    assert.match(
      md,
      /  - Additional data from Quiet Winners: Traffic checker, Site research \(2026-12-20\)/,
    );
    assert.match(md, /  - Data from Quiet Winners: Rising sites, Official report\n/);
    assert.equal(md.includes("live_traffic_lookup"), false);
  });
});
