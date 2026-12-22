// Tests for locating quotes on a page and offering the closest passage when the wording differs.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { closestPassage, findQuote, locateQuote, offeredPassage, quotablePage } from "../dist/index.js";

const PAGE = quotablePage(`# How we priced the add-on

We tried three prices in one quarter. "Most teams told us they would pay $19.99 a month, not $29.99." After that, signups rose by 2,000% in the first week and cancellations fell by -25%.

Support said the page was clearer, and refunds stayed under 5.2% for the whole **autumn** season. You can read the [full notes](https://example.org/notes) in our archive.

Support also wrote that the page was slower for returning teams.`);

describe("locateQuote", () => {
  test("finds exact quotes and quotes that differ only in punctuation or spacing", () => {
    assert.equal(locateQuote(PAGE, "refunds stayed under 5.2% for the whole autumn season").kind, "exact");
    const dropped = locateQuote(PAGE, "they would pay $19.99 a month, not $29.99. After that, signups rose");
    assert.equal(dropped.kind, "same_words");
    // The page's own wording comes back, including the closing quotation mark that was dropped.
    assert.equal(dropped.text, 'they would pay $19.99 a month, not $29.99." After that, signups rose');
    assert.equal(PAGE.text.slice(dropped.start, dropped.start + 14), "they would pay");
    assert.equal(locateQuote(PAGE, "You can read the full notes , in our archive").text, "You can read the full notes in our archive.");
  });

  test("never treats a changed word, number, sign, or currency as punctuation", () => {
    for (const wrong of [
      "signups rose by 200% in the first week",
      "cancellations fell by 25%",
      "they would pay 19.99 a month",
      "refunds stayed under 52% for the whole autumn season",
      "refunds stayed over 5.2% for the whole autumn season",
    ]) {
      assert.equal(locateQuote(PAGE, wrong), null, wrong);
    }
    assert.equal(locateQuote(PAGE, "?!"), null);
  });

  test("compares Chinese, Japanese, and Korean text character by character", () => {
    const page = quotablePage("\u7b2c\u4e00\u5468\u7684\u9000\u6b3e\u7387\u4ece6%\u964d\u5230\u4e861%\uff08\u6263\u6389\u9000\u6b3e\u540e\uff09\u3002\u6ce8\u518c\u7387\u53cd\u800c\u66f4\u4f4e\u3002 \u306f\u3058\u3081\u306e\u4e09\u65e5\u9593\u306f\u7121\u6599\u3067\u3059\u3002");
    const same = locateQuote(page, "\u7b2c\u4e00\u5468\u7684\u9000\u6b3e\u7387\u4ece6%\u964d\u5230\u4e861%,\u6263\u6389\u9000\u6b3e\u540e");
    assert.equal(same.kind, "same_words");
    assert.equal(same.text, "\u7b2c\u4e00\u5468\u7684\u9000\u6b3e\u7387\u4ece6%\u964d\u5230\u4e861%\uff08\u6263\u6389\u9000\u6b3e\u540e");
    assert.equal(locateQuote(page, "\u7b2c\u4e00\u5468\u7684\u9000\u6b3e\u7387\u4ece6%\u964d\u5230\u4e862%"), null);
    assert.deepEqual(closestPassage(page, "\u7b2c\u4e00\u5468\u7684\u9000\u8d39\u7387\u4ece6%\u964d\u5230\u4e861%").differences, [
      'you wrote "\u9000\u8d39\u7387", the page says "\u9000\u6b3e\u7387"',
    ]);
  });
});

describe("closestPassage", () => {
  test("returns the page's exact wording and names each difference", () => {
    const near = closestPassage(PAGE, "After that, signups rose by 200% in the first week and cancellations fell by 25%.");
    assert.equal(near.text, "After that, signups rose by 2,000% in the first week and cancellations fell by -25%.");
    assert.deepEqual(near.differences, [
      'you wrote "by 200% in", the page says "by 2,000% in"',
      'you wrote "by 25%", the page says "by -25%"',
    ]);
    assert.equal(locateQuote(PAGE, near.text).kind, "exact", "accepting the passage must satisfy the check");
  });

  test("covers dropped, added, and replaced words, including the first and last ones", () => {
    const near = closestPassage(PAGE, "Sales said the page was much clearer, refunds stayed under 5.2% for the entire autumn period");
    assert.equal(near.text, "Support said the page was clearer, and refunds stayed under 5.2% for the whole autumn season.");
    assert.deepEqual(near.differences, [
      'you wrote "Sales said", the page says "Support said"',
      'you wrote "was much clearer", the page says "was clearer"',
      'you wrote "clearer, refunds", the page says "clearer, and refunds"',
      'you wrote "the entire autumn", the page says "the whole autumn"',
      'you wrote "autumn period", the page says "autumn season"',
    ]);
  });

  test("prefers the passage that shares the most when several start alike", () => {
    assert.equal(
      closestPassage(PAGE, "Support also wrote that this page was slower for returning teams.").text,
      "Support also wrote that the page was slower for returning teams.",
    );
  });

  test("offers nothing for text the page does not resemble", () => {
    assert.equal(closestPassage(PAGE, "Our enterprise plan doubled revenue after we moved to usage-based billing."), null);
    assert.equal(closestPassage(PAGE, "in the first week of the whole year we were in the office"), null);
    assert.equal(closestPassage(quotablePage(""), "anything at all here"), null);
    assert.equal(closestPassage(PAGE, "…"), null);
    assert.equal(closestPassage(PAGE, "word ".repeat(1_200)), null);
  });

  test("stays fast on a very long page full of repeated words", () => {
    const long = quotablePage(Array.from({ length: 4_000 }, () => PAGE.text).join("\n\n"));
    const started = performance.now();
    const near = closestPassage(long, "refunds stayed under 5.2% for a whole autumn season");
    assert.equal(near.text, "refunds stayed under 5.2% for the whole autumn season.");
    assert.ok(performance.now() - started < 5_000);
  });
});

describe("offeredPassage", () => {
  const FEES = quotablePage(`## Payments

Access a complete payments platform with simple, pay-as-you-go pricing.

2.9% + 30\u00a2

per successful transaction for domestic cards

+1.5% for international cards`);

  test("offers the page's own text, which passes the check when it is sent back", () => {
    const wrong = "2.9% + $0.30 per successful transaction for domestic cards";
    assert.equal(findQuote(FEES.text, wrong), null);
    const offered = offeredPassage(FEES, wrong);
    assert.equal(offered.text, "2.9% + 30\u00a2 per successful transaction for domestic cards");
    assert.deepEqual(offered.differences, ['you wrote "+ $0.30 per", the page says "+ 30\u00a2 per"']);
    assert.ok(findQuote(FEES.text, offered.text));
  });

  test("offers nothing when nothing on the page is similar, or the passage is too long to send", () => {
    assert.equal(offeredPassage(FEES, "Our team has grown to forty people since the spring launch"), null);
    assert.equal(offeredPassage(FEES, "\u201d ... \u201d"), null);
    assert.equal(offeredPassage(quotablePage(""), "2.9% + $0.30 per transaction"), null);
    const words = Array.from({ length: 90 }, (_, i) => `sentence${i}`);
    const long = quotablePage(words.join(" "));
    const changed = words.with(45, "another").join(" ");
    assert.ok(closestPassage(long, changed));
    assert.equal(offeredPassage(long, changed), null);
  });
});
