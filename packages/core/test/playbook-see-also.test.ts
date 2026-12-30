// The playbooks a listed one links to, named next to it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { playbookSeeAlso } from "../dist/index.js";

describe("playbookSeeAlso", () => {
  const titles = new Map([
    ["a", "Ask before the first win"],
    ["b", "Ask after it"],
    ["c", "Offer a trial"],
    ["d", "Offer a refund"],
  ]);

  const links = (...ids) => ids.map((id) => ({ id }));

  it("names the ones a reader can open, in the order they were linked, and no more than three", () => {
    assert.deepEqual(playbookSeeAlso(links("b", "gone", "a"), titles), [
      { id: "b", title: "Ask after it" },
      { id: "a", title: "Ask before the first win" },
    ]);
    assert.deepEqual(playbookSeeAlso(links("gone", "a", "b", "c", "d"), titles).map((item) => item.id), ["a", "b", "c"]);
  });

  it("says nothing when there is nothing to open", () => {
    assert.deepEqual(playbookSeeAlso([], titles), []);
    assert.deepEqual(playbookSeeAlso(links("gone"), titles), []);
    assert.deepEqual(playbookSeeAlso(links("a"), new Map()), []);
  });

  it("keeps a long title short", () => {
    const [linked] = playbookSeeAlso(links("long"), new Map([["long", "word ".repeat(60).trim()]]));
    assert.ok(linked.title.length <= 120, String(linked.title.length));
    assert.match(linked.title, /^word word/);
  });
});
