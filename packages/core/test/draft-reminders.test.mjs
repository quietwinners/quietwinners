// Reminders on how a draft reads: each comes up when it should, names everything it is about in one
// entry, and is gone once the draft is mended.
import assert from "node:assert/strict";
import test from "node:test";

import { checkLengths, draftReminders, lengthLimits, sentScreenshots, uploadedEvidenceLine } from "../dist/index.js";

const PLAN = "plan_1";
const words = (n) => Array.from({ length: n }, () => "word").join(" ");
const target = (key, language = "en") => lengthLimits(language).chapters[key];
const chapter = (key, ...bodies) => ({
  key,
  title: key,
  sections: bodies.map((body, i) => ({ heading: `Section ${i}`, body })),
});
/** A chapter long enough to say nothing about, with `lead` in front. */
const full = (key, lead = "") => chapter(key, `${lead}\n\n${words(target(key))}`);
const figure = (id, chapterKey, extra) => ({ id, chapter: chapterKey, kind: "table", title: id, ...extra });

const remind = (draft, { screenshots = [], ready = true, language = "en" } = {}) =>
  draftReminders(draft, { lengths: checkLengths(draft, language).lengths, screenshots, ready });
const codes = (reminders) => reminders.map(({ code }) => code);

test("a chapter under half its target is named with its count, and one at half or without a target is not", () => {
  const draft = {
    chapters: [
      chapter("overview", words(target("overview") / 2)),
      chapter("growth", words(200), words(100)),
      chapter("entry", words(10)),
      chapter("extra", words(5)),
    ],
  };
  const [reminder, ...rest] = remind(draft);
  assert.deepEqual(rest, []);
  assert.deepEqual([reminder.code, reminder.path], ["CHAPTER_SHORT", "chapters"]);
  assert.ok(
    reminder.problem.includes(`\`growth\` (300 of ${target("growth")} words), \`entry\` (10 of ${target("entry")} words).`),
    reminder.problem,
  );
  assert.ok(!/overview|extra/.test(reminder.problem), reminder.problem);
  assert.match(reminder.problem, /only a reminder/);
});

test("lengths are counted the way the language is, without evidence ids and figure links", () => {
  const half = target("demand", "zh-Hans") / 2;
  const body = (n) => `${"\u5b57".repeat(n)}[e1, e2] [fig:prices]`;
  const draft = (n) => ({ chapters: [chapter("demand", body(n))] });
  assert.deepEqual(remind(draft(half), { language: "zh-Hans" }), []);
  const [short] = remind(draft(half - 1), { language: "zh-Hans" });
  assert.ok(short.problem.includes(`\`demand\` (${half - 1} of ${half * 2} chars)`), short.problem);
});

test("a figure is introduced by a link in a paragraph before it, in its own section", () => {
  const introduced = [
    "Most visits are direct ([fig:visits]).\n\n[fig:visits]\n\nThat fits word of mouth.",
    // The page draws the figure after the first paragraph that links to it
    "Most visits are direct ([fig:visits]).\n\nThe rest is search.\n\n[fig:visits]",
    "Three sources matter:\n- direct visits ([fig:visits])\n- search\n\n[fig:visits]",
  ];
  for (const lead of introduced)
    assert.deepEqual(remind({ chapters: [full("growth", lead)], figures: [figure("visits", "growth")] }), [], lead);

  const both = "Visits rise while ads stay flat ([fig:visits], [fig:ads]).\n\n[fig:visits]\n\n[fig:ads]";
  assert.deepEqual(remind({ chapters: [full("growth", both)] }), []);

  const missed = [
    "Most visits are direct.\n\n[fig:visits]",
    "Most visits are direct.\n\n[fig:visits]\n\nThis share ([fig:visits]) is high.",
    "[fig:visits]\n\nMost visits are direct.",
  ];
  for (const lead of missed) assert.deepEqual(codes(remind({ chapters: [full("growth", lead)] })), ["FIGURE_NOT_LINKED"], lead);
});

test("one reminder names every figure nobody introduces, by chapter, and a link in another section does not count", () => {
  const draft = {
    chapters: [
      full("demand", "Prices start at $5 ([fig:plans]).\n\n[fig:plans]\n\n[fig:voices]"),
      {
        ...full("growth"),
        sections: [
          { heading: "One", body: `Visits rise ([fig:visits]).\n\n${words(target("growth"))}` },
          { heading: "Two", body: "[fig:visits]\n\nAds are few.\n\n[fig:ads]" },
        ],
      },
    ],
  };
  const reminders = remind(draft);
  assert.deepEqual(codes(reminders), ["FIGURE_NOT_LINKED"]);
  assert.ok(reminders[0].problem.includes("`voices` in `demand`; `visits`, `ads` in `growth`."), reminders[0].problem);
  assert.ok(!reminders[0].problem.includes("plans"), reminders[0].problem);
});

const grant = (caption, planId = PLAN) => ({
  plan_id: planId,
  site: "example.com",
  ref: "r",
  url: "https://example.com/app",
  content_type: "image/png",
  caption,
  expires_at: "2026-12-01T00:10:00.000Z",
});
const sent = (no, caption, planId) => ({
  no,
  line: uploadedEvidenceLine(grant(caption, planId), { sha256: "a".repeat(64) }, new Date("2026-12-01T00:00:00Z")),
});

test("only the screenshots the agent sent for this plan count, in the order of their ids", () => {
  const evidence = [
    sent("e12", "Paywall"),
    sent("e3", "First question"),
    sent("e4", "Another teardown", "plan_2"),
    { no: "e1", line: { kind: "quote", quote: "Nice" } },
    // Captured by the server, which decides by itself what it shows
    { no: "e2", line: { kind: "observation", title: "Homepage", media_sha256: ["b".repeat(64)] } },
  ];
  assert.deepEqual(sentScreenshots(evidence, PLAN), [
    { no: "e3", caption: "First question" },
    { no: "e12", caption: "Paywall" },
  ]);
});

const screenshots = [
  { no: "e3", caption: "First question" },
  { no: "e12", caption: "Paywall" },
];
const shot = (id, ref, kind = "screenshot") => figure(id, "overview", { kind, refs: [ref] });
const linked = "It asks at once ([fig:first]).\n\n[fig:first]";

test("a screenshot no figure draws is named with what it shows, and citing it as a source is not drawing it", () => {
  const draft = {
    chapters: [full("overview", linked)],
    figures: [
      shot("first", "e3"),
      figure("log", "overview", { kind: "probe_log", rows: [{ label: "Paywall", cells: [{ ref: "e12" }] }] }),
      figure("voices", "overview", { kind: "quotes", refs: ["e12"] }),
    ],
  };
  const [reminder, ...rest] = remind(draft, { screenshots });
  assert.deepEqual(rest, []);
  assert.deepEqual([reminder.code, reminder.path], ["SCREENSHOT_NOT_USED", "figures"]);
  assert.ok(reminder.problem.includes("shows: e12 (Paywall)."), reminder.problem);

  const mended = { ...draft, figures: [...draft.figures, shot("paywall", "e12", "media")] };
  assert.deepEqual(remind(mended, { screenshots }), []);
  assert.deepEqual(remind(draft), [], "nothing was sent, so there is nothing to remind of");
});

test("a long caption is cut, and one that is missing leaves the id alone", () => {
  const [{ problem }] = remind(
    { chapters: [full("overview")] },
    { screenshots: [{ no: "e3", caption: "x".repeat(160) }, { no: "e4", caption: "" }] },
  );
  assert.ok(problem.includes(`e3 (${"x".repeat(80)}\u2026); e4.`), problem);
});

test("unused screenshots come up while figures are planned, and every reminder waits for a draft without errors", () => {
  const figures = [shot("first", "e3")];
  const chapters = [chapter("overview", "It asks at once.\n\n[fig:first]")];
  const onePager = { headline: "Example" };
  const all = ["CHAPTER_SHORT", "FIGURE_NOT_LINKED", "SCREENSHOT_NOT_USED"];
  for (const [draft, ready, expected] of [
    [{ figures }, false, ["SCREENSHOT_NOT_USED"]],
    [{ one_pager: onePager, figures }, false, []],
    [{ one_pager: onePager, figures, chapters }, false, []],
    [{ one_pager: onePager, figures, chapters }, true, all],
    [{ one_pager: onePager }, true, []],
    [{ one_pager: onePager, chapters: [] }, true, []],
  ])
    assert.deepEqual(codes(remind(draft, { screenshots, ready })), expected, JSON.stringify({ draft, ready }));
});
