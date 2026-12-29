// Text helpers for playbook prose: source links, quote deep links, and code spans.

import { type PlaybookQuote, type PlaybookSource, SOURCE_LINK_WORDS } from "@quietwinners/core/browser";
import { Fragment, type ReactNode, useId, useMemo } from "react";

import { RendererLink, sanitizeRendererHref } from "../../i18n.js";
import { BlockContext } from "../CiteScope.js";
import type { MarginSourceEntry } from "../MarginCitations.js";

const CODE_SPAN = "`[^`\\n]+`";
const SOURCE_LINK = String.raw`\[${SOURCE_LINK_WORDS}\]\(R[1-9]\d*\)`;
const INLINE_TOKEN_RE = new RegExp(`(${CODE_SPAN}|${SOURCE_LINK})`, "g");
const SOURCE_LINK_RE = new RegExp(String.raw`^\[(${SOURCE_LINK_WORDS})\]\((R[1-9]\d*)\)$`);
const CODE_SPAN_SPLIT_RE = new RegExp(`(${CODE_SPAN})`);

type CitedDisplayToken =
  | { kind: "text"; value: string }
  | { kind: "code"; value: string }
  | { kind: "link"; label: string; ref: string };

function encodeTextFragmentPart(text: string): string {
  return encodeURIComponent(text).replace(/-/g, "%2D").replace(/,/g, "%2C");
}

/**
 * Builds a browser Scroll-to-Text-Fragment URL (`#:~:text=...`) pointing directly to a verbatim
 * quote on the source page. Falls back to the plain sanitized URL for quotes the page text lacks
 * (`from_image`), very short snippets, or URLs that already contain a text fragment directive.
 */
export function buildQuoteHref(
  rawUrl: string | null | undefined,
  quote?: Pick<PlaybookQuote, "text" | "from_image"> | null,
): string | null {
  const safeUrl = sanitizeRendererHref(rawUrl, true);
  if (!safeUrl) return null;
  if (!quote || quote.from_image) return safeUrl;
  const raw = asTrimmedText(quote.text);
  if (raw.length < 3 || safeUrl.includes(":~:text=")) return safeUrl;

  const lines = raw
    .split(/\r?\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 3);
  if (lines.length === 0) return safeUrl;
  const target = lines.reduce((best, cur) => (cur.length > best.length ? cur : best), lines[0]!);

  const words = target.split(" ").filter(Boolean);
  let directive: string;
  if (words.length >= 12) {
    directive = `${encodeTextFragmentPart(words.slice(0, 5).join(" "))},${encodeTextFragmentPart(words.slice(-5).join(" "))}`;
  } else if (words.length <= 2 && target.length > 44) {
    // Whole characters: encodeURIComponent throws on half an emoji
    const chars = [...target];
    directive = `${encodeTextFragmentPart(chars.slice(0, 16).join(""))},${encodeTextFragmentPart(chars.slice(-16).join(""))}`;
  } else {
    directive = encodeTextFragmentPart(target);
  }

  const sep = safeUrl.includes("#") ? ":~:text=" : "#:~:text=";
  return sanitizeRendererHref(`${safeUrl}${sep}${directive}`, true) ?? safeUrl;
}

/**
 * Collects referenced source keys from inline `[label](R1)` links, or the sole source when
 * `orSole` says it may stand for a row that links to none.
 */
export function collectRowSourceRefs(
  texts: readonly string[],
  cite: PlaybookCiteContextValue,
  orSole = true,
): string[] {
  const linked: string[] = [];
  for (const part of texts.flatMap((text) => text.split(INLINE_TOKEN_RE))) {
    const link = SOURCE_LINK_RE.exec(part);
    if (link?.[2]) {
      linked.push(link[2].toUpperCase());
    }
  }
  if (orSole && linked.length === 0 && cite.entries.size === 1) linked.push(...cite.entries.keys());
  return linked;
}

/**
 * The source behind a row: the first one its words link to via `[label](R1)`, or the sole source
 * when a playbook cites only one source.
 */
export function findRowSource(
  texts: readonly string[],
  cite: PlaybookCiteContextValue,
  orSole = true,
): MarginSourceEntry | null {
  for (const ref of collectRowSourceRefs(texts, cite, orSole)) {
    const entry = cite.entries.get(ref);
    if (entry?.url) return entry;
  }
  return null;
}

function buildCitedDisplayTokens(text: string): CitedDisplayToken[] {
  const parts = text ? text.split(INLINE_TOKEN_RE) : [];
  const tokens: CitedDisplayToken[] = [];

  for (const part of parts) {
    if (!part) continue;

    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      tokens.push({ kind: "code", value: part.slice(1, -1) });
      continue;
    }

    const linkMatch = SOURCE_LINK_RE.exec(part);
    if (linkMatch?.[1] && linkMatch[2]) {
      tokens.push({ kind: "link", label: linkMatch[1], ref: linkMatch[2].toUpperCase() });
      continue;
    }

    const prev = tokens[tokens.length - 1];
    if (prev?.kind === "text") {
      prev.value += part;
    } else {
      tokens.push({ kind: "text", value: part });
    }
  }

  return tokens;
}

/** Playbook text with `[label](R#)` reduced to its label, for headings and wording the reader copies. */
export function plainPlaybookText(text: string): string {
  return buildCitedDisplayTokens(text)
    .map((token) => {
      if (token.kind === "text") return token.value;
      if (token.kind === "code") return `\`${token.value}\``;
      return token.label;
    })
    .join("")
    .trim();
}

export function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

export function asTrimmedText(value: unknown): string {
  return asText(value).trim();
}

export function asTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const text = asTrimmedText(item);
    if (text) out.push(text);
  }
  return out;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function humanizeToken(raw: string): string {
  return raw.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function resolveEnumLabel(
  messages: Readonly<Record<string, string>>,
  t: (key: string) => string,
  prefix: string,
  raw: unknown,
): string {
  const token = asTrimmedText(raw);
  if (!token) return "";
  const key = `${prefix}.${token}`;
  if (Object.prototype.hasOwnProperty.call(messages, key)) {
    return t(key);
  }
  return humanizeToken(token);
}

export function hostFromUrl(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

export interface PlaybookCiteContextValue {
  entries: ReadonlyMap<string, MarginSourceEntry>;
  sources?: ReadonlyMap<string, PlaybookSource>;
}

/** Link words may themselves hold a code span, as in [`robots.txt` rules](R1). */
function linkLabel(text: string): ReactNode {
  return text.split(CODE_SPAN_SPLIT_RE).map((part, idx) =>
    part.length > 2 && part.startsWith("`") && part.endsWith("`") ? (
      <code key={idx} className="qw-pb-code">
        {part.slice(1, -1)}
      </code>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    ),
  );
}

/**
 * Renders playbook prose. `[text](R2)` links to that source and backticks become inline code.
 */
export function PlaybookCitedText({
  text,
  cite,
}: {
  text: string;
  cite: PlaybookCiteContextValue;
  scopeKey: string;
}) {
  const safeText = asText(text);
  const tokens = useMemo(
    () => (safeText ? buildCitedDisplayTokens(safeText) : []),
    [safeText],
  );
  if (!safeText) return null;

  return (
    <>
      {tokens.map((token, idx) => {
        if (token.kind === "text") return <Fragment key={idx}>{token.value}</Fragment>;

        if (token.kind === "code") {
          return (
            <code key={idx} className="qw-pb-code">
              {token.value}
            </code>
          );
        }

        const href = sanitizeRendererHref(cite.entries.get(token.ref)?.url ?? null, true);
        return href ? (
          <RendererLink key={idx} href={href} external className="qw-pb-link">
            {linkLabel(token.label)}
          </RendererLink>
        ) : (
          <Fragment key={idx}>{linkLabel(token.label)}</Fragment>
        );
      })}
    </>
  );
}

/** Groups prose into one citation block. */
export function PlaybookCitedBlock({
  as: Tag = "div",
  className,
  children,
  ...data
}: {
  as?: "div" | "p" | "li";
  className?: string;
  children: ReactNode;
  [key: `data-${string}`]: string | undefined;
}) {
  const block = useId();
  return (
    <BlockContext.Provider value={block}>
      <Tag className={className} data-block={block} {...data}>
        {children}
      </Tag>
    </BlockContext.Provider>
  );
}
