// What the report says a source is: a public page, a screen behind a sign-in, or nothing when nobody
// said. In the popover of a source number and in the list of all sources.
import assert from "node:assert/strict";
import test from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import "../dist/report/lib/allLocales.js";
import { SourceCard } from "../dist/report/Citations.js";
import { reportText } from "../dist/report/lib/copy.js";
import { REPORT_LANGUAGES, uiLocaleOf } from "../dist/report/lib/langs.js";
import { pageVisibility } from "../dist/report/model.js";
import { ReportProvider } from "../dist/report/ReportContext.js";
import { savedTeardownReport } from "../dist/report/savedTeardown.js";
import { visibilityName } from "../dist/report/vocab.js";
import { exportTeardownHtml } from "../dist/ssr.js";

const HOME = "https://acme-tools.example/";
const APP = "https://acme-tools.example/app";

const quote = (id, extra) => ({
  id,
  kind: "quote",
  quote: `Words of ${id}`,
  quote_lang: "en",
  source_name: "acme-tools.example",
  url: HOME,
  title: "Acme",
  visibility: "public",
  published_at: null,
  observed_at: "2026-11-20",
  collected: false,
  ...extra,
});
const tested = (id, extra) =>
  quote(id, {
    kind: "observation",
    quote: `Steps of ${id}`,
    quote_lang: null,
    title: null,
    ...extra,
  });

const saved = (evidence, language = "en") => ({
  id: "td-1",
  site: "acme-tools.example",
  language,
  created_at: "2026-11-20T08:00:00.000Z",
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
});

/** The popover of the page these sources are on: what its head says, and each excerpt with its notes. */
function popover(evidence, { ids = evidence.map(({ id }) => id), language = "en" } = {}) {
  const { report, ledger, evidence: find } = savedTeardownReport(saved(evidence, language), language);
  const html = renderToStaticMarkup(
    createElement(
      ReportProvider,
      {
        report,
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
      createElement(SourceCard, { ids }),
    ),
  );
  const texts = (part, tag) =>
    [...(part ?? "").matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "gs"))].map(([, text]) => text);
  return {
    head: texts(/rq-pop-meta">(.*?)<\/div>/s.exec(html)?.[1], "span"),
    items: html
      .split('<li><blockquote class="rq-pop-quote"')
      .join('<li><p class="rq-pop-text"')
      .split('<li><p class="rq-pop-text"')
      .slice(1)
      .map((item) => texts(/rq-pop-notes">(.*?)<\/ul>/s.exec(item)?.[1], "li")),
  };
}

const TESTED = "Tested by your AI";

test("a test behind a sign-in is not called a public page, one that is open to all still is", () => {
  const seen = (visibility) => popover([tested("e1", { url: APP, visibility })]);
  assert.deepEqual(seen("signed_in"), { head: ["Signed-in screen"], items: [[TESTED]] });
  assert.deepEqual(seen("public"), { head: ["Public page"], items: [[TESTED]] });
});

test("a screenshot sent after signing in says so next to what it shows", () => {
  const image = tested("e1", { url: APP, quote: null, title: "Past rounds", visibility: "signed_in" });
  assert.deepEqual(popover([image]).head, ["Signed-in screen", "Past rounds"]);
});

test("nothing is claimed about a test nobody described, or about a kind this page does not know", () => {
  for (const visibility of [null, undefined, "", "members_only"]) {
    const line = { ...tested("e1", { url: APP }), visibility };
    assert.deepEqual(popover([line]), { head: [], items: [[TESTED]] }, String(visibility));
  }
});

test("on a page quoted from outside and tested after signing in, each excerpt says where it was seen", () => {
  const both = [quote("e1"), tested("e2", { visibility: "signed_in" }), quote("e3")];
  assert.deepEqual(popover(both), {
    head: ["Acme"],
    items: [
      ["Public page"],
      ["Signed-in screen", TESTED],
      ["Public page"],
    ],
  });
  // The order they are cited in makes no difference
  assert.deepEqual(popover(both, { ids: ["e2", "e1"] }).head, ["Acme"]);
  // A number that stands for some of them says where those were seen, under the name of the page
  assert.deepEqual(popover(both, { ids: ["e1", "e3"] }).head, ["Public page", "Acme"]);
  assert.deepEqual(popover(both, { ids: ["e2"] }).head, ["Signed-in screen", "Acme"]);
  // Next to a test nobody described, only the quote is known to be public
  assert.deepEqual(popover([quote("e1"), tested("e2", { visibility: null })]), {
    head: ["Acme"],
    items: [["Public page"], [TESTED]],
  });
});

test("a page elsewhere without a title goes by its address, and by the title another quote from it has", () => {
  const page = { url: "https://forum.example/thread/1", source_name: "forum.example" };
  const untitled = quote("e1", { ...page, title: null });
  const titled = quote("e2", { ...page, title: "Which label tool do you use?" });
  assert.deepEqual(popover([untitled]).head, ["Public page"]);
  const labels = (evidence) =>
    exportTeardownHtml(saved(evidence), { language: "en" })
      .split('<li class="rq-src-row"')
      .slice(1)
      .map((row) => /<span class="rq-src-title">(.*?)<\/span>/s.exec(row)[1].replace(/<svg.*?<\/svg>|<[^>]+>/gs, ""));
  assert.deepEqual(labels([untitled]).map((label) => label.endsWith("forum.example/thread/1")), [true]);
  for (const both of [[untitled, titled], [titled, untitled]]) {
    assert.deepEqual(popover(both).head, ["Public page", titled.title]);
    assert.deepEqual(labels(both).map((label) => label.endsWith(titled.title)), [true]);
  }
});

test("a quote carries no word on who found it; a test and collected data do", () => {
  const notes = (line) => popover([line]).items;
  assert.deepEqual(notes(quote("e1")), [[]]);
  assert.deepEqual(notes(tested("e1")), [[TESTED]]);
  assert.deepEqual(notes(quote("e1", { collected: true })), [["Collected by Quiet Winners"]]);
  // Reports that are not from a reader's own agent say nothing about it
  assert.deepEqual(notes(quote("e1", { collected: undefined })), [[]]);
  const trail = exportTeardownHtml(saved([quote("e1"), tested("e2")]), { language: "en" }).split('<ul class="rq-src-trail">')[1];
  const [first, second] = trail.split("</li>");
  assert.match(first, /Words of e1”<\/blockquote>$/);
  assert.match(second, /Steps of e2<\/p><p class="rq-src-meta"><span>Tested by your AI<\/span><\/p>$/);
});

test("the list of all sources keeps the ids an agent cites by out of what readers see", () => {
  const evidence = [
    quote("e1", { quote: "Bakers love it" }),
    quote("e2", { quote: null }),
    tested("e3", { quote: "Printed a label" }),
    tested("e4", { quote: null, url: APP, visibility: "signed_in" }),
  ];
  const rows = exportTeardownHtml(saved(evidence), { language: "en" })
    .split('<li class="rq-src-row"')
    .slice(1);
  assert.equal(rows.length, 2);
  for (const row of rows) assert.doesNotMatch(row.replace(/<[^>]+>/g, " "), /\be\d+\b/);
  // Each excerpt still tells which evidence it is. One with neither text nor a note gets no entry.
  const entries = rows.map((row) =>
    [...row.matchAll(/<li data-evidence="(e\d+)">(.*?)<\/li>/gs)].map(([, id, html]) => [
      id,
      html.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
    ]),
  );
  assert.deepEqual(entries, [
    [
      ["e1", ["“Bakers love it”"]],
      ["e3", ["Printed a label", TESTED]],
    ],
    [["e4", [TESTED]]],
  ]);
  assert.match(rows[0], /3 excerpts/);
});

test("the list of all sources marks what is behind a sign-in, for the page or for the excerpt", () => {
  const rows = (evidence) =>
    exportTeardownHtml(saved(evidence), { language: "en" })
      .split('<li class="rq-src-row"')
      .slice(1)
      .map((row) => {
        const [page, trail = ""] = row.split('<ul class="rq-src-trail">');
        return [page.includes("Signed-in screen"), trail.split("Signed-in screen").length - 1];
      });
  const signedIn = tested("e2", { visibility: "signed_in" });
  assert.deepEqual(rows([{ ...signedIn, url: APP }]), [[true, 0]]);
  assert.deepEqual(rows([quote("e1"), signedIn]), [[false, 1]]);
  assert.deepEqual(rows([quote("e1"), tested("e2", { visibility: "public" })]), [[false, 0]]);
});

test("pages agree on what they are only when all of their sources do", () => {
  const all = (...kinds) => pageVisibility(kinds.map((visibility) => ({ visibility })));
  assert.equal(all("public", "public"), "public");
  assert.equal(all("signed_in"), "signed_in");
  assert.equal(all("public", "signed_in"), null);
  assert.equal(all("public", null), null);
  assert.equal(all(null, null), null);
  assert.equal(all(), null);
});

test("every language has a name for it that is not the one of a public page", () => {
  assert.equal(REPORT_LANGUAGES.length, 7);
  for (const { code, ui_locale: locale } of REPORT_LANGUAGES) {
    const name = visibilityName("signed_in", locale);
    assert.equal(name, reportText(locale)("visibility.signed_in"));
    assert.ok(name && name !== visibilityName("public", locale), code);
    assert.deepEqual(popover([tested("e1", { visibility: "signed_in" })], { language: code }).head, [name]);
  }
  for (const kind of [null, undefined, "desk", "members_only", "constructor"])
    assert.equal(visibilityName(kind, "en"), "", String(kind));
});
