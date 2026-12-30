// What a case of a playbook says about its evidence: when it happened, and the report it rests on.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PlaybookCardView, RendererProvider } from "../dist/index.js";
import { SUPPORTED_LOCALES, getLocaleMessages } from "../dist/locales/index.js";

const PAGE = {
  ref: "R1",
  title: "How one puzzle grew",
  author: "Sam Example",
  publisher: "Example Weekly",
  url: "https://weekly.example/puzzle",
  origin: "author_claim",
  published_at: "2025-11-03",
  verified_at: "2026-12-20",
};
const OURS = {
  ref: "R2",
  title: "puzzle.example hands-on test: first round",
  author: "Quiet Winners Site Research",
  publisher: "Quiet Winners",
  url: null,
  locator: "Signed-out browser test, evidence e12",
  origin: "observed_external",
  published_at: "2026-12-20",
  verified_at: "2026-12-20",
};
const CASE = {
  subject: "Example Puzzle",
  host: "puzzle.example",
  outcome: "reference",
  takeaway: "Example Puzzle, a daily game, lets a visitor finish the first round without an account.",
  verified_at: "2026-12-20",
};
const SAVED = { proof: 0, data_source: "site_research", host: "puzzle.example", path: "/library/teardowns/t1", date: "2026-12-21" };

const text = (html) => html.replace(/<[^>]+>/g, "").trim();

/** Reads a page back: each case with its small print, and the list of sources. */
function read({ proof, sources, caseReports }, locale = "en") {
  const html = renderToStaticMarkup(
    createElement(
      RendererProvider,
      { locale, messages: getLocaleMessages(locale) },
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: { id: "p1", slug: "p1", title: "Play first, sign up later", summary: "One line." },
        detail: { content: { entry_kind: "tactic", proof, sources }, ...(caseReports ? { caseReports } : {}) },
      }),
    ),
  );
  assert.doesNotMatch(html, /undefined|\bnull\b|workspace\.playbooks\.|\{(site|sources|date|year|from|to)\}|\u0000/);
  const part = (row, pattern) => pattern.exec(row)?.[1] ?? null;
  const links = (row) => [...(row ?? "").matchAll(/href="([^"]+)"[^>]*>(.*?)<\/a>/g)].map(([, href, label]) => [text(label), href]);
  const cases = html.split("data-proof-outcome=").slice(1).map((row) => {
    const data = part(row, /<p class="qw-pb-case-data-sources"[^>]*>(.*?)<\/p>/);
    return {
      name: part(row, /<a href="([^"#]+)[^"]*"[^>]*qw-pb-case-name/) ?? part(row, /href="([^"#]+)[^"]*"[^>]*class="qw-pb-case-name"/),
      when: part(row, /data-proof-meta="true">(.*?)</),
      data: data === null ? null : text(data),
      links: links(data),
    };
  });
  const at = html.indexOf("qw-pb-sources");
  const list = at < 0 ? [] : html.slice(at).split("<li ").slice(1);
  return {
    html,
    cases,
    sources: list.map((row) => ({
      title: text(part(row, /qw-pb-source-title">(.*?)<\/p>/)),
      href: part(row, /href="([^"]+)"/),
      meta: [...(part(row, /qw-pb-source-meta">(.*?)<\/p>/) ?? "").matchAll(/<span>(.*?)<\/span>/g)].map(([, bit]) => bit),
    })),
  };
}

describe("when a case happened", () => {
  const ORIGINS = ["official_doc", "controlled_test", "first_party_internal", "observed_external", "author_claim", "synthesis"];
  const quotes = [{ ref: "R1", text: "Everyone gets the same round each day." }];
  const YEAR = { en: "2025", "zh-Hans": "2025 \u5e74", "zh-Hant": "2025 \u5e74", ja: "2025\u5e74", ko: "2025\ub144", es: "2025", "pt-BR": "2025" };

  it("gives the year and nothing about what kind of source it was, for every kind in every language", () => {
    for (const locale of SUPPORTED_LOCALES) {
      assert.deepEqual(Object.keys(getLocaleMessages(locale)).filter((key) => key.includes("proof.origin")), [], locale);
      for (const origin of ORIGINS) {
        const when = (item, source) =>
          read({ proof: [{ ...CASE, quotes, ...item }], sources: [{ ...PAGE, origin, ...source }] }, locale).cases[0].when;
        // From the case itself
        assert.equal(when({ when: "2025-03" }, {}), YEAR[locale], `${locale} ${origin}`);
        assert.equal(when({ when: "March to May 2025" }, {}), "March to May 2025", `${locale} ${origin}`);
        // The case does not say: the day its source came out is not when it happened, and stays with the sources
        assert.equal(when({}, {}), null, `${locale} ${origin}`);
      }
    }
  });

  it("gives both years of what ran across years, and leaves any other wording as it was written", () => {
    const YEARS = { en: "2021\u20132022", "zh-Hans": "2021\u20132022 \u5e74", "zh-Hant": "2021\u20132022 \u5e74", ja: "2021\u301c2022\u5e74", ko: "2021~2022\ub144", es: "2021\u20132022", "pt-BR": "2021\u20132022" };
    for (const locale of SUPPORTED_LOCALES) {
      const when = (value) => read({ proof: [{ ...CASE, quotes, when: value }], sources: [PAGE] }, locale).cases[0].when;
      assert.equal(when("2021-2022"), YEARS[locale], locale);
      // A month is no second year
      assert.equal(when("2021-02"), YEAR[locale].replace("2025", "2021"), locale);
      assert.equal(when("2021-12"), YEAR[locale].replace("2025", "2021"), locale);
      // Two digits, years the wrong way round, a span of months: nobody knows for sure what was meant
      for (const odd of ["2021-22", "2022-2021", "2021-2021", "2021/22", "2021-11 to 2022-02"]) assert.equal(when(odd), odd, locale);
    }
  });

  it("does not take the day of our own research for the year of the case", () => {
    const page = read({ proof: [{ ...CASE, data_sources: ["site_research"], quotes: [{ ref: "R2", text: "First round opened." }] }], sources: [OURS] });
    assert.equal(page.cases[0].when, null);
  });
});

describe("the report behind a case", () => {
  const onReport = { ...CASE, data_sources: ["site_research"] };
  const quoted = { ...onReport, quotes: [{ ref: "R1", text: "Everyone gets the same round each day." }] };

  it("links the case and the source list to the report the reader can open", () => {
    const page = read({ proof: [quoted], sources: [PAGE], caseReports: [SAVED] });
    // Both places give the day of the report, not the day the case was looked at
    assert.deepEqual(page.cases[0].data, "Additional data from Quiet Winners: puzzle.example teardown (Dec 21, 2026)");
    assert.deepEqual(page.cases[0].links, [["puzzle.example teardown", "/library/teardowns/t1"]]);
    assert.deepEqual(page.sources, [
      { title: "How one puzzle grew", href: "https://weekly.example/puzzle", meta: ["Sam Example", "Nov 3, 2025"] },
      { title: "puzzle.example teardown", href: "/library/teardowns/t1", meta: ["Quiet Winners", "Dec 21, 2026"] },
    ]);
    // A page of this site, not a stranger's: no new tab
    assert.doesNotMatch(page.html, /href="\/library\/teardowns\/t1"[^>]*target=/);
  });

  it("names the research in words when there is no report to open, and lists nothing for it", () => {
    for (const sources of [[PAGE], [PAGE, OURS]]) {
      const quotes = sources.map((source) => ({ ref: source.ref, text: "Everyone gets the same round each day." }));
      const page = read({ proof: [{ ...onReport, quotes }], sources });
      assert.equal(page.cases[0].data, "Additional data from Quiet Winners: Site research (Dec 20, 2026)");
      assert.deepEqual(page.cases[0].links, []);
      assert.deepEqual(page.sources.map((source) => source.title), ["How one puzzle grew"]);
    }
    const alone = read({ proof: [onReport], sources: [] });
    assert.equal(alone.cases[0].data, "Data from Quiet Winners: Site research (Dec 20, 2026)");
    assert.deepEqual(alone.sources, []);
    assert.doesNotMatch(alone.html, /data-section-kind="sources"/);
  });

  it("links an official report the same way", () => {
    const official = { ...SAVED, data_source: "official_report", path: "/sites/puzzle-example" };
    const page = read({ proof: [{ ...CASE, data_sources: ["leaderboard", "official_report"] }], sources: [], caseReports: [official] });
    assert.equal(page.cases[0].data, "Data from Quiet Winners: Rising sites, puzzle.example teardown (Dec 20, 2026)");
    assert.deepEqual(page.cases[0].links, [["puzzle.example teardown", "/sites/puzzle-example"]]);
    assert.deepEqual(page.sources.map((source) => source.href), ["/sites/puzzle-example"]);
    // A report on one kind of data does not stand behind the other
    const other = read({ proof: [onReport], sources: [], caseReports: [official] });
    assert.deepEqual(other.cases[0].links, []);
  });

  it("puts the report in the place of a source written for our own research, and leaves other offline sources alone", () => {
    const talk = { ...PAGE, ref: "R3", title: "Talk at Example Conf", publisher: "Example Conf", url: null, locator: "Minute 12" };
    const quotes = ["R2", "R3"].map((ref) => ({ ref, text: "The first round opens at once." }));
    const page = read({ proof: [{ ...onReport, quotes }], sources: [OURS, talk], caseReports: [SAVED] });
    assert.deepEqual(page.sources.map((source) => [source.title, source.href]), [
      ["Talk at Example Conf", null],
      ["puzzle.example teardown", "/library/teardowns/t1"],
    ]);
    assert.doesNotMatch(page.html, /hands-on test: first round|evidence e12/);
  });

  it("lists a report once however many cases rest on it, and keeps each case with its own", () => {
    const later = { ...SAVED, proof: 2, path: "/library/teardowns/t2", date: "2027-03-02" };
    const page = read({ proof: [onReport, onReport, onReport], sources: [], caseReports: [SAVED, { ...SAVED, proof: 1 }, later] });
    assert.deepEqual(page.cases.map((item) => item.links[0][1]), ["/library/teardowns/t1", "/library/teardowns/t1", "/library/teardowns/t2"]);
    assert.deepEqual(page.sources.map((source) => source.meta[1]), ["Dec 21, 2026", "Mar 2, 2027"]);
  });

  it("does not hand a case that rests on a report the only page another case cites", () => {
    const page = read({ proof: [{ ...CASE, quotes: quoted.quotes }, onReport], sources: [PAGE], caseReports: [{ ...SAVED, proof: 1 }] });
    assert.deepEqual(page.cases.map((item) => item.name), ["https://weekly.example/puzzle", null]);
    assert.match(page.cases[1].data, /^Data from Quiet Winners: /);
    // One that links the page in its own words still gets it
    const linked = read({ proof: [{ ...onReport, takeaway: "As [the weekly](R1) wrote, the first round is open." }], sources: [PAGE] });
    assert.equal(linked.cases[0].name, "https://weekly.example/puzzle");
  });

  it("reads right in every language", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const page = read({ proof: [quoted, onReport], sources: [PAGE], caseReports: [SAVED, { ...SAVED, proof: 1 }] }, locale);
      const name = getLocaleMessages(locale)["workspace.playbooks.proof.report"].replace("{site}", "puzzle.example");
      assert.ok(name.includes("puzzle.example"), locale);
      for (const item of page.cases) {
        assert.deepEqual(item.links, [[name, "/library/teardowns/t1"]], locale);
        assert.ok(item.data.includes("Quiet Winners"), locale);
      }
      assert.equal(page.sources.at(-1).title, name, locale);
    }
  });
});
