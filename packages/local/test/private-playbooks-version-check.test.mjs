// Tests for local Markdown private playbooks, hybrid prefix routing, partial watch stop notices,
// and non-blocking contract version update notices.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { handleMcpMessage, MCP_CONTRACT, validateToolResult } from "@quietwinners/core";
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

describe("Local Markdown private playbooks CRUD, optimistic locks, 5-revision rollback, and archive", () => {
  it("supports create, frontmatter round-trip, metadata-only list, optimistic lock conflicts, 5-revision retention, rollback, archive, and 16 KB byte limit", async () => {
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
      // 1. Create a local playbook with YAML-sensitive characters in title/summary/tags.
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: 'Programmatic SEO: "Free" Calculators [2026]',
          tags: ["SEO", "free-tools", "b2b:growth"],
          summary: 'Build fast single-purpose tools: capture "high-intent" searchers.',
          body_markdown: "# Calculator Playbook\n\nSecretBodyTokenV1: ship one focused formula per page.",
        },
        seq,
      );
      assert.equal(created.storage, "local");
      assert.equal(created.created, true);
      assert.match(created.private_playbook_id, /^local_pb_programmatic-seo-free-calculators-2026$/);
      assert.equal(created.base_version, 1);
      assert.equal(created.archived, false);
      assert.equal(created.location, "programmatic-seo-free-calculators-2026.md");
      assert.equal(created.rolled_back_from_version, null);

      const pbId = created.private_playbook_id;

      // Verify frontmatter file exists and carries stable private_playbook_id.
      const rawFile = readFileSync(join(playbooksDir, created.location), "utf8");
      assert.match(rawFile, /^---\nprivate_playbook_id: local_pb_programmatic-seo-free-calculators-2026\n/);

      // 2. List returns metadata only (no body_markdown) and filters strictly on metadata.
      const listed = await callChecked(rt.dispatch, "get_my_playbooks", {}, seq);
      assert.equal(listed.storage, "local");
      assert.equal(listed.playbook, null);
      assert.equal(listed.playbooks.length, 1);
      assert.equal(listed.playbooks[0].private_playbook_id, pbId);
      assert.equal(listed.playbooks[0].title, 'Programmatic SEO: "Free" Calculators [2026]');
      assert.deepEqual(listed.playbooks[0].tags, ["SEO", "free-tools", "b2b:growth"]);
      assert.equal("body_markdown" in listed.playbooks[0], false);

      // Query matching a body-only token must NOT match in metadata-only list or search_playbooks(include_private).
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
        { tags: ["seo", "B2B:GROWTH"] },
        seq,
      );
      assert.equal(tagFiltered.playbooks.length, 1);

      const searchPrivate = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "calculators", include_private: true },
        seq,
      );
      assert.equal(searchPrivate.private_playbooks.length, 1);
      assert.equal(searchPrivate.private_playbooks[0].private_playbook_id, pbId);
      assert.equal(searchPrivate.private_playbooks[0].storage, "local");
      assert.equal("body_markdown" in searchPrivate.private_playbooks[0], false);

      const searchBodyLeak = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "SecretBodyTokenV1", include_private: true },
        seq,
      );
      assert.equal(searchBodyLeak.private_playbooks.length, 0);

      // 3. Read full body + revisions via get_my_playbooks(private_playbook_id).
      const fetched1 = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: pbId, include_revisions: true },
        seq,
      );
      assert.equal(fetched1.playbook.private_playbook_id, pbId);
      assert.match(fetched1.playbook.body_markdown, /SecretBodyTokenV1/);
      assert.equal(fetched1.playbook.revisions.length, 1);
      assert.equal(fetched1.playbook.revisions[0].version, 1);

      // 4. Stale base_version triggers PRIVATE_PLAYBOOK_VERSION_CONFLICT.
      const v2 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: pbId,
          base_version: 1,
          body_markdown: "# Calculator Playbook\n\nVersion 2 body content.",
        },
        seq,
      );
      assert.equal(v2.base_version, 2);

      const conflict = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: pbId,
          base_version: 1,
          body_markdown: "# Stale overwrite attempt",
        },
        "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
        seq,
      );
      assert.equal(conflict.data.expected_version, 1);
      assert.equal(conflict.data.current_version, 2);
      assert.ok(conflict.next.some((step) => step.hint === "INSPECT_PRIVATE_PLAYBOOKS"));

      // 5. Retain only the 5 most recent revisions (push to v6 -> v1 pruned, v2..v6 retained).
      for (let current = 2; current < 6; current += 1) {
        const res = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          {
            private_playbook_id: pbId,
            base_version: current,
            body_markdown: `# Calculator Playbook\n\nVersion ${current + 1} body content.`,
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

      // Attempting rollback to pruned v1 returns PRIVATE_PLAYBOOK_REVISION_NOT_FOUND.
      const revMissing = await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: pbId,
          base_version: 6,
          rollback_to_version: 1,
        },
        "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND",
        seq,
      );
      assert.equal(revMissing.data.requested_version, 1);
      assert.deepEqual(revMissing.data.available_versions, [6, 5, 4, 3, 2]);

      // Rollback to v2 succeeds, bumps base_version to 7, and restores v2 body.
      const rolled = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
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
      assert.match(afterRollback.playbook.body_markdown, /Version 2 body content/);
      assert.deepEqual(
        afterRollback.playbook.revisions.map((r) => r.version),
        [7, 6, 5, 4, 3],
      );

      // 6. Soft-archive and restore.
      const archived = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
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
      assert.equal(
        (await callChecked(rt.dispatch, "search_playbooks", { include_private: true }, seq)).private_playbooks.length,
        0,
      );

      // Editing while archived is rejected until restored.
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: pbId,
          base_version: 8,
          title: "Cannot edit archived",
        },
        "INVALID_ARGUMENTS",
        seq,
      );

      const restored = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: pbId,
          base_version: 8,
          archived: false,
        },
        seq,
      );
      assert.equal(restored.archived, false);
      assert.equal(restored.base_version, 9);

      // 7. 16 KB UTF-8 body size limit enforced (including multi-byte UTF-8 under 16,384 chars!).
      const multiByteOver16Kb = "€".repeat(6000); // 6,000 chars but 18,000 UTF-8 bytes
      assert.ok(multiByteOver16Kb.length < 16384);
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Oversized Multi-Byte",
          body_markdown: multiByteOver16Kb,
        },
        "INVALID_ARGUMENTS",
        seq,
      );

      // 8. Legacy hand-authored .md without private_playbook_id gets stable local_pb_ id and seeds v1 before first update.
      writeFileSync(
        join(playbooksDir, "legacy-notes.md"),
        `---
title: Legacy Growth Notes
growth_engine: seo
stages: [launched]
---

Original legacy paragraph body.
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
      assert.equal(legacyRead.playbook.revisions.length, 1);

      const legacyUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: "local_pb_legacy-notes",
          base_version: 1,
          body_markdown: "Updated legacy body.",
        },
        seq,
      );
      assert.equal(legacyUpdated.base_version, 2);

      // Rollback to v1 restores original legacy body.
      const legacyRollback = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: "local_pb_legacy-notes",
          base_version: 2,
          rollback_to_version: 1,
        },
        seq,
      );
      assert.equal(legacyRollback.base_version, 3);
      const legacyAfter = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_legacy-notes" },
        seq,
      );
      assert.match(legacyAfter.playbook.body_markdown, /Original legacy paragraph body/);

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
          title: "Imported Playbook",
          body_markdown: "First import version.",
          import_key: "source_key_1",
        },
        seq,
      );
      assert.equal(imp1.created, true);
      const imp2 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Imported Playbook Updated",
          body_markdown: "Second import version.",
          import_key: "source_key_1",
        },
        seq,
      );
      assert.equal(imp2.created, false);
      assert.equal(imp2.private_playbook_id, imp1.private_playbook_id);
      assert.equal(imp2.base_version, 2);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Hybrid mode private playbooks merging and strict ID-prefix routing", () => {
  it("merges lists across local and cloud with pagination, strips leaked bodies in search_playbooks, and strictly prevents cross-writes", async () => {
    const tmpDir = makeTempDir("qw-private-pb-hybrid-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    const remoteCalls = [];
    const cloudRecords = new Map([
      [
        "01950000-0000-7000-8000-000000000001",
        {
          private_playbook_id: "01950000-0000-7000-8000-000000000001",
          storage: "hosted",
          title: "Cloud SEO Playbook A",
          tags: ["seo", "cloud"],
          summary: "Hosted cloud playbook A summary.",
          body_markdown: "CONFIDENTIAL_CLOUD_BODY_A",
          base_version: 2,
          archived: false,
          import_key: null,
          location: null,
          updated_at: "2026-12-12T10:05:00.000Z",
        },
      ],
      [
        "01950000-0000-7000-8000-000000000002",
        {
          private_playbook_id: "01950000-0000-7000-8000-000000000002",
          storage: "hosted",
          title: "Cloud Referral Playbook B",
          tags: ["referral"],
          summary: "Hosted cloud playbook B summary.",
          body_markdown: "CONFIDENTIAL_CLOUD_BODY_B",
          base_version: 1,
          archived: false,
          import_key: null,
          location: null,
          updated_at: "2026-12-12T10:03:00.000Z",
        },
      ],
      [
        "01950000-0000-7000-8000-000000000003",
        {
          private_playbook_id: "01950000-0000-7000-8000-000000000003",
          storage: "hosted",
          title: "Cloud Content Playbook C",
          tags: ["seo"],
          summary: "Hosted cloud playbook C summary.",
          body_markdown: "CONFIDENTIAL_CLOUD_BODY_C",
          base_version: 1,
          archived: false,
          import_key: null,
          location: null,
          updated_at: "2026-12-12T10:01:00.000Z",
        },
      ],
    ]);

    // Seed two local Markdown playbooks interleaved by updated_at with the cloud ones.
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

    const mockFetch = async (_url, init) => {
      const rpc = JSON.parse(String(init?.body ?? "{}"));
      const name = rpc.params?.name;
      const args = rpc.params?.arguments ?? {};
      remoteCalls.push({ name, args });

      if (name === "get_my_playbooks") {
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
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  storage: "hosted",
                  playbooks: [{ ...rec, body_markdown: undefined }],
                  playbook: rec,
                  next_cursor: null,
                  versions: { registry: "1.5.0", interface: "1.5.0" },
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
        const slice = allCloud.slice(start, start + pageLimit).map(({ body_markdown: _b, ...meta }) => meta);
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
                limits: { max_playbooks: 12, active_playbooks: allCloud.length, max_body_bytes: 16384 },
                versions: { registry: "1.5.0", interface: "1.5.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (name === "save_my_playbook") {
        if (!args.private_playbook_id) {
          const newId = "01950000-0000-7000-8000-000000000099";
          const created = {
            private_playbook_id: newId,
            storage: "hosted",
            title: args.title,
            tags: args.tags ?? [],
            summary: args.summary ?? args.title,
            body_markdown: args.body_markdown,
            base_version: 1,
            archived: false,
            import_key: args.import_key ?? null,
            location: null,
            updated_at: "2026-12-12T10:10:00.000Z",
          };
          cloudRecords.set(newId, created);
          const { body_markdown: _b, ...out } = created;
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  ...out,
                  created: true,
                  rolled_back_from_version: null,
                  versions: { registry: "1.5.0", interface: "1.5.0" },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }

        const existing = cloudRecords.get(args.private_playbook_id);
        const updated = {
          ...existing,
          title: args.title ?? existing.title,
          base_version: existing.base_version + 1,
          updated_at: "2026-12-12T10:11:00.000Z",
        };
        cloudRecords.set(args.private_playbook_id, updated);
        const { body_markdown: _b, ...out } = updated;
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                ...out,
                created: false,
                rolled_back_from_version: args.rollback_to_version ?? null,
                versions: { registry: "1.5.0", interface: "1.5.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (name === "search_playbooks") {
        // Deliberately include an extra body_markdown field on remote response to verify sanitizer strips it.
        const remotePrivate = args.include_private
          ? [
              {
                private_playbook_id: "01950000-0000-7000-8000-000000000001",
                storage: "hosted",
                title: "Cloud SEO Playbook A",
                tags: ["seo", "cloud"],
                summary: "Hosted cloud playbook A summary.",
                body_markdown: "SHOULD_BE_STRIPPED",
                updated_at: "2026-12-12T10:05:00.000Z",
              },
            ]
          : undefined;
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                as_of_month: "2026-11",
                source: "hosted",
                playbooks: [
                  {
                    playbook_id: "pb_public_seo",
                    title: "Public SEO Playbook",
                    summary: "Public growth guide.",
                    requires_membership: false,
                  },
                ],
                ...(remotePrivate ? { private_playbooks: remotePrivate } : {}),
                versions: { registry: "1.5.0", interface: "1.5.0" },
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
      // 1. Paginated hybrid list merges all 3 cloud + 2 local playbooks in exact descending updated_at order.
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
        assert.equal(res.limits.max_playbooks, 12);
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
      assert.deepEqual(
        collected.map((p) => p.storage),
        ["hosted", "local", "hosted", "local", "hosted"],
      );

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

      // Update local_pb_ -> local disk only, ZERO remote calls!
      const localUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: "local_pb_local-one",
          base_version: 1,
          title: "Local SEO Playbook One (Edited)",
        },
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeLocalWrite, "local_pb_ write must never call remote");
      assert.equal(localUpdated.storage, "local");
      assert.equal(localUpdated.base_version, 2);

      // Update cloud UUID -> remote only, ZERO local files added or changed!
      const cloudUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: "01950000-0000-7000-8000-000000000001",
          base_version: 2,
          title: "Cloud SEO Playbook A (Edited)",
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
          private_playbook_id: "local_pb_local-one",
          storage: "hosted",
          base_version: 2,
          title: "Cross-write local to hosted",
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: "01950000-0000-7000-8000-000000000001",
          storage: "local",
          base_version: 3,
          title: "Cross-write hosted to local",
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      await callExpectError(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: " local_pb_local-one",
          base_version: 2,
          title: "Whitespace bypass attempt",
        },
        "INVALID_ARGUMENTS",
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeCross);

      // Explicit storage: "local" create in hybrid mode stays local; omitted storage creates in cloud.
      const createdLocal = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          storage: "local",
          title: "Pure Local Playbook",
          body_markdown: "Stays on disk only.",
        },
        seq,
      );
      assert.equal(remoteCalls.length, callsBeforeCross);
      assert.equal(createdLocal.storage, "local");
      assert.match(createdLocal.private_playbook_id, /^local_pb_/);

      const createdCloud = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Imported To Cloud",
          body_markdown: "Stored in hosted account.",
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
      // Verify remote request never received any local playbook body or metadata.
      const sentPayload = JSON.stringify(remoteCalls[remoteCalls.length - 1]);
      assert.ok(!sentPayload.includes("CONFIDENTIAL_LOCAL_BODY_ONE"));
      assert.ok(!sentPayload.includes("local_pb_local-one"));

      assert.equal(hybridSearch.source, "hosted");
      assert.equal(hybridSearch.playbooks.length, 1);
      assert.equal(hybridSearch.private_playbooks.length, 2);
      const hitIds = hybridSearch.private_playbooks.map((h) => h.private_playbook_id);
      assert.ok(hitIds.includes("01950000-0000-7000-8000-000000000001"));
      assert.ok(hitIds.includes("local_pb_local-one"));
      for (const hit of hybridSearch.private_playbooks) {
        assert.equal("body_markdown" in hit, false, "body_markdown must never appear in search_playbooks");
        assert.deepEqual(
          Object.keys(hit).sort(),
          ["private_playbook_id", "storage", "summary", "tags", "title", "updated_at"],
        );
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
      now: () => new Date("2026-12-12T08:00:00.000Z"),
    });
    const seq = { n: 0 };

    try {
      const proj = await callChecked(
        rt.dispatch,
        "save_my_project",
        { name: "Watch Notice Test" },
        seq,
      );

      // Watch has two items: one account-pinned (pricing) and one project-only (traffic.visits).
      await callChecked(
        rt.dispatch,
        "update_watchlist",
        {
          action: "upsert",
          site: "partial.example",
          link_project_ids: [proj.project_id],
          items: [
            { item_kind: "page_check", question: "pricing", frequency: "weekly", account_pinned: true },
            { item_kind: "question", question: "traffic.visits", frequency: "monthly", account_pinned: false },
          ],
        },
        seq,
      );

      // Unlinking last project with on_last_unlink: "stop" stops only the non-pinned item and keeps site active.
      const partial = await callChecked(
        rt.dispatch,
        "update_watchlist",
        {
          action: "upsert",
          site: "partial.example",
          unlink_project_ids: [proj.project_id],
          on_last_unlink: "stop",
        },
        seq,
      );
      assert.equal(partial.watch_status, "active");
      const pricingItem = partial.watch_items.find((i) => i.question === "pricing");
      const trafficItem = partial.watch_items.find((i) => i.question === "traffic.visits");
      assert.equal(pricingItem.status, "active");
      assert.equal(trafficItem.status, "stopped");
      assert.ok(
        Array.isArray(partial.notices) &&
          partial.notices.some((n) => n.code === "PARTIAL_ITEMS_STOPPED"),
        `Expected PARTIAL_ITEMS_STOPPED notice, got: ${JSON.stringify(partial.notices)}`,
      );
    } finally {
      rt.close();
    }
  });
});

describe("Non-blocking contract version update notice", () => {
  it("compares SemVer 2.0.0 cleanly and extracts versions from headers, envelope, and initialize responses", () => {
    assert.equal(compareSemver("1.6.0", "1.5.0"), 1);
    assert.equal(compareSemver("1.5.1", "1.5.0"), 1);
    assert.equal(compareSemver("1.5.0", "1.5.0"), 0);
    assert.equal(compareSemver("1.4.0", "1.5.0"), -1);
    assert.equal(compareSemver("1.5.0", "1.5.0-beta.1"), 1);
    assert.equal(compareSemver("not-a-semver", "1.5.0"), null);
    assert.equal(isNewerSemver("1.6.0", "1.5.0"), true);
    assert.equal(isNewerSemver("1.5.0", "1.5.0"), false);
    assert.equal(isNewerSemver("1.4.9", "1.5.0"), false);

    assert.equal(
      extractRemoteContractVersion({
        headers: new Headers({ "x-quietwinners-contract-version": "1.6.0" }),
      }),
      "1.6.0",
    );
    assert.equal(
      extractRemoteContractVersion({
        body: {
          jsonrpc: "2.0",
          id: 1,
          result: { serverInfo: { name: "quietwinners", version: "1.7.0" } },
        },
      }),
      "1.7.0",
    );
    assert.equal(
      extractRemoteContractVersion({
        body: {
          jsonrpc: "2.0",
          id: 1,
          result: {
            structuredContent: {
              versions: { interface: "1.6.2", registry: "1.6.2" },
            },
          },
        },
      }),
      "1.6.2",
    );
    assert.equal(isUpdateCheckDisabled({ [UPDATE_CHECK_DISABLE_ENV]: "1" }), true);
    assert.equal(isUpdateCheckDisabled({ [UPDATE_CHECK_DISABLE_ENV]: "true" }), true);
    assert.equal(isUpdateCheckDisabled({}), false);
  });

  it("emits a gentle one-time notice when remote /mcp advertises a newer contract version, stays silent on same/older, env opt-out, or pure local mode", async () => {
    // 1. Newer remote version via /mcp response emits strictly once across multiple calls.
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
                versions: { interface: "1.6.0", registry: "1.6.0" },
              },
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              "x-quietwinners-contract-version": "1.6.0",
            },
          },
        );
      },
    });
    try {
      await rtNewer.dispatch("get_account_credits", {});
      await rtNewer.dispatch("get_account_credits", {});
      assert.equal(callCount, 2);
      assert.equal(noticesNewer.length, 1, "Update notice must fire at most once per session");
      assert.equal(noticesNewer[0].updateAvailable, true);
      assert.equal(noticesNewer[0].localVersion, MCP_CONTRACT.interfaceVersion);
      assert.equal(noticesNewer[0].latestVersion, "1.6.0");
      assert.equal(noticesNewer[0].source, "remote_mcp");
      assert.match(noticesNewer[0].message, /1\.6\.0/);
      assert.match(noticesNewer[0].message, /QUIETWINNERS_NO_UPDATE_CHECK=1/);
    } finally {
      rtNewer.close();
    }

    // 2. Same or older remote version stays completely silent.
    const noticesSameOrOlder = [];
    const notifierSame = new ContractVersionNotifier({
      localVersion: "1.5.0",
      env: {},
      onNotice: (n) => noticesSameOrOlder.push(n),
    });
    assert.equal(notifierSame.observeRemoteVersion("1.5.0"), null);
    assert.equal(notifierSame.observeRemoteVersion("1.4.0"), null);
    assert.equal(noticesSameOrOlder.length, 0);

    // 3. Env opt-out suppresses notice completely.
    const noticesOptOut = [];
    const notifierOptOut = new ContractVersionNotifier({
      localVersion: "1.5.0",
      env: { [UPDATE_CHECK_DISABLE_ENV]: "1" },
      onNotice: (n) => noticesOptOut.push(n),
    });
    assert.equal(notifierOptOut.observeRemoteVersion("2.0.0"), null);
    assert.equal(noticesOptOut.length, 0);

    // 4. Pure local mode silently skips with zero network calls.
    const noticesLocal = [];
    const notifierLocal = new ContractVersionNotifier({
      localVersion: "1.5.0",
      env: {},
      onNotice: (n) => noticesLocal.push(n),
    });
    const skipped = await notifierLocal.checkWithProvider();
    assert.equal(skipped.source, "skipped");
    assert.equal(skipped.updateAvailable, false);
    assert.equal(noticesLocal.length, 0);

    // 5. Pluggable ReleaseVersionProvider works non-blockingly when configured and never throws on failure.
    const noticesProvider = [];
    const notifierProvider = new ContractVersionNotifier({
      localVersion: "1.5.0",
      env: {},
      provider: {
        id: "mock-registry",
        async fetchLatestVersion() {
          return "1.6.1";
        },
      },
      onNotice: (n) => noticesProvider.push(n),
    });
    const provRes = await notifierProvider.checkWithProvider();
    assert.equal(provRes.updateAvailable, true);
    assert.equal(provRes.source, "provider");
    assert.equal(provRes.latestVersion, "1.6.1");
    assert.equal(noticesProvider.length, 1);

    const failingProvider = new ContractVersionNotifier({
      localVersion: "1.5.0",
      env: {},
      provider: {
        id: "broken-registry",
        async fetchLatestVersion() {
          throw new Error("network down");
        },
      },
    });
    const failedRes = await failingProvider.checkWithProvider();
    assert.equal(failedRes.source, "skipped");
    assert.equal(failedRes.updateAvailable, false);

    // 6. probeRemoteContractVersion sends zero user data/domains and observes initialize serverInfo.version.
    const probeBodies = [];
    const probeNotices = [];
    const probeNotifier = new ContractVersionNotifier({
      localVersion: "1.5.0",
      env: {},
      onNotice: (n) => probeNotices.push(n),
    });
    const probeClient = new RemoteMcpClient({
      apiUrl: "https://mcp.quietwinners.test/mcp",
      token: "qwpat_probe_test",
      onRemoteContractVersion: (ver) => probeNotifier.observeRemoteVersion(ver),
      fetchImpl: async (_url, init) => {
        probeBodies.push(JSON.parse(String(init?.body ?? "{}")));
        return new Response(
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
        );
      },
    });
    const probed = await probeClient.probeRemoteContractVersion();
    assert.equal(probed, "1.8.0");
    assert.equal(probeBodies.length, 1);
    assert.equal(probeBodies[0].method, "initialize");
    assert.deepEqual(Object.keys(probeBodies[0].params).sort(), [
      "capabilities",
      "clientInfo",
      "protocolVersion",
    ]);
    assert.equal(probeNotices.length, 1);
    assert.equal(probeNotices[0].latestVersion, "1.8.0");
  });
});

describe("Hybrid pagination, local symlink dedup, search envelope merging, and edge cases", () => {
  it("paginates equal-timestamp id DESC cloud batches, malformed/duplicate remote items, and mixed ISO timezones without drops, dupes, or loops", async () => {
    const tmpDir = makeTempDir("qw-private-pb-regress-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

    // Local files with non-UTC offset and fractional timestamp.
    // 12:30:00+02:00 === 10:30:00.000Z (newer than 10:00:00Z cloud items)
    // 04:30:00-05:00 === 09:30:00.000Z (older than 10:00:00Z cloud items)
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

    // Cloud batches with equal timestamps ordered id DESC (uuid_9, uuid_5, uuid_2)
    // plus malformed entries and a duplicate entry to verify sanitizer skipping never loops.
    const batch0 = [
      { broken: true },
      {
        private_playbook_id: "01950000-0000-7000-8000-000000000009",
        storage: "hosted",
        title: "Cloud Equal 9",
        tags: ["eq"],
        summary: "Cloud equal ts 9.",
        base_version: 1,
        archived: false,
        updated_at: "2026-12-12T10:00:00.000Z",
      },
      {
        private_playbook_id: "01950000-0000-7000-8000-000000000009",
        storage: "hosted",
        title: "Cloud Equal 9 Duplicate",
        tags: ["eq"],
        summary: "Duplicate should be skipped.",
        base_version: 1,
        archived: false,
        updated_at: "2026-12-12T10:00:00.000Z",
      },
      {
        private_playbook_id: "01950000-0000-7000-8000-000000000005",
        storage: "hosted",
        title: "Cloud Equal 5",
        tags: ["eq"],
        summary: "Cloud equal ts 5.",
        base_version: 1,
        archived: false,
        updated_at: "2026-12-12T10:00:00Z",
      },
    ];
    const batch1 = [
      { not_valid: 123 },
      {
        private_playbook_id: "01950000-0000-7000-8000-000000000002",
        storage: "hosted",
        title: "Cloud Equal 2",
        tags: ["eq"],
        summary: "Cloud equal ts 2.",
        base_version: 1,
        archived: false,
        updated_at: "2026-12-12T10:00:00+00:00",
      },
      null,
    ];

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_regress_token",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        const args = rpc.params?.arguments ?? {};
        const isPage2 = args.cursor === "batch_1";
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
                versions: { registry: "1.5.0", interface: "1.5.0" },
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
      let pageCount = 0;
      while (pageCount < 10) {
        pageCount += 1;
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
      assert.ok(pageCount <= 4, `Pagination must terminate promptly, took ${pageCount} pages`);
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
      // Local timestamps are normalized to canonical UTC ISO strings.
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

    // 1. Lexicographically earlier in-directory symlink pointing at seo-guide.md must be ignored.
    symlinkSync(join(playbooksDir, "seo-guide.md"), join(playbooksDir, "a-symlink-shadow.md"));

    // 2. Lexicographically earlier copied regular file claiming the same frontmatter private_playbook_id.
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
      const ids = listed.playbooks.map((p) => p.private_playbook_id).sort();
      assert.deepEqual(ids, ["local_pb_aaa-copy", "local_pb_seo-guide"]);
      const canonical = listed.playbooks.find((p) => p.private_playbook_id === "local_pb_seo-guide");
      const copy = listed.playbooks.find((p) => p.private_playbook_id === "local_pb_aaa-copy");
      assert.equal(canonical.location, "seo-guide.md");
      assert.equal(copy.location, "aaa-copy.md");

      // In-directory symlink must also be ignored by get_playbook.
      await callExpectError(
        rt.dispatch,
        "get_playbook",
        { playbook_id: "a-symlink-shadow" },
        "SERVICE_UNAVAILABLE",
        seq,
      );

      // Updating local_pb_seo-guide writes to canonical seo-guide.md (never blocked by symlink or shadowed by copy).
      const updated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: "local_pb_seo-guide",
          base_version: 1,
          body_markdown: "Updated canonical SEO body.",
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
                as_of_month: "2026-11",
                source: "hosted",
                playbooks: [
                  {
                    playbook_id: "pb_public_seo",
                    title: "Public SEO",
                    summary: "Public SEO playbook.",
                    requires_membership: false,
                  },
                ],
                private_playbooks: [],
                notices: [
                  {
                    code: "CACHED_RESULT",
                    message: "Returned cached result.",
                  },
                ],
                next: [
                  {
                    hint: "READ_PLAYBOOK",
                    tool: "get_playbook",
                    message: "Call get_playbook to read the full guide.",
                    args: { playbook_id: "pb_public_seo" },
                  },
                ],
                versions: { registry: "1.5.0", interface: "1.5.0" },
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
      assert.ok(
        Array.isArray(res.notices) && res.notices.some((n) => n.code === "CACHED_RESULT"),
        `Expected remote CACHED_RESULT notice to survive, got: ${JSON.stringify(res.notices)}`,
      );
      const hints = (res.next ?? []).map((s) => s.hint);
      assert.ok(hints.includes("READ_PLAYBOOK"), `Expected READ_PLAYBOOK hint to survive, got: ${JSON.stringify(hints)}`);
      assert.ok(
        hints.includes("INSPECT_PRIVATE_PLAYBOOKS"),
        `Expected INSPECT_PRIVATE_PLAYBOOKS hint to be appended, got: ${JSON.stringify(hints)}`,
      );
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles watchlist stop notice suppression, manual disk edit rollback, import_key summary refresh, and strict semver", async () => {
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
      // 1. action: "stop" combined with unlink + on_last_unlink: "stop" never emits PARTIAL_ITEMS_STOPPED.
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
      assert.equal(
        (fullStop.notices ?? []).some((n) => n.code === "PARTIAL_ITEMS_STOPPED"),
        false,
        "Fully stopped watch must not emit PARTIAL_ITEMS_STOPPED",
      );

      // 2. Manual disk edit is snapshotted before AI update so rollback recovers manual edit.
      const created = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Manual Edit Playbook",
          summary: "Initial summary.",
          body_markdown: "Initial AI body.",
        },
        seq,
      );
      const filePath = join(playbooksDir, created.location);
      const beforeDiskEdit = readFileSync(filePath, "utf8");
      const editedRaw = beforeDiskEdit.replace("Initial AI body.", "Hand-edited on disk.");
      assert.notEqual(editedRaw, beforeDiskEdit);
      writeFileSync(filePath, editedRaw, "utf8");

      const aiOverwrite = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: created.private_playbook_id,
          base_version: 1,
          body_markdown: "Second AI overwrite.",
        },
        seq,
      );
      assert.equal(aiOverwrite.base_version, 2);

      const rolledBack = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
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
      assert.equal(afterRollback.playbook.body_markdown, "Hand-edited on disk.");

      // 3. Idempotent import_key without explicit summary refreshes derived summary from new body.
      const imp1 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Import Refresh",
          body_markdown: "Old first paragraph summary.",
          import_key: "refresh_key_1",
        },
        seq,
      );
      assert.equal(imp1.summary, "Old first paragraph summary.");

      const imp2 = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Import Refresh",
          body_markdown: "Fresh second paragraph summary.",
          import_key: "refresh_key_1",
        },
        seq,
      );
      assert.equal(imp2.created, false);
      assert.equal(imp2.summary, "Fresh second paragraph summary.");

      // 4. Strict semver rejects empty dot-segments in prerelease/build metadata.
      assert.equal(compareSemver("1.5.0-alpha..1", "1.5.0"), null);
      assert.equal(compareSemver("1.5.0-.alpha", "1.5.0"), null);
      assert.equal(compareSemver("1.5.0-alpha.", "1.5.0"), null);
      assert.equal(compareSemver("1.5.0+build..1", "1.5.0"), null);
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

    const localFiles = [
      { id: "local-a", title: "Local A", ts: "2026-12-12T10:04:00.000Z" },
      { id: "local-b", title: "Local B", ts: "2026-12-12T10:02:00.000Z" },
      { id: "local-c", title: "Local C", ts: "2026-12-12T10:00:00.000Z" },
    ];
    for (const item of localFiles) {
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
      {
        private_playbook_id: "01950000-0000-7000-8000-0000000000a1",
        storage: "hosted",
        title: "Cloud One",
        tags: ["seo"],
        summary: "Cloud one summary.",
        base_version: 1,
        archived: false,
        updated_at: "2026-12-12T10:05:00.000Z",
      },
      {
        private_playbook_id: "01950000-0000-7000-8000-0000000000a2",
        storage: "hosted",
        title: "Cloud Two",
        tags: ["seo"],
        summary: "Cloud two summary.",
        base_version: 1,
        archived: false,
        updated_at: "2026-12-12T10:01:00.000Z",
      },
    ];

    let mode = "ok";
    const remoteCalls = [];

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_fallback_test",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        const args = rpc.params?.arguments ?? {};
        remoteCalls.push({ name: rpc.params?.name, args, mode });

        if (mode === "500") {
          return new Response("Internal error", { status: 500 });
        }
        if (mode === "429") {
          return new Response("Too many requests", {
            status: 429,
            headers: { "retry-after": "30" },
          });
        }
        if (mode === "401") {
          return new Response("Unauthorized", { status: 401 });
        }
        if (mode === "unknown_tool") {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              error: { code: -32601, message: "Unknown tool: get_my_playbooks" },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (mode === "network") {
          throw new Error("ECONNREFUSED");
        }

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
                versions: { registry: "1.5.0", interface: "1.5.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    const seq = { n: 0 };

    try {
      // 1. Direct fallback on 500, 429, 401, unknown_tool, and network error returns all local playbooks cleanly.
      for (const failMode of ["500", "429", "401", "unknown_tool", "network"]) {
        mode = failMode;
        const res = await callChecked(rt.dispatch, "get_my_playbooks", { limit: 10 }, seq);
        assert.equal(res.storage, "local", `Expected local storage on ${failMode}`);
        assert.deepEqual(
          res.playbooks.map((p) => p.private_playbook_id),
          ["local_pb_local-a", "local_pb_local-b", "local_pb_local-c"],
        );
        assert.equal(res.next_cursor, null, `Must terminate cleanly on ${failMode} when local list is exhausted`);
        assert.ok(
          Array.isArray(res.notices) && res.notices.some((n) => n.code === "PARTIAL_FAILURE"),
          `Expected PARTIAL_FAILURE notice on ${failMode}`,
        );
        assert.ok(
          Array.isArray(res.next) && res.next.some((s) => s.hint === "CONNECT_ACCOUNT"),
          `Expected CONNECT_ACCOUNT hint on ${failMode}`,
        );
      }

      // 2. Paginated recovery: page 1 succeeds (Cloud One + Local A, cloud cursor -> c_1),
      // page 2 hits 500 -> returns Local B with preserved cloud cursor c_1,
      // page 3 recovers -> fetches Cloud Two at c_1 + Local C!
      mode = "ok";
      const page1 = await callChecked(rt.dispatch, "get_my_playbooks", { limit: 2 }, seq);
      assert.equal(page1.storage, "hybrid");
      assert.deepEqual(
        page1.playbooks.map((p) => p.private_playbook_id),
        ["01950000-0000-7000-8000-0000000000a1", "local_pb_local-a"],
      );
      assert.ok(page1.next_cursor);

      mode = "500";
      const page2 = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { limit: 1, cursor: page1.next_cursor },
        seq,
      );
      assert.equal(page2.storage, "local");
      assert.deepEqual(
        page2.playbooks.map((p) => p.private_playbook_id),
        ["local_pb_local-b"],
      );
      assert.ok(page2.next_cursor, "Must preserve cursor when more local items remain");
      assert.ok(page2.notices.some((n) => n.code === "PARTIAL_FAILURE"));
      assert.ok(page2.next.some((s) => s.hint === "CONNECT_ACCOUNT"));

      mode = "ok";
      const page3 = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { limit: 5, cursor: page2.next_cursor },
        seq,
      );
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

    // Part A: Remote advertises 1.4.0 on initialize probe -> get_my_playbooks skips remote entirely,
    // and search_playbooks(include_private: true) omits include_private so hosted public search succeeds.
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
          assert.equal(
            "include_private" in (rpc.params?.arguments ?? {}),
            false,
            "Must omit include_private when remote server is known < 1.5.0",
          );
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  as_of_month: "2026-11",
                  source: "hosted",
                  playbooks: [
                    {
                      playbook_id: "pb_public_seo",
                      title: "Public SEO",
                      summary: "Hosted public SEO guide.",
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
      const probed = await rtLegacyKnown.remote.probeRemoteContractVersion();
      assert.equal(probed, "1.4.0");
      assert.equal(rtLegacyKnown.remote.getKnownContractVersion(), "1.4.0");

      const listRes = await callChecked(rtLegacyKnown.dispatch, "get_my_playbooks", {}, seq);
      assert.equal(seenCallsA.length, 0, "Must skip remote get_my_playbooks when known version < 1.5.0");
      assert.equal(listRes.storage, "local");
      assert.deepEqual(
        listRes.playbooks.map((p) => p.private_playbook_id),
        ["local_pb_local-seo"],
      );
      assert.ok(listRes.notices.some((n) => n.code === "PARTIAL_FAILURE"));
      assert.ok(listRes.next.some((s) => s.hint === "CONNECT_ACCOUNT"));

      const searchRes = await callChecked(
        rtLegacyKnown.dispatch,
        "search_playbooks",
        { query: "SEO", include_private: true },
        seq,
      );
      assert.equal(seenCallsA.length, 1);
      assert.equal(searchRes.source, "hosted");
      assert.equal(searchRes.playbooks.length, 1);
      assert.deepEqual(
        searchRes.private_playbooks.map((p) => p.private_playbook_id),
        ["local_pb_local-seo"],
      );
      assert.ok(searchRes.notices.some((n) => n.code === "PARTIAL_FAILURE"));
      assert.ok(searchRes.next.some((s) => s.hint === "CONNECT_ACCOUNT"));
    } finally {
      rtLegacyKnown.close();
    }

    // Part B: Remote version unknown initially -> 1.4.0 rejects include_private with INVALID_ARGUMENTS ->
    // retries public-only search cleanly; and when remote returns 500/429/network -> falls back to local search!
    let searchFailMode = null;
    const rtLegacyDiscovery = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_legacy_disc",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        const args = rpc.params?.arguments ?? {};
        if (searchFailMode === "500") {
          return new Response("Upstream error", { status: 500 });
        }
        if (searchFailMode === "429") {
          return new Response("Rate limited", { status: 429, headers: { "retry-after": "15" } });
        }
        if (searchFailMode === "network") {
          throw new Error("ETIMEDOUT");
        }
        if ("include_private" in args) {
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
                        code: "INVALID_ARGUMENTS",
                        retryable: false,
                        message: "Unknown field include_private",
                      },
                      versions: { registry: "1.4.0", interface: "1.4.0" },
                    }),
                  },
                ],
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                as_of_month: "2026-11",
                source: "hosted",
                playbooks: [
                  {
                    playbook_id: "pb_public_seo",
                    title: "Public SEO",
                    summary: "Hosted public SEO guide.",
                    requires_membership: false,
                  },
                ],
                versions: { registry: "1.4.0", interface: "1.4.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    try {
      const recovered = await callChecked(
        rtLegacyDiscovery.dispatch,
        "search_playbooks",
        { query: "SEO", include_private: true },
        seq,
      );
      assert.equal(recovered.source, "hosted");
      assert.equal(recovered.playbooks.length, 1);
      assert.deepEqual(
        recovered.private_playbooks.map((p) => p.private_playbook_id),
        ["local_pb_local-seo"],
      );
      assert.ok(recovered.notices.some((n) => n.code === "PARTIAL_FAILURE"));
      assert.ok(recovered.next.some((s) => s.hint === "CONNECT_ACCOUNT"));

      for (const modeName of ["500", "429", "network"]) {
        searchFailMode = modeName;
        const localFallback = await callChecked(
          rtLegacyDiscovery.dispatch,
          "search_playbooks",
          { query: "SEO", include_private: true },
          seq,
        );
        assert.equal(localFallback.source, "local", `Expected local fallback on ${modeName}`);
        assert.deepEqual(localFallback.playbooks, []);
        assert.deepEqual(
          localFallback.private_playbooks.map((p) => p.private_playbook_id),
          ["local_pb_local-seo"],
        );
        assert.ok(localFallback.notices.some((n) => n.code === "PARTIAL_FAILURE"));
        assert.ok(localFallback.next.some((s) => s.hint === "CONNECT_ACCOUNT"));
      }
    } finally {
      rtLegacyDiscovery.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("LocalPlaybookStore frontmatter preservation, block scalars, raw snapshots, and edge-case hardening", () => {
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

    // Also verify folded block scalar `>-` parses properly.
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
      // 1. Block scalars parse into real text, never literal "|" or ">-".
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

      const readFolded = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { private_playbook_id: "local_pb_folded-summary" },
        seq,
      );
      assert.equal(readFolded.playbook.summary, "Folded line one folded line two.");

      // 2. Updating via save_my_playbook preserves unknown custom frontmatter keys and comments verbatim.
      const updated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: "local_pb_obsidian-growth",
          base_version: 1,
          body_markdown: "AI updated body content.",
        },
        seq,
      );
      assert.equal(updated.base_version, 2);
      assert.equal(
        updated.summary,
        "First line of block scalar summary. Second line of block scalar summary.",
      );

      const diskAfterUpdate = readFileSync(filePath, "utf8");
      assert.ok(diskAfterUpdate.includes("# Hand-authored growth playbook"));
      assert.ok(diskAfterUpdate.includes("author: Alice Founder"));
      assert.ok(diskAfterUpdate.includes("source: https://example.com/playbook"));
      assert.ok(diskAfterUpdate.includes("aliases:\n  - Growth Checklist\n  - Launch Playbook"));
      assert.ok(diskAfterUpdate.includes("custom_meta:\n  owner: marketing\n  priority: high"));
      assert.ok(diskAfterUpdate.includes("AI updated body content."));

      // Verify pre-edit raw_markdown was stored in .revisions/local_pb_obsidian-growth.json.
      const revJson = JSON.parse(
        readFileSync(join(playbooksDir, ".revisions", "local_pb_obsidian-growth.json"), "utf8"),
      );
      const rev1 = revJson.revisions.find((r) => r.version === 1);
      assert.ok(rev1 && typeof rev1.raw_markdown === "string");
      assert.equal(rev1.raw_markdown, originalRaw);

      // 3. Rollback to v1 faithfully restores the pre-edit raw file content including block scalar and custom keys!
      const rolled = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: "local_pb_obsidian-growth",
          base_version: 2,
          rollback_to_version: 1,
        },
        seq,
      );
      assert.equal(rolled.base_version, 3);
      assert.equal(rolled.rolled_back_from_version, 1);

      const diskAfterRollback = readFileSync(filePath, "utf8");
      assert.ok(diskAfterRollback.includes("# Hand-authored growth playbook"));
      assert.ok(diskAfterRollback.includes("author: Alice Founder"));
      assert.ok(
        diskAfterRollback.includes(
          "summary: |\n  First line of block scalar summary.\n  Second line of block scalar summary.",
        ),
        `Expected original block scalar restored, got:\n${diskAfterRollback}`,
      );
      assert.ok(diskAfterRollback.includes("aliases:\n  - Growth Checklist\n  - Launch Playbook"));
      assert.ok(diskAfterRollback.includes("Original hand-authored body content."));
      assert.ok(diskAfterRollback.includes("base_version: 3"));
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("handles 72-80 char basenames, auto-derived summary refresh, 200-file cap, .revisions safety, Windows reserved names, empty filter storage, offline dedup, and cursor length bounds", async () => {
    const tmpDir = makeTempDir("qw-private-pb-hardening-");
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });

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
      // 1. 76-character basename (72-80 range) remains accessible across search_playbooks, get_playbook, and get_my_playbooks.
      const longBase = "long-playbook-name-".padEnd(76, "x");
      assert.equal(longBase.length, 76);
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

      const legacySearch = await callChecked(rt.dispatch, "search_playbooks", { query: "Long Filename" }, seq);
      assert.ok(legacySearch.playbooks.some((p) => p.playbook_id === longBase));

      const legacyGet = await callChecked(rt.dispatch, "get_playbook", { playbook_id: longBase }, seq);
      assert.equal(legacyGet.playbook.title, "Long Filename Playbook");

      const privateList = await callChecked(rt.dispatch, "get_my_playbooks", { tags: ["long"] }, seq);
      assert.equal(privateList.playbooks.length, 1);
      const longPrivateId = privateList.playbooks[0].private_playbook_id;
      assert.ok(longPrivateId.startsWith("local_pb_"));
      assert.ok(longPrivateId.length <= 80);

      const longUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: longPrivateId,
          base_version: 1,
          body_markdown: "Updated long filename body.",
        },
        seq,
      );
      assert.equal(longUpdated.private_playbook_id, longPrivateId);
      assert.equal(longUpdated.base_version, 2);

      // 2. Offline search_playbooks(include_private: true) must NOT return the same local file twice.
      const dedupSearch = await callChecked(
        rt.dispatch,
        "search_playbooks",
        { query: "Long Filename", include_private: true },
        seq,
      );
      assert.equal(dedupSearch.playbooks.length, 0);
      assert.equal(dedupSearch.private_playbooks.length, 1);
      assert.equal(dedupSearch.private_playbooks[0].private_playbook_id, longPrivateId);

      // 3. Auto-derived summary refreshes when body_markdown changes and summary is omitted;
      // explicit custom summary stays preserved.
      const autoPb = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Auto Summary Test",
          body_markdown: "Initial auto paragraph.",
        },
        seq,
      );
      assert.equal(autoPb.summary, "Initial auto paragraph.");

      const autoUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: autoPb.private_playbook_id,
          base_version: 1,
          body_markdown: "Updated second paragraph.",
        },
        seq,
      );
      assert.equal(autoUpdated.summary, "Updated second paragraph.");

      const explicitPb = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Explicit Summary Test",
          summary: "Pinned custom summary.",
          body_markdown: "Initial body.",
        },
        seq,
      );
      const explicitUpdated = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          private_playbook_id: explicitPb.private_playbook_id,
          base_version: 1,
          body_markdown: "Changed body without summary arg.",
        },
        seq,
      );
      assert.equal(explicitUpdated.summary, "Pinned custom summary.");

      // 4. Windows reserved basenames get safe prefixed filenames.
      for (const reserved of ["CON", "PRN", "AUX", "NUL", "COM1", "LPT9"]) {
        const res = await callChecked(
          rt.dispatch,
          "save_my_playbook",
          {
            title: reserved,
            body_markdown: `Safe body for ${reserved}.`,
          },
          seq,
        );
        assert.equal(res.location, `playbook-${reserved.toLowerCase()}.md`);
        assert.equal(res.private_playbook_id, `local_pb_playbook-${reserved.toLowerCase()}`);
      }

      // 5. .revisions symlink or regular file fails BEFORE overwriting the main .md file.
      const guardPb = await callChecked(
        rt.dispatch,
        "save_my_playbook",
        {
          title: "Revisions Guard Test",
          body_markdown: "Untouched original body.",
        },
        seq,
      );
      const guardPath = join(playbooksDir, guardPb.location);
      const beforeGuard = readFileSync(guardPath, "utf8");
      const revDir = join(playbooksDir, ".revisions");

      // Replace .revisions with a regular file.
      rmSync(revDir, { recursive: true, force: true });
      writeFileSync(revDir, "not-a-directory", "utf8");
      await assert.rejects(() =>
        rt.dispatch("save_my_playbook", {
          private_playbook_id: guardPb.private_playbook_id,
          base_version: 1,
          body_markdown: "Should never overwrite disk.",
        }),
      );
      assert.equal(readFileSync(guardPath, "utf8"), beforeGuard);

      // Replace .revisions with a symlink.
      rmSync(revDir, { force: true });
      const outsideDir = join(tmpDir, "outside-rev");
      mkdirSync(outsideDir, { recursive: true });
      symlinkSync(outsideDir, revDir);
      await assert.rejects(() =>
        rt.dispatch("save_my_playbook", {
          private_playbook_id: guardPb.private_playbook_id,
          base_version: 1,
          body_markdown: "Should never overwrite disk via symlink.",
        }),
      );
      assert.equal(readFileSync(guardPath, "utf8"), beforeGuard);

      // Restore clean .revisions directory.
      rmSync(revDir, { force: true });
      mkdirSync(revDir, { recursive: true });

      // 6. Empty filtered list in offline mode reports storage: "local".
      const emptyOffline = await callChecked(
        rt.dispatch,
        "get_my_playbooks",
        { query: "no-match-anywhere-xyz" },
        seq,
      );
      assert.equal(emptyOffline.storage, "local");
      assert.deepEqual(emptyOffline.playbooks, []);
    } finally {
      rt.close();
    }

    // 7. Hybrid empty filtered list reports storage: "hybrid", and oversized remote cursor stays <= 512 chars.
    const oversizedCloudCursor = "c".repeat(460);
    const hybridRt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "qwpat_hybrid_cap",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const rpc = JSON.parse(String(init?.body ?? "{}"));
        const args = rpc.params?.arguments ?? {};
        if (args.query === "no-match-anywhere-xyz") {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  storage: "hosted",
                  playbooks: [],
                  playbook: null,
                  next_cursor: null,
                  versions: { registry: "1.5.0", interface: "1.5.0" },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                storage: "hosted",
                playbooks: [
                  {
                    private_playbook_id: "01950000-0000-7000-8000-0000000000c1",
                    storage: "hosted",
                    title: "Cloud Big Cursor",
                    tags: ["seo"],
                    summary: "Big cursor test.",
                    base_version: 1,
                    archived: false,
                    updated_at: "2026-12-12T15:00:00.000Z",
                  },
                ],
                playbook: null,
                next_cursor: oversizedCloudCursor,
                versions: { registry: "1.5.0", interface: "1.5.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    try {
      const emptyHybrid = await callChecked(
        hybridRt.dispatch,
        "get_my_playbooks",
        { query: "no-match-anywhere-xyz" },
        seq,
      );
      assert.equal(emptyHybrid.storage, "hybrid");
      assert.deepEqual(emptyHybrid.playbooks, []);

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
    }

    // 8. 200-file directory cap is enforced on create, while idempotent import_key updates still succeed.
    const capDir = join(tmpDir, "cap-playbooks");
    mkdirSync(capDir, { recursive: true });
    for (let i = 1; i <= 200; i += 1) {
      const padded = String(i).padStart(3, "0");
      writeFileSync(
        join(capDir, `pb-${padded}.md`),
        `---
private_playbook_id: local_pb_pb-${padded}
title: "Playbook ${padded}"
summary: "Summary ${padded}."
tags: []
base_version: 1
archived: false
${i === 1 ? 'import_key: "existing_cap_key"\n' : ""}updated_at: "2026-12-12T10:00:00.000Z"
---

Body ${padded}.
`,
        "utf8",
      );
    }

    const capRt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir: capDir,
      token: null,
      now: () => new Date("2026-12-12T14:00:00.000Z"),
    });
    try {
      const capErr = await callExpectError(
        capRt.dispatch,
        "save_my_playbook",
        {
          title: "Overflow Playbook 201",
          body_markdown: "Should be rejected at 200 files.",
        },
        "PRIVATE_PLAYBOOK_LIMIT_REACHED",
        seq,
      );
      assert.equal(capErr.data.max_playbooks, 200);
      assert.equal(capErr.data.active_playbooks, 200);
      assert.equal(
        readdirSync(capDir).filter((f) => f.endsWith(".md")).length,
        200,
        "Must not create file #201 on disk",
      );

      // Idempotent import_key updates in place without creating a 201st file.
      const impUpdate = await callChecked(
        capRt.dispatch,
        "save_my_playbook",
        {
          title: "Playbook 001 Updated",
          body_markdown: "Updated existing imported file.",
          import_key: "existing_cap_key",
        },
        seq,
      );
      assert.equal(impUpdate.created, false);
      assert.equal(impUpdate.private_playbook_id, "local_pb_pb-001");
      assert.equal(impUpdate.base_version, 2);
    } finally {
      capRt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
