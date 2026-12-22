# @quietwinners/renderer

The Quiet Winners report page, the workspace components, and export of a report as one offline HTML file.

## Report page

One page draws every report: an overview, up to six chapters with numbered sections, figures, and margin sources, and a list of all sources. It is imported file by file from `@quietwinners/renderer/report/…`:

```tsx
import "@quietwinners/renderer/report.css";

import { loadReportMessages } from "@quietwinners/renderer/report/lib/copy";
import { ReportPage } from "@quietwinners/renderer/report/ReportPage";
import { savedTeardownReport } from "@quietwinners/renderer/report/savedTeardown";

await loadReportMessages("en");
const { report, ledger, evidence } = savedTeardownReport(teardown, "en");

<ReportPage
  report={report}
  page="cover"
  access={{ state: "full" }}
  ledger={ledger}
  evidence={evidence}
  mediaUrl={(path) => `/files/${path}`}
  hrefFor={(page, hash) => `?page=${page}${hash ? `#${hash}` : ""}`}
/>;
```

- `savedTeardownReport` turns a saved teardown into what the page reads. The page never asks where a report came from: what a teardown has, such as save details or gaps, is shown; what it lacks is left out.
- A report is worded in the language it is written in: English, Simplified and Traditional Chinese, Japanese, Korean, Spanish, or Brazilian Portuguese. Load that language before rendering; on a server, import `report/lib/allLocales` once instead.
- `configureReportUi` (in `report/ui`) registers the links, scroll areas, dialogs, and site icons of an app that has its own. Without it the page uses plain elements and shows sites by their initial.
- `ReportPage` takes `slots`, `access`, and `onAction` for hosts that add content of their own, show a report in part, or count what readers do.

`@quietwinners/renderer/report.css` is complete, in light and dark: the system setting decides unless `<html data-theme>` names one. An app with a design system of its own imports `@quietwinners/renderer/report/report.css` instead and sets the custom properties listed in `report/standalone.css`.

## Figures of a draft

`finishFigure` (in `report/finishFigure`) turns a figure of a teardown draft, its values filled in, into what the page draws, or says which part of the draft to change. A dry run and a save both use it, so a figure that saves also draws.

## One HTML file

```ts
import { exportTeardownHtml } from "@quietwinners/renderer/ssr";

const html = exportTeardownHtml(teardown, { language: "en" });
```

Every page of the report under one another, ready to read, search, or print. Styles are inlined, nothing is folded away, source numbers link to the source list, and the file asks nobody for anything: its Content Security Policy allows only its own script, for light and dark, printing, and copying the starter prompt.

## Workspace components

`ComparisonMatrixTable`, `SiteLiveCardGrid`, `PlaybookCardView`, and `SiteTimelineFeed` come from the package root, with styles in `@quietwinners/renderer/workspace.css`, scoped under `.qw-ui`. `RendererProvider` injects messages, formatters, links, scroll areas, and site icons.

`renderDashboardHtml` and `renderSiteResearchHtml` (in `ssr`) are the plain pages of a viewer without the web app, styled by `@quietwinners/renderer/viewer.css`.

## Untrusted text

Reports quote the open web. Raw HTML and remote images in Markdown are never rendered, only `http(s)` links become links, and saved media is drawn only through the address `mediaUrl` returns.
