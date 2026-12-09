// SSRF-safe local quote verifier with linear-time HTML text extraction and per-item result isolation.
import type { QuoteVerifierPort, QuoteVerifyRequest, QuoteVerifyResult } from "@quietwinners/core";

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

const SKIP_BLOCK_TAGS = new Set(["script", "style", "noscript", "svg", "template"]);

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

/**
 * Extracts visible text from HTML in strict O(n) linear time without backtracking regexes
 * or whole-document toLowerCase() copies (preserving exact UTF-16 offsets across Unicode chars).
 * Strips HTML comments, non-visible container elements (script/style/noscript/svg/template), and tags.
 */
export function extractVisibleText(raw: string, contentType: string | null): string {
  const isHtml =
    !contentType ||
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml");
  if (!isHtml) return raw;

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

    // HTML comment <!-- ... -->
    if (raw.startsWith("<!--", lt)) {
      const endComment = raw.indexOf("-->", lt + 4);
      parts.push(" ");
      i = endComment < 0 ? len : endComment + 3;
      continue;
    }

    // Find end of opening/closing tag in O(tag length)
    const gt = raw.indexOf(">", lt + 1);
    if (gt < 0) {
      // Unclosed tag at EOF
      break;
    }

    // Parse ASCII-lowercased tag name directly from `raw` so offsets never drift on Unicode chars.
    let nameStart = lt + 1;
    while (nameStart < gt && raw.charCodeAt(nameStart) <= 32) nameStart += 1;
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
    parts.push(" ");

    if (tagName && hasBoundary && SKIP_BLOCK_TAGS.has(tagName)) {
      // Self-closing tag (e.g. <svg/>) does not consume a closing tag
      const isSelfClosing = gt > lt + 1 && raw.charCodeAt(gt - 1) === 47;
      if (isSelfClosing) {
        i = gt + 1;
        continue;
      }
      const closeIdx = findClosingTagAsciiCI(raw, tagName, gt + 1);
      if (closeIdx < 0) {
        // Unclosed script/style block consumes until EOF in linear time (matches HTML5 parsing)
        break;
      }
      const closeGt = raw.indexOf(">", closeIdx + 2 + tagName.length);
      i = closeGt < 0 ? len : closeGt + 1;
      continue;
    }

    i = gt + 1;
  }

  return decodeHtmlEntities(parts.join(""));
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
            const visible = normalizeText(extractVisibleText(res.text, contentType)).toLowerCase();
            const title = extractHtmlTitle(res.text);
            for (const { index, req } of group) {
              const needle = normalizeText(req.quote).toLowerCase();
              if (!needle) {
                results[index] = {
                  ref: req.ref,
                  status: "rejected",
                  reasonCode: "INVALID_ARGUMENTS",
                  detail: "Quote text cannot be empty",
                };
                continue;
              }
              if (visible.includes(needle)) {
                results[index] = {
                  ref: req.ref,
                  status: "verified",
                  ...(title ? { title } : {}),
                };
              } else {
                results[index] = {
                  ref: req.ref,
                  status: "rejected",
                  reasonCode: "QUOTE_NOT_FOUND",
                  detail: "Submitted quote was not found verbatim on the fetched page",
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
