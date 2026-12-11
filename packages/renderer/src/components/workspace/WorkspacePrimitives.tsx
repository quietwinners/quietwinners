// Shared presentational primitives scoped strictly under .qw-ui (no legacy report CSS dependencies).

import { ExternalLink } from "lucide-react";
import { Fragment, useMemo, useState, type ComponentPropsWithoutRef } from "react";
import Markdown, { type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";

import type { WorkspaceFormatters } from "../../format.js";
import { RendererLink, sanitizeRendererHref, useRendererContext } from "../../i18n.js";
import { iconHost, initialsOf, safeHttpUrl } from "../../model.js";
import type {
  WorkspaceEvidenceRef,
  WorkspaceInspectPayload,
  WorkspaceSourceLayer,
} from "../../workspaceTypes.js";

export function joinClasses(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}

export function useMergedWorkspaceFormatters(
  override?: Partial<WorkspaceFormatters>,
): WorkspaceFormatters {
  const { formatters } = useRendererContext();
  return useMemo(() => (override ? { ...formatters, ...override } : formatters), [
    formatters,
    override,
  ]);
}

export function normalizeSourceTone(layer: WorkspaceSourceLayer): "official" | "local" | "empty" {
  if (layer === "official") return "official";
  if (layer === "empty") return "empty";
  return "local";
}

export function sourceLayerLabel(
  layer: WorkspaceSourceLayer,
  t: (key: string) => string,
): string {
  if (layer === "official") return t("workspace.matrix.layerOfficial");
  if (layer === "local") return t("workspace.matrix.layerLocal");
  if (layer === "your_ai" || layer === "ai") return t("workspace.matrix.layerAi");
  return "";
}

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const SENTINEL_ORIGIN = "https://example.invalid";
const RASTER_DATA_IMAGE_RE =
  /^data:image\/(?:png|jpeg|jpg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i;

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_COLOR_RE =
  /^rgba?\(\s*\d{1,3}%?\s*(?:,\s*\d{1,3}%?\s*,\s*\d{1,3}%?(?:\s*,\s*(?:0|1|0?\.\d+|\d{1,3}%))?|\s+\d{1,3}%?\s+\d{1,3}%?(?:\s*\/\s*(?:0|1|0?\.\d+|\d{1,3}%))?)\s*\)$/;
const HSL_COLOR_RE =
  /^hsla?\(\s*\d{1,3}(?:\.\d+)?(?:deg|rad|grad|turn)?\s*(?:,\s*\d{1,3}(?:\.\d+)?%\s*,\s*\d{1,3}(?:\.\d+)?%(?:\s*,\s*(?:0|1|0?\.\d+|\d{1,3}%))?|\s+\d{1,3}(?:\.\d+)?%\s+\d{1,3}(?:\.\d+)?%(?:\s*\/\s*(?:0|1|0?\.\d+|\d{1,3}%))?)\s*\)$/;
const SCOPED_CSS_VAR_RE = /^var\(--qw-[A-Za-z0-9-]+\)$/;

const EDITABLE_TARGET_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"]';
const INTERACTIVE_TARGET_SELECTOR =
  'a, button, input, select, textarea, [contenteditable="true"], [contenteditable=""], [role="button"], [role="textbox"]';

/**
 * Validates favicon image sources against control chars, backslash/origin tricks,
 * and SVG data URIs (only raster data URLs, same-origin relative paths, and http/https URLs allowed).
 */
export function safeFaviconSrc(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  if (CONTROL_CHAR_RE.test(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("\\")) return null;
    try {
      const resolved = new URL(trimmed, SENTINEL_ORIGIN);
      return resolved.origin === SENTINEL_ORIGIN ? trimmed : null;
    } catch {
      return null;
    }
  }
  if (/^data:/i.test(trimmed)) {
    return RASTER_DATA_IMAGE_RE.test(trimmed) ? trimmed : null;
  }
  return safeHttpUrl(trimmed);
}

/**
 * Strict allowlist for inline CSS colors: hex (#RGB/#RRGGBB/#RRGGBBAA),
 * numeric rgb()/rgba()/hsl()/hsla(), or scoped var(--qw-...).
 */
export function safeCssColor(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  if (CONTROL_CHAR_RE.test(raw)) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    HEX_COLOR_RE.test(trimmed) ||
    RGB_COLOR_RE.test(trimmed) ||
    HSL_COLOR_RE.test(trimmed) ||
    SCOPED_CSS_VAR_RE.test(trimmed)
  ) {
    return trimmed;
  }
  return undefined;
}

export function hasKeyboardModifier(event: {
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}): boolean {
  return Boolean(event.metaKey || event.ctrlKey || event.altKey);
}

function matchesTargetSelector(target: EventTarget | null, selector: string): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    closest?: (sel: string) => unknown;
    parentElement?: { closest?: (sel: string) => unknown } | null;
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  if (typeof el.closest === "function") {
    if (el.closest(selector)) return true;
  } else if (typeof el.parentElement?.closest === "function") {
    if (el.parentElement.closest(selector)) return true;
  }
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  if (selector === EDITABLE_TARGET_SELECTOR) {
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  } else if (
    tag === "A" ||
    tag === "BUTTON" ||
    tag === "INPUT" ||
    tag === "SELECT" ||
    tag === "TEXTAREA"
  ) {
    return true;
  }
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === "function") {
    const ce = el.getAttribute("contenteditable");
    if (ce === "true" || ce === "") return true;
    const role = el.getAttribute("role");
    if (role === "textbox" || (selector === INTERACTIVE_TARGET_SELECTOR && role === "button")) {
      return true;
    }
  }
  return false;
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  return matchesTargetSelector(target, EDITABLE_TARGET_SELECTOR);
}

export function isInteractiveTarget(target: EventTarget | null): boolean {
  return matchesTargetSelector(target, INTERACTIVE_TARGET_SELECTOR);
}

/**
 * Returns true when a Space keydown event should trigger row/item quick peek
 * (no modifier keys pressed and focus is not inside an interactive or editable element).
 */
export function shouldTriggerSpacePeek(event: {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target: EventTarget | null;
}): boolean {
  if (hasKeyboardModifier(event)) return false;
  if (event.key !== " " && event.code !== "Space") return false;
  return !isInteractiveTarget(event.target);
}

/**
 * Returns true when a click on a clickable cell/row container should trigger onInspect
 * (event not already prevented and click did not originate inside an interactive child).
 */
export function shouldTriggerInspectClick(event: {
  target: EventTarget | null;
  defaultPrevented?: boolean;
}): boolean {
  if (event.defaultPrevented) return false;
  return !isInteractiveTarget(event.target);
}

export function WorkspaceSiteBadge({
  host,
  size = "md",
}: {
  host: string;
  size?: "sm" | "md" | "lg";
}) {
  const { faviconUrl } = useRendererContext();
  const [failed, setFailed] = useState(false);
  const cleanHost = iconHost(host) ?? host;
  const rawSrc = !failed && cleanHost ? faviconUrl(cleanHost) : null;
  const src = safeFaviconSrc(rawSrc);
  const initials = initialsOf(cleanHost || host);

  return (
    <span
      className={`qw-site-badge qw-site-badge--${size}`}
      aria-hidden="true"
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="qw-site-badge-img"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="qw-site-badge-initials">{initials}</span>
      )}
    </span>
  );
}

/**
 * Deterministic 48x18 inline sparkline SVG for 6-month trend display inside matrix cells and metric rows.
 */
export function InlineSparkline({
  values,
  label,
}: {
  values?: readonly (number | null)[];
  label: string;
}) {
  if (!values || values.length < 2) return null;
  const numeric = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (numeric.length < 2) return null;

  const width = 48;
  const height = 18;
  const padX = 1.5;
  const padY = 2.5;
  const min = Math.min(...numeric);
  const max = Math.max(...numeric);
  const span = max - min || 1;
  const stepX = (width - padX * 2) / Math.max(1, values.length - 1);

  const coords: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < values.length; i += 1) {
    const val = values[i];
    if (typeof val !== "number" || !Number.isFinite(val)) continue;
    const x = padX + i * stepX;
    const norm = (val - min) / span;
    const y = height - padY - norm * (height - padY * 2);
    coords.push({ x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) });
  }
  if (coords.length < 2) return null;

  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  const firstNum = numeric[0]!;
  const lastNum = numeric[numeric.length - 1]!;
  const trendTone = lastNum > firstNum ? "up" : lastNum < firstNum ? "down" : "flat";
  const polyline = coords.map((p) => `${p.x},${p.y}`).join(" ");
  const areaPath = `M ${first.x} ${height - padY} L ${coords.map((p) => `${p.x} ${p.y}`).join(" L ")} L ${last.x} ${height - padY} Z`;

  return (
    <svg
      className={`qw-sparkline qw-sparkline--${trendTone}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      <path className="qw-sparkline-area" d={areaPath} />
      <polyline className="qw-sparkline-line" points={polyline} fill="none" />
      <circle className="qw-sparkline-dot" cx={last.x} cy={last.y} r="1.7" />
    </svg>
  );
}

/**
 * Normalizes an evidence ref identifier (e.g. "e1" or "[e1]") into a stable key "e1".
 */
export function normalizeEvidenceKey(ev: WorkspaceEvidenceRef, index: number): string {
  const raw = (ev.ref || ev.id || "").trim().replace(/^\[|\]$/g, "");
  return raw || `e${index + 1}`;
}

/**
 * Checks whether a bracketed citation token (e.g. "[e1]" or "[e1, e2]") contains
 * an exact comma-separated match for `activeKey` (preventing "e1" from matching "e10").
 */
export function bracketMatchesEvidenceKey(bracketToken: string, activeKey: string): boolean {
  if (!bracketToken.startsWith("[") || !bracketToken.endsWith("]")) return false;
  const needle = activeKey.trim().toLowerCase();
  if (!needle) return false;
  return bracketToken
    .slice(1, -1)
    .split(",")
    .some((tok) => tok.trim().toLowerCase() === needle);
}

/**
 * Highlights inline `[eN]` mentions or whole supporting text when the matching evidence chip is hovered.
 */
export function EvidenceHighlightedText({
  text,
  highlightedRef,
  itemEvidenceKeys,
}: {
  text: string;
  highlightedRef: string | null;
  itemEvidenceKeys?: ReadonlySet<string>;
}) {
  if (!text) return null;
  const activeKey = highlightedRef ? highlightedRef.trim().toLowerCase() : null;
  const parts = text.split(/(\[e\d+(?:\s*,\s*e\d+)*\])/gi);
  const hasInlineMatch =
    activeKey !== null &&
    parts.some(
      (p) => /^\[e\d+(?:\s*,\s*e\d+)*\]$/i.test(p) && bracketMatchesEvidenceKey(p, activeKey),
    );
  const wholeMatch =
    activeKey !== null && !hasInlineMatch && Boolean(itemEvidenceKeys?.has(activeKey));

  return (
    <span className={joinClasses("qw-ev-text", wholeMatch && "qw-ev-text--lit")}>
      {parts.map((part, idx) => {
        if (/^\[e\d+(?:\s*,\s*e\d+)*\]$/i.test(part)) {
          const isLit = activeKey !== null && bracketMatchesEvidenceKey(part, activeKey);
          return (
            <span
              key={idx}
              className={joinClasses("qw-inline-ref", isLit && "qw-inline-ref--lit")}
            >
              {part}
            </span>
          );
        }
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </span>
  );
}

export function EvidenceChipList({
  evidence,
  contextId,
  maxItems,
  highlightedRef,
  onHoverRef,
  onInspect,
  showExcerpt = false,
}: {
  evidence: readonly WorkspaceEvidenceRef[];
  contextId?: string;
  maxItems?: number;
  highlightedRef?: string | null;
  onHoverRef?: (ref: string | null) => void;
  onInspect?: (payload: WorkspaceInspectPayload) => void;
  showExcerpt?: boolean;
}) {
  const { t } = useRendererContext();
  if (!evidence || evidence.length === 0) return null;

  const visible = typeof maxItems === "number" ? evidence.slice(0, maxItems) : evidence;
  const hiddenCount = Math.max(0, evidence.length - visible.length);

  return (
    <div className={joinClasses("qw-evidence-list", showExcerpt && "qw-evidence-list--detailed")}>
      {visible.map((ev, idx) => {
        const key = normalizeEvidenceKey(ev, idx);
        const safeUrl = sanitizeRendererHref(ev.url, true);
        const isHighlighted =
          Boolean(highlightedRef) && highlightedRef!.toLowerCase() === key.toLowerCase();
        const chipLabel = `[${key}]`;
        const fullLabel = ev.label && ev.label !== key && ev.label !== `[${key}]` ? ev.label : null;

        return (
          <div
            key={`${key}-${idx}`}
            className={joinClasses(
              "qw-evidence-entry",
              isHighlighted && "qw-evidence-entry--active",
            )}
            onMouseEnter={() => onHoverRef?.(key)}
            onMouseLeave={() => onHoverRef?.(null)}
            onFocus={() => onHoverRef?.(key)}
            onBlur={() => onHoverRef?.(null)}
          >
            {safeUrl ? (
              <RendererLink
                href={safeUrl}
                external
                className={joinClasses(
                  "qw-evidence-chip",
                  isHighlighted && "qw-evidence-chip--active",
                )}
                title={fullLabel ?? ev.source ?? key}
                onClick={(event) => {
                  event.stopPropagation();
                  if (onInspect) {
                    onInspect({ kind: "evidence", ref: ev, contextId });
                  }
                }}
              >
                <span className="qw-evidence-ref">{chipLabel}</span>
                {fullLabel ? <span className="qw-evidence-label">{fullLabel}</span> : null}
                <ExternalLink size={11} aria-hidden="true" />
              </RendererLink>
            ) : onInspect ? (
              <button
                type="button"
                className={joinClasses(
                  "qw-evidence-chip",
                  isHighlighted && "qw-evidence-chip--active",
                )}
                onClick={(event) => {
                  event.stopPropagation();
                  onInspect({ kind: "evidence", ref: ev, contextId });
                }}
              >
                <span className="qw-evidence-ref">{chipLabel}</span>
                {fullLabel ? <span className="qw-evidence-label">{fullLabel}</span> : null}
              </button>
            ) : (
              <span
                className={joinClasses(
                  "qw-evidence-chip",
                  isHighlighted && "qw-evidence-chip--active",
                )}
              >
                <span className="qw-evidence-ref">{chipLabel}</span>
                {fullLabel ? <span className="qw-evidence-label">{fullLabel}</span> : null}
              </span>
            )}
            {showExcerpt && ev.excerpt ? (
              <p className="qw-evidence-excerpt">{ev.excerpt}</p>
            ) : null}
          </div>
        );
      })}
      {hiddenCount > 0 ? (
        <span className="qw-evidence-more">
          {t("workspace.matrix.moreEvidence", { count: hiddenCount })}
        </span>
      ) : null}
    </div>
  );
}

function safeWorkspaceMarkdownUrl(raw: string, key?: string): string {
  if (key === "src") return "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("#") && /^#[A-Za-z0-9._:-]+$/.test(trimmed)) return trimmed;
  return safeHttpUrl(trimmed) ?? "";
}

function WorkspaceMarkdownLink({
  node: _node,
  href,
  children,
  ...rest
}: ComponentPropsWithoutRef<"a"> & ExtraProps) {
  const raw = typeof href === "string" ? href.trim() : "";
  if (raw.startsWith("#") && /^#[A-Za-z0-9._:-]+$/.test(raw)) {
    return (
      <a {...rest} href={raw} className="qw-md-link">
        {children}
      </a>
    );
  }
  const safe = safeHttpUrl(raw);
  if (!safe) {
    return <span className="qw-md-link-disabled">{children}</span>;
  }
  return (
    <a
      {...rest}
      href={safe}
      target="_blank"
      rel="nofollow noopener noreferrer"
      className="qw-md-link"
    >
      {children}
    </a>
  );
}

/**
 * XSS-safe Markdown block scoped strictly under `.qw-ui .qw-md`.
 * Strips raw HTML, blocks unsafe URL protocols, and drops remote images.
 */
export function WorkspaceMarkdown({ text, className }: { text: string; className?: string }) {
  if (!text || !text.trim()) return null;
  return (
    <div className={joinClasses("qw-md", className)}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeWorkspaceMarkdownUrl}
        components={{
          a: WorkspaceMarkdownLink,
          img: ({ node: _node, ..._rest }) => null,
          p: ({ node: _node, children, ...rest }) => <p {...rest}>{children}</p>,
          ul: ({ node: _node, children, ...rest }) => <ul {...rest}>{children}</ul>,
          ol: ({ node: _node, children, ...rest }) => <ol {...rest}>{children}</ol>,
          li: ({ node: _node, children, ...rest }) => <li {...rest}>{children}</li>,
          strong: ({ node: _node, children, ...rest }) => <strong {...rest}>{children}</strong>,
          em: ({ node: _node, children, ...rest }) => <em {...rest}>{children}</em>,
          blockquote: ({ node: _node, children, ...rest }) => (
            <blockquote {...rest}>{children}</blockquote>
          ),
          code: ({ node: _node, children, ...rest }) => <code {...rest}>{children}</code>,
          pre: ({ node: _node, children, ...rest }) => <pre {...rest}>{children}</pre>,
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
