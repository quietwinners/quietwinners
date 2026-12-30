import assert from "node:assert/strict";
import { test } from "node:test";

import { RPC_ERROR } from "../dist/index.js";

// Codes the MCP specification 2026-07-28 defines in the range it keeps for itself.
const SPEC_CODES = new Set([-32020, -32021, -32022]);

test("the server's own JSON-RPC error codes stay out of the ranges the protocol reserves", () => {
  for (const [name, code] of Object.entries(RPC_ERROR)) {
    assert.ok(Number.isInteger(code), `${name} is not an integer`);
    const standard = code === -32700 || (code >= -32603 && code <= -32600);
    if (standard || SPEC_CODES.has(code)) continue;
    assert.ok(code < -32768 || code > -32000, `${name} (${code}) sits in the reserved range`);
  }
  assert.equal(RPC_ERROR.RATE_LIMITED, 429);
});
