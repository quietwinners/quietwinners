// The site of a playbook's case is `site` in tools and `host` in stored playbooks. Going in and out only
// the name of that field changes: what the author wrote comes back exactly as it was sent.
import assert from "node:assert/strict";
import { test } from "node:test";

import { storedCaseArgs, toolCaseOutcome, withStoredCaseNames, withToolCaseNames } from "../dist/index.js";

// Text that reads like the field: a domain that ends in "proof.site", and a setting called proof.host
const PROSE = "Host the wall at https://socialproof.site and set proof.site (or proof[0].host) in the config.";

const written = {
  title: PROSE,
  content: {
    why_it_works: [PROSE],
    proof: [{ subject: "Wall", site: "socialproof.site", takeaway: PROSE, quotes: [{ ref: "R1", text: PROSE }] }],
    how_to: { steps: [{ id: "s1", title: PROSE, detail: PROSE, caution: PROSE }] },
    sources: [{ ref: "R1", url: "https://socialproof.site/host", note: PROSE }],
  },
  patch: { update_proof: [{ index: 0, site: null }], set_steps: [{ id: "s1", detail: PROSE }] },
  my_notes: { step_notes: [{ step_id: "s1", note: PROSE }] },
};

test("only the name of the field changes on the way in, and what was written comes back as it was", () => {
  const stored = storedCaseArgs("save_my_playbook", written);
  assert.deepEqual(stored.content.proof[0], { subject: "Wall", host: "socialproof.site", takeaway: PROSE, quotes: [{ ref: "R1", text: PROSE }] });
  assert.deepEqual(stored.patch.update_proof, [{ index: 0, host: null }]);
  assert.equal(stored.content.how_to.steps[0].detail, PROSE);
  assert.equal(stored.patch.set_steps[0].detail, PROSE);
  assert.deepEqual({ ...stored.content, proof: null }, { ...written.content, proof: null });

  const read = toolCaseOutcome("get_my_playbooks", { type: "ok", value: { playbook: stored } });
  assert.deepEqual(read.value.playbook, written);
  assert.deepEqual(withToolCaseNames(withStoredCaseNames(written)), written);
});

test("an error or a report names the field the way the call does, and quotes text as it is", () => {
  const refused = toolCaseOutcome("update_my_playbook", {
    type: "error",
    code: "PLAYBOOK_VALIDATION_FAILED",
    message: "INVALID_VALUE (patch.set_proof[1].host): content.proof[0].host must be a site",
    data: {
      issues: [{ code: "INVALID_VALUE", path: "content.proof[0].host", message: "content.proof[0].host must be a site; got https://socialproof.host" }],
      fields: [{ path: "patch.update_proof[2].host", problem: "patch.update_proof[2].host is not a site" }],
    },
  });
  assert.equal(refused.message, "INVALID_VALUE (patch.set_proof[1].site): content.proof[0].site must be a site");
  assert.deepEqual(refused.data.issues, [
    { code: "INVALID_VALUE", path: "content.proof[0].site", message: "content.proof[0].site must be a site; got https://socialproof.host" },
  ]);
  assert.deepEqual(refused.data.fields, [{ path: "patch.update_proof[2].site", problem: "patch.update_proof[2].site is not a site" }]);

  // A quote that did not match keeps its words; only what is said about the place is renamed
  const unmatched = { path: "content.proof[0].quotes[0]", text: PROSE, detail: "The quote of content.proof[0].host was not found." };
  assert.deepEqual(toolCaseOutcome("verify_my_playbook", { type: "ok", value: { unmatched_quotes: [unmatched] } }).value.unmatched_quotes, [
    { ...unmatched, detail: "The quote of content.proof[0].site was not found." },
  ]);
});

test("a value that is not a plain object passes through as it is", () => {
  const at = new Date("2026-12-20T00:00:00.000Z");
  const row = withToolCaseNames({ latest_stats: { updatedAt: at }, content: { proof: [{ host: "a.example", checked: at }] } });
  assert.equal(row.latest_stats.updatedAt, at);
  assert.deepEqual(row.content.proof[0], { site: "a.example", checked: at });
  assert.equal(JSON.parse(JSON.stringify(row)).latest_stats.updatedAt, "2026-12-20T00:00:00.000Z");
});

test("other tools are left alone", () => {
  const value = { type: "ok", value: { proof: [{ host: "a.example" }] } };
  assert.equal(toolCaseOutcome("get_site_research", value), value);
  assert.equal(storedCaseArgs("get_site_research", written), written);
});
