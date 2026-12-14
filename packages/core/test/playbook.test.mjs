// Unit tests for @quietwinners/core/playbook: vocab, validator, patches, YAML round-trip, and audit.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  PLAYBOOK_CATEGORIES,
  PLAYBOOK_PHASES,
  applyPlaybookEvolutionPatch,
  auditPlaybooks,
  buildForkedPlaybookContent,
  detectDuplicatePlaybook,
  extractPlaybookContentMeta,
  normalizePlaybookSourceUrl,
  parsePlaybookYaml,
  parsePlaybookYamlWithError,
  projectPlaybookContentFields,
  renderPlaybookMarkdown,
  resolvePlaybookBudgetTier,
  resolvePlaybookCategory,
  resolvePlaybookPhase,
  resolvePlaybookStage,
  serializePlaybookDocumentMarkdown,
  serializePlaybookYaml,
  serializeYamlObject,
  validatePlaybookContent,
} from "../dist/browser.js";

function validActiveContent(overrides = {}) {
  return {
    entry_kind: "tactic",
    knowledge_status: "active",
    evidence_level: "L3",
    primary_phase: "acquisition",
    secondary_phases: ["activation_revenue"],
    categories: ["programmatic_seo", "content_social"],
    mechanism: [
      "Free single-purpose calculators rank for bottom-of-funnel queries and convert visitors directly [R1].",
    ],
    execution: {
      inputs: ["Keyword list with >= 500 monthly searches and clear calculation intent [R1]."],
      steps: [
        {
          title: "Build interactive calculator page",
          detail: "Ship client-side calculator with instant output and shareable URL state [R1].",
        },
        {
          title: "Attach contextual product CTA",
          detail: "Place an inline CTA beneath the calculated result rather than gating the tool [Inference].",
        },
      ],
      checks: [
        {
          what: "Page renders server-side HTML with schema markup and fast LCP",
          how_to_check: ["Inspect raw HTML via curl and run Lighthouse"],
          pass_criteria: ["H1 and description present in raw HTML", "LCP under 2.5s"],
          on_fail: ["Move calculator copy out of client-only suspense boundaries"],
        },
      ],
    },
    reality_check: {
      cost_and_effort: ["First calculator takes 1-2 days; templating drops each follow-up to 3 hours [Inference]."],
      prerequisites_and_tailwinds: ["Works best when domain already has DR 25+ or strong referral backlinks [R1]."],
      pitfalls_and_bias: ["Thin cloned calculators with zero unique UX get de-indexed in core updates [R1]."],
    },
    first_test: {
      experiment: ["Ship 1 standalone calculator targeting a medium-KD tool query [Inference]."],
      pass_signal: ["100 organic clicks and >= 3% CTA click-through within 60 days [Inference]."],
      kill_criteria: ["Fewer than 20 impressions after 45 days despite proper indexing [Inference]."],
    },
    sources: [
      {
        ref: "R1",
        title: "How Free Calculators Drove 120k Monthly Visits",
        author: "Jamie Founder",
        url: "https://example.com/posts/free-calculators?utm_source=twitter&ref=hn",
        publisher: "Indie Growth Notes",
        evidence_level: "L3",
        published_at: "2026-09",
        date_note: "Blog post shows month and year only.",
        verified_at: "2026-12-12",
        data_support: {
          type: "quantitative",
          origin: "first_party_internal",
          summary: "First-party analytics screenshots showing 120k visits/month and 3.4% signup rate.",
        },
        caveats: ["Author already had an existing SaaS domain with 400 referring domains."],
        source_skepticism: ["Self-reported screenshots from founder newsletter; verify traffic independently."],
        excerpt: "Our mortgage calculator brought in 120,000 visits/month with a 3.4% signup rate.",
      },
    ],
    site_verifications: [
      {
        host: "calcexample.com",
        verified_at: "2026-12-12",
        data_sources: ["live_traffic_lookup"],
        observed_summary: "Observed 95k monthly visits with 78% organic search share.",
        alignment: "supports",
        note: "Public traffic magnitude aligns with author claim.",
      },
    ],
    claims_checked: [
      {
        statement: "Calculator drove over 100k monthly visits.",
        verdict: "supported",
        evidence_summary: ["Independent traffic check shows ~95k monthly visits, predominantly organic."],
        counter_evidence: [],
      },
    ],
    conflicts: [],
    related: [{ id: "pb_programmatic_seo", why: "Related official pSEO playbook." }],
    history: [{ at: "2026-12-12", action: "NEW", summary: "Distilled from founder case study." }],
    ...overrides,
  };
}

describe("@quietwinners/core/playbook engine", () => {
  test("validates complete active tactic and normalizes aliases across 6 lifecycle phases, 18 categories, stages, and budget", () => {
    assert.equal(PLAYBOOK_PHASES.length, 6);
    assert.equal(PLAYBOOK_CATEGORIES.length, 18);
    assert.equal(resolvePlaybookPhase("validation").ok && resolvePlaybookPhase("validation").value, "idea_validation");
    assert.equal(resolvePlaybookPhase("mvp").ok && resolvePlaybookPhase("mvp").value, "product_design");
    assert.equal(resolvePlaybookPhase("launch").ok && resolvePlaybookPhase("launch").value, "build_ship");
    assert.equal(resolvePlaybookPhase("virality").ok && resolvePlaybookPhase("virality").value, "retention_growth");
    assert.equal(resolvePlaybookCategory("moderation").ok && resolvePlaybookCategory("moderation").value, "ops_compliance");
    assert.equal(resolvePlaybookCategory("analytics").ok && resolvePlaybookCategory("analytics").value, "analytics_experiments");
    assert.equal(resolvePlaybookCategory("copywriting").ok && resolvePlaybookCategory("copywriting").value, "ux_copywriting");
    assert.equal(resolvePlaybookCategory("validation").ok && resolvePlaybookCategory("validation").value, "demand_validation");

    const raw = validActiveContent({
      primary_phase: "traffic",
      secondary_phases: ["monetization"],
      categories: ["pSEO", "kol"],
    });
    const res = validatePlaybookContent(raw, {
      title: "Free Calculators for Organic Acquisition",
      summary: "Rank free interactive calculators on BOFU queries.",
      applies_to: {
        site_types: ["b2b_saas"],
        stages: ["early_traction"],
        budget_tiers: ["zero"],
        markets: ["us"],
        languages: ["en"],
        channels: ["pseo"],
      },
    });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.equal(res.content.primary_phase, "acquisition");
    assert.deepEqual(res.content.secondary_phases, ["activation_revenue"]);
    assert.deepEqual(res.content.categories, ["programmatic_seo", "creators_affiliates"]);
    assert.deepEqual(res.applies_to?.site_types, ["saas"]);
    assert.deepEqual(res.applies_to?.stages, ["launched"]);
    assert.deepEqual(res.applies_to?.budget_tiers, ["bootstrapped"]);
    assert.deepEqual(res.applies_to?.markets, ["US"]);
    assert.deepEqual(res.applies_to?.channels, ["programmatic_seo"]);
    assert.ok(res.normalizations.length >= 6);
  });

  test("rejects dangling [R#] refs, orphan sources, missing date_note/locator, and secrets", () => {
    const fakeSecret = ["sk", "live", "1234567890abcdefghij"].join("-");
    const bad = validActiveContent({
      mechanism: [`Cites nonexistent source [R9] and leaks ${fakeSecret}.`],
      execution: {
        inputs: ["No citation here [Inference]."],
        steps: [{ title: "Step", detail: "Do work [Inference]." }],
        checks: [],
      },
      reality_check: {
        cost_and_effort: ["2h [Inference]."],
        prerequisites_and_tailwinds: ["None [Inference]."],
        pitfalls_and_bias: ["None [Inference]."],
      },
      sources: [
        {
          ref: "R1",
          title: "Unreferenced Source",
          author: "Someone",
          url: null,
          publisher: "Internal",
          evidence_level: "L4",
          published_at: null,
          verified_at: "2026-12-12",
          data_support: {
            type: "qualitative_only",
            origin: "author_claim",
            summary: "Author claim only.",
          },
          caveats: [],
          source_skepticism: ["Anecdotal."],
          excerpt: "Some quote.",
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

  test("recognizes English and CJK inference tags and warns without failing when inference ratio > 50%", () => {
    const content = validActiveContent({
      mechanism: [
        "Cited anchor fact [R1].",
        "Derived step one [Inference].",
        "Derived step two \u3014\u63a8\u6f14\u3015.",
        "Pending check \u3014\u672a\u6838\u3015.",
      ],
      reality_check: {
        cost_and_effort: ["Estimated 2 hours [Inference]."],
        prerequisites_and_tailwinds: ["Needs domain [Inference]."],
        pitfalls_and_bias: ["May take months [Inference]."],
      },
    });
    const res = validatePlaybookContent(content, { title: "High Inference Warning" });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.ok(res.quality_report.inference_only_ratio > 0.5);
    assert.ok(res.quality_report.unverified_statements >= 1);
    assert.ok(res.quality_report.warnings.some((w) => w.code === "HIGH_INFERENCE_RATIO"));
  });

  test("allows lightweight draft captures while requiring complete fields for active, contested, and superseded", () => {
    const draft = {
      entry_kind: "tactic",
      knowledge_status: "draft",
      evidence_level: "L4",
      primary_phase: "acquisition",
      secondary_phases: [],
      categories: ["content_social"],
      mechanism: ["Short rough capture idea [R1]."],
      execution: { inputs: [], steps: [], checks: [] },
      reality_check: { cost_and_effort: [], prerequisites_and_tailwinds: [], pitfalls_and_bias: [] },
      first_test: { experiment: [], pass_signal: [], kill_criteria: [] },
      sources: [
        {
          ref: "R1",
          title: "Quick Bookmark Post",
          author: "Founder",
          url: "https://example.com/quick-post",
          publisher: "Blog",
          evidence_level: "L4",
          published_at: "2026-12-01",
          verified_at: "2026-12-12",
          data_support: {
            type: "qualitative_only",
            origin: "author_claim",
            summary: "Author claim captured for later review.",
          },
          caveats: [],
          source_skepticism: ["Unverified draft note."],
          excerpt: "We launched on three directories and got 400 signups.",
        },
      ],
      site_verifications: [],
      claims_checked: [],
      conflicts: [],
      related: [],
      history: [{ at: "2026-12-12", action: "NEW", summary: "Quick capture." }],
      notes: "Raw bookmark link for later deep distill.",
    };
    const draftRes = validatePlaybookContent(draft, { title: "Quick Draft" });
    assert.equal(draftRes.ok, true, JSON.stringify(draftRes.issues));

    const activeMissing = { ...draft, knowledge_status: "active" };
    const activeRes = validatePlaybookContent(activeMissing, { title: "Incomplete Active" });
    assert.equal(activeRes.ok, false);
    assert.ok(activeRes.issues.some((i) => i.path === "content.execution.steps"));
    assert.ok(activeRes.issues.some((i) => i.path === "content.first_test"));

    const contestedMissing = validActiveContent({ knowledge_status: "contested", conflicts: [] });
    assert.equal(validatePlaybookContent(contestedMissing, { title: "Missing Conflicts" }).ok, false);

    const supersededMissing = validActiveContent({ knowledge_status: "superseded" });
    assert.equal(validatePlaybookContent(supersededMissing, { title: "Missing Tombstone" }).ok, false);
  });

  test("detects duplicate playbooks by normalized source URL and title token similarity", () => {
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
    const urlDup = detectDuplicatePlaybook(
      {
        title: "Totally Different Title",
        source_urls: ["https://www.example.com/posts/free-calculators?utm_medium=social"],
      },
      existing,
    );
    assert.ok(urlDup);
    assert.equal(urlDup.existing_playbook_id, "local_pb_free-calculators");
    assert.equal(urlDup.matched_url, "https://example.com/posts/free-calculators");

    const titleDup = detectDuplicatePlaybook(
      {
        title: "Free Calculators for Organic Acquisition SEO",
        source_urls: ["https://other.com/post"],
      },
      existing,
    );
    assert.ok(titleDup);
    assert.equal(titleDup.matched_url, null);
  });

  test("applies REINFORCE, CONFLICT, SUPERSEDE evolution patches and builds official-to-private forks", () => {
    const base = validActiveContent();

    const reinforced = applyPlaybookEvolutionPatch(
      base,
      {
        append_sources: [
          {
            ref: "R2",
            title: "Second Case Study",
            author: "Taylor",
            url: "https://second.example.com/calc",
            publisher: "Second Blog",
            evidence_level: "L3",
            published_at: "2026-11-15",
            verified_at: "2026-12-12",
            data_support: {
              type: "quantitative",
              origin: "first_party_internal",
              summary: "First-party conversion rate measured over 60 days.",
            },
            caveats: [],
            source_skepticism: ["Self-reported."],
            excerpt: "Replicated 2.9% conversion from calculator pages.",
          },
        ],
        append_mechanism: ["Confirmed across a second SaaS niche [R2]."],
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

    // CONFLICT transitions status to contested and requires conflicts.
    const conflicted = applyPlaybookEvolutionPatch(
      base,
      {
        add_conflicts: [
          {
            side_a: "Calculators convert at 3%+ on DR 40 domains [R1].",
            side_b: "Zero rankings on fresh DR 5 domains in 2026 [Inference].",
            open_question: "Minimum domain authority needed before calculators rank.",
          },
        ],
      },
      { action: "CONFLICT", changeReason: "Observed failure on fresh domain", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(conflicted.ok, true);
    if (conflicted.ok) {
      assert.equal(conflicted.content.knowledge_status, "contested");
      assert.equal(conflicted.content.conflicts.length, 1);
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
  });

  test("round-trips structured YAML and Markdown frontmatter losslessly and renders readable Markdown", () => {
    const content = validActiveContent({
      notes: "Line 1: with colon\nLine 2: - leading dash & \"quotes\"",
    });
    const doc = {
      private_playbook_id: "local_pb_free-calculators",
      title: "Free Calculators: BOFU SEO",
      summary: "Build interactive calculators for high-intent queries.",
      tags: ["seo", "tools"],
      base_version: 2,
      archived: false,
      updated_at: "2026-12-12T10:00:00.000Z",
      applies_to: { stages: ["launched"], budget_tiers: ["bootstrapped"], markets: ["US"] },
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
    assert.match(mdDoc, /## How it works/);
    assert.match(mdDoc, /## First test & kill criteria/);
    assert.match(mdDoc, /## Sources/);

    const renderedOnly = renderPlaybookMarkdown(doc.title, doc.summary, content);
    assert.match(renderedOnly, /# Free Calculators: BOFU SEO/);

    const meta = extractPlaybookContentMeta(content);
    assert.equal(meta.primary_phase, "acquisition");
    assert.deepEqual(meta.source_urls, ["https://example.com/posts/free-calculators"]);
    assert.equal(meta.first_test_kill_criteria.length, 1);
  });

  test("audits playbooks for stale, contested, high-inference, superseded, and validation issues and projects fields", () => {
    const active = validActiveContent();
    const stale = validActiveContent({
      sources: [
        {
          ...active.sources[0],
          verified_at: "2025-01-01",
        },
      ],
      site_verifications: [],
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
    assert.equal(report.active_count, 2);
    assert.deepEqual(report.stale_ids, ["local_pb_stale"]);

    const projected = projectPlaybookContentFields(active, ["mechanism", "first_test"]);
    assert.equal(projected.mechanism.length, 1);
    assert.equal(projected.first_test.kill_criteria.length, 1);
    assert.equal(projected.execution.steps.length, 0);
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
    const cjkDup = detectDuplicatePlaybook(
      {
        title: "\u514d\u8d39\u8ba1\u7b97\u5668\u83b7\u5ba2\u6253\u6cd5\u6307\u5357",
        source_urls: ["https://b.example.com/2"],
      },
      cjkExisting,
    );
    assert.ok(cjkDup && cjkDup.existing_playbook_id === "local_pb_cjk-2");

    // 3. YAML edge cases: @handle quoting, spaces in observed keys, [R1]...[R1] strings, block scalar # headings and blank lines.
    const edgeContent = validActiveContent({
      mechanism: ["[R1] Leading citation with trailing citation [R1]"],
      sources: [
        {
          ...validActiveContent().sources[0],
          author: "@indiebuilder",
          observed: { captured_at: "2026-12-12", "monthly visits": 50000 },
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
    assert.equal(parsedEdge.content.sources[0].observed["monthly visits"], 50000);
    assert.equal(parsedEdge.content.mechanism[0], "[R1] Leading citation with trailing citation [R1]");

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

    // 5. Strict validator catches string-instead-of-array, bad data_sources, and dangling [R9] in secondary fields.
    const strictBad = validActiveContent({
      sources: [
        {
          ...validActiveContent().sources[0],
          source_skepticism: "not an array",
        },
      ],
      site_verifications: [
        {
          ...validActiveContent().site_verifications[0],
          data_sources: ["live_traffic_lookup", "made_up_source"],
          note: "Mentions [R9] which does not exist.",
        },
      ],
    });
    const strictRes = validatePlaybookContent(strictBad, { title: "Strict Check" });
    assert.equal(strictRes.ok, false);
    assert.ok(strictRes.issues.some((i) => i.code === "INVALID_TYPE" && i.path.includes("source_skepticism")));
    assert.ok(strictRes.issues.some((i) => i.code === "INVALID_ENUM" && i.path.includes("data_sources")));
    assert.ok(strictRes.issues.some((i) => i.code === "DANGLING_REFERENCE" && i.path.includes("site_verifications")));

    // 6. set_superseded: null clears superseded tombstone and preserves non-default port in URL normalization.
    const sup = applyPlaybookEvolutionPatch(
      validActiveContent(),
      {},
      { action: "SUPERSEDE", changeReason: "Retired temporarily", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(sup.ok, true);
    const revived = applyPlaybookEvolutionPatch(
      sup.content,
      { knowledge_status: "active", set_superseded: null },
      { action: "REFINE", changeReason: "Revived with updated workflow", todayIso: "2026-12-13T00:00:00Z" },
    );
    assert.equal(revived.ok, true);
    assert.equal(revived.content.superseded, undefined);
    assert.equal(normalizePlaybookSourceUrl("https://example.com:8443/guide/"), "https://example.com:8443/guide");
  });

  test("guards vocabulary alias lookups against Object.prototype keys", () => {
    for (const protoKey of ["constructor", "__proto__", "toString", "valueOf", "hasOwnProperty"]) {
      assert.equal(resolvePlaybookStage(protoKey).ok, false, `stage "${protoKey}" must not resolve`);
      assert.equal(resolvePlaybookBudgetTier(protoKey).ok, false, `budget "${protoKey}" must not resolve`);
      assert.equal(resolvePlaybookPhase(protoKey).ok, false, `phase "${protoKey}" must not resolve`);
      assert.equal(resolvePlaybookCategory(protoKey).ok, false, `category "${protoKey}" must not resolve`);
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
          excerpt: `Compare https://news.example.com/${brandSlug2} benchmarks.`,
        },
      ],
    });
    const brandRes = validatePlaybookContent(brandUrlsContent, {
      title: "Brand URL Review",
      tags: ["sk-ii-case-study"],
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
      validatePlaybookContent(validActiveContent(), { title: "Tag Secret", tags: [fakeGhToken] }).ok,
      false,
    );
    assert.equal(
      validatePlaybookContent(validActiveContent(), {
        title: "AppliesTo Secret",
        applies_to: { markets: [fakeGhToken] },
      }).ok,
      false,
    );
    const keySecretContent = validActiveContent();
    keySecretContent.sources[0].observed = {
      captured_at: "2026-12-12",
      [fakeGhToken]: 100,
    };
    assert.equal(
      validatePlaybookContent(keySecretContent, { title: "Observed Key Secret" }).ok,
      false,
    );
  });

  test("supports grouped inline citations [R1, R2] and safe surrogate-pair excerpt truncation", () => {
    const base = validActiveContent();
    const twoSources = validActiveContent({
      mechanism: ["Combined insight from both sources [R1, R2]."],
      execution: {
        inputs: ["Input from first source [R1]."],
        steps: [{ title: "Step 1", detail: "Action backed by both [R1, R2]." }],
        checks: base.execution.checks,
      },
      reality_check: {
        cost_and_effort: ["Low cost [R1]."],
        prerequisites_and_tailwinds: ["Clean domain [R2]."],
        pitfalls_and_bias: ["Watch drift [R1, R2]."],
      },
      first_test: {
        experiment: ["Run small test [R1]."],
        pass_signal: ["3% conversion [R2]."],
        kill_criteria: ["Stop after 30 days [R1]."],
      },
      sources: [
        base.sources[0],
        {
          ...base.sources[0],
          ref: "R2",
          title: "Second corroborating source",
          url: "https://example.org/second-study",
          excerpt: `${"a".repeat(399)}\u{1F680}trailing`,
        },
      ],
    });
    const okRes = validatePlaybookContent(twoSources, { title: "Grouped Ref Test" });
    assert.equal(okRes.ok, true, `Expected grouped refs to pass, got: ${JSON.stringify(okRes.issues)}`);
    const truncated = okRes.content.sources[1].excerpt;
    assert.equal(Array.from(truncated).length, 400, "Must truncate by Unicode code points without splitting surrogate pairs");
    assert.equal(truncated, `${"a".repeat(399)}\u{1F680}`);

    const danglingGrouped = validActiveContent({
      mechanism: ["Cites missing ref [R1, R9]."],
    });
    const badRes = validatePlaybookContent(danglingGrouped, { title: "Dangling Grouped Ref" });
    assert.equal(badRes.ok, false);
    assert.ok(badRes.issues.some((i) => i.code === "DANGLING_REFERENCE" && i.message.includes("[R9]")));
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
        mechanism: [`Mechanism with ${ls} and ${ps} [R1].`],
        execution: {
          inputs: ["Input one"],
          steps: [{ title: "Step 1", detail: `Detail line${ls}part two [R1].` }],
          checks: [],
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
        reparsed.value.content.execution.steps[0].detail,
        docWithSeparators.content.execution.steps[0].detail,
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

  test("enforces three-tier admission gates across Tier 1 private draft, Tier 2 private active, and Tier 3 public strict", () => {
    // ---- Tier 1: private + draft (zero-friction inbox) ----
    const minimalDraft = {
      entry_kind: "tactic",
      knowledge_status: "draft",
      evidence_level: "L4",
      notes: "Saw a founder enforce input and output moderation before accepting card payments.",
    };
    const tier1Ok = validatePlaybookContent(minimalDraft, {
      title: "Dual Moderation Guardrail Idea",
      scope: "private",
      todayIso: "2026-12-13T10:00:00.000Z",
    });
    assert.equal(tier1Ok.ok, true, `Tier 1 minimal draft should pass: ${JSON.stringify(tier1Ok.issues)}`);
    assert.equal(tier1Ok.content.primary_phase, null);
    assert.deepEqual(tier1Ok.content.categories, []);
    assert.deepEqual(tier1Ok.content.sources, []);
    assert.equal(tier1Ok.content.history.length, 1);
    assert.equal(tier1Ok.content.history[0]?.at, "2026-12-13");
    assert.equal(tier1Ok.content.history[0]?.action, "NEW");

    // Tier 1 requires at least some body substance
    const emptyDraft = validatePlaybookContent(
      {
        entry_kind: "tactic",
        knowledge_status: "draft",
        evidence_level: "L4",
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
        knowledge_status: "draft",
        evidence_level: "L3",
        notes: "Internal benchmark note without inline citation.",
        sources: [
          {
            ref: "R1",
            title: "My Billing Test",
            url: null,
            evidence_level: "L3",
            published_at: null,
            data_support: { type: "quantitative", origin: "first_party_internal", summary: "" },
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
    assert.equal(draftWithUncitedSrc.content.sources[0]?.data_support.summary, "My Billing Test");

    const draftDanglingAndSecret = validatePlaybookContent(
      {
        entry_kind: "tactic",
        knowledge_status: "draft",
        evidence_level: "L4",
        notes: `Cites missing [R9] and leaks ${["sk", "live", "1234567890abcdef1234"].join("_")}`,
      },
      { title: "Unsafe Draft", scope: "private", todayIso: "2026-12-13" },
    );
    assert.equal(draftDanglingAndSecret.ok, false);
    assert.ok(draftDanglingAndSecret.issues.some((i) => i.code === "DANGLING_REFERENCE"));
    assert.ok(draftDanglingAndSecret.issues.some((i) => i.code === "SECRET_DETECTED"));

    // ---- Tier 2: private + active (personal execution card) ----
    // No-case pure methodology (empty site_verifications) with auto-filled first-party source and warning-level ORPHAN_SOURCE.
    const privateActiveFirstParty = {
      entry_kind: "tactic",
      knowledge_status: "active",
      evidence_level: "L3",
      primary_phase: "build_ship",
      secondary_phases: [],
      categories: ["ops_compliance"],
      mechanism: ["Enforcing input and output moderation before accepting card payments prevents merchant blacklisting [R1]."],
      execution: {
        inputs: ["Moderation endpoint and webhook policy thresholds."],
        steps: [
          {
            title: "Screen user prompt and generated output",
            detail: "Reject disallowed prompts before generation and scan outputs before storage or delivery [R1].",
          },
        ],
        checks: [],
      },
      reality_check: {
        cost_and_effort: ["Half a day to wire synchronous moderation middleware."],
        prerequisites_and_tailwinds: ["Applies to any generative or UGC product accepting card payments."],
        pitfalls_and_bias: ["Output-only checks miss prompt injection; input-only checks miss benign prompts generating unsafe outputs."],
      },
      first_test: {
        experiment: ["Run red-team prompt suite against staging endpoint before enabling checkout."],
        pass_signal: ["100% of disallowed test prompts blocked with under 200ms added latency."],
        kill_criteria: ["Pause payment rollout until false-negative rate on disallowed test suite hits 0%."],
      },
      sources: [
        {
          ref: "R1",
          title: "Launch Guardrail Log",
          url: null,
          evidence_level: "L3",
          published_at: null,
          data_support: { type: "qualitative_only", origin: "first_party_internal", summary: "" },
        },
        {
          ref: "R2",
          title: "Synthesis Note",
          url: null,
          evidence_level: "L5",
          published_at: null,
          data_support: { type: "qualitative_only", origin: "synthesis", summary: "ok" },
        },
      ],
      site_verifications: [],
      claims_checked: [],
      conflicts: [],
      related: [],
    };
    const tier2Res = validatePlaybookContent(privateActiveFirstParty, {
      title: "Input+Output Moderation Before Card Payments",
      scope: "private",
      todayIso: "2026-12-13T12:00:00.000Z",
    });
    assert.equal(tier2Res.ok, true, `Tier 2 private active should pass: ${JSON.stringify(tier2Res.issues)}`);
    assert.equal(tier2Res.content.sources[0]?.author, "Owner");
    assert.equal(tier2Res.content.sources[0]?.publisher, "First-party notes");
    assert.equal(tier2Res.content.sources[0]?.locator, "First-party note");
    assert.equal(tier2Res.content.sources[1]?.publisher, "Personal synthesis");
    assert.equal(tier2Res.content.sources[1]?.locator, "Personal synthesis note");
    assert.equal(tier2Res.content.sources[1]?.data_support.summary, "Synthesis Note");
    assert.equal(tier2Res.content.history.length, 1);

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
            evidence_level: "L3",
            published_at: null,
            verified_at: 20261213,
            data_support: { type: "qualitative_only", origin: "first_party_internal", summary: 42 },
          },
        ],
      },
      { title: "Bad Scalar Check", scope: "private", todayIso: "2026-12-13" },
    );
    assert.equal(tier2BadScalar.ok, false);
    assert.ok(tier2BadScalar.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "content.sources[0].author"));
    assert.ok(tier2BadScalar.issues.some((i) => i.code === "INVALID_DATE" && i.path === "content.sources[0].verified_at"));
    assert.ok(
      tier2BadScalar.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "content.sources[0].data_support.summary"),
    );
    assert.ok(
      tier2Res.quality_report.warnings.some((w) => w.code === "ORPHAN_SOURCE" && w.path === "content.sources[1]"),
      "Tier 2 must downgrade ORPHAN_SOURCE to warning",
    );

    // Tier 2 with empty sources emits NO_SOURCES warning rather than blocking
    const tier2NoSources = validatePlaybookContent(
      {
        ...privateActiveFirstParty,
        mechanism: ["Enforcing input and output moderation before accepting card payments prevents merchant blacklisting [Inference]."],
        execution: {
          ...privateActiveFirstParty.execution,
          steps: [
            {
              title: "Screen user prompt and generated output",
              detail: "Reject disallowed prompts before generation and scan outputs before delivery [Inference].",
            },
          ],
        },
        sources: [],
      },
      { title: "No-Source Private Active", scope: "private", todayIso: "2026-12-13" },
    );
    assert.equal(tier2NoSources.ok, true, JSON.stringify(tier2NoSources.issues));
    assert.ok(tier2NoSources.quality_report.warnings.some((w) => w.code === "NO_SOURCES"));

    // Tier 2 still requires primary_phase and categories
    const tier2MissingClass = validatePlaybookContent(
      { ...privateActiveFirstParty, primary_phase: null, categories: [] },
      { title: "Unclassified Private Active", scope: "private", todayIso: "2026-12-13" },
    );
    assert.equal(tier2MissingClass.ok, false);
    assert.ok(tier2MissingClass.issues.some((i) => i.code === "REQUIRED_FIELD" && i.path === "content.primary_phase"));
    assert.ok(tier2MissingClass.issues.some((i) => i.code === "REQUIRED_FIELD" && i.path === "content.categories"));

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

    // Public also rejects minimal draft without primary_phase/categories/sources/history
    const tier3DraftRejected = validatePlaybookContent(minimalDraft, { title: "Draft Rejected Public" });
    assert.equal(tier3DraftRejected.ok, false);
    assert.ok(tier3DraftRejected.issues.some((i) => i.path === "content.primary_phase"));
    assert.ok(tier3DraftRejected.issues.some((i) => i.path === "content.categories"));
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

  test("counts localized CJK inference/unverified tags, warns on unrecognized tags, and escapes raw HTML in Markdown", () => {
    const cjkInfBracket = "[\u63a8\u65ad]";
    const cjkInfBook = "\u3010\u63a8\u6d4b\u3011";
    const cjkInfTortoise = "\u3014\u63a8\u6f14\u3015";
    const cjkUnvBracket = "[\u672a\u6838\u5b9e]";
    const cjkUnvBook = "\u3010\u672a\u9a8c\u8bc1\u3011";
    const cjkUnknownTag = "[\u5047\u8bbe]";
    const cjkUiLabel = "\u3010\u52a0\u5165\u6536\u85cf\u3011";

    const content = validActiveContent({
      mechanism: [
        `Mechanism one ${cjkInfBracket}`,
        `Mechanism two ${cjkInfBook}`,
        `Mechanism three ${cjkInfTortoise}`,
      ],
      execution: {
        inputs: [`Button labeled ${cjkUiLabel} [R1]`],
        steps: [
          {
            title: "Embed snippet safely",
            detail:
              'Insert <script async src="https://example.com/widget.js"></script> and <div data-widget></div>, or keep `<script>inline()</script>` inside backticks (< 15s load, see <https://example.com/docs>) [R1].',
          },
        ],
        checks: [
          {
            what: "Widget renders quickly",
            how_to_check: ["Load page in incognito"],
            pass_criteria: ["Renders in < 15s"],
          },
        ],
      },
      reality_check: {
        cost_and_effort: [`Takes 2 days ${cjkInfBracket}`],
        prerequisites_and_tailwinds: [`Requires baseline traffic ${cjkUnvBracket} ${cjkInfBracket}`],
        pitfalls_and_bias: [
          `Unverified lift claim ${cjkUnvBook} ${cjkInfBracket}`,
          `Suspicious tag ${cjkUnknownTag} and [Inferred] and [r1]`,
        ],
      },
      first_test: {
        experiment: [`Run 14-day test ${cjkInfBracket}`],
        pass_signal: [`CTR >= 2% ${cjkInfBracket}`],
        kill_criteria: [`Stop if CTR < 0.5% ${cjkInfBracket}`],
      },
      notes: 'Outside <img src=x onerror=alert(1)>\n```html\n<div data-raw>keep inside fence</div>\n```',
    });

    const res = validatePlaybookContent(content, {
      title: "Localized Tag & HTML Safety Tactic",
      scope: "private",
      todayIso: "2026-12-14",
    });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    // All 9 inference-only statements written with Chinese tags are counted, triggering HIGH_INFERENCE_RATIO (> 50%).
    assert.equal(res.quality_report.inference_only_statements, 9);
    assert.equal(res.quality_report.unverified_statements, 2);
    assert.ok(res.quality_report.warnings.some((w) => w.code === "HIGH_INFERENCE_RATIO"));

    const unknownWarnings = res.quality_report.warnings.filter((w) => w.code === "UNKNOWN_ATTRIBUTION_TAG");
    assert.equal(unknownWarnings.length, 3, JSON.stringify(unknownWarnings));
    assert.ok(unknownWarnings.every((w) => w.path === "content.reality_check.pitfalls_and_bias[1]"));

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

  test("blocks CommonMark fence/backslash/backtick-breakout HTML bypasses and catches CJK-adjacent or mixed-case unknown tags", () => {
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

    // CJK-adjacent ASCII tags, adjacent tags, mixed-case grouped refs, and timestamped lowercase refs all warn;
    // normal code/arrays/links and valid [R1, R2] groups produce zero false positives.
    const edgeContent = validActiveContent({
      sources: [
        validActiveContent().sources[0],
        { ...validActiveContent().sources[0], ref: "R2", title: "Second Source", url: "https://example.com/guide-2" },
      ],
      reality_check: {
        cost_and_effort: ["Valid group [R1, R2] with arr[r1], `[inferred]`, and [assumption](https://example.com)."],
        prerequisites_and_tailwinds: [
          "\u8fd9\u662f\u63a8\u6d4b[inferred]\u3002 \u53c2\u89c1[r1]\u3002 \uff08[assumption]\uff09 [R1][assumed]",
        ],
        pitfalls_and_bias: [
          "Mixed [R1, r2] and timed [r1 04:15] plus unmatched \u3014prefix \u3014\u63a8\u65ad\u3015",
        ],
      },
    });
    const edgeRes = validatePlaybookContent(edgeContent, {
      title: "Attribution Edge Check",
      scope: "private",
      todayIso: "2026-12-14",
    });
    assert.equal(edgeRes.ok, true, JSON.stringify(edgeRes.issues));
    const unknownWarnings = edgeRes.quality_report.warnings.filter((w) => w.code === "UNKNOWN_ATTRIBUTION_TAG");
    assert.equal(
      unknownWarnings.some((w) => w.path === "content.reality_check.cost_and_effort[0]"),
      false,
      JSON.stringify(unknownWarnings),
    );
    const messages = unknownWarnings.map((w) => w.message).join("\n");
    for (const expected of ["[inferred]", "[r1]", "[assumption]", "[assumed]", "[R1, r2]", "[r1 04:15]"]) {
      assert.ok(messages.includes(expected), `Expected warning for ${expected}, got: ${messages}`);
    }
    assert.equal(
      messages.includes("\u3014\u63a8\u65ad\u3015"),
      false,
      "Valid tortoise inference tag after unmatched leading bracket must not trigger unknown warning",
    );
  });

  test("supports block-level set_* replacement in evolve while rejecting paired conflicts and sources/history wipes", () => {
    const base = validActiveContent();
    const replaced = applyPlaybookEvolutionPatch(
      base,
      {
        set_mechanism: ["Updated causal lever grounded in official docs [R1]."],
        set_inputs: ["Verified domain ownership [R1]"],
        set_steps: [
          { title: "Step 1 fixed", detail: "Wrap `<div data-btn></div>` in backticks [R1]." },
          { title: "Step 2 verified", detail: "Confirm rendering in incognito [R1]." },
        ],
        set_checks: [
          {
            what: "Snippet renders cleanly",
            how_to_check: ["Inspect rendered output"],
            pass_criteria: ["Code snippet stays visible"],
          },
        ],
        set_cost_and_effort: ["Half-day engineering task [R1]"],
        set_prerequisites_and_tailwinds: ["Existing returning audience [R1]"],
        set_pitfalls_and_bias: ["Unverified lift numbers [R1]"],
        set_experiment: ["Deploy on top 5 posts for 14 days [R1]"],
        set_pass_signal: ["Measurable repeat-reader clicks [R1]"],
        set_kill_criteria: ["Zero clicks after 14 days [R1]"],
        set_site_verifications: [],
        set_claims_checked: [
          {
            statement: "Built-in snippet requires zero prerequisites",
            verdict: "contradicted",
            evidence_summary: ["Site must first appear in the directory [R1]"],
            counter_evidence: ["Author post omitted eligibility prerequisite [R1]"],
          },
        ],
      },
      { action: "REFINE", changeReason: "Rewrite steps and claims in place", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(replaced.ok, true, JSON.stringify(replaced));
    assert.deepEqual(replaced.content.mechanism, ["Updated causal lever grounded in official docs [R1]."]);
    assert.equal(replaced.content.execution.steps.length, 2);
    assert.equal(replaced.content.execution.steps[0].title, "Step 1 fixed");
    assert.equal(replaced.content.site_verifications.length, 0);
    assert.equal(replaced.content.claims_checked.length, 1);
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

    // Rejects non-array runtime values, null/malformed object-array elements, bad categories/phases, and unknown keys cleanly.
    const badTypes = applyPlaybookEvolutionPatch(
      base,
      {
        set_mechanism: "bare string",
        set_inputs: ["ok", 42],
        set_steps: [null],
        append_sources: [null, {}],
        append_related: [null, {}],
        categories: null,
        secondary_phases: "acquisition",
        set_step: [],
      },
      { action: "REFINE", changeReason: "Bad runtime types", todayIso: "2026-12-14T00:00:00Z" },
    );
    assert.equal(badTypes.ok, false);
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_mechanism"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_inputs[1]"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.set_steps[0]"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.append_sources[0]"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.append_related[0]"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.categories"));
    assert.ok(badTypes.issues.some((i) => i.code === "INVALID_TYPE" && i.path === "patch.secondary_phases"));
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
});
