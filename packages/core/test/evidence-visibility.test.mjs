// Where evidence was seen: on a page anyone can open, or behind the sign-in of a site.
import assert from "node:assert/strict";
import test from "node:test";

import { evidenceDetail, evidenceVisibility, hasSignIn, signInFields } from "../dist/index.js";

const tested = { check: "observation", source: "host" };

test("a test is public or behind a sign-in as its agent says, and neither when it does not say", () => {
  for (const [loggedIn, visibility] of [
    [true, "signed_in"],
    [false, "public"],
    [undefined, null],
  ]) {
    const fields = signInFields(loggedIn, "observation");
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
  const at = (visibility, source, check) => evidenceVisibility({ visibility }, { source, check });
  for (const source of ["data_service", "site", "local", "judgment"]) {
    assert.equal(at("public", source, "observation"), "public", source);
    assert.equal(at("archive", source, "observation"), "archive", source);
    assert.equal(at("desk", source, "observation"), "desk", source);
  }
  assert.equal(at("public", "host", "verified"), "public");
});

test("a quote is public once the server found it on its page, whatever the agent said", () => {
  assert.deepEqual(signInFields(true, "verified"), { visibility: "public" });
  // The server could not read the page: the agent's word is all there is
  assert.deepEqual(signInFields(true, "host_quoted_unverified"), {
    logged_in: true,
    visibility: "signed_in",
  });
  assert.deepEqual(signInFields(undefined, "host_quoted_unverified"), { visibility: "public" });
  const later = { logged_in: true, visibility: "signed_in" };
  assert.equal(evidenceVisibility(later, { source: "host", check: "verified" }), "public");
});

test("only a yes or no counts as an answer", () => {
  for (const value of [null, "true", 1, {}])
    assert.deepEqual(signInFields(value, "observation"), { visibility: null }, String(value));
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
  assert.equal(evidenceDetail("e1", { ...line, logged_in: true }, "observation").logged_in, true);
  for (const logged_in of [false, undefined])
    assert.ok(!("logged_in" in evidenceDetail("e1", { ...line, logged_in }, "observation")));
});
