// What the top of a report says about the research behind it: nothing when every item was covered,
// otherwise the names of the items it lacks. How many there were in all is of no use to a reader.
import assert from "node:assert/strict";
import test from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import "../dist/report/lib/allLocales.js";
import { CoverHead } from "../dist/report/CoverHead.js";
import { reportText } from "../dist/report/lib/copy.js";
import { formatList } from "../dist/report/lib/format.js";
import { REPORT_LANGUAGES } from "../dist/report/lib/langs.js";
import { questionTitle } from "../dist/report/lib/questions.js";
import { ReportProvider } from "../dist/report/ReportContext.js";
import { savedTeardownReport } from "../dist/report/savedTeardown.js";
import { exportTeardownHtml } from "../dist/ssr.js";

const LANGUAGES = REPORT_LANGUAGES.map(({ code }) => code);
const TWO = ["search.overview", "reviews_data.ratings"];
const FIVE = [...TWO, "engine.primary", "engine.site_type", "stack.fingerprint"];
const MANY = [...FIVE, "social.founder_accounts", "traffic.geo_device", "store.reviews"];

const teardown = (language, coverage) => ({
  id: "td-1",
  site: "acme-tools.example",
  language,
  created_at: "2026-11-20T08:00:00.000Z",
  // 113 items in all, a number that shows nowhere else on the page
  coverage: { questionsTotal: 113, questionsAnswered: 109, handsOn: "included", missing: [], failed: [], expired: [], ...coverage },
  one_pager: { headline: "Labels for home bakers." },
  key_facts: {},
  scorecard: null,
  chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Test", body: "Text." }] }],
  figures: [],
  data_blocks: {},
  evidence: [],
});

const deep = (ids) => ids.map((id) => `${id}@deep`);
const names = (ids, language) => ids.map((id) => questionTitle(id, language));
const plain = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replaceAll("&amp;", "&")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("\u00a0", " ");

/** The lines under the title, as text, and the label of the button among them. */
function cover(coverage, language = "en", { flat = false } = {}) {
  const { report, ledger, evidence } = savedTeardownReport(teardown(language, coverage), language);
  const html = renderToStaticMarkup(
    createElement(
      ReportProvider,
      {
        report,
        ledger,
        evidence,
        locale: language,
        page: "cover",
        access: { state: "full" },
        mediaUrl: () => "",
        mediaRemoved: () => false,
        revisions: [],
        hrefFor: () => "#",
        loadEvidence: () => {},
        flat,
      },
      createElement(CoverHead),
    ),
  );
  const lines = [...html.matchAll(/<p class="rq-byline">(.*?)<\/p>/gs)].map(([, line]) => line);
  return {
    html,
    text: plain(html),
    lines: lines.map((line) => plain(line.replace(/<button.*<\/button>/s, ""))),
    button: plain(/<button[^>]*>(.*?)<\/button>/s.exec(html)?.[1] ?? "") || null,
  };
}

test("a report that lacks nothing says when it was saved, and no more", () => {
  assert.deepEqual(cover({}).lines, ["Saved Nov 20, 2026"]);
  for (const language of LANGUAGES) {
    const { lines, button, text } = cover({}, language);
    assert.equal(lines.length, 1, language);
    assert.equal(button, null, language);
    assert.doesNotMatch(text, /113|109/, language);
  }
});

test("one or two items it lacks are named, whoever failed to cover them", () => {
  assert.deepEqual(cover({ failed: deep(["search.overview"]) }).lines, [
    "Saved Nov 20, 2026",
    "1 item not covered: Search overview",
  ]);
  assert.equal(
    cover({ missing: deep(["reviews_data.ratings"]), failed: deep(["search.overview"]) }).lines[1],
    "2 items not covered: User ratings, Search overview",
  );
  for (const language of LANGUAGES) {
    const { lines, button, text } = cover({ failed: deep(TWO) }, language);
    assert.equal(lines.length, 2, language);
    for (const name of names(TWO, language)) assert.ok(lines[1].includes(name), `${language}: ${name}`);
    assert.match(lines[1], /2/, language);
    assert.doesNotMatch(lines[1], /[{}#\u2026]/, language);
    assert.equal(button, null, language);
    assert.doesNotMatch(text, /113|109/, language);
  }
});

test("a long list folds after four names behind a button, and one name more is not worth one", () => {
  const five = cover({ failed: deep(FIVE) });
  assert.equal(five.button, null);
  assert.ok(five.lines[1].endsWith("Tech stack"), five.lines[1]);
  for (const language of LANGUAGES) {
    const { lines, button, html, text } = cover({ missing: deep(MANY) }, language);
    assert.equal(lines.length, 2, language);
    for (const name of names(MANY.slice(0, 4), language)) assert.ok(lines[1].includes(name), `${language}: ${name}`);
    for (const name of names(MANY.slice(4), language)) assert.ok(!lines[1].includes(name), `${language}: ${name}`);
    // It says how many there are, as some are out of sight
    assert.match(lines[1], /8/, language);
    assert.match(lines[1], /\u2026/, language);
    assert.equal(button, reportText(language)("Show all"), language);
    assert.match(html, /<button[^>]*aria-expanded="false"[^>]*>/, language);
    assert.doesNotMatch(text, /113|109/, language);
  }
});

test("nothing folds in a file read without scripts, where the appendix still sorts the items by reason", () => {
  for (const language of LANGUAGES) {
    const { lines, button } = cover({ missing: deep(MANY) }, language, { flat: true });
    for (const name of names(MANY, language)) assert.ok(lines[1].includes(name), `${language}: ${name}`);
    assert.doesNotMatch(lines[1], /\u2026/, language);
    assert.equal(button, null, language);
    const file = plain(
      exportTeardownHtml(
        teardown(language, {
          missing: deep(["stack.fingerprint"]),
          failed: deep(TWO),
          expired: deep(["pricing.plans"]),
        }),
        { language },
      ).replace(/<(script|style)[\s\S]*?<\/\1>/g, ""),
    );
    const t = reportText(language);
    for (const note of [
      t("Research items your AI didn't cover before saving."),
      t("Research items whose data couldn't be retrieved."),
      t("Research items whose data was outdated when saved."),
    ])
      assert.ok(file.includes(note), `${language}: ${note}`);
    assert.doesNotMatch(file, /113|109/, language);
  }
});

test("an answer that got old is still in the report, so only the appendix lists it", () => {
  for (const language of LANGUAGES)
    assert.equal(cover({ expired: deep(["pricing.plans"]) }, language).lines.length, 1, language);
});

test("a product nobody tried out is said in words, next to the items or alone", () => {
  for (const language of LANGUAGES) {
    const skipped = reportText(language)("Hands-on testing was skipped because your AI had no browser.");
    assert.deepEqual(cover({ handsOn: "skipped_no_browser" }, language).lines.slice(1), [skipped], language);
    const { lines } = cover({ handsOn: "skipped_no_browser", failed: deep(TWO) }, language);
    assert.equal(lines.length, 3, language);
    assert.equal(lines[2], skipped, language);
  }
});

test("a plain list has no word before its last name, which would read wrong ahead of the dots", () => {
  for (const language of LANGUAGES) {
    const [first, second] = ["1", "2", "3", "4"].reduce(
      ([, before], item, i, all) => [before ?? "", formatList(all.slice(0, i + 1), language, "plain")],
      ["", ""],
    );
    // The fourth name joins the way the third did
    assert.equal(second, `${first}${/2(.*)3/.exec(first)[1]}4`, language);
    assert.doesNotMatch(second, /[\p{L}]/u, language);
  }
});
