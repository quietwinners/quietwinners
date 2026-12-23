// Words in charts and small cells, where a line cannot break as in running text.
import assert from "node:assert/strict";
import test from "node:test";

import { fitLabel, labelWidth } from "../dist/report/model.js";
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

test("a label is cut only when it is too long, and then fits with its ellipsis", () => {
  assert.equal(fitLabel("What rivals did", 191), "What rivals did");
  assert.equal(fitLabel("", 191), "");
  for (const text of ["What rivals did about the new rules of the platform", "\u5e73\u53f0\u89c4\u5219".repeat(6), "\u{1f3ee}".repeat(40)]) {
    const cut = fitLabel(text, 191);
    assert.ok(cut.endsWith("…") && text.startsWith(cut.slice(0, -1)), cut);
    assert.ok(labelWidth(cut) <= 191 && labelWidth(cut) > 160, cut);
  }
  assert.equal(fitLabel("What rivals did", labelWidth("What riv…")), "What riv…");
  assert.equal(fitLabel("What rivals did", labelWidth("What r…")), "What r…");
  assert.equal(fitLabel("What rivals did", labelWidth("What …")), "What…");
});

test("a long column name is cut in the strip of a timeline and written out in the list below it", () => {
  const long = "What rivals did about the new rules of the platform";
  const html = exportTeardownHtml(
    saved({
      figures: [
        {
          id: "rules",
          chapter: "growth",
          title: "Rules",
          figure: {
            type: "table",
            title: "Rules",
            columns: ["Date", "Platform", long],
            rows: [
              ["2026-03", "Closed sign-ups", ""],
              ["2026-05", "", "Shut down"],
              ["2026-08", "Raised prices", ""],
            ],
            row_sources: [[], [], []],
            source: [],
          },
        },
      ],
    }),
    { language: "en" },
  );
  const names = [...html.matchAll(/<text class="rq-tls-lane"[^>]*>(.*?)<\/text>/g)].map(([, name]) => name);
  assert.deepEqual(names, ["Platform", "What rivals did about the n…", "Platform", long]);
  assert.match(html, new RegExp(`<span class="rq-tl-lane">${long}</span>`));
});

test("the release date of an app may wrap before a number, never between a number and its unit", () => {
  const released = (language) =>
    /<dd class="rq-as-value" data-small="true">(.*?)<\/dd>/.exec(
      exportTeardownHtml(
        saved({
          figures: [{ id: "look", chapter: "growth", title: "Look", block: "product-panel" }],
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
      ),
    )[1];
  assert.equal(released("zh-Hans"), "2025\u00a0\u5e74 11\u00a0\u6708 29\u00a0\u65e5");
  assert.equal(released("en"), "Nov 29, 2025");
});
