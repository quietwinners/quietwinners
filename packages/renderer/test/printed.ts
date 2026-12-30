// Figures as readers get them, for tests of what they say and how it is marked up.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import "../dist/report/lib/allLocales.js";
import { FigureBody } from "../dist/report/Figures.js";
import { ReportProvider } from "../dist/report/ReportContext.js";
import { savedTeardownReport } from "../dist/report/savedTeardown.js";

export const table = (columns, rows, extra) => ({
  type: "table",
  fig_id: "plans",
  title: "Plans",
  columns,
  rows,
  row_sources: rows.map(() => []),
  source: [],
  ...extra,
});

const EVIDENCE = [1, 2].map((n) => ({
  id: `e${n}`,
  kind: "quote",
  quote: `Words ${n}`,
  quote_lang: "en",
  source_name: "acme-tools.example",
  url: `https://acme-tools.example/${n}`,
  title: `Page ${n}`,
  visibility: "public",
  published_at: null,
  observed_at: "2026-11-20",
}));

/** A figure as printed in a report. */
export function printed(figure, { flat = false, language = "en" } = {}) {
  const { report, ledger, evidence } = savedTeardownReport(
    {
      id: "td-1",
      site: "acme-tools.example",
      language,
      created_at: "2026-11-20T08:00:00.000Z",
      coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
      one_pager: { headline: "Labels for home bakers." },
      key_facts: {},
      scorecard: null,
      chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Test", body: "See [e1, e2]." }] }],
      figures: [],
      data_blocks: {},
      evidence: EVIDENCE,
    },
    language,
  );
  return renderToStaticMarkup(
    createElement(
      ReportProvider,
      {
        report,
        ledger,
        evidence,
        locale: language,
        page: "growth",
        access: { state: "full" },
        mediaUrl: () => "",
        mediaRemoved: () => false,
        revisions: [],
        hrefFor: () => "#",
        loadEvidence: () => {},
        flat,
      },
      createElement(FigureBody, { figure }),
    ),
  );
}
