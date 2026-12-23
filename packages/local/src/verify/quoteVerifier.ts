// SSRF-safe local quote verifier and linear-time structured HTML-to-text extractor.
import {
  offeredPassage,
  quotablePage,
  quoteOnPage,
  type QuoteVerifierPort,
  type QuoteVerifyRequest,
  type QuoteVerifyResult,
} from "@quietwinners/core";

import {
  asciiLowerCode,
  findClosingTagAsciiCI,
  indexOfOpenTagAsciiCI,
  isTagBoundary,
} from "../html/scan.js";
import { safeFetch, SafeFetchError, type SafeFetchOptions } from "../net/safeFetch.js";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  hellip: "...",
  copy: "(c)",
  reg: "(r)",
  trade: "TM",
  euro: "EUR",
  pound: "GBP",
};

const SKIP_BLOCK_TAGS = new Set(["script", "style", "svg", "iframe"]);
const DEFERRED_HIDDEN_TAGS = new Set(["template", "noscript"]);

const BLOCK_BREAK_TAGS = new Set([
  "p",
  "div",
  "section",
  "article",
  "main",
  "header",
  "footer",
  "nav",
  "aside",
  "blockquote",
  "pre",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "caption",
  "ul",
  "ol",
  "dl",
  "dt",
  "dd",
  "details",
  "summary",
  "figure",
  "figcaption",
  "address",
  "fieldset",
  "legend",
  "form",
  "option",
  "dialog",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);

const HEADING_PREFIX: Readonly<Record<string, string>> = {
  h1: "# ",
  h2: "## ",
  h3: "### ",
  h4: "#### ",
  h5: "##### ",
  h6: "###### ",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? full;
  });
}

export function extractHtmlTitle(html: string): string | undefined {
  const open = indexOfOpenTagAsciiCI(html, "title", 0);
  if (open < 0) return undefined;
  const gt = html.indexOf(">", open + 6);
  if (gt < 0 || (gt > open + 1 && html.charCodeAt(gt - 1) === 47)) return undefined;
  const close = findClosingTagAsciiCI(html, "title", gt + 1);
  if (close < 0) return undefined;
  const cleaned = normalizeText(decodeHtmlEntities(html.slice(gt + 1, close)));
  return cleaned || undefined;
}

export function extractHtmlMetaDescription(html: string): string | undefined {
  const headEnd = indexOfOpenTagAsciiCI(html, "body", 0);
  const slice = headEnd > 0 ? html.slice(0, Math.min(headEnd, 64 * 1024)) : html.slice(0, 64 * 1024);
  const re = /<meta\b[^>]{1,1000}>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(slice)) !== null) {
    const tag = match[0];
    if (!/\b(?:name|property)\s*=\s*["'](?:description|og:description)["']/i.test(tag)) continue;
    const contentMatch = /\bcontent\s*=\s*(?:"([^"]{1,1000})"|'([^']{1,1000})')/i.exec(tag);
    const rawContent = contentMatch?.[1] ?? contentMatch?.[2];
    if (rawContent) {
      const cleaned = normalizeText(decodeHtmlEntities(rawContent));
      if (cleaned) return cleaned;
    }
  }
  return undefined;
}

/**
 * Scans HTML in strict O(n) linear time without inserting spaces around inline tags (`a`, `strong`,
 * `em`, `span`, `code`, etc.) or HTML comments, matching browser text flow. Collects `<template>`
 * and `<noscript>` inner HTML so it can be appended cleanly after main body text.
 */
function scanHtmlToParts(
  raw: string,
  mode: "visible" | "structured",
  deferredOut: string[] | null,
): string {
  const len = raw.length;
  const parts: string[] = [];
  let i = 0;

  while (i < len) {
    const lt = raw.indexOf("<", i);
    if (lt < 0) {
      parts.push(raw.slice(i));
      break;
    }
    if (lt > i) {
      parts.push(raw.slice(i, lt));
    }

    if (raw.startsWith("<!--", lt)) {
      const endComment = raw.indexOf("-->", lt + 4);
      i = endComment < 0 ? len : endComment + 3;
      continue;
    }

    const gt = raw.indexOf(">", lt + 1);
    if (gt < 0) break;

    let nameStart = lt + 1;
    while (nameStart < gt && raw.charCodeAt(nameStart) <= 32) nameStart += 1;
    let isClosing = false;
    if (nameStart < gt && raw.charCodeAt(nameStart) === 47 /* / */) {
      isClosing = true;
      nameStart += 1;
      while (nameStart < gt && raw.charCodeAt(nameStart) <= 32) nameStart += 1;
    }
    let nameEnd = nameStart;
    let tagName = "";
    while (nameEnd < gt) {
      const ch = asciiLowerCode(raw.charCodeAt(nameEnd));
      if ((ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57) || ch === 45 || ch === 58) {
        tagName += String.fromCharCode(ch);
        nameEnd += 1;
      } else {
        break;
      }
    }
    const hasBoundary = isTagBoundary(raw, nameEnd);
    const isSelfClosing = gt > lt + 1 && raw.charCodeAt(gt - 1) === 47;

    if (!isClosing && tagName && hasBoundary && SKIP_BLOCK_TAGS.has(tagName)) {
      if (isSelfClosing) {
        i = gt + 1;
        continue;
      }
      const closeIdx = findClosingTagAsciiCI(raw, tagName, gt + 1);
      if (closeIdx < 0) break;
      const closeGt = raw.indexOf(">", closeIdx + 2 + tagName.length);
      i = closeGt < 0 ? len : closeGt + 1;
      continue;
    }

    if (!isClosing && deferredOut && tagName && hasBoundary && DEFERRED_HIDDEN_TAGS.has(tagName)) {
      if (isSelfClosing) {
        i = gt + 1;
        continue;
      }
      const closeIdx = findClosingTagAsciiCI(raw, tagName, gt + 1);
      if (closeIdx < 0) {
        deferredOut.push(raw.slice(gt + 1));
        break;
      }
      deferredOut.push(raw.slice(gt + 1, closeIdx));
      const closeGt = raw.indexOf(">", closeIdx + 2 + tagName.length);
      i = closeGt < 0 ? len : closeGt + 1;
      continue;
    }

    if (mode === "structured" && !isClosing && tagName === "title" && hasBoundary) {
      const closeIdx = findClosingTagAsciiCI(raw, "title", gt + 1);
      if (closeIdx >= 0) {
        const closeGt = raw.indexOf(">", closeIdx + 7);
        i = closeGt < 0 ? len : closeGt + 1;
        continue;
      }
    }

    if (tagName && hasBoundary) {
      if (mode === "structured") {
        if (tagName === "br") {
          parts.push("\n");
        } else if (tagName === "li") {
          parts.push(isClosing ? "\n" : "\n- ");
        } else if (tagName === "td" || tagName === "th") {
          parts.push(" ");
        } else if (!isClosing && HEADING_PREFIX[tagName]) {
          parts.push(`\n\n${HEADING_PREFIX[tagName]}`);
        } else if (BLOCK_BREAK_TAGS.has(tagName)) {
          parts.push("\n\n");
        }
        // Inline tags emit nothing so adjacent punctuation/words stay intact (like browser rendering).
      } else {
        if (
          tagName === "br" ||
          tagName === "li" ||
          tagName === "td" ||
          tagName === "th" ||
          tagName === "title" ||
          BLOCK_BREAK_TAGS.has(tagName)
        ) {
          parts.push(" ");
        }
      }
    }

    i = gt + 1;
  }

  return decodeHtmlEntities(parts.join(""));
}

/**
 * Extracts readable text from HTML in strict O(n) linear time without backtracking regexes
 * or whole-document toLowerCase() copies (preserving exact UTF-16 offsets across Unicode chars).
 * Keeps `<template>` and `<noscript>` content appended after main text and never inserts spaces
 * around inline tags (`a`, `strong`, `em`, `span`, etc.).
 */
export function extractVisibleText(raw: string, contentType: string | null): string {
  const isHtml =
    !contentType ||
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml");
  if (!isHtml) return raw;

  const deferred: string[] = [];
  const main = scanHtmlToParts(raw, "visible", deferred);
  if (deferred.length === 0) return main;
  const extras = deferred
    .map((chunk) => scanHtmlToParts(chunk, "visible", null).trim())
    .filter(Boolean);
  return extras.length > 0 ? `${main} ${extras.join(" ")}` : main;
}

export interface StructuredPageText {
  title: string | null;
  text: string;
  isHtml: boolean;
}

function cleanStructuredLines(decoded: string): string {
  const lines = decoded.replace(/\r\n/g, "\n").split("\n").map((line) =>
    line
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .trim(),
  );

  // Collapse consecutive empty lines into at most one empty line (paragraph separator `\n\n`).
  const paragraphs: string[] = [];
  let blankRun = 0;
  for (const line of lines) {
    if (!line || line === "-" || /^#{1,6}$/.test(line)) {
      blankRun += 1;
      continue;
    }
    if (paragraphs.length > 0 && blankRun > 0) {
      paragraphs.push("");
    }
    paragraphs.push(line);
    blankRun = 0;
  }
  return paragraphs.join("\n").trim();
}

/**
 * Extracts structured, paragraph-preserving text from HTML (including collapsed DOM sections such
 * as `<details>`, `<template>`, and `<noscript>`) in strict O(n) linear time for playbook review.
 * Inline tags emit no extra spaces and table cells separate with a single space.
 */
export function extractStructuredPageText(
  raw: string,
  contentType: string | null,
): StructuredPageText {
  const lowerCt = (contentType ?? "").toLowerCase();
  const isHtml =
    lowerCt.includes("text/html") ||
    lowerCt.includes("application/xhtml") ||
    (!lowerCt && /<(?:!doctype|html|head|body|article|main|p|div)\b/i.test(raw.slice(0, 2048)));
  if (!isHtml) {
    const cleanedPlain = raw.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return { title: null, text: cleanedPlain, isHtml: false };
  }

  const title = extractHtmlTitle(raw) ?? null;
  const metaDesc = extractHtmlMetaDescription(raw);

  const deferred: string[] = [];
  const mainDecoded = scanHtmlToParts(raw, "structured", deferred);
  let bodyText = cleanStructuredLines(mainDecoded);

  if (deferred.length > 0) {
    const extraBlocks = deferred
      .map((chunk) => cleanStructuredLines(scanHtmlToParts(chunk, "structured", null)))
      .filter(Boolean);
    if (extraBlocks.length > 0) {
      bodyText = bodyText ? `${bodyText}\n\n${extraBlocks.join("\n\n")}` : extraBlocks.join("\n\n");
    }
  }

  const preamble: string[] = [];
  if (title && !bodyText.toLowerCase().includes(title.toLowerCase().slice(0, 60))) {
    preamble.push(`# ${title}`);
  }
  if (metaDesc && !bodyText.toLowerCase().includes(metaDesc.toLowerCase().slice(0, 60))) {
    preamble.push(metaDesc);
  }
  if (preamble.length > 0) {
    bodyText = bodyText ? `${preamble.join("\n\n")}\n\n${bodyText}` : preamble.join("\n\n");
  }

  return { title, text: bodyText, isHtml: true };
}

/**
 * Detects completely empty HTTP 200 HTML responses. Non-empty bot challenges, login walls, or
 * JS-only navigation shells are left for the reviewer to judge when zero cited quotes match
 * (no keyword wordlists or character-length thresholds).
 */
export function detectUnreadableHtmlPage(
  _rawHtml: string,
  extractedText: string,
  _finalUrl: string,
): { status: "empty_shell"; detail: string } | null {
  if (!extractedText.trim()) {
    return {
      status: "empty_shell",
      detail: "Page returned no readable text.",
    };
  }
  return null;
}

export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class LocalQuoteVerifier implements QuoteVerifierPort {
  private readonly fetchOptions: SafeFetchOptions;

  constructor(fetchOptions: SafeFetchOptions = {}) {
    this.fetchOptions = fetchOptions;
  }

  async verifyQuotes(items: readonly QuoteVerifyRequest[]): Promise<QuoteVerifyResult[]> {
    // Key results by positional index (never by ref alone) so duplicate refs cannot overwrite each other.
    const byUrl = new Map<string, Array<{ index: number; req: QuoteVerifyRequest }>>();
    items.forEach((req, index) => {
      const list = byUrl.get(req.url) ?? [];
      list.push({ index, req });
      byUrl.set(req.url, list);
    });

    const results: Array<QuoteVerifyResult | undefined> = new Array(items.length);

    await Promise.all(
      [...byUrl.entries()].map(async ([url, group]) => {
        try {
          const res = await safeFetch(url, {
            timeoutMs: 10_000,
            maxBytes: 2 * 1024 * 1024,
            ...this.fetchOptions,
          });
          if (res.status >= 200 && res.status < 300) {
            const contentType = res.headers.get("content-type");
            const visible = extractVisibleText(res.text, contentType).normalize("NFC");
            const page = quotablePage(visible);
            const title = extractHtmlTitle(res.text);
            for (const { index, req } of group) {
              if (!normalizeText(req.quote)) {
                results[index] = {
                  ref: req.ref,
                  status: "rejected",
                  reasonCode: "INVALID_ARGUMENTS",
                  detail: "Quote text cannot be empty",
                };
                continue;
              }
              const found = quoteOnPage(page, req.quote);
              if (found) {
                results[index] = {
                  ref: req.ref,
                  status: "verified",
                  ...(title ? { title } : {}),
                  ...(found.wording ? { wording: found.wording } : {}),
                };
              } else {
                const closest = offeredPassage(page, req.quote);
                results[index] = {
                  ref: req.ref,
                  status: "rejected",
                  reasonCode: "QUOTE_NOT_FOUND",
                  detail: "Submitted quote was not found verbatim on the fetched page",
                  ...(closest ? { closest } : {}),
                };
              }
            }
            return;
          }

          const detail = `Page returned HTTP ${res.status}; quote recorded as unverified`;
          for (const { index, req } of group) {
            results[index] = {
              ref: req.ref,
              status: "host_quoted_unverified",
              detail,
            };
          }
        } catch (error) {
          if (error instanceof SafeFetchError) {
            if (error.code === "INVALID_URL" || error.code === "BLOCKED_HOST") {
              for (const { index, req } of group) {
                results[index] = {
                  ref: req.ref,
                  status: "rejected",
                  reasonCode: "INVALID_ARGUMENTS",
                  detail: error.message,
                };
              }
              return;
            }
            if (
              error.code === "NETWORK_ERROR" &&
              /ENOTFOUND|EAI_NONAME|DNS lookup failed/i.test(error.message)
            ) {
              for (const { index, req } of group) {
                results[index] = {
                  ref: req.ref,
                  status: "rejected",
                  reasonCode: "SITE_UNREACHABLE",
                  detail: error.message,
                };
              }
              return;
            }
          }
          const detail = error instanceof Error ? error.message : String(error);
          for (const { index, req } of group) {
            results[index] = {
              ref: req.ref,
              status: "host_quoted_unverified",
              detail,
            };
          }
        }
      }),
    );

    return items.map(
      (item, idx) =>
        results[idx] ?? {
          ref: item.ref,
          status: "host_quoted_unverified",
          detail: "Verification did not produce a result",
        },
    );
  }
}
