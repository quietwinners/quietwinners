// How far a playbook is proven, from the first save to the page: what each status asks for, which ones are
// checked against their sources, and what an old or made-up status gets back.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { PLAYBOOK_REVIEW_QUESTION_IDS, validateToolArguments, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";
import { buildPlaybookDetailPayload, exportLocalPlaybookPayload } from "../dist/server/dashboardApi.js";

const PAGE_URL = "https://203.0.113.10/notes";
const PAGE = `<html><head><title>What we changed</title></head><body><article>
<p>Visitors can finish a round before we ask them for an account.</p>
<p>We split traffic for four weeks: drop-off went from 68% to 59% with shipping shown on the cart page.</p>
<p>Two other shops tried the same and saw no difference at all.</p></article></body></html>`;

const source = {
  ref: "R1",
  title: "What we changed",
  author: "Example team",
  publisher: "Example Puzzle",
  url: PAGE_URL,
  origin: "author_claim",
  published_at: "2026-11-01",
  verified_at: "2026-12-20",
};
const seenCase = {
  subject: "Example Puzzle",
  outcome: "reference",
  takeaway: "Example Puzzle lets visitors finish a round before it asks for an account.",
  quotes: [{ ref: "R1", text: "Visitors can finish a round before we ask them for an account." }],
};
const measuredCase = {
  subject: "Example Shop",
  outcome: "positive",
  metric: "Drop-off 68% to 59%",
  takeaway: "Example Shop split traffic for four weeks. With shipping shown on the cart page, drop-off went from 68% to 59%.",
  quotes: [{ ref: "R1", text: "drop-off went from 68% to 59% with shipping shown on the cart page" }],
};
const written = {
  entry_kind: "tactic",
  tags: ["onboarding"],
  at_a_glance: { best_for: "Products whose first use takes a minute" },
  how_to: { steps: [{ title: "Open the first round without an account" }] },
  sources: [source],
};
const CONTENT = {
  idea: { entry_kind: "tactic", notes: "A streak counter might bring players back." },
  has_cases: { entry_kind: "tactic", proof: [seenCase], sources: [source] },
  proven: { ...written, proof: [measuredCase] },
  superseded: { entry_kind: "tactic", proof: [seenCase], sources: [source], superseded: { at: "2026-12-20", reason: "Merged." } },
};

const CONTENT_AS = (status) => ({ ...CONTENT[status], knowledge_status: status });

describe("how far a playbook is proven", () => {
  const dir = mkdtempSync(join(tmpdir(), "qw-statuses-"));
  let rt;
  before(() => {
    rt = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      playbooksDir: join(dir, "playbooks"),
      viewerOrigin: "http://127.0.0.1:3478",
      now: () => new Date("2026-12-24T08:00:00.000Z"),
      fetchOptions: {
        allowPrivateHosts: true,
        fetchImpl: async (url) => {
          const res = new Response(PAGE, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
          Object.defineProperty(res, "url", { value: String(url) });
          return res;
        },
      },
    });
  });
  after(() => {
    rt.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const call = async (tool, args) => {
    assert.equal(validateToolArguments(tool, args), null, `${tool} arguments`);
    const outcome = await rt.dispatch(tool, args);
    const reply = { ...outcome.value, ...(outcome.next?.length ? { next: outcome.next } : {}) };
    assert.equal(validateToolResult(tool, reply), null, JSON.stringify(validateToolResult(tool, reply)));
    return reply;
  };
  const save = (title, content) => call("save_my_playbook", { action: "create", title, summary: `${title}.`, content });
  const detail = async (id) => (await call("get_my_playbooks", { private_playbook_id: id })).playbook;
  const edit = async (id, args) =>
    call("update_my_playbook", {
      action: "evolve",
      private_playbook_id: id,
      base_version: (await detail(id)).base_version,
      evolution_action: "REFINE",
      change_type: "wording",
      change_reason: "Test edit",
      ...args,
    });
  const check = async (id, over = {}) => {
    const { reviews } = await call("verify_my_playbook", { action: "inspect", private_playbook_id: id });
    return call("verify_my_playbook", {
      action: "submit",
      private_playbook_id: id,
      review_token: reviews[0].review_token,
      checks: PLAYBOOK_REVIEW_QUESTION_IDS.map((question) => ({ question, verdict: "ok", note: "Read the page." })),
      ...over,
    });
  };
  const checkState = (id) => rt.siteResearch.getPlaybookVerification(id).status;

  it("saves each status as given and holds back the link only of proven ones", async () => {
    for (const [status, content] of Object.entries(CONTENT)) {
      const waits = status === "proven";
      const saved = await save(`Saved as ${status}`, { ...content, knowledge_status: status });
      assert.equal(saved.knowledge_status, status);
      assert.equal(saved.status, waits ? "pending_verification" : "saved", status);
      assert.equal(Boolean(saved.url), !waits, status);
      assert.equal(saved.next[0].hint, waits ? "VERIFY_PLAYBOOK" : "SHARE_LINK", status);
      const read = await detail(saved.private_playbook_id);
      assert.equal(read.knowledge_status, status);
      assert.equal(Boolean(read.url), !waits, `${status}, read back`);
    }
    const listed = await call("get_my_playbooks", { include_superseded: true });
    assert.deepEqual(
      Object.fromEntries(listed.playbooks.map((item) => [item.knowledge_status, Boolean(item.url)])),
      { idea: true, has_cases: true, proven: false, superseded: true },
    );
    const { audit } = await call("get_my_playbooks", { mode: "audit" });
    assert.deepEqual(
      [audit.idea_count, audit.has_cases_count, audit.proven_count, audit.superseded_count],
      [1, 1, 1, 1],
    );
  });

  it("keeps who disagrees next to the status the evidence gives", async () => {
    const objection = {
      by: "Ben Cole, who runs two shops",
      says: "Shoppers who mean to buy pay for shipping wherever they see it.",
      quotes: [{ ref: "R1", text: "Two other shops tried the same and saw no difference at all." }],
    };
    for (const status of ["idea", "has_cases", "proven"]) {
      const { private_playbook_id: id } = await save(`Disputed ${status}`, { ...CONTENT[status], sources: [source], knowledge_status: status });
      const edited = await edit(id, { change_type: "addition", patch: { append_objections: [objection] } });
      assert.equal(edited.knowledge_status, status);
      const read = await detail(id);
      assert.deepEqual([read.knowledge_status, read.content.objections], [status, [objection]]);
    }
    // There is no action for it: it is part of an ordinary edit.
    assert.match(
      JSON.stringify(validateToolArguments("update_my_playbook", { action: "evolve", private_playbook_id: "local_pb_x", evolution_action: "CONFLICT" })),
      /evolution_action/,
    );
  });

  it("files an entry without a case as the idea it is, and says so", async () => {
    const saved = await save("Cases to follow", { ...CONTENT.idea, knowledge_status: "has_cases" });
    assert.equal(saved.knowledge_status, "idea");
    assert.deepEqual(saved.normalizations, [{ field: "content.knowledge_status", from: "has_cases", to: "idea" }]);
    // The user's own runs are a case too.
    const tried = await call("save_my_playbook", {
      action: "create",
      title: "Tried once",
      summary: "Tried once.",
      content: { ...CONTENT.idea, knowledge_status: "has_cases" },
      my_notes: { runs: [{ date: "2026-12-20", outcome: "mixed", summary: "Two players came back." }] },
    });
    assert.equal(tried.knowledge_status, "has_cases");
  });

  it("does not take the old statuses or the evidence grade, and names what it takes", async () => {
    for (const status of ["draft", "active", "contested"]) {
      const problems = JSON.stringify(
        validateToolArguments("save_my_playbook", { action: "create", title: "Old", summary: "Old.", content: { ...CONTENT.idea, knowledge_status: status } }),
      );
      assert.match(problems, /content\.knowledge_status/, status);
      assert.match(problems, /idea.*has_cases.*proven.*superseded/, status);
    }
    const graded = { action: "create", title: "Old", summary: "Old.", content: { ...CONTENT.idea, knowledge_status: "idea", evidence_level: "L4" } };
    assert.match(JSON.stringify(validateToolArguments("save_my_playbook", graded)), /evidence_level/);
  });

  it("asks a proven playbook for what readers need, and nothing of a case or an idea", async () => {
    const bare = { entry_kind: "tactic", proof: [seenCase], sources: [source] };
    assert.equal((await save("Only a case", { ...bare, knowledge_status: "has_cases" })).status, "saved");
    await assert.rejects(
      () => save("Only a case, called proven", { ...bare, knowledge_status: "proven" }),
      (error) => error.code === "PLAYBOOK_VALIDATION_FAILED" && /A proven tactic needs at_a_glance\.best_for/.test(JSON.stringify(error)),
    );
  });

  it("keeps the check of a case until its text changes, and asks for none on the way", async () => {
    const { private_playbook_id: id } = await save("Checked before publishing", { ...CONTENT.has_cases, knowledge_status: "has_cases" });
    assert.equal(checkState(id), "not_required");
    assert.equal((await check(id)).status, "verified");
    assert.equal(checkState(id), "verified");
    const tagged = await edit(id, { patch: { set_tags: ["onboarding"] } });
    assert.deepEqual([tagged.status, Boolean(tagged.url), checkState(id)], ["saved", true, "verified"]);
    const reworded = await edit(id, { summary: "Another summary." });
    assert.deepEqual([reworded.status, Boolean(reworded.url), checkState(id)], ["saved", true, "not_required"]);
  });

  it("checks an entry when it moves up to proven, and lets the reviewer move it down", async () => {
    const { private_playbook_id: id } = await save("Moves up", { ...written, proof: [seenCase], knowledge_status: "has_cases" });
    const raised = await edit(id, { change_type: "addition", patch: { knowledge_status: "proven", append_proof: [measuredCase] } });
    assert.deepEqual([raised.status, raised.url], ["pending_verification", undefined]);
    const reviewed = await check(id, { patch: { knowledge_status: "has_cases" } });
    assert.deepEqual([reviewed.status, reviewed.applied_fixes, Boolean(reviewed.url)], ["verified", true, true]);
    assert.equal((await detail(id)).knowledge_status, "has_cases");
  });

  it("lets the reviewer say what a linked entry is, and what nobody can start without, in place", async () => {
    const { private_playbook_id: other } = await save("Let them read first", CONTENT_AS("has_cases"));
    const { private_playbook_id: plain } = await save("Greet them by name", CONTENT_AS("has_cases"));
    const { private_playbook_id: id } = await save("Let them play first", {
      ...written,
      proof: [seenCase],
      how_to: { ...written.how_to, prerequisites: "Do SEO first" },
      related: [other, plain].map((linked) => ({ id: linked, why: "Split from the same article." })),
      knowledge_status: "has_cases",
    });
    const before = await detail(id);
    const why = "Works where there is nothing to play, such as a newsletter.";
    const reviewed = await check(id, {
      patch: {
        append_related: [{ id: other, relation: "alternative", why }],
        set_prerequisites: "Steady traffic from search every month",
      },
    });
    assert.deepEqual([reviewed.status, reviewed.applied_fixes], ["verified", true]);
    const read = await detail(id);
    assert.deepEqual(read.content.related, [{ id: other, why, relation: "alternative" }, { id: plain, why: "Split from the same article." }]);
    assert.equal(read.content.how_to.prerequisites, "Steady traffic from search every month");
    assert.deepEqual([read.version_label, read.content.history], [before.version_label, before.content.history]);
    // What is not a link yet stays the business of whoever saves the entry
    const refused = JSON.stringify(validateToolArguments("verify_my_playbook", { action: "submit", private_playbook_id: id, patch: { set_related: [] } }));
    assert.match(refused, /set_related/);
  });

  it("corrects only the reason of a link, in a review or in an edit, and the entry stays checked", async () => {
    const { private_playbook_id: other } = await save("Show the rules first", CONTENT_AS("has_cases"));
    const { private_playbook_id: plain } = await save("Say who else is playing", CONTENT_AS("has_cases"));
    const { private_playbook_id: id } = await save("Keep the score on screen", {
      ...CONTENT_AS("proven"),
      related: [{ id: other, why: "Old words.", relation: "alternative" }, { id: plain, why: "Old words." }],
    });
    const links = async () => (await detail(id)).content.related;

    const reviewed = await check(id, { patch: { append_related: [{ id: plain, why: "Both keep a round going." }] } });
    assert.deepEqual([reviewed.status, reviewed.applied_fixes, Boolean(reviewed.url)], ["verified", true, true]);
    assert.deepEqual(await links(), [{ id: other, why: "Old words.", relation: "alternative" }, { id: plain, why: "Both keep a round going." }]);

    const edited = await edit(id, { patch: { append_related: [{ id: other, why: "Suits people who have never played." }] } });
    assert.deepEqual([edited.status, Boolean(edited.url), checkState(id)], ["saved", true, "verified"]);
    const now = [{ id: other, why: "Suits people who have never played.", relation: "alternative" }, { id: plain, why: "Both keep a round going." }];
    assert.deepEqual(await links(), now);

    for (const send of [edit, check]) {
      await assert.rejects(
        () => send(id, { patch: { append_related: [{ id: plain, why: " " }] } }),
        (error) => error.code === "PLAYBOOK_VALIDATION_FAILED" && /patch\.append_related\[0\]\.why must say how the two relate/.test(JSON.stringify(error)),
      );
    }
    // A reviewer means a link the entry has: any other id was copied wrong, also when a playbook goes by it
    const { private_playbook_id: apart } = await save("Pick a colour first", CONTENT_AS("has_cases"));
    for (const wrong of [`${plain}x`, apart]) {
      await assert.rejects(
        () => check(id, { patch: { append_related: [{ id: wrong, why: "Copied wrong." }] } }),
        (error) => error.data.issues.map((issue) => `${issue.code} ${issue.path}`).join() === "UNKNOWN_LINK patch.append_related[0].id" && error.data.issues[0].message.includes(`(${other}, ${plain})`),
      );
    }
    assert.deepEqual(await links(), now);
  });

  it("tells the reviewer what the server wrote instead of what was sent", async () => {
    const { private_playbook_id: id } = await save("Count the days", CONTENT_AS("idea"));
    const raised = await check(id, { patch: { knowledge_status: "has_cases" } });
    assert.deepEqual([raised.status, raised.normalizations], ["verified", [{ field: "content.knowledge_status", from: "has_cases", to: "idea" }]]);
    assert.equal((await detail(id)).knowledge_status, "idea");
    const tagged = await check(id, { patch: { set_tags: ["Free Trial"] } });
    assert.deepEqual(tagged.normalizations, [{ field: "content.tags[0]", from: "Free Trial", to: "free_trial" }]);
    // There is no catalog here to miss a tag from, and nothing to tell when everything was kept as sent
    const plain = await check(id, { patch: { set_tags: ["free_trial"], set_notes: "Count days, not visits." } });
    assert.deepEqual([plain.status, "normalizations" in plain, /UNKNOWN_TAG/.test(JSON.stringify([tagged, plain]))], ["verified", false, false]);
  });

  it("says where an entry in English still has em dashes, and takes it all the same", async () => {
    const dashes = (reply) =>
      (reply.quality_report?.warnings ?? [])
        .filter((issue) => issue.code === "EM_DASHES")
        .map((issue) => /own words: (.*?)\. Write none/.exec(issue.message)[1]);
    const saved = await save("Show the rules with the first round \u2014 not before", {
      ...CONTENT_AS("proven"),
      how_to: { steps: [{ title: "Open the first round", detail: "Skip the tour \u2014 it can wait." }] },
    });
    assert.deepEqual([saved.status, dashes(saved)], ["pending_verification", ["title, summary, content.how_to.steps[0].detail"]]);
    const id = saved.private_playbook_id;
    // A reviewer who overlooks one hears which, in the reply that marks the entry as checked
    const some = await check(id, { title: "Show the rules with the first round", summary: "Not before the first round." });
    assert.deepEqual([some.status, dashes(some)], ["verified", ["content.how_to.steps[0].detail"]]);
    const all = await check(id, { patch: { update_steps: [{ id: "s1", detail: "Skip the tour: it can wait." }] } });
    assert.deepEqual([all.status, dashes(all)], ["verified", []]);
    const edited = await edit(id, { patch: { set_prerequisites: "A first round \u2014 however short" } });
    assert.deepEqual([edited.status, dashes(edited)], ["pending_verification", ["content.how_to.prerequisites"]]);
  });

  it("holds the link again after a rollback to a proven version that was never checked", async () => {
    const { private_playbook_id: id } = await save("Goes back up", CONTENT_AS("proven"));
    const lowered = await edit(id, { change_type: "correction", patch: { knowledge_status: "has_cases", set_proof: [seenCase] } });
    assert.deepEqual([lowered.status, Boolean(lowered.url), checkState(id)], ["saved", true, "not_required"]);
    const back = await call("update_my_playbook", { action: "rollback", private_playbook_id: id, base_version: 2, rollback_to_version: 1 });
    assert.deepEqual([back.knowledge_status, Boolean(back.url), checkState(id)], ["proven", false, "unverified"]);
    assert.equal(back.next[0].hint, "VERIFY_PLAYBOOK");
  });

  it("finds playbooks by what they say, not by the name of their status", async () => {
    await save("Streaks bring players back", { ...CONTENT.idea, notes: "Count days in a row.", knowledge_status: "idea" });
    const titles = async (query) =>
      (await call("search_playbooks", { mode: "list", query })).playbooks.map((item) => item.title).filter((title) => title.startsWith("Streaks"));
    assert.deepEqual(await titles("idea"), []);
    assert.deepEqual(await titles("streaks"), ["Streaks bring players back"]);
  });

  it("reads a file with a status it does not know as an idea, and says what the status can be", async () => {
    const { private_playbook_id: id } = await save("Hand-edited entry", CONTENT_AS("has_cases"));
    const file = join(dir, "playbooks", `${id.replace(/^local_pb_/, "")}.yaml`);
    const text = readFileSync(file, "utf8");
    assert.match(text, /knowledge_status: has_cases/);
    writeFileSync(file, text.replace("knowledge_status: has_cases", "knowledge_status: active"));
    const listed = await call("get_my_playbooks", {});
    assert.equal(listed.playbooks.find((item) => item.private_playbook_id === id).knowledge_status, "idea");
    const { audit } = await call("get_my_playbooks", { mode: "audit" });
    assert.match(JSON.stringify(audit.issues), /Invalid knowledge_status \\"active\\"; allowed values: idea, has_cases, proven, superseded/);
  });

  it("shows the status in words on the page's data and in the exported text", async () => {
    const { private_playbook_id: id } = await save("Goes to the page", { ...CONTENT.has_cases, knowledge_status: "has_cases" });
    const page = await buildPlaybookDetailPayload(rt, id);
    assert.equal(page.playbook.knowledgeStatus, "has_cases");
    const exported = await exportLocalPlaybookPayload(rt, id, "md");
    assert.match(JSON.stringify(exported), /\*\*Status:\*\* From experience/);
    assert.doesNotMatch(JSON.stringify(exported), /\*\*Evidence:\*\*/);
  });
});
