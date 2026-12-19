// Server-side HTML rendering and zero-network standalone HTML export backed by React SSR.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { TeardownView } from "./components/TeardownView.js";
import { RendererProvider, sanitizeRendererHref } from "./i18n.js";
import { DEFAULT_MESSAGES } from "./messages.js";
import type {
  DashboardData,
  SiteResearchData,
  TeardownData,
  ViewerRenderOptions,
} from "./types.js";
import { DashboardView, SiteResearchView } from "./viewer.js";

let cachedCss: string | null = null;
let cachedWorkspaceCss: string | null = null;

/**
 * Loads the bundled renderer CSS emitted alongside the compiled package (`dist/styles.css`).
 */
export function getRendererCss(): string {
  if (cachedCss !== null) return cachedCss;
  try {
    cachedCss = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
    return cachedCss;
  } catch {
    return "";
  }
}

export const RENDERER_CSS: string = getRendererCss();

/**
 * Loads the isolated workspace CSS emitted alongside the compiled package (`dist/workspace.css`).
 */
export function getWorkspaceCss(): string {
  if (cachedWorkspaceCss !== null) return cachedWorkspaceCss;
  try {
    cachedWorkspaceCss = readFileSync(new URL("./workspace.css", import.meta.url), "utf8");
    return cachedWorkspaceCss;
  } catch {
    return "";
  }
}

export const WORKSPACE_CSS: string = getWorkspaceCss();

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

function buildContentSecurityPolicy(cspImgSrc?: string): string {
  const imgSrc = sanitizeCspImgSrc(cspImgSrc);
  return `default-src 'none'; style-src 'unsafe-inline'; script-src ${STANDALONE_SCRIPT_CSP_HASH}; img-src ${imgSrc}; base-uri 'none'; form-action 'none'`;
}

function safeCssForStyleTag(css: string): string {
  return css.replace(/<\/style/gi, "<\\/style");
}

function sanitizeHref(href: string | null | undefined): string | null {
  return sanitizeRendererHref(href, false);
}

const STANDALONE_INTERACTION_SCRIPT = `(function(){
  var root = document.documentElement;
  try {
    var saved = localStorage.getItem("qw-viewer-theme");
    if (saved === "dark" || saved === "light") root.setAttribute("data-theme", saved);
  } catch (e) {}

  function toggleTheme() {
    var cur = root.getAttribute("data-theme");
    var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var next = cur === "dark" ? "light" : cur === "light" ? "dark" : (prefersDark ? "light" : "dark");
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("qw-viewer-theme", next); } catch (e) {}
  }

  document.addEventListener("click", function(ev) {
    var target = ev.target && ev.target.closest ? ev.target : null;
    if (!target) return;

    var themeBtn = target.closest("[data-qw-theme-toggle]");
    if (themeBtn) { toggleTheme(); return; }

    var printBtn = target.closest("[data-qw-print-btn]");
    if (printBtn) { window.print(); return; }

    var viewBtn = target.closest("[data-qw-view-btn]");
    if (viewBtn) {
      var panel = viewBtn.closest("[data-qw-panel]");
      var nextView = viewBtn.getAttribute("data-qw-view-btn");
      if (panel && nextView) {
        panel.setAttribute("data-qw-view", nextView);
        panel.querySelectorAll("[data-qw-view-btn]").forEach(function(b) {
          var active = b.getAttribute("data-qw-view-btn") === nextView;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", active ? "true" : "false");
        });
        panel.querySelectorAll("[data-qw-slot]").forEach(function(slot) {
          slot.hidden = slot.getAttribute("data-qw-slot") !== nextView;
        });
      }
      return;
    }

    var tallBtn = target.closest("[data-qw-tall-btn]");
    if (tallBtn) {
      var tall = tallBtn.closest("[data-qw-tall]");
      if (tall) {
        var open = tall.classList.toggle("is-open");
        tallBtn.setAttribute("aria-expanded", open ? "true" : "false");
        var collapseLabel = tallBtn.getAttribute("data-qw-collapse-label") || "Collapse image";
        var expandLabel = tallBtn.getAttribute("data-qw-expand-label") || "Show full image";
        tallBtn.textContent = open ? collapseLabel : expandLabel;
      }
      return;
    }

    var copyBtn = target.closest("[data-qw-copy-btn]");
    if (copyBtn) {
      var wrap = copyBtn.closest("[data-qw-code-wrap]");
      var codeEl = wrap && wrap.querySelector("pre code");
      if (codeEl && navigator.clipboard) {
        navigator.clipboard.writeText(codeEl.textContent || "").then(function() {
          var orig = copyBtn.textContent;
          copyBtn.textContent = copyBtn.getAttribute("data-qw-copied-label") || "Copied";
          setTimeout(function() { copyBtn.textContent = orig; }, 1500);
        });
      }
      return;
    }

    var anchor = target.closest("a[href^='#src-'], a[href^='#fig-']");
    if (anchor) {
      var id = (anchor.getAttribute("href") || "").slice(1);
      var dest = id && document.getElementById(id);
      if (dest) {
        ev.preventDefault();
        dest.scrollIntoView({ behavior: "smooth", block: "center" });
        dest.classList.remove("mt-flash");
        void dest.offsetWidth;
        dest.classList.add("mt-flash");
        setTimeout(function() { dest.classList.remove("mt-flash"); }, 1600);
      }
    }
  });

  var searchInput = document.querySelector("[data-qw-search]");
  if (searchInput) {
    searchInput.addEventListener("input", function() {
      var q = (searchInput.value || "").trim().toLowerCase();
      document.querySelectorAll("[data-qw-filter-item]").forEach(function(el) {
        var hay = el.getAttribute("data-qw-search-text") || "";
        el.hidden = Boolean(q) && hay.indexOf(q) === -1;
      });
    });
  }
})();`;

export const STANDALONE_SCRIPT_CSP_HASH = `'sha256-${createHash("sha256")
  .update(STANDALONE_INTERACTION_SCRIPT, "utf8")
  .digest("base64")}'`;

function wrapDocument(opts: {
  title: string;
  locale: string;
  theme?: "light" | "dark" | "auto";
  css: string;
  bodyHtml: string;
  cspImgSrc?: string;
}): string {
  const themeAttr =
    opts.theme === "dark" || opts.theme === "light" ? ` data-theme="${opts.theme}"` : "";
  const csp = buildContentSecurityPolicy(opts.cspImgSrc);
  return `<!doctype html>
<html lang="${escapeHtml(opts.locale)}"${themeAttr}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="${escapeDoubleQuotedAttr(csp)}" />
<title>${escapeHtml(opts.title)}</title>
<style>${safeCssForStyleTag(opts.css)}</style>
</head>
<body>
${opts.bodyHtml}
<script>${STANDALONE_INTERACTION_SCRIPT}</script>
</body>
</html>
`;
}

/**
 * Renders a teardown document to an HTML fragment using React SSR (`renderToStaticMarkup`).
 */
export function renderTeardownToHtml(
  teardown: TeardownData,
  options: ViewerRenderOptions = {},
): string {
  const locale = options.locale ?? teardown.language ?? "en";
  return renderToStaticMarkup(
    createElement(
      RendererProvider,
      {
        locale,
        messages: options.messages,
        faviconUrl: options.faviconUrl,
        children: createElement(TeardownView, { teardown, mediaUrl: options.mediaUrl }),
      },
    ),
  );
}

/**
 * Exports a teardown as a complete, self-contained single-file HTML document
 * with inline CSS, light/dark toggle, print button, citation anchor highlight,
 * and zero external network requests.
 */
export function exportTeardownHtml(
  teardown: TeardownData,
  options: ViewerRenderOptions = {},
): string {
  const locale = options.locale ?? teardown.language ?? "en";
  const msg = (key: string) => options.messages?.[key] ?? DEFAULT_MESSAGES[key] ?? key;
  const css = options.inlineCss ?? getRendererCss();
  const docTitle = options.title || teardown.title || `${teardown.site} - ${msg("teardown.eyebrow")}`;
  const backHref = sanitizeHref(options.backHref);
  const siteResearchHref = sanitizeHref(options.siteResearchHref);
  const reportHtml = renderTeardownToHtml(teardown, options);

  const navButtons: string[] = [];
  if (backHref) {
    navButtons.push(
      `<a href="${escapeHtml(backHref)}" class="qw-viewer-btn">&#8592; ${escapeHtml(options.backLabel || msg("common.back"))}</a>`,
    );
  }
  if (siteResearchHref) {
    navButtons.push(
      `<a href="${escapeHtml(siteResearchHref)}" class="qw-viewer-btn">${escapeHtml(msg("viewer.researchTitle"))}</a>`,
    );
  }

  const bodyHtml = `<div class="qw-viewer-shell">
<header class="qw-viewer-bar">
  <div class="qw-viewer-bar-left">
    ${navButtons.join("\n    ")}
    <span class="qw-viewer-brand"><span class="qw-viewer-brand-dot" aria-hidden="true"></span><span>${escapeHtml(msg("viewer.brand"))}</span></span>
  </div>
  <div class="qw-viewer-bar-right">
    <button type="button" class="qw-viewer-btn" data-qw-theme-toggle="true">${escapeHtml(msg("common.theme"))}</button>
    <button type="button" class="qw-viewer-btn" data-qw-print-btn="true">${escapeHtml(msg("common.print"))}</button>
  </div>
</header>
<main class="qw-viewer-main">
${reportHtml}
</main>
</div>`;

  return wrapDocument({
    title: docTitle,
    locale,
    theme: options.theme,
    css,
    bodyHtml,
    cspImgSrc: options.cspImgSrc,
  });
}

/**
 * Renders the local viewer Dashboard page as a complete self-contained HTML document.
 */
export function renderDashboardHtml(
  data: DashboardData,
  options: ViewerRenderOptions = {},
): string {
  const locale = options.locale ?? "en";
  const msg = (key: string) => options.messages?.[key] ?? DEFAULT_MESSAGES[key] ?? key;
  const css = options.inlineCss ?? getRendererCss();
  const title = options.title || data.title || `${msg("viewer.brand")} - ${msg("viewer.dashboardTitle")}`;
  const bodyHtml = renderToStaticMarkup(
    createElement(RendererProvider, {
      locale,
      messages: options.messages,
      faviconUrl: options.faviconUrl,
      children: createElement(DashboardView, { data }),
    }),
  );
  return wrapDocument({
    title,
    locale,
    theme: options.theme,
    css,
    bodyHtml,
    cspImgSrc: options.cspImgSrc,
  });
}

/**
 * Renders a single site's Site Research page as a complete self-contained HTML document.
 */
export function renderSiteResearchHtml(
  data: SiteResearchData,
  options: ViewerRenderOptions = {},
): string {
  const locale = options.locale ?? "en";
  const msg = (key: string) => options.messages?.[key] ?? DEFAULT_MESSAGES[key] ?? key;
  const css = options.inlineCss ?? getRendererCss();
  const title = options.title || data.title || `${data.host || data.site} - ${msg("viewer.researchTitle")}`;
  const bodyHtml = renderToStaticMarkup(
    createElement(RendererProvider, {
      locale,
      messages: options.messages,
      faviconUrl: options.faviconUrl,
      children: createElement(SiteResearchView, { data }),
    }),
  );
  return wrapDocument({
    title,
    locale,
    theme: options.theme,
    css,
    bodyHtml,
    cspImgSrc: options.cspImgSrc,
  });
}
