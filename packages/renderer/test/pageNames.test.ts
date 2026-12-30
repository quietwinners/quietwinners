// What the page behind a source number is called: the same in the text, in the popover and in the list
// of all sources, and clear enough to tell what it is.
import assert from "node:assert/strict";
import test from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import "../dist/report/lib/allLocales.js";
import { SourceCard, SourceList } from "../dist/report/Citations.js";
import { reportText } from "../dist/report/lib/copy.js";
import { REPORT_LANGUAGES, uiLocaleOf } from "../dist/report/lib/langs.js";
import { ReportProvider } from "../dist/report/ReportContext.js";
import { savedTeardownReport } from "../dist/report/savedTeardown.js";
import { SourceLedger } from "../dist/report/SourceLedger.js";

const HOME = "https://acme-tools.example/";
const line = (id, extra) => ({
  id,
  kind: "quote",
  quote: `Words of ${id}`,
  quote_lang: "en",
  source_name: "acme-tools.example",
  url: HOME,
  title: null,
  visibility: "public",
  published_at: null,
  observed_at: "2026-12-23",
  collected: false,
  ...extra,
});
/** What an agent did itself: a test it wrote down, or without words a screenshot. */
const tested = (id, extra) => line(id, { kind: "observation", quote_lang: null, ...extra });

const readable = (text) => text.replaceAll("\u00a0", " ").replaceAll("&#x27;", "'");
const plain = (html) => readable(html.replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]+>/g, ""));

/** The three places that name a page, for a report with these sources. */
function report(evidence, language = "en") {
  const teardown = {
    id: "td-1",
    site: "acme-tools.example",
    language,
    created_at: "2026-12-23T08:00:00.000Z",
    coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
    one_pager: { headline: "Labels for home bakers." },
    key_facts: {},
    scorecard: null,
    chapters: [
      {
        key: "growth",
        title: "Growth",
        sections: [{ heading: "Test", body: `It works [${evidence.map(({ id }) => id).join(", ")}].` }],
      },
    ],
    figures: [],
    data_blocks: {},
    evidence,
  };
  const { report: doc, ledger, evidence: find } = savedTeardownReport(teardown, language);
  const draw = (element) =>
    renderToStaticMarkup(
      createElement(
        ReportProvider,
        {
          report: doc,
          ledger,
          evidence: find,
          locale: uiLocaleOf(language),
          page: "growth",
          access: { state: "full" },
          mediaUrl: () => "",
          mediaRemoved: () => false,
          revisions: [],
          hrefFor: () => "#",
          loadEvidence: () => {},
        },
        element,
      ),
    );
  const list = (ids) => draw(createElement(SourceList, { ids }));
  return {
    /** Beside a text that cites these ids. */
    beside: (ids) => [...list(ids).matchAll(/<span class="rq-src-title" title="([^"]*)"/g)].map(([, text]) => readable(text)),
    /** The same on one line that is too short: what may be cut off, and what stays. */
    cut: (ids) =>
      [...list(ids).matchAll(/<span class="rq-src-title"[^>]*>(?:<span class="rq-src-start">(.*?)<\/span><span>(.*?)<\/span>|(.*?))<\/span>/gs)].map(
        ([, start, end, whole]) => (whole === undefined ? [start, end] : [whole]).map(readable),
      ),
    popover: (ids) =>
      [...(/rq-pop-meta">(.*?)<\/div>/s.exec(draw(createElement(SourceCard, { ids })))?.[1] ?? "").matchAll(/<span>(.*?)<\/span>/g)].map(([, text]) => readable(text)),
    ledger: () =>
      [...draw(createElement(SourceLedger)).matchAll(/<span class="rq-src-title">(.*?)<\/span><span class="rq-src-meta">/gs)].map(([, text]) => plain(text)),
    rows: () => draw(createElement(SourceLedger)).split('<li class="rq-src-row"').slice(1),
  };
}
/** Name of a page that nothing else is known about. */
const nameOf = (extra, language) => report([line("e1", extra)], language).ledger()[0];

test("a number goes by one name, whichever sources of the page are cited", () => {
  const page = { url: `${HOME}changelog` };
  const { beside, popover, ledger } = report([
    line("e1", page),
    line("e2", { ...page, title: "Changelog and release count" }),
    line("e3", { ...page, title: "What's New - Acme" }),
    line("e4", { ...page, title: "What's New - Acme" }),
  ]);
  assert.deepEqual(ledger(), ["What's New - Acme"]);
  for (const ids of [["e1"], ["e2"], ["e4", "e1"]]) {
    assert.deepEqual(beside(ids), ["What's New - Acme"], ids.join());
    assert.deepEqual(popover(ids), ["Public page", "What's New - Acme"], ids.join());
  }
  // Of titles that come up equally often, the first
  const once = report([line("e1", { title: "About" }), line("e2", { title: "About Acme" })]);
  assert.deepEqual(once.ledger(), ["About"]);
  assert.deepEqual(once.beside(["e2"]), ["About"]);
});

test("a page is not named after a test or a screenshot of it, unless nothing else names it", () => {
  const notes = [
    tested("e1", { title: "Signed-out test in a browser" }),
    tested("e2", { title: "The paywall", quote: null }),
    tested("e3", { title: "The paywall", quote: null }),
  ];
  assert.deepEqual(report([...notes, line("e4", { title: "Acme" })]).ledger(), ["Acme"]);
  assert.deepEqual(report(notes).ledger(), ["The paywall"]);
  // Another page keeps the name of its own test
  const other = report([line("e1", { title: "Acme" }), tested("e2", { url: `${HOME}app`, title: "Past rounds" })]);
  assert.deepEqual(other.ledger(), ["Acme", "Past rounds"]);
});

test("a post without a title goes by its account and its day", () => {
  const post = (url, published_at) => ({ url, published_at, source_name: new URL(url).hostname.replace("www.", "") });
  for (const [url, name] of [
    ["https://www.tiktok.com/@acme.tools/video/7688071888421063958", "TikTok @acme.tools"],
    ["https://x.com/acme_labels/status/2107360473058525625", "X @acme_labels"],
    ["https://mobile.twitter.com/acme_labels/status/1", "X @acme_labels"],
    ["https://www.youtube.com/@acme/community", "YouTube @acme"],
    ["https://www.threads.net/@acme/post/C1", "Threads @acme"],
    ["https://old.reddit.com/r/SaaS/comments/1/x/", "Reddit r/SaaS"],
  ]) {
    assert.equal(nameOf(post(url, "2026-09-21")), `${name}, Sep 21`, url);
    assert.equal(nameOf(post(url, null)), name, url);
  }
  // The year is written when it is not that of the report
  assert.equal(nameOf(post("https://x.com/acme/status/1", "2025-09-21")), "X @acme, Sep 21, 2025");
  assert.equal(nameOf(post("https://x.com/acme/status/1", "2025")), "X @acme, 2025");
  // A post quoted along with a later answer to it has the day of the post
  const thread = { url: "https://x.com/acme/status/1", source_name: "x.com" };
  const both = report([line("e1", { ...thread, published_at: "2026-10-02" }), line("e2", { ...thread, published_at: "2026-09-30" })]);
  assert.deepEqual(both.beside(["e1"]), ["X @acme, Sep 30"]);
  assert.deepEqual(both.popover(["e1"]), ["Public page", "X @acme, Sep 30"]);
  // With a title it goes by that
  assert.equal(nameOf({ ...post("https://www.reddit.com/r/SaaS/comments/1/x/", "2026-09-21"), title: "Which tool?" }), "Which tool?");
  // A path of X that is nobody's account
  assert.equal(nameOf(post("https://x.com/i/status/12", "2026-09-21")), "x.com/i/status/12");
});

test("a name that is cut off keeps the end that tells it from others like it", () => {
  const cut = (extra, language) => report([line("e1", extra)], language).cut(["e1"])[0];
  const video = { url: "https://www.tiktok.com/@acme.tools/video/1", published_at: "2026-09-21" };
  assert.deepEqual(cut(video), ["TikTok @acme.tools", ", Sep 21"]);
  assert.deepEqual(cut(video, "zh-Hans"), ["TikTok @acme.tools", "\uff0c9 \u6708 21 \u65e5"]);
  assert.deepEqual(cut({ ...video, published_at: null }), ["TikTok @acme.tools"]);
  assert.deepEqual(cut({ url: `${HOME}courses/2026-12-10` }), ["acme-tools.example/courses", "/2026-12-10"]);
  // Of a long last part, or a title, the start says more
  assert.deepEqual(cut({ url: `${HOME}blog/how-we-print-labels-for-bakers` }), ["acme-tools.example/blog/how-we-print-labels-for-bakers"]);
  assert.deepEqual(cut({ url: `${HOME}courses/2026-12-10`, title: "Course 340" }), ["Course 340"]);
});

test("other pages without a title go by their address, written so that it can be read", () => {
  assert.equal(nameOf({ url: `${HOME}courses/2026-12-10` }), "acme-tools.example/courses/2026-12-10");
  assert.equal(nameOf({ url: `${HOME}%E4%BB%B7%E6%A0%BC` }), "acme-tools.example/\u4ef7\u683c");
  assert.equal(nameOf({ url: `${HOME}100%/` }), "acme-tools.example/100%");
  const github = (repository) => ({ url: `https://github.com/${repository}`, source_name: "GitHub" });
  assert.deepEqual(report([line("e1", github("a/seed")), line("e2", github("b/pixels"))]).ledger(), ["github.com/a/seed", "github.com/b/pixels"]);
  assert.equal(nameOf({}), "Home page");
  assert.equal(nameOf({ url: "https://www.acme-tools.example" }), "Home page");
  assert.equal(nameOf({ url: "https://rival.example/", source_name: "Rival" }), "rival.example");
});

test("records and copies in an archive say what they are", () => {
  const archive = (url, source_name) => ({ url, source_name, visibility: "archive" });
  assert.equal(nameOf(archive("https://rdap.registry.example/com/v1/domain/acme-tools.example", "Domain registry record")), "Domain registry record");
  assert.equal(nameOf(archive("https://crt.example/?q=acme-tools.example", "crt.example")), "crt.example/?q=acme-tools.example");
  const copy = archive("https://web.archive.org/web/20261001081202/https://acme-tools.example/", "web.archive.org");
  assert.equal(nameOf(copy), "acme-tools.example, Oct 1, 2026");
  assert.equal(nameOf({ ...copy, title: "Acme" }), "Acme, Oct 1, 2026");
  assert.equal(nameOf({ url: null, source_name: "Domain registry record" }), "Domain registry record");
});

test("the page of an app goes by the app, and one with nothing but reviews by what it lists", () => {
  const APPLE = "https://apps.apple.com/gb/app";
  const review = (id, title, url) => line(id, { url, title, published_at: "2026-12-14", source_name: "App Store" });
  const named = (url, ...more) => report([review("e1", "Good app", url), review("e2", "Cargo fan", url), ...more]);
  // By the name in the address, also when the store dates the page itself
  for (const [url, title] of [
    [`${APPLE}/acme-labels/id1`, "Acme Labels - App Store"],
    [`${APPLE}/pok%C3%A9mon-go/id1`, "Pok\u00e9mon GO on the App Store"],
    [`${APPLE}/%E6%AF%8F%E6%97%A5%E9%AB%98%E5%B0%94%E5%A4%AB/id1`, "\u6bcf\u65e5\u9ad8\u5c14\u592b - App Store"],
    [`${APPLE}/go/id1`, "Go: the game"],
  ])
    assert.deepEqual(named(url, review("e3", title, url)).beside(["e1"]), [title], url);
  // A review can have the name in its title too, but the page itself seldom has a date
  const ACME = `${APPLE}/acme-labels/id1`;
  const angry = ["e1", "e2"].map((id) => review(id, "Acme Labels is a scam", ACME));
  assert.deepEqual(report([...angry, line("e3", { url: ACME, title: "Acme Labels" })]).beside(["e1"]), ["Acme Labels"]);
  // Without one, by what is not a review
  for (const url of [`${APPLE}/id1`, "https://play.google.com/store/apps/details?id=com.acme"]) {
    assert.deepEqual(named(url, line("e3", { url, title: "Acme Labels" })).beside(["e1"]), ["Acme Labels"], url);
    const [address] = named(url, tested("e3", { url })).ledger();
    assert.ok(url.includes(address), address);
  }
  const LIST = `${APPLE}/id1?see-all=reviews`;
  const list = named(LIST);
  assert.deepEqual([list.beside(["e2"]), list.ledger()], [["App store reviews"], ["App store reviews"]]);
  assert.equal(nameOf({ url: `${APPLE}/acme-labels/id1`, title: "Faulty", published_at: "2026-12-14" }), "App store reviews");
  for (const { code, ui_locale: locale } of REPORT_LANGUAGES)
    assert.deepEqual(report([review("e1", "Ad slop", LIST)], code).ledger(), [reportText(locale)("question.store.reviews")]);
  // The names of two pages of the same kind elsewhere are nothing special
  assert.deepEqual(report([review("e1", "First", HOME), review("e2", "Second", HOME)]).ledger(), ["First"]);
});

test("the list of all sources writes an address once, and links it", () => {
  const [titled, untitled, named, record] = report([
    line("e1", { title: "Acme" }),
    line("e2", { url: `${HOME}terms` }),
    line("e3", { url: "https://github.com/a/seed", source_name: "GitHub" }),
    line("e4", { url: null, source_name: "Domain registry" }),
  ]).rows();
  const link = (row) => [...row.matchAll(/<a class="rq-ledger-link" href="([^"]+)"[^>]*>(.*?)<\/a>/g)].map(([, href, text]) => [href, text]);
  const words = (row) =>
    readable(
      row
        .replace(/^[^>]*>/, "")
        .replace(/<ul class="rq-src-trail">.*/s, "")
        .replace(/<button.*?<\/button>|<svg.*?<\/svg>/gs, "")
        .replace(/<[^>]+>/g, "|"),
    )
      .split("|")
      .filter(Boolean);
  assert.deepEqual(link(titled), [[HOME, "acme-tools.example"]]);
  assert.deepEqual(words(titled), ["Acme", "acme-tools.example", "Retrieved Dec 23, 2026"]);
  assert.deepEqual(link(untitled), [[`${HOME}terms`, "acme-tools.example/terms"]]);
  assert.deepEqual(words(untitled), ["acme-tools.example/terms", "Retrieved Dec 23, 2026"]);
  assert.deepEqual(words(named), ["github.com/a/seed", "GitHub", "Retrieved Dec 23, 2026"]);
  assert.deepEqual([link(record), words(record)], [[], ["Domain registry", "Retrieved Dec 23, 2026"]]);
});
