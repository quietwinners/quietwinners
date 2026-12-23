// Tests for finding a quote to be recorded when the page has the same characters with other spacing.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { findPostQuote, findQuote, numberPosts, offeredPassage, quotablePage, quoteOnPage, sameButSpacing } from "../dist/index.js";

const wordingOn = (text, quote) => quoteOnPage(quotablePage(text), quote)?.wording ?? null;
const LABEL = "Free for now \u00b7 BETAAnswers & scoring may have issues";

describe("quoteOnPage", () => {
  test("takes a quote whose spacing is all that differs, with the page's text as the one to keep", () => {
    for (const [quote, page] of [
      ["2.9% + $0.30 per successful transaction for domestic cards", "2.9% +$0.30 per successful transaction for domestic cards"],
      ["1.5% + \u20ac0.25 for standard European Economic Area cards", "1.5% +\u20ac0.25 for standard European Economic Area cards"],
      ["$29 / month", "$29/month"],
      ["$0 /mo.", "$0/mo."],
      ["Free for now \u00b7 BETA Answers & scoring may have issues", LABEL],
      ["$29 /mo $39 /mo", "$29/mo $39/mo"],
      ["April 24, 2026 \u2022 10 min read", "April 24, 2026\u202210 min read"],
      // The space may be missing from the quote just as well
      ["Start with BETAAnswers", "Start with BETA Answers"],
    ]) {
      const text = `# Plans\n\nBefore it. ${page} After it.`;
      assert.equal(findQuote(text, quote), null, `${quote} is not word for word on the page`);
      const found = quoteOnPage(quotablePage(text), quote);
      assert.equal(found?.wording, page);
      assert.equal(found.text, page);
      assert.equal(text.slice(found.start, found.start + page.length), page);
    }
  });

  test("leaves a quote that is word for word on the page as it was sent", () => {
    const found = quoteOnPage(quotablePage("Our **Pro** plan\ncosts $19 a month."), "Pro plan costs $19");
    assert.equal(found.wording, undefined);
    assert.equal(found.start, 6);
  });

  test("still turns down other punctuation, other case and other words, and offers the page's passage", () => {
    const page = quotablePage(`${LABEL}\n\nWe\u2019re on it, says the team.`);
    for (const quote of [
      "Free for now, BETA Answers & scoring may have issues",
      "Free for now \u00b7 Beta Answers & scoring may have issues",
      "Free for now \u00b7 BETA Answers and scoring may have issues",
      "Free for now \u00b7 BETA Answer & scoring may have issues",
    ]) {
      assert.equal(quoteOnPage(page, quote), null, quote);
      assert.equal(offeredPassage(page, quote)?.text, LABEL, quote);
    }
    // Where the spacing is the page's, case and the way an apostrophe is drawn do not count. Only there.
    for (const [exact, respaced] of [["we\u2019re on it", "we\u2019re onit"], ["We're on it", "We're onit"]]) {
      assert.deepEqual([quoteOnPage(page, exact)?.start, quoteOnPage(page, exact)?.wording], [LABEL.length + 2, undefined]);
      assert.equal(quoteOnPage(page, respaced), null, respaced);
    }
    assert.equal(quoteOnPage(page, "Forty thousand bakeries run on this"), null);
  });

  test("never lets two numbers run together or one fall apart", () => {
    for (const [quote, page] of [
      ["for 5 10 teams", "for 510 teams"],
      ["for 510 teams", "for 5 10 teams"],
      ["over 1 000 teams", "over 1000 teams"],
      ["over 1000 teams", "over 1\u00a0000 teams"],
      ["costs $5. 10 teams use it", "costs $5.10 teams use it"],
      ["seats: 5, 10 or 20", "seats: 5,10 or 20"],
      ["1 1/2 hours a day", "11/2 hours a day"],
      ["\u0665 \u0661\u0660 teams", "\u0665\u0661\u0660 teams"],
      // The passage would start or end inside a number of the page
      ["10 teams", "510teams"],
      ["000 teams", "1,000teams"],
      ["from $ 29", "from $290"],
      ["from $ 29", "from $29.90"],
    ]) {
      assert.equal(wordingOn(`Built ${page}`, quote), null, `${quote} on "${page}"`);
    }
    // Numbers that stay the same numbers are not in the way
    for (const [quote, page] of [
      ["24 / 7 support", "24/7support"],
      ["5 - 10 teams", "5-10teams"],
      ["100 GB for 5 %", "100GBfor5%"],
      ["costs $29. Billed yearly", "costs$29.Billedyearly"],
    ]) {
      assert.equal(wordingOn(`Built ${page}`, quote), page);
    }
    // A mark that takes no room does not split a number
    assert.equal(wordingOn("over 1\u200b000 teams", "over 1000teams"), "over 1000 teams");
    assert.equal(wordingOn("over 1\u200b000 teams", "over 1 000 teams"), null);
    // The first place reads as another number, the second one is right
    const found = quoteOnPage(quotablePage("510teams, later 10teams"), "10 teams");
    assert.deepEqual([found.wording, found.start], ["10teams", 16]);
  });

  test("counts whitespace of every kind as spacing, and the marks that take no room", () => {
    for (const space of ["\t", "\n", "\r\n", "\n\n\n", "\u00a0", "\u2003", "\u2009", "\u202f", "\u3000", " \u200b ", "\u00a0 \u200e"])
      assert.equal(wordingOn(`${LABEL}${space}today`, "BETA Answers & scoring may have issues today"), "BETAAnswers & scoring may have issues today", encodeURI(space));
    for (const mark of ["\u00ad", "\u200b", "\u2060", "\ufeff", "\u200e", "\u200f", "\u2068"])
      assert.equal(wordingOn(`Daten${mark}schutz ist wichtig`, "Datenschutz ist wichtig"), "Datenschutz ist wichtig", encodeURI(mark));
    // Joiners change what a reader sees, so they are characters
    assert.equal(wordingOn("\u{1f468}\u200d\u{1f469} plans", "\u{1f468}\u{1f469} plans"), null);
  });

  test("reads text that is written without spaces, or spaced around Latin words", () => {
    const page = "\u5171 10 \u4e07\u7528\u6237\uff0c\u6bcf\u5929\u90fd\u5728\u7528 Acme\u3002";
    assert.equal(wordingOn(page, "\u517110\u4e07\u7528\u6237\uff0c\u6bcf\u5929\u90fd\u5728\u7528Acme"), "\u5171 10 \u4e07\u7528\u6237\uff0c\u6bcf\u5929\u90fd\u5728\u7528 Acme");
    assert.equal(wordingOn("\u306f\u3058\u3081\u306e\u4e09\u65e5\u9593\u306f\u7121\u6599\u3067\u3059", "\u306f\u3058\u3081\u306e \u4e09\u65e5\u9593 \u306f\u7121\u6599"), "\u306f\u3058\u3081\u306e\u4e09\u65e5\u9593\u306f\u7121\u6599");
  });

  test("looks past Markdown, and past a line that only looks like a list item", () => {
    assert.equal(wordingOn("**2.9%** +**$0.30** per [card sale](https://example.org/5)", "2.9% + $0.30 per card sale"), "2.9% +$0.30 per card sale");
    assert.equal(wordingOn("2.9%\n+ 30\u00a2\nper sale", "2.9% + 30\u00a2 per sale"), "2.9% + 30\u00a2 per sale");
    const { text, start } = quoteOnPage(quotablePage("A fee: **2.9%** +**$0.30** per sale"), "2.9% + $0.30 per");
    assert.deepEqual([text, start], ["2.9%** +**$0.30** per", 9]);
    assert.equal(wordingOn("April 24\n\u2022 10 min read", "April 24 \u2022 10 min read"), "April 24 \u2022 10 min read");
    assert.equal(wordingOn(LABEL, "\u201cBETA Answers & scoring\u201d"), "BETAAnswers & scoring");
    assert.equal(wordingOn(LABEL, "**BETA Answers** & scoring"), "BETAAnswers & scoring");
  });

  test("finds nothing for a quote without words, on an empty page, or for passages joined by an ellipsis", () => {
    for (const quote of ["", "   ", "\u200b", "? !", ". . .", "\u201c \u201d"]) {
      assert.equal(quoteOnPage(quotablePage("What ?! Well... \u201c\u201d"), quote), null, JSON.stringify(quote));
    }
    assert.equal(quoteOnPage(quotablePage(""), "BETA Answers"), null);
    assert.equal(quoteOnPage(quotablePage(" \n\u00a0\n "), "BETA Answers"), null);
    assert.equal(quoteOnPage(quotablePage(LABEL), "Free for now ... BETA Answers"), null);
  });

  test("stays fast on a very long page, and on one made to be slow", () => {
    const started = performance.now();
    const long = quotablePage(`${"Plans for every team, billed yearly. ".repeat(10_000)}${LABEL}`);
    assert.equal(quoteOnPage(long, "BETA Answers & scoring may have issues").wording, "BETAAnswers & scoring may have issues");
    assert.equal(quoteOnPage(quotablePage("1".repeat(200_000)), "1 1 1 1"), null);
    assert.equal(quoteOnPage(quotablePage("a ".repeat(100_000)), `${"aa ".repeat(160)}b`), null);
    assert.ok(performance.now() - started < 5_000);
  });
});

describe("sameButSpacing", () => {
  test("compares two whole texts the same way", () => {
    assert.equal(sameButSpacing("2.9% + $0.30", "2.9% +$0.30"), true);
    assert.equal(sameButSpacing("caf\u00e9 bar", "cafe\u0301bar"), true);
    for (const [a, b] of [["5 10", "510"], ["BETA Answers", "BetaAnswers"], ["2.9% + $0.30", "2.9% +$0.30 per sale"]])
      assert.equal(sameButSpacing(a, b), false, `${a} / ${b}`);
  });
});

describe("a quote from a post that was read", () => {
  test("follows the same rule, and is kept with the post's own spacing", () => {
    const post = { kind: "post", platform: "reddit", url: "https://www.reddit.com/r/startups/comments/1abc2de/fees/", text: "They take 2.9% +$0.30 on every sale" };
    const posts = numberPosts([post], 1);
    assert.equal(findPostQuote(posts, post.url, "2.9% + $0.30 on every sale").quote, "2.9% +$0.30 on every sale");
    assert.equal(findPostQuote(posts, post.url, "2.9% + $0.30 on Every sale"), null);
  });
});
