// Where evidence was seen: on a page anyone can open, or behind the sign-in of a site.
import assert from "node:assert/strict";
import test from "node:test";

import { evidenceDetail, evidenceVisibility, hasSignIn, signInFields } from "../dist/index.js";

const tested = { source: "host" };

test("a test is public or behind a sign-in as its agent says, and neither when it does not say", () => {
  for (const [loggedIn, visibility] of [
    [true, "signed_in"],
    [false, "public"],
    [undefined, null],
  ]) {
    const fields = signInFields("observation", loggedIn);
    assert.equal(fields.visibility, visibility, String(loggedIn));
    assert.equal(fields.logged_in, loggedIn);
    assert.equal(evidenceVisibility({ kind: "observation", ...fields }, tested), visibility);
  }
});

test("lines stored before agents were asked called every test public, which is not taken over", () => {
  const steps = { kind: "observation", steps: ["Opened the workspace"], visibility: "public" };
  assert.equal(evidenceVisibility(steps, tested), null);
  // Uploaded screenshots had the answer from the start
  assert.equal(evidenceVisibility({ ...steps, uploaded: true, logged_in: true }, tested), "signed_in");
  assert.equal(evidenceVisibility({ ...steps, uploaded: true, logged_in: false }, tested), "public");
});

test("what a server read or captured itself is public, archived, or data without a page", () => {
  const at = (visibility, source) => evidenceVisibility({ kind: "observation", visibility }, { source });
  for (const source of ["data_service", "site", "local", "judgment"]) {
    assert.equal(at("public", source), "public", source);
    assert.equal(at("archive", source), "archive", source);
    assert.equal(at("desk", source), "desk", source);
  }
});

test("a quote is where its agent says, and on a public page when it does not say", () => {
  assert.deepEqual(signInFields("quote", true), { logged_in: true, visibility: "signed_in" });
  assert.deepEqual(signInFields("quote", false), { logged_in: false, visibility: "public" });
  assert.deepEqual(signInFields("quote", undefined), { visibility: "public" });
  assert.equal(evidenceVisibility({ kind: "quote", logged_in: true }, tested), "signed_in");
  assert.equal(evidenceVisibility({ kind: "quote", visibility: "public" }, tested), "public");
});

test("only a yes or no counts as an answer", () => {
  for (const value of [null, "true", 1, {}])
    assert.deepEqual(signInFields("observation", value), { visibility: null }, String(value));
});

test("a line says no more than another when that one has the same answer, or when it has none", () => {
  assert.equal(hasSignIn({ logged_in: true }, undefined), true);
  assert.equal(hasSignIn({ logged_in: true }, true), true);
  assert.equal(hasSignIn({}, undefined), true);
  assert.equal(hasSignIn({}, true), false);
  assert.equal(hasSignIn({}, false), false);
  assert.equal(hasSignIn({ logged_in: false }, true), false);
});

test("evidence behind a sign-in is listed as such for whoever writes the report", () => {
  const line = { kind: "observation", steps: ["Opened the workspace"], url: "https://acme.example/app" };
  assert.equal(evidenceDetail("e1", { ...line, logged_in: true }).logged_in, true);
  for (const logged_in of [false, undefined])
    assert.ok(!("logged_in" in evidenceDetail("e1", { ...line, logged_in })));
});
