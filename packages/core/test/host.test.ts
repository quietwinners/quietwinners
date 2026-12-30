import assert from "node:assert/strict";
import test from "node:test";

import { pageKey } from "../dist/index.js";

test("one page has one key, however its address is spelled", () => {
  const same = (...addresses) => assert.equal(new Set(addresses.map(pageKey)).size, 1, addresses.join(" "));
  same("https://www.acme.example/pricing", "https://acme.example/pricing", "http://acme.example/pricing/", "https://ACME.example/pricing#plans", " https://acme.example:443/pricing ");
  same("https://acme.example", "https://www.acme.example/", "http://acme.example/");
});

test("different pages keep different keys", () => {
  const keys = [
    "https://acme.example/pricing",
    "https://acme.example/Pricing",
    "https://acme.example/pricing/teams",
    "https://acme.example/pricing?lang=de",
    "https://app.acme.example/pricing",
    "https://acme.example:8080/pricing",
    "https://wwwacme.example/pricing",
    "not an address",
  ].map(pageKey);
  assert.equal(new Set(keys).size, keys.length);
});
