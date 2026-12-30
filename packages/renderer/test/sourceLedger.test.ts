// The list of all sources: one line for each page on narrow screens, and images by their captions.
import assert from "node:assert/strict";
import test from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import "../dist/report/lib/allLocales.js";
import { ReportProvider } from "../dist/report/ReportContext.js";
import { savedTeardownReport } from "../dist/report/savedTeardown.js";
import { FoldedRow } from "../dist/report/SourceLedger.js";
import { exportTeardownHtml } from "../dist/ssr.js";

const HOME = "https://acme-tools.example/";
const TESTED = "Tested by your AI";
const line = (id, extra) => ({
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
/** An image an agent sent: no text, and a caption where other sources have the title of their page. */
const image = (id, title, extra) => line(id, { kind: "observation", quote: null, quote_lang: null, title, ...extra });

const saved = (evidence) => ({
  id: "td-1",
  site: "acme-tools.example",
  language: "en",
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

/** The one line of a page. `arrived` is false for reports that load the text of a source on demand. */
function folded(evidence, { pointedAt = false, arrived = true } = {}) {
  const { report, ledger, evidence: find } = savedTeardownReport(saved(evidence), "en");
  return renderToStaticMarkup(
    createElement(
      ReportProvider,
      {
        report,
        ledger,
        evidence: arrived ? find : () => undefined,
        locale: "en",
        page: "appendix",
        access: { state: "full" },
        mediaUrl: () => "",
        mediaRemoved: () => false,
        revisions: [],
        hrefFor: () => "#",
        loadEvidence: () => {},
      },
      createElement(FoldedRow, { no: 1, page: evidence.map(({ id }) => id), pointedAt }),
    ),
  );
}
const text = (html) =>
  html.replace(/<[^>]+>/g, "|").replaceAll("\u00a0", " ").split("|").filter(Boolean);

test("a closed line has the title, the address, and how many excerpts it opens on", () => {
  const html = folded([line("e1"), line("e2")]);
  const [, summary, rest] = /<details><summary>(.*?)<\/summary>(.*)<\/details>/s.exec(html);
  assert.deepEqual(text(summary), ["1", "Acme", "acme-tools.example", "2 excerpts"]);
  // The excerpts are in the page all the same, where a search in it finds them
  assert.deepEqual(text(rest), ["“Words of e1”", "“Words of e2”", "Open the original", "Retrieved Nov 20, 2026"]);
});

test("a source without an address does not repeat its name", () => {
  const html = folded([line("e1", { url: null, title: null, source_name: "Domain registry" })]);
  assert.deepEqual(text(/<summary>(.*?)<\/summary>/s.exec(html)[1]), ["1", "Domain registry", "1 excerpt"]);
});

test("a link to a line opens it, and text that has not arrived is only asked for then", () => {
  assert.match(folded([line("e1")], { pointedAt: true }), /^<li class="rq-src-row" id="source-1"[^>]*><details open="">/);
  assert.match(folded([line("e1")], { arrived: false }), /<\/summary><\/details>/);
  assert.match(folded([line("e1")], { arrived: false, pointedAt: true }), /<\/summary>.*Open the original/s);
});

test("an image is listed by its caption, unless the page goes by that already", () => {
  const rows = (evidence) =>
    exportTeardownHtml(saved(evidence), { language: "en" })
      .split('<li class="rq-src-row"')
      .slice(1)
      .map((row) => ({
        title: text(/<span class="rq-src-title">(.*?)<\/span>/s.exec(row)[0]),
        entries: [...row.matchAll(/<li data-evidence="(?:e\d+)">(.*?)<\/li>/gs)].map(([, html]) => text(html)),
      }));
  assert.deepEqual(rows([line("e1"), image("e2", "The result page"), image("e3", "The paywall")]), [
    {
      title: ["Acme"],
      entries: [["\u201cWords of e1\u201d"], ["The result page", TESTED], ["The paywall", TESTED]],
    },
  ]);
  const lobby = [image("e1", "The lobby", { url: `${HOME}party` })];
  assert.deepEqual(rows(lobby), [{ title: ["The lobby"], entries: [[TESTED]] }]);
  assert.deepEqual(text(/<\/summary>(.*)<\/details>/s.exec(folded(lobby))[1])[0], TESTED);
});
