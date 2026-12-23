// Where lines of titles and of the text around figure numbers may break, and the size of names that
// have to fit on one line.
import assert from "node:assert/strict";
import test from "node:test";

import { factEm, hostEm, zhWords } from "../dist/report/coverModel.js";
import { figureTitle, WORD_JOINER } from "../dist/report/model.js";
import { exportTeardownHtml } from "../dist/ssr.js";
import { printed } from "./printed.mjs";

// "What each of them gave up for its selling point", 14 characters without punctuation
const LONG = "\u6bcf\u5bb6\u90fd\u4e3a\u81ea\u5df1\u7684\u5356\u70b9\u653e\u5f03\u4e86\u4ec0\u4e48";
// "Four directions, only the one for clubs has no product yet"
const CLAUSES = "\u56db\u4e2a\u65b9\u5411\uff0c\u53ea\u6709\u7403\u4f1a\u7248\u6ca1\u89c1\u5230\u73b0\u6210\u4ea7\u54c1";
// "Golf every day", 4 characters
const SHORT = "\u6bcf\u65e5\u9ad8\u5c14\u592b";

test("a Chinese title breaks at punctuation when each clause fits on a line", () => {
  for (const words of [false, true]) {
    assert.deepEqual(figureTitle(CLAUSES, { words }), { runs: [CLAUSES], keep: true });
    assert.deepEqual(figureTitle(SHORT, { words }), { runs: [SHORT], keep: true });
  }
});

test("a short first word does not stand alone beside the number, nor the first item of a list", () => {
  // "The steps of filling in billing details that the Pro checkout page shows"
  const latin = "Pro \u7ed3\u8d26\u9875\u5c55\u793a\u7684\u8d26\u5355\u8d44\u6599\u586b\u5199\u6d41\u7a0b";
  // "Downloads, pulls and the number of new issues each month"
  const list = "\u4e0b\u8f7d\u3001\u62c9\u53d6\u4e0e\u6bcf\u6708\u65b0\u5f00\u95ee\u9898\u7684\u6570\u91cf";
  for (const title of [latin, list]) {
    assert.deepEqual(figureTitle(title).keep, false, title);
    const { runs, keep } = figureTitle(title, { words: true });
    assert.equal(keep, true);
    // Lines can break further on as well
    assert.ok(runs.length > 3, runs.join("|"));
  }
});

test("a longer one breaks between words, and anywhere as long as words are not known", () => {
  assert.deepEqual(figureTitle(LONG), { runs: [LONG], keep: false });
  const { runs, keep } = figureTitle(LONG, { words: true });
  assert.equal(keep, true);
  assert.equal(runs.join(""), LONG);
  // Whatever the dictionary, no line ends inside "oneself" or "selling point", or starts with a particle
  for (const word of ["\u81ea\u5df1\u7684", "\u5356\u70b9", "\u653e\u5f03\u4e86", "\u4ec0\u4e48"])
    assert.ok(runs.some((run) => run.includes(word)), `${word}: ${runs.join("|")}`);
});

test("words keep their punctuation, their particles and their units, and unknown words stay whole", () => {
  const cut = (text) => {
    const words = zhWords(text);
    assert.equal(words.join(""), text);
    return words;
  };
  // Closing marks do not start a line, opening ones do not end it
  for (const word of cut("\u201c\u6bcf\u65e5\u201d\u9ad8\u5c14\u592b\uff08\u514d\u8d39\uff09\u7684\u73a9\u6cd5\u3001\u4ef7\u683c")) {
    assert.doesNotMatch(word, /^[\u201d\uff09\u3001\u7684]/);
    assert.doesNotMatch(word, /[\u201c\uff08]$/);
  }
  assert.ok(cut("\u6da8\u5230 3\u00a0\u500d").at(-1).endsWith("3\u00a0\u500d"));
  // "rivals' products", which dictionaries of browsers do not have as one word
  assert.ok(cut("\u9886\u5148\u540c\u7c7b\u7ade\u54c1").some((word) => word.includes("\u7ade\u54c1")));
  // "Prices from $49 to $199", "R$97 a month", "K-12 math": numbers stay with their signs and letters
  for (const [text, ...whole] of [
    ["\u4ef7\u683c\u4ece $49 \u5230\u20ac199", "$49", "\u20ac199"],
    ["R$97 \u6708\u8d39", "R$97"],
    ["\u9002\u5408 K-12 \u6570\u5b66", "K-12"],
  ])
    for (const part of whole) assert.ok(cut(text).some((word) => word.includes(part)), `${part}: ${cut(text).join("|")}`);
  // Lines may still end before a price
  assert.ok(cut("\u6708\u4ef7$49").length > 1);
  assert.deepEqual(cut(""), []);
});

test("a file without scripts has titles cut into words from the start", () => {
  for (const language of ["zh-Hans", "zh-Hant"]) {
    const html = exportTeardownHtml(saved({ language, body: "" }), { language });
    const title = /<h3 class="rq-fig-title" data-keep="">(.*?)<\/h3>/s.exec(html)?.[1] ?? "";
    assert.ok(title.split("<wbr/>").length > 2, `${language}: ${title}`);
    assert.ok(title.replace(/<[^>]+>/g, "").includes(LONG), language);
  }
});

test("a page a browser takes over has none until then, as its dictionary may cut them elsewhere", () => {
  const figure = { type: "table", fig_id: "plans", title: LONG, columns: ["Plan"], rows: [["Pro"]], row_sources: [[]] };
  for (const language of ["zh-Hans", "zh-Hant"]) {
    const title = /<h3 class="rq-fig-title"[^>]*>.*?<\/h3>/s.exec(printed(figure, { language }))[0];
    assert.ok(title.includes(LONG), `${language}: ${title}`);
    assert.doesNotMatch(title, /<wbr|data-keep/);
  }
});

function saved({ language, body }) {
  return {
    id: "td-1",
    site: "acme-tools.example",
    language,
    created_at: "2026-11-20T08:00:00.000Z",
    coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
    one_pager: { headline: "Labels for home bakers." },
    key_facts: {},
    scorecard: null,
    chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Test", body: body || "[fig:plans]" }] }],
    figures: [
      {
        id: "plans",
        chapter: "growth",
        title: LONG,
        figure: { type: "table", title: LONG, columns: ["Plan", "Price"], rows: [["Pro", "$9"]], row_sources: [[]], source: [] },
      },
    ],
    data_blocks: {},
    evidence: [],
  };
}

test("an opening bracket stays with the figure number after it", () => {
  const start = (body) => {
    const html = exportTeardownHtml(saved({ language: "en", body }), { language: "en" });
    return /<a class="rq-figref"[^>]*><span class="rq-figref-in">(.)/su.exec(html)[1];
  };
  // The joiner has to come before the icon inside the link: outside of it, browsers still break there
  for (const bracket of ["(", "\uff08", "\u3010"]) assert.equal(start(`It grew ${bracket}[fig:plans]).`), WORD_JOINER, bracket);
  for (const before of ["see ", "\u89c1", ") "]) assert.equal(start(`It grew ${before}[fig:plans].`), "<", before);
});

test("no name is estimated narrower than it is, or its size would be too large for one line", () => {
  // Widths in ems of the semibold face at 15 to 21px, as measured in a browser
  const measured = {
    0: 0.658, 1: 0.421, 2: 0.621, 3: 0.635, 4: 0.665, 5: 0.611, 6: 0.638, 7: 0.593, 8: 0.638, 9: 0.638,
    a: 0.572, b: 0.622, c: 0.581, d: 0.622, e: 0.589, f: 0.346, g: 0.623, h: 0.61, i: 0.26, j: 0.26, k: 0.568, l: 0.26, m: 0.899,
    n: 0.61, o: 0.607, p: 0.622, q: 0.622, r: 0.404, s: 0.547, t: 0.344, u: 0.61, v: 0.585, w: 0.837, x: 0.566, y: 0.586, z: 0.563,
    ".": 0.314, "-": 0.464,
  };
  const widthOf = (host) => [...host].reduce((sum, char) => sum + measured[char], 0);
  for (const char of Object.keys(measured)) assert.ok(hostEm(char) >= measured[char], char);
  for (const host of ["dailylabels.com", "a.co", "www.mmm.wtf", "illi.li", "404-0-0.io", "q-b-d-p.dog"])
    assert.ok(hostEm(host) <= widthOf(host) * 1.1, host);
  // Chinese is set up to 1.02 em apart, and a mark takes 0.38
  assert.ok(factEm("\u82ac\u5170\u5355\u4eba\u4e3b\u5bfc\u7684\u5c0f\u578b\u56e2\u961f", true) >= 11 * 1.02 + 0.38);
});
