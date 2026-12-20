// Tests for structured local YAML/Markdown private playbooks on a self-hosted server: CRUD, evolution,
// fork, audit, dedup, validation gates, strict local id routing, local pagination, and the contract
// version notice raised by Quiet Winners data responses.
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
    },
    why_it_works: [
      `SecretBodyTokenV${n}: ship one focused calculator per high-intent query.`,
    ],
    why_it_works_quotes: [
      {
        ref: "R1",
        text: `Calculator ${n} drove steady organic signups from high-intent queries.`,
      },
    ],
    proof: [
      {
        subject: `calc-case-${n}.example`,
        outcome: "positive",
        metric: "Steady organic signups",
        takeaway: `Calculator ${n} drove steady organic signups on an established SaaS domain.`,
        quotes: [
          {
            ref: "R1",
            text: `Calculator ${n} drove steady organic signups.`,
          },
        ],
      },
    ],
    how_to: {
      prerequisites: "Verified keyword list with calculation intent.",
      steps: [
        {
          title: "Build interactive tool page",
          detail: "Ship standalone calculator with instant result and clean schema markup.",
          caution: "Thin cloned tools without unique UX fail to rank.",
          examples: [{ kind: "snippet", label: "Result button", text: "Save this result", style: "prose" }],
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
    why_it_works: [note],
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
      },
    ],
    conflicts: [],
    related: [],
    history: [{ at: "2026-12-12", action: "NEW", summary: "Quick capture." }],
    notes: note,
  };
}

const FAKE_DATA_KEY = "data_key_key_fake_for_tests_only";
// With allowLoopbackByokBaseUrl the key goes to this loopback discard port, so even an unwired
// fetch could not reach a real server. Every runtime below also passes a fake byokFetchImpl.
const LOOPBACK_DATA_URL = "http://127.0.0.1:9/mcp";

/** Writes a providers.json whose Quiet Winners data key points at a loopback endpoint. */
function writeLoopbackDataKeyConfig(dir) {
  const providersPath = join(dir, "providers.json");
  writeFileSync(
    providersPath,
    `${JSON.stringify(
      {
        version: 1,
        byok: { quietwinners: { enabled: true, apiKey: FAKE_DATA_KEY, baseUrl: LOOPBACK_DATA_URL } },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  return providersPath;
}

/**
 * Fake Quiet Winners data endpoint for `byokFetchImpl`. Without `max_credits` it answers with a
 * quote (QUOTE_CHANGED, nothing charged); with `max_credits` it answers every question.
 * `advertise(callNo)` returns the contract version to put in the `header` and/or the `envelope`.
 */
function fakeDataEndpoint(advertise = () => ({})) {
  const calls = [];
  async function fetchImpl(url, init) {
    const rpc = JSON.parse(String(init?.body ?? "{}"));
    const args = rpc.params?.arguments ?? {};
    calls.push({
      url: String(url),
      method: rpc.method,
      tool: rpc.params?.name,
      args,
      authorization: init?.headers?.authorization ?? null,
    });
    const { header = null, envelope = null } = advertise(calls.length) ?? {};
    const versions = envelope ? { registry: envelope, interface: envelope, min_skill_version: null } : null;

    let result;
    if (!args.max_credits) {
      const payload = {
        error: {
          code: "QUOTE_CHANGED",
          retryable: false,
          message: "This request needs credits.",
          data: { quoted_credits: 0, new_credits: 5 },
        },
        ...(versions ? { versions } : {}),
      };
      result = { isError: true, content: [{ type: "text", text: JSON.stringify(payload) }] };
    } else {
      const structured = {
        status: "done",
        host: args.host,
        charged_credits: 5,
        balance_credits: 35,
        results: (args.questions ?? []).map((question) => ({
          question,
          status: "ok",
          charged_credits: 5,
          as_of: "2026-11-30",
          value: { low: 1000, high: 1200 },
          summary: `Fake ${question} answer.`,
          error_code: null,
        })),
        ...(versions ? { versions } : {}),
      };
      result = { structuredContent: structured, content: [{ type: "text", text: JSON.stringify(structured) }] };
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        ...(header ? { "x-quietwinners-contract-version": header } : {}),
      },
    });
  }
  return { calls, fetchImpl };
}

/** Content hashes of every file under `dir` (including `.revisions`), to prove nothing changed. */
function snapshotTree(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const fullPath = join(entry.parentPath, entry.name);
      const digest = createHash("sha256").update(readFileSync(fullPath)).digest("hex");
      return `${fullPath.slice(dir.length)} ${digest}`;
    })
    .sort();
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
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };

    try {
      const content1 = makeActiveContent({
        why_it_works: ["SecretBodyTokenV1: ship one focused formula per page [source](R1)."],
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

      // 1b. Near-identical title triggers PLAYBOOK_DUPLICATE_DETECTED unless allow_duplicate: true,
      // while same source URL with a distinct title saves and returns same_source_playbooks.
      const dupErr = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: 'Programmatic SEO: Free Calculators 2026',
          content: makeActiveContent(),
        },
        "PLAYBOOK_DUPLICATE_DETECTED",
        seq,
      );
      assert.equal(dupErr.data.existing_playbook_id, pbId);

      // 1c. Invalid (R9) dangling reference triggers PLAYBOOK_VALIDATION_FAILED.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Broken Ref Playbook",
          content: makeActiveContent({
            why_it_works: ["Dangling ref [missing source](R9) should fail hard gate."],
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
        { private_playbook_id: pbId, fields: ["proof"] },
        seq,
      );
      assert.equal(projected.playbook.content.proof.length, 1);
      assert.equal(projected.playbook.content.why_it_works.length, 0);
      assert.equal(projected.playbook.body_markdown.includes("## Sources"), false);
      assert.equal(projected.playbook.body_markdown.includes("## Why it works"), false);
      assert.ok(projected.playbook.body_markdown.includes("## Real examples"));

      // 4. Evolve with REINFORCE + stale base_version triggers PRIVATE_PLAYBOOK_VERSION_CONFLICT.
      const v2 = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Version 2 corroborated in production launch",
          patch: { set_prerequisites: "Version 2 prerequisites note." },
        },
        seq,
      );
      assert.equal(v2.base_version, 2);

      const conflict = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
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
          "update_my_playbook",
          {
            action: "evolve",
            private_playbook_id: pbId,
            base_version: current,
            evolution_action: "REFINE",
            change_type: "addition",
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
        "update_my_playbook",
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
        "update_my_playbook",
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
      assert.match(afterRollback.playbook.body_markdown, /Version 2 prerequisites note/);
      assert.equal(afterRollback.playbook.content.notes, undefined);

      // 5b. Audit mode validates the local directory cleanly.
      const auditRes = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(auditRes.audit.ok, true);
      assert.equal(auditRes.audit.total_playbooks, 1);
      assert.equal(auditRes.audit.active_count, 1);

      // 6. Soft-archive and restore.
      const archived = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: pbId,
          base_version: 8,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Cannot edit archived",
          patch: { set_notes: "Nope" },
        },
        "INVALID_ARGUMENTS",
        seq,
      );

      const restored = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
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
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: "local_pb_legacy-notes", base_version: 1, archived: true },
        seq,
      );
      assert.equal(legacyArch.base_version, 2);
      assert.ok(readFileSync(join(playbooksDir, "legacy-notes.md"), "utf8").includes(longLooseTail));
      // The reason is kept in the file header so the body stays untouched.
      assert.equal(legacyArch.archive_note, "Archive in a test");
      assert.match(readFileSync(join(playbooksDir, "legacy-notes.md"), "utf8"), /archive_note: "Archive in a test"/);
      const noReason = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        { action: "archive", private_playbook_id: "local_pb_legacy-notes", base_version: 2, archived: false },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(noReason.data.fields.some((f) => f.path === "change_reason"));

      const legacyUnarch = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: "local_pb_legacy-notes", base_version: 2, archived: false },
        seq,
      );
      assert.equal(legacyUnarch.base_version, 3);
      assert.equal(legacyUnarch.archive_note, null);
      assert.doesNotMatch(readFileSync(join(playbooksDir, "legacy-notes.md"), "utf8"), /archive_note:/);
      // Restoring keeps its own reason in the header, and neither write took a rollback slot: the one
      // revision now carries the restored file.
      assert.match(readFileSync(join(playbooksDir, "legacy-notes.md"), "utf8"), /restore_note: "Archive in a test"/);
      const legacyRestoredRead = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_legacy-notes", include_revisions: true },
        seq,
      );
      assert.deepEqual(legacyRestoredRead.playbook.revisions.map((r) => r.version), [3]);

      const legacyUpdated = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_legacy-notes",
          base_version: 3,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Added refined note",
          patch: { set_notes: "Updated legacy notes." },
        },
        seq,
      );
      assert.equal(legacyUpdated.base_version, 4);

      const legacyRollback = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "rollback",
          private_playbook_id: "local_pb_legacy-notes",
          base_version: 4,
          rollback_to_version: 3,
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

describe("Self-hosted private playbooks stay local: strict id-prefix routing, local fork, and local audit", () => {
  it("routes local_pb_ ids to local files, refuses other ids and hosted storage without touching disk, forks only local playbooks, and never calls the network even with a data key configured", async () => {
    const tmpDir = makeTempDir("qw-private-pb-local-only-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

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

    // A Quiet Winners data key is configured on purpose: playbook tools must still stay offline.
    const dataEndpoint = fakeDataEndpoint();
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      providersConfigPath: writeLoopbackDataKeyConfig(tmpDir),
      env: {},
      byokFetchImpl: dataEndpoint.fetchImpl,
      allowLoopbackByokBaseUrl: true,
      now: () => new Date("2026-12-12T10:15:00.000Z"),
    });
    const seq = { n: 0 };
    const hostedStyleId = "01950000-0000-7000-8000-000000000001";

    try {
      // 1. local_pb_ ids read the local files.
      const localRead = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_local-one" },
        seq,
      );
      assert.equal(localRead.storage, "local");
      assert.match(localRead.playbook.body_markdown, /CONFIDENTIAL_LOCAL_BODY_ONE/);

      // 2. Any other id is refused on reads and writes, and cross-storage or hosted writes are
      //    argument errors; none of them changes a file in the playbooks folder.
      const treeBefore = snapshotTree(playbooksDir);
      assert.ok(treeBefore.length >= 2, "the snapshot must see the playbook files");

      const readMiss = await callExpectError(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: hostedStyleId },
        "PRIVATE_PLAYBOOK_NOT_FOUND",
        seq,
      );
      assert.deepEqual(readMiss.data, { private_playbook_id: hostedStyleId });
      assert.equal(
        readMiss.message,
        "This self-hosted server reads only your own playbook files, whose ids start with `local_pb_`.",
      );

      for (const writeArgs of [
        {
          action: "evolve",
          private_playbook_id: hostedStyleId,
          base_version: 2,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Edit a playbook that is not a local file",
          title: "Renamed Elsewhere",
          patch: {},
        },
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: hostedStyleId, base_version: 2, archived: true },
        { action: "rollback", private_playbook_id: hostedStyleId, base_version: 2, rollback_to_version: 1 },
      ]) {
        const writeMiss = await callExpectError(
          rt.dispatch,
          "update_my_playbook",
          writeArgs,
          "PRIVATE_PLAYBOOK_NOT_FOUND",
          seq,
        );
        assert.deepEqual(writeMiss.data, { private_playbook_id: hostedStyleId });
        assert.match(writeMiss.message, /ids start with `local_pb_`/);
      }

      const localToHosted = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_local-one",
          storage: "hosted",
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Cross-write local to hosted",
          patch: {},
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(localToHosted.data.fields.some((f) => f.path === "storage"));

      const otherToLocal = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: hostedStyleId,
          storage: "local",
          base_version: 2,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Cross-write hosted to local",
          patch: {},
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(otherToLocal.data.fields.some((f) => f.path === "storage"));

      const hostedCreate = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          storage: "hosted",
          title: "Hosted Only Playbook",
          content: makeDraftContent("Hosted storage is not part of a self-hosted server."),
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(
        hostedCreate.data.fields.some((f) => f.path === "storage" && /cloud version/.test(f.problem)),
      );

      assert.deepEqual(snapshotTree(playbooksDir), treeBefore);

      // 3. A local evolve writes its own file and leaves the other playbook alone.
      const localTwoBefore = readFileSync(join(playbooksDir, "local-two.md"), "utf8");
      const localUpdated = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_local-one",
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Edited title locally",
          title: "Local SEO Playbook One (Edited)",
          patch: {},
        },
        seq,
      );
      assert.equal(localUpdated.storage, "local");
      assert.equal(localUpdated.base_version, 2);
      assert.match(
        readFileSync(join(playbooksDir, localUpdated.location), "utf8"),
        /Local SEO Playbook One \(Edited\)/,
      );
      assert.equal(readFileSync(join(playbooksDir, "local-two.md"), "utf8"), localTwoBefore);
      // The same snapshot does see a real write, so the unchanged checks above are not vacuous.
      assert.notDeepEqual(snapshotTree(playbooksDir), treeBefore);

      // 4. Storage defaults to local: explicit "local" and an omitted storage both create local files.
      const explicitLocal = await callChecked(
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
      const defaultLocal = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Playbook Without Storage",
          content: makeDraftContent("Storage defaults to local files."),
        },
        seq,
      );
      for (const created of [explicitLocal, defaultLocal]) {
        assert.equal(created.storage, "local");
        assert.equal(created.created, true);
        assert.match(created.private_playbook_id, /^local_pb_/);
        assert.ok(
          readFileSync(join(playbooksDir, created.location), "utf8").includes(created.private_playbook_id),
        );
      }

      // 5. Fork reads its source only from the local folder and links back to it.
      const source = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          action: "create",
          title: "Calculator Guide",
          summary: "Ship one focused calculator per high-intent query.",
          content: makeActiveContent(),
        },
        seq,
      );
      const sourceId = source.location.replace(/\.yaml$/, "");
      const forked = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "fork",
          change_type: "addition",
          source_playbook_id: sourceId,
          title: "Calculator Guide (My Fork)",
          change_reason: "Keep my own angle on the guide",
          patch: { set_notes: "My own angle on this guide." },
          // The source sits in the same folder, so its source URL is already recorded there.
          allow_duplicate: true,
        },
        seq,
      );
      assert.equal(forked.storage, "local");
      assert.equal(forked.created, true);
      assert.notEqual(forked.private_playbook_id, source.private_playbook_id);
      const forkedDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: forked.private_playbook_id },
        seq,
      );
      assert.ok(forkedDetail.playbook.related_ids.includes(sourceId));
      assert.equal(forked.upstream, null, "a self-hosted fork copies the file and has no official version");
      assert.equal(forkedDetail.playbook.upstream, null);

      const treeBeforeRefusedForks = snapshotTree(playbooksDir);
      const officialFork = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        { action: "fork", source_playbook_id: "pb_official_sample", change_type: "addition", patch: { set_notes: "x" } },
        "PLAYBOOK_NOT_FOUND",
        seq,
      );
      assert.deepEqual(officialFork.data, { playbook_id: "pb_official_sample" });
      const hostedFork = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        { action: "fork", source_playbook_id: sourceId, storage: "hosted", change_type: "addition", patch: { set_notes: "x" } },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(hostedFork.data.fields.some((f) => f.path === "storage"));
      const forkInto = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        { action: "fork", source_playbook_id: sourceId, private_playbook_id: forked.private_playbook_id, base_version: 1 },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(forkInto.data.fields.some((f) => f.path === "private_playbook_id"));
      const forkBoth = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "fork",
          change_type: "addition",
          source_playbook_id: sourceId,
          content: { entry_kind: "tactic", knowledge_status: "draft", evidence_level: "L5", tags: [] },
          patch: { set_notes: "x" },
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(forkBoth.data.fields.some((f) => f.path === "patch"));
      // A fork is the user's own version, so it must carry their changes.
      const forkPlain = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        { action: "fork", source_playbook_id: sourceId },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.ok(forkPlain.data.fields.some((f) => f.path === "patch" && /own changes/.test(f.problem)));
      assert.deepEqual(snapshotTree(playbooksDir), treeBeforeRefusedForks);

      // A copy can record its official base; the self-hosted server reports it without a newer version.
      const rebased = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: forked.private_playbook_id,
          base_version: forked.base_version,
          evolution_action: "CHECK",
          change_reason: "Record the official base",
          patch: { set_upstream: { playbook_id: "pb_official_sample", version: 2 } },
        },
        seq,
      );
      // The official labels stay unknown here: this server cannot see the official library.
      const expectedBase = {
        playbook_id: "pb_official_sample",
        version: 2,
        version_label: null,
        current_version: null,
        current_version_label: null,
        behind: null,
        withdrawn: null,
      };
      assert.deepEqual(rebased.upstream, expectedBase);
      assert.equal(forked.version_label, "1.0", "a fork starts at 1.0");
      assert.equal(rebased.version_label, "1.0", "moving the official base with a CHECK keeps the label");
      const rebasedDetail = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: forked.private_playbook_id },
        seq,
      );
      assert.deepEqual(rebasedDetail.playbook.upstream, expectedBase);
      assert.deepEqual(rebasedDetail.playbook.content.upstream, { playbook_id: "pb_official_sample", version: 2 });

      // 6. Audit and private search cover only the local folder, and search returns metadata only.
      const playbookFiles = readdirSync(playbooksDir).filter((f) => /\.(md|ya?ml)$/.test(f));
      assert.equal(playbookFiles.length, 6);
      const audit = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.equal(audit.storage, "local");
      assert.equal(audit.audit.total_playbooks, playbookFiles.length);

      const privateSearch = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "SEO", include_private: true },
        seq,
      );
      assert.equal(privateSearch.source, "local");
      assert.ok(privateSearch.private_playbooks.some((p) => p.private_playbook_id === "local_pb_local-one"));
      for (const hit of privateSearch.private_playbooks) {
        assert.equal(hit.storage, "local");
        assert.equal("body_markdown" in hit, false);
        assert.equal("content" in hit, false);
      }
      assert.doesNotMatch(JSON.stringify(privateSearch), /CONFIDENTIAL_LOCAL_BODY|SecretBodyToken|CONNECT_ACCOUNT/);

      // 7. No playbook call reached the network, although a data key is configured.
      assert.equal(dataEndpoint.calls.length, 0);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Non-blocking contract version update notice", () => {
  it("compares SemVer 2.0.0 cleanly and extracts versions from headers and response envelopes", () => {
    assert.equal(compareSemver("1.6.0", "1.5.0"), 1);
    assert.equal(compareSemver("1.6.0", "1.6.0"), 0);
    assert.equal(compareSemver("1.5.0", "1.6.0"), -1);
    assert.equal(compareSemver("2.10.0", "2.9.0"), 1);
    assert.equal(compareSemver("2.9.0-rc.1", "2.9.0"), -1);
    assert.equal(compareSemver("2.9.0-rc.10", "2.9.0-rc.9"), 1);
    assert.equal(compareSemver("2.9.0+build.7", "2.9.0"), 0);
    assert.equal(compareSemver("v2.9.0", "2.9.0"), 0);
    assert.equal(compareSemver("latest", "2.9.0"), null);
    assert.equal(isNewerSemver("1.7.0", "1.6.0"), true);
    assert.equal(isNewerSemver("1.6.0", "1.6.0"), false);
    assert.equal(isNewerSemver("not-a-version", "1.6.0"), false);

    for (const value of ["1", "true", "YES", " yes "]) {
      assert.equal(isUpdateCheckDisabled({ [UPDATE_CHECK_DISABLE_ENV]: value }), true, value);
    }
    for (const value of ["0", "false", "no", ""]) {
      assert.equal(isUpdateCheckDisabled({ [UPDATE_CHECK_DISABLE_ENV]: value }), false, value);
    }
    assert.equal(isUpdateCheckDisabled({}), false);

    // Headers: either header name, an optional "v" prefix, and a valid header wins over the body.
    const envelope = (version) => ({
      jsonrpc: "2.0",
      id: 1,
      result: { structuredContent: { status: "done", versions: { registry: version, interface: version } } },
    });
    assert.equal(
      extractRemoteContractVersion({
        headers: new Headers({ "x-quietwinners-contract-version": "1.7.0" }),
      }),
      "1.7.0",
    );
    assert.equal(
      extractRemoteContractVersion({ headers: new Headers({ "x-mcp-contract-version": "v3.4.0" }) }),
      "3.4.0",
    );
    assert.equal(
      extractRemoteContractVersion({
        headers: new Headers({ "x-quietwinners-contract-version": "3.3.0" }),
        body: envelope("3.0.0"),
      }),
      "3.3.0",
    );
    assert.equal(
      extractRemoteContractVersion({
        headers: new Headers({ "x-quietwinners-contract-version": "latest" }),
        body: envelope("3.0.0"),
      }),
      "3.0.0",
    );

    // Envelopes: structured versions (interface first, registry as fallback) and the JSON text of
    // an error result, which is how a refused or quoted data request reports its versions.
    assert.equal(extractRemoteContractVersion({ body: envelope("3.1.0") }), "3.1.0");
    assert.equal(
      extractRemoteContractVersion({
        body: { result: { structuredContent: { versions: { interface: "unknown", registry: "3.0.1" } } } },
      }),
      "3.0.1",
    );
    assert.equal(
      extractRemoteContractVersion({
        body: {
          jsonrpc: "2.0",
          id: 2,
          result: {
            isError: true,
            content: [
              { type: "text", text: "Plain text block without JSON." },
              {
                type: "text",
                text: JSON.stringify({
                  error: { code: "QUOTE_CHANGED", retryable: false, message: "Needs credits." },
                  versions: { registry: "3.2.0", interface: "3.2.0", min_skill_version: null },
                }),
              },
            ],
          },
        },
      }),
      "3.2.0",
    );

    // Nothing usable advertised.
    assert.equal(extractRemoteContractVersion({ headers: new Headers(), body: null }), null);
    assert.equal(
      extractRemoteContractVersion({
        body: { result: { content: [{ type: "text", text: "No versions here." }] } },
      }),
      null,
    );
  });

  it("notifies at most once per process, ignores same, older, and invalid versions, honors the opt-out, and survives a failing callback", () => {
    const notices = [];
    const notifier = new ContractVersionNotifier({
      localVersion: "2.9.0",
      env: {},
      onNotice: (n) => {
        notices.push(n);
        throw new Error("A failing notice callback must not reach the caller.");
      },
    });
    assert.equal(notifier.observeRemoteVersion(null), null);
    assert.equal(notifier.observeRemoteVersion("2.9.0"), null);
    assert.equal(notifier.observeRemoteVersion("2.9.0-rc.1"), null);
    assert.equal(notifier.observeRemoteVersion("not-a-version"), null);
    assert.equal(
      notifier.observeRemoteMcpResponse({
        headers: new Headers({ "x-quietwinners-contract-version": "2.8.1" }),
      }),
      null,
    );
    assert.equal(notifier.hasNotified(), false);
    assert.equal(notifier.getLastNotice(), null);

    const first = notifier.observeRemoteMcpResponse({
      body: { result: { structuredContent: { versions: { interface: "2.10.0" } } } },
    });
    assert.equal(first.latestVersion, "2.10.0");
    assert.equal(first.localVersion, "2.9.0");
    assert.equal(first.source, "remote_mcp");
    assert.equal(notifier.observeRemoteVersion("3.0.0"), null);
    assert.equal(notices.length, 1);
    assert.deepEqual(notifier.getLastNotice(), first);

    const optedOut = new ContractVersionNotifier({
      localVersion: "2.9.0",
      env: { [UPDATE_CHECK_DISABLE_ENV]: "1" },
    });
    assert.equal(optedOut.observeRemoteVersion("3.0.0"), null);
    assert.equal(optedOut.hasNotified(), false);
  });

  it("emits one gentle notice when a Quiet Winners data response advertises a newer contract version, stays silent on same or older versions, with the env opt-out, or without a data key, and never asks anyone to log in", async () => {
    const tmpDir = makeTempDir("qw-version-notice-");
    const localVersion = MCP_CONTRACT.interfaceVersion;
    const newer = "99.0.0";
    const seq = { n: 0 };
    const keyedRuntime = (endpoint, notices, env = {}) =>
      createLocalRuntime({
        dbPath: ":memory:",
        playbooksDir: join(tmpDir, "playbooks"),
        providersConfigPath: writeLoopbackDataKeyConfig(tmpDir),
        env,
        byokFetchImpl: endpoint.fetchImpl,
        allowLoopbackByokBaseUrl: true,
        onUpdateNotice: (n) => notices.push(n),
        now: () => new Date("2026-12-12T12:00:00.000Z"),
      });
    const ask = { host: "acme.example", questions: ["traffic.visits"] };

    try {
      // 1. Newer: the first response only carries the version in a quote error envelope, the second
      //    in its header and envelope; exactly one notice is raised and the data still flows.
      const newerNotices = [];
      const newerEndpoint = fakeDataEndpoint((callNo) =>
        callNo === 1 ? { envelope: newer } : { header: "99.1.0", envelope: "99.1.0" },
      );
      const rtNewer = keyedRuntime(newerEndpoint, newerNotices);
      try {
        const quote = await callExpectError(rtNewer.dispatch, "query_site_data", ask, "QUOTE_CHANGED", seq);
        assert.equal(quote.data.new_credits, 5);
        assert.equal(newerNotices.length, 1);

        const answered = await callChecked(
          rtNewer.dispatch,
          "query_site_data",
          { ...ask, max_credits: 5 },
          seq,
        );
        assert.equal(answered.status, "done");
        assert.equal(answered.results[0].status, "ok");
        assert.equal(newerNotices.length, 1, "at most one notice per process");

        const [notice] = newerNotices;
        assert.equal(notice.localVersion, localVersion);
        assert.equal(notice.latestVersion, newer);
        assert.equal(notice.updateAvailable, true);
        assert.equal(notice.source, "remote_mcp");
        assert.ok(notice.message.includes(`v${newer}`));
        assert.ok(notice.message.includes(`v${localVersion}`));
        assert.ok(notice.message.includes(`${UPDATE_CHECK_DISABLE_ENV}=1`));
        assert.doesNotMatch(notice.message, /\blog\s*in\b|\blogin\b|\bsign\s*in\b|\baccount\b|\btoken\b/i);
        assert.equal(rtNewer.versionNotifier.hasNotified(), true);
        assert.deepEqual(rtNewer.versionNotifier.getLastNotice(), notice);

        // The data key only called the hosted query_site_data tool, at the configured endpoint.
        assert.deepEqual(
          newerEndpoint.calls.map((c) => [c.method, c.tool, c.args.max_credits]),
          [
            ["tools/call", "query_site_data", 0],
            ["tools/call", "query_site_data", 5],
          ],
        );
        for (const call of newerEndpoint.calls) {
          assert.equal(call.url, LOOPBACK_DATA_URL);
          assert.equal(call.authorization, `Bearer ${FAKE_DATA_KEY}`);
        }
      } finally {
        rtNewer.close();
      }

      // 2. The same version, an older one, and an unparseable one stay silent.
      const quietNotices = [];
      const quietVersions = [localVersion, "1.0.0", "latest"];
      const quietEndpoint = fakeDataEndpoint((callNo) => {
        const version = quietVersions[callNo - 1];
        return { header: version, envelope: version };
      });
      const rtQuiet = keyedRuntime(quietEndpoint, quietNotices);
      try {
        for (let i = 0; i < quietVersions.length; i += 1) {
          const out = await callChecked(rtQuiet.dispatch, "query_site_data", { ...ask, max_credits: 5 }, seq);
          assert.equal(out.status, "done");
        }
        assert.equal(quietEndpoint.calls.length, quietVersions.length);
        assert.equal(quietNotices.length, 0);
        assert.equal(rtQuiet.versionNotifier.hasNotified(), false);
        assert.equal(rtQuiet.versionNotifier.getLastNotice(), null);
      } finally {
        rtQuiet.close();
      }

      // 3. The env opt-out silences a newer version without blocking the data request.
      const optOutNotices = [];
      const optOutEndpoint = fakeDataEndpoint(() => ({ header: newer, envelope: newer }));
      const rtOptOut = keyedRuntime(optOutEndpoint, optOutNotices, { [UPDATE_CHECK_DISABLE_ENV]: "1" });
      try {
        const out = await callChecked(rtOptOut.dispatch, "query_site_data", { ...ask, max_credits: 5 }, seq);
        assert.equal(out.status, "done");
        assert.equal(optOutEndpoint.calls.length, 1);
        assert.equal(optOutNotices.length, 0);
        assert.equal(rtOptOut.versionNotifier.hasNotified(), false);
      } finally {
        rtOptOut.close();
      }

      // 4. Without a data key nothing is sent anywhere, so there is no version to compare.
      const keylessNotices = [];
      const keylessEndpoint = fakeDataEndpoint(() => ({ header: newer, envelope: newer }));
      const rtKeyless = createLocalRuntime({
        dbPath: ":memory:",
        playbooksDir: join(tmpDir, "playbooks"),
        providersConfigPath: join(tmpDir, "no-providers.json"),
        env: {},
        byokFetchImpl: keylessEndpoint.fetchImpl,
        allowLoopbackByokBaseUrl: true,
        onUpdateNotice: (n) => keylessNotices.push(n),
      });
      try {
        const err = await callExpectError(rtKeyless.dispatch, "query_site_data", ask, "SERVICE_UNAVAILABLE", seq);
        assert.doesNotMatch(err.message, /\blog\s*in\b|\blogin\b|\bsign\s*in\b/i);
        assert.equal(keylessEndpoint.calls.length, 0);
        assert.equal(keylessNotices.length, 0);
        assert.equal(rtKeyless.versionNotifier.hasNotified(), false);
      } finally {
        rtKeyless.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Local pagination, symlink dedup, search guidance, and edge cases", () => {
  it("paginates local playbooks with equal timestamps and mixed ISO timezones in UTC order without drops, duplicates, loops, or notices", async () => {
    const tmpDir = makeTempDir("qw-private-pb-regress-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    for (const item of [
      { id: "tz-newer", title: "Offset Newer Playbook", ts: "2026-12-12T12:30:00+02:00" },
      { id: "tz-older", title: "Offset Older Playbook", ts: "2026-12-12T04:30:00.500-05:00" },
      { id: "equal-9", title: "Equal Time Nine", ts: "2026-12-12T10:00:00.000Z" },
      { id: "equal-5", title: "Equal Time Five", ts: "2026-12-12T10:00:00Z" },
      { id: "equal-2", title: "Equal Time Two", ts: "2026-12-12T10:00:00+00:00" },
    ]) {
      writeFileSync(
        join(playbooksDir, `${item.id}.md`),
        `---
private_playbook_id: local_pb_${item.id}
title: "${item.title}"
summary: "Summary for ${item.title}."
tags: ["tz"]
base_version: 1
archived: false
updated_at: "${item.ts}"
---

Body for ${item.title}.
`,
        "utf8",
      );
    }

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      now: () => new Date("2026-12-12T11:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      const seen = [];
      const cursors = [];
      let cursor = undefined;
      for (let i = 0; i < 6; i += 1) {
        const res = await callChecked(
          rt.dispatch,
          "get_my_playbooks",
          { limit: 2, ...(cursor ? { cursor } : {}) },
          seq,
        );
        assert.equal(res.storage, "local");
        assert.equal(res.notices, undefined);
        assert.equal(res.next, undefined);
        seen.push(...res.playbooks);
        if (!res.next_cursor) break;
        assert.equal(cursors.includes(res.next_cursor), false, "cursor must advance");
        cursors.push(res.next_cursor);
        cursor = res.next_cursor;
      }
      // Newest first in UTC; equal instants written in different ISO forms keep a stable id order.
      assert.deepEqual(
        seen.map((p) => p.private_playbook_id),
        [
          "local_pb_tz-newer",
          "local_pb_equal-2",
          "local_pb_equal-5",
          "local_pb_equal-9",
          "local_pb_tz-older",
        ],
      );
      assert.equal(cursors.length, 2);
      assert.equal(seen[0].updated_at, "2026-12-12T10:30:00.000Z");
      assert.deepEqual(
        seen.slice(1, 4).map((p) => p.updated_at),
        ["2026-12-12T10:00:00.000Z", "2026-12-12T10:00:00.000Z", "2026-12-12T10:00:00.000Z"],
      );
      assert.equal(seen[4].updated_at, "2026-12-12T09:30:00.500Z");

      // A page that fits everything returns the same order and no cursor.
      const onePage = await callChecked(rt.dispatch, "get_my_playbooks", { limit: 10 }, seq);
      assert.deepEqual(
        onePage.playbooks.map((p) => p.private_playbook_id),
        seen.map((p) => p.private_playbook_id),
      );
      assert.equal(onePage.next_cursor, null);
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
      now: () => new Date("2026-12-12T10:10:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      const listed = await callChecked(rt.dispatch, "get_my_playbooks", {}, seq);
      assert.deepEqual(
        listed.playbooks.map((p) => p.private_playbook_id).sort(),
        ["local_pb_aaa-copy", "local_pb_seo-guide"],
      );

      // The symlink is skipped, so its basename is simply not a playbook in this folder.
      const shadow = await callExpectError(
        rt.dispatch,
        "get_playbook",
        { playbook_id: "a-symlink-shadow" },
        "PLAYBOOK_NOT_FOUND",
        seq,
      );
      assert.deepEqual(shadow.data, { playbook_id: "a-symlink-shadow" });
      assert.equal(shadow.next, undefined);
      const canonical = await callChecked(rt.dispatch, "get_playbook", { playbook_id: "seo-guide" }, seq);
      assert.equal(canonical.source, "local");
      assert.equal(canonical.playbook.title, "Canonical SEO Guide");

      const updated = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_seo-guide",
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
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

  it("answers search_playbooks and get_playbook from the local folder with self-hosted guidance, local hints only, and cloud-only summary and catalog modes", async () => {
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
      now: () => new Date("2026-12-12T10:10:00.000Z"),
    });
    const seq = { n: 0 };
    const expectedGuidance = `This self-hosted server reads only your own YAML or Markdown playbooks from ${rt.config.playbooksDir} (set QUIETWINNERS_PLAYBOOKS_DIR to use another folder). The official playbook library with monthly stats and examples is part of the Quiet Winners cloud version.`;

    try {
      // List mode searches the local folder and points at the local result.
      const listed = await callChecked(rt.dispatch, "search_playbooks", { query: "SEO" }, seq);
      assert.equal(listed.source, "local");
      assert.deepEqual(listed.playbooks.map((p) => p.playbook_id), ["local-seo"]);
      assert.equal(listed.local_guidance, expectedGuidance);
      assert.deepEqual(listed.next.map((s) => s.hint), ["READ_PLAYBOOK"]);
      assert.deepEqual(listed.next[0].args, { playbook_id: "local-seo" });

      // include_private returns the same file as a private playbook with an inspect hint.
      const withPrivate = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "SEO", include_private: true },
        seq,
      );
      assert.equal(withPrivate.source, "local");
      assert.deepEqual(withPrivate.private_playbooks.map((p) => p.private_playbook_id), ["local_pb_local-seo"]);
      assert.equal(withPrivate.local_guidance, expectedGuidance);
      assert.ok(withPrivate.next.some((s) => s.hint === "INSPECT_PRIVATE_PLAYBOOKS"));

      // No results, no hints.
      const empty = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "nothing-matches-this-query" },
        seq,
      );
      assert.equal(empty.total, 0);
      assert.deepEqual(empty.playbooks, []);
      assert.equal(empty.next, undefined);
      assert.equal(empty.local_guidance, expectedGuidance);

      // Tag summaries and the official catalog belong to the cloud version: empty, no hints.
      const summary = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { mode: "summary", tag: "programmatic_seo" },
        seq,
      );
      assert.equal(summary.mode, "summary");
      assert.equal(summary.total, 0);
      assert.deepEqual(summary.playbooks, []);
      assert.equal(summary.summary_page, null);
      assert.equal(summary.next, undefined);
      assert.match(summary.local_guidance, /part of the Quiet Winners cloud version/);

      const catalog = await callChecked(rt.dispatch, "search_playbooks", { mode: "catalog" }, seq);
      assert.equal(catalog.mode, "catalog");
      assert.equal(catalog.total, 0);
      assert.deepEqual(catalog.playbooks, []);
      assert.deepEqual(catalog.catalog, { groups: [] });
      assert.equal(catalog.next, undefined);
      assert.match(catalog.local_guidance, /part of the Quiet Winners cloud version/);

      for (const res of [listed, withPrivate, empty, summary, catalog]) {
        assert.equal(res.notices, undefined);
        assert.doesNotMatch(JSON.stringify(res), /CONNECT_ACCOUNT/);
      }

      // get_playbook reads only the local folder, for single and batch calls.
      const missing = await callExpectError(
        rt.dispatch,
        "get_playbook",
        { playbook_id: "pb_official_sample" },
        "PLAYBOOK_NOT_FOUND",
        seq,
      );
      assert.deepEqual(missing.data, { playbook_id: "pb_official_sample" });
      assert.ok(missing.message.includes(rt.config.playbooksDir));
      assert.match(missing.message, /Official Quiet Winners playbooks are part of the cloud version/);
      assert.equal(missing.next, undefined);

      const mixed = await callChecked(
        rt.dispatch,
        "get_playbook",
        { playbook_ids: ["local-seo", "pb_official_sample"] },
        seq,
      );
      assert.equal(mixed.source, "local");
      assert.deepEqual(mixed.playbooks.map((p) => p.playbook.playbook_id), ["local-seo"]);
      assert.deepEqual(mixed.not_found_ids, ["pb_official_sample"]);

      const noneFound = await callExpectError(
        rt.dispatch,
        "get_playbook",
        { playbook_ids: ["pb_official_a", "pb_official_b"] },
        "PLAYBOOK_NOT_FOUND",
        seq,
      );
      assert.deepEqual(noneFound.data, { playbook_id: "pb_official_a" });
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("refuses update_watchlist as a cloud-only tool, and handles manual disk edit rollback and strict semver", async () => {
    const tmpDir = makeTempDir("qw-private-pb-edges-");
    const playbooksDir = join(tmpDir, "playbooks");
    let tick = 0;
    const baseMs = Date.parse("2026-12-12T11:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };

    try {
      const watchErr = await callExpectError(
        rt.dispatch,
        "update_watchlist",
        { action: "upsert", site: "stopguard.example" },
        "WATCHES_NOT_AVAILABLE",
        seq,
      );
      assert.equal(
        watchErr.message,
        "update_watchlist is part of the Quiet Winners cloud version and is not available on a self-hosted server.",
      );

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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: created.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Second AI overwrite",
          patch: { set_notes: "Second AI overwrite." },
        },
        seq,
      );
      assert.equal(aiOverwrite.base_version, 2);

      const rolledBack = await callChecked(
        rt.dispatch,
        "update_my_playbook",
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
        rt.dispatch("update_my_playbook", {
          action: "evolve",
          private_playbook_id: guardPb.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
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
        rt.dispatch("update_my_playbook", {
          action: "evolve",
          private_playbook_id: guardPb.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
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

    // The safety cap is a constant; the folder itself may hold more files (see the 1,000+ files test).
    assert.equal(PRIVATE_PLAYBOOK_SAFETY_CAP, 1000);

    // Local list cursors stay short, advance, and reject oversized or tampered values.
    const boundedRt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    try {
      const firstPage = await callChecked(boundedRt.dispatch, "get_my_playbooks", { limit: 1 }, seq);
      assert.equal(firstPage.storage, "local");
      assert.equal(firstPage.playbooks.length, 1);
      assert.equal(firstPage.notices, undefined);
      assert.ok(firstPage.next_cursor && firstPage.next_cursor.length <= 512);

      const secondPage = await callChecked(
        boundedRt.dispatch,
        "get_my_playbooks",
        { limit: 1, cursor: firstPage.next_cursor },
        seq,
      );
      assert.equal(secondPage.playbooks.length, 1);
      assert.notEqual(
        secondPage.playbooks[0].private_playbook_id,
        firstPage.playbooks[0].private_playbook_id,
      );

      for (const badCursor of ["c".repeat(600), "not-a-local-cursor"]) {
        const err = await callExpectError(
          boundedRt.dispatch,
          "get_my_playbooks",
          { limit: 1, cursor: badCursor },
          "INVALID_ARGUMENTS",
          seq,
        );
        assert.ok(err.data.fields.some((f) => f.path === "cursor"));
      }
    } finally {
      boundedRt.close();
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_obsidian-growth",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Add refined takeaway while keeping custom frontmatter",
          patch: {
            append_why_it_works: ["AI refined mechanism takeaway [source](R1)."],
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
      assert.ok(diskAfterEvolve.includes("AI refined mechanism takeaway [source](R1)."));

      const revJson = JSON.parse(
        readFileSync(join(playbooksDir, ".revisions", "local_pb_obsidian-growth.json"), "utf8"),
      );
      const rev1 = revJson.revisions.find((r) => r.version === 1);
      assert.ok(rev1 && typeof rev1.raw_text === "string");
      assert.equal(rev1.raw_text, originalRaw);

      const rolled = await callChecked(
        rt.dispatch,
        "update_my_playbook",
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_structured-obsidian",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Add extra point before hand edit",
          patch: { append_why_it_works: ["Second mechanism bullet [source](R1)."] },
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
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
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
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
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
          rt.dispatch("update_my_playbook", {
            action: "evolve",
            private_playbook_id: "local_pb_structured-obsidian",
            base_version: 4,
            evolution_action: "REFINE",
            change_type: "addition",
            change_reason: "Should refuse overwriting hand-edited body",
            patch: { append_why_it_works: ["Should not wipe Obsidian note [source](R1)."] },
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
    - Works well [source](R1)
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
          rt.dispatch("update_my_playbook", {
            action: "evolve",
            private_playbook_id: "local_pb_hand-yaml",
            base_version: 1,
            evolution_action: "REINFORCE",
            change_type: "addition",
            change_reason: "Must not silently mutate testing or drop string steps",
            patch: { append_why_it_works: ["Extra [source](R1)"] },
          }),
        (err) => err?.code === "PLAYBOOK_VALIDATION_FAILED",
      );
      await assert.rejects(
        () =>
          rt.dispatch("update_my_playbook", {
            action: "evolve",
            private_playbook_id: "local_pb_broken-syntax",
            base_version: 1,
            evolution_action: "REINFORCE",
            change_type: "addition",
            change_reason: "Must not overwrite unparseable YAML",
            patch: { append_why_it_works: ["Extra [source](R1)"] },
          }),
        (err) => err?.code === "PLAYBOOK_VALIDATION_FAILED",
      );

      // Archive-only preserves every comment, custom key, invalid status, and string step verbatim.
      const archived = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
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

      // Restore and a rollback to the hand-written text keep every detail intact. Archiving and restoring
      // took no revision of their own, so the hand-written text is the one revision, now numbered 3.
      const restored = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
          private_playbook_id: "local_pb_hand-yaml",
          base_version: 2,
          archived: false,
        },
        seq,
      );
      assert.equal(restored.base_version, 3);
      const handRevisions = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_hand-yaml", include_revisions: true },
        seq,
      );
      assert.deepEqual(handRevisions.playbook.revisions.map((r) => [r.version, r.source]), [[3, "local_file"]]);
      const rolled = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "rollback",
          private_playbook_id: "local_pb_hand-yaml",
          base_version: 3,
          rollback_to_version: 3,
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
        "    - Works cleanly [source](R1)",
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
      now: () => new Date("2026-12-13T04:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // Evolving tricky-comments.yaml must not splice indented content lines above content:.
      const evolved = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_tricky-comments",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Add extra point",
          patch: { append_why_it_works: ["Second bullet [source](R1)"] },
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
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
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
      "    - Works cleanly with BOM prefix [source](R1).",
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
      `\uFEFF---\n${bomFrontmatter}\n---\n\n# BOM Structured Card\n\nClean BOM summary.\n\n> **Tags:** programmatic_seo | **Status:** draft | **Evidence:** L4\n\n## Why it works\n\nWorks cleanly with BOM prefix [source](R1).\n`,
      "utf8",
    );

    const flowYamlPath = join(playbooksDir, "flow-root.yaml");
    writeFileSync(
      flowYamlPath,
      '{ private_playbook_id: "local_pb_flow-root", title: "Flow Root Card", summary: "Flow summary", custom_tags: ["seo"], custom_owner: "Eve", base_version: 1, archived: false, content: { entry_kind: "tactic", knowledge_status: "draft", evidence_level: "L4", tags: ["programmatic_seo"], why_it_works: ["Flow works [source](R1)"], sources: [{ ref: "R1", title: "Flow Ref", author: "Eve", publisher: "Blog", url: "https://example.com/flow", evidence_level: "L4", origin: "author_claim", published_at: "2026-12-01", verified_at: "2026-12-13" }], history: [{ at: "2026-12-13", action: "NEW", summary: "Init" }] } }\n',
      "utf8",
    );

    const trailingJsonPath = join(playbooksDir, "trailing-json.yaml");
    writeFileSync(
      trailingJsonPath,
      '{\n  "private_playbook_id": "local_pb_trailing-json",\n  "title": "Trailing Comma JSON",\n  "summary": "Trailing comma summary",\n  "custom_tags": ["seo",],\n  "base_version": 1,\n  "archived": false,\n  "content": {\n    "entry_kind": "tactic",\n    "knowledge_status": "draft",\n    "evidence_level": "L4",\n    "tags": ["programmatic_seo",],\n    "why_it_works": ["Trailing comma works [source](R1)",],\n    "sources": [{\n      "ref": "R1",\n      "title": "JSON Ref",\n      "author": "Bob",\n      "publisher": "Blog",\n      "url": "https://example.com/json",\n      "evidence_level": "L4",\n      "origin": "author_claim",\n      "published_at": "2026-12-01",\n      "verified_at": "2026-12-13",\n    },],\n    "history": [{ "at": "2026-12-13", "action": "NEW", "summary": "Init", },],\n  },\n}\n',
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
        "      - Indented root works [source](R1)",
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
          "update_my_playbook",
          { action: "archive", change_reason: "Archive in a test", private_playbook_id: id, base_version: 1, archived: true },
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
          "update_my_playbook",
          { action: "archive", change_reason: "Archive in a test", private_playbook_id: id, base_version: 2, archived: false },
          seq,
        );
        assert.equal(restored.base_version, 3);
        assert.equal(restored.archived, false);
        // Each format keeps the latest reason in its header: the restore note replaces the archive note.
        assert.match(readFileSync(filePath, "utf8"), /restore_note/, id);
        assert.doesNotMatch(readFileSync(filePath, "utf8"), /archive_note/, id);

        // Archiving and restoring took no revision of their own: the text is the one revision, numbered 3.
        const rolled = await callChecked(
          rt.dispatch,
          "update_my_playbook",
          { action: "rollback", private_playbook_id: id, base_version: 3, rollback_to_version: 3 },
          seq,
        );
        assert.equal(rolled.base_version, 4);
        assert.match(readFileSync(filePath, "utf8"), /restore_note/, id);
        assert.doesNotMatch(readFileSync(filePath, "utf8"), /archive_note/, id);
        const afterRollback = await callChecked(
          rt.dispatch,
          "get_my_playbooks",
          { private_playbook_id: id },
          seq,
        );
        assert.equal(afterRollback.playbook.title, expectedTitle);
        assert.ok(afterRollback.playbook.content.why_it_works[0].includes("[source](R1)"));

        if (id === "local_pb_bom-card") {
          const disk = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
          assert.equal((disk.match(/^---$/gm) ?? []).length, 2, "BOM .md must keep exactly one frontmatter block");
        }
      }

      // Evolving flow-root and indented-doc preserves their custom top-level keys cleanly.
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_flow-root",
          base_version: 4,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Confirm custom key survives flow evolve",
          patch: { append_why_it_works: ["Confirmed flow [source](R1)"] },
        },
        seq,
      );
      assert.ok(readFileSync(flowYamlPath, "utf8").includes("custom_owner: Eve"));

      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_indented-doc",
          base_version: 4,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Confirm custom key survives indented evolve",
          patch: { append_why_it_works: ["Confirmed indented [source](R1)"] },
        },
        seq,
      );
      assert.ok(readFileSync(indentedYamlPath, "utf8").includes("custom_note: keep me"));

      // Archiving an unparseable YAML file must fail with YAML_PARSE_ERROR instead of returning archived: true.
      const brokenArchiveErr = await callExpectError(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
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
            ...makeDraftContent("Mechanism line\u2028with line separator [source](R1)."),
            how_to: {
              prerequisites: "Source PDF",
              steps: [
                {
                  title: "Step 1",
                  detail: "Paste excerpt\u2028and paragraph\u2029separator cleanly [source](R1).",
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
        "Paste excerpt\u2028and paragraph\u2029separator cleanly [source](R1).",
      );

      const evolved = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Add second bullet with separator",
          patch: { append_why_it_works: ["Second\u2029bullet [source](R1)."] },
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
        ...(overrides.whyItWorks ?? ["  why_it_works:", "    - Valid point [source](R1)"]),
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
        whyItWorks: ["  why_it_works:", "    - Valid point [source](R1)", "    - { nested_map: value }"],
        howTo: [
          "  how_to:",
          "    steps:",
          "      - title: Step 1",
          "        detail: Execute cleanly [source](R1)",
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
          "update_my_playbook",
          {
            action: "evolve",
            private_playbook_id: badId,
            base_version: 1,
            evolution_action: "REINFORCE",
            change_type: "addition",
            change_reason: "Should block silent loss",
            patch: { append_why_it_works: ["More [source](R1)"] },
          },
          "PLAYBOOK_VALIDATION_FAILED",
          seq,
        );
      }

      // Obsidian card has ZERO audit issues and preserves all Obsidian/uppercase/quoted properties across evolve & archive.
      assert.deepEqual(issuesFor("local_pb_obsidian-props"), []);
      const evolvedObsidian = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_obsidian-props",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Add extra insight while keeping Obsidian properties",
          patch: { append_why_it_works: ["Obsidian-safe evolution [source](R1)"] },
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
          content: makeDraftContent("Initial mechanism insight [source](R1)."),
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Evolve after Obsidian frontmatter edit",
          patch: { append_why_it_works: ["Confirmed mechanism [source](R1)."] },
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 2,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Evolve untouched older-renderer .md",
          patch: { append_why_it_works: ["Upgraded cleanly [source](R1)."] },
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 3,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Attempt evolve without reconciling hand edits",
          patch: { append_why_it_works: ["Should block [source](R1)."] },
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
          "update_my_playbook",
          {
            action: "evolve",
            private_playbook_id: id,
            base_version: 3,
            evolution_action: "REFINE",
            change_type: "addition",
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 3,
          evolution_action: "REFINE",
          change_type: "addition",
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
        "update_my_playbook",
        {
          action: "archive",
          change_reason: "Archive in a test",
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
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: id, base_version: 3, archived: true },
        seq,
      );
      const restoredHand = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: id, base_version: archivedHand.base_version, archived: false },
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: restoredHand.base_version,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Fold personal field notes into structured content.notes",
          reconcile_markdown_sha256: diskBodySha,
          patch: {
            append_why_it_works: ["Confirmed post-reconciliation [source](R1)."],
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
        "update_my_playbook",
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
        "    - Works with ellipsis in notes [source](R1)",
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
      "    - Lowers CAC through referral loop [source](R1)",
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
        "    - Works [source](R1)",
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
      now: () => new Date("2026-12-13T06:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      // 1a. Loose ellipsis archive stays parseable.
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: "local_pb_loose-ellipsis", base_version: 1, archived: true },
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
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: "local_pb_struct-ellipsis", base_version: 1, archived: true },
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
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: "local_pb_struct-ellipsis", base_version: 2, archived: false },
        seq,
      );
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_struct-ellipsis",
          base_version: 3,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Verify trailing custom key and U+2028 custom list survive",
          patch: { append_why_it_works: ["Confirmed [source](R1)"] },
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
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: "local_pb_leading-blanks-archive", base_version: 1, archived: true },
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_dash-summary",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Evolve dash-summary card cleanly",
          patch: { append_why_it_works: ["Confirmed referral lift [source](R1)"] },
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
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: "local_pb_dash-summary", base_version: 2, archived: true },
        seq,
      );
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: "local_pb_dash-summary", base_version: arch1.base_version, archived: false },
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_numeric-optionals",
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Must block silent deletion of numeric optional fields",
          patch: { append_why_it_works: ["More [source](R1)"] },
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
        "  why_it_works: Single concise mechanism statement [source](R1)",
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
        "    - Works in 2024 [source](R1)",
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_obsidian-benign",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Evolve benign scalar YAML",
          patch: { append_why_it_works: ["Second bullet [source](R1)"] },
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "local_pb_numeric-tags",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Keep numeric tag cleanly",
          patch: { append_why_it_works: ["Still works [source](R1)"] },
        },
        seq,
      );
      assert.deepEqual(evolvedNumTags.custom_tags, ["2024", "seo"]);

      // 3. Emoji title/summary/tag/quote measured by Unicode code points must create, audit, and evolve losslessly,
      // and loose .md with emoji body + non-string tag objects must neither split surrogate pairs nor stringify "[object Object]".
      const emojiTitle = "\u{1F680}".repeat(150);
      const emojiQuote = "\u{1F680}".repeat(390);
      const emojiDraft = makeDraftContent("Emoji length test.");
      emojiDraft.why_it_works_quotes = [{ ref: "R1", text: emojiQuote }];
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
        emojiDetail.playbook.content.why_it_works_quotes[0].text,
        emojiQuote,
        "390-emoji quote must not be truncated by UTF-16 code units",
      );
      const auditEmoji = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "audit" }, seq);
      assert.deepEqual(
        auditEmoji.audit.issues.filter((i) => i.playbook_id === emojiCreated.private_playbook_id),
        [],
      );
      await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: emojiCreated.private_playbook_id,
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Evolve emoji-titled card cleanly",
          patch: { append_why_it_works: ["Confirmed emoji code points."] },
        },
        seq,
      );
      const emojiAfterEvolve = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: emojiCreated.private_playbook_id },
        seq,
      );
      assert.equal(emojiAfterEvolve.playbook.content.why_it_works_quotes[0].text, emojiQuote);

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
      const looseNotes = looseEmojiDetail.playbook.content.notes ?? "";
      assert.equal(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(looseNotes),
        false,
        "Loose .md notes must not contain lone UTF-16 surrogates",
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
          content: makeDraftContent("Core point [source](R1)."),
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
          "update_my_playbook",
          { action: "archive", change_reason: "Archive in a test", private_playbook_id: cycleId, base_version: curVer, archived: true },
          seq,
        );
        const u = await callChecked(
          rt.dispatch,
          "update_my_playbook",
          { action: "archive", change_reason: "Archive in a test", private_playbook_id: cycleId, base_version: a.base_version, archived: false },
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: cycleId,
          base_version: curVer,
          evolution_action: "REFINE",
          change_type: "addition",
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
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: createdDraft.private_playbook_id,
          base_version: 1,
          evolution_action: "REFINE",
          change_type: "addition",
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
            },
            append_why_it_works: [
              "Moderate both inputs and outputs so abusive generations cannot trigger card-network fines.",
            ],
            set_why_it_works_quotes: [
              { ref: "R1", text: "Blocked all disallowed test prompts before live billing." },
            ],
            set_prerequisites: "Synchronous pre-check hook on every public generation endpoint.",
            append_steps: [
              {
                title: "Add input and output classifier middleware",
                detail: "Block disallowed prompts before generation and scan rendered outputs before delivery.",
                caution: "Checking only inputs misses rephrasing that produces disallowed output.",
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
          my_notes: {
            first_test: {
              experiment: "Run 50 red-team test prompts against staging before enabling live billing.",
              pass_signal: "All disallowed test prompts blocked with under 200ms added latency.",
              kill_criteria: "Pause public signups if any red-team prompt bypasses output screening.",
            },
            append_runs: [
              {
                date: "2026-12-13",
                outcome: "positive",
                summary: "Staging red-team suite blocked 50/50 disallowed prompts with 140ms median latency.",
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
    };
    const withDoc = (text) => {
      const base = makeActiveContent({
        why_it_works: [text],
        why_it_works_quotes: [
          { ref: "R2", text: "Trials end automatically unless the customer adds a payment method." },
        ],
      });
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
        { action: "create", title: "Broken reference", content: makeActiveContent({ why_it_works: ["Cites a missing source [link](R9)."] }), validate_only: true },
        "PLAYBOOK_VALIDATION_FAILED",
        seq,
      );

      // 5. A dry run of an evolve keeps the file and the version as they were.
      const before = readFileSync(join(playbooksDir, saved.location), "utf8");
      const evolveChecked = await callChecked(
        rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: saved.private_playbook_id,
          base_version: saved.base_version,
          evolution_action: "REFINE",
          change_type: "addition",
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
        "update_my_playbook",
        { action: "archive", change_reason: "Archive in a test", private_playbook_id: saved.private_playbook_id, base_version: saved.base_version, archived: true, validate_only: true },
        "INVALID_ARGUMENTS",
        seq,
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Version labels on self-hosted private playbooks", () => {
  function labelRuntime(prefix) {
    const tmpDir = makeTempDir(prefix);
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });
    let tick = 0;
    const baseMs = Date.parse("2026-12-19T08:00:00.000Z");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      now: () => new Date(baseMs + ++tick * 1000),
    });
    const seq = { n: 0 };
    const toolFor = (args) => (args?.action === "create" || args?.action === "note" ? "save_my_playbook" : "update_my_playbook");
    return {
      tmpDir,
      playbooksDir,
      rt,
      save: (args) => callChecked(rt.dispatch, toolFor(args), args, seq),
      read: (tool, args) => callChecked(rt.dispatch, tool, args, seq),
      refuse: (args) => callExpectError(rt.dispatch, toolFor(args), args, "INVALID_ARGUMENTS", seq),
      headerLabel: (fileName) => /^version_label: (.*)$/m.exec(readFileSync(join(playbooksDir, fileName), "utf8"))?.[1] ?? null,
    };
  }

  it("moves the label by change type through create, evolve, archive, restore, rollback and check, and stores it in the file and its revisions", async () => {
    const t = labelRuntime("qw-private-pb-labels-");
    try {
      const created = await t.save({
        action: "create",
        title: "Label Ladder Calculator",
        summary: "Ship one focused calculator per high-intent query.",
        content: makeActiveContent(),
      });
      assert.deepEqual([created.base_version, created.version_label], [1, "1.0"]);
      assert.equal(t.headerLabel(created.location), '"1.0"', "written quoted so YAML keeps it a string");
      const id = created.private_playbook_id;
      const evolve = (base_version, change_type, note) =>
        t.save({
          action: "evolve",
          private_playbook_id: id,
          base_version,
          evolution_action: "REFINE",
          change_type,
          change_reason: `A ${change_type} change`,
          patch: { set_notes: note },
        });

      const added = await evolve(1, "addition", "A second run doubled sign-ups.");
      assert.deepEqual([added.base_version, added.version_label], [2, "1.1"]);
      const corrected = await evolve(2, "correction", "The first step no longer holds.");
      assert.deepEqual([corrected.base_version, corrected.version_label], [3, "2.0"]);
      const reworded = await evolve(3, "wording", "The first step no longer holds as written.");
      assert.deepEqual([reworded.base_version, reworded.version_label], [4, "2.0"]);

      const archived = await t.save({ action: "archive", private_playbook_id: id, base_version: 4, archived: true, change_reason: "Paused for now" });
      assert.deepEqual([archived.base_version, archived.version_label], [5, "2.0"]);
      assert.equal(t.headerLabel(created.location), '"2.0"');
      const restored = await t.save({ action: "archive", private_playbook_id: id, base_version: 5, archived: false, change_reason: "Back in use" });
      assert.deepEqual([restored.base_version, restored.version_label], [6, "2.0"]);
      // Archiving and restoring took no rollback slot: version 4's revision now carries the restored file.
      const afterRestore = await t.read("get_my_playbooks", { private_playbook_id: id, include_revisions: true });
      assert.deepEqual(afterRestore.playbook.revisions.map((rev) => rev.version), [6, 3, 2, 1]);

      // Back to a version of the same major number: a minor step, and the restored file carries the new label.
      const sameMajor = await t.save({ action: "rollback", private_playbook_id: id, base_version: 6, rollback_to_version: 3 });
      assert.deepEqual([sameMajor.base_version, sameMajor.version_label, sameMajor.rolled_back_from_version], [7, "2.1", 3]);
      assert.equal(t.headerLabel(created.location), '"2.1"');

      // Back across major numbers: a major step, so the label never moves backwards.
      const rescoped = await evolve(7, "scope", "Only for sites that already have search demand.");
      assert.deepEqual([rescoped.base_version, rescoped.version_label], [8, "3.0"]);
      const crossMajor = await t.save({ action: "rollback", private_playbook_id: id, base_version: 8, rollback_to_version: 2 });
      assert.deepEqual([crossMajor.base_version, crossMajor.version_label], [9, "4.0"]);
      const header = readFileSync(join(t.playbooksDir, created.location), "utf8").split("\ncontent:")[0];
      assert.equal(header.match(/^version_label:/gm)?.length, 1, "rewrites keep a single label line");

      const checked = await t.save({
        action: "evolve",
        private_playbook_id: id,
        base_version: 9,
        evolution_action: "CHECK",
        change_reason: "Compared with the other entries",
        patch: { mark_official_checked: true },
      });
      assert.deepEqual([checked.base_version, checked.version_label], [10, "4.0"], "a check keeps the label");

      const detail = await t.read("get_my_playbooks", { private_playbook_id: id, include_revisions: true });
      assert.equal(detail.playbook.version_label, "4.0");
      assert.equal(detail.playbook.content.notes, "A second run doubled sign-ups.", "the rollback restored version 2");
      // Bookkeeping writes re-stamp the current revision and keep its label, change type, source and time.
      assert.deepEqual(
        detail.playbook.revisions.map((rev) => [rev.version, rev.version_label, rev.change_type]),
        [
          [10, "4.0", "correction"],
          [8, "3.0", "scope"],
          [7, "2.1", "addition"],
          [6, "2.0", "wording"],
          [3, "2.0", "correction"],
        ],
      );
      const rewordedRev = detail.playbook.revisions.find((rev) => rev.version === 6);
      assert.equal(rewordedRev.created_at, reworded.updated_at, "the reworded text keeps the time it was written");
      assert.equal(rewordedRev.source, "ai_via_mcp");
      const stored = JSON.parse(readFileSync(join(t.playbooksDir, ".revisions", `${id}.json`), "utf8"));
      assert.deepEqual(
        stored.revisions.map((rev) => [rev.version, rev.versionLabel, rev.changeType]),
        [
          [3, "2.0", "correction"],
          [6, "2.0", "wording"],
          [7, "2.1", "addition"],
          [8, "3.0", "scope"],
          [10, "4.0", "correction"],
        ],
      );

      // Every read shows the same label.
      const listed = await t.read("get_my_playbooks", {});
      assert.equal(listed.playbooks.find((p) => p.private_playbook_id === id).version_label, "4.0");
      const privateHits = await t.read("search_playbooks", { query: "Label Ladder", include_private: true });
      assert.equal(privateHits.private_playbooks.find((p) => p.private_playbook_id === id).version_label, "4.0");
      const fileRows = await t.read("search_playbooks", { query: "Label Ladder" });
      assert.deepEqual(fileRows.playbooks.map((p) => p.version_label), ["4.0"]);
      const fileRead = await t.read("get_playbook", { playbook_id: fileRows.playbooks[0].playbook_id });
      assert.equal(fileRead.playbook.version_label, "4.0");
      const batchRead = await t.read("get_playbook", { playbook_ids: [fileRows.playbooks[0].playbook_id] });
      assert.equal(batchRead.playbooks[0].playbook.version_label, "4.0");

      // A fork starts its own count at 1.0 and keeps its change type with its first revision.
      const forked = await t.save({
        action: "fork",
        source_playbook_id: fileRows.playbooks[0].playbook_id,
        change_type: "scope",
        change_reason: "Narrow it to marketplaces",
        title: "Label Ladder for Marketplaces",
        patch: { set_notes: "Marketplace angle." },
        allow_duplicate: true,
      });
      assert.equal(forked.version_label, "1.0");
      const forkDetail = await t.read("get_my_playbooks", { private_playbook_id: forked.private_playbook_id, include_revisions: true });
      assert.deepEqual(forkDetail.playbook.revisions.map((rev) => [rev.version, rev.version_label, rev.change_type]), [[1, "1.0", "scope"]]);

      // A dry run reports nothing new and writes nothing; the label moves only on the real save.
      const before = readFileSync(join(t.playbooksDir, created.location), "utf8");
      await t.save({
        action: "evolve",
        private_playbook_id: id,
        base_version: 10,
        evolution_action: "REINFORCE",
        change_type: "addition",
        change_reason: "Check before saving",
        patch: { set_notes: "Dry run note." },
        validate_only: true,
      });
      assert.equal(readFileSync(join(t.playbooksDir, created.location), "utf8"), before);
    } finally {
      t.rt.close();
      rmSync(t.tmpDir, { recursive: true, force: true });
    }
  });

  it("requires change_type for content edits and forks, refuses it where the action sets the label itself, and writes nothing when refused", async () => {
    const t = labelRuntime("qw-private-pb-change-type-");
    try {
      const created = await t.save({
        action: "create",
        title: "Change Type Gate",
        summary: "Ship one focused calculator per high-intent query.",
        content: makeActiveContent(),
      });
      const id = created.private_playbook_id;
      const sourceId = created.location.replace(/\.yaml$/, "");
      const tree = snapshotTree(t.playbooksDir);
      const refusedAt = async (args, path, pattern) => {
        const error = await t.refuse(args);
        const field = error.data.fields.find((f) => f.path === path);
        assert.ok(field, `expected a problem at ${path}: ${JSON.stringify(error.data.fields)}`);
        if (pattern) assert.match(field.problem, pattern);
        return error;
      };
      const edit = {
        action: "evolve",
        private_playbook_id: id,
        base_version: 1,
        change_reason: "Tighten the first step",
        patch: { set_notes: "Tighter." },
      };

      for (const evolution_action of ["REINFORCE", "REFINE", "CONFLICT", "SUPERSEDE"]) {
        await refusedAt({ ...edit, evolution_action }, "change_type", /required when an evolve changes content: wording/);
      }
      await refusedAt({ ...edit, evolution_action: "REFINE", validate_only: true }, "change_type", /required/);
      await refusedAt({ ...edit, evolution_action: "REFINE", change_type: "major" }, "change_type");
      await refusedAt(
        { ...edit, evolution_action: "CHECK", change_type: "wording", patch: { mark_official_checked: true } },
        "change_type",
        /not used with CHECK/,
      );
      await refusedAt({ ...edit, evolution_action: "CHECK" }, "evolution_action", /patch\.set_notes/);
      await refusedAt(
        { ...edit, evolution_action: "CHECK", patch: { mark_official_checked: true }, summary: "A new summary in a check." },
        "evolution_action",
        /summary/,
      );
      await refusedAt(
        { action: "create", title: "Typed Create", content: makeActiveContent(), change_type: "addition" },
        "change_type",
        /update_my_playbook/,
      );
      await refusedAt(
        { action: "archive", private_playbook_id: id, base_version: 1, archived: true, change_reason: "Paused", change_type: "wording" },
        "change_type",
        /not used with archive/,
      );
      await refusedAt(
        { action: "rollback", private_playbook_id: id, base_version: 1, rollback_to_version: 1, change_type: "addition" },
        "change_type",
        /not used with rollback/,
      );
      await refusedAt(
        { action: "fork", source_playbook_id: sourceId, patch: { set_notes: "Mine." }, allow_duplicate: true },
        "change_type",
        /required with a fork/,
      );
      // A fork without changes is refused for that; no type is asked for.
      const plainFork = await t.refuse({ action: "fork", source_playbook_id: sourceId });
      assert.deepEqual(plainFork.data.fields.map((f) => f.path), ["patch"]);
      assert.deepEqual(snapshotTree(t.playbooksDir), tree, "refused saves write nothing");
    } finally {
      t.rt.close();
      rmSync(t.tmpDir, { recursive: true, force: true });
    }
  });

  it("labels files and revisions written before labels were stored by their version count, stores that label on the next write, and keeps hand-edited Markdown bodies on header-only writes", async () => {
    const t = labelRuntime("qw-private-pb-legacy-labels-");
    const stripLabel = (text) => text.replace(/^version_label: .*\n/m, "");
    try {
      // An entry saved three times before labels existed: no label in its header or its revisions.
      const created = await t.save({
        action: "create",
        title: "Legacy Ladder",
        summary: "Ship one focused calculator per high-intent query.",
        content: makeActiveContent(),
      });
      const id = created.private_playbook_id;
      for (const base_version of [1, 2]) {
        await t.save({
          action: "evolve",
          private_playbook_id: id,
          base_version,
          evolution_action: "REFINE",
          change_type: "correction",
          change_reason: `Edit ${base_version}`,
          patch: { set_notes: `Edit ${base_version}.` },
        });
      }
      const yamlPath = join(t.playbooksDir, created.location);
      writeFileSync(yamlPath, stripLabel(readFileSync(yamlPath, "utf8")), "utf8");
      const revPath = join(t.playbooksDir, ".revisions", `${id}.json`);
      const revStore = JSON.parse(readFileSync(revPath, "utf8"));
      for (const rev of revStore.revisions) {
        delete rev.versionLabel;
        delete rev.changeType;
        rev.raw_text = stripLabel(rev.raw_text);
      }
      writeFileSync(revPath, `${JSON.stringify(revStore, null, 2)}\n`, "utf8");

      const legacy = await t.read("get_my_playbooks", { private_playbook_id: id, include_revisions: true });
      assert.equal(legacy.playbook.version_label, "1.2", "three content versions: 1.0, 1.1, 1.2");
      assert.deepEqual(
        legacy.playbook.revisions.map((rev) => [rev.version, rev.version_label, rev.change_type]),
        [
          [3, "1.2", null],
          [2, "1.1", null],
          [1, "1.0", null],
        ],
      );

      // Archiving keeps the label and writes it down, so the extra integer version does not shift it.
      const archived = await t.save({ action: "archive", private_playbook_id: id, base_version: 3, archived: true, change_reason: "Paused" });
      assert.deepEqual([archived.base_version, archived.version_label], [4, "1.2"]);
      assert.equal(t.headerLabel(created.location), '"1.2"');
      const restored = await t.save({ action: "archive", private_playbook_id: id, base_version: 4, archived: false, change_reason: "Back" });
      assert.deepEqual([restored.base_version, restored.version_label], [5, "1.2"]);
      const rolled = await t.save({ action: "rollback", private_playbook_id: id, base_version: 5, rollback_to_version: 2 });
      assert.deepEqual([rolled.base_version, rolled.version_label], [6, "1.3"], "back to legacy 1.1 from 1.2 is a minor step");

      // A hand-written Markdown file from before labels: header-only writes add the label and keep the body.
      const exported = await t.rt.ports.privatePlaybooks.exportLocalPlaybook(id, "md");
      const handBody = "# Legacy Markdown\n\nMy own notes, written by hand.\n";
      const frontmatter = stripLabel(exported.content.split("\n---\n")[0])
        .replace(id, "local_pb_legacy-markdown")
        .replace(/^base_version: \d+$/m, "base_version: 2");
      const mdPath = join(t.playbooksDir, "legacy-markdown.md");
      writeFileSync(mdPath, `${frontmatter}\n---\n\n${handBody}`, "utf8");
      const mdListed = await t.read("get_my_playbooks", { include_archived: true });
      assert.equal(mdListed.playbooks.find((p) => p.private_playbook_id === "local_pb_legacy-markdown").version_label, "1.1");
      const mdArchived = await t.save({
        action: "archive",
        private_playbook_id: "local_pb_legacy-markdown",
        base_version: 2,
        archived: true,
        change_reason: "Paused",
      });
      assert.deepEqual([mdArchived.base_version, mdArchived.version_label], [3, "1.1"]);
      const mdDisk = readFileSync(mdPath, "utf8");
      assert.ok(mdDisk.endsWith(`\n---\n\n${handBody}`), "the hand-written body is untouched");
      assert.match(mdDisk.split("\n---\n")[0], /^version_label: "1\.1"$/m);
      assert.equal(mdDisk.match(/^version_label:/gm)?.length, 1);

      // A label written by hand is read as it is; one that is not a label falls back to the version count.
      const handLabel = readFileSync(yamlPath, "utf8").replace(/^version_label: .*$/m, 'version_label: "07.2"');
      writeFileSync(yamlPath, handLabel, "utf8");
      assert.equal((await t.read("get_my_playbooks", { private_playbook_id: id })).playbook.version_label, "7.2");
      writeFileSync(yamlPath, handLabel.replace('version_label: "07.2"', "version_label: v7"), "utf8");
      assert.equal((await t.read("get_my_playbooks", { private_playbook_id: id })).playbook.version_label, "1.5");
    } finally {
      t.rt.close();
      rmSync(t.tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps archive, restore and check writes out of the rollback window and keeps the latest archive or restore reason in the header", async () => {
    const t = labelRuntime("qw-private-pb-bookkeeping-");
    try {
      const created = await t.save({
        action: "create",
        title: "Bookkeeping Window",
        summary: "Ship one focused calculator per high-intent query.",
        content: makeActiveContent(),
      });
      const id = created.private_playbook_id;
      const file = join(t.playbooksDir, created.location);
      for (let base_version = 1; base_version < 5; base_version += 1) {
        await t.save({
          action: "evolve",
          private_playbook_id: id,
          base_version,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: `Edit ${base_version}`,
          patch: { set_notes: `Edit ${base_version}.` },
        });
      }
      const revisionsOf = async () =>
        (await t.read("get_my_playbooks", { private_playbook_id: id, include_revisions: true })).playbook.revisions.map((rev) => rev.version);
      assert.deepEqual(await revisionsOf(), [5, 4, 3, 2, 1]);

      const archived = await t.save({ action: "archive", private_playbook_id: id, base_version: 5, archived: true, change_reason: "Paused for the launch" });
      assert.equal(archived.archive_note, "Paused for the launch");
      assert.match(readFileSync(file, "utf8"), /^archive_note: "Paused for the launch"$/m);
      const restored = await t.save({ action: "archive", private_playbook_id: id, base_version: 6, archived: false, change_reason: "Launch is over" });
      assert.equal(restored.archive_note, null);
      let disk = readFileSync(file, "utf8");
      assert.match(disk, /^restore_note: "Launch is over"$/m, "restoring keeps its reason");
      assert.doesNotMatch(disk, /archive_note/);
      const checked = await t.save({
        action: "evolve",
        private_playbook_id: id,
        base_version: 7,
        evolution_action: "CHECK",
        change_reason: "Compared with the other entries",
        patch: { mark_official_checked: true },
      });
      assert.equal(checked.version_label, "1.4");
      // Three bookkeeping writes later the oldest content version is still there to roll back to.
      assert.deepEqual(await revisionsOf(), [8, 4, 3, 2, 1]);
      disk = readFileSync(file, "utf8");
      assert.match(disk, /^restore_note: "?Launch is over"?$/m, "a check keeps the latest reason");

      const rolled = await t.save({ action: "rollback", private_playbook_id: id, base_version: 8, rollback_to_version: 1 });
      assert.deepEqual([rolled.base_version, rolled.version_label], [9, "1.5"]);
      disk = readFileSync(file, "utf8");
      assert.doesNotMatch(disk, /^notes:/m, "version 1 had no notes");
      assert.match(disk, /^restore_note: "?Launch is over"?$/m, "a rollback keeps the latest reason");

      // Archiving again replaces the restore reason with the new archive reason.
      await t.save({ action: "archive", private_playbook_id: id, base_version: 9, archived: true, change_reason: "Superseded by a new test" });
      disk = readFileSync(file, "utf8");
      assert.match(disk, /^archive_note: "?Superseded by a new test"?$/m);
      assert.doesNotMatch(disk, /restore_note/);

      // Archiving and restoring through an evolve keep their reason the same way.
      await t.save({ action: "archive", private_playbook_id: id, base_version: 10, archived: false, change_reason: "Back again" });
      await t.save({
        action: "evolve",
        private_playbook_id: id,
        base_version: 11,
        evolution_action: "REFINE",
        change_type: "wording",
        change_reason: "Retire it after the rewrite",
        archived: true,
        patch: { set_notes: "Retired." },
      });
      disk = readFileSync(file, "utf8");
      assert.match(disk, /^archive_note: "?Retire it after the rewrite"?$/m);
      assert.doesNotMatch(disk, /restore_note/);
    } finally {
      t.rt.close();
      rmSync(t.tmpDir, { recursive: true, force: true });
    }
  });

  it("drops a stale archive reason and merge target when a rollback restores text that was saved while archived", async () => {
    const t = labelRuntime("qw-private-pb-stale-note-");
    try {
      const created = await t.save({
        action: "create",
        title: "Stale Note Card",
        summary: "Ship one focused calculator per high-intent query.",
        content: makeActiveContent(),
      });
      const id = created.private_playbook_id;
      const file = join(t.playbooksDir, created.location);
      const revPath = join(t.playbooksDir, ".revisions", `${id}.json`);
      await t.save({
        action: "archive",
        private_playbook_id: id,
        base_version: 1,
        archived: true,
        change_reason: "Covered by the official playbook",
        merged_into_playbook_id: "pb_official_calculators",
      });
      // Earlier versions of this store kept a revision for each archive; put one back as they left it.
      const archivedRevision = JSON.parse(readFileSync(revPath, "utf8")).revisions.at(-1);
      assert.match(archivedRevision.raw_text, /archive_note:/);
      assert.match(archivedRevision.raw_text, /merged_into:/);
      await t.save({ action: "archive", private_playbook_id: id, base_version: 2, archived: false, change_reason: "The official one was withdrawn" });
      const store = JSON.parse(readFileSync(revPath, "utf8"));
      store.revisions = [archivedRevision, ...store.revisions].sort((a, b) => a.version - b.version);
      writeFileSync(revPath, `${JSON.stringify(store, null, 2)}\n`, "utf8");

      const rolled = await t.save({ action: "rollback", private_playbook_id: id, base_version: 3, rollback_to_version: 2 });
      assert.equal(rolled.archived, false);
      assert.equal(rolled.archive_note, null);
      assert.equal(rolled.merged_into, null);
      const disk = readFileSync(file, "utf8");
      assert.match(disk, /^archived: false$/m);
      assert.doesNotMatch(disk, /archive_note|merged_into/);
      assert.match(disk, /^restore_note: "?The official one was withdrawn"?$/m);
      const listed = await t.read("get_my_playbooks", {});
      const row = listed.playbooks.find((p) => p.private_playbook_id === id);
      assert.deepEqual([row.archived, row.archive_note, row.merged_into], [false, null, null]);

      // A note left in the header of an entry that is not archived is not reported as its archive reason.
      writeFileSync(file, readFileSync(file, "utf8").replace(/^restore_note: .*$/m, 'archive_note: "Left over"\nmerged_into: "pb_old"'), "utf8");
      const read = await t.read("get_my_playbooks", { private_playbook_id: id });
      assert.deepEqual([read.playbook.archive_note, read.playbook.merged_into], [null, null]);
    } finally {
      t.rt.close();
      rmSync(t.tmpDir, { recursive: true, force: true });
    }
  });

  it("records a check on a hand-edited Markdown file without touching its body or asking to reconcile it", async () => {
    const t = labelRuntime("qw-private-pb-check-md-");
    try {
      const created = await t.save({
        action: "create",
        title: "Hand Edited Check",
        summary: "Ship one focused calculator per high-intent query.",
        content: makeActiveContent(),
      });
      const exported = await t.rt.ports.privatePlaybooks.exportLocalPlaybook(created.private_playbook_id, "md");
      const mdPath = join(t.playbooksDir, "my-check-notes.md");
      const handBody = "# Hand Edited Check\n\nMy own words about this tactic, kept as I wrote them.\n";
      const frontmatter = exported.content.split("\n---\n")[0].replace(created.private_playbook_id, "local_pb_my-check-notes");
      writeFileSync(mdPath, `${frontmatter}\n---\n\n${handBody}`, "utf8");
      const id = "local_pb_my-check-notes";

      const checked = await t.save({
        action: "evolve",
        private_playbook_id: id,
        base_version: 1,
        evolution_action: "CHECK",
        change_reason: "Compared with the other entries",
        patch: { mark_official_checked: true },
      });
      assert.deepEqual([checked.base_version, checked.version_label], [2, "1.0"]);
      const disk = readFileSync(mdPath, "utf8");
      assert.ok(disk.endsWith(`\n---\n\n${handBody}`), "the hand-edited body is untouched");
      assert.match(disk.split("\n---\n")[0], /action: CHECK/);
      const detail = await t.read("get_my_playbooks", { private_playbook_id: id, include_revisions: true });
      assert.deepEqual(detail.playbook.revisions.map((rev) => [rev.version, rev.source]), [[2, "local_file"]]);
      assert.equal(detail.playbook.body_markdown.trim(), handBody.trim());

      // An edit that would render the body again still asks to reconcile the hand-written text first.
      const refused = await callExpectError(
        t.rt.dispatch,
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: id,
          base_version: 2,
          evolution_action: "REFINE",
          change_type: "addition",
          change_reason: "Add a note",
          patch: { set_notes: "A note." },
        },
        "PLAYBOOK_VALIDATION_FAILED",
        { n: 1000 },
      );
      assert.ok(refused.data.issues.some((issue) => issue.code === "HAND_EDITED_MARKDOWN_CONFLICT"));

      // A loose note without a structured header keeps its text too; the check only adds the header.
      const notePath = join(t.playbooksDir, "loose-idea.md");
      const noteText = "# Loose idea\n\nTry a pricing page FAQ before the signup form.\n";
      writeFileSync(notePath, noteText, "utf8");
      const noteChecked = await t.save({
        action: "evolve",
        private_playbook_id: "local_pb_loose-idea",
        base_version: 1,
        evolution_action: "CHECK",
        change_reason: "Compared with the other entries",
        patch: { mark_official_checked: true },
      });
      assert.equal(noteChecked.base_version, 2);
      const noteDisk = readFileSync(notePath, "utf8");
      assert.ok(noteDisk.startsWith("---\n"), "the check wrote a header");
      assert.ok(noteDisk.endsWith(`\n---\n\n${noteText}`), "the note's text is untouched");
      const noteRead = await t.read("get_my_playbooks", { private_playbook_id: "local_pb_loose-idea" });
      assert.equal(noteRead.playbook.body_markdown.trim(), noteText.trim());
    } finally {
      t.rt.close();
      rmSync(t.tmpDir, { recursive: true, force: true });
    }
  });

  it("raises the label of an entry re-imported under the same import key as an addition", async () => {
    const t = labelRuntime("qw-private-pb-reimport-");
    try {
      const store = t.rt.ports.privatePlaybooks;
      const input = (summary) => ({
        title: "Imported Ladder",
        customTags: [],
        summary,
        content: makeActiveContent(),
        importKey: "import-ladder",
        source: "import",
        nowIso: "2026-12-19T09:00:00.000Z",
      });
      const first = await store.createPrivatePlaybook(input("First import of the ladder."));
      assert.equal(first.ok, true);
      assert.equal(first.playbook.versionLabel, "1.0");
      const second = await store.createPrivatePlaybook(input("Second import of the ladder."));
      assert.equal(second.ok, true);
      assert.equal(second.playbook.privatePlaybookId, first.playbook.privatePlaybookId);
      assert.deepEqual([second.playbook.baseVersion, second.playbook.versionLabel], [2, "1.1"]);
      const typed = await store.createPrivatePlaybook({ ...input("Third import, reworded."), changeType: "wording" });
      assert.deepEqual([typed.playbook.baseVersion, typed.playbook.versionLabel], [3, "1.1"]);
    } finally {
      t.rt.close();
      rmSync(t.tmpDir, { recursive: true, force: true });
    }
  });
});
