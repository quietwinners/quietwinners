// The logos on a playbook page: every case and every source goes by the site it is about.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PlaybookCardView, RendererProvider } from "../dist/index.js";

const PAGE = { ref: "R1", title: "How one puzzle grew", publisher: "Example Weekly", url: "https://weekly.example/puzzle", origin: "author_claim" };
const CASE = { subject: "Example Puzzle", outcome: "reference", takeaway: "Visitors finish the first round without an account." };

/** The site whose logo each row of a section shows, null where it falls back to the globe. */
function logos(html, section) {
  const at = html.indexOf(`data-section-kind="${section}"`);
  if (at < 0) return [];
  return html.slice(at, html.indexOf("</section>", at)).split("qw-pb-marker").slice(1).map((row) => /src="icon:([^"]*)"/.exec(row)?.[1] ?? null);
}

function page(proof, caseReports = []) {
  const html = renderToStaticMarkup(
    createElement(
      RendererProvider,
      { faviconUrl: (host) => `/icons/${host}` },
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: { id: "p1", slug: "p1", title: "Play first, sign up later", summary: "One line." },
        detail: { content: { entry_kind: "tactic", proof, sources: [PAGE] }, caseReports },
      }),
    ),
  ).replaceAll('src="/icons/', 'src="icon:');
  return { cases: logos(html, "examples"), sources: logos(html, "sources") };
}

describe("the logo of a case", () => {
  const logo = (item) => page([{ ...CASE, ...item }]).cases[0];

  it("is the one of the site the case is about", () => {
    assert.equal(logo({ host: "puzzle.example" }), "puzzle.example");
    // The site it gives wins over an address in its name
    assert.equal(logo({ host: "puzzle.example", subject: "other.example" }), "puzzle.example");
    assert.equal(logo({}), null);
  });

  it("comes from a name that is an address and nothing else", () => {
    for (const subject of ["puzzle.example", "Puzzle.Example", "www.puzzle.example", " puzzle.example "])
      assert.equal(logo({ subject }), "puzzle.example", subject);
    assert.equal(logo({ subject: "shop.puzzle.co.uk" }), "shop.puzzle.co.uk");
    // Anything around the address, or behind it, says that the case is about something else
    for (const subject of [
      "puzzle.example (via Example Agency)",
      "A study by puzzle.example",
      "puzzle.example and other.example",
      "puzzle.example/blog",
      "puzzle.example:8080",
      "https://puzzle.example/blog",
      "sam@puzzle.example",
      "Example Inc.",
      "e.g.",
      "Version 2.0",
      "2.0",
      "127.0.0.1",
      "Puzzle",
    ])
      assert.equal(logo({ subject }), null, subject);
  });
});

describe("the logo of a report among the sources", () => {
  const report = (host, id) => ({ proof: 0, data_source: "site_research", host, path: `/library/teardowns/${id}`, date: "2026-12-21" });

  it("is the one of the site the report is about, not ours", () => {
    const item = { ...CASE, host: "puzzle.example", data_sources: ["site_research"] };
    assert.deepEqual(page([item], [report("puzzle.example", "t1")]), { cases: ["puzzle.example"], sources: ["weekly.example", "puzzle.example"] });
    // Each report goes by its own site, whatever the case next to it is about
    const two = page([item, { ...CASE, host: "other.example" }], [report("puzzle.example", "t1"), report("parent.example", "t2")]);
    assert.deepEqual(two.cases, ["puzzle.example", "other.example"]);
    assert.deepEqual(two.sources, ["weekly.example", "puzzle.example", "parent.example"]);
  });
});
