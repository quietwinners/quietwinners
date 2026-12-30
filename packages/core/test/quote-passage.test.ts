// Tests for locating quotes on a page and offering the closest passage when the wording differs.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { closestPassage, findQuote, locateQuote, passageOf, quotablePage } from "../dist/index.js";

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

describe("passageOf", () => {
  const UPDATE = `Acme update, three weeks in.

MRR: from $454 to $1,201. Paying subscriptions: 82.

- The first label is **free in full**. Before, people hit the limit halfway through and left.
- A short survey at sign-up: \u201cas many people come from chatbots as from search\u201d.

What still doesn't work: most people make one label and never come back. That's the next problem.`;
  const at = (words) => passageOf(UPDATE, words);

  test("finds words anywhere in a text, in the text's own writing, and says where it goes on", () => {
    assert.deepEqual(at("Most people make one label and never come back"), {
      text: "most people make one label and never come back",
      before: true,
      after: true,
    });
    assert.deepEqual(at("Acme update, three weeks in."), { text: "Acme update, three weeks in.", before: false, after: true });
    assert.deepEqual(at("That's the next problem"), { text: "That's the next problem", before: true, after: false });
    assert.deepEqual(at(UPDATE), { text: UPDATE, before: false, after: false });
    // Straight quotation marks for curly ones, a line break for a space, punctuation left out
    assert.equal(at('sign-up: "as many people come from chatbots as from search"').text, "sign-up: \u201cas many people come from chatbots as from search");
    assert.equal(at("MRR from $454 to $1,201 Paying subscriptions 82").text, "MRR: from $454 to $1,201. Paying subscriptions: 82");
  });

  test("keeps the Markdown of a passage, and drops a mark the passage cuts in half", () => {
    assert.equal(at("The first label is free in full. Before").text, "The first label is **free in full**. Before");
    assert.equal(at("The first label is free").text, "The first label is free");
    assert.equal(at("halfway through and left. - A short survey").text, "halfway through and left.\n- A short survey");
  });

  test("never takes another word or number for the one quoted", () => {
    for (const wrong of [
      "most people make one label and always come back",
      "MRR: from $454 to $1,20",
      "from $454 to $1",
      "Paying subscriptions: 8",
      "most people make one labe",
      "ost people make one label",
      "?!",
      "",
    ])
      assert.equal(at(wrong), null, wrong);
    // The number is there twice, once as a part of a longer one
    assert.equal(passageOf("It was $120 at first and $12 later.", "$12").text, "$12");
    assert.deepEqual(passageOf("It was $120 at first and $12 later.", "$12 later"), { text: "$12 later", before: true, after: false });
    assert.equal(passageOf("It was $120 at first.", "$12"), null);
    // Scripts without spaces between words have no word to cut
    assert.equal(passageOf("\u591a\u6570\u4eba\u526a\u4e00\u6761\u5c31\u4e0d\u56de\u6765\u4e86", "\u526a\u4e00\u6761\u5c31\u4e0d\u56de\u6765").text, "\u526a\u4e00\u6761\u5c31\u4e0d\u56de\u6765");
  });

  test("joins several passages in the order of the text, however they are given", () => {
    const joined = "from $454 to $1,201 \u2026 most people make one label and never come back";
    for (const words of [
      "from $454 to $1,201 ... most people make one label and never come back",
      "most people make one label and never come back \u2026 from $454 to $1,201",
      ["most people make one label and never come back", "from $454 to $1,201"],
    ])
      assert.deepEqual(at(words), { text: joined, before: true, after: true }, String(words));
    // Next to each other or overlapping, they are one
    assert.equal(at(["Paying subscriptions: 82.", "MRR: from $454 to $1,201."]).text, "MRR: from $454 to $1,201. Paying subscriptions: 82.");
    assert.equal(at(["one label and never come back", "most people make one label"]).text, "most people make one label and never come back");
    // One of them not there, and there is nothing to show
    assert.equal(at("from $454 to $1,201 \u2026 nobody ever left"), null);
    assert.equal(at(["from $454 to $1,201", "nobody ever left"]), null);
    assert.equal(passageOf(UPDATE, []), null);
  });

  test("takes an ellipsis of the author for what it is, and one at the end for more to come", () => {
    const text = "Tried it... hated it. Then the export broke, and I\u2026";
    assert.deepEqual(passageOf(text, "Tried it... hated it"), { text: "Tried it... hated it", before: false, after: true });
    // A text that was cut before it was read ends in one
    assert.deepEqual(passageOf(text, "Then the export broke, and I"), { text: "Then the export broke, and I", before: true, after: true });
  });
});
