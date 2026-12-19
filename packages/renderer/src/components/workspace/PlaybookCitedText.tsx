// Text helpers for playbook prose: inline citations, source links, and code spans.

import { Fragment, type ReactNode, useId, useMemo } from "react";

import { RendererLink, sanitizeRendererHref } from "../../i18n.js";
import { BlockContext } from "../CiteScope.js";
import { type MarginSourceEntry, SharedCitePill } from "../MarginCitations.js";

// Attribution tags an assistant leaves for the next one: deduced, or vouched for by its author alone.
const HIDDEN_TAG_CJK =
  "(?:\\u63a8\\u65ad|\\u63a8\\u6f14|\\u63a8\\u6d4b|\\u63a8\\u7406|\\u672a\\u6838(?:\\u5b9e|\\u9a8c)?|\\u672a\\u9a8c\\u8bc1|\\u5f85(?:\\u6838\\u5b9e|\\u9a8c\\u8bc1))";
const HIDDEN_TAG_ASCII =
  "(?:[Ii][Nn][Ff][Ee][Rr][Ee][Nn][Cc][Ee]|[Uu][Nn][Vv][Ee][Rr][Ii][Ff][Ii][Ee][Dd])";
const HIDDEN_TAG = `(?:\\[${HIDDEN_TAG_ASCII}\\]|\\[${HIDDEN_TAG_CJK}\\]|\\u3014${HIDDEN_TAG_CJK}\\u3015|\\u3010${HIDDEN_TAG_CJK}\\u3011|\\uff3b${HIDDEN_TAG_CJK}\\uff3d)`;
const CODE_SPAN = "`[^`\\n]+`";
const SOURCE_LINK = "\\[[^\\]\\n]{1,120}\\]\\(R[1-9]\\d*\\)";
const INLINE_TOKEN_RE = new RegExp(
  `(${CODE_SPAN}|${SOURCE_LINK}|\\[R[1-9]\\d*(?:(?:\\s*,\\s*R[1-9]\\d*)+|\\s+[^\\]]{1,80})?\\]|${HIDDEN_TAG})`,
  "g",
);
const SINGLE_REF_RE = /^\[(R[1-9]\d*)(?:\s+([^\]]{1,80}))?\]$/;
const SOURCE_LINK_RE = /^\[([^\]\n]{1,120})\]\((R[1-9]\d*)\)$/;
const MULTI_REF_RE = /^\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)+)\]$/;
const HIDDEN_TAG_RE = new RegExp(`^${HIDDEN_TAG}$`);
const CODE_SPAN_SPLIT_RE = new RegExp(`(${CODE_SPAN})`);
const WORD_JOINER = "\u2060";
/** Inline citation pills appear only once a playbook cites more sources than this. */
export const PLAYBOOK_INLINE_CITATION_THRESHOLD = 10;
const CJK_END_RE =
  /[\u3400-\u9fff\u3001\u3002\uff01\uff0c\uff1a\uff1b\uff1f\uff09\u300b\u300d\u300f\u3011]$/;
const CJK_START_RE = /^[\u3400-\u9fff\u300a\u300c\u300e\u3010\uff08]/;
const OPENING_OR_NEWLINE_END_RE =
  /(?:[\n([{\u201c\u2018\uff08\uff3b\u300a\u300c\u300e\u3010\u3014]|(?:^|[\s([{\u201c\u2018\uff08\uff3b\u300a\u300c\u300e\u3010\u3014])["'])$/;
const CLOSING_OR_PUNCT_START_RE =
  /^(?:[\n.,;:!?)\]}\u201d\u2019\u2026\u3001\u3002\u300b\u300d\u300f\u3011\u3015\uff01\uff0c\uff09\uff1a\uff1b\uff1f\uff3d]|\u2014(?!\s)|["'](?:$|[\s.,;:!?)\]}\u3001\u3002\uff01\uff0c\uff1a\uff1b\uff1f\uff09\u300b\u300d\u300f\u3011]))/;

type CitedDisplayToken =
  | { kind: "text"; value: string }
  | { kind: "code"; value: string }
  | { kind: "link"; label: string; ref: string }
  | { kind: "ref"; raw: string; refs: string[]; multi: boolean };

/**
 * The source behind a row: the first one it cites as [R1] that can be opened, then one its words link to.
 * When a playbook has a single source, its rows point there without citing it.
 */
export function findRowSource(
  texts: readonly string[],
  cite: PlaybookCiteContextValue,
): MarginSourceEntry | null {
  const cited: string[] = [];
  const linked: string[] = [];
  for (const part of texts.flatMap((text) => text.split(INLINE_TOKEN_RE))) {
    const link = SOURCE_LINK_RE.exec(part);
    if (link?.[2]) {
      linked.push(link[2]);
      continue;
    }
    const refs = MULTI_REF_RE.exec(part)?.[1] ?? SINGLE_REF_RE.exec(part)?.[1];
    if (refs) cited.push(...refs.split(",").map((ref) => ref.trim()));
  }
  const refs = [...cited, ...linked];
  if (refs.length === 0 && cite.entries.size === 1) refs.push(...cite.entries.keys());
  for (const ref of refs) {
    const entry = cite.entries.get(ref);
    if (entry?.url) return entry;
  }
  return null;
}

function buildCitedDisplayTokens(
  text: string,
  showInlineCitations: boolean,
): CitedDisplayToken[] {
  const parts = text ? text.split(INLINE_TOKEN_RE) : [];
  const tokens: CitedDisplayToken[] = [];
  let strippedSinceLastVisible = false;

  const appendText = (rawChunk: string) => {
    if (!strippedSinceLastVisible) {
      if (!rawChunk) return;
      const prev = tokens[tokens.length - 1];
      if (prev?.kind === "text") {
        prev.value += rawChunk;
      } else {
        tokens.push({ kind: "text", value: rawChunk });
      }
      return;
    }

    const prev = tokens[tokens.length - 1];
    const hasPriorText = prev?.kind === "text";
    const leftRaw = hasPriorText ? prev.value : "";
    const hadTrailingSpace = /[ \t]+$/.test(leftRaw);
    const leftTrimmed = leftRaw.replace(/[ \t]+$/, "");
    const hasPriorVisible =
      (hasPriorText ? tokens.length > 1 : tokens.length > 0) || Boolean(leftTrimmed);

    const hadLeadingSpace = /^[ \t]+/.test(rawChunk);
    const rightTrimmed = rawChunk.replace(/^[ \t]+/, "");

    // Pure horizontal whitespace after a stripped token: keep seam open until we see what follows.
    if (!rightTrimmed) {
      if (!hasPriorVisible) return;
      if (hasPriorText) {
        if (OPENING_OR_NEWLINE_END_RE.test(leftTrimmed)) {
          prev.value = leftTrimmed;
        } else if (hadTrailingSpace || hadLeadingSpace) {
          prev.value = `${leftTrimmed} `;
        }
        if (!prev.value) tokens.pop();
      } else if (hadLeadingSpace) {
        tokens.push({ kind: "text", value: " " });
      }
      return;
    }

    strippedSinceLastVisible = false;

    if (!hasPriorVisible) {
      if (hasPriorText) tokens.pop();
      tokens.push({ kind: "text", value: rightTrimmed });
      return;
    }

    const needsSpace =
      (hadTrailingSpace || hadLeadingSpace) &&
      !OPENING_OR_NEWLINE_END_RE.test(leftTrimmed) &&
      !CLOSING_OR_PUNCT_START_RE.test(rightTrimmed) &&
      !(CJK_END_RE.test(leftTrimmed) && CJK_START_RE.test(rightTrimmed));

    const joinedRight = `${needsSpace ? " " : ""}${rightTrimmed}`;
    if (hasPriorText) {
      prev.value = `${leftTrimmed}${joinedRight}`;
      if (!prev.value) tokens.pop();
    } else if (joinedRight) {
      tokens.push({ kind: "text", value: joinedRight });
    }
  };

  const trimBeforeVisibleRef = () => {
    const prev = tokens[tokens.length - 1];
    if (prev?.kind === "text" && /[ \t]+$/.test(prev.value)) {
      prev.value = prev.value.replace(/[ \t]+$/, "");
      if (!prev.value) tokens.pop();
    }
  };

  const closeSeam = () => {
    if (!strippedSinceLastVisible) return;
    const prev = tokens[tokens.length - 1];
    if (prev?.kind === "text" && /[ \t]+$/.test(prev.value)) {
      const trimmed = prev.value.replace(/[ \t]+$/, "");
      prev.value = !trimmed || OPENING_OR_NEWLINE_END_RE.test(trimmed) ? trimmed : `${trimmed} `;
      if (!prev.value) tokens.pop();
    }
    strippedSinceLastVisible = false;
  };

  for (const part of parts) {
    if (!part) continue;

    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      closeSeam();
      tokens.push({ kind: "code", value: part.slice(1, -1) });
      continue;
    }

    const linkMatch = SOURCE_LINK_RE.exec(part);
    if (linkMatch?.[1] && linkMatch[2]) {
      closeSeam();
      tokens.push({ kind: "link", label: linkMatch[1], ref: linkMatch[2].toUpperCase() });
      continue;
    }

    if (HIDDEN_TAG_RE.test(part)) {
      strippedSinceLastVisible = true;
      continue;
    }

    const multiMatch = MULTI_REF_RE.exec(part);
    if (multiMatch?.[1]) {
      if (!showInlineCitations) {
        strippedSinceLastVisible = true;
        continue;
      }
      strippedSinceLastVisible = false;
      trimBeforeVisibleRef();
      tokens.push({
        kind: "ref",
        raw: part,
        refs: multiMatch[1].split(",").map((r) => r.trim().toUpperCase()),
        multi: true,
      });
      continue;
    }

    const singleMatch = SINGLE_REF_RE.exec(part);
    if (singleMatch?.[1]) {
      if (!showInlineCitations) {
        strippedSinceLastVisible = true;
        continue;
      }
      strippedSinceLastVisible = false;
      trimBeforeVisibleRef();
      tokens.push({
        kind: "ref",
        raw: part,
        refs: [singleMatch[1].toUpperCase()],
        multi: false,
      });
      continue;
    }

    appendText(part);
  }

  if (strippedSinceLastVisible && tokens.length > 0) {
    const last = tokens[tokens.length - 1];
    if (last?.kind === "text" && /[ \t]+$/.test(last.value)) {
      last.value = last.value.replace(/[ \t]+$/, "");
      if (!last.value) tokens.pop();
    }
  }

  return tokens;
}

/** Playbook text without its citation and attribution tags, for headings and wording the reader copies. */
export function plainPlaybookText(text: string): string {
  return buildCitedDisplayTokens(text, false)
    .map((token) => {
      if (token.kind === "text") return token.value;
      if (token.kind === "code") return `\`${token.value}\``;
      return token.kind === "link" ? token.label : "";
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
  showInlineCitations: boolean;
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
 * Renders playbook prose. `[text](R2)` links to that source, backticks become code, and `[R2]`
 * turns into a numbered pill only when the playbook cites enough sources; otherwise it is dropped
 * without leaving a gap. `[Inference]` and `[Unverified]` are never shown.
 */
export function PlaybookCitedText({
  text,
  cite,
  scopeKey,
}: {
  text: string;
  cite: PlaybookCiteContextValue;
  scopeKey: string;
}) {
  const safeText = asText(text);
  const tokens = useMemo(
    () => (safeText ? buildCitedDisplayTokens(safeText, cite.showInlineCitations) : []),
    [safeText, cite.showInlineCitations],
  );
  if (!safeText) return null;

  const renderRefPill = (refKey: string, uniqueKey: string, fallbackRaw: string) => {
    const entry = cite.entries.get(refKey);
    if (!entry) {
      return (
        <span key={uniqueKey} className="qw-pb-cite-unresolved" data-citation-ref={refKey}>
          {fallbackRaw}
        </span>
      );
    }
    return <SharedCitePill key={uniqueKey} entry={entry} />;
  };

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

        if (token.kind === "link") {
          const href = sanitizeRendererHref(cite.entries.get(token.ref)?.url ?? null, true);
          return href ? (
            <RendererLink key={idx} href={href} external className="qw-pb-link">
              {linkLabel(token.label)}
            </RendererLink>
          ) : (
            <Fragment key={idx}>{linkLabel(token.label)}</Fragment>
          );
        }

        return (
          <Fragment key={idx}>
            {WORD_JOINER}
            {token.multi ? (
              <span className="qw-cite-run">
                {token.refs.map((refKey, rIdx) =>
                  renderRefPill(refKey, `${scopeKey}:${idx}:${rIdx}:${refKey}`, `[${refKey}]`),
                )}
              </span>
            ) : (
              renderRefPill(token.refs[0] ?? "", `${scopeKey}:${idx}`, token.raw)
            )}
          </Fragment>
        );
      })}
    </>
  );
}

/** Groups prose into one citation block so hovering a pill highlights only its own text. */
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
