// End-to-end local tests for 3.0.0 playbook intake overhaul:
// split save_my_playbook/update_my_playbook, quotes, removed-field migration hints,
// same-URL multi-tactic intake, dedup mode, literal \n unescape, stable step IDs,
// separate local my_notes storage, fork redirect, project detach, and legacy file compatibility.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";
import {
  createLocalRuntime,
  LocalPlaybookNotesStore,
  LocalPlaybookStore,
  SqliteSiteResearchStore,
} from "../dist/index.js";
import { buildPlaybookDetailPayload, exportLocalPlaybookPayload } from "../dist/server/dashboardApi.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST_INDEX_URL = pathToFileURL(join(HERE, "..", "dist", "index.js")).href;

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
  const { structuredContent, content } = reply.body.result;
  const structured = structuredContent ?? (reply.body.result.isError ? undefined : JSON.parse(content[0].text));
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
      assert.equal(slimOk.status, "pending_verification");
      assert.equal(slimOk.created, true);
      assert.equal(slimOk.url, undefined);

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
      assert.equal(ownRunOk.status, "pending_verification");
      assert.equal(ownRunOk.my_notes.runs.length, 1);

      // 4. Unknown body fields are rejected with standard additionalProperties errors.
      const unknownFieldErr = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Unknown Body Field",
          summary: "Should fail with standard schema rejection.",
          content: makeQuotedTactic({ knowledge_status: "draft", unknown_field: "nope" }),
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(
        unknownFieldErr.data.fields.some(
          (f) => f.path === "content.unknown_field" && f.code === "additionalProperties",
        ),
        `Expected additionalProperties error, got ${JSON.stringify(unknownFieldErr.data.fields)}`,
      );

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
        assert.equal(res.status, "pending_verification");
        assert.equal(res.created, true);
        assert.equal(res.url, undefined);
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

      // The same title still blocks with PLAYBOOK_DUPLICATE_DETECTED.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Default pricing toggle to annual billing",
          summary: "Duplicate title test.",
          content: makeQuotedTactic(),
        },
        "PLAYBOOK_DUPLICATE_DETECTED",
        seq,
      );

      // Dedup mode returns strict 6-field rows and audit passes cleanly.
      const dedupRes = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "dedup" }, seq);
      assert.equal(dedupRes.playbooks.length, 3);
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

  it("stores my_notes in SQLite without touching playbook files, tracks step IDs across edits, redirects official forks, and detaches deleted projects safely", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-notes-");
    const playbooksDir = join(tmpDir, "playbooks");
    const dbPath = join(tmpDir, "quietwinners.db");
    const rt = createLocalRuntime({
      dbPath,
      playbooksDir,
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
      const createdDetail = await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: pbId }, seq);
      const pbFilePath = join(playbooksDir, createdDetail.playbook.location);
      const yamlAfterCreate = readFileSync(pbFilePath, "utf8");
      assert.equal(existsSync(dbPath), true, "Local SQLite database must exist");
      if (process.platform !== "win32") {
        assert.equal(statSync(dbPath).mode & 0o777, 0o600, "SQLite DB file must stay 0600");
      }
      assert.equal(yamlAfterCreate.includes("Alpha App"), false, "User product details must NEVER enter playbook YAML");
      assert.equal(yamlAfterCreate.includes("id: s1"), true);
      assert.equal(yamlAfterCreate.includes("id: s2"), true);
      assert.equal(yamlAfterCreate.includes("id: s3"), true);

      // 2. Attach standalone personal notes WITHOUT a project (project_id: null, with its own first_test) AND for Beta -> YAML file untouched!
      const generalNote = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: {
            step_notes: [{ step_id: null, note: "General reminder: always keep monthly toggle accessible." }],
            first_test: {
              experiment: "General baseline pricing toggle test",
              kill_criteria: "Baseline checkout drops > 5%",
            },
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
      const slug = createdDetail.playbook.location.replace(/\.yaml$/, "");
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
      assert.equal(officialNote.private_playbook_id, undefined);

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

      // 6. Deleting a project leaves its notes intact with project_id preserved, marks project_deleted: true on read,
      //    keeps general and deleted-project first_test separate, and still allows editing and clearing those notes.
      rt.siteResearch.db.prepare("DELETE FROM projects WHERE id = ?").run(projA.project_id);
      const afterProjectDelete = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      assert.equal(afterProjectDelete.playbook.my_notes.length, 3);
      const deletedProjNote = afterProjectDelete.playbook.my_notes.find((n) => n.project_id === projA.project_id);
      const generalNoteAfter = afterProjectDelete.playbook.my_notes.find((n) => n.project_id === null);
      assert.ok(deletedProjNote, "Deleted project note row must stay intact under its original project_id");
      assert.equal(deletedProjNote.project_deleted, true);
      assert.equal(deletedProjNote.project_name, null);
      assert.equal(deletedProjNote.first_test?.experiment, "Run 14-day toggle test on Alpha App checkout");
      assert.equal(generalNoteAfter?.first_test?.experiment, "General baseline pricing toggle test");

      // Editing a deleted project's existing note succeeds (while an unknown project_id with no notes still fails).
      const editedDeleted = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: {
            project_id: projA.project_id,
            step_notes: [{ step_id: "s1", note: "Updated note after project deletion" }],
          },
        },
        seq,
      );
      assert.equal(editedDeleted.my_notes.project_deleted, true);
      assert.ok(
        editedDeleted.my_notes.step_notes.some((sn) => sn.step_id === "s1" && sn.note === "Updated note after project deletion"),
      );

      // Clearing a deleted project's existing note completely deletes the row cleanly.
      const clearedDeleted = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: {
            project_id: projA.project_id,
            step_notes: [],
            first_test: null,
            runs: [],
          },
        },
        seq,
      );
      assert.equal(clearedDeleted.my_notes, undefined);
      const afterClearDeleted = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      assert.equal(afterClearDeleted.playbook.my_notes.length, 2);

      // Brand-new note on an unknown/deleted project with no existing notes on this playbook is still rejected.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: {
            project_id: "proj_never_existed",
            step_notes: [{ step_id: "s1", note: "Should fail" }],
          },
        },
        "PROJECT_NOT_FOUND",
        seq,
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("fails closed on corrupted SQLite database and loses zero writes under 2-process concurrency", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-sqlite-safety-");
    const playbooksDir = join(tmpDir, "playbooks");
    const dbPath = join(tmpDir, "quietwinners.db");
    try {
      // 1. Seed a real database with notes, then corrupt the SQLite header -> opening MUST throw, never wipe or return empty.
      const seedRt = createLocalRuntime({
        dbPath,
        playbooksDir,
        now: () => new Date("2026-12-20T11:00:00.000Z"),
      });
      await seedRt.ports.playbookNotes.upsertPlaybookNotes({
        playbookId: "local_pb_seed",
        playbookScope: "private",
        notes: {
          project_id: null,
          append_runs: [{ date: "2026-12-20", outcome: "positive", summary: "Seed run 1" }],
        },
        nowIso: "2026-12-20T11:00:00.000Z",
      });
      seedRt.close();

      const corruptedPath = join(tmpDir, "corrupted.db");
      writeFileSync(corruptedPath, "NOT A VALID SQLITE FILE - TRUNCATED", "utf8");
      assert.throws(() => new SqliteSiteResearchStore({ dbPath: corruptedPath }));

      // 2. Real 2-process concurrency: 2 independent Node processes each append 50 runs to the same playbook -> 100/100 retained.
      const concurrentDbPath = join(tmpDir, "concurrent.db");
      const initStore = new SqliteSiteResearchStore({ dbPath: concurrentDbPath });
      initStore.close();

      const workerScript = `
        import { LocalPlaybookNotesStore, SqliteSiteResearchStore } from ${JSON.stringify(DIST_INDEX_URL)};
        const workerId = process.argv[1];
        const dbPath = process.argv[2];
        const store = new SqliteSiteResearchStore({ dbPath });
        const notes = new LocalPlaybookNotesStore(store);
        try {
          for (let i = 0; i < 50; i += 1) {
            await notes.upsertPlaybookNotes({
              playbookId: "local_pb_concurrent",
              playbookScope: "private",
              notes: {
                project_id: null,
                append_runs: [{
                  date: "2026-12-20",
                  outcome: "positive",
                  summary: workerId + "-run-" + i,
                }],
              },
              nowIso: "2026-12-20T12:00:00.000Z",
            });
          }
        } finally {
          store.close();
        }
      `;
      const runWorker = (workerId) =>
        new Promise((resolve, reject) => {
          const child = spawn(
            process.execPath,
            ["--input-type=module", "-e", workerScript, workerId, concurrentDbPath],
            { stdio: ["ignore", "pipe", "pipe"] },
          );
          let stderr = "";
          child.stderr.on("data", (chunk) => {
            stderr += chunk.toString("utf8");
          });
          child.on("error", reject);
          child.on("exit", (code) => {
            if (code === 0) resolve();
            else reject(new Error(`worker ${workerId} exited with ${code}: ${stderr}`));
          });
        });

      await Promise.all([runWorker("procA"), runWorker("procB")]);

      const verifyStore = new SqliteSiteResearchStore({ dbPath: concurrentDbPath });
      const verifyNotes = new LocalPlaybookNotesStore(verifyStore);
      try {
        const rows = await verifyNotes.getPlaybookNotes("local_pb_concurrent");
        assert.equal(rows.length, 1);
        assert.equal(rows[0].runs.length, 100, "All 100 concurrent runs from both processes must be preserved");
        const summaries = new Set(rows[0].runs.map((r) => r.summary));
        assert.equal(summaries.size, 100);
      } finally {
        verifyStore.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("merges step_notes per step, rejects unknown step_ids, aligns steps on import_key and full-content fork, assigns legacy step IDs on read, and reconciles empty steps", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-steps-");
    const playbooksDir = join(tmpDir, "playbooks");
    const dbPath = join(tmpDir, "quietwinners.db");
    const rt = createLocalRuntime({
      dbPath,
      playbooksDir,
      now: () => new Date("2026-12-20T11:30:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // 1. Unknown step_id s99 on create is rejected BEFORE writing any file to disk.
      const badCreate = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Unknown Step Note Playbook",
          content: makeQuotedTactic(),
          my_notes: { step_notes: [{ step_id: "s99", note: "Nonexistent step" }] },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
      assert.ok(badCreate.data.issues.some((i) => i.code === "UNKNOWN_STEP_ID" && /s1, s2, s3/.test(i.message)));
      const createdListAfterFail = await callChecked(rt.dispatch, "get_my_playbooks", {}, seq);
      assert.equal(createdListAfterFail.playbooks.length, 0, "Failed create must write nothing to disk");

      // 2. Create with import_key and attach step_notes s1, s2; then send s3 only -> s1, s2, s3 ALL kept; clear s2 -> s1, s3 kept.
      const imported = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Step Alignment Playbook",
          import_key: "import-align-1",
          content: makeQuotedTactic({
            how_to: {
              steps: [
                { title: "Step Alpha" },
                { title: "Step Beta" },
                { title: "Step Gamma" },
              ],
            },
          }),
          my_notes: {
            step_notes: [
              { step_id: "s1", note: "Note on Alpha" },
              { step_id: "s2", note: "Note on Beta" },
            ],
          },
        },
        seq,
      );
      const pbId = imported.private_playbook_id;

      // Reject unknown s99 on action: note AND action: evolve.
      const badNote = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: { step_notes: [{ step_id: "s99", note: "Typo" }] },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
      assert.ok(badNote.data.issues.some((i) => i.code === "UNKNOWN_STEP_ID"));

      const badEvolve = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "wording",
          change_reason: "Update notes with typo step id",
          patch: { set_notes: "Updated" },
          my_notes: { step_notes: [{ step_id: "s99", note: "Typo" }] },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
      assert.ok(badEvolve.data.issues.some((i) => i.code === "UNKNOWN_STEP_ID"));

      // Per-step merge: submit s3 only -> s1, s2, s3 ALL remain.
      const mergedS3 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: { step_notes: [{ step_id: "s3", note: "Note on Gamma" }] },
        },
        seq,
      );
      assert.deepEqual(
        mergedS3.my_notes.step_notes.map((sn) => [sn.step_id, sn.note]),
        [
          ["s1", "Note on Alpha"],
          ["s2", "Note on Beta"],
          ["s3", "Note on Gamma"],
        ],
      );

      // Explicit single-step clear via note: null -> s1 & s3 remain.
      const clearedS3 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: { step_notes: [{ step_id: "s3", note: null }] },
        },
        seq,
      );
      assert.deepEqual(
        clearedS3.my_notes.step_notes.map((sn) => sn.step_id),
        ["s1", "s2"],
      );

      // 3. Re-import with same import_key inserting an unnumbered step in the middle -> Step Beta keeps s2, inserted gets s4!
      const reimported = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Step Alignment Playbook",
          import_key: "import-align-1",
          content: makeQuotedTactic({
            how_to: {
              steps: [
                { title: "Step Alpha" },
                { title: "Inserted Middle Step" },
                { title: "Step Beta" },
                { title: "Step Gamma" },
              ],
            },
          }),
        },
        seq,
      );
      assert.equal(reimported.created, false);
      const afterReimport = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      assert.deepEqual(
        afterReimport.playbook.content.how_to.steps.map((s) => [s.id, s.title]),
        [
          ["s1", "Step Alpha"],
          ["s4", "Inserted Middle Step"],
          ["s2", "Step Beta"],
          ["s3", "Step Gamma"],
        ],
      );
      assert.deepEqual(
        afterReimport.playbook.my_notes[0].step_notes.map((sn) => [sn.step_id, sn.note]),
        [
          ["s1", "Note on Alpha"],
          ["s2", "Note on Beta"],
        ],
      );

      // 4. Full-content fork inserting another unnumbered step before Step Beta -> Step Beta STILL keeps s2, new step gets s5,
      //    and copied note stays attached to Step Beta (s2)!
      const slug = afterReimport.playbook.location.replace(/\.yaml$/, "");
      const forkedFull = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "fork",
          source_playbook_id: slug,
          title: "Step Alignment Fork Full Content",
          change_type: "addition",
          change_reason: "Insert step in full-content fork",
          allow_duplicate: true,
          content: makeQuotedTactic({
            how_to: {
              steps: [
                { title: "Step Alpha" },
                { title: "Inserted Middle Step" },
                { title: "Fork Only Prep Step" },
                { title: "Step Beta" },
                { title: "Step Gamma" },
              ],
            },
          }),
        },
        seq,
      );
      const forkDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: forkedFull.private_playbook_id },
        seq,
      );
      assert.deepEqual(
        forkDetail.playbook.content.how_to.steps.map((s) => [s.id, s.title]),
        [
          ["s1", "Step Alpha"],
          ["s4", "Inserted Middle Step"],
          ["s5", "Fork Only Prep Step"],
          ["s2", "Step Beta"],
          ["s3", "Step Gamma"],
        ],
      );
      assert.deepEqual(
        forkDetail.playbook.my_notes[0].step_notes.map((sn) => [sn.step_id, sn.note]),
        [
          ["s1", "Note on Alpha"],
          ["s2", "Note on Beta"],
        ],
      );

      // 5. Deleting ALL steps on a draft playbook reconciles existing step_notes to step_id: null (not stuck on s2).
      const draftWithSteps = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Draft With Removable Steps",
          content: {
            entry_kind: "tactic",
            knowledge_status: "draft",
            evidence_level: "L4",
            tags: ["pricing"],
            how_to: {
              steps: [
                { title: "Draft Step One" },
                { title: "Draft Step Two" },
              ],
            },
            notes: "Keep idea note even after removing all steps.",
            sources: [],
            history: [{ at: "2026-12-20", action: "NEW", summary: "Initial draft" }],
          },
          my_notes: {
            step_notes: [
              { step_id: "s1", note: "Note on draft s1" },
              { step_id: "s2", note: "Note on draft s2" },
            ],
          },
        },
        seq,
      );
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: draftWithSteps.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "scope",
          change_reason: "Remove all steps from draft",
          patch: { set_steps: [] },
        },
        seq,
      );
      const afterEmptySteps = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: draftWithSteps.private_playbook_id },
        seq,
      );
      assert.equal(afterEmptySteps.playbook.content.how_to.steps.length, 0);
      assert.deepEqual(
        afterEmptySteps.playbook.my_notes[0].step_notes.map((sn) => sn.step_id),
        [null],
      );
      assert.match(afterEmptySteps.playbook.my_notes[0].step_notes[0].note, /Note on draft s1/);
      assert.match(afterEmptySteps.playbook.my_notes[0].step_notes[0].note, /Note on draft s2/);

      // 6. Legacy file stored without step IDs gets sequential s1, s2 on read, accepts s2 note, and persists without jumping.
      writeFileSync(
        join(playbooksDir, "legacy-unnumbered.yaml"),
        [
          "private_playbook_id: local_pb_legacy-unnumbered",
          "title: Legacy Unnumbered Playbook",
          "summary: Older playbook without step IDs.",
          "base_version: 1",
          "archived: false",
          'updated_at: "2026-12-01T00:00:00.000Z"',
          "content:",
          "  entry_kind: tactic",
          "  knowledge_status: active",
          "  evidence_level: L4",
          "  tags:",
          "    - pricing",
          "  at_a_glance:",
          "    best_for: SaaS with annual billing options",
          "  proof:",
          "    - subject: Acme App",
          "      outcome: positive",
          "      metric: Annual share rose 14%.",
          "      takeaway: Switching default billing to annual lifted share.",
          "      quotes:",
          "        - ref: R1",
          '          text: "Annual plan share increased by 14%."',
          "  how_to:",
          "    steps:",
          "      - title: Legacy Step One",
          "      - title: Legacy Step Two",
          "  sources:",
          "    - ref: R1",
          "      title: Case study",
          "      author: Jane",
          "      publisher: Blog",
          "      url: https://legacy-unnumbered.example/post",
          "      evidence_level: L4",
          "      origin: author_claim",
          '      published_at: "2026-12-01"',
          '      verified_at: "2026-12-01"',
          "  history:",
          '    - at: "2026-12-01"',
          "      action: NEW",
          "      summary: Initial save",
          "",
        ].join("\n"),
        "utf8",
      );
      const legacyRead = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_legacy-unnumbered" },
        seq,
      );
      assert.deepEqual(
        legacyRead.playbook.content.how_to.steps.map((s) => s.id),
        ["s1", "s2"],
      );
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: "local_pb_legacy-unnumbered",
          my_notes: { step_notes: [{ step_id: "s2", note: "Note on legacy step two" }] },
        },
        seq,
      );
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_legacy-unnumbered",
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Append a third step to legacy playbook",
          patch: { append_steps: [{ title: "Legacy Step Three" }] },
        },
        seq,
      );
      const legacyAfter = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_legacy-unnumbered" },
        seq,
      );
      assert.deepEqual(
        legacyAfter.playbook.content.how_to.steps.map((s) => s.id),
        ["s1", "s2", "s3"],
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("real fork flow copies local_pb_ notes, preserves official upstream, redirects post-fork notes, and prefers fork notes on get_playbook", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-fork-flow-");
    const playbooksDir = join(tmpDir, "playbooks");
    const dbPath = join(tmpDir, "quietwinners.db");
    const store = new SqliteSiteResearchStore({ dbPath });
    const localPlaybooks = new LocalPlaybookStore(playbooksDir);
    const playbookNotes = new LocalPlaybookNotesStore(store);
    const officialContent = makeQuotedTactic({
      how_to: {
        steps: [
          { id: "s1", title: "Step One Official" },
          { id: "s2", title: "Step Two Official" },
        ],
      },
    });
    const officialEntry = {
      playbookId: "pb_official_toggle",
      title: "Official Annual Toggle Playbook",
      summary: "Official summary.",
      entryKind: "tactic",
      knowledgeStatus: "active",
      evidenceLevel: "L4",
      tags: ["pricing"],
      conditions: {},
      bestFor: null,
      skipIf: null,
      appliesTo: {},
      sourceUrls: ["https://pricing-case.example/annual-toggle"],
      relatedIds: [],
      stepsCount: 2,
      versionLabel: "2.0",
      officialVersion: 2,
      updatedAt: "2026-12-18T00:00:00.000Z",
      content: officialContent,
      bodyMarkdown: "# Official Annual Toggle Playbook",
    };
    const playbooksPort = {
      playbooksDir,
      searchLocalPlaybooks: (q) => localPlaybooks.searchLocalPlaybooks(q),
      countLocalPlaybooks: (o) => localPlaybooks.countLocalPlaybooks(o),
      getLocalPlaybook: async (id) => {
        if (id === officialEntry.playbookId) return officialEntry;
        return localPlaybooks.getLocalPlaybook(id);
      },
    };
    const dispatch = createToolDispatcher({
      siteResearch: store,
      projects: store,
      playbooks: playbooksPort,
      privatePlaybooks: localPlaybooks,
      playbookNotes,
      clock: { now: () => new Date("2026-12-20T12:00:00.000Z") },
    });
    const seq = { n: 0 };

    try {
      // A. Official playbook real fork flow (NO hand-crafted upstream!):
      // 1. Attach pre-fork note directly on the official playbook.
      await callChecked(
        dispatch,
        "save_my_playbook",
        {
          action: "note",
          playbook_id: "pb_official_toggle",
          my_notes: {
            step_notes: [{ step_id: "s1", note: "Pre-fork note on official s1" }],
          },
        },
        seq,
      );

      // 2. Real fork via update_my_playbook -> records upstream v2 AND copies pre-fork notes!
      const officialFork = await callChecked(
        dispatch,
        "update_my_playbook",
        {
          action: "fork",
          source_playbook_id: "pb_official_toggle",
          title: "My Custom Annual Toggle",
          change_type: "addition",
          change_reason: "Adapt official playbook for my pricing page",
          patch: { set_notes: "Adapted from official playbook." },
        },
        seq,
      );
      // The rest of `upstream` is what only the official library knows
      assert.deepEqual(officialFork.upstream, { playbook_id: "pb_official_toggle", version: 2 });

      // 3. Post-fork note on pb_official_toggle redirects to the fork AND merges with the copied pre-fork note!
      const redirected = await callChecked(
        dispatch,
        "save_my_playbook",
        {
          action: "note",
          playbook_id: "pb_official_toggle",
          my_notes: {
            step_notes: [{ step_id: "s2", note: "Post-fork note on s2" }],
          },
        },
        seq,
      );
      assert.equal(redirected.private_playbook_id, officialFork.private_playbook_id);
      assert.equal(redirected.redirected_from_playbook_id, "pb_official_toggle");
      assert.deepEqual(
        redirected.my_notes.step_notes.map((sn) => [sn.step_id, sn.note]),
        [
          ["s1", "Pre-fork note on official s1"],
          ["s2", "Post-fork note on s2"],
        ],
      );

      // 4. Reading the official playbook via get_playbook returns the fork's UP-TO-DATE notes (both s1 & s2), NOT stale pre-fork notes!
      const readOfficial = await callChecked(
        dispatch,
        "get_playbook",
        { playbook_id: "pb_official_toggle" },
        seq,
      );
      assert.equal(readOfficial.playbook.my_notes.length, 1);
      assert.deepEqual(
        readOfficial.playbook.my_notes[0].step_notes.map((sn) => [sn.step_id, sn.note]),
        [
          ["s1", "Pre-fork note on official s1"],
          ["s2", "Post-fork note on s2"],
        ],
      );

      // B. Self-hosted local-file fork copies notes stored under local_pb_<slug> while keeping upstream: null.
      const localSrc = await callChecked(
        dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Local Source For Fork",
          allow_duplicate: true,
          content: makeQuotedTactic(),
          my_notes: {
            step_notes: [{ step_id: "s1", note: "Local source note under local_pb_ prefix" }],
          },
        },
        seq,
      );
      const localSlug = localSrc.location.replace(/\.yaml$/, "");
      const localFork = await callChecked(
        dispatch,
        "update_my_playbook",
        {
          action: "fork",
          source_playbook_id: localSlug,
          title: "Local Fork Copy",
          change_type: "addition",
          change_reason: "Local copy test",
          allow_duplicate: true,
          patch: { set_notes: "Forked locally." },
        },
        seq,
      );
      assert.equal(localFork.upstream, undefined);
      const localForkDetail = await callChecked(
        dispatch,
        "get_my_playbooks",
        { private_playbook_id: localFork.private_playbook_id },
        seq,
      );
      assert.equal(localForkDetail.playbook.my_notes.length, 1);
      assert.equal(
        localForkDetail.playbook.my_notes[0].step_notes[0].note,
        "Local source note under local_pb_ prefix",
      );
    } finally {
      store.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles post-save notes errors gracefully, reports preserved notes on merge-archive, preserves notes across moved data directories, warns on unverified note targets, and supports deleteAllPlaybookNotes", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-notices-");
    const dirA = join(tmpDir, "playbooks-a");
    const dirMoved = join(tmpDir, "playbooks-moved");
    const dbPath = join(tmpDir, "quietwinners.db");
    const rtA = createLocalRuntime({
      dbPath,
      playbooksDir: dirA,
      now: () => new Date("2026-12-20T13:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // 1. Passing edit-only keys (patch) to save_my_playbook tells the caller to use update_my_playbook.
      const wrongTool = await callExpectError(
        rtA.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Wrong Tool Test",
          content: makeQuotedTactic(),
          patch: { set_notes: "Oops" },
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(
        wrongTool.data.fields.some((f) => f.path === "patch" && /update_my_playbook/.test(f.problem)),
      );

      // 2. Unverified playbook_id on action: note returns target_verified: false + notes_notice.
      const unverified = await callChecked(
        rtA.dispatch,
        "save_my_playbook",
        {
          action: "note",
          playbook_id: "pb_nonexistent_typo",
          my_notes: { step_notes: [{ step_id: null, note: "Typo target note" }] },
        },
        seq,
      );
      assert.equal(unverified.target_verified, false);
      assert.match(unverified.notes_notice, /could not be verified/);

      // 3. Moving the playbooks folder to another path with the same SQLite DB keeps ALL notes visible.
      const projA = await callChecked(rtA.dispatch, "save_my_project", { name: "Portable App" }, seq);
      const pbA = await callChecked(
        rtA.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Portable Notes Playbook",
          content: makeQuotedTactic(),
          my_notes: {
            project_id: projA.project_id,
            step_notes: [{ step_id: "s1", note: "Portable note surviving folder move" }],
          },
        },
        seq,
      );
      await callChecked(
        rtA.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbA.private_playbook_id,
          my_notes: { step_notes: [{ step_id: "s2", note: "Second portable note" }] },
        },
        seq,
      );

      const pbADetail = await callChecked(
        rtA.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbA.private_playbook_id },
        seq,
      );
      const pbALocation = pbADetail.playbook.location;
      // Copy the playbook file to a different path and open a runtime pointing there with the same SQLite DB.
      mkdirSync(dirMoved, { recursive: true });
      writeFileSync(
        join(dirMoved, pbALocation),
        readFileSync(join(dirA, pbALocation), "utf8"),
        "utf8",
      );
      const rtMoved = createLocalRuntime({
        dbPath,
        playbooksDir: dirMoved,
        now: () => new Date("2026-12-20T13:10:00.000Z"),
      });
      try {
        const detailMoved = await callChecked(
          rtMoved.dispatch,
          "get_my_playbooks",
          { private_playbook_id: pbA.private_playbook_id },
          seq,
        );
        assert.equal(detailMoved.playbook.my_notes.length, 2, "Moving playbooksDir must never hide stored notes");
        assert.ok(
          detailMoved.playbook.my_notes.some((n) =>
            n.step_notes.some((sn) => sn.note === "Portable note surviving folder move"),
          ),
        );
      } finally {
        rtMoved.close();
      }

      // 4. Archive with merged_into_playbook_id reports preserved_notes_count and notes_notice.
      const mergedArchive = await callChecked(
        rtA.dispatch,
        "update_my_playbook",
        {
          action: "archive",
          private_playbook_id: pbA.private_playbook_id,
          base_version: 1,
          archived: true,
          merged_into_playbook_id: "pb_official_merged_target",
          change_reason: "Merged into pb_official_merged_target",
        },
        seq,
      );
      assert.equal(mergedArchive.preserved_notes_count, 2);
      assert.match(mergedArchive.notes_notice, /2 personal note set\(s\) attached/);

      // 5. deleteAllPlaybookNotes removes every note row in the database.
      const deletedAll = await rtA.ports.playbookNotes.deleteAllPlaybookNotes();
      assert.ok(deletedAll >= 2);
      assert.equal((await rtA.ports.playbookNotes.getPlaybookNotes(pbA.private_playbook_id)).length, 0);

      // 6. Post-save notes storage failure returns status: "saved" + private_playbook_id + my_notes_error (NOT INTERNAL_ERROR).
      const failingDispatch = createToolDispatcher({
        siteResearch: rtA.ports.siteResearch,
        projects: rtA.ports.projects,
        playbooks: rtA.ports.playbooks,
        privatePlaybooks: rtA.ports.privatePlaybooks,
        playbookNotes: {
          getPlaybookNotes: () => rtA.ports.playbookNotes.getPlaybookNotes("none"),
          upsertPlaybookNotes: async () => {
            throw new Error("simulated sqlite disk full");
          },
          copyPlaybookNotes: async () => 0,
          deleteAllPlaybookNotes: async () => 0,
        },
        clock: { now: () => new Date("2026-12-20T13:30:00.000Z") },
      });
      const partialSave = await callChecked(
        failingDispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Saved Despite Notes Error",
          allow_duplicate: true,
          content: makeQuotedTactic(),
          my_notes: { step_notes: [{ step_id: "s1", note: "Will fail to persist" }] },
        },
        seq,
      );
      assert.equal(partialSave.status, "saved");
      assert.ok(partialSave.private_playbook_id);
      assert.match(partialSave.my_notes_error, /simulated sqlite disk full/);
      assert.match(partialSave.my_notes_error, /action: note/);
    } finally {
      rtA.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("re-imports minimal content with zero optional fields by import_key (with and without my_notes) and aligns step IDs", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-minimal-reimport-");
    const playbooksDir = join(tmpDir, "playbooks");
    const dbPath = join(tmpDir, "quietwinners.db");
    const rt = createLocalRuntime({
      dbPath,
      playbooksDir,
      now: () => new Date("2026-12-20T14:00:00.000Z"),
    });
    const seq = { n: 0 };

    // Strictly minimal active tactic: NO why_it_works, NO why_it_works_quotes, NO skip_if, NO flow,
    // NO comparison_table, NO prerequisites, NO step detail/caution/examples, NO notes, NO related.
    const makeMinimalTactic = (steps) => ({
      entry_kind: "tactic",
      knowledge_status: "active",
      evidence_level: "L4",
      tags: ["pricing"],
      at_a_glance: { best_for: "Self-serve SaaS" },
      proof: [
        {
          subject: "Minimal Store",
          outcome: "positive",
          takeaway: "Annual share rose from 20% to 31%.",
          quotes: [{ ref: "R1", text: "Annual share rose from 20% to 31%." }],
        },
      ],
      how_to: { steps },
      sources: [
        {
          ref: "R1",
          title: "Pricing test notes",
          author: "Alex",
          publisher: "Minimal Blog",
          url: "https://minimal-reimport.example/post",
          evidence_level: "L4",
          origin: "author_claim",
          published_at: "2026-12-01",
          verified_at: "2026-12-20",
        },
      ],
    });

    try {
      const first = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Minimal Annual Toggle",
          import_key: "minimal-import-1",
          content: makeMinimalTactic([{ title: "Step One" }, { title: "Step Two" }]),
          my_notes: {
            step_notes: [{ step_id: "s2", note: "Keep note anchored to Step Two" }],
          },
        },
        seq,
      );
      assert.equal(first.created, true);

      // 1. Re-import minimal content WITHOUT why_it_works or any optional fields (inserting a step before Step Two).
      const second = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Minimal Annual Toggle",
          summary: "Updated minimal summary.",
          import_key: "minimal-import-1",
          content: makeMinimalTactic([
            { title: "Step One" },
            { title: "Inserted Middle Step" },
            { title: "Step Two" },
          ]),
        },
        seq,
      );
      assert.equal(second.created, false);
      assert.equal(second.private_playbook_id, first.private_playbook_id);
      assert.equal(second.base_version, 2);

      const afterSecond = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: first.private_playbook_id },
        seq,
      );
      assert.deepEqual(
        afterSecond.playbook.content.how_to.steps.map((s) => [s.id, s.title]),
        [
          ["s1", "Step One"],
          ["s3", "Inserted Middle Step"],
          ["s2", "Step Two"],
        ],
      );
      assert.deepEqual(
        afterSecond.playbook.my_notes[0].step_notes.map((sn) => [sn.step_id, sn.note]),
        [["s2", "Keep note anchored to Step Two"]],
      );

      // 2. Re-import minimal content WITH my_notes in the same call -> aligns steps AND saves my_notes cleanly!
      const third = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Minimal Annual Toggle",
          import_key: "minimal-import-1",
          content: makeMinimalTactic([
            { title: "Step One" },
            { title: "Inserted Middle Step" },
            { title: "Step Two" },
          ]),
          my_notes: {
            step_notes: [{ step_id: "s3", note: "Note on newly inserted s3" }],
          },
        },
        seq,
      );
      assert.equal(third.created, false);
      assert.equal(third.base_version, 3);
      assert.deepEqual(
        third.my_notes.step_notes.map((sn) => [sn.step_id, sn.note]),
        [
          ["s2", "Keep note anchored to Step Two"],
          ["s3", "Note on newly inserted s3"],
        ],
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles E2E step_notes partial merges, orphan edit/clear, same-call delete+clear, reserved step IDs on hand edits, and persists legacy step IDs on note", async () => {
    const tmpDir = makeTempDir("qw-intake-v3-step-notes-r2-");
    const playbooksDir = join(tmpDir, "playbooks");
    const dbPath = join(tmpDir, "quietwinners.db");
    const rt = createLocalRuntime({
      dbPath,
      playbooksDir,
      now: () => new Date("2026-12-20T14:30:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Step Notes Precision Playbook",
          content: makeQuotedTactic({
            how_to: {
              steps: [
                { title: "First Step" },
                { title: "Second Step" },
                { title: "Third Step" },
              ],
            },
          }),
          my_notes: {
            step_notes: [
              { step_id: null, note: "General playbook note" },
              { step_id: "s1", note: "Keep this s1 text" },
              { step_id: "s2", note: "Old s2 note" },
              { step_id: "s3", note: "Old s3 note" },
            ],
          },
        },
        seq,
      );
      const pbId = created.private_playbook_id;
      const createdMeta = await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: pbId }, seq);
      const pbPath = join(playbooksDir, createdMeta.playbook.location);

      // 1. Adding examples to s1 preserves s1's existing note text; updating note text preserves examples.
      const addedEx = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: {
            step_notes: [
              { step_id: "s1", examples: [{ kind: "snippet", label: "CTA", text: "Start free trial" }] },
            ],
          },
        },
        seq,
      );
      const s1AfterEx = addedEx.my_notes.step_notes.find((sn) => sn.step_id === "s1");
      assert.equal(s1AfterEx.note, "Keep this s1 text");
      assert.equal(s1AfterEx.examples.length, 1);

      const updatedNote = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: {
            step_notes: [{ step_id: "s1", note: "Revised s1 text" }],
          },
        },
        seq,
      );
      const s1AfterText = updatedNote.my_notes.step_notes.find((sn) => sn.step_id === "s1");
      assert.equal(s1AfterText.note, "Revised s1 text");
      assert.equal(s1AfterText.examples.length, 1);

      // 2. Same-call delete s3 + clear s3 note removes s3 cleanly without polluting step_id: null!
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "scope",
          change_reason: "Drop s3 and clear its note in one call",
          patch: {
            set_steps: [
              { id: "s1", title: "First Step" },
              { id: "s2", title: "Second Step" },
            ],
          },
          my_notes: {
            step_notes: [{ step_id: "s3", note: null, examples: null }],
          },
        },
        seq,
      );
      const afterSameCallClear = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      const generalAfterS3 = afterSameCallClear.playbook.my_notes[0].step_notes.find((sn) => sn.step_id === null);
      assert.equal(generalAfterS3.note, "General playbook note", "Cleared deleted step s3 must not merge into step_id: null");

      // 3. Hand-adding an unnumbered step to disk after s3 was deleted must read as s4, NEVER s3!
      const rawDisk = readFileSync(pbPath, "utf8");
      const stepMatch = rawDisk.match(/( +)- id: s2\n\1  title: Second Step\n/);
      assert.ok(stepMatch, `expected serialized s2 block in YAML:\n${rawDisk}`);
      const withHandAddedStep = rawDisk.replace(
        stepMatch[0],
        `${stepMatch[0]}${stepMatch[1]}- title: Hand Added Fourth Step\n`,
      );
      writeFileSync(pbPath, withHandAddedStep, "utf8");
      const readAfterHandAdd = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      assert.deepEqual(
        readAfterHandAdd.playbook.content.how_to.steps.map((s) => s.id),
        ["s1", "s2", "s4"],
      );

      // Restore clean 2-step file and now delete s2 WITHOUT clearing s2's note -> s2 becomes orphaned.
      writeFileSync(pbPath, rawDisk, "utf8");
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 2,
          evolution_action: "REFINE",
          change_type: "scope",
          change_reason: "Delete s2 leaving its note orphaned",
          patch: { set_steps: [{ id: "s1", title: "First Step" }] },
        },
        seq,
      );
      // Editing step_id: null replaces the collapsed orphan cleanly (ONE entry, never two), and clearing step_id: null deletes it!
      const editedOrphan = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: { step_notes: [{ step_id: null, note: "Consolidated general + old s2 note" }] },
        },
        seq,
      );
      const nullEntries = editedOrphan.my_notes.step_notes.filter((sn) => sn.step_id === null);
      assert.equal(nullEntries.length, 1);
      assert.equal(nullEntries[0].note, "Consolidated general + old s2 note");

      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: pbId,
          my_notes: { step_notes: [{ step_id: null, note: null, examples: null }] },
        },
        seq,
      );
      const afterClearOrphan = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId },
        seq,
      );
      assert.equal(
        afterClearOrphan.playbook.my_notes[0].step_notes.some((sn) => sn.step_id === null),
        false,
        "Clearing step_id: null must permanently remove orphaned deleted-step notes too",
      );

      // 4. Attaching a step note to an unnumbered legacy YAML file persists step IDs directly into the file on disk.
      const unnumberedPath = join(playbooksDir, "unnumbered-persist.yaml");
      writeFileSync(
        unnumberedPath,
        [
          "private_playbook_id: local_pb_unnumbered-persist",
          "title: Unnumbered Persist Check",
          "summary: Verify step IDs persist on note attach.",
          "base_version: 1",
          "archived: false",
          'updated_at: "2026-12-01T00:00:00.000Z"',
          "content:",
          "  entry_kind: tactic",
          "  knowledge_status: draft",
          "  evidence_level: L4",
          "  tags:",
          "    - pricing",
          "  how_to:",
          "    steps:",
          "      - title: Unnumbered One",
          "      - title: Unnumbered Two",
          "  sources: []",
          "  history:",
          '    - at: "2026-12-01"',
          "      action: NEW",
          "      summary: Init",
          "",
        ].join("\n"),
        "utf8",
      );
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          private_playbook_id: "local_pb_unnumbered-persist",
          my_notes: { step_notes: [{ step_id: "s2", note: "Attach note to step two" }] },
        },
        seq,
      );
      const persistedYaml = readFileSync(unnumberedPath, "utf8");
      assert.equal(persistedYaml.includes("id: s1"), true, "Step IDs must be written to disk on step note attach");
      assert.equal(persistedYaml.includes("id: s2"), true);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("slugs non-ASCII titles from first tag and wires my_notes into local viewer detail without leaking into exports", async () => {
    const tmpDir = makeTempDir("qw-tree2-viewer-slug-");
    const dbPath = join(tmpDir, "qw.sqlite");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const rt = createLocalRuntime({ dbPath, playbooksDir, now: () => new Date("2026-12-20T12:00:00Z") });
    const seq = { n: 1 };
    try {
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Welcome Email Sequence",
          summary: "Short welcome emails improve early activation.",
          content: {
            entry_kind: "tactic",
            knowledge_status: "active",
            evidence_level: "L3",
            tags: ["email_onboarding"],
            at_a_glance: { best_for: "Self-serve apps" },
            why_it_works: [],
            proof: [
              {
                subject: "Acme App",
                outcome: "positive",
                metric: "+14% activation",
                takeaway: "Short welcome emails improved activation.",
                quotes: [{ ref: "R1", text: "Short welcome emails lifted activation by 14%." }],
              },
            ],
            how_to: {
              steps: [
                { title: "Send welcome message immediately", detail: "Deliver within 2 minutes of signup." },
                { title: "Follow up on day three", detail: "Share one concrete workflow." },
              ],
            },
            sources: [
              {
                ref: "R1",
                title: "Onboarding Notes",
                author: "Editor",
                publisher: "Case Study",
                url: "https://cases.example/onboarding-notes",
                evidence_level: "L3",
                origin: "observed_external",
                published_at: "2026-11-01",
                verified_at: "2026-12-10",
              },
            ],
            conflicts: [],
            related: [],
            history: [{ at: "2026-12-10", action: "NEW", summary: "Initial save." }],
          },
        },
        seq,
      );
      const pbId = created.private_playbook_id;

      const proj = await callChecked(
        rt.dispatch,
        "save_my_project",
        {
          name: "Orbit Mail",
          my_domain: "orbitmail.example",
          pitch: "Transactional email helper",
        },
        seq,
      );
      const projectId = proj.project_id;

      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "note",
          playbook_id: pbId,
          my_notes: {
            project_id: projectId,
            step_notes: [{ step_id: "s2", note: "Tailor day-3 follow-up for Orbit Mail teams." }],
          },
        },
        seq,
      );

      // Local viewer detail payload returns enriched myNotes while YAML/MD exports exclude myNotes completely.
      const viewerPayload = await buildPlaybookDetailPayload(rt, pbId);
      assert.ok(viewerPayload, "Local viewer detail payload must resolve");
      assert.equal(viewerPayload.detail.myNotes?.length, 1);
      assert.equal(viewerPayload.detail.myNotes?.[0]?.project_name, "Orbit Mail");
      assert.equal(viewerPayload.detail.myNotes?.[0]?.step_notes[0]?.step_id, "s2");

      const exportedYaml = await exportLocalPlaybookPayload(rt, pbId, "yaml");
      assert.ok(exportedYaml);
      assert.equal(exportedYaml.content.includes("Tailor day-3 follow-up"), false, "YAML export must never leak my_notes");
      const exportedMd = await exportLocalPlaybookPayload(rt, pbId, "md");
      assert.ok(exportedMd);
      assert.equal(exportedMd.content.includes("Tailor day-3 follow-up"), false, "Markdown export must never leak my_notes");

      // 2. Non-ASCII title (e.g. Chinese with embedded digit "7") uses first tag for local filename slug!
      const cjkTitle = "\u7528 7 \u5929\u5f15\u5bfc\u90ae\u4ef6\u63d0\u5347\u8bd5\u7528\u8f6c\u5316";
      const cjkCreated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: cjkTitle,
          summary: "Seven-day onboarding sequence for trials.",
          content: {
            entry_kind: "tactic",
            knowledge_status: "active",
            evidence_level: "L3",
            tags: ["email_onboarding"],
            conditions: {
              budget: "zero_budget",
              cadence: "one_off",
              team_size: "solo",
              time_to_results: "short_term",
            },
            at_a_glance: { best_for: "Trial-based web apps" },
            why_it_works: [],
            proof: [
              {
                subject: "TrialCo",
                outcome: "positive",
                metric: "+11% trial conversion",
                takeaway: "Seven-day plain-text sequence lifted paid upgrades.",
                quotes: [{ ref: "R1", text: "Trial-to-paid conversion grew 11% after switching to a 7-day plain-text sequence." }],
              },
            ],
            how_to: {
              steps: [{ title: "Send 3 short plain-text tips in week one" }],
            },
            sources: [
              {
                ref: "R1",
                title: "Trial Sequence Notes",
                author: "Founder",
                publisher: "Blog",
                url: "https://cases.example/trial-7-day",
                evidence_level: "L3",
                origin: "first_party_internal",
                published_at: "2026-10-01",
                verified_at: "2026-12-20",
              },
            ],
            conflicts: [],
            related: [],
            history: [{ at: "2026-12-20", action: "NEW", summary: "Initial save." }],
          },
        },
        seq,
      );
      assert.equal(cjkCreated.private_playbook_id, "local_pb_email-onboarding");
      const cjkDetail = await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: cjkCreated.private_playbook_id }, seq);
      assert.equal(cjkDetail.playbook.location, "email-onboarding.yaml");
      assert.ok(existsSync(join(playbooksDir, "email-onboarding.yaml")));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
