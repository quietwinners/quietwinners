// Words in charts and small cells, where a line cannot break as in running text.
import assert from "node:assert/strict";
import test from "node:test";

import { timelineDate } from "../dist/report/model.js";
import { exportTeardownHtml } from "../dist/ssr.js";

const saved = ({ figures = [], data_blocks = {} }) => ({
  id: "td-1",
  site: "acme-tools.example",
  language: "en",
  created_at: "2026-11-20T08:00:00.000Z",
  coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
  one_pager: { headline: "Labels for home bakers." },
  key_facts: {},
  scorecard: null,
  chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Test", body: "It grew." }] }],
  figures,
  data_blocks,
  evidence: [],
});

test("a date in a narrow cell wraps once, between the year and the rest", () => {
  const written = (language) => {
    const html = exportTeardownHtml(
      saved({
        figures: [
          { id: "look", chapter: "growth", title: "Look", block: "product-panel" },
          {
            id: "rules",
            chapter: "growth",
            title: "Rules",
            figure: {
              type: "table",
              title: "Rules",
              columns: ["Date", "Event"],
              rows: [
                ["2025-11-29", "Closed sign-ups"],
                ["2026-03", "Raised prices"],
                ["2026-08", "Shut down"],
              ],
              row_sources: [[], [], []],
              source: [],
            },
          },
        ],
        data_blocks: {
          "product-panel": {
            apps: [
              {
                store: "appstore",
                status: "ok",
                url: "https://apps.apple.com/us/app/acme/id1",
                name: "Acme",
                released: "2025-11-29",
                evidence_refs: {},
              },
            ],
          },
        },
      }),
      { language },
    );
    return [
      /<dd class="rq-as-value" data-small="true">(.*?)<\/dd>/,
      /<time class="rq-timeline-date">(.*?)<\/time>/,
    ].map((cell) => cell.exec(html)[1]);
  };
  const han = "2025\u00a0\u5e74 11\u00a0\u6708\u00a029\u00a0\u65e5";
  for (const [language, date] of [
    ["en", "Nov\u00a029, 2025"],
    ["es", "29\u00a0nov 2025"],
    ["pt-BR", "29\u00a0de\u00a0nov. de\u00a02025"],
    // No spaces here: a zero-width one is where the line can end, word joiners are where it cannot
    ["ja", "2025\u2060\u5e74\u200b11\u2060\u6708\u206029\u2060\u65e5"],
    ["ko", "2025\u2060\ub144 11\u2060\uc6d4\u00a029\u2060\uc77c"],
    ["zh-Hans", han],
    ["zh-Hant", han],
  ])
    assert.deepEqual(written(language), [date, date], language);
});

test("a year or a month alone, and words around a date, keep their own places to wrap", () => {
  assert.equal(timelineDate("2025", "en"), "2025");
  assert.equal(timelineDate("2025-11", "en"), "Nov 2025");
  assert.equal(timelineDate("2025-11", "pt-BR"), "nov. de\u00a02025");
  assert.equal(timelineDate("2025-11", "zh-CN"), "2025\u00a0\u5e74 11\u00a0\u6708");
  assert.equal(timelineDate("early 2025, not 2025-11-29", "en"), "early 2025, not Nov\u00a029, 2025");
  assert.equal(timelineDate("2025-11-29 to 2026-01", "en"), "Nov\u00a029, 2025 to Jan 2026");
});
