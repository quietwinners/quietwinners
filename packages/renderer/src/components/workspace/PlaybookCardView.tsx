// Pure presentational PlaybookCardView scoped under .qw-ui.
// Supports list/grid overview and a three-column reading layout aligned with report pages:
// sticky left navigation rail (back link, identity, scroll-spy TOC, actions),
// centered editorial reading column with inline sky-blue citation pills,
// and block-aligned right-margin citation cards (>=1280px) powered by the shared CiteScope engine.

import type {
  PlaybookAtAGlance,
  PlaybookCategory,
  PlaybookClaimVerdict,
  PlaybookClaimVerdictRecord,
  PlaybookConflict,
  PlaybookContent,
  PlaybookEntryKind,
  PlaybookEvidenceLevel,
  PlaybookExampleArtifact,
  PlaybookKnowledgeStatus,
  PlaybookPhase,
  PlaybookProofItem,
  PlaybookProofOutcome,
  PlaybookRunLog,
  PlaybookRunOutcome,
  PlaybookSource,
  PlaybookWatchOut,
} from "@quietwinners/core/browser";
import { ArrowLeft, ArrowRight, Check, Copy, ExternalLink, ShieldAlert } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";

import { RendererLink, sanitizeRendererHref, useRendererContext } from "../../i18n.js";
import type {
  PlaybookCardViewProps,
  PlaybookExampleData,
  PlaybookStatsData,
  PlaybookSummaryData,
} from "../../workspaceTypes.js";
import { BlockContext, CiteScope, useCiteScope } from "../CiteScope.js";
import {
  type MarginSourceEntry,
  MarginSourceIcon,
  SharedCitePill,
  SharedMarginBlock,
  SharedMarginNotes,
  useMarginPiles,
} from "../MarginCitations.js";
import {
  EvidenceChipList,
  EvidenceHighlightedText,
  joinClasses,
  normalizeEvidenceKey,
  shouldTriggerInspectClick,
  shouldTriggerSpacePeek,
  useMergedWorkspaceFormatters,
  WorkspaceMarkdown,
} from "./WorkspacePrimitives.js";

const CJK_INFERENCE_PATTERN =
  "(?:\\u63a8\\u65ad|\\u63a8\\u6f14|\\u63a8\\u6d4b|\\u63a8\\u7406)";
const CJK_UNVERIFIED_PATTERN =
  "(?:\\u672a\\u6838(?:\\u5b9e|\\u9a8c)?|\\u672a\\u9a8c\\u8bc1|\\u5f85(?:\\u6838\\u5b9e|\\u9a8c\\u8bc1))";
const INFERENCE_ALTERNATION = `(?:\\[[Ii][Nn][Ff][Ee][Rr][Ee][Nn][Cc][Ee]\\]|\\[${CJK_INFERENCE_PATTERN}\\]|\\u3014${CJK_INFERENCE_PATTERN}\\u3015|\\u3010${CJK_INFERENCE_PATTERN}\\u3011|\\uff3b${CJK_INFERENCE_PATTERN}\\uff3d)`;
const UNVERIFIED_ALTERNATION = `(?:\\[[Uu][Nn][Vv][Ee][Rr][Ii][Ff][Ii][Ee][Dd]\\]|\\[${CJK_UNVERIFIED_PATTERN}\\]|\\u3014${CJK_UNVERIFIED_PATTERN}\\u3015|\\u3010${CJK_UNVERIFIED_PATTERN}\\u3011|\\uff3b${CJK_UNVERIFIED_PATTERN}\\uff3d)`;
const INLINE_TOKEN_RE = new RegExp(
  `(\\[R[1-9]\\d*(?:(?:\\s*,\\s*R[1-9]\\d*)+|\\s+[^\\]]{1,80})?\\]|${INFERENCE_ALTERNATION}|${UNVERIFIED_ALTERNATION})`,
  "g",
);
const SINGLE_REF_RE = /^\[(R[1-9]\d*)(?:\s+([^\]]{1,80}))?\]$/;
const MULTI_REF_RE = /^\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)+)\]$/;
const INFERENCE_TOKEN_RE = new RegExp(`^${INFERENCE_ALTERNATION}$`, "i");
const UNVERIFIED_TOKEN_RE = new RegExp(`^${UNVERIFIED_ALTERNATION}$`, "i");
const WORD_JOINER = "\u2060";

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function asTrimmedText(value: unknown): string {
  return asText(value).trim();
}

function asTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const text = asTrimmedText(item);
    if (text) out.push(text);
  }
  return out;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function humanizeToken(raw: string): string {
  return raw.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function resolveEnumLabel(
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

function toPercentageValue(
  raw: number | null | undefined,
  scale: "ratio" | "percent",
): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const pct = scale === "ratio" ? Math.round(raw * 1000) / 10 : raw;
  return Math.max(0, Math.min(100, pct));
}

function detailSummaryEntries(
  detail?: Readonly<Record<string, unknown>>,
): Array<[string, string]> {
  if (!detail) return [];
  return Object.entries(detail)
    .filter(([, value]) => value !== null && value !== undefined && String(value).trim().length > 0)
    .slice(0, 4)
    .map(([key, value]) => [
      key.replace(/_/g, " "),
      typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : JSON.stringify(value),
    ]);
}

function exampleOutcomeTone(role: PlaybookExampleData["role"]): PlaybookProofOutcome {
  if (role === "crash") return "cautionary";
  if (role === "recovery") return "mixed";
  return "positive";
}

function proofDotTone(outcome: unknown): "green" | "amber" | "coral" {
  const token = asTrimmedText(outcome);
  if (token === "cautionary" || token === "negative") return "coral";
  if (token === "mixed") return "amber";
  return "green";
}

function claimVerdictDotTone(verdict: unknown): "green" | "amber" | "coral" | "neutral" {
  const token = asTrimmedText(verdict);
  if (token === "supported") return "green";
  if (token === "partially_supported") return "amber";
  if (token === "contradicted") return "coral";
  return "neutral";
}

function sourceDomId(ref: string): string {
  const safe = ref.replace(/[^A-Za-z0-9_-]/g, "");
  return `pb-src-${safe || "ref"}`;
}

function formatRunInTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return "";
  if (/[.!?:\u3002\uff01\uff1f\uff1a]$/.test(trimmed)) return trimmed;
  return `${trimmed}.`;
}

function hostFromUrl(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

function extractMarginEntries(
  texts: readonly string[],
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>,
): MarginSourceEntry[] {
  if (sourceEntryMap.size === 0) return [];
  const seen = new Set<number>();
  const out: MarginSourceEntry[] = [];
  const pushRef = (refKey: string) => {
    const entry = sourceEntryMap.get(refKey);
    if (!entry || seen.has(entry.no)) return;
    seen.add(entry.no);
    out.push(entry);
  };
  for (const raw of texts) {
    const safeText = asText(raw);
    if (!safeText) continue;
    const parts = safeText.split(INLINE_TOKEN_RE);
    for (const part of parts) {
      if (!part) continue;
      const multiMatch = MULTI_REF_RE.exec(part);
      if (multiMatch?.[1]) {
        for (const r of multiMatch[1].split(",")) {
          pushRef(r.trim().toUpperCase());
        }
        continue;
      }
      const singleMatch = SINGLE_REF_RE.exec(part);
      if (singleMatch?.[1]) {
        pushRef(singleMatch[1].toUpperCase());
      }
    }
  }
  return out;
}

/**
 * Pure React inline citation and attribution renderer for editorial PlaybookContent prose.
 * Emits shared sky-blue circular `.qw-cite-pill` pills linked to CiteScope and right-margin cards,
 * silently strips internal [Inference] audit tokens from reader view, and preserves subtle
 * [Unverified] cues.
 */
function PlaybookCitedText({
  text,
  sourceEntryMap,
  scopeKey,
}: {
  text: string;
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  scopeKey: string;
}) {
  const { t } = useRendererContext();
  const safeText = asText(text);
  const parts = useMemo(() => (safeText ? safeText.split(INLINE_TOKEN_RE) : []), [safeText]);
  if (!safeText) return null;

  const renderRefPill = (refKey: string, uniqueKey: string, fallbackRaw: string) => {
    const entry = sourceEntryMap.get(refKey);
    if (!entry) {
      return (
        <span
          key={uniqueKey}
          className="qw-pb-cite-unresolved"
          data-citation-ref={refKey}
        >
          {fallbackRaw}
        </span>
      );
    }
    return <SharedCitePill key={uniqueKey} entry={entry} />;
  };

  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;

        if (INFERENCE_TOKEN_RE.test(part)) {
          return null;
        }

        if (UNVERIFIED_TOKEN_RE.test(part)) {
          return (
            <span
              key={idx}
              className="qw-pb-unverified-mark"
              data-attribution="unverified"
              title={t("workspace.playbooks.sources.unverifiedHint")}
            >
              {t("workspace.playbooks.badgeUnverified")}
            </span>
          );
        }

        const multiMatch = MULTI_REF_RE.exec(part);
        if (multiMatch?.[1]) {
          const refs = multiMatch[1].split(",").map((r) => r.trim().toUpperCase());
          return (
            <Fragment key={idx}>
              {WORD_JOINER}
              <span className="qw-cite-run">
                {refs.map((refKey, rIdx) =>
                  renderRefPill(refKey, `${scopeKey}:${idx}:${rIdx}:${refKey}`, `[${refKey}]`),
                )}
              </span>
            </Fragment>
          );
        }

        const singleMatch = SINGLE_REF_RE.exec(part);
        if (singleMatch?.[1]) {
          const refKey = singleMatch[1].toUpperCase();
          return (
            <Fragment key={idx}>
              {WORD_JOINER}
              {renderRefPill(refKey, `${scopeKey}:${idx}:${refKey}`, part)}
            </Fragment>
          );
        }

        // Trim a trailing single space immediately before an inline citation pill or stripped inference token
        // so citation pills sit tightly against the preceding word and stripped tokens never leave orphan spaces.
        const nextPart = parts[idx + 1] ?? "";
        const nextIsRef =
          Boolean(nextPart) && (SINGLE_REF_RE.test(nextPart) || MULTI_REF_RE.test(nextPart));
        const nextIsInference = Boolean(nextPart) && INFERENCE_TOKEN_RE.test(nextPart);
        const afterInference = parts[idx + 2] ?? "";
        let displayPart = part;
        if (nextIsRef && displayPart.endsWith(" ")) {
          displayPart = displayPart.slice(0, -1);
        } else if (
          nextIsInference &&
          displayPart.endsWith(" ") &&
          (!afterInference || /^[\s.,;:!?\u3002\uff0c\uff1b\uff1a\uff01\uff1f)\]\uff09]/.test(afterInference))
        ) {
          displayPart = displayPart.slice(0, -1);
        }

        return <Fragment key={idx}>{displayPart}</Fragment>;
      })}
    </>
  );
}

function PlaybookMarginParagraph({
  text,
  className,
  scopeKey,
  sourceEntryMap,
  dataSubsection,
  prefix,
  children,
}: {
  text?: string;
  className?: string;
  scopeKey: string;
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  dataSubsection?: string;
  prefix?: ReactNode;
  children?: ReactNode;
}) {
  const block = useId();
  const entries = useMemo(
    () => (text ? extractMarginEntries([text], sourceEntryMap) : []),
    [text, sourceEntryMap],
  );
  if (!entries.length) {
    return (
      <p className={className} data-subsection={dataSubsection}>
        {prefix}
        {children ?? (text ? <PlaybookCitedText text={text} scopeKey={scopeKey} sourceEntryMap={sourceEntryMap} /> : null)}
      </p>
    );
  }
  return (
    <BlockContext.Provider value={block}>
      <p className={className} data-block={block} data-subsection={dataSubsection}>
        <SharedMarginNotes entries={entries} block={block} />
        {prefix}
        {children ?? (text ? <PlaybookCitedText text={text} scopeKey={scopeKey} sourceEntryMap={sourceEntryMap} /> : null)}
      </p>
    </BlockContext.Provider>
  );
}

function PlaybookMarginListItem({
  texts,
  className,
  dataAttrs,
  sourceEntryMap,
  children,
}: {
  texts: readonly string[];
  className?: string;
  dataAttrs?: Record<string, string | undefined>;
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  children: ReactNode;
}) {
  const block = useId();
  const entries = useMemo(
    () => extractMarginEntries(texts, sourceEntryMap),
    [texts, sourceEntryMap],
  );
  if (!entries.length) {
    return (
      <li className={className} {...dataAttrs}>
        {children}
      </li>
    );
  }
  return (
    <BlockContext.Provider value={block}>
      <li className={className} data-block={block} {...dataAttrs}>
        <SharedMarginNotes entries={entries} block={block} />
        {children}
      </li>
    </BlockContext.Provider>
  );
}

function PlaybookTaxonomyBadges({
  primaryPhase,
  secondaryPhases,
  categories,
  evidenceLevel,
  knowledgeStatus,
  entryKind,
  isSample,
  showCategories = true,
  showEntryKind = false,
}: {
  primaryPhase?: PlaybookPhase | null;
  secondaryPhases?: readonly PlaybookPhase[];
  categories?: readonly PlaybookCategory[];
  evidenceLevel?: PlaybookEvidenceLevel | null;
  knowledgeStatus?: PlaybookKnowledgeStatus | null;
  entryKind?: PlaybookEntryKind | null;
  isSample?: boolean;
  showCategories?: boolean;
  showEntryKind?: boolean;
}) {
  const { t, messages } = useRendererContext();
  const safePrimaryPhase = asTrimmedText(primaryPhase);
  const safeSecondaryPhases = asTextList(secondaryPhases);
  const safeCategories = asTextList(categories);
  const safeEvidenceLevel = asTrimmedText(evidenceLevel);
  const safeKnowledgeStatus = asTrimmedText(knowledgeStatus);
  const safeEntryKind = asTrimmedText(entryKind);

  const hasAny =
    Boolean(safePrimaryPhase) ||
    safeSecondaryPhases.length > 0 ||
    Boolean(showCategories && safeCategories.length > 0) ||
    Boolean(safeEvidenceLevel) ||
    Boolean(safeKnowledgeStatus) ||
    Boolean(showEntryKind && safeEntryKind) ||
    Boolean(isSample);
  if (!hasAny) return null;

  return (
    <div className="qw-pb-taxonomy-row">
      {isSample ? (
        <span className="qw-pb-sample-badge" data-sample="true">
          {t("workspace.playbooks.freeSample")}
        </span>
      ) : null}

      {safePrimaryPhase ? (
        <span className="qw-pb-goal-badge" data-phase={safePrimaryPhase}>
          {resolveEnumLabel(messages, t, "workspace.playbooks.phase", safePrimaryPhase)}
        </span>
      ) : null}

      {safeSecondaryPhases.length > 0
        ? safeSecondaryPhases.map((phase) => (
            <span
              key={phase}
              className="qw-pb-goal-badge qw-pb-goal-badge--secondary"
              data-phase={phase}
            >
              {`${t("workspace.playbooks.secondaryPhasePrefix")}: ${resolveEnumLabel(messages, t, "workspace.playbooks.phase", phase)}`}
            </span>
          ))
        : null}

      {safeEvidenceLevel ? (
        <span className="qw-pb-evidence-badge" data-evidence-level={safeEvidenceLevel}>
          {resolveEnumLabel(messages, t, "workspace.playbooks.evidenceLevel", safeEvidenceLevel)}
        </span>
      ) : null}

      {safeKnowledgeStatus ? (
        <span className="qw-pb-status-badge" data-knowledge-status={safeKnowledgeStatus}>
          {resolveEnumLabel(messages, t, "workspace.playbooks.knowledgeStatus", safeKnowledgeStatus)}
        </span>
      ) : null}

      {showEntryKind && safeEntryKind ? (
        <span className="qw-meta-chip" data-entry-kind={safeEntryKind}>
          {resolveEnumLabel(messages, t, "workspace.playbooks.entryKind", safeEntryKind)}
        </span>
      ) : null}

      {showCategories && safeCategories.length > 0
        ? safeCategories.map((cat) => (
            <span key={cat} className="qw-pb-cat-pill" data-category={cat}>
              {resolveEnumLabel(messages, t, "workspace.playbooks.category", cat)}
            </span>
          ))
        : null}
    </div>
  );
}

function PlaybookStatsPanel({
  stats,
  statsScale,
  compact = false,
  editorial = false,
  formatters,
}: {
  stats: PlaybookStatsData;
  statsScale: "ratio" | "percent";
  compact?: boolean;
  editorial?: boolean;
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>;
}) {
  const { t } = useRendererContext();
  const periodLabel = formatters.formatMonth(stats.period);
  const adoptedPct = toPercentageValue(stats.adoptedBoardRate, statsScale) ?? 0;
  const nonAdoptedPct = toPercentageValue(stats.nonAdoptedBoardRate, statsScale) ?? 0;
  const maxBoardPct = Math.max(adoptedPct, nonAdoptedPct, 1);

  const growingPct = toPercentageValue(stats.trackGrowingPct, statsScale);
  const crashPct = toPercentageValue(stats.trackCrashPct, statsScale);
  const recoveryPct = toPercentageValue(stats.trackRecoveryPct, statsScale);
  const hasTracking = growingPct !== null || crashPct !== null || recoveryPct !== null;

  const adoptedCountText = formatters.formatNumber(stats.adoptedCount);
  const denominatorText = formatters.formatNumber(stats.candidateDenominator);

  return (
    <div
      className={joinClasses(
        "qw-pb-stats",
        compact && "qw-pb-stats--compact",
        editorial && "qw-pb-stats--editorial",
      )}
    >
      <div className={joinClasses("qw-pb-stats-grid", !hasTracking && "qw-pb-stats-grid--single")}>
        <div className="qw-pb-stats-group">
          <div className="qw-pb-stats-head">
            <span className="qw-pb-stats-title">{t("workspace.playbooks.prevalenceHeading")}</span>
            <span className="qw-meta-period">
              {t("workspace.playbooks.asOf", { period: periodLabel })}
            </span>
          </div>

          <div className="qw-pb-bars">
            <div className="qw-pb-bar-row">
              <div className="qw-pb-bar-meta">
                <span className="qw-pb-bar-label">
                  {t("workspace.playbooks.adoptedRateLabel")}
                </span>
                <span className="qw-pb-bar-value" data-tone="data">
                  {formatters.formatPercent(adoptedPct)}
                </span>
              </div>
              <div className="qw-pb-bar-track" aria-hidden="true">
                <div
                  className="qw-pb-bar-fill qw-pb-bar-fill--data"
                  style={{ width: `${Math.round((adoptedPct / maxBoardPct) * 100)}%` }}
                />
              </div>
            </div>

            <div className="qw-pb-bar-row">
              <div className="qw-pb-bar-meta">
                <span className="qw-pb-bar-label">
                  {t("workspace.playbooks.nonAdoptedRateLabel")}
                </span>
                <span className="qw-pb-bar-value">
                  {formatters.formatPercent(nonAdoptedPct)}
                </span>
              </div>
              <div className="qw-pb-bar-track" aria-hidden="true">
                <div
                  className="qw-pb-bar-fill qw-pb-bar-fill--muted"
                  style={{ width: `${Math.round((nonAdoptedPct / maxBoardPct) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <p className="qw-pb-pool-count">
            {t("workspace.playbooks.poolCount", {
              adopted: adoptedCountText,
              denominator: denominatorText,
            })}
          </p>
        </div>

        {hasTracking ? (
          <div className="qw-pb-stats-group">
            <div className="qw-pb-stats-head">
              <span className="qw-pb-stats-title">
                {t("workspace.playbooks.trajectoryHeading")}
              </span>
            </div>
            <div className="qw-pb-bars">
              {growingPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingGrowing")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="data">
                      {formatters.formatPercent(growingPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--data"
                      style={{ width: `${Math.round(growingPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {crashPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingCrash")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="risk">
                      {formatters.formatPercent(crashPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--risk"
                      style={{ width: `${Math.round(crashPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {recoveryPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingRecovery")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="pending">
                      {formatters.formatPercent(recoveryPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--pending"
                      style={{ width: `${Math.round(recoveryPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {!compact ? (
        <p className="qw-pb-cohort-disclaimer">
          {t("workspace.playbooks.disclaimer", {
            period: periodLabel,
            denominator: denominatorText,
          })}
        </p>
      ) : null}
    </div>
  );
}

function PlaybookSnippetBlock({
  label,
  body,
  format,
}: {
  label: string;
  body: string;
  format: "prose" | "code";
}) {
  const { t } = useRendererContext();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denials silently
    }
  };

  return (
    <div className="qw-pb-artifact" data-example-kind="snippet">
      <div className="qw-pb-artifact-head">
        <span className="qw-pb-artifact-label">{label}</span>
        <button
          type="button"
          className="qw-pb-copy-btn"
          onClick={() => void handleCopy()}
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span>
            {copied
              ? t("workspace.playbooks.howTo.copied")
              : t("workspace.playbooks.howTo.copy")}
          </span>
        </button>
      </div>
      <pre
        className={joinClasses(
          "qw-pb-snippet",
          format === "prose" && "qw-pb-snippet--prose",
        )}
      >
        {body}
      </pre>
    </div>
  );
}

function PlaybookMarginRegion({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useMarginPiles(ref);
  return (
    <div ref={ref} className={joinClasses("qw-sec-main", className)}>
      {children}
    </div>
  );
}

function PlaybookMarginSection({
  id,
  className,
  dataSectionKind,
  children,
}: {
  id: string;
  className?: string;
  dataSectionKind: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useMarginPiles(ref);
  return (
    <section
      ref={ref}
      id={id}
      className={joinClasses("qw-sec-main", className)}
      data-section-kind={dataSectionKind}
    >
      {children}
    </section>
  );
}

function PlaybookSourceLedger({
  sourcesList,
  sourceEntryMap,
  expandedSourceRefs,
  onToggleSourceExcerpt,
}: {
  sourcesList: readonly PlaybookSource[];
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  expandedSourceRefs: ReadonlySet<string>;
  onToggleSourceExcerpt: (refKey: string) => void;
}) {
  const { t } = useRendererContext();
  const scope = useCiteScope();
  const activeNo = scope?.focus?.no ?? scope?.expanded?.no ?? null;

  return (
    <ol className="qw-pb-footnotes" data-subsection="sources-list">
      {sourcesList.map((src, idx) => {
        const refKey = asTrimmedText(src.ref).toUpperCase() || `R${idx + 1}`;
        const entry = sourceEntryMap.get(refKey);
        const num = entry?.no ?? idx + 1;
        const titleText = entry?.title || asTrimmedText(src.title) || refKey;
        const safeUrl = sanitizeRendererHref(entry?.url ?? (asTrimmedText(src.url) || null), true);
        const metaBits = entry?.meta ?? [];
        const excerpt = asTrimmedText(src.excerpt);
        const note = asTrimmedText(src.note);
        const isLit = activeNo === num;
        const hasQuote = Boolean(excerpt || note);
        const isExpanded = expandedSourceRefs.has(refKey);

        return (
          <li
            key={`${refKey}-${idx}`}
            id={sourceDomId(refKey)}
            className={joinClasses(
              "qw-pb-footnote-item",
              isLit && "qw-pb-footnote-item--lit",
            )}
            data-source-ref={refKey}
            data-active={isLit ? "" : undefined}
          >
            <span className="qw-pb-fn-num qw-src-n">{num}</span>
            <div className="qw-pb-fn-main">
              <div className="qw-pb-fn-line">
                <MarginSourceIcon host={entry?.host ?? hostFromUrl(safeUrl)} />
                {safeUrl ? (
                  <RendererLink href={safeUrl} className="qw-pb-fn-link">
                    <span>{titleText}</span>
                    <ExternalLink size={11} aria-hidden="true" />
                  </RendererLink>
                ) : (
                  <span className="qw-pb-fn-title">{titleText}</span>
                )}
                {metaBits.length > 0 ? (
                  <span className="qw-pb-fn-meta">{metaBits.join(" · ")}</span>
                ) : null}
                {hasQuote ? (
                  <button
                    type="button"
                    className="qw-pb-fn-toggle"
                    aria-expanded={isExpanded}
                    onClick={() => onToggleSourceExcerpt(refKey)}
                  >
                    {isExpanded
                      ? t("workspace.playbooks.sources.hideExcerpt")
                      : t("workspace.playbooks.sources.showExcerpt")}
                  </button>
                ) : null}
              </div>

              {hasQuote && isExpanded ? (
                <div className="qw-pb-fn-excerpt">
                  {excerpt ? <blockquote className="qw-pb-fn-quote">{excerpt}</blockquote> : null}
                  {note ? <p className="qw-pb-fn-note">{note}</p> : null}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function PlaybookDetailBody({
  playbook,
  detail,
  statsScale,
  backHref,
  backLabel,
  railTopSlot,
  hideTopLine,
  relatedHref,
  siteHref,
  onInspect,
  projectFitSlot,
  headerActionsSlot,
  statusSelectorSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  sidebarExtraSlot,
  updatedAt,
  tailoredFirstTest,
  firstTestMode,
  onFirstTestModeChange,
  onOpenRevisions,
  myRunsActionSlot,
  isPrivate,
  formatters,
  className,
}: Omit<PlaybookCardViewProps, "mode" | "items" | "layout" | "formatters"> & {
  playbook: PlaybookSummaryData;
  statsScale: "ratio" | "percent";
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>;
}) {
  const { t, messages, ScrollContainer } = useRendererContext();
  const [hoveredEvidenceRef, setHoveredEvidenceRef] = useState<string | null>(null);
  const [expandedSourceRefs, setExpandedSourceRefs] = useState<ReadonlySet<string>>(() => new Set());
  const [internalFirstTestMode, setInternalFirstTestMode] = useState<"generic" | "tailored">(
    "tailored",
  );
  const [inlineHistoryOpen, setInlineHistoryOpen] = useState(false);
  const notesBlockId = useId();
  const currentPlaybookId = playbook.id;

  useEffect(() => {
    setHoveredEvidenceRef(null);
    setExpandedSourceRefs(new Set());
    setInternalFirstTestMode("tailored");
    setInlineHistoryOpen(false);
  }, [currentPlaybookId]);

  const content: PlaybookContent | null = isPlainRecord(detail?.content)
    ? (detail.content as PlaybookContent)
    : null;

  const sourcesList = useMemo(() => {
    if (!content || !Array.isArray(content.sources)) return [] as PlaybookSource[];
    return content.sources.filter((src): src is PlaybookSource => isPlainRecord(src));
  }, [content]);

  const sourceEntryMap = useMemo(() => {
    const map = new Map<string, MarginSourceEntry>();
    sourcesList.forEach((src, idx) => {
      const refKey = asTrimmedText(src.ref).toUpperCase();
      if (!refKey || map.has(refKey)) return;
      const author = asTrimmedText(src.author);
      const publisher = asTrimmedText(src.publisher);
      const publishedAt = asTrimmedText(src.published_at);
      const dateNote = !publishedAt ? asTrimmedText(src.date_note) : "";
      const origin = asTrimmedText(src.origin);
      const safeUrl = sanitizeRendererHref(asTrimmedText(src.url) || null, true);
      const locator = !safeUrl ? asTrimmedText(src.locator) : "";
      const excerpt = asTrimmedText(src.excerpt);
      const note = asTrimmedText(src.note);

      const metaBits: string[] = [];
      if (author) metaBits.push(author);
      if (publisher && publisher !== author) metaBits.push(publisher);
      if (locator) metaBits.push(locator);
      if (publishedAt) metaBits.push(formatters.formatDate(publishedAt));
      else if (dateNote) metaBits.push(dateNote);
      if (origin) {
        metaBits.push(resolveEnumLabel(messages, t, "workspace.playbooks.dataOrigin", origin));
      }

      map.set(refKey, {
        no: idx + 1,
        refKey,
        ids: [refKey],
        title: asTrimmedText(src.title) || refKey,
        url: safeUrl,
        host: hostFromUrl(safeUrl),
        meta: metaBits,
        excerpts: excerpt ? [{ kind: "quote", text: excerpt }] : [],
        notes: note ? [note] : [],
        footerDate: publishedAt ? formatters.formatDate(publishedAt) : dateNote || null,
      });
    });
    return map;
  }, [sourcesList, formatters, messages, t]);

  const stats = playbook.latestStats ?? null;
  const safeBackHref = sanitizeRendererHref(backHref, false);

  const resolvedPrimaryPhase = asTrimmedText(playbook.primaryPhase ?? content?.primary_phase);
  const resolvedCategories = asTextList(
    playbook.categories && playbook.categories.length > 0
      ? playbook.categories
      : content?.categories,
  );
  const resolvedEvidenceLevel = asTrimmedText(
    playbook.evidenceLevel ?? content?.evidence_level,
  );
  const resolvedKnowledgeStatus = asTrimmedText(
    playbook.knowledgeStatus ?? content?.knowledge_status,
  );
  const primaryPhaseLabel = resolvedPrimaryPhase
    ? resolveEnumLabel(messages, t, "workspace.playbooks.phase", resolvedPrimaryPhase)
    : "";
  const primaryCategoryKey = resolvedCategories[0] ?? "";
  const primaryCategoryLabel = primaryCategoryKey
    ? resolveEnumLabel(messages, t, "workspace.playbooks.category", primaryCategoryKey)
    : "";
  const evidenceLabel = resolvedEvidenceLevel
    ? resolveEnumLabel(messages, t, "workspace.playbooks.evidenceLevel", resolvedEvidenceLevel)
    : "";
  const statusLabel = resolvedKnowledgeStatus
    ? resolveEnumLabel(messages, t, "workspace.playbooks.knowledgeStatus", resolvedKnowledgeStatus)
    : "";

  const thesisText = asTrimmedText(content?.thesis) || asTrimmedText(playbook.summary);
  const rawGlance: PlaybookAtAGlance | null = isPlainRecord(content?.at_a_glance)
    ? (content.at_a_glance as PlaybookAtAGlance)
    : isPlainRecord(playbook.atAGlance)
      ? (playbook.atAGlance as PlaybookAtAGlance)
      : null;
  const glanceCost = asTrimmedText(rawGlance?.cost);
  const glanceTime = asTrimmedText(rawGlance?.time_to_signal);
  const glanceBestFor = asTrimmedText(rawGlance?.best_for);
  const glanceSkipIf = asTrimmedText(rawGlance?.skip_if);
  const hasAtAGlance = Boolean(glanceCost || glanceTime || glanceBestFor || glanceSkipIf);

  const whyParagraphs = asTextList(content?.why_it_works);
  const claimVerdict: PlaybookClaimVerdictRecord | null = isPlainRecord(content?.claim_verdict)
    ? (content.claim_verdict as PlaybookClaimVerdictRecord)
    : null;
  const claimText = asTrimmedText(claimVerdict?.statement);
  const claimVerdictVal = asTrimmedText(claimVerdict?.verdict) as PlaybookClaimVerdict | "";
  const claimReasoning = asTrimmedText(claimVerdict?.reasoning);
  const hasClaimVerdict = Boolean(claimText || claimReasoning);

  const proofList: PlaybookProofItem[] = Array.isArray(content?.proof)
    ? content.proof.filter((item): item is PlaybookProofItem => isPlainRecord(item))
    : [];
  const liveExamples = detail?.examples ?? [];

  const watchOutsList: PlaybookWatchOut[] = Array.isArray(content?.watch_outs)
    ? content.watch_outs.filter((item): item is PlaybookWatchOut => isPlainRecord(item))
    : [];
  const conflictsList: PlaybookConflict[] = Array.isArray(content?.conflicts)
    ? content.conflicts.filter((item): item is PlaybookConflict => isPlainRecord(item))
    : [];

  const rawFirstTest = isPlainRecord(content?.first_test) ? content.first_test : null;
  const genericFtExperiment = asTrimmedText(rawFirstTest?.experiment);
  const genericFtPass = asTrimmedText(rawFirstTest?.pass_signal);
  const genericFtKill = asTrimmedText(rawFirstTest?.kill_criteria);
  const hasGenericFirstTest = Boolean(genericFtExperiment || genericFtPass || genericFtKill);

  const hasTailoredFirstTest = Boolean(
    tailoredFirstTest && asTrimmedText(tailoredFirstTest.experiment),
  );
  const tailoredProjectName = hasTailoredFirstTest
    ? asTrimmedText(tailoredFirstTest!.projectName)
    : "";
  const effectiveFirstTestMode: "generic" | "tailored" = !hasTailoredFirstTest
    ? "generic"
    : !hasGenericFirstTest
      ? "tailored"
      : firstTestMode ?? internalFirstTestMode;
  const setFirstTestModeSafe = (next: "generic" | "tailored") => {
    setInternalFirstTestMode(next);
    onFirstTestModeChange?.(next);
  };

  const activeFtExperiment =
    effectiveFirstTestMode === "tailored" && hasTailoredFirstTest
      ? asTrimmedText(tailoredFirstTest!.experiment)
      : genericFtExperiment;
  const activeFtPass =
    effectiveFirstTestMode === "tailored" && hasTailoredFirstTest
      ? asTrimmedText(tailoredFirstTest!.pass_signal) || genericFtPass
      : genericFtPass;
  const activeFtKill =
    effectiveFirstTestMode === "tailored" && hasTailoredFirstTest
      ? asTrimmedText(tailoredFirstTest!.kill_criteria) || genericFtKill
      : genericFtKill;

  const rawHowTo = isPlainRecord(content?.how_to) ? content.how_to : null;
  const howToPrereqs = Array.isArray(rawHowTo?.prerequisites)
    ? asTextList(rawHowTo.prerequisites)
    : asTrimmedText(rawHowTo?.prerequisites)
      ? [asTrimmedText(rawHowTo?.prerequisites)]
      : [];
  const howToSteps = Array.isArray(rawHowTo?.steps)
    ? rawHowTo.steps.filter((s) => isPlainRecord(s))
    : [];
  const howToExamples: PlaybookExampleArtifact[] = Array.isArray(rawHowTo?.examples)
    ? rawHowTo.examples.filter((ex): ex is PlaybookExampleArtifact => isPlainRecord(ex))
    : [];
  const howToChecks = Array.isArray(rawHowTo?.checks)
    ? rawHowTo.checks.filter((chk) => isPlainRecord(chk))
    : [];

  const myRunsList: PlaybookRunLog[] = Array.isArray(content?.my_runs)
    ? content.my_runs.filter((run): run is PlaybookRunLog => isPlainRecord(run))
    : [];
  const relatedList = Array.isArray(content?.related)
    ? content.related.filter((rel) => isPlainRecord(rel))
    : [];
  const historyList = Array.isArray(content?.history)
    ? content.history.filter((entry) => isPlainRecord(entry))
    : [];
  const notesText = asTrimmedText(content?.notes);

  const superseded = isPlainRecord(content?.superseded) ? content.superseded : null;
  const supersededAt = asTrimmedText(superseded?.at);
  const supersededReason = asTrimmedText(superseded?.reason);
  const supersededBy = asTrimmedText(superseded?.by);
  const supersededByHref =
    supersededBy && relatedHref ? sanitizeRendererHref(relatedHref(supersededBy), false) : null;

  const latestHistoryDate =
    historyList.length > 0 ? asTrimmedText(historyList[historyList.length - 1]?.at) : "";
  const resolvedUpdatedAt =
    asTrimmedText(updatedAt) || asTrimmedText(playbook.updatedAt) || latestHistoryDate;

  const versionMetaParts: string[] = [];
  if (typeof playbook.version === "number") {
    versionMetaParts.push(t("workspace.playbooks.version", { version: playbook.version }));
  }
  if (resolvedUpdatedAt) {
    versionMetaParts.push(
      t("workspace.playbooks.updatedOn", { date: formatters.formatDate(resolvedUpdatedAt) }),
    );
  }
  const versionMetaText = versionMetaParts.join(" · ");
  const hasRevisionTrigger = Boolean(
    versionMetaText && (onOpenRevisions || historyList.length > 0),
  );

  // Determine whether any prose block in the reading body actually cites a resolved source.
  // When false, collapse cleanly to a 2-column layout (left rail + centered prose) with no empty right margin.
  const hasMarginSources = useMemo(() => {
    if (!content || sourceEntryMap.size === 0) return false;
    const chunks: string[] = [
      thesisText,
      ...(resolvedKnowledgeStatus === "superseded" ? [supersededReason] : []),
      ...myRunsList.map((r) => asText(r.summary)),
      claimText,
      claimReasoning,
      ...whyParagraphs,
      ...proofList.map((p) => asText(p.takeaway)),
      ...watchOutsList.flatMap((w) => [asText(w.title), asText(w.detail)]),
      ...conflictsList.flatMap((c) => [asText(c.side_a), asText(c.side_b), asText(c.open_question)]),
      activeFtExperiment,
      activeFtPass,
      activeFtKill,
      ...howToPrereqs,
      ...howToSteps.flatMap((s) => [asText(s.title), asText(s.detail)]),
      ...howToExamples.flatMap((ex) =>
        ex.kind === "compare" ? [asText((ex as { why?: unknown }).why)] : [],
      ),
      ...howToChecks.flatMap((c) => [asText(c.what), asText(c.verify)]),
    ];
    return extractMarginEntries(chunks, sourceEntryMap).length > 0;
  }, [
    content,
    sourceEntryMap,
    thesisText,
    resolvedKnowledgeStatus,
    supersededReason,
    myRunsList,
    claimText,
    claimReasoning,
    whyParagraphs,
    proofList,
    watchOutsList,
    conflictsList,
    activeFtExperiment,
    activeFtPass,
    activeFtKill,
    howToPrereqs,
    howToSteps,
    howToExamples,
    howToChecks,
  ]);

  const flatMechanismMd = !content ? asTrimmedText(detail?.mechanismMd) : "";
  const flatPrerequisites = !content ? asTextList(detail?.prerequisites) : [];
  const flatSteps = !content && Array.isArray(detail?.steps) ? detail.steps : [];
  const flatBoundaries = !content ? asTextList(detail?.boundaries) : [];
  const flatRisksMd = !content ? asTrimmedText(detail?.risksMd) : "";
  const flatBodyMarkdown = !content ? asTrimmedText(detail?.bodyMarkdown) : "";
  const hasFlatFields = Boolean(
    flatMechanismMd ||
      flatPrerequisites.length > 0 ||
      flatSteps.length > 0 ||
      flatBoundaries.length > 0 ||
      flatRisksMd ||
      liveExamples.length > 0,
  );

  const showWhySection = Boolean(
    (content && (hasClaimVerdict || whyParagraphs.length > 0 || proofList.length > 0 || liveExamples.length > 0 || stats)) ||
      (!content && (flatMechanismMd || liveExamples.length > 0 || stats)),
  );
  const showWatchOutsSection = Boolean(
    (content && (watchOutsList.length > 0 || conflictsList.length > 0)) ||
      (!content && (flatBoundaries.length > 0 || flatRisksMd)),
  );
  const showHowToSection = Boolean(
    (content &&
      (hasGenericFirstTest ||
        hasTailoredFirstTest ||
        howToPrereqs.length > 0 ||
        howToSteps.length > 0 ||
        howToExamples.length > 0 ||
        howToChecks.length > 0)) ||
      (!content && (flatPrerequisites.length > 0 || flatSteps.length > 0)),
  );
  const showSourcesSection = Boolean(
    content &&
      (sourcesList.length > 0 ||
        relatedList.length > 0 ||
        notesText ||
        (historyList.length > 0 && !onOpenRevisions)),
  );

  const tocItems = useMemo(() => {
    const list: Array<{ id: string; label: string }> = [];
    if (showWhySection) {
      list.push({ id: "pb-sec-why", label: t("workspace.playbooks.secWhy") });
    }
    if (showWatchOutsSection) {
      list.push({ id: "pb-sec-watch", label: t("workspace.playbooks.secWatchOuts") });
    }
    if (showHowToSection) {
      list.push({ id: "pb-sec-howto", label: t("workspace.playbooks.secHowTo") });
    }
    if (showSourcesSection) {
      list.push({ id: "pb-sec-sources", label: t("workspace.playbooks.secSources") });
    }
    return list;
  }, [showWhySection, showWatchOutsSection, showHowToSection, showSourcesSection, t]);

  const [activeSectionId, setActiveSectionId] = useState<string | null>(
    () => tocItems[0]?.id ?? null,
  );

  useEffect(() => {
    setActiveSectionId(tocItems[0]?.id ?? null);
  }, [currentPlaybookId, tocItems]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;
    if (tocItems.length === 0) return;
    const elements = tocItems
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        if (visible.size > 0) {
          const first = tocItems.find((item) => visible.has(item.id));
          if (first) setActiveSectionId(first.id);
        }
      },
      { rootMargin: "-76px 0px -65% 0px", threshold: 0 },
    );
    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [tocItems, currentPlaybookId]);

  const hasRailActions = Boolean(actionBridgeSlot || statusSelectorSlot || headerActionsSlot);

  const showMyRunsStrip = Boolean(
    myRunsList.length > 0 || (isPrivate && myRunsActionSlot),
  );
  const latestRunOutcome: PlaybookRunOutcome =
    myRunsList.length > 0
      ? ((asTrimmedText(myRunsList[myRunsList.length - 1]?.outcome) as PlaybookRunOutcome) ||
        "mixed")
      : "positive";

  const toggleSourceExcerpt = (refKey: string) => {
    setExpandedSourceRefs((prev) => {
      const next = new Set(prev);
      if (next.has(refKey)) next.delete(refKey);
      else next.add(refKey);
      return next;
    });
  };

  const handleOpenRevisions = () => {
    if (onOpenRevisions) {
      onOpenRevisions();
    } else {
      setInlineHistoryOpen(true);
      if (typeof document !== "undefined") {
        document
          .getElementById("pb-sec-history")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  };

  const renderLiveExampleRow = (example: PlaybookExampleData, idx: number) => {
    const details = detailSummaryEntries(example.detail);
    const refs = example.evidenceRefs ?? [];
    const evKeys = new Set(refs.map((ev, i) => normalizeEvidenceKey(ev, i).toLowerCase()));
    const periodLabel = formatters.formatMonth(example.period);
    const safeExampleHref =
      sanitizeRendererHref(example.href, false) ??
      (siteHref ? sanitizeRendererHref(siteHref(example.host), false) : null);
    const outcomeTone = exampleOutcomeTone(example.role);
    const dotTone = proofDotTone(outcomeTone);
    const metricBits = [
      t(`workspace.playbooks.role.${example.role}`),
      periodLabel,
      ...details.slice(0, 2).map(([, v]) => v),
    ].filter(Boolean);

    return (
      <article
        key={`live-${example.host}-${example.period}-${example.role}-${idx}`}
        className={joinClasses("qw-pb-proof-row", onInspect && "qw-pb-proof-row--interactive")}
        data-proof-outcome={outcomeTone}
        data-example-role={example.role}
        onClick={
          onInspect
            ? (event) => {
                if (!shouldTriggerInspectClick(event)) return;
                onInspect({
                  kind: "playbook_example",
                  playbookSlug: playbook.slug,
                  example,
                });
              }
            : undefined
        }
      >
        <div className="qw-pb-proof-site">
          <div className="qw-pb-proof-domain-row">
            <span className={`qw-pb-dot qw-pb-dot--${dotTone}`} aria-hidden="true" />
            {safeExampleHref ? (
              <RendererLink
                href={safeExampleHref}
                className="qw-pb-proof-domain"
                onClick={(event) => event.stopPropagation()}
              >
                {example.host}
              </RendererLink>
            ) : (
              <span className="qw-pb-proof-domain">{example.host}</span>
            )}
          </div>
          {metricBits.length > 0 ? (
            <span className={`qw-pb-proof-metric qw-pb-proof-metric--${outcomeTone}`}>
              {metricBits.join(" · ")}
            </span>
          ) : null}
        </div>

        <div className="qw-pb-proof-body">
          {example.summary ? (
            <p className="qw-pb-proof-copy">
              <EvidenceHighlightedText
                text={example.summary}
                highlightedRef={hoveredEvidenceRef}
                itemEvidenceKeys={evKeys}
              />
            </p>
          ) : null}
          {refs.length > 0 ? (
            <div className="qw-pb-proof-evidence">
              <EvidenceChipList
                evidence={refs}
                contextId={`${playbook.slug}:${example.host}`}
                highlightedRef={hoveredEvidenceRef}
                onHoverRef={setHoveredEvidenceRef}
                onInspect={onInspect}
              />
            </div>
          ) : null}
        </div>
      </article>
    );
  };

  const railTaxonomyBits = [primaryPhaseLabel, primaryCategoryLabel, evidenceLabel].filter(Boolean);
  const supersededMarginEntries =
    resolvedKnowledgeStatus === "superseded" && supersededReason
      ? extractMarginEntries([supersededReason], sourceEntryMap)
      : [];
  const claimMarginEntries = hasClaimVerdict
    ? extractMarginEntries([claimText, claimReasoning], sourceEntryMap)
    : [];
  const firstTestMarginEntries =
    hasGenericFirstTest || hasTailoredFirstTest
      ? extractMarginEntries([activeFtExperiment, activeFtPass, activeFtKill], sourceEntryMap)
      : [];
  const prereqList = howToPrereqs.length > 0 ? howToPrereqs : flatPrerequisites;
  const prereqMarginEntries = content ? extractMarginEntries(prereqList, sourceEntryMap) : [];

  return (
    <div
      className={joinClasses("qw-ui qw-playbook qw-playbook--detail", className)}
      data-has-margin={hasMarginSources ? "true" : "false"}
    >
      <div
        className="qw-pb-detail-layout"
        data-has-margin={hasMarginSources ? "true" : "false"}
      >
        {/* Left Navigation & Action Rail (aligned with report left rail) */}
        <aside className="qw-pb-rail" aria-label={t("workspace.playbooks.railLabel")}>
          <ScrollContainer axis="y" className="qw-pb-rail-scroll">
            <div className="qw-pb-rail-inner">
              {railTopSlot ? (
                <div className="qw-pb-rail-top" data-slot="rail-top">
                  {railTopSlot}
                </div>
              ) : safeBackHref ? (
                <div className="qw-pb-rail-top">
                  <RendererLink href={safeBackHref} className="qw-pb-rail-back">
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>{backLabel || t("workspace.playbooks.back")}</span>
                  </RendererLink>
                </div>
              ) : null}

              <div className="qw-pb-rail-ident">
                <div className="qw-pb-rail-name">
                  {playbook.title}
                </div>
                {railTaxonomyBits.length > 0 ? (
                  <div className="qw-pb-rail-meta">
                    {railTaxonomyBits.join(" · ")}
                  </div>
                ) : null}
                {versionMetaText ? (
                  hasRevisionTrigger ? (
                    <button
                      type="button"
                      className="qw-pb-rail-ver-btn"
                      aria-label={t("workspace.playbooks.revisionsLabel")}
                      onClick={handleOpenRevisions}
                    >
                      {versionMetaText}
                    </button>
                  ) : (
                    <div className="qw-pb-rail-ver-meta">{versionMetaText}</div>
                  )
                ) : null}
              </div>

              {tocItems.length > 0 ? (
                <nav
                  className="qw-pb-rail-section qw-pb-rail-toc-wrap"
                  aria-label={t("workspace.playbooks.tocHeading")}
                >
                  <ul className="qw-pb-toc-list">
                    {tocItems.map((item) => (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          className="qw-pb-toc-link"
                          aria-current={activeSectionId === item.id ? "location" : undefined}
                          onClick={() => setActiveSectionId(item.id)}
                        >
                          {item.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              ) : null}

              {hasRailActions ? (
                <div className="qw-pb-rail-section qw-pb-rail-actions">
                  {actionBridgeSlot ? (
                    <div className="qw-action-bridge-slot">{actionBridgeSlot}</div>
                  ) : null}
                  {statusSelectorSlot ? (
                    <div className="qw-status-selector-slot">{statusSelectorSlot}</div>
                  ) : null}
                  {headerActionsSlot ? (
                    <div className="qw-pb-header-actions-slot">{headerActionsSlot}</div>
                  ) : null}
                </div>
              ) : null}

              {projectFitSlot ? (
                <div className="qw-pb-rail-section" data-slot="project-fit">
                  {projectFitSlot}
                </div>
              ) : null}

              {sidebarExtraSlot ? (
                <div className="qw-pb-rail-section" data-slot="sidebar-extra">
                  {sidebarExtraSlot}
                </div>
              ) : null}
            </div>
          </ScrollContainer>
        </aside>

        {/* Centered Reading Canvas (Prose + Block-Aligned Right Margin Citations) */}
        <div
          className="qw-pb-main"
          data-has-margin={hasMarginSources ? "true" : "false"}
        >
          <CiteScope as="div" className="qw-pb-cite-scope">
            <article className="qw-pb-article">
              {/* Quiet Breadcrumb & Version Line (visible on mobile/tablet or when hideTopLine is false) */}
              {!hideTopLine &&
              (safeBackHref || primaryPhaseLabel || primaryCategoryLabel || versionMetaText) ? (
                <div className="qw-pb-top-line">
                  <nav className="qw-pb-crumb" aria-label={t("workspace.playbooks.breadcrumbLabel")}>
                    {safeBackHref ? (
                      <RendererLink href={safeBackHref} className="qw-pb-back-link">
                        <ArrowLeft size={13} aria-hidden="true" />
                        <span>{backLabel || t("workspace.playbooks.back")}</span>
                      </RendererLink>
                    ) : null}
                    {safeBackHref && primaryPhaseLabel ? (
                      <span className="qw-pb-sep" aria-hidden="true">
                        ·
                      </span>
                    ) : null}
                    {primaryPhaseLabel ? (
                      <span data-phase={resolvedPrimaryPhase}>{primaryPhaseLabel}</span>
                    ) : null}
                    {primaryPhaseLabel && primaryCategoryLabel ? (
                      <span className="qw-pb-sep" aria-hidden="true">
                        /
                      </span>
                    ) : null}
                    {primaryCategoryLabel ? (
                      <span data-category={primaryCategoryKey}>{primaryCategoryLabel}</span>
                    ) : null}
                  </nav>

                  {versionMetaText ? (
                    hasRevisionTrigger ? (
                      <button
                        type="button"
                        className="qw-pb-ver-btn"
                        aria-label={t("workspace.playbooks.revisionsLabel")}
                        onClick={handleOpenRevisions}
                      >
                        {versionMetaText}
                      </button>
                    ) : (
                      <span className="qw-pb-ver-meta">{versionMetaText}</span>
                    )
                  ) : null}
                </div>
              ) : null}

              {/* Opening Region: Header, At-a-Glance, My Runs, Superseded Banner */}
              <PlaybookMarginRegion className="qw-pb-lead-region">
                <header className="qw-pb-detail-head">
                  {playbook.isSample ||
                  (resolvedKnowledgeStatus && resolvedKnowledgeStatus !== "active") ? (
                    <div className="qw-pb-eyebrow-row">
                      {playbook.isSample ? (
                        <span className="qw-pb-sample-badge" data-sample="true">
                          {t("workspace.playbooks.freeSample")}
                        </span>
                      ) : null}
                      {resolvedKnowledgeStatus && resolvedKnowledgeStatus !== "active" ? (
                        <span
                          className="qw-pb-status-badge"
                          data-knowledge-status={resolvedKnowledgeStatus}
                        >
                          {statusLabel}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <h1 className="qw-pb-detail-title">{playbook.title}</h1>

                  {thesisText ? (
                    content ? (
                      <PlaybookMarginParagraph
                        text={thesisText}
                        className="qw-pb-detail-thesis"
                        scopeKey="thesis"
                        sourceEntryMap={sourceEntryMap}
                      />
                    ) : (
                      <p className="qw-pb-detail-thesis">{thesisText}</p>
                    )
                  ) : null}
                </header>

                {hasAtAGlance ? (
                  <dl className="qw-pb-glance" data-section-kind="at-a-glance">
                    {glanceCost ? (
                      <div className="qw-pb-glance-item">
                        <dt className="qw-pb-glance-label">
                          {t("workspace.playbooks.atAGlance.cost")}
                        </dt>
                        <dd className="qw-pb-glance-value">{glanceCost}</dd>
                      </div>
                    ) : null}
                    {glanceTime ? (
                      <div className="qw-pb-glance-item">
                        <dt className="qw-pb-glance-label">
                          {t("workspace.playbooks.atAGlance.timeToSignal")}
                        </dt>
                        <dd className="qw-pb-glance-value">{glanceTime}</dd>
                      </div>
                    ) : null}
                    {glanceBestFor ? (
                      <div className="qw-pb-glance-item">
                        <dt className="qw-pb-glance-label">
                          {t("workspace.playbooks.atAGlance.bestFor")}
                        </dt>
                        <dd className="qw-pb-glance-value">{glanceBestFor}</dd>
                      </div>
                    ) : null}
                    {glanceSkipIf ? (
                      <div className="qw-pb-glance-item">
                        <dt className="qw-pb-glance-label">
                          {t("workspace.playbooks.atAGlance.skipIf")}
                        </dt>
                        <dd className="qw-pb-glance-value qw-pb-glance-value--skip">
                          {glanceSkipIf}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}

                {showMyRunsStrip ? (
                  <section className="qw-pb-my-runs" data-section-kind="my-runs">
                    <div className="qw-pb-my-runs-head">
                      <span className="qw-pb-my-runs-title">
                        <span
                          className={`qw-pb-dot qw-pb-dot--${proofDotTone(latestRunOutcome)}`}
                          aria-hidden="true"
                        />
                        <span>{t("workspace.playbooks.myRuns.heading")}</span>
                      </span>
                      {myRunsActionSlot ? (
                        <div className="qw-pb-my-runs-action">{myRunsActionSlot}</div>
                      ) : null}
                    </div>
                    {myRunsList.length > 0 ? (
                      <ul className="qw-pb-my-runs-list">
                        {myRunsList.map((run, idx) => {
                          const runDate = asTrimmedText(run.date);
                          const runProject = asTrimmedText(run.project);
                          const runOutcome = asTrimmedText(run.outcome) || "mixed";
                          const runSummary = asTrimmedText(run.summary);
                          const runOutcomeLabel = resolveEnumLabel(
                            messages,
                            t,
                            "workspace.playbooks.myRuns.outcome",
                            runOutcome,
                          );
                          const metaBits = [
                            runDate ? formatters.formatDate(runDate) : "",
                            runProject,
                            runOutcomeLabel,
                          ].filter(Boolean);
                          return (
                            <PlaybookMarginListItem
                              key={`run-${runDate}-${idx}`}
                              texts={[runSummary]}
                              className="qw-pb-my-run-line"
                              dataAttrs={{ "data-run-outcome": runOutcome }}
                              sourceEntryMap={sourceEntryMap}
                            >
                              {metaBits.length > 0 ? (
                                <span className="qw-pb-my-run-meta">{metaBits.join(" · ")}</span>
                              ) : null}
                              <PlaybookCitedText
                                text={runSummary}
                                scopeKey={`run-${idx}`}
                                sourceEntryMap={sourceEntryMap}
                              />
                            </PlaybookMarginListItem>
                          );
                        })}
                      </ul>
                    ) : null}
                  </section>
                ) : null}

                {resolvedKnowledgeStatus === "superseded" ? (
                  <SharedMarginBlock entries={supersededMarginEntries}>
                    <div
                      className="qw-pb-banner qw-pb-banner--superseded"
                      role="status"
                      data-banner-kind="superseded"
                    >
                      <div className="qw-pb-banner-head">
                        <ShieldAlert size={15} aria-hidden="true" />
                        <strong className="qw-pb-banner-title">
                          {t("workspace.playbooks.supersededTitle")}
                        </strong>
                        {supersededAt ? (
                          <span className="qw-meta-period">
                            {t("workspace.playbooks.supersededOn", {
                              date: formatters.formatDate(supersededAt),
                            })}
                          </span>
                        ) : null}
                      </div>
                      {supersededReason ? (
                        <p className="qw-pb-banner-body">
                          <PlaybookCitedText
                            text={supersededReason}
                            scopeKey="superseded"
                            sourceEntryMap={sourceEntryMap}
                          />
                        </p>
                      ) : null}
                      {supersededBy ? (
                        <div className="qw-pb-banner-replacement">
                          <span>{t("workspace.playbooks.supersededBy")}:</span>{" "}
                          {supersededByHref ? (
                            <RendererLink href={supersededByHref} className="qw-spec-link">
                              {supersededBy}
                            </RendererLink>
                          ) : (
                            <code className="qw-pb-inline-code">{supersededBy}</code>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </SharedMarginBlock>
                ) : null}

                {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}
              </PlaybookMarginRegion>

              {/* Section 1: Why it works */}
              {showWhySection ? (
                <PlaybookMarginSection
                  id="pb-sec-why"
                  className="qw-pb-section"
                  dataSectionKind="why"
                >
                  <h2 className="qw-pb-h2">{t("workspace.playbooks.secWhy")}</h2>

                  {hasClaimVerdict ? (
                    <SharedMarginBlock entries={claimMarginEntries}>
                      <div
                        className="qw-pb-claim-verdict"
                        data-section-kind="claim-verdict"
                        data-verdict={claimVerdictVal || "insufficient_evidence"}
                      >
                        <div className="qw-pb-claim-verdict-head">
                          <span
                            className={`qw-pb-dot qw-pb-dot--${claimVerdictDotTone(claimVerdictVal)}`}
                            aria-hidden="true"
                          />
                          <span className="qw-pb-claim-verdict-label">
                            {resolveEnumLabel(
                              messages,
                              t,
                              "workspace.playbooks.claimVerdict",
                              claimVerdictVal || "insufficient_evidence",
                            )}
                          </span>
                        </div>
                        {claimText ? (
                          <p className="qw-pb-claim-statement">
                            <PlaybookCitedText
                              text={claimText}
                              scopeKey="claim-q"
                              sourceEntryMap={sourceEntryMap}
                            />
                          </p>
                        ) : null}
                        {claimReasoning ? (
                          <p className="qw-pb-claim-reasoning">
                            <PlaybookCitedText
                              text={claimReasoning}
                              scopeKey="claim-r"
                              sourceEntryMap={sourceEntryMap}
                            />
                          </p>
                        ) : null}
                      </div>
                    </SharedMarginBlock>
                  ) : null}

                  {whyParagraphs.length > 0 ? (
                    <div className="qw-pb-prose">
                      {whyParagraphs.map((para, idx) => (
                        <PlaybookMarginParagraph
                          key={`why-${idx}`}
                          text={para}
                          scopeKey={`why-${idx}`}
                          sourceEntryMap={sourceEntryMap}
                        />
                      ))}
                    </div>
                  ) : flatMechanismMd ? (
                    <div className="qw-pb-prose">
                      <WorkspaceMarkdown text={flatMechanismMd} />
                    </div>
                  ) : null}

                  {stats ? (
                    <div className="qw-pb-cohort" data-section-kind="cohort-stats">
                      <PlaybookStatsPanel
                        stats={stats}
                        statsScale={statsScale}
                        editorial
                        formatters={formatters}
                      />
                    </div>
                  ) : null}

                  {proofList.length > 0 || liveExamples.length > 0 ? (
                    <div className="qw-pb-proof-list" data-section-kind="proof">
                      {proofList.map((item, idx) => {
                        const host = asTrimmedText(item.host);
                        const subject = asTrimmedText(item.subject) || host;
                        const metric = asTrimmedText(item.metric);
                        const takeaway = asTrimmedText(item.takeaway);
                        const outcome = (asTrimmedText(item.outcome) ||
                          "positive") as PlaybookProofOutcome;
                        const dotTone = proofDotTone(outcome);
                        const linkHost =
                          host || (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(subject) ? subject : "");
                        const safeHostHref =
                          linkHost && siteHref
                            ? sanitizeRendererHref(siteHref(linkHost), false)
                            : null;
                        const proofEntries = extractMarginEntries([takeaway], sourceEntryMap);

                        return (
                          <SharedMarginBlock
                            key={`proof-${subject || host}-${idx}`}
                            entries={proofEntries}
                          >
                            <div className="qw-pb-proof-row" data-proof-outcome={outcome}>
                              <div className="qw-pb-proof-site">
                                <div className="qw-pb-proof-domain-row">
                                  <span
                                    className={`qw-pb-dot qw-pb-dot--${dotTone}`}
                                    aria-hidden="true"
                                  />
                                  {safeHostHref ? (
                                    <RendererLink
                                      href={safeHostHref}
                                      className="qw-pb-proof-domain"
                                    >
                                      {subject}
                                    </RendererLink>
                                  ) : (
                                    <span className="qw-pb-proof-domain">{subject}</span>
                                  )}
                                </div>
                                {metric ? (
                                  <span
                                    className={`qw-pb-proof-metric qw-pb-proof-metric--${outcome}`}
                                  >
                                    {metric}
                                  </span>
                                ) : null}
                              </div>
                              <div className="qw-pb-proof-body">
                                <p className="qw-pb-proof-copy">
                                  <PlaybookCitedText
                                    text={takeaway}
                                    scopeKey={`proof-${idx}`}
                                    sourceEntryMap={sourceEntryMap}
                                  />
                                </p>
                              </div>
                            </div>
                          </SharedMarginBlock>
                        );
                      })}

                      {liveExamples.map((ex, idx) => renderLiveExampleRow(ex, idx))}
                    </div>
                  ) : null}
                </PlaybookMarginSection>
              ) : null}

              {/* Section 2: Before you try */}
              {showWatchOutsSection ? (
                <PlaybookMarginSection
                  id="pb-sec-watch"
                  className="qw-pb-section"
                  dataSectionKind="watch-outs"
                >
                  <h2 className="qw-pb-h2">{t("workspace.playbooks.secWatchOuts")}</h2>

                  {watchOutsList.length > 0 ? (
                    <ul className="qw-pb-watchouts">
                      {watchOutsList.map((item, idx) => {
                        const wTitle = formatRunInTitle(asText(item.title));
                        const wDetail = asTrimmedText(item.detail);
                        return (
                          <PlaybookMarginListItem
                            key={`wo-${idx}`}
                            texts={[asText(item.title), wDetail]}
                            sourceEntryMap={sourceEntryMap}
                          >
                            {wTitle ? (
                              <strong>
                                <PlaybookCitedText
                                  text={wTitle}
                                  scopeKey={`wo-title-${idx}`}
                                  sourceEntryMap={sourceEntryMap}
                                />
                              </strong>
                            ) : null}
                            {wTitle && wDetail ? " " : ""}
                            {wDetail ? (
                              <PlaybookCitedText
                                text={wDetail}
                                scopeKey={`wo-${idx}`}
                                sourceEntryMap={sourceEntryMap}
                              />
                            ) : null}
                          </PlaybookMarginListItem>
                        );
                      })}
                    </ul>
                  ) : (
                    <>
                      {flatBoundaries.length > 0 ? (
                        <ul className="qw-pb-watchouts">
                          {flatBoundaries.map((line, idx) => (
                            <li key={`fb-${idx}`}>{line}</li>
                          ))}
                        </ul>
                      ) : null}
                      {flatRisksMd ? (
                        <div className="qw-pb-prose">
                          <WorkspaceMarkdown text={flatRisksMd} />
                        </div>
                      ) : null}
                    </>
                  )}

                  {conflictsList.length > 0 ? (
                    <div className="qw-pb-conflicts" data-section-kind="conflicts">
                      <h3 className="qw-pb-conflicts-heading">
                        {t("workspace.playbooks.conflictsHeading")}
                      </h3>
                      {conflictsList.map((conflict, idx) => {
                        const sideA = asText(conflict.side_a);
                        const sideB = asText(conflict.side_b);
                        const openQ = asTrimmedText(conflict.open_question);
                        const conflictEntries = extractMarginEntries(
                          [sideA, sideB, openQ],
                          sourceEntryMap,
                        );
                        return (
                          <SharedMarginBlock key={`conf-${idx}`} entries={conflictEntries}>
                            <div className="qw-pb-conflict-row">
                              <div className="qw-pb-conflict-sides">
                                <div className="qw-pb-conflict-side" data-conflict-side="a">
                                  <span className="qw-pb-conflict-label">
                                    {t("workspace.playbooks.conflictSideA")}
                                  </span>
                                  <p className="qw-pb-conflict-text">
                                    <PlaybookCitedText
                                      text={sideA}
                                      scopeKey={`conf-a-${idx}`}
                                      sourceEntryMap={sourceEntryMap}
                                    />
                                  </p>
                                </div>
                                <div className="qw-pb-conflict-side" data-conflict-side="b">
                                  <span className="qw-pb-conflict-label">
                                    {t("workspace.playbooks.conflictSideB")}
                                  </span>
                                  <p className="qw-pb-conflict-text">
                                    <PlaybookCitedText
                                      text={sideB}
                                      scopeKey={`conf-b-${idx}`}
                                      sourceEntryMap={sourceEntryMap}
                                    />
                                  </p>
                                </div>
                              </div>
                              {openQ ? (
                                <p className="qw-pb-conflict-question">
                                  <strong>{t("workspace.playbooks.conflictOpenQuestion")}:</strong>{" "}
                                  <PlaybookCitedText
                                    text={openQ}
                                    scopeKey={`conf-q-${idx}`}
                                    sourceEntryMap={sourceEntryMap}
                                  />
                                </p>
                              ) : null}
                            </div>
                          </SharedMarginBlock>
                        );
                      })}
                    </div>
                  ) : null}
                </PlaybookMarginSection>
              ) : null}

              {/* Section 3: How to run it */}
              {showHowToSection ? (
                <PlaybookMarginSection
                  id="pb-sec-howto"
                  className="qw-pb-section"
                  dataSectionKind="how-to"
                >
                  <h2 className="qw-pb-h2">{t("workspace.playbooks.secHowTo")}</h2>

                  {hasGenericFirstTest || hasTailoredFirstTest ? (
                    <SharedMarginBlock entries={firstTestMarginEntries}>
                      <div
                        className="qw-pb-first-test"
                        data-section-kind="first-test"
                        data-first-test-mode={effectiveFirstTestMode}
                      >
                        <div className="qw-pb-first-test-head">
                          <span className="qw-pb-first-test-label">
                            {t("workspace.playbooks.firstTest.heading")}
                          </span>
                          {hasTailoredFirstTest && hasGenericFirstTest ? (
                            <div
                              className="qw-pb-seg"
                              role="group"
                              aria-label={t("workspace.playbooks.firstTest.heading")}
                            >
                              <button
                                type="button"
                                className={joinClasses(
                                  "qw-pb-seg-btn",
                                  effectiveFirstTestMode === "generic" && "is-active",
                                )}
                                aria-pressed={effectiveFirstTestMode === "generic"}
                                data-first-test-tab="generic"
                                onClick={() => setFirstTestModeSafe("generic")}
                              >
                                {t("workspace.playbooks.firstTest.genericTab")}
                              </button>
                              <button
                                type="button"
                                className={joinClasses(
                                  "qw-pb-seg-btn",
                                  effectiveFirstTestMode === "tailored" && "is-active",
                                )}
                                aria-pressed={effectiveFirstTestMode === "tailored"}
                                data-first-test-tab="tailored"
                                onClick={() => setFirstTestModeSafe("tailored")}
                              >
                                {tailoredProjectName
                                  ? t("workspace.playbooks.firstTest.tailoredTab", {
                                      project: tailoredProjectName,
                                    })
                                  : t("workspace.playbooks.firstTest.tailoredFallback")}
                              </button>
                            </div>
                          ) : null}
                        </div>

                        <dl className="qw-pb-ft-rows">
                          {activeFtExperiment ? (
                            <div className="qw-pb-ft-row" data-ft-row="experiment">
                              <dt>{t("workspace.playbooks.firstTest.runIt")}</dt>
                              <dd>
                                <PlaybookCitedText
                                  text={activeFtExperiment}
                                  scopeKey={`ft-exp-${effectiveFirstTestMode}`}
                                  sourceEntryMap={sourceEntryMap}
                                />
                              </dd>
                            </div>
                          ) : null}
                          {activeFtPass ? (
                            <div className="qw-pb-ft-row" data-ft-row="pass-signal">
                              <dt>{t("workspace.playbooks.firstTest.passSignal")}</dt>
                              <dd>
                                <PlaybookCitedText
                                  text={activeFtPass}
                                  scopeKey={`ft-pass-${effectiveFirstTestMode}`}
                                  sourceEntryMap={sourceEntryMap}
                                />
                              </dd>
                            </div>
                          ) : null}
                          {activeFtKill ? (
                            <div
                              className="qw-pb-ft-row qw-pb-ft-row--kill"
                              data-ft-row="kill-criteria"
                            >
                              <dt>{t("workspace.playbooks.firstTest.killCriteria")}</dt>
                              <dd>
                                <PlaybookCitedText
                                  text={activeFtKill}
                                  scopeKey={`ft-kill-${effectiveFirstTestMode}`}
                                  sourceEntryMap={sourceEntryMap}
                                />
                              </dd>
                            </div>
                          ) : null}
                        </dl>
                      </div>
                    </SharedMarginBlock>
                  ) : null}

                  {prereqList.length > 0 ? (
                    <SharedMarginBlock entries={prereqMarginEntries}>
                      <p className="qw-pb-prep-line" data-subsection="prerequisites">
                        <strong>{t("workspace.playbooks.howTo.prerequisites")}:</strong>{" "}
                        {prereqList.map((line, idx) => (
                          <Fragment key={`pre-${idx}`}>
                            {idx > 0 ? " · " : ""}
                            {content ? (
                              <PlaybookCitedText
                                text={line}
                                scopeKey={`pre-${idx}`}
                                sourceEntryMap={sourceEntryMap}
                              />
                            ) : (
                              line
                            )}
                          </Fragment>
                        ))}
                      </p>
                    </SharedMarginBlock>
                  ) : null}

                  {howToSteps.length > 0 ? (
                    <ol className="qw-pb-steps" data-subsection="steps">
                      {howToSteps.map((step, idx) => {
                        const stepTitle = asTrimmedText(step.title);
                        const stepDetail = asTrimmedText(step.detail);
                        const numText = String(idx + 1).padStart(2, "0");
                        return (
                          <PlaybookMarginListItem
                            key={`step-${idx}`}
                            texts={[stepTitle, stepDetail]}
                            className="qw-pb-step"
                            sourceEntryMap={sourceEntryMap}
                          >
                            <div className="qw-pb-step-inner">
                              <span className="qw-pb-step-num" aria-hidden="true">
                                {numText}
                              </span>
                              <div className="qw-pb-step-content">
                                {stepTitle ? (
                                  <h3 className="qw-pb-step-title">
                                    <PlaybookCitedText
                                      text={stepTitle}
                                      scopeKey={`step-title-${idx}`}
                                      sourceEntryMap={sourceEntryMap}
                                    />
                                  </h3>
                                ) : null}
                                {stepDetail ? (
                                  <p className="qw-pb-step-body">
                                    <PlaybookCitedText
                                      text={stepDetail}
                                      scopeKey={`step-${idx}`}
                                      sourceEntryMap={sourceEntryMap}
                                    />
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </PlaybookMarginListItem>
                        );
                      })}
                    </ol>
                  ) : flatSteps.length > 0 ? (
                    <ol className="qw-pb-steps" data-subsection="steps">
                      {flatSteps.map((step, idx) => (
                        <li key={`fstep-${idx}`} className="qw-pb-step">
                          <div className="qw-pb-step-inner">
                            <span className="qw-pb-step-num" aria-hidden="true">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <div className="qw-pb-step-content">
                              <h3 className="qw-pb-step-title">{step.title}</h3>
                              <div className="qw-pb-step-body">
                                <WorkspaceMarkdown text={step.detailMd} />
                              </div>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : null}

                  {howToExamples.length > 0 ? (
                    <div className="qw-pb-artifacts" data-subsection="examples">
                      {howToExamples.map((ex, idx) => {
                        const kind = asTrimmedText(ex.kind);
                        const label = asTrimmedText(ex.label);
                        if (kind === "compare") {
                          const bad = asTrimmedText((ex as { bad?: unknown }).bad);
                          const good = asTrimmedText((ex as { good?: unknown }).good);
                          const why = asTrimmedText((ex as { why?: unknown }).why);
                          if (!bad && !good && !why) return null;
                          const compareEntries = extractMarginEntries([why], sourceEntryMap);
                          return (
                            <SharedMarginBlock key={`ex-${idx}`} entries={compareEntries}>
                              <div className="qw-pb-artifact" data-example-kind="compare">
                                {label ? <div className="qw-pb-artifact-label">{label}</div> : null}
                                <div className="qw-pb-compare">
                                  {bad ? (
                                    <div className="qw-pb-compare-row">
                                      <span className="qw-pb-compare-tag qw-pb-compare-tag--bad">
                                        {t("workspace.playbooks.howTo.compareAvoid")}
                                      </span>
                                      <p className="qw-pb-compare-text qw-pb-compare-text--bad">
                                        {bad}
                                      </p>
                                    </div>
                                  ) : null}
                                  {good ? (
                                    <div className="qw-pb-compare-row">
                                      <span className="qw-pb-compare-tag qw-pb-compare-tag--good">
                                        {t("workspace.playbooks.howTo.compareBetter")}
                                      </span>
                                      <div>
                                        <p className="qw-pb-compare-text qw-pb-compare-text--good">
                                          {good}
                                        </p>
                                        {why ? (
                                          <p className="qw-pb-compare-why">
                                            <PlaybookCitedText
                                              text={why}
                                              scopeKey={`ex-why-${idx}`}
                                              sourceEntryMap={sourceEntryMap}
                                            />
                                          </p>
                                        ) : null}
                                      </div>
                                    </div>
                                  ) : why ? (
                                    <div className="qw-pb-compare-row">
                                      <span className="qw-pb-compare-tag qw-pb-compare-tag--good" />
                                      <p className="qw-pb-compare-why">
                                        <PlaybookCitedText
                                          text={why}
                                          scopeKey={`ex-why-${idx}`}
                                          sourceEntryMap={sourceEntryMap}
                                        />
                                      </p>
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            </SharedMarginBlock>
                          );
                        }
                        if (kind === "snippet") {
                          const snippetText = asText((ex as { text?: unknown }).text).trim();
                          const snippetStyle =
                            asTrimmedText((ex as { style?: unknown }).style) === "code"
                              ? "code"
                              : "prose";
                          if (!snippetText) return null;
                          return (
                            <PlaybookSnippetBlock
                              key={`ex-${idx}`}
                              label={label}
                              body={snippetText}
                              format={snippetStyle}
                            />
                          );
                        }
                        return null;
                      })}
                    </div>
                  ) : null}

                  {howToChecks.length > 0 ? (
                    <details className="qw-pb-checks-disclosure" data-subsection="checks">
                      <summary>
                        {t("workspace.playbooks.howTo.checksSummary", {
                          count: howToChecks.length,
                        })}
                      </summary>
                      <ul className="qw-pb-checks-list">
                        {howToChecks.map((check, idx) => {
                          const what = asTrimmedText(check.what);
                          const verify = asTrimmedText(check.verify);
                          return (
                            <PlaybookMarginListItem
                              key={`chk-${idx}`}
                              texts={[what, verify]}
                              sourceEntryMap={sourceEntryMap}
                            >
                              {what ? (
                                <strong>
                                  <PlaybookCitedText
                                    text={what}
                                    scopeKey={`chk-w-${idx}`}
                                    sourceEntryMap={sourceEntryMap}
                                  />
                                </strong>
                              ) : null}
                              {verify ? (
                                <span>
                                  <PlaybookCitedText
                                    text={verify}
                                    scopeKey={`chk-v-${idx}`}
                                    sourceEntryMap={sourceEntryMap}
                                  />
                                </span>
                              ) : null}
                            </PlaybookMarginListItem>
                          );
                        })}
                      </ul>
                    </details>
                  ) : null}
                </PlaybookMarginSection>
              ) : null}

              {/* Graceful Markdown Fallback */}
              {!content && !hasFlatFields && flatBodyMarkdown ? (
                <section className="qw-pb-section" data-section-kind="markdown-fallback">
                  <div className="qw-pb-prose">
                    <WorkspaceMarkdown text={flatBodyMarkdown} />
                  </div>
                </section>
              ) : null}

              {/* Section 4: Sources Ledger */}
              {showSourcesSection ? (
                <section id="pb-sec-sources" className="qw-pb-section" data-section-kind="sources">
                  <h2 className="qw-pb-h2">{t("workspace.playbooks.secSources")}</h2>

                  {sourcesList.length > 0 ? (
                    <PlaybookSourceLedger
                      sourcesList={sourcesList}
                      sourceEntryMap={sourceEntryMap}
                      expandedSourceRefs={expandedSourceRefs}
                      onToggleSourceExcerpt={toggleSourceExcerpt}
                    />
                  ) : (
                    <p className="qw-spec-empty">{t("workspace.playbooks.sources.empty")}</p>
                  )}

                  {relatedList.length > 0 ? (
                    <div className="qw-pb-related-row" data-subsection="related">
                      <span className="qw-pb-related-label">
                        {t("workspace.playbooks.relatedHeading")}:
                      </span>
                      {relatedList.map((rel, idx) => {
                        const relId = asTrimmedText(rel.id);
                        const relWhy = asTrimmedText(rel.why);
                        const relHref =
                          relId && relatedHref
                            ? sanitizeRendererHref(relatedHref(relId), false)
                            : null;
                        return (
                          <span key={`${relId || "rel"}-${idx}`} className="qw-pb-related-chip">
                            {relHref ? (
                              <RendererLink href={relHref} className="qw-pb-related-link">
                                {relId}
                              </RendererLink>
                            ) : (
                              <span className="qw-pb-related-id">{relId}</span>
                            )}
                            {relWhy ? <span className="qw-pb-related-why">({relWhy})</span> : null}
                          </span>
                        );
                      })}
                    </div>
                  ) : null}

                  {notesText ? (
                    <BlockContext.Provider value={notesBlockId}>
                      <div className="qw-pb-notes" data-subsection="notes" data-block={notesBlockId}>
                        {notesText
                          .split(/\n{2,}/)
                          .map((p) => p.trim())
                          .filter(Boolean)
                          .map((para, idx) => (
                            <p key={`note-${idx}`} className="qw-pb-note-para">
                              <PlaybookCitedText
                                text={para}
                                scopeKey={`note-${idx}`}
                                sourceEntryMap={sourceEntryMap}
                              />
                            </p>
                          ))}
                      </div>
                    </BlockContext.Provider>
                  ) : null}

                  {historyList.length > 0 && !onOpenRevisions ? (
                    <details
                      id="pb-sec-history"
                      className="qw-pb-history-inline"
                      data-subsection="history"
                      open={inlineHistoryOpen}
                      onToggle={(e) => setInlineHistoryOpen(e.currentTarget.open)}
                    >
                      <summary>
                        {t("workspace.playbooks.historyHeading")} (
                        {t("workspace.playbooks.historyCount", { count: historyList.length })})
                      </summary>
                      <ol className="qw-pb-history-list">
                        {historyList.map((entry, idx) => {
                          const at = asTrimmedText(entry.at);
                          const action = asTrimmedText(entry.action);
                          const summaryText = asTrimmedText(entry.summary);
                          return (
                            <li key={`hist-${idx}`} className="qw-pb-history-item">
                              {at ? (
                                <span className="qw-meta-period">{formatters.formatDate(at)}</span>
                              ) : null}
                              {action ? (
                                <span className="qw-pb-history-action" data-action={action}>
                                  {action}
                                </span>
                              ) : null}
                              {summaryText ? (
                                <span className="qw-pb-history-text">{summaryText}</span>
                              ) : null}
                            </li>
                          );
                        })}
                      </ol>
                    </details>
                  ) : null}
                </section>
              ) : null}
            </article>
          </CiteScope>
        </div>
      </div>
    </div>
  );
}

export function PlaybookCardView({
  mode,
  items,
  layout = "list",
  playbook,
  detail,
  statsScale = "ratio",
  backHref,
  backLabel,
  railTopSlot,
  hideTopLine,
  filterBarSlot,
  emptySlot,
  itemHref,
  itemBadgeSlot,
  itemActionsSlot,
  relatedHref,
  siteHref,
  onSelectPlaybook,
  onInspect,
  onPeek,
  projectFitSlot,
  headerActionsSlot,
  statusSelectorSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  sidebarExtraSlot,
  updatedAt,
  tailoredFirstTest,
  firstTestMode,
  onFirstTestModeChange,
  onOpenRevisions,
  myRunsActionSlot,
  isPrivate,
  formatters: formatterOverrides,
  className,
}: PlaybookCardViewProps) {
  const { t } = useRendererContext();
  const formatters = useMergedWorkspaceFormatters(formatterOverrides);
  const resolvedMode: "list" | "detail" = mode ?? (playbook ? "detail" : "list");

  // List / Grid Mode
  if (resolvedMode === "list") {
    const list = items ?? [];
    return (
      <div className={joinClasses("qw-ui qw-playbook qw-playbook--list", className)}>
        {filterBarSlot ? <div className="qw-pb-filter-slot">{filterBarSlot}</div> : null}
        {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}

        {list.length === 0 ? (
          emptySlot ?? (
            <div className="qw-empty-state" role="status">
              <h3 className="qw-empty-title">{t("workspace.playbooks.emptyTitle")}</h3>
              <p className="qw-empty-body">{t("workspace.playbooks.emptyBody")}</p>
            </div>
          )
        ) : (
          <ul className={joinClasses("qw-pb-list", layout === "grid" && "qw-pb-list--grid")}>
            {list.map((item: PlaybookSummaryData) => {
              const rawItemHref = itemHref ? itemHref(item) : item.href ?? null;
              const safeItemHref = sanitizeRendererHref(rawItemHref, false);
              const badgeNode = itemBadgeSlot?.(item);
              const actionsNode = itemActionsSlot?.(item);
              const hasItemActions =
                actionsNode !== null && actionsNode !== undefined && actionsNode !== false;
              const sourceKey =
                item.source === "local"
                  ? "workspace.playbooks.sourceLocal"
                  : "workspace.playbooks.sourceOfficial";
              const hasStats = Boolean(item.latestStats);
              const countBadges: string[] = [];
              if (typeof item.stepsCount === "number" && item.stepsCount > 0) {
                countBadges.push(
                  t("workspace.playbooks.stepsCount", { count: item.stepsCount }),
                );
              }
              if (typeof item.checksCount === "number" && item.checksCount > 0) {
                countBadges.push(
                  t("workspace.playbooks.checksCount", { count: item.checksCount }),
                );
              }
              if (typeof item.examplesCount === "number" && item.examplesCount > 0) {
                countBadges.push(
                  t("workspace.playbooks.examplesCount", { count: item.examplesCount }),
                );
              }

              const cardInner = (
                <div
                  className={joinClasses(
                    "qw-pb-item-grid",
                    !hasStats && "qw-pb-item-grid--no-stats",
                  )}
                >
                  <div className="qw-pb-item-main">
                    <PlaybookTaxonomyBadges
                      primaryPhase={item.primaryPhase}
                      secondaryPhases={item.secondaryPhases}
                      categories={item.categories}
                      evidenceLevel={item.evidenceLevel}
                      knowledgeStatus={item.knowledgeStatus}
                      isSample={item.isSample}
                    />
                    <div className="qw-pb-item-head">
                      <h2 className="qw-pb-item-title">{item.title}</h2>
                      <span
                        className="qw-source-tag"
                        data-layer={item.source === "local" ? "local" : "official"}
                      >
                        {t(sourceKey)}
                      </span>
                      {typeof item.version === "number" ? (
                        <span className="qw-meta-chip">
                          {t("workspace.playbooks.version", { version: item.version })}
                        </span>
                      ) : null}
                      {badgeNode}
                    </div>
                    <p className="qw-pb-item-summary">{item.summary}</p>
                    {countBadges.length > 0 ? (
                      <div className="qw-pb-counts">
                        {countBadges.map((label, cIdx) => (
                          <Fragment key={label}>
                            {cIdx > 0 ? (
                              <span className="qw-pb-dot-sep" aria-hidden="true">
                                /
                              </span>
                            ) : null}
                            <span>{label}</span>
                          </Fragment>
                        ))}
                      </div>
                    ) : null}
                    {item.tags && item.tags.length > 0 ? (
                      <div className="qw-pb-tags">
                        {item.tags.map((tag) => (
                          <span key={tag.key} className="qw-pb-tag">
                            {tag.label}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {item.latestStats ? (
                    <div className="qw-pb-item-stats">
                      <PlaybookStatsPanel
                        stats={item.latestStats}
                        statsScale={statsScale}
                        compact
                        formatters={formatters}
                      />
                    </div>
                  ) : null}

                  <span className="qw-pb-item-cta">
                    <span>{t("workspace.playbooks.openDetail")}</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </span>
                </div>
              );

              const interactiveBody = safeItemHref ? (
                <RendererLink
                  href={safeItemHref}
                  className="qw-pb-item-link"
                  onClick={
                    onSelectPlaybook
                      ? (event) => {
                          if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey ||
                            event.button !== 0
                          ) {
                            return;
                          }
                          onSelectPlaybook(item);
                        }
                      : undefined
                  }
                >
                  {cardInner}
                </RendererLink>
              ) : onSelectPlaybook ? (
                <button
                  type="button"
                  className="qw-pb-item-link qw-pb-item-button"
                  onClick={() => onSelectPlaybook(item)}
                >
                  {cardInner}
                </button>
              ) : (
                <div className="qw-pb-item-link">{cardInner}</div>
              );

              return (
                <li
                  key={item.id}
                  className={joinClasses(
                    "qw-pb-item",
                    hasItemActions && "qw-pb-item--with-actions",
                  )}
                  tabIndex={onPeek ? 0 : undefined}
                  onKeyDown={(event) => {
                    if (!onPeek || !shouldTriggerSpacePeek(event)) return;
                    event.preventDefault();
                    onPeek({
                      kind: "playbook",
                      slug: item.slug,
                      title: item.title,
                      summary: item.summary,
                      period: item.latestStats?.period ?? null,
                    });
                  }}
                >
                  {hasItemActions ? (
                    <div className="qw-pb-item-row">
                      {interactiveBody}
                      <div
                        className="qw-pb-item-actions"
                        data-slot="item-actions"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {actionsNode}
                      </div>
                    </div>
                  ) : (
                    interactiveBody
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  if (!playbook) {
    return (
      <div className={joinClasses("qw-ui qw-playbook qw-playbook--detail", className)}>
        {emptySlot ?? (
          <div className="qw-empty-state" role="status">
            <h3 className="qw-empty-title">{t("workspace.playbooks.emptyTitle")}</h3>
            <p className="qw-empty-body">{t("workspace.playbooks.emptyBody")}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <PlaybookDetailBody
      playbook={playbook}
      detail={detail}
      statsScale={statsScale}
      backHref={backHref}
      backLabel={backLabel}
      railTopSlot={railTopSlot}
      hideTopLine={hideTopLine}
      relatedHref={relatedHref}
      siteHref={siteHref}
      onInspect={onInspect}
      projectFitSlot={projectFitSlot}
      headerActionsSlot={headerActionsSlot}
      statusSelectorSlot={statusSelectorSlot}
      actionBridgeSlot={actionBridgeSlot}
      accessNoticeSlot={accessNoticeSlot}
      sidebarExtraSlot={sidebarExtraSlot}
      updatedAt={updatedAt}
      tailoredFirstTest={tailoredFirstTest}
      firstTestMode={firstTestMode}
      onFirstTestModeChange={onFirstTestModeChange}
      onOpenRevisions={onOpenRevisions}
      myRunsActionSlot={myRunsActionSlot}
      isPrivate={isPrivate}
      formatters={formatters}
      className={className}
    />
  );
}
