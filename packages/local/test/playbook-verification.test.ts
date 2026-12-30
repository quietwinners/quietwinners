import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";

import {
  PLAYBOOK_REVIEW_QUESTION_IDS,
  validateToolArguments,
  validateToolResult,
} from "@quietwinners/core";
import {
  createLocalRuntime,
  extractStructuredPageText,
  extractVisibleText,
  LATEST_SCHEMA_VERSION,
  LocalSourcePageFetcher,
  resolvePublicDns,
  runSqliteMigrations,
  SafeFetchError,
  SQLITE_MIGRATIONS,
} from "../dist/index.js";

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

async function callChecked(dispatch, tool, args) {
  const argProblems = validateToolArguments(tool, args);
  assert.equal(argProblems, null, `Invalid ${tool} args: ${JSON.stringify(argProblems)}`);
  const outcome = await dispatch(tool, args);
  assert.equal(outcome.type, "ok", `${tool} failed: ${JSON.stringify(outcome)}`);
  const payload = {
    ...outcome.value,
    ...(outcome.notices?.length ? { notices: outcome.notices } : {}),
    ...(outcome.next?.length ? { next: outcome.next } : {}),
  };
  const resProblems = validateToolResult(tool, payload);
  assert.equal(
    resProblems,
    null,
    `Invalid ${tool} result: ${JSON.stringify(resProblems)}\nPayload: ${JSON.stringify(payload)}`,
  );
  return outcome;
}

function makeAllOkChecks(overrides = {}) {
  return PLAYBOOK_REVIEW_QUESTION_IDS.map((q) => ({
    question: q,
    verdict: "ok",
    note: `Checked ${q} against the source page; accurate as written.`,
    ...(overrides[q] ?? {}),
  }));
}

function makeHtmlResponse(html, init = {}) {
  const status = init.status ?? 200;
  const contentType = init.contentType ?? "text/html; charset=utf-8";
  const url = init.url ?? "https://docs.example.test/page";
  const res = new Response(html, {
    status,
    headers: { "content-type": contentType },
  });
  Object.defineProperty(res, "url", { value: url, configurable: true });
  return res;
}

function makeActivePlaybookContent(overrides = {}) {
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
      best_for: "Subscription apps adjusting prices across regions.",
    },
    why_it_works: ["Price updates behave differently depending on whether prices go up or down."],
    why_it_works_quotes: [
      {
        ref: "R1",
        text: "Price increases may require opt-in ... price decreases automatically renew at the lower price.",
      },
    ],
    proof: [
      {
        subject: "Store Billing Docs",
        outcome: "reference",
        takeaway: "Existing subscribers keep their old price on an increase unless they consent.",
        quotes: [
          {
            ref: "R1",
            text: "When you increase a subscription price, existing subscribers must consent in applicable regions.",
          },
        ],
      },
    ],
    how_to: {
      steps: [
        { title: "Check regional price increase rules" },
        { title: "Schedule changes at least 30 days ahead" },
      ],
    },
    sources: [
      {
        ref: "R1",
        title: "Subscription price changes",
        author: "Docs Team",
        publisher: "Store Docs",
        url: "https://203.0.113.10/pricing",
        origin: "official_doc",
        published_at: "2026-10-01",
        verified_at: "2026-12-20",
        note: "PRIVATE PROVENANCE NOTE DO NOT LEAK",
      },
    ],
    related: [],
    history: [{ at: "2026-12-20", action: "NEW", summary: "PRIVATE INITIAL HISTORY" }],
    ...overrides,
  };
}

describe("3.2.0 post-save playbook verification (E2E local self-hosted)", () => {
  it("withholds URLs across every read/search/note/metadata-edit path until verified, enforces privacy boundary, and applies fixes in place without bumping version or history", async () => {
    const tmpDir = makeTempDir("qw-verify-e2e-");
    const playbooksDir = join(tmpDir, "playbooks");
    const dbPath = join(tmpDir, "quietwinners.db");
    let nowMs = Date.parse("2026-12-21T08:00:00.000Z");

    const fetchCounts = new Map();
    const pricingHtml = `<!doctype html>
<html>
  <head>
    <title>Subscription price changes</title>
    <meta name="description" content="Official rules for raising and lowering subscription prices." />
  </head>
  <body>
    <article>
      <h1>Subscription Price Rules</h1>
      <p>Price increases may require opt-in depending on region, while price decreases automatically renew at the lower price.</p>
      <ul>
        <li>When you increase a subscription price, existing subscribers must consent in applicable regions.</li>
        <li>When you decrease a subscription price, existing subscribers automatically renew at the lower price without opting in.</li>
      </ul>
      <details>
        <summary>Hidden collapsed exception</summary>
        <p>Collapsed detail: annual subscribers cannot stack a second pause while already paused.</p>
      </details>
    </article>
  </body>
</html>`;

    const fetchImpl = async (url) => {
      const key = String(url);
      fetchCounts.set(key, (fetchCounts.get(key) ?? 0) + 1);
      if (key === "https://203.0.113.10/pricing") {
        return makeHtmlResponse(pricingHtml, { url: key });
      }
      return makeHtmlResponse("Not found", { status: 404, url: key });
    };

    const rt = createLocalRuntime({
      dbPath,
      playbooksDir,
      viewerOrigin: "http://127.0.0.1:3478",
      now: () => new Date(nowMs),
      fetchOptions: { fetchImpl, allowPrivateHosts: true },
    });

    try {
      // Seed one active project with dispositions and logs (must NOT leak logs/dispositions to reviewer).
      const proj = await callChecked(rt.dispatch, "save_my_project", {
        name: "PulseBill",
        my_domain: "pulsebill.example",
        pitch: "Subscription billing tracker for indie apps",
        dispositions: [{ site: "rival.example", status: "core_rival", reason: "PRIVATE RIVAL REASON" }],
        append_logs: [{ log_type: "decision_note", note: "PRIVATE PROJECT LOG SECRET" }],
      });
      const projectId = proj.value.project_id;

      // 1. Draft create skips verification and returns `saved` WITH `url` directly.
      const draft = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Quick pricing draft idea",
        content: {
          entry_kind: "tactic",
          knowledge_status: "idea",
          tags: [],
          notes: "Test regional pricing next quarter.",
          sources: [],
        },
      });
      assert.equal(draft.value.status, "saved");
      assert.ok(draft.value.url);
      assert.equal(draft.next[0].hint, "SHARE_LINK");

      // 2. Active create returns `pending_verification` WITHOUT `url` and WITH `VERIFY_PLAYBOOK`.
      const created = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Adjust regional prices for PulseBill carefully",
        summary: "Handle regional subscription price increases carefully.",
        custom_tags: ["PRIVATE-TAG"],
        content: makeActivePlaybookContent(),
        my_notes: {
          project_id: projectId,
          step_notes: [{ step_id: "s1", note: "PRIVATE EXISTING MY_NOTE" }],
        },
      });
      assert.equal(created.value.status, "pending_verification");
      assert.equal("url" in created.value, false);
      assert.equal(created.next[0].hint, "VERIFY_PLAYBOOK");
      const pbId = created.value.private_playbook_id;
      assert.equal(created.next[0].args.private_playbook_id, pbId);

      // 3. Exhaustive URL-withholding checks: AI CANNOT steal URL via list, detail, search, note, or metadata edit!
      const listed = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "list" });
      const unverifiedSummary = listed.value.playbooks.find((p) => p.private_playbook_id === pbId);
      const draftSummary = listed.value.playbooks.find((p) => p.private_playbook_id === draft.value.private_playbook_id);
      assert.equal(unverifiedSummary.url, undefined, "list must withhold url for unverified playbook");
      assert.ok(draftSummary.url, "list must keep url for draft playbook");

      const searched = await callChecked(rt.dispatch, "search_playbooks", {
        query: "regional prices",
        include_private: true,
      });
      const hit = searched.value.private_playbooks.find((p) => p.private_playbook_id === pbId);
      assert.ok(hit);
      assert.equal(hit.url, undefined, "search_playbooks must withhold url for unverified playbook");

      const noted = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "note",
        private_playbook_id: pbId,
        my_notes: {
          project_id: projectId,
          step_notes: [{ step_id: "s2", note: "Another private note." }],
        },
      });
      assert.equal(noted.value.status, "note_saved");
      assert.equal(noted.value.url, undefined, "action note must withhold url for unverified playbook");
      assert.equal(noted.next[0].hint, "VERIFY_PLAYBOOK");

      // Tight-loop detail reads within 60s grace must withhold URL and NOT burn nudgeCount.
      for (let i = 0; i < 4; i += 1) {
        nowMs += 1_000;
        const det = await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: pbId });
        assert.equal(det.value.playbook.url, undefined, "detail must withhold url");
        assert.equal(det.value.playbooks[0].url, undefined, "detail summary must withhold url");
        assert.equal(det.next[0].hint, "VERIFY_PLAYBOOK");
      }
      assert.equal(rt.siteResearch.getPlaybookVerification(pbId).nudgeCount, 0);

      // Metadata-only edit on an ALREADY unverified playbook must NOT leak URL!
      const metaEdit = await callChecked(rt.dispatch, "update_my_playbook", {
        action: "evolve",
        private_playbook_id: pbId,
        base_version: 1,
        evolution_action: "REFINE",
        change_type: "wording",
        change_reason: "Adjust custom tags",
        custom_tags: ["PRIVATE-TAG", "still-unverified"],
      });
      assert.equal(metaEdit.value.status, "saved");
      assert.equal(metaEdit.value.url, undefined, "metadata-only edit on unverified entry must still withhold url");
      assert.equal(metaEdit.next[0].hint, "VERIFY_PLAYBOOK");

      // 4. Calling submit WITHOUT inspect/review_token MUST be rejected (cannot skip verification).
      await assert.rejects(
        () =>
          rt.dispatch("verify_my_playbook", {
            action: "submit",
            private_playbook_id: pbId,
            checks: makeAllOkChecks(),
          }),
        (err) => err?.code === "INVALID_ARGUMENTS",
      );

      await assert.rejects(
        () =>
          rt.dispatch("verify_my_playbook", {
            action: "submit",
            private_playbook_id: pbId,
            review_token: "rev_v1_forged000000_0000000000000000",
            checks: makeAllOkChecks(),
          }),
        (err) => err?.code === "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
      );

      // 5. Reviewer inspects the playbook: verify privacy boundary, review_token, ellipsis & Markdown quotes, and collapsed <details> text.
      const inspected = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "inspect",
        private_playbook_id: pbId,
      });
      assert.equal(inspected.value.status, "ready");
      assert.equal(typeof inspected.value.reviews[0].review_token, "string");
      assert.ok(inspected.value.reviews[0].review_token.length > 10);
      assert.equal("url" in inspected.value, false);
      const inspectJson = JSON.stringify(inspected.value);
      assert.ok(inspectJson.length < 40_000);
      assert.equal(inspectJson.includes("PRIVATE PROVENANCE NOTE"), false);
      assert.equal(inspectJson.includes("PRIVATE INITIAL HISTORY"), false);
      assert.equal(inspectJson.includes("PRIVATE EXISTING MY_NOTE"), false);
      assert.equal(inspectJson.includes("PRIVATE-TAG"), false);
      assert.equal(inspectJson.includes("PRIVATE PROJECT LOG SECRET"), false);
      assert.equal(inspectJson.includes("PRIVATE RIVAL REASON"), false);
      assert.deepEqual(inspected.value.projects, [
        {
          project_id: projectId,
          name: "PulseBill",
          my_domain: "pulsebill.example",
          pitch: "Subscription billing tracker for indie apps",
        },
      ]);
      assert.equal(inspected.value.reviews[0].quote_summary.total, 2);
      assert.equal(inspected.value.reviews[0].quote_summary.matched, 2);
      assert.equal(inspected.value.reviews[0].unmatched_quotes.length, 0);
      assert.equal(inspected.value.reviews[0].sources[0].fetch_status, "ok");
      assert.ok(
        inspected.value.reviews[0].sources[0].content.includes("annual subscribers cannot stack a second pause"),
        "collapsed <details> DOM text must be extracted",
      );
      assert.equal(inspected.value.checklist.questions.length, 9);

      // 6. Submit with fabricated quote/evidence returns `needs_revision` WITHOUT mutating or releasing URL.
      const badSubmit = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "submit",
        private_playbook_id: pbId,
        review_token: inspected.value.reviews[0].review_token,
        title: "Adjust regional subscription prices carefully",
        checks: makeAllOkChecks({
          q5: {
            verdict: "fixed",
            note: "Tried citing fake sentence.",
            source_evidence: [{ ref: "R1", text: "Completely fabricated sentence." }],
          },
        }),
      });
      assert.equal(badSubmit.value.status, "needs_revision");
      assert.equal(badSubmit.value.review_token, inspected.value.reviews[0].review_token);
      assert.equal("url" in badSubmit.value, false);
      assert.equal(badSubmit.value.unmatched_evidence.length, 1);
      assert.equal(badSubmit.next[0].hint, "VERIFY_PLAYBOOK");

      // Record disk state before valid in-place fix.
      const beforeFixDetail = await callChecked(rt.dispatch, "get_my_playbooks", {
        private_playbook_id: pbId,
        include_revisions: true,
      });
      const versionBefore = beforeFixDetail.value.playbook.base_version;
      const labelBefore = beforeFixDetail.value.playbook.version_label;
      const historyBefore = beforeFixDetail.value.playbook.content.history;
      const revisionsCountBefore = beforeFixDetail.value.playbook.revisions.length;

      // 7. Valid submit with in-place fix (q5 adds decrease exception, q9 removes PulseBill from title & moves to my_notes).
      const verified = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "submit",
        private_playbook_id: pbId,
        review_token: inspected.value.reviews[0].review_token,
        title: "Adjust regional subscription prices carefully",
        patch: {
          // Only the changed fields of the first case; its subject and outcome stay as saved.
          update_proof: [
            {
              index: 0,
              // The draft left out what the product is, and the source says it
              product: "app store with paid subscriptions",
              takeaway:
                "Existing subscribers must consent to price increases in applicable regions, while price decreases automatically renew at the lower price.",
              quotes: [
                {
                  ref: "R1",
                  text: "When you increase a subscription price, existing subscribers must consent in applicable regions.",
                },
                {
                  ref: "R1",
                  text: "When you decrease a subscription price, existing subscribers automatically renew at the lower price without opting in.",
                },
              ],
            },
          ],
        },
        my_notes: {
          project_id: projectId,
          step_notes: [{ step_id: null, note: "PulseBill: apply regional pricing rules on Q1 renewal." }],
        },
        checks: makeAllOkChecks({
          q5: {
            verdict: "fixed",
            note: "Added the price decrease automatic-renewal rule from Store Docs.",
            source_evidence: [
              {
                ref: "R1",
                text: "When you decrease a subscription price, existing subscribers automatically renew at the lower price without opting in.",
              },
            ],
          },
          q9: {
            verdict: "fixed",
            note: "Removed user product name PulseBill from title and moved it into my_notes.",
          },
        }),
      });
      assert.equal(verified.value.status, "verified");
      assert.equal(verified.value.applied_fixes, true);
      assert.ok(verified.value.url);
      assert.equal(verified.value.base_version, versionBefore);
      assert.equal(verified.value.version_label, labelBefore);
      assert.equal(verified.next[0].hint, "SHARE_LINK");

      // Source URL was fetched ONLY ONCE across inspect + badSubmit + verified (short-TTL cache)!
      assert.equal(fetchCounts.get("https://203.0.113.10/pricing"), 1);

      // Verify in-place fix did NOT bump version, version_label, history, or revision count.
      const afterFixDetail = await callChecked(rt.dispatch, "get_my_playbooks", {
        private_playbook_id: pbId,
        include_revisions: true,
      });
      assert.equal(afterFixDetail.value.playbook.url, verified.value.url);
      assert.equal(afterFixDetail.next, undefined, "verified playbook read emits no VERIFY_PLAYBOOK hint");
      assert.equal(afterFixDetail.value.playbook.title, "Adjust regional subscription prices carefully");
      assert.equal(afterFixDetail.value.playbook.base_version, versionBefore);
      assert.equal(afterFixDetail.value.playbook.version_label, labelBefore);
      assert.deepEqual(afterFixDetail.value.playbook.content.history, historyBefore);
      assert.equal(afterFixDetail.value.playbook.revisions.length, revisionsCountBefore);
      const [caseBefore] = beforeFixDetail.value.playbook.content.proof;
      const [caseAfter] = afterFixDetail.value.playbook.content.proof;
      assert.match(caseAfter.takeaway, /renew at the lower price/);
      assert.deepEqual([caseAfter.subject, caseAfter.outcome], [caseBefore.subject, caseBefore.outcome]);
      assert.deepEqual([caseBefore.product, caseAfter.product], [undefined, "app store with paid subscriptions"]);
      assert.ok(
        afterFixDetail.value.playbook.my_notes.some((n) =>
          n.step_notes.some((sn) => sn.note?.includes("PulseBill")),
        ),
      );
      const rawYaml = readFileSync(join(playbooksDir, afterFixDetail.value.playbook.location), "utf8");
      assert.equal(rawYaml.includes("PulseBill"), false, "leaked product name removed from disk YAML");

      // 7. Verified playbook: metadata-only edit / CHECK / archive / rollback keep verified & return url directly.
      const tagOnly = await callChecked(rt.dispatch, "update_my_playbook", {
        action: "evolve",
        private_playbook_id: pbId,
        base_version: versionBefore,
        evolution_action: "REFINE",
        change_type: "wording",
        change_reason: "Add secondary tag",
        patch: { set_tags: ["pricing_packaging", "retention"] },
      });
      assert.equal(tagOnly.value.status, "saved");
      assert.ok(tagOnly.value.url);

      const checkOnly = await callChecked(rt.dispatch, "update_my_playbook", {
        action: "evolve",
        private_playbook_id: pbId,
        base_version: tagOnly.value.base_version,
        evolution_action: "CHECK",
        change_reason: "Checked against library",
        patch: { mark_official_checked: true },
      });
      assert.equal(checkOnly.value.status, "saved");
      assert.ok(checkOnly.value.url);

      // Substantive content edit resets to `pending_verification` WITHOUT `url`.
      const contentEdit = await callChecked(rt.dispatch, "update_my_playbook", {
        action: "evolve",
        private_playbook_id: pbId,
        base_version: checkOnly.value.base_version,
        evolution_action: "REFINE",
        change_type: "addition",
        change_reason: "Add another implementation step",
        patch: {
          append_steps: [{ title: "Audit active subscribers before lowering prices" }],
        },
      });
      assert.equal(contentEdit.value.status, "pending_verification");
      assert.equal("url" in contentEdit.value, false);
      assert.equal(contentEdit.next[0].hint, "VERIFY_PLAYBOOK");

      // Concurrent writer edit after inspect MUST reject stale reviewer submit with PRIVATE_PLAYBOOK_VERSION_CONFLICT!
      const inspectBeforeRace = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "inspect",
        private_playbook_id: pbId,
      });
      const raceWriterEdit = await callChecked(rt.dispatch, "update_my_playbook", {
        action: "evolve",
        private_playbook_id: pbId,
        base_version: contentEdit.value.base_version,
        evolution_action: "REFINE",
        change_type: "addition",
        change_reason: "Writer adds another step concurrently",
        patch: {
          append_steps: [{ title: "Concurrent writer step preserved" }],
        },
      });
      assert.equal(raceWriterEdit.value.status, "pending_verification");
      await assert.rejects(
        () =>
          rt.dispatch("verify_my_playbook", {
            action: "submit",
            private_playbook_id: pbId,
            review_token: inspectBeforeRace.value.reviews[0].review_token,
            checks: makeAllOkChecks({
              q6: { verdict: "fixed", note: "Stale step tweak." },
            }),
            patch: {
              set_steps: inspectBeforeRace.value.reviews[0].playbook.content.how_to.steps,
            },
          }),
        (err) => {
          assert.equal(err?.code, "PRIVATE_PLAYBOOK_VERSION_CONFLICT");
          // The message of this error sends the agent to `current_version`
          assert.deepEqual(err.data, { private_playbook_id: pbId, current_version: raceWriterEdit.value.base_version });
          return true;
        },
      );
      const afterRaceRead = await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: pbId });
      assert.ok(
        afterRaceRead.value.playbook.content.how_to.steps.some(
          (s) => s.title === "Concurrent writer step preserved",
        ),
        "stale reviewer submit must never overwrite concurrent writer edit",
      );

      // Rolling back unverified edits to the previously verified version restores verified status and releases URL!
      const rolledBack = await callChecked(rt.dispatch, "update_my_playbook", {
        action: "rollback",
        private_playbook_id: pbId,
        base_version: raceWriterEdit.value.base_version,
        rollback_to_version: checkOnly.value.base_version,
        change_reason: "Roll back to verified revision",
      });
      assert.equal(rolledBack.value.status, "saved");
      assert.ok(rolledBack.value.url, "rollback to verified content restores verified URL");

      // Promoting a draft to active triggers `pending_verification` WITHOUT `url`.
      const promoted = await callChecked(rt.dispatch, "update_my_playbook", {
        action: "evolve",
        private_playbook_id: draft.value.private_playbook_id,
        base_version: 1,
        evolution_action: "REFINE",
        change_type: "addition",
        change_reason: "Promote draft to active",
        patch: {
          knowledge_status: "proven",
          set_tags: ["pricing_packaging"],
          set_at_a_glance: { best_for: "Subscription apps." },
          set_conditions: {
            budget: "zero_budget",
            cadence: "one_off",
            team_size: "solo",
            time_to_results: "short_term",
          },
          set_steps: [{ title: "Test regional prices" }],
          set_proof: [
            {
              subject: "Store Billing Docs",
              outcome: "reference",
              takeaway: "Price decreases renew at the lower price.",
              quotes: [
                {
                  ref: "R1",
                  text: "When you decrease a subscription price, existing subscribers automatically renew at the lower price without opting in.",
                },
              ],
            },
          ],
          append_sources: makeActivePlaybookContent().sources,
        },
      });
      assert.equal(promoted.value.status, "pending_verification");
      assert.equal("url" in promoted.value, false);
      assert.equal(promoted.next[0].hint, "VERIFY_PLAYBOOK");
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("shows the closest passage for a miscopied quote and copies the page text once the reviewer accepts it", async () => {
    const tmpDir = makeTempDir("qw-verify-closest-");
    const playbooksDir = join(tmpDir, "playbooks");
    const html = `<!doctype html><html><head><title>Price rules</title></head><body><article><h1>Price rules</h1>
      <p>Subscribers told us "we would rather pay once a year." Most of them kept the plan for the whole season.</p>
      <p>When you raise a price, existing subscribers must agree to the new price before the next renewal date.</p>
      <p>${"In the northern region, a store must also show the renewal date, the price, and the way to cancel. ".repeat(8)}</p>
    </article></body></html>`;
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      playbooksDir,
      viewerOrigin: "http://127.0.0.1:3478",
      now: () => new Date("2026-12-22T08:00:00.000Z"),
      fetchOptions: { fetchImpl: async (url) => makeHtmlResponse(html, { url: String(url) }), allowPrivateHosts: true },
    });
    const pageSentence = "When you raise a price, existing subscribers must agree to the new price before the next renewal date.";
    const miscopied = "When you raise the price, existing subscribers must agree to the new price before the next renewal date.";
    const quoteTexts = (content) => content.proof[0].quotes.map((q) => q.text);
    const readContent = async (id) =>
      (await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: id })).value.playbook.content;

    try {
      const created = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Tell subscribers before raising a price",
        summary: "Ask existing subscribers to agree before a price goes up.",
        content: makeActivePlaybookContent({
          why_it_works: undefined,
          why_it_works_quotes: undefined,
          proof: [
            {
              subject: "Price rules",
              outcome: "reference",
              takeaway: "Existing subscribers have to agree to a higher price.",
              quotes: [
                { ref: "R1", text: miscopied },
                // Same words as the page, but the closing quotation mark is missing.
                { ref: "R1", text: "we would rather pay once a year. Most of them kept the plan for the whole season." },
                { ref: "R1", text: "Lower prices always win back lapsed customers within a month." },
              ],
            },
          ],
        }),
      });
      const id = created.value.private_playbook_id;
      const inspected = await callChecked(rt.dispatch, "verify_my_playbook", { action: "inspect", private_playbook_id: id });
      assert.equal(inspected.value.reviews[0].quote_summary.matched, 1);
      const [near, invented] = inspected.value.reviews[0].unmatched_quotes;
      assert.equal(near.path, "content.proof[0].quotes[0]");
      assert.deepEqual(near.closest, {
        text: pageSentence,
        differences: ['you wrote "raise the price", the page says "raise a price"'],
      });
      assert.match(near.detail, /accept_closest/);
      // An invented quote gets no suggestion, and accepting its path changes nothing.
      assert.equal(invented.path, "content.proof[0].quotes[2]");
      assert.equal("closest" in invented, false);
      assert.match(invented.detail, /Nothing like this is on the page/);

      const submit = (extra) =>
        callChecked(rt.dispatch, "verify_my_playbook", {
          action: "submit",
          private_playbook_id: id,
          review_token: inspected.value.reviews[0].review_token,
          checks: makeAllOkChecks(),
          ...extra,
        });
      const refused = await submit({ accept_closest: [near.path, invented.path, "content.proof[7].quotes[0]"] });
      assert.equal(refused.value.status, "needs_revision");
      assert.deepEqual(refused.value.unmatched_quotes.map((q) => q.path), [invented.path]);
      assert.deepEqual(quoteTexts(await readContent(id))[0], miscopied, "a refused submit must not write anything");

      // Dropping the invented quote needs a patch; the other two are settled by the server.
      const long = "In the northern region, a store must also show the renewal date, the price, and the way to cancel. ".repeat(6).trim();
      const verified = await submit({
        checks: makeAllOkChecks({
          q1: {
            verdict: "fixed",
            note: "Removed a quote that is not on the page.",
            source_evidence: [
              { ref: "R1", text: long },
              { ref: "R1", text: "existing subscribers have to agree to the new price" },
            ],
          },
        }),
        patch: {
          update_proof: [
            {
              index: 0,
              quotes: [
                { ref: "R1", text: miscopied },
                { ref: "R1", text: "we would rather pay once a year. Most of them kept the plan for the whole season." },
              ],
            },
          ],
        },
        accept_closest: [near.path, "checks[0].source_evidence[1]"],
      });
      assert.equal(verified.value.status, "verified");
      assert.equal(verified.value.applied_fixes, true);
      assert.deepEqual(verified.value.quote_summary, {
        total: 2, matched: 2, not_found: 0, from_image: 0, source_unfetchable: 0, bad_source_url: 0,
      });
      assert.deepEqual(quoteTexts(await readContent(id)), [
        pageSentence,
        'we would rather pay once a year." Most of them kept the plan for the whole season.',
      ]);

      // With only quotes to settle, no patch and no retyped evidence are needed.
      const second = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Ask before the next renewal",
        summary: "Get agreement before the renewal date.",
        content: makeActivePlaybookContent({
          why_it_works: undefined,
          why_it_works_quotes: undefined,
          proof: [{ subject: "Price rules", outcome: "reference", takeaway: "Agreement comes first.", quotes: [{ ref: "R1", text: miscopied }] }],
        }),
      });
      const secondId = second.value.private_playbook_id;
      // Both in one call: a packet each, and what they share once. Each packet's own token is the one to submit with.
      const both = await callChecked(rt.dispatch, "verify_my_playbook", { action: "inspect", private_playbook_ids: [id, secondId] });
      assert.equal(both.value.status, "ready");
      assert.deepEqual(both.value.reviews.map((r) => r.private_playbook_id), [id, secondId]);
      assert.equal(new Set(both.value.reviews.map((r) => r.review_token)).size, 2);
      assert.equal(both.value.checklist.questions.length, 9);
      for (const review of both.value.reviews) assert.ok(!("checklist" in review) && !("projects" in review));
      assert.match(both.value.submit_template.review_token, /same review/);
      assert.ok(JSON.stringify(both.value).length < 60_000);
      for (const args of [
        { action: "inspect" },
        { action: "inspect", private_playbook_id: id, private_playbook_ids: [secondId] },
        { action: "read_source", private_playbook_ids: [id], source_ref: "R1" },
        { action: "inspect", private_playbook_ids: ["../etc"] },
      ]) {
        await assert.rejects(() => rt.dispatch("verify_my_playbook", args), (err) => err?.code === "INVALID_ARGUMENTS", JSON.stringify(args));
      }
      await assert.rejects(
        () => rt.dispatch("verify_my_playbook", { action: "inspect", private_playbook_ids: [id, "local_pb_gone"] }),
        (err) => err?.code === "PRIVATE_PLAYBOOK_NOT_FOUND" && err.data.private_playbook_id === "local_pb_gone",
      );

      const look = await callChecked(rt.dispatch, "verify_my_playbook", { action: "inspect", private_playbook_id: secondId });
      const done = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "submit",
        private_playbook_id: secondId,
        review_token: look.value.reviews[0].review_token,
        checks: makeAllOkChecks({ q1: { verdict: "fixed", note: "Quote now matches the page." } }),
        accept_closest: [look.value.reviews[0].unmatched_quotes[0].path],
      });
      assert.equal(done.value.status, "verified");
      assert.equal(done.value.applied_fixes, true);
      assert.deepEqual(quoteTexts(await readContent(secondId)), [pageSentence]);
    } finally {
      rt.close?.();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps a quote from a part of the page only scripts show, once the reviewer marks it", async () => {
    const tmpDir = makeTempDir("qw-verify-footnote-");
    const body = "Ad groups with 5 to 10 ads earned 3% more than the average.";
    const footnote = "Example Board data, January to July 2025, 1,200 ad groups.";
    const html = `<!doctype html><html><head><title>Ads for January</title></head><body><article><h1>Ads for January</h1>
      <p>${body}<sup>9</sup></p></article><script type="application/json">${JSON.stringify({ footnotes: [footnote] })}</script></body></html>`;
    const rt = createLocalRuntime({
      dbPath: join(tmpDir, "quietwinners.db"),
      playbooksDir: join(tmpDir, "playbooks"),
      viewerOrigin: "http://127.0.0.1:3478",
      now: () => new Date("2026-12-27T08:00:00.000Z"),
      fetchOptions: { fetchImpl: async (url) => makeHtmlResponse(html, { url: String(url) }), allowPrivateHosts: true },
    });
    try {
      const created = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Put 5 to 10 ads in one group",
        summary: "Make a few versions of each ad and keep 5 to 10 in a group.",
        content: makeActivePlaybookContent({
          why_it_works: undefined,
          why_it_works_quotes: undefined,
          proof: [{
            subject: "Example Board",
            outcome: "positive",
            takeaway: "Across 1,200 ad groups, those with 5 to 10 ads earned 3% more than the average.",
            quotes: [{ ref: "R1", text: body }, { ref: "R1", text: footnote }],
          }],
        }),
      });
      const id = created.value.private_playbook_id;
      const inspected = await callChecked(rt.dispatch, "verify_my_playbook", { action: "inspect", private_playbook_id: id });
      const [review] = inspected.value.reviews;
      assert.deepEqual(review.unmatched_quotes.map((q) => q.path), ["content.proof[0].quotes[1]"]);
      assert.match(review.unmatched_quotes[0].detail, /keep them and set from_image to true/);

      const marked = { ref: "R1", text: footnote, from_image: true };
      const verified = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "submit",
        private_playbook_id: id,
        review_token: review.review_token,
        checks: makeAllOkChecks({ q4: { verdict: "fixed", note: "Marked the footnote with the sample size.", source_evidence: [marked] } }),
        patch: { update_proof: [{ index: 0, quotes: [{ ref: "R1", text: body }, marked] }] },
      });
      assert.equal(verified.value.status, "verified");
      assert.deepEqual(verified.value.quote_summary, {
        total: 2, matched: 1, not_found: 0, from_image: 1, source_unfetchable: 0, bad_source_url: 0,
      });
      const saved = (await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: id })).value.playbook.content;
      assert.deepEqual(saved.proof[0].quotes, [{ ref: "R1", text: body }, marked]);
    } finally {
      rt.close?.();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("enforces batch-save grace, stale catch-up nudging capped at 2 nudges, and releases URL after 2 unanswered nudges", async () => {
    const tmpDir = makeTempDir("qw-verify-nudges-");
    const playbooksDir = join(tmpDir, "playbooks");
    let nowMs = Date.parse("2026-12-21T09:00:00.000Z");

    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      viewerOrigin: "http://127.0.0.1:3478",
      now: () => new Date(nowMs),
    });

    try {
      const pb1 = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "First batch tactic from article",
        summary: "First tactic.",
        content: makeActivePlaybookContent(),
      });
      const id1 = pb1.value.private_playbook_id;

      // Sibling save 2 minutes later (within 10-min grace) must NOT nudge pb1.
      nowMs += 2 * 60 * 1000;
      const pb2 = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Second batch tactic from same article",
        summary: "Second tactic.",
        content: makeActivePlaybookContent(),
      });
      assert.equal(pb2.value.pending_verification_ids, undefined);
      assert.equal(rt.siteResearch.getPlaybookVerification(id1).nudgeCount, 0);

      // Advance 15 minutes past grace -> saving a draft surfaces pb1 and pb2 as catch-up nudge #1.
      nowMs += 15 * 60 * 1000;
      const draft1 = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Later unrelated draft 1",
        content: {
          entry_kind: "tactic",
          knowledge_status: "idea",
          tags: [],
          notes: "Idea one.",
          sources: [],
        },
      });
      assert.deepEqual(draft1.value.pending_verification_ids, [id1, pb2.value.private_playbook_id]);
      assert.equal(rt.siteResearch.getPlaybookVerification(id1).nudgeCount, 1);

      // Advance 6 minutes past read cooldown -> reading pb1 triggers nudge #2 and still withholds url.
      nowMs += 6 * 60 * 1000;
      const readNudge2 = await callChecked(rt.dispatch, "get_my_playbooks", {
        private_playbook_id: id1,
      });
      assert.equal(readNudge2.value.playbook.url, undefined);
      assert.equal(readNudge2.next[0].hint, "VERIFY_PLAYBOOK");
      assert.equal(rt.siteResearch.getPlaybookVerification(id1).nudgeCount, 2);

      // After 2 unanswered nudges, stop nudging and release url.
      nowMs += 15 * 60 * 1000;
      const readAfterCap = await callChecked(rt.dispatch, "get_my_playbooks", {
        private_playbook_id: id1,
      });
      assert.ok(readAfterCap.value.playbook.url);
      assert.equal(readAfterCap.next, undefined);
      assert.equal(rt.siteResearch.getPlaybookVerification(id1).nudgeCount, 2);

      // Next save must NOT nudge id1 anymore.
      const draft2 = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Separate newsletter onboarding draft",
        content: {
          entry_kind: "tactic",
          knowledge_status: "idea",
          tags: [],
          notes: "Idea two.",
          sources: [],
        },
      });
      assert.equal(
        (draft2.value.pending_verification_ids ?? []).includes(id1),
        false,
        "capped playbook must not be nudged a 3rd time",
      );

      // Legacy non-draft entry with NO verification row: treated as unverified, URL withheld, first read backfills row & nudges!
      const legacyCreated = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Legacy entry missing verification row",
        summary: "Simulated pre-migration entry.",
        content: makeActivePlaybookContent(),
      });
      const legacyId = legacyCreated.value.private_playbook_id;
      rt.siteResearch.db.prepare("DELETE FROM playbook_verifications WHERE private_playbook_id = ?").run(legacyId);
      assert.equal(rt.siteResearch.getPlaybookVerification(legacyId), null);

      const legacyList = await callChecked(rt.dispatch, "get_my_playbooks", { mode: "list" });
      const legacyListItem = legacyList.value.playbooks.find((p) => p.private_playbook_id === legacyId);
      assert.equal(legacyListItem.url, undefined, "list must withhold URL for legacy entry without verification row");

      const legacyRead = await callChecked(rt.dispatch, "get_my_playbooks", { private_playbook_id: legacyId });
      assert.equal(legacyRead.value.playbook.url, undefined, "first read of legacy entry must withhold URL");
      assert.equal(legacyRead.next[0].hint, "VERIFY_PLAYBOOK");
      const backfilled = rt.siteResearch.getPlaybookVerification(legacyId);
      assert.ok(backfilled, "first read of legacy entry must backfill verification row");
      assert.equal(backfilled.status, "unverified");
      assert.equal(backfilled.nudgeCount, 1);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("fetches >8 URLs, handles slow-fetch polling without duplicate requests, paginates long sources, classifies unfetchable pages, and supports offline/from_image sources", async () => {
    const tmpDir = makeTempDir("qw-verify-fetch-");
    const playbooksDir = join(tmpDir, "playbooks");
    let nowMs = Date.parse("2026-12-21T10:00:00.000Z");

    const fetchCounts = new Map();
    const slowResolvers = [];
    const longParagraphs = Array.from(
      { length: 120 },
      (_, i) => `Section ${i + 1}: ${"long source text paragraph ".repeat(20)} marker_${i + 1}.`,
    ).join("\n\n");

    const fetchImpl = async (url) => {
      const key = String(url);
      fetchCounts.set(key, (fetchCounts.get(key) ?? 0) + 1);
      if (key === "https://203.0.113.11/article") {
        await new Promise((resolve) => slowResolvers.push(resolve));
        return makeHtmlResponse(
          `<html><body><p>Slow page verified sentence.</p><p>${longParagraphs}</p></body></html>`,
          { url: key },
        );
      }
      if (key === "https://203.0.113.12/post") {
        return makeHtmlResponse("Forbidden", { status: 403, url: key });
      }
      if (key === "https://203.0.113.13/post") {
        return makeHtmlResponse("Unauthorized", { status: 401, url: key });
      }
      if (key === "https://203.0.113.14/paper.pdf") {
        return makeHtmlResponse("%PDF-1.7 binary", { contentType: "application/pdf", url: key });
      }
      if (key === "https://203.0.113.15/app") {
        return makeHtmlResponse(
          '<html><body><div id="root"></div><script src="/bundle.js"></script></body></html>',
          { url: key },
        );
      }
      const m = /^https:\/\/203\.0\.113\.20\/p(\d+)$/.exec(key);
      if (m) {
        return makeHtmlResponse(
          `<html><body><h1>Page ${m[1]}</h1><p>Unique fact from page ${m[1]}.</p></body></html>`,
          { url: key },
        );
      }
      return makeHtmlResponse("Not found", { status: 404, url: key });
    };

    // 1. Direct fetcher test: 10 unique URLs (> 8) + short-TTL cache + fallback hook.
    let fallbackCalls = 0;
    const fetcher = new LocalSourcePageFetcher({
      fetchOptions: { fetchImpl, allowPrivateHosts: true },
      waitBudgetMs: 2000,
      cacheTtlMs: 60_000,
      now: () => new Date(nowMs),
      fallbackFetcher: async (url, reason) => {
        fallbackCalls += 1;
        if (url === "https://203.0.113.15/app" && reason === "empty_shell") {
          return {
            url,
            normalizedUrl: url,
            finalUrl: url,
            status: "ok",
            title: "Fallback SPA",
            text: "Rendered SPA content from fallback.",
            detail: null,
            fetchedAt: new Date(nowMs).toISOString(),
          };
        }
        return null;
      },
    });
    const tenUrls = Array.from({ length: 10 }, (_, i) => `https://203.0.113.20/p${i + 1}`);
    const batchRes = await fetcher.fetchSourcePages(tenUrls);
    assert.equal(batchRes.status, "ready");
    assert.equal(batchRes.pages.size, 10);
    for (const u of tenUrls) {
      assert.equal(batchRes.pages.get(u).status, "ok");
      assert.equal(fetchCounts.get(u), 1);
    }
    // Cached repeat within TTL performs zero additional HTTP calls.
    const batchCached = await fetcher.fetchSourcePages(tenUrls);
    assert.equal(batchCached.status, "ready");
    for (const u of tenUrls) assert.equal(fetchCounts.get(u), 1);
    // Advance past TTL -> re-fetches cleanly.
    nowMs += 61_000;
    await fetcher.fetchSourcePages([tenUrls[0]]);
    assert.equal(fetchCounts.get(tenUrls[0]), 2);

    // Classifications + fallback hook.
    const classified = await fetcher.fetchSourcePages([
      "https://203.0.113.12/post",
      "https://203.0.113.13/post",
      "https://203.0.113.14/paper.pdf",
      "https://203.0.113.15/app",
      "not-a-valid-url",
    ]);
    assert.equal(classified.status, "ready");
    assert.equal(classified.pages.get("https://203.0.113.12/post").status, "blocked");
    assert.equal(classified.pages.get("https://203.0.113.13/post").status, "login_wall");
    assert.equal(classified.pages.get("https://203.0.113.14/paper.pdf").status, "not_text");
    assert.equal(classified.pages.get("https://203.0.113.15/app").status, "ok");
    assert.equal(classified.pages.get("not-a-valid-url").status, "bad_url");
    assert.ok(fallbackCalls >= 1);

    // SSRF guard check: literal loopback is bad_url; domain resolved to proxy reserved IP (198.18.0.1) is unreachable (not bad_url)!
    const ssrfFetcher = new LocalSourcePageFetcher({ fetchOptions: { fetchImpl } });
    const ssrfRes = await ssrfFetcher.fetchSourcePages(["http://127.0.0.1/secret"]);
    assert.equal(ssrfRes.status, "ready");
    assert.equal(ssrfRes.pages.get("http://127.0.0.1/secret").status, "bad_url");

    const proxyFetcher = new LocalSourcePageFetcher({
      fetchOptions: {
        dnsLookup: async () => [{ address: "198.18.0.1", family: 4 }],
        fetchImpl,
      },
    });
    const proxyRes = await proxyFetcher.fetchSourcePages(["https://example.com/"]);
    assert.equal(proxyRes.status, "ready");
    assert.equal(proxyRes.pages.get("https://example.com/").status, "unreachable");

    const dnsFailFetcher = new LocalSourcePageFetcher({
      fetchOptions: {
        dnsLookup: async () => {
          throw new SafeFetchError("NETWORK_ERROR", "ENOTFOUND example.invalid", "dns_lookup_failed");
        },
        fetchImpl,
      },
    });
    const dnsFailRes = await dnsFailFetcher.fetchSourcePages(["https://example.invalid/"]);
    assert.equal(dnsFailRes.status, "ready");
    assert.equal(dnsFailRes.pages.get("https://example.invalid/").status, "dns_failed");

    assert.equal(resolvePublicDns(undefined, { QUIETWINNERS_PUBLIC_DNS: "1" }), true);
    assert.equal(resolvePublicDns(undefined, { QUIETWINNERS_PUBLIC_DNS: "false" }), false);
    assert.equal(
      resolvePublicDns(undefined, { QUIETWINNERS_PUBLIC_DNS: "https://8.8.8.8/resolve" }),
      "https://8.8.8.8/resolve",
    );

    // 2. Runtime test: slow fetch returns `fetching`, deduplicates in-flight, paginates via `read_source`,
    //    and verifies mixed fetched + unfetchable + offline + from_image quotes cleanly.
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      viewerOrigin: "http://127.0.0.1:3478",
      now: () => new Date(nowMs),
      fetchOptions: { fetchImpl, allowPrivateHosts: true },
      sourcePageFetchWaitMs: 30,
    });

    try {
      const created = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Mixed sources slow-fetch verification test",
        summary: "Tests slow fetch, pagination, unfetchable sources, offline text, and image quotes.",
        content: makeActivePlaybookContent({
          why_it_works: ["Slow page explains the mechanism."],
          why_it_works_quotes: [{ ref: "R1", text: "Slow page verified sentence." }],
          proof: [
            {
              subject: "Slow Article",
              outcome: "positive",
              takeaway: "Slow page, blocked post, offline transcript, and chart image.",
              quotes: [
                { ref: "R1", text: "Slow page verified sentence." },
                { ref: "R2", text: "Quote from a 403 blocked site." },
                { ref: "R3", text: "Quote from pasted offline transcript." },
                { ref: "R1", text: "Chart bar: 42% conversion", from_image: true },
              ],
            },
          ],
          sources: [
            {
              ref: "R1",
              title: "Slow Long Article",
              author: "Author",
              publisher: "Slow Blog",
              url: "https://203.0.113.11/article",
              origin: "author_claim",
              published_at: "2026-11-01",
              verified_at: "2026-12-20",
            },
            {
              ref: "R2",
              title: "Blocked Post",
              author: "Author",
              publisher: "Blocked Site",
              url: "https://203.0.113.12/post",
              origin: "author_claim",
              published_at: "2026-11-01",
              verified_at: "2026-12-20",
            },
            {
              ref: "R3",
              title: "User Pasted Transcript",
              author: "User",
              publisher: "Pasted text",
              url: null,
              locator: "Pasted podcast transcript",
              origin: "author_claim",
              published_at: "2026-11-01",
              verified_at: "2026-12-20",
            },
          ],
        }),
      });
      const pbId = created.value.private_playbook_id;

      // First inspect times out its 30ms wait budget -> returns `fetching`!
      const fetching = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "inspect",
        private_playbook_id: pbId,
      });
      assert.equal(fetching.value.status, "fetching");
      assert.ok(fetching.value.retry_after_seconds >= 1);
      assert.deepEqual(fetching.value.pending_urls, ["https://203.0.113.11/article"]);
      assert.equal(fetching.next[0].hint, "VERIFY_PLAYBOOK");

      // Second inspect while still in flight reuses the same HTTP fetch (no duplicate request!).
      const fetching2 = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "inspect",
        private_playbook_id: pbId,
      });
      assert.equal(fetching2.value.status, "fetching");
      assert.equal(fetchCounts.get("https://203.0.113.11/article"), 1);

      // Release slow response -> next inspect returns `ready`!
      for (const resolve of slowResolvers) resolve();
      const ready = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "inspect",
        private_playbook_id: pbId,
      });
      assert.equal(ready.value.status, "ready");
      assert.equal(ready.value.reviews[0].quote_summary.matched, 2);
      assert.equal(ready.value.reviews[0].quote_summary.from_image, 1);
      assert.equal(ready.value.reviews[0].quote_summary.source_unfetchable, 2);
      assert.equal(ready.value.reviews[0].unmatched_quotes.length, 0);
      assert.equal(ready.value.reviews[0].unverified_quotes.length, 3);

      const r1Source = ready.value.reviews[0].sources.find((s) => s.ref === "R1");
      assert.equal(r1Source.truncated, true);
      assert.ok(r1Source.total_pages >= 2);
      const r2Source = ready.value.reviews[0].sources.find((s) => s.ref === "R2");
      assert.equal(r2Source.fetch_status, "blocked");
      const r3Source = ready.value.reviews[0].sources.find((s) => s.ref === "R3");
      assert.equal(r3Source.fetch_status, "offline");

      // Paginate R1 via read_source (page 1 starts at Section 1, page 2 continues, each < 40k chars, plus query).
      const p1 = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "read_source",
        private_playbook_id: pbId,
        source_ref: "R1",
        page: 1,
      });
      assert.equal(p1.value.status, "source_page");
      assert.equal(p1.value.source.page, 1);
      assert.ok(p1.value.source.content.includes("Section 1:"));
      assert.ok(JSON.stringify(p1.value).length < 40_000);

      const p2 = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "read_source",
        private_playbook_id: pbId,
        source_ref: "R1",
        page: 2,
      });
      assert.equal(p2.value.status, "source_page");
      assert.equal(p2.value.source.page, 2);
      assert.ok(p2.value.source.content.length > 0);
      assert.ok(JSON.stringify(p2.value).length < 40_000);

      const searched = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "read_source",
        private_playbook_id: pbId,
        source_ref: "R1",
        query: "marker_42",
      });
      assert.equal(searched.value.source.query_matches, 1);
      assert.ok(searched.value.source.content.includes("marker_42"));

      // Submit passes with partial_unfetchable recorded internally.
      const submitted = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "submit",
        private_playbook_id: pbId,
        review_token: ready.value.reviews[0].review_token,
        checks: makeAllOkChecks(),
      });
      assert.equal(submitted.value.status, "verified");
      assert.ok(submitted.value.url);
      assert.equal(rt.siteResearch.getPlaybookVerification(pbId).sourceState, "partial_unfetchable");
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("tells the reviewer when a page is longer than the server reads, and gives no page it does not have", async () => {
    const clauses = Array.from({ length: 900 }, (_, i) => `<p>Clause ${i}. ${"Terms a reader has to know. ".repeat(12)}</p>`);
    const html = `<html><head><title>License agreement</title></head><body>${clauses.join("")}</body></html>`;
    const tmpDir = makeTempDir("qw-verify-long-");
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir: join(tmpDir, "playbooks"),
      viewerOrigin: "http://127.0.0.1:3478",
      fetchOptions: { fetchImpl: async () => makeHtmlResponse(html), allowPrivateHosts: true, maxBytes: 100_000 },
    });
    try {
      const quotes = [{ ref: "R1", text: "Clause 3. Terms a reader has to know." }];
      const created = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "Read the whole agreement before you ship",
        summary: "Read the whole agreement before you ship.",
        content: makeActivePlaybookContent({
          why_it_works: ["The agreement says so."],
          why_it_works_quotes: quotes,
          proof: [{ subject: "Example Store", outcome: "positive", takeaway: "The agreement says so.", quotes }],
          sources: [{ ref: "R1", title: "License agreement", author: "Example Store", publisher: "Example Store", url: "https://203.0.113.21/agreement", origin: "author_claim", published_at: "2026-11-01", verified_at: "2026-12-20" }],
        }),
      });
      const id = created.value.private_playbook_id;
      const row = (await callChecked(rt.dispatch, "verify_my_playbook", { action: "inspect", private_playbook_id: id })).value.reviews[0].sources[0];
      const read = async (args) => (await callChecked(rt.dispatch, "verify_my_playbook", { action: "read_source", private_playbook_id: id, source_ref: "R1", ...args })).value.source;
      const note = `The server read only the first ${row.total_chars} characters of this source: no page or query here reaches the rest.`;
      assert.ok(row.detail.endsWith(note), row.detail);
      const last = await read({ page: row.total_pages });
      assert.equal(last.page, row.total_pages);
      assert.ok(last.content.length > 0 && last.detail.endsWith(note), last.detail);
      const past = await read({ page: row.total_pages + 1 });
      assert.equal(past.content, null);
      assert.equal(past.detail, `There is no page ${row.total_pages + 1}: this source has ${row.total_pages} page(s). ${note}`);
      const missed = await read({ query: "Clause 899." });
      assert.equal(missed.query_matches, 0);
      assert.match(missed.detail, /Only the first \d+ characters of this source were searched: the words may stand in the rest/);
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("preserves inline punctuation, table cells without pipes, <template>/<noscript> text, and reviewer unreadable_sources for zero-match JS shells", async () => {
    const html = `<html><head><title>Checkout Guide</title></head><body>
      <h2>Heading</h2>
      <p>Show total cost on the <a href="/p">product page</a>, before <strong>checkout</strong><!-- -->.</p>
      <table><tr><th>Plan</th><th>Price</th></tr><tr><td>Pro</td><td>$39/mo</td></tr></table>
      <ul><li>Item A</li><li>Item B</li></ul>
      <template data-announcement><p>Hidden template announcement banner stays verifiable.</p></template>
      <noscript><p>Noscript fallback notice stays verifiable.</p></noscript>
    </body></html>`;
    const structured = extractStructuredPageText(html, "text/html");
    assert.equal(structured.title, "Checkout Guide");
    assert.ok(structured.text.includes("# Checkout Guide"));
    assert.ok(structured.text.includes("## Heading"));
    assert.ok(structured.text.includes("Show total cost on the product page, before checkout."));
    assert.ok(structured.text.includes("Pro $39/mo"));
    assert.equal(structured.text.includes(" | "), false, "table cells must not insert pipe separators");
    assert.ok(structured.text.includes("- Item A"));
    assert.ok(structured.text.includes("Hidden template announcement banner stays verifiable."));
    assert.ok(structured.text.includes("Noscript fallback notice stays verifiable."));
    assert.ok(
      structured.text.indexOf("Show total cost") < structured.text.indexOf("Hidden template announcement"),
      "template/noscript content should append after main body text",
    );

    const visible = extractVisibleText(html, "text/html");
    assert.ok(visible.includes("Show total cost on the product page, before checkout."));
    assert.ok(visible.includes("Hidden template announcement banner stays verifiable."));

    // End-to-end JS shell (~250 chars nav/footer) flagged possible_unreadable_page and accepted via unreadable_sources.
    const tmpDir = makeTempDir("qw-verify-shell-");
    const shellUrl = "https://203.0.113.45/help-shell";
    const shellHtml = `<html><body><div id="root"></div><nav>${"Products Pricing Docs Support Sign in Help Center ".repeat(4)}</nav><footer>Copyright 2026 Example Inc. Privacy Terms Cookies.</footer><script src="/app.js"></script></body></html>`;
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir: join(tmpDir, "playbooks"),
      viewerOrigin: "http://127.0.0.1:3478",
      fetchOptions: {
        allowPrivateHosts: true,
        fetchImpl: async () => makeHtmlResponse(shellHtml, { url: shellUrl }),
      },
    });
    try {
      const created = await callChecked(rt.dispatch, "save_my_playbook", {
        action: "create",
        title: "JS shell help page verification test",
        summary: "Tests reviewer judgment on zero-match JS shells.",
        content: makeActivePlaybookContent({
          why_it_works: ["Pause rules prevent double pausing."],
          why_it_works_quotes: [{ ref: "R1", text: "Paused subscriptions cannot be paused again." }],
          proof: [
            {
              subject: "Billing Portal",
              outcome: "reference",
              takeaway: "Paused subscriptions cannot be paused again.",
              quotes: [{ ref: "R1", text: "Paused subscriptions cannot be paused again." }],
            },
          ],
          sources: [
            {
              ref: "R1",
              title: "Billing portal docs",
              author: "Docs",
              publisher: "Portal",
              url: shellUrl,
              origin: "official_doc",
              published_at: "2026-10-01",
              verified_at: "2026-12-20",
            },
          ],
        }),
      });
      const pbId = created.value.private_playbook_id;
      const ins = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "inspect",
        private_playbook_id: pbId,
      });
      assert.equal(ins.value.reviews[0].sources[0].fetch_status, "ok");
      assert.equal(ins.value.reviews[0].sources[0].possible_unreadable_page, true);

      // Without unreadable_sources -> needs_revision.
      const withoutFlag = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "submit",
        private_playbook_id: pbId,
        review_token: ins.value.reviews[0].review_token,
        checks: makeAllOkChecks(),
      });
      assert.equal(withoutFlag.value.status, "needs_revision");

      // With unreadable_sources -> verified and recorded as no_fetchable_sources!
      const withFlag = await callChecked(rt.dispatch, "verify_my_playbook", {
        action: "submit",
        private_playbook_id: pbId,
        review_token: ins.value.reviews[0].review_token,
        unreadable_sources: [
          {
            ref: "R1",
            reason: "empty_shell",
            detail: "Fetched HTML contained only navigation and footer chrome with a JS root container.",
          },
        ],
        checks: makeAllOkChecks(),
      });
      assert.equal(withFlag.value.status, "verified");
      assert.ok(withFlag.value.url);
      assert.equal(rt.siteResearch.getPlaybookVerification(pbId).sourceState, "no_fetchable_sources");
    } finally {
      rt.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }

    // SQLite v4 -> v7 migration check.
    const db = new DatabaseSync(":memory:");
    try {
      const v4 = runSqliteMigrations(db, SQLITE_MIGRATIONS.slice(0, 4));
      assert.equal(v4, 4);
      const latest = runSqliteMigrations(db);
      assert.equal(latest, LATEST_SCHEMA_VERSION);
      assert.equal(LATEST_SCHEMA_VERSION, 7);
      const cols = db.prepare("PRAGMA table_info(playbook_verifications)").all().map((c) => c.name);
      assert.ok(cols.includes("inspect_token"));
      assert.ok(cols.includes("inspect_fingerprint"));
      assert.ok(cols.includes("verified_fingerprint"));
      const teardownCols = db.prepare("PRAGMA table_info(teardowns)").all().map((c) => c.name);
      assert.ok(teardownCols.includes("timeline_json"));
    } finally {
      db.close();
    }
  });
});
