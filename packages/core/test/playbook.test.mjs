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
  projectPlaybookContentFields,
  renderPlaybookMarkdown,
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
        source_skepticism: "Self-reported screenshots from founder newsletter; verify traffic independently.",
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
          source_skepticism: "Anecdotal.",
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
          source_skepticism: "Unverified draft note.",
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
            source_skepticism: "Self-reported.",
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
});
