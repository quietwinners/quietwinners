// Unit tests for @quietwinners/core/playbook: vocab, validator, patches, YAML round-trip, and audit.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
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
  resolveAarrrGoal,
  resolvePlaybookBudgetTier,
  resolvePlaybookCategory,
  resolvePlaybookStage,
  serializePlaybookDocumentMarkdown,
  serializePlaybookYaml,
  validatePlaybookContent,
} from "../dist/browser.js";

function validActiveContent(overrides = {}) {
  return {
    entry_kind: "tactic",
    knowledge_status: "active",
    evidence_level: "L3",
    primary_goal: "acquisition",
    secondary_goals: ["activation"],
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
  test("validates complete active tactic and normalizes aliases across AARRR, categories, stages, and budget", () => {
    const raw = validActiveContent({
      primary_goal: "traffic",
      secondary_goals: ["monetization"],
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
    assert.equal(res.content.primary_goal, "acquisition");
    assert.deepEqual(res.content.secondary_goals, ["revenue"]);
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
      primary_goal: "acquisition",
      secondary_goals: [],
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
    assert.equal(meta.primary_goal, "acquisition");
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
      assert.equal(resolveAarrrGoal(protoKey).ok, false, `goal "${protoKey}" must not resolve`);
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
    assert.equal(truncated.length, 399, "Must not split trailing UTF-16 surrogate pair at 400-char boundary");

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
      "  primary_goal: acquisition",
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
});
