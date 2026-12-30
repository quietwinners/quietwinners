// The sources at the end of a playbook page: one without a title goes by its publisher and address.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PlaybookCardView, RendererProvider } from "../dist/index.js";
import { SUPPORTED_LOCALES, getLocaleMessages } from "../dist/locales/index.js";

const TITLED = {
  ref: "R1",
  title: "How one game spread",
  author: "Sam Example",
  publisher: "Example Weekly",
  url: "https://www.weekly.example/game",
  published_at: "2026-12-01",
};
const { title: _title, ...UNTITLED } = TITLED;

/** The source list of a page, one entry per source: the title line, then its details. */
function listed(sources, locale = "en", messages = undefined) {
  const html = renderToStaticMarkup(
    createElement(
      RendererProvider,
      { locale, messages },
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: { id: "p1", slug: "p1", title: "Scores to paste", summary: "One line." },
        detail: { content: { entry_kind: "tactic", why_it_works: ["People paste their score."], sources } },
      }),
    ),
  );
  assert.doesNotMatch(html, /undefined|\bnull\b/);
  const list = html.slice(html.indexOf("qw-pb-sources"));
  return [...list.matchAll(/qw-pb-source-title">(.*?)<\/p>(?:<p class="qw-pb-source-meta">(.*?)<\/p>)?/g)].map(([, title, meta = ""]) => ({
    title: title.replace(/<[^>]+>/g, ""),
    href: /href="([^"]+)"/.exec(title)?.[1] ?? null,
    meta: [...meta.matchAll(/<span>(.*?)<\/span>/g)].map(([, bit]) => bit),
  }));
}

describe("playbook sources", () => {
  it("keeps a source with a title as it was", () => {
    assert.deepEqual(listed([TITLED]), [
      { title: "How one game spread", href: "https://www.weekly.example/game", meta: ["Sam Example", "Dec 1, 2026"] },
    ]);
  });

  it("lists one without a title by publisher and address, whatever stands in the empty field", () => {
    const expected = { title: "Example Weekly", href: "https://www.weekly.example/game", meta: ["weekly.example/game", "Sam Example", "Dec 1, 2026"] };
    for (const source of [UNTITLED, { ...UNTITLED, title: "" }, { ...UNTITLED, title: null }, { ...UNTITLED, title: "  " }])
      assert.deepEqual(listed([source]), [expected]);
  });

  it("does not say the same thing twice, and always has a name to show", () => {
    const by = (over) => {
      const [entry] = listed([{ ...UNTITLED, published_at: null, ...over }]);
      return [entry.title, ...entry.meta];
    };
    assert.deepEqual(by({ author: "Example Weekly" }), ["Example Weekly", "weekly.example/game"]);
    assert.deepEqual(by({ publisher: "", author: "" }), ["weekly.example", "weekly.example/game"]);
    assert.deepEqual(by({ publisher: "", author: "", url: "https://weekly.example/" }), ["weekly.example"]);
    assert.deepEqual(by({ url: null, locator: "Talk at Example Conf" }), ["Example Weekly", "Sam Example", "Talk at Example Conf"]);
    assert.deepEqual(by({ url: null, author: "", publisher: "" }), ["R1"]);
  });

  it("shows it in every language", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const [first, second] = listed([TITLED, { ...UNTITLED, ref: "R2" }], locale, getLocaleMessages(locale));
      assert.equal(first.title, TITLED.title, locale);
      assert.deepEqual([second.title, ...second.meta.slice(0, 2)], ["Example Weekly", "weekly.example/game", "Sam Example"], locale);
      assert.equal(second.meta.length, 3, locale);
    }
  });
});
