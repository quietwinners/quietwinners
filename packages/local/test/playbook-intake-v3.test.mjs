// End-to-end local tests for 3.0.0 playbook intake overhaul:
// split save_my_playbook/update_my_playbook, quotes, removed-field migration hints,
// same-URL multi-tactic intake, dedup mode, literal \n unescape, stable step IDs,
// separate local my_notes storage, fork redirect, project detach, and legacy file compatibility.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { handleMcpMessage, validateToolResult } from "@quietwinners/core";
import { createLocalRuntime } from "../dist/index.js";

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

async function callChecked(dispatch, toolName, args, seqRef) {
  const reply = await handleMcpMessage(
    JSON.stringify({
      jsonrpc: "2.0",
      id: ++seqRef.n,
      method: "tools/call",
      params: { name: toolName, arguments: args },
    }),
    dispatch,
  );
  assert.equal(reply.status, 200);
  assert.equal(
    reply.body.result.isError,
    undefined,
    `Unexpected tool error on ${toolName}: ${JSON.stringify(reply.body.result)}`,
  );
  const structured = reply.body.result.structuredContent;
  const problems = validateToolResult(toolName, structured);
  assert.equal(problems, null, `Output schema violation for ${toolName}: ${JSON.stringify(problems)}`);
  return structured;
}

async function callExpectError(dispatch, toolName, args, expectedCode, seqRef) {
  const reply = await handleMcpMessage(
    JSON.stringify({
      jsonrpc: "2.0",
      id: ++seqRef.n,
      method: "tools/call",
      params: { name: toolName, arguments: args },
    }),
    dispatch,
  );
  assert.equal(reply.status, 200);
  assert.equal(reply.body.result.isError, true, `Expected error ${expectedCode} on ${toolName}`);
  const parsed = JSON.parse(reply.body.result.content[0].text);
  assert.equal(parsed.error.code, expectedCode, `Expected ${expectedCode}, got ${JSON.stringify(parsed.error)}`);
  return parsed.error;
}

function makeQuotedTactic(overrides = {}) {
  return {
    entry_kind: "tactic",
    knowledge_status: "active",
    evidence_level: "L3",
    tags: ["pricing", "onboarding"],
    conditions: {
      budget: "zero_budget",
      cadence: "one_off",
      team_size: "solo",
      time_to_results: "short_term",
    },
    at_a_glance: {
      best_for: "Self-serve SaaS apps with annual and monthly tiers",
    },
    proof: [
      {
        subject: "Example SaaS",
        outcome: "positive",
        metric: "Annual mix 24% -> 39%",
        takeaway: "Defaulting the pricing toggle to annual lifted prepaid share from 24% to 39%.",
        when: "2026 Q3",
        caveat: "Measured across 1,400 checkouts without changing tier prices.",
        quotes: [
          {
            ref: "R1",
            text: "Switching the default toggle to annual raised annual checkout share from 24% to 39%.",
          },
        ],
      },
    ],
    how_to: {
      steps: [
        { title: "Set annual tab as default on the pricing page" },
        { title: "Display effective monthly equivalent beside annual total" },
        { title: "Keep one-click switch back to monthly billing visible" },
      ],
    },
    sources: [
      {
        ref: "R1",
        title: "Annual Billing Toggle Experiment",
        author: "Alex Founder",
        publisher: "Growth Notes",
        url: "https://example.com/posts/annual-billing-experiments",
        evidence_level: "L3",
        origin: "first_party_internal",
        published_at: "2026-10-15",
        verified_at: "2026-12-20",
      },
    ],
    ...overrides,
  };
}

describe("3.0.0 playbook intake overhaul (E2E local MCP)", () => {
  it("enforces proof/own-run gate, optional fields, deprecated-field errors, claim_check multi-source gate, and newline unescaping", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-gates-");
    const playbooksDir = join(tmpDir, "playbooks");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      now: () => new Date("2026-12-20T09:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // 1. Active tactic omitting why_it_works, skip_if, and examples passes when proof has quotes.
      const slimOk = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Default Pricing Toggle to Annual Billing",
          summary: "Switch default billing toggle to annual to raise prepaid plan share.",
          content: makeQuotedTactic(),
        },
        seq,
      );
      assert.equal(slimOk.status, "saved");
      assert.equal(slimOk.created, true);

      // 2. Active tactic without proof AND without my_notes.runs fails.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Unbacked Active Tactic",
          summary: "Missing both proof and own runs.",
          content: makeQuotedTactic({ proof: [] }),
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );

      // 3. Active tactic without proof SUCCEEDS when my_notes.runs supplies own-run evidence.
      const ownRunOk = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Own Run Backed Onboarding Checklist",
          summary: "Short interactive setup checklist validated on our own signup flow.",
          content: makeQuotedTactic({
            proof: [],
            sources: [],
          }),
          my_notes: {
            runs: [
              {
                date: "2026-12-18",
                outcome: "positive",
                summary: "Activation rose from 18% to 29% across 240 new signups.",
              },
            ],
          },
        },
        seq,
      );
      assert.equal(ownRunOk.status, "saved");
      assert.equal(ownRunOk.my_notes.runs.length, 1);

      // 4. All 5 removed fields are rejected on new saves (draft or active) with migration guidance.
      const deprecatedCases = [
        ["at_a_glance.cost_note", { at_a_glance: { best_for: "SaaS", cost_note: "1 day" } }, /conditions/],
        ["content.first_test", { first_test: { experiment: "Test", kill_criteria: "Stop" } }, /my_notes\.first_test/],
        ["content.my_runs", { my_runs: [{ date: "2026-12-10", outcome: "positive", summary: "Worked" }] }, /my_notes\.runs/],
        ["how_to.checks", { how_to: { steps: [{ title: "Do it" }], checks: [{ what: "a", verify: "b" }] } }, /steps/],
        [
          "sources[].excerpt",
          {
            sources: [
              {
                ...makeQuotedTactic().sources[0],
                excerpt: "Old excerpt",
              },
            ],
          },
          /quotes/,
        ],
      ];
      for (const [label, patch, pattern] of deprecatedCases) {
        const err = await callExpectError(
          rt.dispatch,
          "save_my_playbook",
          {
            action: "create",
            title: `Deprecated ${label}`,
            summary: "Should fail with migration guidance.",
            content: makeQuotedTactic({ knowledge_status: "draft", ...patch }),
          },
          "INVALID_ARGUMENTS",
          seq,
        );
        assert.ok(
          err.data.fields.some((f) => pattern.test(f.problem)),
          `Expected migration hint matching ${pattern} for ${label}, got ${JSON.stringify(err.data.fields)}`,
        );
      }

      // 5. Single-source L4/L5 active claim_check fails; draft passes; 2 sources passes.
      const singleClaim = {
        entry_kind: "claim_check",
        knowledge_status: "active",
        evidence_level: "L4",
        tags: ["pricing"],
        at_a_glance: { best_for: "Teams copying trial lengths from one blog post" },
        claim_verdict: {
          statement: "Shorter trials always convert better",
          verdict: "contradicted",
          reasoning: "Single post reported higher conversion on 7-day trials.",
        },
        proof: [
          {
            subject: "Single App",
            outcome: "cautionary",
            takeaway: "Reported 7-day beat 14-day in one post.",
            quotes: [{ ref: "R1", text: "7-day trials outperformed 14-day trials in Q2." }],
          },
        ],
        sources: [
          {
            ref: "R1",
            title: "Trial Length Post",
            author: "Pat",
            publisher: "Blog",
            url: "https://example.com/trial-post-1",
            evidence_level: "L4",
            origin: "author_claim",
            published_at: "2026-10-01",
            verified_at: "2026-12-20",
          },
        ],
      };
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Single Source Claim Check",
          summary: "Should fail active L4 single-source check.",
          content: singleClaim,
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
      const claimDraft = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Single Source Claim Check Draft",
          summary: "Allowed as draft while uncorroborated.",
          content: { ...singleClaim, knowledge_status: "draft" },
        },
        seq,
      );
      assert.equal(claimDraft.knowledge_status, "draft");

      const claimTwoSources = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Corroborated Trial Length Claim Check",
          summary: "Backed by two independent sources.",
          content: {
            ...singleClaim,
            sources: [
              ...singleClaim.sources,
              {
                ref: "R2",
                title: "Second Trial Benchmark",
                author: "Sam",
                publisher: "Substack",
                url: "https://example.org/trial-post-2",
                evidence_level: "L4",
                origin: "author_claim",
                published_at: "2026-11-01",
                verified_at: "2026-12-20",
              },
            ],
            proof: [
              {
                ...singleClaim.proof[0],
                quotes: [
                  ...singleClaim.proof[0].quotes,
                  { ref: "R2", text: "Shorter trials lifted immediate conversion on self-serve plans." },
                ],
              },
            ],
          },
        },
        seq,
      );
      assert.equal(claimTwoSources.knowledge_status, "active");

      // 6. save_my_playbook rejects patch parameter; literal \n converts in non-code examples only.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "No Patch Allowed",
          content: makeQuotedTactic(),
          patch: { set_notes: "not allowed on save_my_playbook" },
        },
        "INVALID_ARGUMENTS",
        seq,
      );

      const escapedSaved = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Cold Outreach Follow-up Templates",
          summary: "Keep follow-up lines scannable with clean breaks.",
          content: makeQuotedTactic({
            how_to: {
              steps: [
                {
                  title: "Format outreach messages cleanly",
                  examples: [
                    {
                      kind: "compare",
                      label: "Subject and opener",
                      bad: "Hi,\\nChecking in.",
                      good: "Hi Alex,\\nSaw your pricing update yesterday.",
                    },
                    {
                      kind: "snippet",
                      label: "Prose template",
                      style: "prose",
                      text: "Line one\\nLine two",
                    },
                    {
                      kind: "snippet",
                      label: "Code split snippet",
                      style: "code",
                      text: 'rows.join("\\n")',
                    },
                  ],
                },
              ],
            },
          }),
        },
        seq,
      );
      const escapedDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: escapedSaved.private_playbook_id },
        seq,
      );
      const examples = escapedDetail.playbook.content.how_to.steps[0].examples;
      assert.equal(examples[0].bad, "Hi,\nChecking in.");
      assert.equal(examples[0].good, "Hi Alex,\nSaw your pricing update yesterday.");
      assert.equal(examples[1].text, "Line one\nLine two");
      assert.equal(examples[2].text, 'rows.join("\\n")');
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("saves 3 tactics from the same URL with non-blocking same_source_playbooks, serves strict 6-field dedup mode, and reads legacy files cleanly", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-dedup-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      now: () => new Date("2026-12-20T10:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      const sharedUrl = "https://example.com/podcast/growth-deep-dive";
      const titles = [
        "Default Pricing Toggle to Annual Billing",
        "Add Contextual Exit Survey on Trial Cancel",
        "Publish Interactive ROI Calculators for Search",
      ];
      const savedIds = [];

      for (let i = 0; i < titles.length; i += 1) {
        const res = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          {
            action: "create",
            title: titles[i],
            summary: `Distinct tactic #${i + 1} from the same long podcast.`,
            content: makeQuotedTactic({
              sources: [
                {
                  ref: "R1",
                  title: "Growth Deep Dive Episode 42",
                  author: "Host",
                  publisher: "Growth Pod",
                  url: sharedUrl,
                  evidence_level: "L4",
                  origin: "author_claim",
                  published_at: "2026-11-01",
                  verified_at: "2026-12-20",
                },
              ],
            }),
          },
          seq,
        );
        assert.equal(res.status, "saved");
        assert.equal(res.created, true);
        if (i === 0) {
          assert.equal(res.same_source_playbooks, undefined);
        } else {
          assert.equal(res.same_source_playbooks.length, i);
          assert.deepEqual(
            res.same_source_playbooks.map((m) => m.private_playbook_id).sort(),
            [...savedIds].sort(),
          );
          assert.equal(res.same_source_playbooks[0].matched_url, sharedUrl);
        }
        savedIds.push(res.private_playbook_id);
      }

      // Near-identical title still blocks with PLAYBOOK_DUPLICATE_DETECTED.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Default Pricing Toggle to Annual Billing Plans",
          summary: "Duplicate title test.",
          content: makeQuotedTactic(),
        },
        "PLAYBOOK_DUPLICATE_DETECTED",
        seq,
      );

      // Write a legacy 2.18.0 YAML playbook file on disk (excerpt, checks, cost_note, first_test, my_runs, no quotes, no step.id).
      const legacyYaml = [
        "private_playbook_id: local_pb_legacy-v2-card",
        'title: "Legacy V2 Calculator Card"',
        'summary: "Legacy format file written before 3.0.0."',
        "custom_tags: []",
        "base_version: 1",
        'version_label: "1.0"',
        "archived: false",
        'updated_at: "2026-12-10T00:00:00.000Z"',
        "content:",
        "  entry_kind: tactic",
        "  knowledge_status: active",
        "  evidence_level: L3",
        "  tags:",
        "    - free_tools",
        "  conditions:",
        "    budget: zero_budget",
        "    cadence: one_off",
        "    team_size: solo",
        "    time_to_results: mid_term",
        "  at_a_glance:",
        '    best_for: "Utilities with search intent"',
        '    skip_if: "Zero search volume"',
        '    cost_note: "1 day build"',
        "  why_it_works:",
        '    - "Free tools capture search intent [R1]."',
        "  proof: []",
        "  first_test:",
        '    experiment: "Build 1 tool"',
        '    kill_criteria: "Under 10 visits in 30 days"',
        "  how_to:",
        "    steps:",
        '      - title: "Ship one calculator"',
        '        detail: "Keep output instant [R1]."',
        "    checks:",
        '      - what: "HTTP 200"',
        '        verify: "curl returns 200"',
        "  sources:",
        "    - ref: R1",
        '      title: "Legacy Source"',
        '      author: "Old Author"',
        '      publisher: "Old Blog"',
        '      url: "https://legacy.example.com/post"',
        "      evidence_level: L3",
        "      origin: first_party_internal",
        '      published_at: "2026-10-01"',
        '      verified_at: "2026-12-10"',
        '      excerpt: "Legacy excerpt text."',
        "  my_runs:",
        '    - date: "2026-12-09"',
        "      outcome: positive",
        '      summary: "Legacy run logged in body."',
        "  conflicts: []",
        "  related: []",
        "  history:",
        '    - at: "2026-12-10"',
        "      action: NEW",
        '      summary: "Created under v2."',
        "",
      ].join("\n");
      writeFileSync(join(playbooksDir, "legacy-v2-card.yaml"), legacyYaml, "utf8");

      // Legacy file reads cleanly in detail, list, dedup, and audit with zero issues!
      const dedupRes = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "dedup" }, seq);
      assert.equal(dedupRes.playbooks.length, 4);
      for (const item of dedupRes.playbooks) {
        assert.deepEqual(Object.keys(item).sort(), [
          "entry_kind",
          "private_playbook_id",
          "source_urls",
          "summary",
          "tags",
          "title",
        ]);
      }

      const legacyDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_legacy-v2-card" },
        seq,
      );
      assert.equal(legacyDetail.playbook.title, "Legacy V2 Calculator Card");
      assert.equal(legacyDetail.playbook.content.sources[0].excerpt, "Legacy excerpt text.");

      const auditRes = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(auditRes.audit.ok, true, JSON.stringify(auditRes.audit.issues));
      assert.deepEqual(Object.keys(auditRes.audit).sort(), [
        "active_count",
        "archived_count",
        "contested_count",
        "contested_ids",
        "draft_count",
        "issues",
        "ok",
        "stale_ids",
        "superseded_count",
        "superseded_ids",
        "total_playbooks",
      ]);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("stores my_notes separately without touching playbook files, tracks step IDs across edits, redirects official forks, and detaches deleted projects safely", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-notes-");
    const playbooksDir = join(tmpDir, "playbooks");
    const notesPath = join(tmpDir, "playbook-notes.json");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      playbookNotesPath: notesPath,
      now: () => new Date("2026-12-20T11:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // Create 2 projects.
      const projA = await callChecked(
        rt.dispatch,
        "save_my_project",
        { name: "Alpha App", my_domain: "alpha.example", pitch: "Self-serve design utility" },
        seq,
      );
      const projB = await callChecked(
        rt.dispatch,
        "save_my_project",
        { name: "Beta Tool", my_domain: "beta.example", pitch: "API monitoring tool" },
        seq,
      );

      // 1. Create a private playbook with 3 steps (no explicit IDs -> server assigns s1, s2, s3) + initial my_notes for Alpha.
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Annual Toggle Pricing Playbook",
          summary: "Default billing toggle to annual plans.",
          content: makeQuotedTactic(),
          my_notes: {
            project_id: projA.project_id,
            step_notes: [
              { step_id: "s1", note: "Alpha App: default toggle on /pricing" },
              { step_id: "s2", note: "Alpha App: show $15/mo billed yearly" },
            ],
            first_test: {
              experiment: "Run 14-day toggle test on Alpha App checkout",
              kill_criteria: "Checkout conversion drops > 10%",
            },
          },
        },
        seq,
      );
      const pbId = created.private_playbook_id;
      const pbFilePath = join(playbooksDir, created.location);
      const yamlAfterCreate = readFileSync(pbFilePath, "utf8");
      assert.equal(existsSync(notesPath), true, "Separate playbook-notes.json must be created");
      assert.equal(yamlAfterCreate.includes("Alpha App"), false, "User product details must NEVER enter playbook YAML");
      assert.equal(yamlAfterCreate.includes("id: s1"), true);
      assert.equal(yamlAfterCreate.includes("id: s2"), true);
      assert.equal(yamlAfterCreate.includes("id: s3"), true);

      // 2. Attach standalone personal notes WITHOUT a project (project_id: null) AND for Beta -> YAML file untouched!
      const generalNote = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: {
            step_notes: [{ step_id: null, note: "General reminder: always keep monthly toggle accessible." }],
          },
        },
        seq,
      );
      assert.equal(generalNote.status, "note_saved");
      assert.equal(generalNote.playbook_scope, "private");
      assert.equal(generalNote.my_notes.project_id, null);

      const betaNote = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: {
            project_id: projB.project_id,
            append_runs: [{ date: "2026-12-19", outcome: "positive", summary: "Beta Tool annual share +11%." }],
          },
        },
        seq,
      );
      assert.equal(betaNote.status, "note_saved");
      assert.equal(betaNote.my_notes.project_name, "Beta Tool");
      assert.equal(readFileSync(pbFilePath, "utf8"), yamlAfterCreate, "Attaching my_notes must not touch playbook YAML");

      // 3. Reading with project_id filters to that project (+ general null notes); without project_id returns all with project_name.
      const detailAll = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      assert.equal(detailAll.playbook.my_notes.length, 3);
      assert.deepEqual(
        detailAll.playbook.my_notes.map((n) => n.project_name).sort(),
        ["Alpha App", "Beta Tool", null].sort(),
      );

      const detailAlpha = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId, project_id: projA.project_id },
        seq,
      );
      assert.equal(detailAlpha.playbook.my_notes.length, 2);
      assert.equal(detailAlpha.playbook.my_notes[0].project_name, "Alpha App");
      assert.equal(detailAlpha.playbook.my_notes[1].project_id, null);

      // get_playbook also returns attached my_notes cleanly.
      const slug = created.location.replace(/\.yaml$/, "");
      const readViaGetPlaybook = await callChecked(
        rt.dispatch,
        "get_playbook",
        { playbook_id: slug, project_id: projB.project_id },
        seq,
      );
      assert.equal(readViaGetPlaybook.playbook.my_notes[0].project_name, "Beta Tool");

      // 4. Evolve steps: keep s1 & s3, delete s2, add a new step -> new step gets s4 (NEVER reuses s2!),
      //    and reading my_notes keeps s1 attached to s1 while falling back deleted s2 note to step_id: null!
      const evolved1 = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Remove step s2 and add checkout preview step",
          patch: {
            set_steps: [
              { id: "s1", title: "Set annual tab as default on the pricing page" },
              { id: "s3", title: "Keep one-click switch back to monthly billing visible" },
              { title: "Preview savings badge next to checkout button" },
            ],
          },
        },
        seq,
      );
      assert.equal(evolved1.base_version, 2);
      const afterEdit = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId, project_id: projA.project_id },
        seq,
      );
      assert.deepEqual(
        afterEdit.playbook.content.how_to.steps.map((s) => s.id),
        ["s1", "s3", "s4"],
      );
      const alphaNotesAfterEdit = afterEdit.playbook.my_notes.find((n) => n.project_id === projA.project_id);
      assert.deepEqual(
        alphaNotesAfterEdit.step_notes.map((sn) => sn.step_id),
        ["s1", null],
      );

      // Second edit deleting s4 and adding another step -> assigns s5 (still never reuses s2 or s4!).
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 2,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Replace s4 with new step",
          patch: {
            set_steps: [
              { id: "s1", title: "Set annual tab as default on the pricing page" },
              { id: "s3", title: "Keep one-click switch back to monthly billing visible" },
              { title: "Track annual plan share weekly" },
            ],
          },
        },
        seq,
      );
      const afterEdit2 = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      assert.deepEqual(
        afterEdit2.playbook.content.how_to.steps.map((s) => s.id),
        ["s1", "s3", "s5"],
      );

      // 5. Standalone notes on an official playbook (without forking), then redirect once an active fork exists!
      const officialNote = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          playbook_id: "pb_programmatic_seo",
          my_notes: {
            project_id: projA.project_id,
            step_notes: [{ step_id: "s1", note: "Build 10 template comparison pages for Alpha App." }],
          },
        },
        seq,
      );
      assert.equal(officialNote.status, "note_saved");
      assert.equal(officialNote.playbook_id, "pb_programmatic_seo");
      assert.equal(officialNote.playbook_scope, "official");
      assert.equal(officialNote.private_playbook_id, null);

      // Now create a private fork with upstream pointing to pb_programmatic_seo -> future notes redirect to the fork!
      const forkOfOfficial = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "My Programmatic SEO Fork",
          summary: "Customized copy of pb_programmatic_seo.",
          content: makeQuotedTactic({
            upstream: { playbook_id: "pb_programmatic_seo", version: 1 },
          }),
        },
        seq,
      );
      const redirectedNote = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          playbook_id: "pb_programmatic_seo",
          my_notes: {
            project_id: projB.project_id,
            step_notes: [{ step_id: "s1", note: "Beta Tool pSEO note should attach to active fork." }],
          },
        },
        seq,
      );
      assert.equal(redirectedNote.status, "note_saved");
      assert.equal(redirectedNote.playbook_id, forkOfOfficial.private_playbook_id);
      assert.equal(redirectedNote.private_playbook_id, forkOfOfficial.private_playbook_id);
      assert.equal(redirectedNote.playbook_scope, "private");
      assert.equal(redirectedNote.redirected_from_playbook_id, "pb_programmatic_seo");

      // 6. Detaching a deleted project preserves all note content under project_id: null (merging cleanly with existing null note).
      const detachedCount = await rt.ports.playbookNotes.detachProjectFromNotes(
        projA.project_id,
        "2026-12-20T12:00:00.000Z",
      );
      assert.ok(detachedCount >= 2);
      const afterDetach = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      // Alpha App's note merged into project_id: null; Beta Tool's note stayed on Beta Tool.
      assert.equal(afterDetach.playbook.my_notes.length, 2);
      const mergedNull = afterDetach.playbook.my_notes.find((n) => n.project_id === null);
      assert.ok(mergedNull);
      assert.equal(mergedNull.first_test.experiment, "Run 14-day toggle test on Alpha App checkout");
      assert.ok(mergedNull.step_notes.some((sn) => sn.note.includes("Alpha App: default toggle")));
      assert.ok(mergedNull.step_notes.some((sn) => sn.note.includes("General reminder")));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
