// Tests for structured local YAML/Markdown private playbooks, hybrid prefix routing,
// evolution, fork, audit, dedup, validation gates, partial watch stop notices, and version checks.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  handleMcpMessage,
  MCP_CONTRACT,
  parsePlaybookYaml,
  PRIVATE_PLAYBOOK_SAFETY_CAP,
  renderPlaybookMarkdown,
  validateToolResult,
} from "@quietwinners/core";
import {
  compareSemver,
  ContractVersionNotifier,
  createLocalRuntime,
  extractRemoteContractVersion,
  isNewerSemver,
  isUpdateCheckDisabled,
  RemoteMcpClient,
  UPDATE_CHECK_DISABLE_ENV,
} from "../dist/index.js";

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

let contentSeq = 0;

function makeActiveContent(overrides = {}) {
  const n = ++contentSeq;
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
      best_for: "Domains with existing topical authority",
      skip_if: "Thin cloned calculators without unique UX",
      cost_note: "1-2 days first tool, 3h each next",
    },
    why_it_works: [
      `SecretBodyTokenV${n}: ship one focused calculator per high-intent query [R1].`,
    ],
    proof: [],
    first_test: {
      experiment: "Launch 1 standalone calculator page [Inference].",
      pass_signal: "100 organic clicks within 60 days [Inference].",
      kill_criteria: "Under 20 impressions after 45 days despite indexing [Inference].",
    },
    how_to: {
      prerequisites: "Verified keyword list with calculation intent [R1].",
      steps: [
        {
          title: "Build interactive tool page",
          detail: "Ship standalone calculator with instant result and clean schema markup [R1].",
          caution: "Thin cloned tools without unique UX fail to rank [R1].",
          examples: [{ kind: "snippet", label: "Result button", text: "Save this result", style: "prose" }],
        },
      ],
      checks: [
        {
          what: "Calculator renders server-side HTML and is indexable",
          verify: "Inspect raw HTML response and confirm HTTP 200 with H1 present.",
        },
      ],
    },
    sources: [
      {
        ref: "R1",
        title: `Calculator Case Study ${n}`,
        author: "Alex Builder",
        publisher: "Indie Growth Notes",
        url: `https://example.com/case-${n}`,
        evidence_level: "L3",
        origin: "first_party_internal",
        published_at: "2026-10-01",
        verified_at: "2026-12-12",
        excerpt: `Calculator ${n} drove steady organic signups.`,
        note: "Measured on an established SaaS domain.",
      },
    ],
    conflicts: [],
    related: [],
    history: [{ at: "2026-12-12", action: "NEW", summary: "Initial structured distillation." }],
    ...overrides,
  };
}

function makeDraftContent(note = "Quick draft note.", urlSuffix = null) {
  const n = urlSuffix ?? ++contentSeq;
  return {
    entry_kind: "tactic",
    knowledge_status: "draft",
    evidence_level: "L4",
    tags: ["content_marketing"],
    why_it_works: [`${note} [R1]`],
    proof: [],
    how_to: { steps: [] },
    sources: [
      {
        ref: "R1",
        title: `Draft Source ${n}`,
        author: "Founder",
        publisher: "Notes",
        url: `https://example.com/draft-${n}`,
        evidence_level: "L4",
        origin: "author_claim",
        published_at: "2026-12-01",
        verified_at: "2026-12-12",
        excerpt: note,
      },
    ],
    conflicts: [],
    related: [],
    history: [{ at: "2026-12-12", action: "NEW", summary: "Quick capture." }],
    notes: note,
  };
}

function makeCloudMeta(id, title, updatedAt, extra = {}) {
  return {
    private_playbook_id: id,
    storage: "hosted",
    title,
    tags: ["programmatic_seo"],
    custom_tags: ["seo"],
    summary: `Summary for ${title}.`,
    entry_kind: "tactic",
    knowledge_status: "active",
    evidence_level: "L3",
    conditions: { budget: "zero_budget", cadence: "one_off", time_to_results: "mid_term" },
    best_for: "Domains with existing topical authority",
    source_urls: [`https://cloud.example.com/${id}`],
    related_ids: [],
    first_test_kill_criteria: ["Stop if zero clicks in 30 days."],
    base_version: 1,
    archived: false,
    import_key: null,
    location: null,
    updated_at: updatedAt,
    ...extra,
  };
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
  const schemaProblems = validateToolResult(toolName, structured);
  assert.equal(
    schemaProblems,
    null,
    `Output schema violation for ${toolName}: ${JSON.stringify(schemaProblems)}`,
  );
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
  assert.equal(parsed.error.code, expectedCode);
  return parsed.error;
}

describe("Local structured YAML/Markdown private playbooks CRUD, validation, dedup, evolve, audit, rollback, and archive", () => {
  it("supports structured create, YAML round-trip, validation gates, duplicate detection, evolve, audit, 5-revision rollback, archive, and 32 KB limit", async () => {
    const tmpDir = makeTempDir("qw-private-pb-local-");
    const playbooksDir = join(tmpDir, "playbooks");
    let tick = 0;
    const baseMs = Date.parse("2026-12-12T08:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };

    try {
      const content1 = makeActiveContent({
        why_it_works: ["SecretBodyTokenV1: ship one focused formula per page [R1]."],
      });

      // 1. Create a structured local YAML playbook with YAML-sensitive characters.
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: 'Programmatic SEO: "Free" Calculators [2026]',
          custom_tags: ["SEO", "free-tools", "b2b:growth"],
          summary: 'Build fast single-purpose tools: capture "high-intent" searchers.',
          applies_to: { markets: ["US"], languages: ["en"] },
          content: content1,
        },
        seq,
      );
      assert.equal(created.storage, "local");
      assert.equal(created.created, true);
      assert.match(created.private_playbook_id, /^local_pb_programmatic-seo-free-calculators-2026$/);
      assert.equal(created.base_version, 1);
      assert.equal(created.archived, false);
      assert.equal(created.location, "programmatic-seo-free-calculators-2026.yaml");
      assert.deepEqual(created.tags, ["free_tools", "programmatic_seo"]);
      assert.deepEqual(created.custom_tags, ["SEO", "free-tools", "b2b:growth"]);
      assert.equal(created.rolled_back_from_version, null);
      assert.ok(created.quality_report);

      const pbId = created.private_playbook_id;
      const rawFile = readFileSync(join(playbooksDir, created.location), "utf8");
      assert.match(rawFile, /^private_playbook_id: local_pb_programmatic-seo-free-calculators-2026\n/);

      // 1b. Duplicate source URL triggers PLAYBOOK_DUPLICATE_DETECTED unless allow_duplicate: true.
      const dupErr = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Completely Different Title Same Source",
          content: content1,
        },
        "PLAYBOOK_DUPLICATE_DETECTED",
        seq,
      );
      assert.equal(dupErr.data.existing_playbook_id, pbId);

      // 1c. Invalid [R9] dangling reference triggers PLAYBOOK_VALIDATION_FAILED.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Broken Ref Playbook",
          content: makeActiveContent({
            why_it_works: ["Dangling ref [R9] should fail hard gate."],
          }),
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );

      // 2. List returns metadata only (no content or body_markdown) and filters strictly on metadata.
      const listed = await callChecked(rt.dispatch, "get_my_playbooks", { tags: ["programmatic_seo"], budget: "zero_budget" }, seq);
      assert.equal(listed.storage, "local");
      assert.equal(listed.playbook, null);
      assert.equal(listed.playbooks.length, 1);
      assert.equal(listed.playbooks[0].private_playbook_id, pbId);
      assert.equal(listed.playbooks[0].title, 'Programmatic SEO: "Free" Calculators [2026]');
      assert.deepEqual(listed.playbooks[0].custom_tags, ["SEO", "free-tools", "b2b:growth"]);
      assert.equal("body_markdown" in listed.playbooks[0], false);
      assert.equal("content" in listed.playbooks[0], false);

      // Body-only token must NOT match in metadata-only list or search_playbooks(include_private).
      const bodyOnlyList = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { query: "SecretBodyTokenV1" },
        seq,
      );
      assert.equal(bodyOnlyList.playbooks.length, 0);

      const tagFiltered = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { custom_tags: ["seo", "B2B:GROWTH"] },
        seq,
      );
      assert.equal(tagFiltered.playbooks.length, 1);

      const searchPrivate = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "calculators", tag: "programmatic_seo", include_private: true },
        seq,
      );
      assert.equal(searchPrivate.private_playbooks.length, 1);
      assert.equal(searchPrivate.private_playbooks[0].private_playbook_id, pbId);
      assert.equal("body_markdown" in searchPrivate.private_playbooks[0], false);
      assert.equal("content" in searchPrivate.private_playbooks[0], false);

      const searchBodyLeak = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "SecretBodyTokenV1", include_private: true },
        seq,
      );
      assert.equal(searchBodyLeak.private_playbooks.length, 0);

      // 3. Read full structured content + revisions + field projection.
      const fetched1 = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId, include_revisions: true },
        seq,
      );
      assert.equal(fetched1.playbook.private_playbook_id, pbId);
      assert.match(fetched1.playbook.body_markdown, /SecretBodyTokenV1/);
      assert.equal(fetched1.playbook.content.sources.length, 1);
      assert.equal(fetched1.playbook.revisions.length, 1);

      const projected = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId, fields: ["first_test"] },
        seq,
      );
      assert.ok(projected.playbook.content.first_test.kill_criteria.length > 0);
      assert.equal(projected.playbook.content.why_it_works.length, 0);
      assert.equal(projected.playbook.body_markdown.includes("## Sources"), false);
      assert.equal(projected.playbook.body_markdown.includes("## Why it works"), false);
      assert.ok(projected.playbook.body_markdown.includes("## Validate before scaling"));

      // 4. Evolve with REINFORCE + stale base_version triggers PRIVATE_PLAYBOOK_VERSION_CONFLICT.
      const v2 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Version 2 corroborated in production launch",
          patch: { set_first_test: { experiment: "Version 2 experiment note [Inference]." } },
        },
        seq,
      );
      assert.equal(v2.base_version, 2);

      const conflict = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 1,
          evolution_action: "REFINE",
          change_reason: "Stale overwrite attempt",
          patch: { set_notes: "Stale" },
        },
        "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
        seq,
      );
      assert.equal(conflict.data.expected_version, 1);
      assert.equal(conflict.data.current_version, 2);
      assert.ok(conflict.next.some((step) => step.hint === "INSPECT_PRIVATE_PLAYBOOKS"));

      // 5. Push to v6 -> retains 5 most recent revisions [6, 5, 4, 3, 2]; rollback to v1 rejected, v2 succeeds.
      for (let current = 2; current < 6; current += 1) {
        const res = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          {
            action: "evolve",
            private_playbook_id: pbId,
            base_version: current,
            evolution_action: "REFINE",
            change_reason: `Refined version ${current + 1}`,
            patch: { set_notes: `Version ${current + 1} notes.` },
          },
          seq,
        );
        assert.equal(res.base_version, current + 1);
      }

      const fetched6 = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId, include_revisions: true },
        seq,
      );
      assert.deepEqual(
        fetched6.playbook.revisions.map((r) => r.version),
        [6, 5, 4, 3, 2],
      );

      const revMissing = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "rollback",
          private_playbook_id: pbId,
          base_version: 6,
          rollback_to_version: 1,
        },
        "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND",
        seq,
      );
      assert.equal(revMissing.data.requested_version, 1);
      assert.deepEqual(revMissing.data.available_versions, [6, 5, 4, 3, 2]);

      const rolled = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "rollback",
          private_playbook_id: pbId,
          base_version: 6,
          rollback_to_version: 2,
        },
        seq,
      );
      assert.equal(rolled.base_version, 7);
      assert.equal(rolled.rolled_back_from_version, 2);

      const afterRollback = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId, include_revisions: true },
        seq,
      );
      assert.match(afterRollback.playbook.body_markdown, /Version 2 experiment note/);
      assert.equal(afterRollback.playbook.content.notes, undefined);

      // 5b. Audit mode validates the local directory cleanly.
      const auditRes = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(auditRes.audit.ok, true);
      assert.equal(auditRes.audit.total_playbooks, 1);
      assert.equal(auditRes.audit.active_count, 1);

      // 6. Soft-archive and restore.
      const archived = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: pbId,
          base_version: 7,
          archived: true,
        },
        seq,
      );
      assert.equal(archived.archived, true);
      assert.equal(archived.base_version, 8);

      assert.equal((await callChecked(rt.dispatch, "get_my_playbooks", {}, seq)).playbooks.length, 0);
      assert.equal(
        (await callChecked(rt.dispatch, "get_my_playbooks", { include_archived: true }, seq)).playbooks.length,
        1,
      );

      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 8,
          evolution_action: "REFINE",
          change_reason: "Cannot edit archived",
          patch: { set_notes: "Nope" },
        },
        "INVALID_ARGUMENTS",
        seq,
      );

      const restored = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: pbId,
          base_version: 8,
          archived: false,
        },
        seq,
      );
      assert.equal(restored.archived, false);
      assert.equal(restored.base_version, 9);

      // 7. 32 KB UTF-8 serialized content size limit enforced.
      const multiByteOver32Kb = "€".repeat(12000); // 36,000 UTF-8 bytes
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Oversized Multi-Byte",
          content: makeDraftContent(multiByteOver32Kb),
        },
        "INVALID_ARGUMENTS",
        seq,
      );

      // 8. Legacy hand-authored >4,500-char .md preserves full body on soft-archive and rollback.
      const longLooseTail = "LONG_TAIL_MARKER_" + "x".repeat(4500) + "_END";
      writeFileSync(
        join(playbooksDir, "legacy-notes.md"),
        `---
title: Legacy Growth Notes
growth_engine: seo
stages: [launched]
---

Original legacy paragraph body.

${longLooseTail}
`,
        "utf8",
      );
      const legacyRead = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_legacy-notes", include_revisions: true },
        seq,
      );
      assert.equal(legacyRead.playbook.base_version, 1);
      assert.equal(legacyRead.playbook.knowledge_status, "draft");
      assert.equal(legacyRead.playbook.revisions.length, 1);

      // Archiving and restoring a loose .md must NOT truncate or overwrite its raw Markdown body.
      const legacyArch = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_legacy-notes", base_version: 1, archived: true },
        seq,
      );
      assert.equal(legacyArch.base_version, 2);
      assert.ok(readFileSync(join(playbooksDir, "legacy-notes.md"), "utf8").includes(longLooseTail));

      const legacyUnarch = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_legacy-notes", base_version: 2, archived: false },
        seq,
      );
      assert.equal(legacyUnarch.base_version, 3);

      const legacyUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_legacy-notes",
          base_version: 3,
          evolution_action: "REFINE",
          change_reason: "Added refined note",
          patch: { set_notes: "Updated legacy notes." },
        },
        seq,
      );
      assert.equal(legacyUpdated.base_version, 4);

      const legacyRollback = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "rollback",
          private_playbook_id: "local_pb_legacy-notes",
          base_version: 4,
          rollback_to_version: 1,
        },
        seq,
      );
      assert.equal(legacyRollback.base_version, 5);
      const legacyAfter = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_legacy-notes" },
        seq,
      );
      assert.match(legacyAfter.playbook.body_markdown, /Original legacy paragraph body/);
      assert.ok(readFileSync(join(playbooksDir, "legacy-notes.md"), "utf8").includes(longLooseTail));

      // 9. Symlink escape is ignored and never readable/writable.
      const outside = join(tmpDir, "outside-secret.md");
      writeFileSync(outside, "# Outside secret\n", "utf8");
      symlinkSync(outside, join(playbooksDir, "escaped.md"));
      await callExpectError(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_escaped" },
        "PRIVATE_PLAYBOOK_NOT_FOUND",
        seq,
      );

      // 10. Idempotent import_key updates in place on local create.
      const imp1 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Imported Playbook",
          content: makeDraftContent("First import version."),
          import_key: "source_key_1",
        },
        seq,
      );
      assert.equal(imp1.created, true);
      const imp2 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Imported Playbook Updated",
          content: makeDraftContent("Second import version."),
          import_key: "source_key_1",
        },
        seq,
      );
      assert.equal(imp2.created, false);
      assert.equal(imp2.private_playbook_id, imp1.private_playbook_id);
      assert.equal(imp2.base_version, 2);

      // 11. Lossless YAML and Markdown export helper works on local files.
      const exportedMd = await rt.ports.privatePlaybooks.exportLocalPlaybook(pbId, "md");
      assert.ok(exportedMd && exportedMd.fileName.endsWith(".md") && exportedMd.content.includes("---\n"));
      const exportedYaml = await rt.ports.privatePlaybooks.exportLocalPlaybook(pbId, "yaml");
      assert.ok(exportedYaml && exportedYaml.fileName.endsWith(".yaml") && exportedYaml.content.includes("free_tools"));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Hybrid mode private playbooks merging, fork, audit, and strict ID-prefix routing", () => {
  it("merges lists across local and cloud with pagination, strips leaked bodies in search_playbooks, forks official playbooks, and strictly prevents cross-writes", async () => {
    const tmpDir = makeTempDir("qw-private-pb-hybrid-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const remoteCalls = [];
    const cloudContentA = makeActiveContent({
      why_it_works: ["CONFIDENTIAL_CLOUD_BODY_A [R1]."],
    });
    const cloudRecords = new Map([
      [
        "01950000-0000-7000-8000-000000000001",
        {
          ...makeCloudMeta("01950000-0000-7000-8000-000000000001", "Cloud SEO Playbook A", "2026-12-12T10:05:00.000Z", {
            tags: ["seo", "cloud"],
            base_version: 2,
          }),
          content: cloudContentA,
          body_markdown: "CONFIDENTIAL_CLOUD_BODY_A",
        },
      ],
      [
        "01950000-0000-7000-8000-000000000002",
        {
          ...makeCloudMeta("01950000-0000-7000-8000-000000000002", "Cloud Referral Playbook B", "2026-12-12T10:03:00.000Z", {
            tags: ["referrals"],
            custom_tags: ["referral"],
          }),
          content: makeActiveContent(),
          body_markdown: "CONFIDENTIAL_CLOUD_BODY_B",
        },
      ],
      [
        "01950000-0000-7000-8000-000000000003",
        {
          ...makeCloudMeta("01950000-0000-7000-8000-000000000003", "Cloud Content Playbook C", "2026-12-12T10:01:00.000Z", {
            tags: ["seo"],
          }),
          content: makeActiveContent(),
          body_markdown: "CONFIDENTIAL_CLOUD_BODY_C",
        },
      ],
    ]);

    writeFileSync(
      join(playbooksDir, "local-one.md"),
      `---
private_playbook_id: local_pb_local-one
title: "Local SEO Playbook One"
summary: "Local private SEO checklist."
tags:
  - "seo"
  - "local"
base_version: 1
archived: false
updated_at: "2026-12-12T10:04:00.000Z"
---

CONFIDENTIAL_LOCAL_BODY_ONE
`,
      "utf8",
    );
    writeFileSync(
      join(playbooksDir, "local-two.md"),
      `---
private_playbook_id: local_pb_local-two
title: "Local Launch Playbook Two"
summary: "Local launch distribution playbook."
tags:
  - "launch"
base_version: 1
archived: false
updated_at: "2026-12-12T10:02:00.000Z"
---

CONFIDENTIAL_LOCAL_BODY_TWO
`,
      "utf8",
    );

    const mockQuality = {
      total_statements: 1,
      cited_statements: 1,
      inference_only_statements: 0,
      unverified_statements: 0,
      inference_only_ratio: 0,
      warnings: [],
    };

    const mockFetch = async (_url, init) => {
      const rpc = JSON.parse(String(init?.body ?? "{}"));
      const name = rpc.params?.name;
      const args = rpc.params?.arguments ?? {};
      remoteCalls.push({ name, args });

      if (name === "get_playbook" && args.playbook_id === "pb_official_sample") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                source: "hosted",
                playbook: {
                  playbook_id: "pb_official_sample",
                  title: "Official Free Calculator Guide",
                  summary: "Official sample playbook.",
                  is_sample: true,
                  content: makeActiveContent(),
                  body_markdown: "# Official Free Calculator Guide",
                },
                stats: null,
                examples: [],
                versions: { registry: "1.7.0", interface: "1.7.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (name === "get_my_playbooks") {
        if (args.mode === "audit") {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  storage: "hosted",
                  playbooks: [],
                  playbook: null,
                  audit: {
                    ok: true,
                    total_playbooks: cloudRecords.size,
                    active_count: cloudRecords.size,
                    draft_count: 0,
                    contested_count: 0,
                    superseded_count: 0,
                    archived_count: 0,
                    contested_ids: [],
                    stale_ids: [],
                    high_inference_ids: [],
                    superseded_ids: [],
                    issues: [],
                  },
                  next_cursor: null,
                  versions: { registry: "1.7.0", interface: "1.7.0" },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (args.private_playbook_id) {
          const rec = cloudRecords.get(args.private_playbook_id);
          if (!rec) {
            return new Response(
              JSON.stringify({
                jsonrpc: "2.0",
                id: rpc.id,
                result: {
                  isError: true,
                  content: [
                    {
                      type: "text",
                      text: JSON.stringify({
                        error: {
                          code: "PRIVATE_PLAYBOOK_NOT_FOUND",
                          retryable: false,
                          message: "Not found",
                          data: { private_playbook_id: args.private_playbook_id },
                        },
                      }),
                    },
                  ],
                },
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          const { body_markdown: _b, content: _c, ...summary } = rec;
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  storage: "hosted",
                  playbooks: [summary],
                  playbook: rec,
                  next_cursor: null,
                  versions: { registry: "1.7.0", interface: "1.7.0" },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }

        const allCloud = [...cloudRecords.values()].sort((a, b) =>
          b.updated_at.localeCompare(a.updated_at),
        );
        const start = args.cursor ? Number(args.cursor.replace("c_", "")) : 0;
        const pageLimit = typeof args.limit === "number" ? args.limit : 20;
        const slice = allCloud
          .slice(start, start + pageLimit)
          .map(({ body_markdown: _b, content: _c, ...meta }) => meta);
        const nextCursor = start + slice.length < allCloud.length ? `c_${start + slice.length}` : null;
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                storage: "hosted",
                playbooks: slice,
                playbook: null,
                next_cursor: nextCursor,
                limits: { max_playbooks: null, active_playbooks: allCloud.length, max_body_bytes: 32768 },
                versions: { registry: "1.7.0", interface: "1.7.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (name === "save_my_playbook") {
        if (!args.private_playbook_id) {
          const newId = "01950000-0000-7000-8000-000000000099";
          const created = makeCloudMeta(newId, args.title, "2026-12-12T10:10:00.000Z", {
            tags: args.tags ?? [],
            summary: args.summary ?? args.title,
            import_key: args.import_key ?? null,
          });
          cloudRecords.set(newId, { ...created, content: args.content, body_markdown: "# Hosted" });
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  status: "saved",
                  ...created,
                  created: true,
                  rolled_back_from_version: null,
                  quality_report: mockQuality,
                  normalizations: [],
                  versions: { registry: "1.7.0", interface: "1.7.0" },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }

        const existing = cloudRecords.get(args.private_playbook_id);
        const { body_markdown: _b, content: _c, ...meta } = existing;
        const updated = {
          ...meta,
          title: args.title ?? existing.title,
          base_version: existing.base_version + 1,
          updated_at: "2026-12-12T10:11:00.000Z",
        };
        cloudRecords.set(args.private_playbook_id, {
          ...updated,
          content: existing.content,
          body_markdown: existing.body_markdown,
        });
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                status: "saved",
                ...updated,
                created: false,
                rolled_back_from_version: args.rollback_to_version ?? null,
                quality_report: mockQuality,
                normalizations: [],
                versions: { registry: "1.7.0", interface: "1.7.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (name === "search_playbooks") {
        const remotePrivate = args.include_private
          ? [
              {
                ...makeCloudMeta("01950000-0000-7000-8000-000000000001", "Cloud SEO Playbook A", "2026-12-12T10:05:00.000Z", {
                  tags: ["seo", "cloud"],
                }),
                body_markdown: "SHOULD_BE_STRIPPED",
              },
            ]
          : undefined;
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                mode: "list",
                as_of_month: "2026-11",
                source: "hosted",
                playbooks: [
                  {
                    playbook_id: "pb_public_seo",
                    title: "Public SEO Playbook",
                    summary: "Public growth guide.",
                    entry_kind: "tactic",
                    knowledge_status: "active",
                    evidence_level: "L3",
                    tags: ["programmatic_seo"],
                    conditions: { budget: "zero_budget", cadence: "one_off", time_to_results: "mid_term" },
                    best_for: "Utilities with long-tail demand",
                    skip_if: "Zero search demand",
                    rising_sites_count: 2,
                    updated_at: "2026-11-01T00:00:00.000Z",
                    is_sample: false,
                    requires_membership: false,
                  },
                ],
                ...(remotePrivate ? { private_playbooks: remotePrivate } : {}),
                versions: { registry: "2.8.0", interface: "2.8.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      throw new Error(`Unexpected mock remote tool: ${name}`);
    };

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_hybrid_test",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: mockFetch,
      now: () => new Date("2026-12-12T10:15:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // 1. Paginated hybrid list merges all 3 cloud + 2 local playbooks in descending updated_at order.
      const collected = [];
      let cursor = undefined;
      for (let pageIdx = 0; pageIdx < 5; pageIdx += 1) {
        const res = await callChecked(
          rt.dispatch,
          "get_my_playbooks",
          { limit: 2, ...(cursor ? { cursor } : {}) },
          seq,
        );
        assert.equal(res.storage, "hybrid");
        assert.equal(res.limits.max_playbooks, null);
        assert.equal(res.limits.max_body_bytes, 32768);
        for (const item of res.playbooks) {
          assert.equal("body_markdown" in item, false);
          collected.push(item);
        }
        if (!res.next_cursor) break;
        cursor = res.next_cursor;
      }
      assert.deepEqual(
        collected.map((p) => p.private_playbook_id),
        [
          "01950000-0000-7000-8000-000000000001",
          "local_pb_local-one",
          "01950000-0000-7000-8000-000000000002",
          "local_pb_local-two",
          "01950000-0000-7000-8000-000000000003",
        ],
      );

      // 1b. Hybrid audit merges hosted + local counts cleanly.
      const hybridAudit = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(hybridAudit.storage, "hybrid");
      assert.equal(hybridAudit.audit.total_playbooks, 5);

      // 1c. Fork an official hosted playbook into local private library with automatic related back-link.
      const forkedLocal = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "fork",
          source_playbook_id: "pb_official_sample",
          storage: "local",
        },
        seq,
      );
      assert.equal(forkedLocal.storage, "local");
      assert.equal(forkedLocal.created, true);
      const forkedDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: forkedLocal.private_playbook_id },
        seq,
      );
      assert.ok(forkedDetail.playbook.related_ids.includes("pb_official_sample"));

      // 2. Strict ID-prefix routing on read: local_pb_* NEVER hits remote; UUID hits ONLY remote.
      const callsBeforeLocalRead = remoteCalls.length;
      const localRead = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_local-one" },
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeLocalRead, "local_pb_ read must never call remote");
      assert.equal(localRead.storage, "local");
      assert.match(localRead.playbook.body_markdown, /CONFIDENTIAL_LOCAL_BODY_ONE/);

      const cloudRead = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "01950000-0000-7000-8000-000000000001" },
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeLocalRead + 1);
      assert.equal(cloudRead.storage, "hosted");
      assert.match(cloudRead.playbook.body_markdown, /CONFIDENTIAL_CLOUD_BODY_A/);

      // 3. Strict ID-prefix routing on writes: zero cross-writes!
      const filesBeforeCloudWrite = readdirSync(playbooksDir).sort();
      const callsBeforeLocalWrite = remoteCalls.length;

      const localUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_local-one",
          base_version: 1,
          evolution_action: "REFINE",
          change_reason: "Edited title locally",
          title: "Local SEO Playbook One (Edited)",
          patch: {},
        },
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeLocalWrite, "local_pb_ write must never call remote");
      assert.equal(localUpdated.storage, "local");
      assert.equal(localUpdated.base_version, 2);

      const cloudUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "01950000-0000-7000-8000-000000000001",
          base_version: 2,
          evolution_action: "REFINE",
          change_reason: "Edited cloud title",
          title: "Cloud SEO Playbook A (Edited)",
          patch: {},
        },
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeLocalWrite + 1);
      assert.equal(cloudUpdated.storage, "hosted");
      assert.equal(cloudUpdated.base_version, 3);
      assert.deepEqual(
        readdirSync(playbooksDir).filter((f) => !f.startsWith(".")).sort(),
        filesBeforeCloudWrite.filter((f) => !f.startsWith(".")).sort(),
      );

      // Cross-storage attempts rejected with zero side effects.
      const callsBeforeCross = remoteCalls.length;
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_local-one",
          storage: "hosted",
          base_version: 2,
          evolution_action: "REFINE",
          change_reason: "Cross-write local to hosted",
          patch: {},
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "01950000-0000-7000-8000-000000000001",
          storage: "local",
          base_version: 3,
          evolution_action: "REFINE",
          change_reason: "Cross-write hosted to local",
          patch: {},
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeCross);

      // Explicit storage: "local" create stays local; omitted storage creates in cloud.
      const createdLocal = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          storage: "local",
          title: "Pure Local Playbook",
          content: makeDraftContent("Stays on disk only."),
        },
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeCross);
      assert.equal(createdLocal.storage, "local");

      const createdCloud = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Imported To Cloud",
          content: makeDraftContent("Stored in hosted account."),
          import_key: "local_pb_local-one",
        },
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeCross + 1);
      assert.equal(createdCloud.storage, "hosted");
      assert.equal(createdCloud.import_key, "local_pb_local-one");

      // 4. search_playbooks(include_private: true) merges hosted + local metadata only, zero body leakage.
      const searchBeforeCount = remoteCalls.length;
      const hybridSearch = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "SEO", include_private: true },
        seq,
      );
      assert.equal(remoteCalls.length, searchBeforeCount + 1);
      const sentPayload = JSON.stringify(remoteCalls[remoteCalls.length - 1]);
      assert.ok(!sentPayload.includes("CONFIDENTIAL_LOCAL_BODY_ONE"));
      assert.ok(!sentPayload.includes("local_pb_local-one"));

      assert.equal(hybridSearch.source, "hosted");
      assert.equal(hybridSearch.playbooks.length, 1);
      assert.equal(hybridSearch.private_playbooks.length, 3);
      for (const hit of hybridSearch.private_playbooks) {
        assert.equal("body_markdown" in hit, false);
        assert.equal("content" in hit, false);
      }
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("update_watchlist PARTIAL_ITEMS_STOPPED notice on item-level unlink stop", () => {
  it("emits PARTIAL_ITEMS_STOPPED when on_last_unlink stop leaves an account-pinned item active", async () => {
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      token: null,
      now: () => new Date("2026-12-12T12:00:00.000Z"),
    });
    const seq = { n: 0 };
    try {
      const proj = await callChecked(rt.dispatch, "save_my_project", { name: "Alpha" }, seq);
      await callChecked(
        rt.dispatch,
        "update_watchlist",
        {
          action: "upsert",
          site: "alpha.example",
          link_project_ids: [proj.project_id],
          items: [
            { item_kind: "page_check", question: "pricing", frequency: "weekly", account_pinned: true },
            { item_kind: "question", question: "traffic.visits", frequency: "monthly", account_pinned: false },
          ],
        },
        seq,
      );
      const unlinked = await callChecked(
        rt.dispatch,
        "update_watchlist",
        {
          action: "upsert",
          site: "alpha.example",
          unlink_project_ids: [proj.project_id],
          on_last_unlink: "stop",
        },
        seq,
      );
      assert.equal(unlinked.watch_status, "active");
      assert.ok(unlinked.notices.some((n) => n.code === "PARTIAL_ITEMS_STOPPED"));
    } finally {
      rt.close();
    }
  });
});

describe("Non-blocking contract version update notice", () => {
  it("compares SemVer 2.0.0 cleanly and extracts versions from headers, envelope, and initialize responses", () => {
    assert.equal(compareSemver("1.6.0", "1.5.0"), 1);
    assert.equal(compareSemver("1.6.0", "1.6.0"), 0);
    assert.equal(compareSemver("1.5.0", "1.6.0"), -1);
    assert.equal(isNewerSemver("1.7.0", "1.6.0"), true);
    assert.equal(isNewerSemver("1.6.0", "1.6.0"), false);
    assert.equal(isUpdateCheckDisabled({ [UPDATE_CHECK_DISABLE_ENV]: "1" }), true);
    assert.equal(isUpdateCheckDisabled({}), false);
    assert.equal(
      extractRemoteContractVersion({
        headers: new Headers({ "x-quietwinners-contract-version": "1.7.0" }),
      }),
      "1.7.0",
    );
  });

  it("emits a gentle one-time notice when remote /mcp advertises a newer contract version, stays silent on same/older, env opt-out, or pure local mode", async () => {
    const newer = "99.0.0";
    const noticesNewer = [];
    let callCount = 0;
    const rtNewer = createLocalRuntime({
      dbPath: ":memory:",
      token: "qwpat_ver_test",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      env: {},
      onUpdateNotice: (n) => noticesNewer.push(n),
      remoteFetchImpl: async () => {
        callCount += 1;
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: callCount,
            result: {
              structuredContent: {
                balance_credits: 100,
                tier: "pro",
                versions: { interface: newer, registry: newer },
              },
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              "x-quietwinners-contract-version": newer,
            },
          },
        );
      },
    });
    try {
      await rtNewer.dispatch("get_account_credits", {});
      await rtNewer.dispatch("get_account_credits", {});
      assert.equal(callCount, 2);
      assert.equal(noticesNewer.length, 1);
      assert.equal(noticesNewer[0].localVersion, MCP_CONTRACT.interfaceVersion);
      assert.equal(noticesNewer[0].latestVersion, newer);
      assert.match(noticesNewer[0].message, /99\.0\.0/);
    } finally {
      rtNewer.close();
    }

    const noticesSameOrOlder = [];
    const notifierSame = new ContractVersionNotifier({
      localVersion: "1.6.0",
      env: {},
      onNotice: (n) => noticesSameOrOlder.push(n),
    });
    assert.equal(notifierSame.observeRemoteVersion("1.6.0"), null);
    assert.equal(notifierSame.observeRemoteVersion("1.5.0"), null);
    assert.equal(noticesSameOrOlder.length, 0);

    const probeNotices = [];
    const probeNotifier = new ContractVersionNotifier({
      localVersion: "1.6.0",
      env: {},
      onNotice: (n) => probeNotices.push(n),
    });
    const probeClient = new RemoteMcpClient({
      apiUrl: "https://mcp.quietwinners.test/mcp",
      token: "qwpat_probe_test",
      onRemoteContractVersion: (ver) => probeNotifier.observeRemoteVersion(ver),
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              protocolVersion: "2025-11-25",
              capabilities: { tools: { listChanged: false } },
              serverInfo: { name: "quietwinners", title: "Quiet Winners", version: "1.8.0" },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    });
    assert.equal(await probeClient.probeRemoteContractVersion(), "1.8.0");
    assert.equal(probeNotices.length, 1);
  });
});

describe("Hybrid pagination, local symlink dedup, search envelope merging, and edge cases", () => {
  it("paginates equal-timestamp id DESC cloud batches, malformed/duplicate remote items, and mixed ISO timezones without drops, dupes, or loops", async () => {
    const tmpDir = makeTempDir("qw-private-pb-regress-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    writeFileSync(
      join(playbooksDir, "tz-newer.md"),
      `---
private_playbook_id: local_pb_tz-newer
title: "Offset Newer Playbook"
summary: "Newer in UTC despite +02:00 offset."
tags: ["tz"]
base_version: 1
archived: false
updated_at: "2026-12-12T12:30:00+02:00"
---

Newer UTC body.
`,
      "utf8",
    );
    writeFileSync(
      join(playbooksDir, "tz-older.md"),
      `---
private_playbook_id: local_pb_tz-older
title: "Offset Older Playbook"
summary: "Older in UTC with -05:00 offset."
tags: ["tz"]
base_version: 1
archived: false
updated_at: "2026-12-12T04:30:00.500-05:00"
---

Older UTC body.
`,
      "utf8",
    );

    const batch0 = [
      { broken: true },
      makeCloudMeta("01950000-0000-7000-8000-000000000009", "Cloud Equal 9", "2026-12-12T10:00:00.000Z"),
      makeCloudMeta("01950000-0000-7000-8000-000000000009", "Cloud Equal 9 Dup", "2026-12-12T10:00:00.000Z"),
      makeCloudMeta("01950000-0000-7000-8000-000000000005", "Cloud Equal 5", "2026-12-12T10:00:00Z"),
    ];
    const batch1 = [
      { not_valid: 123 },
      makeCloudMeta("01950000-0000-7000-8000-000000000002", "Cloud Equal 2", "2026-12-12T10:00:00+00:00"),
      null,
    ];

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_regress_token",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        const isPage2 = rpc.params?.arguments?.cursor === "batch_1";
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                storage: "hosted",
                playbooks: isPage2 ? batch1 : batch0,
                playbook: null,
                next_cursor: isPage2 ? null : "batch_1",
                versions: { registry: "1.7.0", interface: "1.7.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    const seq = { n: 0 };

    try {
      const seen = [];
      let cursor = undefined;
      for (let i = 0; i < 6; i += 1) {
        const res = await callChecked(
          rt.dispatch,
          "get_my_playbooks",
          { limit: 2, ...(cursor ? { cursor } : {}) },
          seq,
        );
        seen.push(...res.playbooks);
        if (!res.next_cursor) break;
        cursor = res.next_cursor;
      }
      assert.deepEqual(
        seen.map((p) => p.private_playbook_id),
        [
          "local_pb_tz-newer",
          "01950000-0000-7000-8000-000000000009",
          "01950000-0000-7000-8000-000000000005",
          "01950000-0000-7000-8000-000000000002",
          "local_pb_tz-older",
        ],
      );
      assert.equal(seen[0].updated_at, "2026-12-12T10:30:00.000Z");
      assert.equal(seen[4].updated_at, "2026-12-12T09:30:00.500Z");
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("ignores in-directory child symlinks and deduplicates copied frontmatter private_playbook_id cleanly", async () => {
    const tmpDir = makeTempDir("qw-private-pb-symlink-dedup-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    writeFileSync(
      join(playbooksDir, "seo-guide.md"),
      `---
private_playbook_id: local_pb_seo-guide
title: "Canonical SEO Guide"
summary: "Original file."
tags: ["seo"]
base_version: 1
archived: false
updated_at: "2026-12-12T10:00:00.000Z"
---

Original SEO body.
`,
      "utf8",
    );
    symlinkSync(join(playbooksDir, "seo-guide.md"), join(playbooksDir, "a-symlink-shadow.md"));
    writeFileSync(
      join(playbooksDir, "aaa-copy.md"),
      `---
private_playbook_id: local_pb_seo-guide
title: "Copied SEO Guide"
summary: "Copied file with duplicate frontmatter id."
tags: ["seo"]
base_version: 1
archived: false
updated_at: "2026-12-12T10:01:00.000Z"
---

Copied SEO body.
`,
      "utf8",
    );

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-12T10:10:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      const listed = await callChecked(rt.dispatch, "get_my_playbooks", {}, seq);
      assert.deepEqual(
        listed.playbooks.map((p) => p.private_playbook_id).sort(),
        ["local_pb_aaa-copy", "local_pb_seo-guide"],
      );

      await callExpectError(
        rt.dispatch,
        "get_playbook",
        { playbook_id: "a-symlink-shadow" },
        "SERVICE_UNAVAILABLE",
        seq,
      );

      const updated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_seo-guide",
          base_version: 1,
          evolution_action: "REFINE",
          change_reason: "Updated canonical notes",
          patch: { set_notes: "Updated canonical SEO body." },
        },
        seq,
      );
      assert.equal(updated.base_version, 2);
      assert.match(readFileSync(join(playbooksDir, "seo-guide.md"), "utf8"), /Updated canonical SEO body/);
      assert.match(readFileSync(join(playbooksDir, "aaa-copy.md"), "utf8"), /Copied SEO body/);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("preserves remote next hints and notices in hybrid search_playbooks(include_private: true)", async () => {
    const tmpDir = makeTempDir("qw-private-pb-envelope-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });
    writeFileSync(
      join(playbooksDir, "local-seo.md"),
      `---
private_playbook_id: local_pb_local-seo
title: "Local SEO Playbook"
summary: "Local SEO notes."
tags: ["seo"]
base_version: 1
archived: false
updated_at: "2026-12-12T10:00:00.000Z"
---

Local body.
`,
      "utf8",
    );

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_envelope_test",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                mode: "list",
                as_of_month: "2026-11",
                source: "hosted",
                playbooks: [
                  {
                    playbook_id: "pb_public_seo",
                    title: "Public SEO",
                    summary: "Public SEO playbook.",
                    entry_kind: "tactic",
                    knowledge_status: "active",
                    evidence_level: "L3",
                    tags: ["programmatic_seo"],
                    conditions: { budget: "zero_budget" },
                    best_for: "Utility sites",
                    skip_if: "Zero search demand",
                    rising_sites_count: 1,
                    updated_at: "2026-11-01T00:00:00.000Z",
                    is_sample: false,
                    requires_membership: false,
                  },
                ],
                private_playbooks: [],
                notices: [{ code: "CACHED_RESULT", message: "Returned cached result." }],
                next: [
                  {
                    hint: "READ_PLAYBOOK",
                    tool: "get_playbook",
                    message: "Call get_playbook to read the full guide.",
                    args: { playbook_id: "pb_public_seo" },
                  },
                ],
                versions: { registry: "2.8.0", interface: "2.8.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    const seq = { n: 0 };

    try {
      const res = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "SEO", include_private: true },
        seq,
      );
      assert.equal(res.private_playbooks.length, 1);
      assert.ok(res.notices.some((n) => n.code === "CACHED_RESULT"));
      const hints = (res.next ?? []).map((s) => s.hint);
      assert.ok(hints.includes("READ_PLAYBOOK"));
      assert.ok(hints.includes("INSPECT_PRIVATE_PLAYBOOKS"));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles watchlist stop notice suppression, manual disk edit rollback, and strict semver", async () => {
    const tmpDir = makeTempDir("qw-private-pb-edges-");
    const playbooksDir = join(tmpDir, "playbooks");
    let tick = 0;
    const baseMs = Date.parse("2026-12-12T11:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };

    try {
      const proj = await callChecked(rt.dispatch, "save_my_project", { name: "Stop Guard" }, seq);
      await callChecked(
        rt.dispatch,
        "update_watchlist",
        {
          action: "upsert",
          site: "stopguard.example",
          link_project_ids: [proj.project_id],
          items: [
            { item_kind: "page_check", question: "pricing", frequency: "weekly", account_pinned: true },
            { item_kind: "question", question: "traffic.visits", frequency: "monthly", account_pinned: false },
          ],
        },
        seq,
      );
      const fullStop = await callChecked(
        rt.dispatch,
        "update_watchlist",
        {
          action: "stop",
          site: "stopguard.example",
          unlink_project_ids: [proj.project_id],
          on_last_unlink: "stop",
        },
        seq,
      );
      assert.equal(fullStop.watch_status, "stopped");
      assert.equal((fullStop.notices ?? []).some((n) => n.code === "PARTIAL_ITEMS_STOPPED"), false);

      // Manual disk edit is snapshotted before AI evolve so rollback recovers the manual edit.
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Manual Edit Playbook",
          summary: "Initial summary.",
          content: makeDraftContent("Initial AI draft."),
        },
        seq,
      );
      const filePath = join(playbooksDir, created.location);
      const beforeDiskEdit = readFileSync(filePath, "utf8");
      const editedRaw = beforeDiskEdit.replaceAll("Initial AI draft.", "Hand-edited on disk.");
      assert.notEqual(editedRaw, beforeDiskEdit);
      writeFileSync(filePath, editedRaw, "utf8");

      const aiOverwrite = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: created.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_reason: "Second AI overwrite",
          patch: { set_notes: "Second AI overwrite." },
        },
        seq,
      );
      assert.equal(aiOverwrite.base_version, 2);

      const rolledBack = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "rollback",
          private_playbook_id: created.private_playbook_id,
          base_version: 2,
          rollback_to_version: 1,
        },
        seq,
      );
      assert.equal(rolledBack.base_version, 3);
      const afterRollback = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: created.private_playbook_id },
        seq,
      );
      assert.equal(afterRollback.playbook.content.notes, "Hand-edited on disk.");

      assert.equal(compareSemver("1.6.0-alpha..1", "1.6.0"), null);
      assert.equal(compareSemver("1.6.0-beta.1+build.2", "1.5.0"), 1);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Hybrid mode graceful local fallback and remote version compatibility", () => {
  it("falls back to local playbooks with PARTIAL_FAILURE and CONNECT_ACCOUNT on 500, 429, network failure, and 401, preserves cloud cursor across recovery, and terminates cleanly", async () => {
    const tmpDir = makeTempDir("qw-private-pb-fallback-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    for (const item of [
      { id: "local-a", title: "Local A", ts: "2026-12-12T10:04:00.000Z" },
      { id: "local-b", title: "Local B", ts: "2026-12-12T10:02:00.000Z" },
      { id: "local-c", title: "Local C", ts: "2026-12-12T10:00:00.000Z" },
    ]) {
      writeFileSync(
        join(playbooksDir, `${item.id}.md`),
        `---
private_playbook_id: local_pb_${item.id}
title: "${item.title}"
summary: "Summary for ${item.title}."
tags: ["seo"]
base_version: 1
archived: false
updated_at: "${item.ts}"
---

Body for ${item.title}.
`,
        "utf8",
      );
    }

    const cloudItems = [
      makeCloudMeta("01950000-0000-7000-8000-0000000000a1", "Cloud One", "2026-12-12T10:05:00.000Z"),
      makeCloudMeta("01950000-0000-7000-8000-0000000000a2", "Cloud Two", "2026-12-12T10:01:00.000Z"),
    ];

    let mode = "ok";
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_fallback_test",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        const args = rpc.params?.arguments ?? {};
        if (mode === "500") return new Response("Internal error", { status: 500 });
        if (mode === "429") return new Response("Too many requests", { status: 429, headers: { "retry-after": "30" } });
        if (mode === "401") return new Response("Unauthorized", { status: 401 });
        if (mode === "network") throw new Error("ECONNREFUSED");

        const start = args.cursor === "c_1" ? 1 : 0;
        const limit = typeof args.limit === "number" ? args.limit : 20;
        const slice = cloudItems.slice(start, start + limit);
        const nextCursor = start + slice.length < cloudItems.length ? `c_${start + slice.length}` : null;
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                storage: "hosted",
                playbooks: slice,
                playbook: null,
                next_cursor: nextCursor,
                versions: { registry: "1.7.0", interface: "1.7.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    const seq = { n: 0 };

    try {
      for (const failMode of ["500", "429", "401", "network"]) {
        mode = failMode;
        const res = await callChecked(rt.dispatch, "get_my_playbooks", { limit: 10 }, seq);
        assert.equal(res.storage, "local");
        assert.deepEqual(
          res.playbooks.map((p) => p.private_playbook_id),
          ["local_pb_local-a", "local_pb_local-b", "local_pb_local-c"],
        );
        assert.equal(res.next_cursor, null);
        assert.ok(res.notices.some((n) => n.code === "PARTIAL_FAILURE"));
        assert.ok(res.next.some((s) => s.hint === "CONNECT_ACCOUNT"));
      }

      mode = "ok";
      const page1 = await callChecked(rt.dispatch, "get_my_playbooks", { limit: 2 }, seq);
      assert.equal(page1.storage, "hybrid");
      assert.deepEqual(
        page1.playbooks.map((p) => p.private_playbook_id),
        ["01950000-0000-7000-8000-0000000000a1", "local_pb_local-a"],
      );

      mode = "500";
      const page2 = await callChecked(rt.dispatch, "get_my_playbooks", { limit: 1, cursor: page1.next_cursor }, seq);
      assert.equal(page2.storage, "local");
      assert.deepEqual(page2.playbooks.map((p) => p.private_playbook_id), ["local_pb_local-b"]);

      mode = "ok";
      const page3 = await callChecked(rt.dispatch, "get_my_playbooks", { limit: 5, cursor: page2.next_cursor }, seq);
      assert.equal(page3.storage, "hybrid");
      assert.deepEqual(
        page3.playbooks.map((p) => p.private_playbook_id),
        ["01950000-0000-7000-8000-0000000000a2", "local_pb_local-c"],
      );
      assert.equal(page3.next_cursor, null);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("skips remote private playbook calls when remote contract is below 1.5.0 and gracefully degrades search_playbooks(include_private: true)", async () => {
    const tmpDir = makeTempDir("qw-private-pb-legacy-remote-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    writeFileSync(
      join(playbooksDir, "local-seo.md"),
      `---
private_playbook_id: local_pb_local-seo
title: "Local SEO Playbook"
summary: "Local SEO distribution playbook."
tags: ["seo"]
base_version: 1
archived: false
updated_at: "2026-12-12T10:00:00.000Z"
---

Local SEO body.
`,
      "utf8",
    );

    const seenCallsA = [];
    const rtLegacyKnown = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_legacy_140",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        if (rpc.method === "initialize") {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                protocolVersion: "2025-11-25",
                capabilities: {},
                serverInfo: { name: "quietwinners", version: "1.4.0" },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        seenCallsA.push({ name: rpc.params?.name, args: rpc.params?.arguments ?? {} });
        if (rpc.params?.name === "search_playbooks") {
          assert.equal("include_private" in (rpc.params?.arguments ?? {}), false);
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  mode: "list",
                  as_of_month: "2026-11",
                  source: "hosted",
                  playbooks: [
                    {
                      playbook_id: "pb_public_seo",
                      title: "Public SEO",
                      summary: "Hosted public SEO guide.",
                      entry_kind: "tactic",
                      knowledge_status: "active",
                      evidence_level: "L3",
                      tags: ["programmatic_seo"],
                      conditions: { budget: "zero_budget" },
                      best_for: "Utility sites",
                      skip_if: "Zero search demand",
                      rising_sites_count: 1,
                      updated_at: "2026-11-01T00:00:00.000Z",
                      is_sample: false,
                      requires_membership: false,
                    },
                  ],
                  versions: { registry: "1.4.0", interface: "1.4.0" },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        throw new Error(`Unexpected remote call for 1.4.0 server: ${rpc.params?.name}`);
      },
    });
    const seq = { n: 0 };

    try {
      assert.equal(await rtLegacyKnown.remote.probeRemoteContractVersion(), "1.4.0");
      const listRes = await callChecked(rtLegacyKnown.dispatch, "get_my_playbooks", {}, seq);
      assert.equal(seenCallsA.length, 0);
      assert.equal(listRes.storage, "local");
      assert.ok(listRes.notices.some((n) => n.code === "PARTIAL_FAILURE"));

      const searchRes = await callChecked(
        rtLegacyKnown.dispatch,
        "search_playbooks",
        { query: "SEO", include_private: true },
        seq,
      );
      assert.equal(seenCallsA.length, 1);
      assert.equal(searchRes.source, "hosted");
      assert.deepEqual(searchRes.private_playbooks.map((p) => p.private_playbook_id), ["local_pb_local-seo"]);
    } finally {
      rtLegacyKnown.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("LocalPlaybookStore block scalars, safety cap, .revisions guard, Windows reserved names, and edge-case hardening", () => {
  it("parses YAML block scalars properly and handles 72-80 char basenames, Windows reserved names, .revisions safety, offline dedup, and cursor bounds", async () => {
    const tmpDir = makeTempDir("qw-private-pb-hardening-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    writeFileSync(
      join(playbooksDir, "block-scalar.md"),
      `---
title: Block Scalar Playbook
summary: |
  First line of block scalar summary.
  Second line of block scalar summary.
---

Original body content.
`,
      "utf8",
    );
    writeFileSync(
      join(playbooksDir, "folded-summary.md"),
      `---
title: Folded Summary Playbook
summary: >-
  Folded line one
  folded line two.
---

Folded body text.
`,
      "utf8",
    );

    const longBase = "long-playbook-name-".padEnd(76, "x");
    writeFileSync(
      join(playbooksDir, `${longBase}.md`),
      `---
title: Long Filename Playbook
summary: Works with 76-character basenames.
tags: ["long"]
---

Long filename body.
`,
      "utf8",
    );

    let tick = 0;
    const baseMs = Date.parse("2026-12-12T13:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };

    try {
      const readBlock = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_block-scalar" },
        seq,
      );
      assert.equal(
        readBlock.playbook.summary,
        "First line of block scalar summary. Second line of block scalar summary.",
      );
      const readFolded = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_folded-summary" },
        seq,
      );
      assert.equal(readFolded.playbook.summary, "Folded line one folded line two.");

      const legacySearch = await callChecked(rt.dispatch, "search_playbooks", { query: "Long Filename" }, seq);
      assert.ok(legacySearch.playbooks.some((p) => p.playbook_id === longBase));
      const dedupSearch = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "Long Filename", include_private: true },
        seq,
      );
      assert.equal(dedupSearch.playbooks.length, 0);
      assert.equal(dedupSearch.private_playbooks.length, 1);

      // Windows reserved basenames get safe prefixed .yaml filenames.
      for (const reserved of ["CON", "PRN", "AUX", "NUL", "COM1", "LPT9"]) {
        const res = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          {
            action: "create",
            title: reserved,
            content: makeDraftContent(`Safe body for ${reserved}.`),
          },
          seq,
        );
        assert.equal(res.location, `playbook-${reserved.toLowerCase()}.yaml`);
        assert.equal(res.private_playbook_id, `local_pb_playbook-${reserved.toLowerCase()}`);
      }

      // .revisions symlink or regular file fails BEFORE overwriting the main file.
      const guardPb = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Revisions Guard Test",
          content: makeDraftContent("Untouched original body."),
        },
        seq,
      );
      const guardPath = join(playbooksDir, guardPb.location);
      const beforeGuard = readFileSync(guardPath, "utf8");
      const revDir = join(playbooksDir, ".revisions");

      rmSync(revDir, { recursive: true, force: true });
      writeFileSync(revDir, "not-a-directory", "utf8");
      await assert.rejects(() =>
        rt.dispatch("save_my_playbook", {
          action: "evolve",
          private_playbook_id: guardPb.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_reason: "Should fail before write",
          patch: { set_notes: "Should never overwrite disk." },
        }),
      );
      assert.equal(readFileSync(guardPath, "utf8"), beforeGuard);

      rmSync(revDir, { force: true });
      const outsideDir = join(tmpDir, "outside-rev");
      mkdirSync(outsideDir, { recursive: true });
      symlinkSync(outsideDir, revDir);
      await assert.rejects(() =>
        rt.dispatch("save_my_playbook", {
          action: "evolve",
          private_playbook_id: guardPb.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_reason: "Should fail on symlink",
          patch: { set_notes: "Should never overwrite disk via symlink." },
        }),
      );
      assert.equal(readFileSync(guardPath, "utf8"), beforeGuard);
      rmSync(revDir, { force: true });
      mkdirSync(revDir, { recursive: true });
    } finally {
      rt.close();
    }

    // Local directory supports > 1,000 files without silent truncation or count rejection.
    assert.equal(PRIVATE_PLAYBOOK_SAFETY_CAP, 1000);
    const oversizedCloudCursor = "c".repeat(460);
    const hybridRt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_hybrid_cap",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                storage: "hosted",
                playbooks: [
                  makeCloudMeta("01950000-0000-7000-8000-0000000000c1", "Cloud Big Cursor", "2030-01-01T15:00:00.000Z"),
                ],
                playbook: null,
                next_cursor: oversizedCloudCursor,
                versions: { registry: "1.7.0", interface: "1.7.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    try {
      const boundedCursorRes = await callChecked(
        hybridRt.dispatch,
        "get_my_playbooks",
        { limit: 1 },
        seq,
      );
      assert.ok(boundedCursorRes.next_cursor && boundedCursorRes.next_cursor.length <= 512);
      assert.ok(boundedCursorRes.notices.some((n) => n.code === "PARTIAL_FAILURE"));
    } finally {
      hybridRt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("LocalPlaybookStore hand-edited preservation, strict YAML audit, and unlimited local directory", () => {
  it("preserves unknown custom frontmatter keys and comments, parses block scalars properly, and restores raw pre-edit content on rollback", async () => {
    const tmpDir = makeTempDir("qw-private-pb-fm-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const originalRaw = `---
# Hand-authored growth playbook
title: Obsidian Growth Playbook
author: Alice Founder
source: https://example.com/playbook
summary: |
  First line of block scalar summary.
  Second line of block scalar summary.
aliases:
  - Growth Checklist
  - Launch Playbook
custom_meta:
  owner: marketing
  priority: high
---

Original hand-authored body content.
`;
    const filePath = join(playbooksDir, "obsidian-growth.md");
    writeFileSync(filePath, originalRaw, "utf8");

    writeFileSync(
      join(playbooksDir, "folded-summary.md"),
      `---
title: Folded Summary Playbook
summary: >-
  Folded line one
  folded line two.
---

Folded body text.
`,
      "utf8",
    );

    let tick = 0;
    const baseMs = Date.parse("2026-12-12T12:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };

    try {
      const readObsidian = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_obsidian-growth" },
        seq,
      );
      assert.equal(
        readObsidian.playbook.summary,
        "First line of block scalar summary. Second line of block scalar summary.",
      );
      assert.notEqual(readObsidian.playbook.summary, "|");
      assert.ok(readObsidian.playbook.body_markdown.includes("Original hand-authored body content."));

      const readFolded = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_folded-summary" },
        seq,
      );
      assert.equal(readFolded.playbook.summary, "Folded line one folded line two.");

      const evolved = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_obsidian-growth",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Add refined takeaway while keeping custom frontmatter",
          patch: {
            append_why_it_works: ["AI refined mechanism takeaway [R1]."],
          },
        },
        seq,
      );
      assert.equal(evolved.base_version, 2);
      assert.equal(
        evolved.summary,
        "First line of block scalar summary. Second line of block scalar summary.",
      );

      const diskAfterEvolve = readFileSync(filePath, "utf8");
      assert.ok(diskAfterEvolve.includes("# Hand-authored growth playbook"));
      assert.ok(diskAfterEvolve.includes("author: Alice Founder"));
      assert.ok(diskAfterEvolve.includes("source: https://example.com/playbook"));
      assert.ok(diskAfterEvolve.includes("aliases:\n  - Growth Checklist\n  - Launch Playbook"));
      assert.ok(diskAfterEvolve.includes("custom_meta:\n  owner: marketing\n  priority: high"));
      assert.ok(diskAfterEvolve.includes("AI refined mechanism takeaway [R1]."));

      const revJson = JSON.parse(
        readFileSync(join(playbooksDir, ".revisions", "local_pb_obsidian-growth.json"), "utf8"),
      );
      const rev1 = revJson.revisions.find((r) => r.version === 1);
      assert.ok(rev1 && typeof rev1.raw_text === "string");
      assert.equal(rev1.raw_text, originalRaw);

      const rolled = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "rollback",
          private_playbook_id: "local_pb_obsidian-growth",
          base_version: 2,
          rollback_to_version: 1,
        },
        seq,
      );
      assert.equal(rolled.base_version, 3);
      assert.equal(rolled.rolled_back_from_version, 1);

      const diskAfterRollback = readFileSync(filePath, "utf8");
      assert.ok(diskAfterRollback.includes("summary: |"));
      assert.ok(diskAfterRollback.includes("# Hand-authored growth playbook"));
      assert.ok(diskAfterRollback.includes("author: Alice Founder"));
      assert.ok(diskAfterRollback.includes("aliases:\n  - Growth Checklist\n  - Launch Playbook"));
      assert.ok(diskAfterRollback.includes("Original hand-authored body content."));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("reads hand-edited structured .md bodies, preserves them on archive, and refuses silent overwrite on evolve", async () => {
    const tmpDir = makeTempDir("qw-private-pb-md-body-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    let tick = 0;
    const baseMs = Date.parse("2026-12-13T01:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };

    try {
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Structured Obsidian Card",
          summary: "Initial structured summary.",
          custom_tags: ["obsidian"],
          content: makeDraftContent("Structured obsidian draft note."),
        },
        seq,
      );
      const exported = await rt.ports.privatePlaybooks.exportLocalPlaybook(
        created.private_playbook_id,
        "md",
      );
      assert.ok(exported);

      const mdPath = join(playbooksDir, "structured-obsidian.md");
      const withCustomFm = exported.content
        .replace(created.private_playbook_id, "local_pb_structured-obsidian")
        .replace(
          "title: Structured Obsidian Card",
          "# Obsidian custom comment\ncssclasses:\n  - playbook-card\naliases:\n  - My Card\ntitle: Structured Obsidian Card",
        );
      writeFileSync(mdPath, withCustomFm, "utf8");

      // Evolve while body still matches canonical render -> succeeds and keeps custom frontmatter.
      const evolved1 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_structured-obsidian",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Add extra point before hand edit",
          patch: { append_why_it_works: ["Second mechanism bullet [R1]."] },
        },
        seq,
      );
      assert.equal(evolved1.base_version, 2);
      const afterEvolve1 = readFileSync(mdPath, "utf8");
      assert.ok(afterEvolve1.includes("# Obsidian custom comment"));
      assert.ok(afterEvolve1.includes("cssclasses:\n  - playbook-card"));

      // Hand-edit Markdown body directly on disk (Obsidian workflow).
      writeFileSync(mdPath, `${afterEvolve1}\n## My Obsidian Personal Notes\n\nKeep this hand-written note.\n`, "utf8");

      // Reading exposes the real hand-edited Markdown body on disk.
      const detail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_structured-obsidian" },
        seq,
      );
      assert.ok(detail.playbook.body_markdown.includes("Keep this hand-written note."));

      // Archiving and restoring preserve custom frontmatter and hand-edited body verbatim.
      const archived = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: "local_pb_structured-obsidian",
          base_version: 2,
          archived: true,
        },
        seq,
      );
      assert.equal(archived.archived, true);
      const afterArchive = readFileSync(mdPath, "utf8");
      assert.ok(afterArchive.includes("# Obsidian custom comment"));
      assert.ok(afterArchive.includes("Keep this hand-written note."));

      const restored = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: "local_pb_structured-obsidian",
          base_version: 3,
          archived: false,
        },
        seq,
      );
      assert.equal(restored.archived, false);

      // Evolve refuses silent overwrite of hand-edited Markdown body.
      await assert.rejects(
        () =>
          rt.dispatch("save_my_playbook", {
            action: "evolve",
            private_playbook_id: "local_pb_structured-obsidian",
            base_version: 4,
            evolution_action: "REFINE",
            change_reason: "Should refuse overwriting hand-edited body",
            patch: { append_why_it_works: ["Should not wipe Obsidian note [R1]."] },
          }),
        (err) =>
          err?.code === "PLAYBOOK_VALIDATION_FAILED" &&
          Array.isArray(err?.data?.issues) &&
          err.data.issues.some((i) => i.code === "HAND_EDITED_MARKDOWN_CONFLICT"),
      );
      assert.ok(readFileSync(mdPath, "utf8").includes("Keep this hand-written note."));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("preserves hand-written YAML verbatim on archive, blocks lossy evolve, and reports parse or type issues in audit without crashing list", async () => {
    const tmpDir = makeTempDir("qw-private-pb-yaml-guard-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const handYamlPath = join(playbooksDir, "hand-yaml.yaml");
    const handYamlRaw = `---
# Hand-written YAML comment
title: Hand Written YAML
author: Bob Builder
summary: Wrapped summary line one
  continued on line two
custom_meta: { owner: growth, priority: high }
base_version: 1
archived: false
content:
  entry_kind: tactic
  knowledge_status: testing
  evidence_level: L4
  tags:
    - invalid tag!
  why_it_works:
    - Works well [R1]
  how_to:
    steps:
      - Plain string step one
      - Plain string step two
  sources:
    - ref: R1
      title: Source with numeric url
      author: Bob
      publisher: Notes
      url: 12345
      evidence_level: L4
      origin: author_claim
      published_at: 2026-12-01
      verified_at: 2026-12-10
  proof:
    - subject: example.com
      outcome: positive
      takeaway: Scalar data_sources should not crash list
      host: example.com
      verified_at: 2026-12-10
      data_sources: live_traffic_lookup
  history:
    - at: 2026-12-10
      action: NEW
      summary: Created by hand
...
`;
    writeFileSync(handYamlPath, handYamlRaw, "utf8");

    const brokenYamlPath = join(playbooksDir, "broken-syntax.yaml");
    writeFileSync(brokenYamlPath, 'title: "Unclosed quote\ncontent:\n  entry_kind: tactic\n', "utf8");

    let tick = 0;
    const baseMs = Date.parse("2026-12-13T02:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };

    try {
      // List and search do not crash even with numeric url / scalar data_sources / broken YAML.
      const listed = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "list" }, seq);
      assert.equal(listed.playbooks.length, 2);
      const handSummary = listed.playbooks.find((p) => p.private_playbook_id === "local_pb_hand-yaml");
      assert.ok(handSummary);
      assert.equal(handSummary.summary, "Wrapped summary line one continued on line two");

      const searched = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "Hand Written", include_private: true },
        seq,
      );
      assert.ok(searched.private_playbooks.some((p) => p.private_playbook_id === "local_pb_hand-yaml"));

      // Audit surfaces both broken YAML syntax and coerced hand-written schema issues.
      const audited = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(audited.audit.ok, false);
      assert.ok(
        audited.audit.issues.some(
          (i) => i.playbook_id === "local_pb_broken-syntax" && i.code === "YAML_PARSE_ERROR",
        ),
      );
      assert.ok(
        audited.audit.issues.some(
          (i) => i.playbook_id === "local_pb_hand-yaml" && i.path === "content.knowledge_status",
        ),
      );
      assert.ok(
        audited.audit.issues.some(
          (i) => i.playbook_id === "local_pb_hand-yaml" && i.path.startsWith("content.how_to.steps"),
        ),
      );

      // Evolve refuses silent overwrite of both broken YAML and coerced hand-written YAML.
      await assert.rejects(
        () =>
          rt.dispatch("save_my_playbook", {
            action: "evolve",
            private_playbook_id: "local_pb_hand-yaml",
            base_version: 1,
            evolution_action: "REINFORCE",
            change_reason: "Must not silently mutate testing or drop string steps",
            patch: { append_why_it_works: ["Extra [R1]"] },
          }),
        (err) => err?.code === "PLAYBOOK_VALIDATION_FAILED",
      );
      await assert.rejects(
        () =>
          rt.dispatch("save_my_playbook", {
            action: "evolve",
            private_playbook_id: "local_pb_broken-syntax",
            base_version: 1,
            evolution_action: "REINFORCE",
            change_reason: "Must not overwrite unparseable YAML",
            patch: { append_why_it_works: ["Extra [R1]"] },
          }),
        (err) => err?.code === "PLAYBOOK_VALIDATION_FAILED",
      );

      // Archive-only preserves every comment, custom key, invalid status, and string step verbatim.
      const archived = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: "local_pb_hand-yaml",
          base_version: 1,
          archived: true,
        },
        seq,
      );
      assert.equal(archived.base_version, 2);
      assert.equal(archived.archived, true);
      const diskArchived = readFileSync(handYamlPath, "utf8");
      assert.ok(diskArchived.includes("# Hand-written YAML comment"));
      assert.ok(diskArchived.includes("author: Bob Builder"));
      assert.ok(diskArchived.includes("custom_meta: { owner: growth, priority: high }"));
      assert.ok(diskArchived.includes("knowledge_status: testing"));
      assert.ok(diskArchived.includes("- Plain string step one"));
      assert.ok(diskArchived.includes("archived: true"));

      // Restore and rollback to v1 keep every hand-written detail intact.
      const restored = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: "local_pb_hand-yaml",
          base_version: 2,
          archived: false,
        },
        seq,
      );
      assert.equal(restored.base_version, 3);
      const rolled = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "rollback",
          private_playbook_id: "local_pb_hand-yaml",
          base_version: 3,
          rollback_to_version: 1,
        },
        seq,
      );
      assert.equal(rolled.base_version, 4);
      const diskRolled = readFileSync(handYamlPath, "utf8");
      assert.ok(diskRolled.includes("# Hand-written YAML comment"));
      assert.ok(diskRolled.includes("knowledge_status: testing"));
      assert.ok(diskRolled.includes("- Plain string step one"));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles more than 1,000 local playbook files without truncation or count limits", async () => {
    const tmpDir = makeTempDir("qw-private-pb-unlimited-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const totalSeed = 1005;
    for (let i = 1; i <= totalSeed; i += 1) {
      const padded = String(i).padStart(4, "0");
      writeFileSync(
        join(playbooksDir, `pb-${padded}.md`),
        `---\ntitle: Local Card ${padded}\n---\n\nNote ${padded}.\n`,
        "utf8",
      );
    }

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
    });
    try {
      const listed = await rt.ports.privatePlaybooks.listPrivatePlaybooks({});
      assert.equal(listed.length, totalSeed, "Local store must not truncate at 1,000 files");

      const lastRead = await rt.ports.privatePlaybooks.getPrivatePlaybook("local_pb_pb-1005");
      assert.ok(lastRead, "File #1005 must remain directly readable");
      assert.equal(lastRead.title, "Local Card 1005");

      const created = await rt.ports.privatePlaybooks.createPrivatePlaybook({
        title: "Local Card 1006 Created After 1005",
        summary: "Confirms local creation has no count limit.",
        tags: ["unlimited"],
        appliesTo: {},
        content: makeDraftContent("Created after 1005 local files."),
        source: "ai_via_mcp",
        nowIso: "2026-12-13T03:00:00.000Z",
      });
      assert.equal(created.ok, true, "Local creation must succeed past 1,000 files");
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles column-0 comments inside known blocks, blank lines in wrapped scalars, leading blank lines, and extra coercion issues safely", async () => {
    const tmpDir = makeTempDir("qw-private-pb-edge-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const trickyYamlPath = join(playbooksDir, "tricky-comments.yaml");
    writeFileSync(
      trickyYamlPath,
      [
        "# Top file comment",
        "title: Tricky Comment Card",
        "author: Alice",
        "summary: Para one",
        "",
        "  para two",
        "tags:",
        "# column-0 comment inside tags",
        "  - seo",
        "base_version: 1",
        "archived: false",
        "content:",
        "  entry_kind: tactic",
        "# column-0 comment inside content",
        "  knowledge_status: draft",
        "  evidence_level: L4",
        "  tags:",
        "    - programmatic_seo",
        "  why_it_works:",
        "    - Works cleanly [R1]",
        "  sources:",
        "    - ref: R1",
        "      title: Valid source",
        "      author: Alice",
        "      publisher: Blog",
        "      url: https://example.com/tricky",
        "      evidence_level: L4",
        "      origin: author_claim",
        "      published_at: 2026-12-01",
        "      verified_at: 2026-12-12",
        "  history:",
        "    - at: 2026-12-12",
        "      action: NEW",
        "      summary: Initial",
      ].join("\n") + "\n",
      "utf8",
    );

    const leadingBlankMdPath = join(playbooksDir, "leading-blank.md");
    writeFileSync(
      leadingBlankMdPath,
      "\n\n---\ntitle: Leading Blank MD\nbase_version: 1\narchived: false\n---\n\nBody text.\n",
      "utf8",
    );

    const extraCoercionPath = join(playbooksDir, "extra-coercion.yaml");
    writeFileSync(
      extraCoercionPath,
      [
        "title: Extra Coercion Check",
        "applies_to:",
        "  markets: [12345]",
        "content:",
        "  entry_kind: tactic",
        "  knowledge_status: active",
        "  evidence_level: L4",
        "  tags: [seo, free_tools, content_marketing, pricing]",
        "  conditions:",
        "    budget: invalid_budget",
        "  related: [pb_plain_string]",
        "  notes: 12345",
      ].join("\n") + "\n",
      "utf8",
    );

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-13T04:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // Evolving tricky-comments.yaml must not splice indented content lines above content:.
      const evolved = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_tricky-comments",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Add extra point",
          patch: { append_why_it_works: ["Second bullet [R1]"] },
        },
        seq,
      );
      assert.equal(evolved.base_version, 2);
      const reloaded = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_tricky-comments" },
        seq,
      );
      assert.equal(reloaded.playbook.title, "Tricky Comment Card");
      const diskText = readFileSync(trickyYamlPath, "utf8");
      assert.ok(diskText.includes("# Top file comment"));
      assert.ok(diskText.includes("author: Alice"));

      // Archiving leading-blank.md must not create duplicate --- frontmatter blocks.
      const archivedMd = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: "local_pb_leading-blank",
          base_version: 1,
          archived: true,
        },
        seq,
      );
      assert.equal(archivedMd.archived, true);
      const mdDisk = readFileSync(leadingBlankMdPath, "utf8");
      assert.equal((mdDisk.match(/^---$/gm) ?? []).length, 2, "Must have exactly one frontmatter delimiter pair");

      // Audit catches >3 tags, invalid condition enum, string related[], numeric notes, and invalid applies_to.markets.
      const audited = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      const extraIssues = audited.audit.issues.filter((i) => i.playbook_id === "local_pb_extra-coercion");
      assert.ok(extraIssues.some((i) => i.path.startsWith("content.tags")));
      assert.ok(extraIssues.some((i) => i.path === "content.conditions.budget"));
      assert.ok(extraIssues.some((i) => i.path.startsWith("content.related")));
      assert.ok(extraIssues.some((i) => i.path === "content.notes"));
      assert.ok(extraIssues.some((i) => i.path.startsWith("applies_to.markets")));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("archives, restores, and rolls back BOM structured .md, flow-root YAML, indented YAML, and trailing-comma JSON without corruption while rejecting unparseable YAML archive", async () => {
    const tmpDir = makeTempDir("qw-private-pb-archive-formats-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const bomMdPath = join(playbooksDir, "bom-card.md");
    const bomFrontmatter = [
      "private_playbook_id: local_pb_bom-card",
      "title: BOM Structured Card",
      "summary: Clean BOM summary.",
      "tags:",
      "  - seo",
      "base_version: 1",
      "archived: false",
      "updated_at: 2026-12-13T01:00:00.000Z",
      "content:",
      "  entry_kind: tactic",
      "  knowledge_status: draft",
      "  evidence_level: L4",
      "  tags:",
      "    - programmatic_seo",
      "  why_it_works:",
      "    - Works cleanly with BOM prefix [R1].",
      "  proof: []",
      "  how_to:",
      "    steps: []",
      "  sources:",
      "    - ref: R1",
      "      title: BOM Source",
      "      author: Alice",
      "      publisher: Blog",
      "      url: https://example.com/bom-source",
      "      evidence_level: L4",
      "      origin: author_claim",
      "      published_at: 2026-12-01",
      "      verified_at: 2026-12-13",
      "  conflicts: []",
      "  related: []",
      "  history:",
      "    - at: 2026-12-13",
      "      action: NEW",
      "      summary: Created with BOM",
    ].join("\n");
    writeFileSync(
      bomMdPath,
      `\uFEFF---\n${bomFrontmatter}\n---\n\n# BOM Structured Card\n\nClean BOM summary.\n\n> **Tags:** programmatic_seo | **Status:** draft | **Evidence:** L4\n\n## Why it works\n\nWorks cleanly with BOM prefix [R1].\n`,
      "utf8",
    );

    const flowYamlPath = join(playbooksDir, "flow-root.yaml");
    writeFileSync(
      flowYamlPath,
      '{ private_playbook_id: "local_pb_flow-root", title: "Flow Root Card", summary: "Flow summary", custom_tags: ["seo"], custom_owner: "Eve", base_version: 1, archived: false, content: { entry_kind: "tactic", knowledge_status: "draft", evidence_level: "L4", tags: ["programmatic_seo"], why_it_works: ["Flow works [R1]"], sources: [{ ref: "R1", title: "Flow Ref", author: "Eve", publisher: "Blog", url: "https://example.com/flow", evidence_level: "L4", origin: "author_claim", published_at: "2026-12-01", verified_at: "2026-12-13" }], history: [{ at: "2026-12-13", action: "NEW", summary: "Init" }] } }\n',
      "utf8",
    );

    const trailingJsonPath = join(playbooksDir, "trailing-json.yaml");
    writeFileSync(
      trailingJsonPath,
      '{\n  "private_playbook_id": "local_pb_trailing-json",\n  "title": "Trailing Comma JSON",\n  "summary": "Trailing comma summary",\n  "custom_tags": ["seo",],\n  "base_version": 1,\n  "archived": false,\n  "content": {\n    "entry_kind": "tactic",\n    "knowledge_status": "draft",\n    "evidence_level": "L4",\n    "tags": ["programmatic_seo",],\n    "why_it_works": ["Trailing comma works [R1]",],\n    "sources": [{\n      "ref": "R1",\n      "title": "JSON Ref",\n      "author": "Bob",\n      "publisher": "Blog",\n      "url": "https://example.com/json",\n      "evidence_level": "L4",\n      "origin": "author_claim",\n      "published_at": "2026-12-01",\n      "verified_at": "2026-12-13",\n    },],\n    "history": [{ "at": "2026-12-13", "action": "NEW", "summary": "Init", },],\n  },\n}\n',
      "utf8",
    );

    const indentedYamlPath = join(playbooksDir, "indented-doc.yaml");
    writeFileSync(
      indentedYamlPath,
      [
        "  private_playbook_id: local_pb_indented-doc",
        "  title: Indented Document Card",
        "  summary: Indented root summary",
        "  custom_note: keep me",
        "  base_version: 1",
        "  archived: false",
        "  content:",
        "    entry_kind: tactic",
        "    knowledge_status: draft",
        "    evidence_level: L4",
        "    tags:",
        "      - programmatic_seo",
        "    why_it_works:",
        "      - Indented root works [R1]",
        "    sources:",
        "      - ref: R1",
        "        title: Indented Ref",
        "        author: Dana",
        "        publisher: Blog",
        "        url: https://example.com/indented",
        "        evidence_level: L4",
        "        origin: author_claim",
        "        published_at: 2026-12-01",
        "        verified_at: 2026-12-13",
        "    history:",
        "      - at: 2026-12-13",
        "        action: NEW",
        "        summary: Init",
      ].join("\n") + "\n",
      "utf8",
    );

    const brokenYamlPath = join(playbooksDir, "broken-archive.yaml");
    writeFileSync(brokenYamlPath, 'title: "unclosed quote\nbase_version: 1\n', "utf8");

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-13T05:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      for (const [id, filePath, expectedTitle] of [
        ["local_pb_bom-card", bomMdPath, "BOM Structured Card"],
        ["local_pb_flow-root", flowYamlPath, "Flow Root Card"],
        ["local_pb_trailing-json", trailingJsonPath, "Trailing Comma JSON"],
        ["local_pb_indented-doc", indentedYamlPath, "Indented Document Card"],
      ]) {
        const archived = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          { action: "archive", private_playbook_id: id, base_version: 1, archived: true },
          seq,
        );
        assert.equal(archived.base_version, 2);
        assert.equal(archived.archived, true);

        const afterArchive = await callChecked(
          rt.dispatch,
          "get_my_playbooks",
          { private_playbook_id: id },
          seq,
        );
        assert.equal(afterArchive.playbook.title, expectedTitle);
        assert.equal(afterArchive.playbook.archived, true);

        const restored = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          { action: "archive", private_playbook_id: id, base_version: 2, archived: false },
          seq,
        );
        assert.equal(restored.base_version, 3);
        assert.equal(restored.archived, false);

        const rolled = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          { action: "rollback", private_playbook_id: id, base_version: 3, rollback_to_version: 1 },
          seq,
        );
        assert.equal(rolled.base_version, 4);
        const afterRollback = await callChecked(
          rt.dispatch,
          "get_my_playbooks",
          { private_playbook_id: id },
          seq,
        );
        assert.equal(afterRollback.playbook.title, expectedTitle);
        assert.ok(afterRollback.playbook.content.why_it_works[0].includes("[R1]"));

        if (id === "local_pb_bom-card") {
          const disk = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
          assert.equal((disk.match(/^---$/gm) ?? []).length, 2, "BOM .md must keep exactly one frontmatter block");
        }
      }

      // Evolving flow-root and indented-doc preserves their custom top-level keys cleanly.
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_flow-root",
          base_version: 4,
          evolution_action: "REINFORCE",
          change_reason: "Confirm custom key survives flow evolve",
          patch: { append_why_it_works: ["Confirmed flow [R1]"] },
        },
        seq,
      );
      assert.ok(readFileSync(flowYamlPath, "utf8").includes("custom_owner: Eve"));

      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_indented-doc",
          base_version: 4,
          evolution_action: "REINFORCE",
          change_reason: "Confirm custom key survives indented evolve",
          patch: { append_why_it_works: ["Confirmed indented [R1]"] },
        },
        seq,
      );
      assert.ok(readFileSync(indentedYamlPath, "utf8").includes("custom_note: keep me"));

      // Archiving an unparseable YAML file must fail with YAML_PARSE_ERROR instead of returning archived: true.
      const brokenArchiveErr = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: "local_pb_broken-archive",
          base_version: 1,
          archived: true,
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
      assert.equal(brokenArchiveErr.data.issues[0].code, "YAML_PARSE_ERROR");
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("round-trips U+2028/U+2029 through create, list, get, audit, and evolve cleanly", async () => {
    const tmpDir = makeTempDir("qw-private-pb-u2028-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-13T05:10:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "PDF Excerpt Playbook",
          summary: "Contains Unicode line separators.",
          custom_tags: ["pdf"],
          content: {
            ...makeDraftContent("Mechanism line\u2028with line separator [R1]."),
            how_to: {
              prerequisites: "Source PDF",
              steps: [
                {
                  title: "Step 1",
                  detail: "Paste excerpt\u2028and paragraph\u2029separator cleanly [R1].",
                },
              ],
            },
            notes: "Note line one\u2028line two\u2029paragraph two",
          },
        },
        seq,
      );
      const id = created.private_playbook_id;
      const listed = await callChecked(rt.dispatch, "get_my_playbooks", {}, seq);
      assert.equal(listed.playbooks.length, 1);
      assert.equal(listed.playbooks[0].title, "PDF Excerpt Playbook");

      const audited = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(audited.audit.ok, true, `Expected clean audit, got: ${JSON.stringify(audited.audit.issues)}`);

      const detail = await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: id }, seq);
      assert.equal(detail.playbook.content.notes, "Note line one\u2028line two\u2029paragraph two");
      assert.equal(
        detail.playbook.content.how_to.steps[0].detail,
        "Paste excerpt\u2028and paragraph\u2029separator cleanly [R1].",
      );

      const evolved = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Add second bullet with separator",
          patch: { append_why_it_works: ["Second\u2029bullet [R1]."] },
        },
        seq,
      );
      assert.equal(evolved.base_version, 2);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("blocks silent truncation/drops on evolve, surfaces them in audit, preserves Obsidian/uppercase/quoted keys, and stays fast on 60k blank lines", async () => {
    const tmpDir = makeTempDir("qw-private-pb-no-silent-loss-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const unicodeKey = "\u4f5c\u8005";

    const makeBaseStructuredYaml = (overrides) =>
      [
        "private_playbook_id: " + overrides.id,
        "title: " + (overrides.title ?? "Guard Card"),
        "summary: " + (overrides.summary ?? "Short summary"),
        ...(overrides.extraTop ?? []),
        "base_version: 1",
        "archived: false",
        ...(overrides.appliesTo ?? []),
        "content:",
        "  entry_kind: tactic",
        "  knowledge_status: draft",
        "  evidence_level: L4",
        "  tags:",
        "    - programmatic_seo",
        ...(overrides.whyItWorks ?? ["  why_it_works:", "    - Valid point [R1]"]),
        ...(overrides.howTo ?? []),
        ...(overrides.atAGlance ?? []),
        "  sources:",
        "    - ref: R1",
        "      title: Valid Ref",
        "      author: Alice",
        "      publisher: Blog",
        "      url: https://example.com/" + overrides.id,
        "      evidence_level: L4",
        "      origin: author_claim",
        "      published_at: 2026-12-01",
        "      verified_at: 2026-12-13",
        ...(overrides.sourceExtra ?? []),
        "  history:",
        "    - at: 2026-12-13",
        "      action: NEW",
        "      summary: Init",
      ].join("\n") + "\n";

    // 1. Summary > 400 chars
    writeFileSync(
      join(playbooksDir, "long-summary.yaml"),
      makeBaseStructuredYaml({
        id: "local_pb_long-summary",
        summary: "x".repeat(420),
      }),
      "utf8",
    );

    // 2. Tags > 20, single tag > 64 chars, case-only dup
    writeFileSync(
      join(playbooksDir, "bad-tags.yaml"),
      makeBaseStructuredYaml({
        id: "local_pb_bad-tags",
        extraTop: [
          "custom_tags:",
          ...Array.from({ length: 21 }, (_, idx) => `  - tag-${idx + 1}`),
          `  - ${"t".repeat(70)}`,
          "  - TAG-1",
        ],
      }),
      "utf8",
    );

    // 3. Nested custom keys + mapping inside string list (must never become "[object Object]")
    writeFileSync(
      join(playbooksDir, "nested-custom.yaml"),
      makeBaseStructuredYaml({
        id: "local_pb_nested-custom",
        appliesTo: ["applies_to:", "  custom_scope: enterprise"],
        whyItWorks: ["  why_it_works:", "    - Valid point [R1]", "    - { nested_map: value }"],
        howTo: [
          "  how_to:",
          "    steps:",
          "      - title: Step 1",
          "        detail: Execute cleanly [R1]",
          "        owner: Alice",
          "    checks:",
          "      - what: Verify launch",
          "        verify: Open page and confirm HTTP 200",
          "        reviewer: Bob",
        ],
        atAGlance: [
          "  at_a_glance:",
          "    cost_note: 1 day",
          "    best_for: SaaS",
          "    skip_if: None",
          "    extra_caveat: keep me",
        ],
        sourceExtra: [
          "      custom_citation_id: C-42",
          `      excerpt: ${"e".repeat(420)}`,
        ],
      }),
      "utf8",
    );

    // 4. Obsidian property names, uppercase Title:, quoted custom key on structured .md -> must parse cleanly & survive evolve!
    const obsidianMdPath = join(playbooksDir, "obsidian-props.md");
    const obsidianFrontmatter = makeBaseStructuredYaml({
      id: "local_pb_obsidian-props",
      title: "Obsidian Props Card",
      extraTop: [
        "Title: Uppercase Custom Value",
        "date created: 2026-12-13",
        `${unicodeKey}: Alice`,
        "rating (1-5): 5",
        '"custom:key": "hello:world"',
      ],
    }).trimEnd();
    const obsidianParsed = parsePlaybookYaml(obsidianFrontmatter);
    assert.ok(obsidianParsed);
    const obsidianBody = renderPlaybookMarkdown(
      obsidianParsed.title,
      obsidianParsed.summary,
      obsidianParsed.content,
    );
    writeFileSync(obsidianMdPath, `---\n${obsidianFrontmatter}\n---\n\n${obsidianBody}`, "utf8");

    // 5. File with 60,000 blank lines must stay linear time (< 500ms).
    writeFileSync(
      join(playbooksDir, "many-blanks.yaml"),
      `title: Blank Line Stress\nsummary: Still fast\n${"\n".repeat(60000)}base_version: 1\n`,
      "utf8",
    );

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-13T05:20:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      const startMs = Date.now();
      const listed = await callChecked(rt.dispatch, "get_my_playbooks", {}, seq);
      const elapsedMs = Date.now() - startMs;
      assert.ok(elapsedMs < 1000, `Expected linear-time parsing with 60k blank lines, took ${elapsedMs}ms`);
      assert.ok(listed.playbooks.some((p) => p.private_playbook_id === "local_pb_obsidian-props"));

      const audited = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      const issuesFor = (id) => audited.audit.issues.filter((i) => i.playbook_id === id);

      assert.ok(issuesFor("local_pb_long-summary").some((i) => i.path === "summary" && i.code === "INVALID_VALUE"));
      assert.ok(issuesFor("local_pb_bad-tags").some((i) => i.path === "custom_tags" && i.code === "INVALID_VALUE"));
      assert.ok(issuesFor("local_pb_bad-tags").some((i) => i.path.startsWith("custom_tags[") && i.code === "INVALID_VALUE"));

      const nestedIssues = issuesFor("local_pb_nested-custom");
      assert.ok(nestedIssues.some((i) => i.path === "applies_to.custom_scope" && i.code === "UNKNOWN_FIELD"));
      assert.ok(nestedIssues.some((i) => i.path === "content.how_to.steps[0].owner" && i.code === "UNKNOWN_FIELD"));
      assert.ok(nestedIssues.some((i) => i.path === "content.how_to.checks[0].reviewer" && i.code === "UNKNOWN_FIELD"));
      assert.ok(nestedIssues.some((i) => i.path === "content.at_a_glance.extra_caveat" && i.code === "UNKNOWN_FIELD"));
      assert.ok(nestedIssues.some((i) => i.path === "content.sources[0].custom_citation_id" && i.code === "UNKNOWN_FIELD"));
      assert.ok(nestedIssues.some((i) => i.path === "content.sources[0].excerpt" && i.code === "INVALID_VALUE"));
      assert.ok(nestedIssues.some((i) => i.path === "content.why_it_works[1]" && i.code === "INVALID_TYPE"));

      const nestedDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_nested-custom" },
        seq,
      );
      assert.ok(
        !nestedDetail.playbook.content.why_it_works.some((m) => m.includes("[object Object]")),
        "Non-string list items must never stringify to [object Object]",
      );

      // All three malformed cards must be rejected by evolve with zero silent overwrite.
      for (const badId of ["local_pb_long-summary", "local_pb_bad-tags", "local_pb_nested-custom"]) {
        await callExpectError(
          rt.dispatch,
          "save_my_playbook",
          {
            action: "evolve",
            private_playbook_id: badId,
            base_version: 1,
            evolution_action: "REINFORCE",
            change_reason: "Should block silent loss",
            patch: { append_why_it_works: ["More [R1]"] },
          },
          "PLAYBOOK_VALIDATION_FAILED",
          seq,
        );
      }

      // Obsidian card has ZERO audit issues and preserves all Obsidian/uppercase/quoted properties across evolve & archive.
      assert.deepEqual(issuesFor("local_pb_obsidian-props"), []);
      const evolvedObsidian = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_obsidian-props",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Add extra insight while keeping Obsidian properties",
          patch: { append_why_it_works: ["Obsidian-safe evolution [R1]"] },
        },
        seq,
      );
      assert.equal(evolvedObsidian.base_version, 2);
      const obsidianDisk = readFileSync(obsidianMdPath, "utf8");
      assert.ok(obsidianDisk.includes("Title: Uppercase Custom Value"));
      assert.ok(obsidianDisk.includes("date created: 2026-12-13"));
      assert.ok(obsidianDisk.includes(`${unicodeKey}: Alice`));
      assert.ok(obsidianDisk.includes("rating (1-5): 5"));
      assert.ok(obsidianDisk.includes('"custom:key": "hello:world"'));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("avoids false positives on Obsidian frontmatter-only edits and old store-written .md files, audits real body edits, and resolves HAND_EDITED_MARKDOWN_CONFLICT via MCP", async () => {
    const tmpDir = makeTempDir("qw-private-pb-md-conflict-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-13T05:30:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // Create a card and export it as a structured .md file in the playbooks folder.
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Obsidian Workflow Card",
          summary: "Original summary line.",
          custom_tags: ["obsidian"],
          content: makeDraftContent("Initial mechanism insight [R1]."),
        },
        seq,
      );
      const id = created.private_playbook_id;
      const exported = await rt.ports.playbooks.exportLocalPlaybook(id, "md");
      assert.ok(exported);

      // Replace the .yaml file with the exported .md file (simulating Obsidian vault usage).
      rmSync(join(playbooksDir, created.location));
      const mdPath = join(playbooksDir, exported.fileName);
      writeFileSync(mdPath, exported.content, "utf8");

      // 1. Edit ONLY frontmatter summary & title in Obsidian (body untouched) -> audit clean & evolve succeeds!
      const frontmatterOnlyEdited = exported.content
        .replace("title: Obsidian Workflow Card", "title: Obsidian Renamed In Frontmatter")
        .replace("summary: Original summary line.", "summary: Edited summary in Obsidian Properties.");
      writeFileSync(mdPath, frontmatterOnlyEdited, "utf8");

      const auditAfterFmEdit = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(
        auditAfterFmEdit.audit.ok,
        true,
        `Frontmatter-only edit must not trigger conflict, got: ${JSON.stringify(auditAfterFmEdit.audit.issues)}`,
      );

      const evolve1 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Evolve after Obsidian frontmatter edit",
          patch: { append_why_it_works: ["Confirmed mechanism [R1]."] },
        },
        seq,
      );
      assert.equal(evolve1.base_version, 2);

      // 2. Simulate an older store-written .md whose body formatting differs from the current renderer,
      // while matching a legacy stored revision's bodyMarkdown (without last_store_body_sha256).
      const oldStyleBody = "# Obsidian Renamed In Frontmatter\n\nLegacy renderer body format\n";
      const revPath = join(playbooksDir, ".revisions", `${id}.json`);
      const revJson = JSON.parse(readFileSync(revPath, "utf8"));
      delete revJson.last_store_body_sha256;
      const latestRev = revJson.revisions[revJson.revisions.length - 1];
      latestRev.bodyMarkdown = oldStyleBody;
      writeFileSync(revPath, JSON.stringify(revJson, null, 2), "utf8");
      const currentMd = readFileSync(mdPath, "utf8");
      const splitIdx = currentMd.indexOf("\n---\n", 4);
      writeFileSync(mdPath, `${currentMd.slice(0, splitIdx + 5)}\n${oldStyleBody}`, "utf8");

      const auditOldRenderer = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(
        auditOldRenderer.audit.ok,
        true,
        `Untouched older-renderer .md must not false-positive, got: ${JSON.stringify(auditOldRenderer.audit.issues)}`,
      );
      const evolve2 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 2,
          evolution_action: "REFINE",
          change_reason: "Evolve untouched older-renderer .md",
          patch: { append_why_it_works: ["Upgraded cleanly [R1]."] },
        },
        seq,
      );
      assert.equal(evolve2.base_version, 3);

      // 3. Genuine hand-edit to Markdown body -> audit reports HAND_EDITED_MARKDOWN_CONFLICT,
      // blind evolve WITH or WITHOUT patch.set_notes (including set_notes: null) MUST reject,
      // stale reconcile_markdown_sha256 MUST reject, and archive/unarchive preserves conflict detection!
      const handEditedMd = `${readFileSync(mdPath, "utf8").trimEnd()}\n\n## My Personal Field Notes\n\nWorked well on our Q4 launch.\n`;
      writeFileSync(mdPath, handEditedMd, "utf8");

      const auditHandEdited = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(auditHandEdited.audit.ok, false);
      const conflictAuditIssue = auditHandEdited.audit.issues.find(
        (i) => i.playbook_id === id && i.code === "HAND_EDITED_MARKDOWN_CONFLICT",
      );
      assert.ok(
        conflictAuditIssue,
        `Expected audit to report HAND_EDITED_MARKDOWN_CONFLICT, got: ${JSON.stringify(auditHandEdited.audit.issues)}`,
      );
      assert.equal(
        /[0-9a-f]{64}/i.test(conflictAuditIssue.message),
        false,
        `Audit conflict message must not leak a copyable SHA-256 digest: ${conflictAuditIssue.message}`,
      );

      const inspectedHand = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: id },
        seq,
      );
      assert.ok(
        inspectedHand.playbook.body_markdown.includes("## My Personal Field Notes"),
        "get_my_playbooks must expose the hand-edited Markdown body so caller can inspect and hash it",
      );
      const diskBodySha = createHash("sha256")
        .update(inspectedHand.playbook.body_markdown)
        .digest("hex");

      const blockedErr = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 3,
          evolution_action: "REINFORCE",
          change_reason: "Attempt evolve without reconciling hand edits",
          patch: { append_why_it_works: ["Should block [R1]."] },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
      assert.equal(blockedErr.data.issues[0].code, "HAND_EDITED_MARKDOWN_CONFLICT");
      assert.match(blockedErr.message, /HAND_EDITED_MARKDOWN_CONFLICT/);
      assert.match(blockedErr.message, /reconcile_markdown_sha256/);
      assert.equal(
        blockedErr.message.includes(diskBodySha) || /[0-9a-f]{64}/i.test(blockedErr.message),
        false,
        `Evolve conflict message must not leak a copyable SHA-256 digest: ${blockedErr.message}`,
      );
      assert.equal(
        /[0-9a-f]{64}/i.test(blockedErr.data.issues[0].message),
        false,
        `Conflict issue message must not leak a copyable SHA-256 digest: ${blockedErr.data.issues[0].message}`,
      );
      assert.equal(blockedErr.next?.[0]?.tool, "get_my_playbooks");

      // Blind evolve passing patch.set_notes (string or null) WITHOUT reconcile_markdown_sha256 must ALSO block!
      for (const blindNotes of ["Blind reminder note", null]) {
        const blindErr = await callExpectError(
          rt.dispatch,
          "save_my_playbook",
          {
            action: "evolve",
            private_playbook_id: id,
            base_version: 3,
            evolution_action: "REFINE",
            change_reason: "Blind set_notes must not overwrite hand-edited body",
            patch: { set_notes: blindNotes },
          },
          "PLAYBOOK_VALIDATION_FAILED",
          seq,
        );
        assert.equal(blindErr.data.issues[0].code, "HAND_EDITED_MARKDOWN_CONFLICT");
        assert.ok(
          readFileSync(mdPath, "utf8").includes("## My Personal Field Notes"),
          "Hand-edited Markdown body must remain untouched on disk after blocked blind set_notes",
        );
      }

      // Wrong/stale reconcile_markdown_sha256 must also block!
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 3,
          evolution_action: "REFINE",
          change_reason: "Stale hash must not unlock conflict",
          reconcile_markdown_sha256: "0".repeat(64),
          patch: { set_notes: "Should still fail" },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );

      // reconcile_markdown_sha256 must be rejected on non-evolve actions such as archive.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "archive",
          private_playbook_id: id,
          base_version: 3,
          archived: true,
          reconcile_markdown_sha256: diskBodySha,
        },
        "INVALID_ARGUMENTS",
        seq,
      );

      // Archiving and restoring the hand-edited .md must NOT erase conflict detection.
      const archivedHand = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: id, base_version: 3, archived: true },
        seq,
      );
      const restoredHand = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: id, base_version: archivedHand.base_version, archived: false },
        seq,
      );
      const auditAfterRestore = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.ok(
        auditAfterRestore.audit.issues.some(
          (i) => i.playbook_id === id && i.code === "HAND_EDITED_MARKDOWN_CONFLICT",
        ),
        "Archive + restore must not silence hand-edited Markdown conflict",
      );

      // 4. Resolve HAND_EDITED_MARKDOWN_CONFLICT explicitly via MCP using reconcile_markdown_sha256!
      const resolvedEvolve = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: restoredHand.base_version,
          evolution_action: "REFINE",
          change_reason: "Fold personal field notes into structured content.notes",
          reconcile_markdown_sha256: diskBodySha,
          patch: {
            append_why_it_works: ["Confirmed post-reconciliation [R1]."],
            set_notes: "My Personal Field Notes: Worked well on our Q4 launch.",
          },
        },
        seq,
      );
      assert.equal(resolvedEvolve.base_version, restoredHand.base_version + 1);
      const detailAfterResolve = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: id },
        seq,
      );
      assert.equal(
        detailAfterResolve.playbook.content.notes,
        "My Personal Field Notes: Worked well on our Q4 launch.",
      );

      const auditAfterResolve = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(auditAfterResolve.audit.ok, true);

      // Rolling back to the pre-reconciliation version still restores the original hand-edited Markdown verbatim!
      const rolledBack = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "rollback",
          private_playbook_id: id,
          base_version: resolvedEvolve.base_version,
          rollback_to_version: restoredHand.base_version,
        },
        seq,
      );
      assert.equal(rolledBack.base_version, resolvedEvolve.base_version + 1);
      assert.ok(readFileSync(mdPath, "utf8").includes("## My Personal Field Notes"));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles indented ellipsis inside block scalars, 60k blank-line archive latency, dash-prefixed summaries, body-header archive cycles, literal U+2028 lists/H1, and numeric optional string fields", async () => {
    const tmpDir = makeTempDir("qw-private-pb-adversarial-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    // 1a. Loose YAML with indented "..." inside a block scalar must not corrupt on archive.
    const looseEllipsisPath = join(playbooksDir, "loose-ellipsis.yaml");
    writeFileSync(
      looseEllipsisPath,
      "title: Loose Ellipsis\nnotes: |\n  Line 1\n  ...\n  Line 2\n",
      "utf8",
    );

    // 1b. Structured YAML with status keys & custom key placed AFTER indented "..." inside content.notes.
    const structEllipsisPath = join(playbooksDir, "struct-ellipsis.yaml");
    writeFileSync(
      structEllipsisPath,
      [
        "private_playbook_id: local_pb_struct-ellipsis",
        "title: Structured Ellipsis",
        "summary: Keeps ellipsis inside notes intact",
        "content:",
        "  entry_kind: tactic",
        "  knowledge_status: draft",
        "  evidence_level: L4",
        "  tags:",
        "    - programmatic_seo",
        "  why_it_works:",
        "    - Works with ellipsis in notes [R1]",
        "  sources:",
        "    - ref: R1",
        "      title: Ellipsis Source",
        "      author: Alice",
        "      publisher: Blog",
        "      url: https://example.com/ellipsis",
        "      evidence_level: L4",
        "      origin: author_claim",
        "      published_at: 2026-12-01",
        "      verified_at: 2026-12-13",
        "  history:",
        "    - at: 2026-12-13",
        "      action: NEW",
        "      summary: Init",
        "  notes: |",
        "    First line",
        "    ...",
        "    Second line",
        "trailing_custom_key: preserved-after-ellipsis",
        "my_u2028_list:",
        `- item\u2028one`,
        "base_version: 1",
        "archived: false",
      ].join("\n") + "\n",
      "utf8",
    );

    // 2. 60,000 leading blank lines archived in linear time.
    writeFileSync(
      join(playbooksDir, "leading-blanks-archive.yaml"),
      `${"\n".repeat(60000)}title: Leading Blank Archive\nbase_version: 1\narchived: false\n`,
      "utf8",
    );

    // 3a. Exported .md without .revisions/ whose frontmatter summary starts with "-30%" must not false-positive.
    const dashSummaryFrontmatter = [
      "private_playbook_id: local_pb_dash-summary",
      "title: Dash Summary Card",
      'summary: "-30% CAC with referral loop"',
      "tags:",
      "  - referral",
      "base_version: 1",
      "archived: false",
      "content:",
      "  entry_kind: tactic",
      "  knowledge_status: draft",
      "  evidence_level: L4",
      "  tags:",
      "    - referrals",
      "  why_it_works:",
      "    - Lowers CAC through referral loop [R1]",
      "  sources:",
      "    - ref: R1",
      "      title: Referral Study",
      "      author: Bob",
      "      publisher: Blog",
      "      url: https://example.com/referral",
      "      evidence_level: L4",
      "      origin: author_claim",
      "      published_at: 2026-12-01",
      "      verified_at: 2026-12-13",
      "  history:",
      "    - at: 2026-12-13",
      "      action: NEW",
      "      summary: Init",
    ].join("\n");
    const dashParsed = parsePlaybookYaml(dashSummaryFrontmatter);
    assert.ok(dashParsed);
    const dashBody = renderPlaybookMarkdown(
      "Dash Summary Card",
      "-25% CAC before Obsidian frontmatter edit",
      dashParsed.content,
    );
    writeFileSync(
      join(playbooksDir, "dash-summary.md"),
      `---\n${dashSummaryFrontmatter}\n---\n\n${dashBody}`,
      "utf8",
    );

    // 4. Loose .md with literal U+2028 inside H1 heading must keep the full title.
    writeFileSync(
      join(playbooksDir, "u2028-h1.md"),
      `# Heading\u2028Part2\n\nLoose note body.\n`,
      "utf8",
    );

    // 5. Optional string fields given unquoted numeric values must surface INVALID_TYPE and block evolve.
    writeFileSync(
      join(playbooksDir, "numeric-optionals.yaml"),
      [
        "private_playbook_id: local_pb_numeric-optionals",
        "title: Numeric Optionals",
        "summary: Tests optional string type checks",
        "base_version: 1",
        "archived: false",
        "content:",
        "  entry_kind: tactic",
        "  knowledge_status: superseded",
        "  evidence_level: L4",
        "  tags:",
        "    - programmatic_seo",
        "  why_it_works:",
        "    - Works [R1]",
        "  sources:",
        "    - ref: R1",
        "      title: Numeric Source",
        "      author: Eve",
        "      publisher: Blog",
        "      url: https://example.com/numeric",
        "      locator: 42",
        "      evidence_level: L4",
        "      origin: author_claim",
        "      published_at: 2026-12-01",
        "      date_note: 2026",
        "      verified_at: 2026-12-13",
        "  proof:",
        "    - subject: example.com",
        "      outcome: positive",
        "      metric: 999",
        "      takeaway: Confirmed",
        "      host: example.com",
        "      verified_at: 2026-12-13",
        "      data_sources:",
        "        - graph_traffic",
        "  superseded:",
        "    at: 2026-12-13",
        "    by: 12345",
        "    reason: Retired",
        "  history:",
        "    - at: 2026-12-13",
        "      action: NEW",
        "      summary: Init",
      ].join("\n") + "\n",
      "utf8",
    );

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-13T06:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // 1a. Loose ellipsis archive stays parseable.
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_loose-ellipsis", base_version: 1, archived: true },
        seq,
      );
      const looseReloaded = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_loose-ellipsis" },
        seq,
      );
      assert.equal(looseReloaded.playbook.archived, true);
      assert.equal(looseReloaded.playbook.title, "Loose Ellipsis");

      // 1b. Structured ellipsis archive updates status in-place (no duplicate base_version) and evolve keeps trailing custom keys + U+2028 list.
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_struct-ellipsis", base_version: 1, archived: true },
        seq,
      );
      const structDiskArchived = readFileSync(structEllipsisPath, "utf8");
      assert.equal((structDiskArchived.match(/^base_version:/gm) ?? []).length, 1);
      const structArchivedRead = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_struct-ellipsis" },
        seq,
      );
      assert.equal(structArchivedRead.playbook.archived, true);
      assert.equal(structArchivedRead.playbook.base_version, 2);

      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_struct-ellipsis", base_version: 2, archived: false },
        seq,
      );
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_struct-ellipsis",
          base_version: 3,
          evolution_action: "REINFORCE",
          change_reason: "Verify trailing custom key and U+2028 custom list survive",
          patch: { append_why_it_works: ["Confirmed [R1]"] },
        },
        seq,
      );
      const structDiskEvolved = readFileSync(structEllipsisPath, "utf8");
      assert.ok(structDiskEvolved.includes("trailing_custom_key: preserved-after-ellipsis"));
      assert.ok(structDiskEvolved.includes(`- item\u2028one`));

      // 2. Archiving 60,000 leading blank lines stays linear time (< 1s).
      const archiveStart = Date.now();
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_leading-blanks-archive", base_version: 1, archived: true },
        seq,
      );
      const archiveElapsed = Date.now() - archiveStart;
      assert.ok(archiveElapsed < 1000, `Expected linear-time archive on 60k blanks, took ${archiveElapsed}ms`);

      // 3a. Dash-prefixed summary without .revisions/ has zero conflict and evolves cleanly.
      const auditDash = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.deepEqual(
        auditDash.audit.issues.filter((i) => i.playbook_id === "local_pb_dash-summary"),
        [],
      );
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_dash-summary",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Evolve dash-summary card cleanly",
          patch: { append_why_it_works: ["Confirmed referral lift [R1]"] },
        },
        seq,
      );

      // 3b. Hand-editing ONLY the Markdown body summary line on a store-written .md must NOT be silenced by archive -> unarchive.
      const dashMdPath = join(playbooksDir, "dash-summary.md");
      const currentDashMd = readFileSync(dashMdPath, "utf8");
      const splitIdx = currentDashMd.indexOf("\n---\n", 4);
      const mutatedDashBody = currentDashMd
        .slice(splitIdx + 5)
        .replace("-30% CAC with referral loop", "Hand-edited summary directly in Markdown body");
      writeFileSync(dashMdPath, `${currentDashMd.slice(0, splitIdx + 5)}${mutatedDashBody}`, "utf8");

      const beforeCycleAudit = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.ok(
        beforeCycleAudit.audit.issues.some(
          (i) => i.playbook_id === "local_pb_dash-summary" && i.code === "HAND_EDITED_MARKDOWN_CONFLICT",
        ),
      );
      const arch1 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_dash-summary", base_version: 2, archived: true },
        seq,
      );
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_dash-summary", base_version: arch1.base_version, archived: false },
        seq,
      );
      const afterCycleAudit = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.ok(
        afterCycleAudit.audit.issues.some(
          (i) => i.playbook_id === "local_pb_dash-summary" && i.code === "HAND_EDITED_MARKDOWN_CONFLICT",
        ),
        "Archive + unarchive must not silence Markdown body header/summary hand edits",
      );

      // 4. Loose .md H1 keeps full text across literal U+2028.
      const h1Detail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_u2028-h1" },
        seq,
      );
      assert.equal(h1Detail.playbook.title, "Heading\u2028Part2");

      // 5. Numeric optional string fields surface INVALID_TYPE in audit and block evolve.
      const numericIssues = afterCycleAudit.audit.issues.filter(
        (i) => i.playbook_id === "local_pb_numeric-optionals",
      );
      assert.ok(numericIssues.some((i) => i.path === "content.sources[0].locator" && i.code === "INVALID_TYPE"));
      assert.ok(numericIssues.some((i) => i.path === "content.sources[0].date_note" && i.code === "INVALID_TYPE"));
      assert.ok(
        numericIssues.some((i) => i.path === "content.proof[0].metric" && i.code === "INVALID_TYPE"),
      );
      assert.ok(numericIssues.some((i) => i.path === "content.superseded.by" && i.code === "INVALID_TYPE"));

      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_numeric-optionals",
          base_version: 1,
          evolution_action: "REFINE",
          change_reason: "Must block silent deletion of numeric optional fields",
          patch: { append_why_it_works: ["More [R1]"] },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("persists last_store_body_sha256 across archive cycles and second body edits, allows Obsidian keys/scalar tags/lists and emoji code-point lengths, and retains >2MB revision files", async () => {
    const tmpDir = makeTempDir("qw-private-pb-reconcile-polish-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    // 1. Hand-written Obsidian YAML with comma/bracket/brace keys, scalar tag, numeric tags, scalar mechanism/caveats.
    const obsidianScalarPath = join(playbooksDir, "obsidian-benign.yaml");
    writeFileSync(
      obsidianScalarPath,
      [
        "private_playbook_id: local_pb_obsidian-benign",
        "title: Obsidian Benign Card",
        "summary: Tests comma/bracket keys and benign scalar coercion",
        "tags: seo",
        "Pros, cons: Great distribution, slow start",
        "links [external]: https://example.com/benign-link",
        "status (draft, final): draft",
        "score{1-5}: 5",
        "base_version: 1",
        "archived: false",
        "content:",
        "  entry_kind: tactic",
        "  knowledge_status: draft",
        "  evidence_level: L4",
        "  tags:",
        "    - programmatic_seo",
        "  why_it_works: Single concise mechanism statement [R1]",
        "  sources:",
        "    - ref: R1",
        "      title: Benign Source",
        "      author: Alice",
        "      publisher: Blog",
        "      url: https://example.com/benign-source",
        "      evidence_level: L4",
        "      origin: author_claim",
        "      published_at: 2026-12-01",
        "      verified_at: 2026-12-13",
        "      note: Single caveat string",
        "  history:",
        "    - at: 2026-12-13",
        "      action: NEW",
        "      summary: Init",
      ].join("\n") + "\n",
      "utf8",
    );

    // 2. Numeric tags in array ([2024, seo]) also pass audit and evolve cleanly.
    writeFileSync(
      join(playbooksDir, "numeric-tags.yaml"),
      [
        "private_playbook_id: local_pb_numeric-tags",
        "title: Numeric Tag Card",
        "summary: Year tag in array",
        "custom_tags: [2024, seo]",
        "base_version: 1",
        "archived: false",
        "content:",
        "  entry_kind: tactic",
        "  knowledge_status: draft",
        "  evidence_level: L4",
        "  tags:",
        "    - programmatic_seo",
        "  why_it_works:",
        "    - Works in 2024 [R1]",
        "  sources:",
        "    - ref: R1",
        "      title: Year Source",
        "      author: Bob",
        "      publisher: Blog",
        "      url: https://example.com/year-source",
        "      evidence_level: L4",
        "      origin: author_claim",
        "      published_at: 2024-06-01",
        "      verified_at: 2026-12-13",
        "  history:",
        "    - at: 2026-12-13",
        "      action: NEW",
        "      summary: Init",
      ].join("\n") + "\n",
      "utf8",
    );

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-13T07:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // 1 & 2: Audit is completely clean and both evolve smoothly while preserving comma/bracket/brace keys!
      const auditBenign = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(
        auditBenign.audit.ok,
        true,
        `Expected benign Obsidian YAML to pass audit, got: ${JSON.stringify(auditBenign.audit.issues)}`,
      );
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_obsidian-benign",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Evolve benign scalar YAML",
          patch: { append_why_it_works: ["Second bullet [R1]"] },
        },
        seq,
      );
      const benignDisk = readFileSync(obsidianScalarPath, "utf8");
      assert.ok(benignDisk.includes("Pros, cons: Great distribution, slow start"));
      assert.ok(benignDisk.includes("links [external]: https://example.com/benign-link"));
      assert.ok(benignDisk.includes("status (draft, final): draft"));
      assert.ok(benignDisk.includes("score{1-5}: 5"));

      const evolvedNumTags = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_numeric-tags",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Keep numeric tag cleanly",
          patch: { append_why_it_works: ["Still works [R1]"] },
        },
        seq,
      );
      assert.deepEqual(evolvedNumTags.custom_tags, ["2024", "seo"]);

      // 3. Emoji title/summary/tag/excerpt measured by Unicode code points must create, audit, and evolve losslessly,
      // and loose .md with emoji body + non-string tag objects must neither split surrogate pairs nor stringify "[object Object]".
      const emojiTitle = "\u{1F680}".repeat(150);
      const emojiExcerpt = "\u{1F680}".repeat(390);
      const emojiDraft = makeDraftContent("Emoji length test [R1].");
      emojiDraft.sources[0].excerpt = emojiExcerpt;
      const emojiCreated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: emojiTitle,
          summary: "\u{1F680}".repeat(390),
          custom_tags: ["\u{1F680}".repeat(60)],
          content: emojiDraft,
        },
        seq,
      );
      const emojiDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: emojiCreated.private_playbook_id },
        seq,
      );
      assert.equal(
        emojiDetail.playbook.content.sources[0].excerpt,
        emojiExcerpt,
        "390-emoji excerpt must not be truncated by UTF-16 code units",
      );
      const auditEmoji = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.deepEqual(
        auditEmoji.audit.issues.filter((i) => i.playbook_id === emojiCreated.private_playbook_id),
        [],
      );
      await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: emojiCreated.private_playbook_id,
          base_version: 1,
          evolution_action: "REINFORCE",
          change_reason: "Evolve emoji-titled card cleanly",
          patch: { append_why_it_works: ["Confirmed emoji code points [R1]."] },
        },
        seq,
      );
      const emojiAfterEvolve = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: emojiCreated.private_playbook_id },
        seq,
      );
      assert.equal(emojiAfterEvolve.playbook.content.sources[0].excerpt, emojiExcerpt);

      // Loose .md with object tag and 250-emoji body must neither emit "[object Object]" nor split a surrogate pair.
      writeFileSync(
        join(playbooksDir, "loose-emoji-tags.md"),
        `---\ntitle: Loose Emoji Safe\ntags:\n  - a: 1\n  - 2025\n  - growth\n---\n\nA${"\u{1F680}".repeat(250)}\n`,
        "utf8",
      );
      const looseEmojiDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_loose-emoji-tags" },
        seq,
      );
      assert.deepEqual(looseEmojiDetail.playbook.custom_tags, ["2025", "growth"]);
      assert.deepEqual(looseEmojiDetail.playbook.tags, ["growth"]);
      const looseExcerpt = looseEmojiDetail.playbook.content.sources[0].excerpt ?? "";
      assert.equal(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(looseExcerpt),
        false,
        "Loose .md excerpt must not contain lone UTF-16 surrogates",
      );

      // 4. Store-written .md -> hand-edit body -> archive -> unarchive -> hand-edit summary line AGAIN
      // MUST STILL detect HAND_EDITED_MARKDOWN_CONFLICT (never silently silenced by fallback)!
      const cycleCreated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Persistent Hash Guard",
          summary: "Initial canonical summary.",
          custom_tags: ["hash"],
          content: makeDraftContent("Core point [R1]."),
        },
        seq,
      );
      const cycleId = cycleCreated.private_playbook_id;
      const exportedCycle = await rt.ports.playbooks.exportLocalPlaybook(cycleId, "md");
      assert.ok(exportedCycle);
      rmSync(join(playbooksDir, cycleCreated.location));
      const cycleMdPath = join(playbooksDir, exportedCycle.fileName);
      writeFileSync(cycleMdPath, exportedCycle.content, "utf8");

      // Hand-edit body, then run 3 full archive/unarchive cycles (6 versions, exceeding the 5-revision cap!),
      // then mutate the summary line inside the body a second time!
      writeFileSync(
        cycleMdPath,
        `${exportedCycle.content.trimEnd()}\n\n## Custom Section\n\nDo not erase this.\n`,
        "utf8",
      );
      let curVer = 1;
      for (let round = 0; round < 3; round += 1) {
        const a = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          { action: "archive", private_playbook_id: cycleId, base_version: curVer, archived: true },
          seq,
        );
        const u = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          { action: "archive", private_playbook_id: cycleId, base_version: a.base_version, archived: false },
          seq,
        );
        curVer = u.base_version;
      }
      const afterCyclesMd = readFileSync(cycleMdPath, "utf8").replace(
        "Initial canonical summary.",
        "Second hand edit to body summary line.",
      );
      // Note: only replace the second occurrence (in body, leaving frontmatter untouched)
      const fmEnd = readFileSync(cycleMdPath, "utf8").indexOf("\n---\n", 4) + 5;
      const fmPart = readFileSync(cycleMdPath, "utf8").slice(0, fmEnd);
      const bodyPart = readFileSync(cycleMdPath, "utf8")
        .slice(fmEnd)
        .replace("Initial canonical summary.", "Second hand edit to body summary line.");
      assert.ok(afterCyclesMd.length > 0);
      writeFileSync(cycleMdPath, `${fmPart}${bodyPart}`, "utf8");

      // Blind set_notes must STILL be blocked by HAND_EDITED_MARKDOWN_CONFLICT!
      const stillBlocked = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: cycleId,
          base_version: curVer,
          evolution_action: "REFINE",
          change_reason: "Must stay blocked even after 6 versions and second body edit",
          patch: { set_notes: "Attempt overwrite" },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
      assert.equal(stillBlocked.data.issues[0].code, "HAND_EDITED_MARKDOWN_CONFLICT");
      assert.ok(readFileSync(cycleMdPath, "utf8").includes("## Custom Section"));

      // 5. Large (> 2 MB) revision file must still be read cleanly so rollback succeeds.
      const largeRevPath = join(playbooksDir, ".revisions", `${cycleId}.json`);
      const revStore = JSON.parse(readFileSync(largeRevPath, "utf8"));
      const bigPadding = "x".repeat(220 * 1024);
      revStore.revisions = revStore.revisions.map((r) => ({ ...r, raw_text: `${r.raw_text}\n# ${bigPadding}\n` }));
      // Ensure the JSON file exceeds 2 MB (e.g. > 2.2 MB) by duplicating 5 big revisions
      while (Buffer.byteLength(JSON.stringify(revStore), "utf8") < 2_300_000) {
        const last = revStore.revisions[revStore.revisions.length - 1];
        revStore.revisions.unshift({
          ...last,
          version: Math.max(1, revStore.revisions[0].version - 1),
          raw_text: `${last.raw_text}\n# ${bigPadding}\n`,
        });
        if (revStore.revisions.length >= 5) {
          revStore.revisions = revStore.revisions.map((r) => ({
            ...r,
            raw_text: `${r.raw_text}\n# ${bigPadding}\n`,
          }));
          break;
        }
      }
      const bigJson = JSON.stringify(revStore, null, 2);
      assert.ok(Buffer.byteLength(bigJson, "utf8") > 2 * 1024 * 1024, "Test revision file must exceed 2 MB");
      writeFileSync(largeRevPath, bigJson, "utf8");

      const detailWithBigRevs = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: cycleId, include_revisions: true },
        seq,
      );
      assert.ok(
        detailWithBigRevs.playbook.revisions.length >= 2,
        "Revision files > 2 MB (up to 8 MB) must remain readable for rollback",
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("supports Tier 1 minimal private draft inbox capture, Tier 2 private active evolution with first-party defaults, and blocks unclassified active writes", async () => {
    const tmpDir = makeTempDir("qw-private-pb-tiers-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date("2026-12-13T10:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // 1. Tier 1: minimal private draft without tags, sources, or history succeeds.
      const createdDraft = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Input and Output Moderation Before Launch",
          content: {
            entry_kind: "tactic",
            knowledge_status: "draft",
            evidence_level: "L4",
            notes: "Run moderation checks on both user prompts and generated media before opening public checkout.",
          },
        },
        seq,
      );
      assert.equal(createdDraft.created, true);
      assert.deepEqual(createdDraft.tags, []);
      assert.equal(createdDraft.knowledge_status, "draft");

      const loadedDraft = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: createdDraft.private_playbook_id },
        seq,
      );
      assert.deepEqual(loadedDraft.playbook.content.tags, []);
      assert.deepEqual(loadedDraft.playbook.content.sources, []);
      assert.equal(loadedDraft.playbook.content.history.length, 1);
      assert.equal(loadedDraft.playbook.content.history[0].action, "NEW");

      const draftAudit = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(draftAudit.audit.ok, true);
      assert.equal(draftAudit.audit.draft_count, 1);

      // 2. Tier 2: evolve private draft to active with catalog tags & conditions and minimal first-party source.
      const promotedActive = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: createdDraft.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_reason: "Graduate launch moderation guardrail to active",
          patch: {
            knowledge_status: "active",
            set_tags: ["content_moderation", "payment_risk"],
            set_conditions: {
              budget: "zero_budget",
              cadence: "one_off",
              team_size: "solo",
              time_to_results: "short_term",
            },
            set_at_a_glance: {
              best_for: "Generative or UGC apps taking card payments",
              skip_if: "Static content sites without user inputs",
              cost_note: "Half-day middleware + tiny API spend",
            },
            append_why_it_works: [
              "Moderate both inputs and outputs so abusive generations cannot trigger card-network fines [R1].",
            ],
            set_first_test: {
              experiment: "Run 50 red-team test prompts against staging before enabling live billing [R1].",
              pass_signal: "All disallowed test prompts blocked with under 200ms added latency [R1].",
              kill_criteria: "Pause public signups if any red-team prompt bypasses output screening [R1].",
            },
            set_prerequisites: "Synchronous pre-check hook on every public generation endpoint [R1].",
            append_steps: [
              {
                title: "Add input and output classifier middleware",
                detail: "Block disallowed prompts before generation and scan rendered outputs before delivery [R1].",
                caution: "Checking only inputs misses rephrasing that produces disallowed output [R1].",
              },
            ],
            append_sources: [
              {
                ref: "R1",
                title: "Launch Moderation Postmortem",
                url: null,
                evidence_level: "L4",
                origin: "first_party_internal",
                published_at: null,
              },
            ],
          },
        },
        seq,
      );
      assert.equal(promotedActive.base_version, 2);
      assert.equal(promotedActive.knowledge_status, "active");
      assert.deepEqual(promotedActive.tags, ["content_moderation", "payment_risk"]);

      const loadedActive = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: createdDraft.private_playbook_id },
        seq,
      );
      const src = loadedActive.playbook.content.sources[0];
      assert.equal(src.author, "Owner");
      assert.equal(src.publisher, "First-party notes");
      assert.equal(src.locator, "First-party note");
      assert.equal(src.verified_at, "2026-12-13");
      assert.equal(src.origin, "first_party_internal");

      // Tag + condition filter finds the promoted card.
      const filtered = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { tags: ["content_moderation"], budget: "zero_budget" },
        seq,
      );
      assert.equal(filtered.playbooks.length, 1);
      assert.equal(filtered.playbooks[0].private_playbook_id, createdDraft.private_playbook_id);

      // 3. Tier 2 still rejects creating an active private playbook without catalog tags.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Unclassified Active Playbook",
          content: {
            entry_kind: "tactic",
            knowledge_status: "active",
            evidence_level: "L4",
            at_a_glance: {
              best_for: "SaaS",
              skip_if: "None",
              cost_note: "1 day",
            },
            why_it_works: ["Some tactic without tags."],
            how_to: {
              steps: [{ title: "Step", detail: "Do step." }],
            },
          },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("checks a save with validate_only without writing, and lets entries share an official doc", async () => {
    const tmpDir = makeTempDir("qw-private-pb-dry-run-");
    const playbooksDir = join(tmpDir, "playbooks");
    let tick = 0;
    const baseMs = Date.parse("2026-12-18T08:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };
    const officialDoc = {
      ref: "R2",
      title: "Free trial settings",
      author: "Payments Docs",
      publisher: "Payments Platform",
      url: "https://docs.payments.example/trials",
      evidence_level: "L1",
      origin: "official_doc",
      published_at: "2026-11-01",
      verified_at: "2026-12-18",
      excerpt: "Trials end automatically unless the customer adds a payment method.",
    };
    const withDoc = (text) => {
      const base = makeActiveContent({ why_it_works: [`${text} [R1, R2].`] });
      return { ...base, sources: [...base.sources, officialDoc] };
    };
    const files = () => (readdirSync(playbooksDir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name));

    try {
      // 1. A dry run of a create passes every check, writes no file, and names no id.
      const checked = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "create", title: "Give annual plans the longest trial", content: withDoc("Annual buyers need time to decide"), validate_only: true },
        seq,
      );
      assert.equal(checked.status, "validated");
      assert.equal(checked.action, "create");
      assert.equal(checked.private_playbook_id, null);
      assert.ok(checked.quality_report);
      mkdirSync(playbooksDir, { recursive: true });
      assert.deepEqual(files(), []);

      // 2. The real save answers with status saved.
      const saved = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "create", title: "Give annual plans the longest trial", content: withDoc("Annual buyers need time to decide") },
        seq,
      );
      assert.equal(saved.status, "saved");
      assert.equal(files().length, 1);

      // 3. A different lever that only shares the official doc is not a duplicate.
      const other = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        { action: "create", title: "Remind trial users before the first charge", content: withDoc("Reminders lower refund requests") },
        seq,
      );
      assert.equal(other.status, "saved");

      // 4. A dry run still reports the errors a save would.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        { action: "create", title: "Give annual plans the longest trial", content: withDoc("Same title again"), validate_only: true },
        "PLAYBOOK_DUPLICATE_DETECTED",
        seq,
      );
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        { action: "create", title: "Broken reference", content: makeActiveContent({ why_it_works: ["Cites a missing source [R9]."] }), validate_only: true },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );

      // 5. A dry run of an evolve keeps the file and the version as they were.
      const before = readFileSync(join(playbooksDir, saved.location), "utf8");
      const evolveChecked = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "evolve",
          private_playbook_id: saved.private_playbook_id,
          base_version: saved.base_version,
          evolution_action: "REFINE",
          change_reason: "Tighten the summary",
          summary: "Give annual plans the longest trial and monthly plans a short one.",
          validate_only: true,
        },
        seq,
      );
      assert.equal(evolveChecked.status, "validated");
      assert.equal(evolveChecked.private_playbook_id, saved.private_playbook_id);
      assert.equal(readFileSync(join(playbooksDir, saved.location), "utf8"), before);
      const detail = await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: saved.private_playbook_id }, seq);
      assert.equal(detail.playbook.base_version, saved.base_version);

      // 6. Archive and rollback have nothing to check.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        { action: "archive", private_playbook_id: saved.private_playbook_id, base_version: saved.base_version, archived: true, validate_only: true },
        "INVALID_ARGUMENTS",
        seq,
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
