// HTML documents rendered on the server: a saved teardown as one self-contained file, and the pages of
// a viewer without the web app.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { RendererProvider } from "./i18n.js";
import { DEFAULT_MESSAGES } from "./messages.js";
import "./report/lib/allLocales.js";
import { type Lang, uiLocaleOf } from "./report/lib/langs.js";
import { type SavedTeardown, savedTeardownReport } from "./report/savedTeardown.js";
import { WholeReport } from "./report/WholeReport.js";
import type { DashboardData, SiteResearchData, ViewerRenderOptions } from "./types.js";
import { DashboardView, SiteResearchView } from "./viewer.js";

function builtCss(name: string): string {
  try {
    return readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
  } catch {
    return "";
  }
}

/** Styles of the viewer pages (`dist/viewer.css`). */
export const VIEWER_CSS: string = builtCss("viewer.css");
/** Styles of the workspace components (`dist/workspace.css`). */
export const WORKSPACE_CSS: string = builtCss("workspace.css");
/** Styles of the report page with colors and fonts of its own (`dist/report.css`). */
export const REPORT_CSS: string = builtCss("report.css");

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeDoubleQuotedAttr(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeCspImgSrc(raw: string | undefined): string {
  const firstSegment = (raw ?? "").split(/[;\r\n]/)[0] ?? "";
  const cleaned = firstSegment.replace(/\s+/g, " ").trim();
  return cleaned || "data:";
}

function safeCssForStyleTag(css: string): string {
  return css.replace(/<\/style/gi, "<\\/style");
}

// Everything these documents do without a server: light and dark, printing, copying the starter
// prompt, and filtering the dashboard.
const DOCUMENT_SCRIPT = `(function () {
  var root = document.documentElement;
  var KEY = "qw-viewer-theme";
  try {
    var saved = localStorage.getItem(KEY);
    if (saved === "dark" || saved === "light") root.setAttribute("data-theme", saved);
  } catch (e) {}

  function toggleTheme() {
    var now = root.getAttribute("data-theme");
    if (!now) now = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    var next = now === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem(KEY, next); } catch (e) {}
  }

  function copyPrompt(button) {
    var card = button.closest(".rq-prompt");
    var body = card && card.querySelector(".rq-prompt-body");
    if (!body) return;
    var select = function () { getSelection().selectAllChildren(body); };
    if (!navigator.clipboard) { select(); return; }
    var lines = Array.prototype.map.call(body.children, function (line) { return line.textContent; });
    navigator.clipboard.writeText(lines.join("\\n")).then(function () {
      var label = button.querySelector("span");
      var before = label.textContent;
      label.textContent = button.getAttribute("data-copied") || before;
      setTimeout(function () { label.textContent = before; }, 1500);
    }, select);
  }

  document.addEventListener("click", function (event) {
    var target = event.target && event.target.closest ? event.target : null;
    if (!target) return;
    if (target.closest("[data-qw-theme-toggle]")) toggleTheme();
    else if (target.closest("[data-qw-print-btn]")) print();
    else {
      var copy = target.closest(".rq-prompt-copy");
      if (copy) copyPrompt(copy);
    }
  });

  var search = document.querySelector("[data-qw-search]");
  if (search) search.addEventListener("input", function () {
    var query = search.value.trim().toLowerCase();
    document.querySelectorAll("[data-qw-filter-item]").forEach(function (item) {
      var text = item.getAttribute("data-qw-search-text") || "";
      item.hidden = Boolean(query) && text.indexOf(query) === -1;
    });
  });
})();`;

/** Lets a Content Security Policy allow the script of these documents and nothing else inline. */
export const DOCUMENT_SCRIPT_CSP_HASH = `'sha256-${createHash("sha256")
  .update(DOCUMENT_SCRIPT, "utf8")
  .digest("base64")}'`;

function wrapDocument({
  title,
  lang,
  theme,
  css,
  body,
  cspImgSrc,
}: {
  title: string;
  lang: string;
  theme?: ViewerRenderOptions["theme"];
  css: string;
  body: ReactElement;
  cspImgSrc?: string;
}): string {
  const themeAttr = theme === "dark" || theme === "light" ? ` data-theme="${theme}"` : "";
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src ${DOCUMENT_SCRIPT_CSP_HASH}; img-src ${sanitizeCspImgSrc(cspImgSrc)}; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="${escapeHtml(lang)}"${themeAttr}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="${escapeDoubleQuotedAttr(csp)}" />
<title>${escapeHtml(title)}</title>
<style>${safeCssForStyleTag(css)}</style>
</head>
<body>
${renderToStaticMarkup(body)}
<script>${DOCUMENT_SCRIPT}</script>
</body>
</html>
`;
}

export interface TeardownHtmlOptions {
  /** Supported language closest to the one the teardown is written in; labels are worded in it. */
  language: Lang;
  /** Interface messages of that language, for the buttons above the report. */
  messages?: Record<string, string>;
  theme?: ViewerRenderOptions["theme"];
  /** Link back to where the report was opened from, for reports shown by a server. */
  back?: { href: string; label: string };
  /** Images as data URLs by their path in the report. Figures without theirs show no picture. */
  images?: ReadonlyMap<string, string>;
}

/**
 * A saved teardown as one HTML document: every page of the report under one another, with styles
 * inlined and no request to anywhere.
 */
export function exportTeardownHtml(
  teardown: SavedTeardown,
  { language, messages, theme, back, images }: TeardownHtmlOptions,
): string {
  const label = (key: string) => messages?.[key] ?? DEFAULT_MESSAGES[key] ?? key;
  const { report, ledger, evidence } = savedTeardownReport(teardown, language);
  const button = (key: string, data: Record<`data-${string}`, string>) =>
    createElement("button", { key, type: "button", className: "rq-action", ...data }, label(key));
  const actions = createElement("div", { className: "rq-actions" }, [
    back && createElement("a", { key: "back", className: "rq-action", href: back.href }, back.label),
    button("common.theme", { "data-qw-theme-toggle": "" }),
    button("common.print", { "data-qw-print-btn": "" }),
  ]);
  return wrapDocument({
    title: `${report.domain}: ${report.title}`,
    lang: uiLocaleOf(language),
    theme,
    css: REPORT_CSS,
    body: createElement(WholeReport, {
      report,
      ledger,
      evidence,
      mediaUrl: (path) => images?.get(path) ?? "",
      actions,
    }),
  });
}

function viewerDocument(body: ReactElement, title: string, options: ViewerRenderOptions): string {
  const lang = options.locale ?? "en";
  return wrapDocument({
    title: options.title || title,
    lang,
    theme: options.theme,
    css: options.inlineCss ?? VIEWER_CSS,
    body: createElement(RendererProvider, {
      locale: lang,
      messages: options.messages,
      children: body,
    }),
    cspImgSrc: options.cspImgSrc,
  });
}

const labelOf = (options: ViewerRenderOptions) => (key: string) =>
  options.messages?.[key] ?? DEFAULT_MESSAGES[key] ?? key;

/** The dashboard of a viewer without the web app. */
export function renderDashboardHtml(
  data: DashboardData,
  options: ViewerRenderOptions = {},
): string {
  const label = labelOf(options);
  const title = data.title || `${label("viewer.brand")} - ${label("viewer.dashboardTitle")}`;
  return viewerDocument(createElement(DashboardView, { data }), title, options);
}

/** The research on one site, in a viewer without the web app. */
export function renderSiteResearchHtml(
  data: SiteResearchData,
  options: ViewerRenderOptions = {},
): string {
  const title =
    data.title || `${data.host || data.site} - ${labelOf(options)("viewer.researchTitle")}`;
  return viewerDocument(createElement(SiteResearchView, { data }), title, options);
}
