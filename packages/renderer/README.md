# @quietwinners/renderer

React report, figure, data-block, and local site-research renderer for Quiet Winners, with server-side rendering and zero-network standalone HTML export.

## Features

- **Pure React report components**: `TeardownView`, `FigureBody`, `TrafficArea`, `SeoFigure`, `ClusterFigure`, `AdsFigure`, `ProductFigures`, `RadarChart`, `ScoreStars`, `FactStrip`, `QuoteCards`, `BuildPlan`, `CalcView`, `TeardownText`, and `TeardownFigureView`.
- **Shared pure presentational workspace components**: `ComparisonMatrixTable`, `SiteLiveCardGrid`, `PlaybookCardView`, and `SiteTimelineFeed`, all scoped under `.qw-ui` with injectable action, notice, and link slots.
- **Customizable host environment**: Inject locale, message catalogs, `renderLink`, `ScrollContainer`, `formatters` (`formatNumber`, `formatCurrency`, `formatPercent`, `formatDate`, `formatMonth`), and favicon resolvers via `RendererProvider` and `useRendererContext`.
- **All 14 figure kinds + 5 data blocks**: Renders `kpis`, `bars`, `line`, `share`, `change`, `calc`, `bull_bear`, `table` (plain, verdict, steps, grouped, timeline), `probe_log`, `contrast`, `quotes`, `build_plan`, `screenshot`, `media`, plus `traffic-block`, `seo-panel`, `cluster-panel`, `ads-panel`, and `product-panel`.
- **Zero-network standalone HTML export**: `exportTeardownHtml`, `renderDashboardHtml`, and `renderSiteResearchHtml` render the exact same React components on the server via `renderToStaticMarkup` with inline CSS, dark/light theme switching, print styles, and client-side search/navigation helpers.
- **Strict XSS and network hardening**: Markdown rendering disables raw HTML injection and remote Markdown images, blocks `javascript:`, `data:`, and `vbscript:` links across prose, figures, evidence links, and SSR wrappers, and emits a strict Content Security Policy `<meta>` tag on exported documents.

## Usage

Import pure React components and data helpers from the browser-safe root entry (`@quietwinners/renderer`), and Node SSR / HTML export helpers from `@quietwinners/renderer/ssr`:

```ts
import {
  exportTeardownHtml,
  renderDashboardHtml,
  renderSiteResearchHtml,
  renderTeardownToHtml,
} from "@quietwinners/renderer/ssr";

const fragment = renderTeardownToHtml(teardown);
const standaloneHtml = exportTeardownHtml(teardown, { theme: "light" });
const dashboardHtml = renderDashboardHtml(dashboardData, { cspImgSrc: "'self' data:" });
const siteResearchHtml = renderSiteResearchHtml(siteResearchData, { cspImgSrc: "'self' data:" });
```

## Styles

Import the report/viewer stylesheet and/or the isolated `.qw-ui` workspace stylesheet in browser apps:

```ts
import "@quietwinners/renderer/styles.css";
import "@quietwinners/renderer/workspace.css";
```
