import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { hasHalfTheWords, rankPlaybooksByWords, searchPlaybookWords } from "../dist/index.js";

const TAG_NAMES = [
  ["paywall", "Paywalls", "\u4ed8\u8d39\u5899\u4f18\u5316"],
  ["cold email", "Cold email", "\u51b7\u90ae\u4ef6"],
  ["public relations", "PR", "\u516c\u5173\u4f20\u64ad"],
  ["ab testing", "A/B testing"],
];
const doc = (title, { tags = "", body = "" } = {}) => ({ title, tags, body });
/** Titles of the hits, closest first. */
const find = (query, docs) => {
  const search = searchPlaybookWords(query, docs, TAG_NAMES);
  return [...search.matches].sort((a, b) => b.score - a.score).map((match) => docs[match.at].title);
};
const hits = (query, title) => find(query, [doc(title), doc("Something else entirely")]).includes(title);

describe("looking playbooks up by words", () => {
  test("one word in common is enough, and more of them come first", () => {
    const docs = [
      doc("Lower churn with a pause button"),
      doc("Ask why people cancel", { body: "An exit survey finds the reasons for churn before they win back anyone." }),
      doc("Win back churned annual plans"),
      doc("Name the plans after outcomes"),
    ];
    assert.deepEqual(find("churn win-back annual", docs), [
      "Win back churned annual plans",
      "Ask why people cancel",
      "Lower churn with a pause button",
    ]);
  });

  test("a word few playbooks have weighs more than one most of them have", () => {
    const docs = [
      ...Array.from({ length: 8 }, (_, n) => doc(`Change the price of plan ${n}`)),
      doc("Change the wording of the dunning notice"),
    ];
    assert.equal(find("price dunning", docs)[0], "Change the wording of the dunning notice");
  });

  test("a word in the title counts for more than in a tag name, and in a tag name for more than in the text", () => {
    const docs = [
      doc("Send it on Tuesday", { body: "Works for a referral." }),
      doc("Send it on Monday", { tags: "referral" }),
      doc("Referral on Friday"),
    ];
    assert.deepEqual(find("referral", docs), ["Referral on Friday", "Send it on Monday", "Send it on Tuesday"]);
  });

  test("a hyphenated word counts once, however it is written", () => {
    const written = ["Ask for a sign-up", "Ask for a sign up", "Ask for a signup"].map((title) => doc(title));
    const { matches } = searchPlaybookWords("sign-up", [...written, doc("Something else entirely")]);
    assert.deepEqual(matches.map((match) => match.words), [1, 1, 1]);
    // The two that count their parts as words are as long as each other, so they come out even
    assert.equal(matches[0].score, matches[1].score);
  });

  test("a tag with many aliases counts a word once", () => {
    const once = doc("Aim at rivals", { tags: "paid ads" });
    const often = doc("Aim at rivals", { tags: "paid ads\npaid media\npaid acquisition\npaid traffic" });
    const { matches } = searchPlaybookWords("paid", [once, often]);
    assert.ok(matches[0].score >= matches[1].score);
  });

  test("hyphens, slashes, plurals and apostrophes make no difference", () => {
    for (const [query, title] of [
      ["pay-wall", "Move the paywall"],
      ["paywall", "Move the pay-walls"],
      ["win-back", "Win back old accounts"],
      ["winback", "Win-back emails"],
      ["paywalls", "One paywall per plan"],
      ["launch", "Two launches a year"],
      ["niches", "Pick a niche"],
      ["company", "Ask ten companies"],
      ["movies", "One movie a day"],
      ["ads", "Rewrite the ad"],
      ["A/B tests", "Run an AB test"],
      ["1,000", "The first 1000 users"],
      ["onboarding/activation", "Shorten the onboarding"],
      ["ig/tiktok", "Post the same clip on TikTok"],
      ["ai/seo", "Rank in AI answers"],
      ["tiktok", "Test hooks on IG/TikTok first"],
      ["x/twitter", "Reply to posts on Twitter"],
      ["sign-up/sign-in", "Two fields to sign up"],
      ["a/b-testing", "A/B testing with ten visitors"],
      ["7-day trial", "Give 7 days for free"],
      ["7 day", "The 7-day window"],
      ["opt-in", "Double opt in for the newsletter"],
      ["sign-ins", "One tap to sign in"],
      ["add-on", "Sell two add ons"],
      ["product-led-growth", "Product-led growth without a sales team"],
      ["7-day-trial", "Give a 7-day trial"],
      ["sign-up", "Ask one thing in a post-sign-up survey"],
      ["Q&A", "Host a Q&A every month"],
      ["Q&As", "Turn support into Q&A pages"],
      ["Q&A", "Two Q&As a month"],
      ["user's", "Ask ten users"],
      ["stripe", "Copy Stripe\u2019s docs"],
    ]) {
      assert.ok(hits(query, title), `${query} finds "${title}"`);
    }
  });

  test("words that only look alike stay apart", () => {
    for (const [query, title] of [
      ["ai", "Send one email"],
      ["ios", "A site on an io domain"],
      ["win-back", "Win the first sale"],
      ["price", "Priceless advice"],
      ["access", "Acces"],
      ["e-commerce", "Commerce is slow in summer"],
      ["3-day trial", "Run 3 tests on day one"],
      ["sign-in", "Sign the contract in person"],
      ["Q&A", "QA before each release"],
      ["don't churn", "Don't ask for the card"],
      ["don norman", "Don\u2019t ask for the card"],
      ["you're losing trials", "You're early"],
    ]) {
      assert.ok(!hits(query, title), `${query} does not find "${title}"`);
    }
  });

  test("a query that names a tag finds its other names, in any language", () => {
    assert.ok(hits("\u51b7\u90ae\u4ef6", "Warm up a cold email domain"));
    assert.ok(hits("PR", "Public relations without an agency"));
    const tagged = doc("Personalize the first line", { tags: "Cold email\n\u51b7\u90ae\u4ef6" });
    assert.deepEqual(find("\u51b7\u90ae\u4ef6", [tagged, doc("Lower churn")]), [tagged.title]);
  });

  test("a run of Chinese is read word by word, trade terms included", () => {
    // "How to raise the reply rate of cold email", "discount for paying by the year", "paywall"
    const reply = "\u51b7\u90ae\u4ef6\u56de\u590d\u7387\u600e\u4e48\u63d0\u9ad8";
    assert.ok(hits(reply, "Cold email that gets answers"));
    assert.ok(hits(reply, "\u8ba9\u56de\u590d\u7387\u7ffb\u500d"));
    assert.ok(hits("\u5b9a\u4ef7\u9875\u5e74\u4ed8\u6298\u6263", "\u7ed9\u5e74\u4ed8\u52a0\u6298\u6263"));
    assert.ok(hits("\u4ed8\u8d39\u5899", "\u628a\u4ed8\u8d39\u5899\u540e\u79fb"));
    assert.ok(hits("\u7528ai\u5199\u6587\u6848", "Ship AI features weekly"));
    // The function words in it find nothing by themselves
    assert.ok(!hits(reply, "\u600e\u4e48\u505a\u5b9a\u4ef7"));
    // "A/B test", with the Chinese and Japanese written right against the letters, on either side
    for (const written of ["A/B\u6d4b\u8bd5", "\u505aa/b\u5b9e\u9a8c", "A/B\u30c6\u30b9\u30c8"]) {
      assert.ok(hits(written, "A/B testing with ten visitors"), written);
      assert.ok(hits("ab test", `${written} 101`), written);
    }
  });

  test("Korean words are found with their endings on", () => {
    assert.ok(hits("\uc774\uba54\uc77c", "\uc774\uba54\uc77c\uc744 \ubcf4\ub0b4\uae30"));
  });

  test("the total counts playbooks with at least half of the words", () => {
    const docs = [doc("pricing page annual discount"), doc("pricing page"), doc("pricing")];
    const counted = (query) => {
      const search = searchPlaybookWords(query, docs);
      return search.matches.filter((match) => hasHalfTheWords(match, search)).length;
    };
    assert.equal(counted("pricing"), 3);
    assert.equal(counted("pricing annual"), 3);
    assert.equal(counted("pricing page annual"), 2);
    assert.equal(counted("pricing page annual discount"), 2);
    assert.equal(counted("pricing page annual discount anchor"), 1);
  });

  test("playbooks that share a word or two are listed after closer ones, never on their own", () => {
    const rank = (query, docs) => {
      const { hits: found, close } = rankPlaybooksByWords(docs, query, (item) => ({ ...item, status: "idea" }));
      return { titles: found.map((item) => item.title), close: close.size };
    };
    const docs = [doc("Chart your churn"), doc("Pricing page chart")];
    assert.deepEqual(rank("kubernetes helm chart", docs), { titles: [], close: 0 });
    assert.deepEqual(rank("pricing chart anchor", docs), { titles: ["Pricing page chart", "Chart your churn"], close: 1 });
    // Of one or two words, any one will do
    assert.deepEqual(rank("helm chart", docs).close, 2);
  });

  test("nothing to look up, or nothing to look in, finds nothing", () => {
    for (const query of ["", "   ", "how to do it", "?!", "a", "what's it doesn't do", "\u7684"]) {
      assert.deepEqual(searchPlaybookWords(query, [doc("How to do it")]).matches, [], JSON.stringify(query));
    }
    assert.equal(searchPlaybookWords("how to do it", [doc("Pricing")]).words, 0);
    assert.deepEqual(searchPlaybookWords("pricing", []), { words: 1, matches: [] });
    assert.deepEqual(searchPlaybookWords("roadshow", [doc("Pricing")]), { words: 1, matches: [] });
  });

  test("a long question costs no more than its first words", () => {
    const search = searchPlaybookWords(Array.from({ length: 200 }, (_, n) => `word${n}`).join(" "), [doc("word0 word199")]);
    assert.ok(search.words <= 24);
    assert.equal(search.matches[0].words, 1);
  });
});
