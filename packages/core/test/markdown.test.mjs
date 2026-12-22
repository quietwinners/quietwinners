import assert from "node:assert/strict";
import { test } from "node:test";

import { codeBlocks } from "@quietwinners/core/markdown";

const texts = (markdown) => codeBlocks(markdown).map(({ text }) => text);

test("code blocks end where CommonMark ends them", () => {
  assert.deepEqual(texts("Paste this:\n\n```text\n# Goal\nBuild it.\n```\n\nThen ship."), [
    "# Goal\nBuild it.",
  ]);
  assert.deepEqual(texts("```\none\n```\n\n~~~\ntwo\n~~~"), ["one", "two"]);
  // Only the same mark, at least as long and alone on its line, closes a block
  assert.deepEqual(texts("````md\n```inner```\n```\n````"), ["```inner```\n```"]);
  assert.deepEqual(texts("~~~\na\n```\n~~~"), ["a\n```"]);
  assert.deepEqual(texts("```\na\n``` x\n```"), ["a\n``` x"]);
  // Lines lose the indent of the opening line, never more
  assert.deepEqual(texts("  ```\n    a\n  b\nc\n  ```"), ["  a\nb\nc"]);
  assert.deepEqual(texts("```\r\na\r\n```\r\n"), ["a"]);
});

test("lines that only look like a fence open nothing", () => {
  for (const markdown of ["", "Use ```code``` here", "    ```\n    a\n    ```", "```a`b\nc"])
    assert.deepEqual(codeBlocks(markdown), []);
});

test("a block nothing closes runs to the end and says so", () => {
  assert.deepEqual(codeBlocks("```\na\nb"), [{ text: "a\nb", closed: false }]);
  assert.deepEqual(codeBlocks("```a`b\nc\n```"), [{ text: "", closed: false }]);
  assert.deepEqual(codeBlocks("```\n```"), [{ text: "", closed: true }]);
});
