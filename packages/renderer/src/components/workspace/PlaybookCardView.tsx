// Pure presentational PlaybookCardView scoped under .qw-ui.
// Supports list/grid overview and unified 5-block detail layout with lifecycle phase x category badges,
// inline [R#] citation highlighting, [Inference]/[Unverified] pills, superseded tombstones, conflict panels,
// grounded sources, site verifications, claim checks, optional detection signals, and dynamic host slots.

import type {
  PlaybookAppliesTo,
  PlaybookCategory,
  PlaybookClaimCheck,
  PlaybookConflict,
  PlaybookContent,
  PlaybookDetection,
  PlaybookEntryKind,
  PlaybookEvidenceLevel,
  PlaybookKnowledgeStatus,
  PlaybookPhase,
  PlaybookSiteVerification,
  PlaybookSource,
} from "@quietwinners/core/browser";
import { AlertTriangle, ArrowLeft, ArrowRight, ExternalLink, ShieldAlert } from "lucide-react";
import { Fragment, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

import { RendererLink, sanitizeRendererHref, useRendererContext } from "../../i18n.js";
import type {
  PlaybookCardViewProps,
  PlaybookExampleData,
  PlaybookStatsData,
  PlaybookSummaryData,
} from "../../workspaceTypes.js";
import {
  EvidenceChipList,
  EvidenceHighlightedText,
  joinClasses,
  normalizeEvidenceKey,
  shouldTriggerInspectClick,
  shouldTriggerSpacePeek,
  useMergedWorkspaceFormatters,
  WorkspaceMarkdown,
  WorkspaceSiteBadge,
} from "./WorkspacePrimitives.js";

const CJK_INFERENCE_PATTERN =
  "(?:\\u63a8\\u65ad|\\u63a8\\u6f14|\\u63a8\\u6d4b|\\u63a8\\u7406)";
const CJK_UNVERIFIED_PATTERN =
  "(?:\\u672a\\u6838(?:\\u5b9e|\\u9a8c)?|\\u672a\\u9a8c\\u8bc1|\\u5f85(?:\\u6838\\u5b9e|\\u9a8c\\u8bc1))";
const INFERENCE_ALTERNATION = `(?:\\[Inference\\]|\\[${CJK_INFERENCE_PATTERN}\\]|\\u3014${CJK_INFERENCE_PATTERN}\\u3015|\\u3010${CJK_INFERENCE_PATTERN}\\u3011|\\uff3b${CJK_INFERENCE_PATTERN}\\uff3d)`;
const UNVERIFIED_ALTERNATION = `(?:\\[Unverified\\]|\\[${CJK_UNVERIFIED_PATTERN}\\]|\\u3014${CJK_UNVERIFIED_PATTERN}\\u3015|\\u3010${CJK_UNVERIFIED_PATTERN}\\u3011|\\uff3b${CJK_UNVERIFIED_PATTERN}\\uff3d)`;
const INLINE_TOKEN_RE = new RegExp(
  `(\\[R[1-9]\\d*(?:(?:\\s*,\\s*R[1-9]\\d*)+|\\s+[^\\]]{1,80})?\\]|${INFERENCE_ALTERNATION}|${UNVERIFIED_ALTERNATION})`,
  "gi",
);
const SINGLE_REF_RE = /^\[(R[1-9]\d*)(?:\s+([^\]]{1,80}))?\]$/i;
const MULTI_REF_RE = /^\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)+)\]$/i;
const INFERENCE_TOKEN_RE = new RegExp(`^${INFERENCE_ALTERNATION}$`, "i");
const UNVERIFIED_TOKEN_RE = new RegExp(`^${UNVERIFIED_ALTERNATION}$`, "i");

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
    .slice(0, 6)
    .map(([key, value]) => [
      key.replace(/_/g, " "),
      typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : JSON.stringify(value),
    ]);
}

function roleTone(role: PlaybookExampleData["role"]): "data" | "risk" | "pending" {
  if (role === "crash") return "risk";
  if (role === "recovery") return "pending";
  return "data";
}

function alignmentTone(
  alignment: PlaybookSiteVerification["alignment"],
): "data" | "pending" | "risk" | "neutral" {
  if (alignment === "supports") return "data";
  if (alignment === "mixed") return "pending";
  if (alignment === "contradicts") return "risk";
  return "neutral";
}

function claimVerdictTone(
  verdict: PlaybookClaimCheck["verdict"],
): "data" | "pending" | "risk" | "neutral" {
  if (verdict === "supported") return "data";
  if (verdict === "partially_supported") return "pending";
  if (verdict === "contradicted") return "risk";
  return "neutral";
}

function humanizeToken(raw: string): string {
  return raw.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function sourceDomId(ref: string): string {
  const safe = ref.replace(/[^A-Za-z0-9_-]/g, "");
  return `pb-src-${safe || "ref"}`;
}

function formatAppliesToBadges(appliesTo?: PlaybookAppliesTo | null): Array<{ key: string; label: string }> {
  if (!isPlainRecord(appliesTo)) return [];
  const out: Array<{ key: string; label: string }> = [];
  for (const s of asTextList(appliesTo.site_types)) {
    out.push({ key: `site_type:${s}`, label: humanizeToken(s) });
  }
  for (const st of asTextList(appliesTo.stages)) {
    out.push({ key: `stage:${st}`, label: humanizeToken(st) });
  }
  for (const b of asTextList(appliesTo.budget_tiers)) {
    out.push({ key: `budget:${b}`, label: `${humanizeToken(b)} budget` });
  }
  for (const c of asTextList(appliesTo.channels)) {
    out.push({ key: `channel:${c}`, label: humanizeToken(c) });
  }
  for (const m of asTextList(appliesTo.markets)) {
    out.push({ key: `market:${m}`, label: m });
  }
  for (const l of asTextList(appliesTo.languages)) {
    out.push({ key: `lang:${l}`, label: l });
  }
  return out;
}

/**
 * Pure React inline citation and attribution tag renderer for structured PlaybookContent statements.
 * Renders interactive [R#] jump pills and [Inference] / [Unverified] badges without raw HTML.
 */
function PlaybookCitedText({
  text,
  knownRefs,
  activeRef,
  onHoverRef,
  onSelectRef,
}: {
  text: string;
  knownRefs: ReadonlySet<string>;
  activeRef: string | null;
  onHoverRef: (ref: string | null) => void;
  onSelectRef: (ref: string) => void;
}) {
  const { t } = useRendererContext();
  const safeText = asText(text);
  const parts = useMemo(() => (safeText ? safeText.split(INLINE_TOKEN_RE) : []), [safeText]);
  if (!safeText) return null;

  return (
    <span className="qw-pb-cited-text">
      {parts.map((part, idx) => {
        if (!part) return null;

        if (INFERENCE_TOKEN_RE.test(part)) {
          return (
            <span
              key={idx}
              className="qw-pb-attr-pill qw-pb-attr-pill--inference"
              data-attribution="inference"
            >
              {t("workspace.playbooks.badgeInference")}
            </span>
          );
        }

        if (UNVERIFIED_TOKEN_RE.test(part)) {
          return (
            <span
              key={idx}
              className="qw-pb-attr-pill qw-pb-attr-pill--unverified"
              data-attribution="unverified"
            >
              {t("workspace.playbooks.badgeUnverified")}
            </span>
          );
        }

        const multiMatch = MULTI_REF_RE.exec(part);
        if (multiMatch?.[1]) {
          const refs = multiMatch[1].split(",").map((r) => r.trim().toUpperCase());
          return (
            <span key={idx} className="qw-pb-cite-group">
              {refs.map((refKey, rIdx) => {
                const isKnown = knownRefs.has(refKey);
                const isLit = activeRef === refKey;
                const label = `[${refKey}]`;
                if (!isKnown) {
                  return (
                    <span
                      key={`${refKey}-${rIdx}`}
                      className="qw-pb-cite-pill qw-pb-cite-pill--unresolved"
                      data-citation-ref={refKey}
                    >
                      {label}
                    </span>
                  );
                }
                return (
                  <a
                    key={`${refKey}-${rIdx}`}
                    href={`#${sourceDomId(refKey)}`}
                    className={joinClasses("qw-pb-cite-pill", isLit && "qw-pb-cite-pill--lit")}
                    data-citation-ref={refKey}
                    title={t("workspace.playbooks.citationJump", { ref: refKey })}
                    onMouseEnter={() => onHoverRef(refKey)}
                    onMouseLeave={() => onHoverRef(null)}
                    onFocus={() => onHoverRef(refKey)}
                    onBlur={() => onHoverRef(null)}
                    onClick={(event) => {
                      event.preventDefault();
                      onSelectRef(refKey);
                    }}
                  >
                    {label}
                  </a>
                );
              })}
            </span>
          );
        }

        const singleMatch = SINGLE_REF_RE.exec(part);
        if (singleMatch?.[1]) {
          const refKey = singleMatch[1].toUpperCase();
          const isKnown = knownRefs.has(refKey);
          const isLit = activeRef === refKey;
          if (!isKnown) {
            return (
              <span
                key={idx}
                className="qw-pb-cite-pill qw-pb-cite-pill--unresolved"
                data-citation-ref={refKey}
              >
                {part}
              </span>
            );
          }
          return (
            <a
              key={idx}
              href={`#${sourceDomId(refKey)}`}
              className={joinClasses("qw-pb-cite-pill", isLit && "qw-pb-cite-pill--lit")}
              data-citation-ref={refKey}
              title={t("workspace.playbooks.citationJump", { ref: refKey })}
              onMouseEnter={() => onHoverRef(refKey)}
              onMouseLeave={() => onHoverRef(null)}
              onFocus={() => onHoverRef(refKey)}
              onBlur={() => onHoverRef(null)}
              onClick={(event) => {
                      event.preventDefault();
                      onSelectRef(refKey);
                    }}
            >
              {part}
            </a>
          );
        }

        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </span>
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
  formatters,
}: {
  stats: PlaybookStatsData;
  statsScale: "ratio" | "percent";
  compact?: boolean;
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
    <div className={joinClasses("qw-pb-stats", compact && "qw-pb-stats--compact")}>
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
            <span className="qw-pb-stats-title">{t("workspace.playbooks.trajectoryHeading")}</span>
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

      {!compact ? (
        <p className="qw-pb-disclaimer">
          {t("workspace.playbooks.disclaimer", {
            period: periodLabel,
            denominator: denominatorText,
          })}
        </p>
      ) : null}
    </div>
  );
}

function PlaybookSourceCard({
  source,
  isActive,
  openDetailsSeq,
  onHoverRef,
  formatters,
}: {
  source: PlaybookSource;
  isActive: boolean;
  openDetailsSeq?: number;
  onHoverRef: (ref: string | null) => void;
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>;
}) {
  const { t, messages } = useRendererContext();
  const detailsRef = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    if (openDetailsSeq && detailsRef.current) {
      detailsRef.current.open = true;
    }
  }, [openDetailsSeq]);
  const rawRef = asTrimmedText(source?.ref);
  const refKey = rawRef ? rawRef.toUpperCase() : "REF";
  const title = asText(source?.title);
  const author = asTrimmedText(source?.author);
  const publisher = asTrimmedText(source?.publisher);
  const evidenceLevel = asTrimmedText(source?.evidence_level) || null;
  const dataSupport = isPlainRecord(source?.data_support) ? source.data_support : null;
  const supportType = asTrimmedText(dataSupport?.type) || null;
  const supportOrigin = asTrimmedText(dataSupport?.origin) || null;
  const supportSummary = asTrimmedText(dataSupport?.summary);
  const publishedAt = asTrimmedText(source?.published_at) || null;
  const dateNote = asTrimmedText(source?.date_note) || null;
  const verifiedAt = asTrimmedText(source?.verified_at) || null;
  const locator = asTrimmedText(source?.locator) || null;
  const excerpt = asTrimmedText(source?.excerpt) || null;
  const caveats = asTextList(source?.caveats);
  const skepticism = asTextList(source?.source_skepticism);
  const safeUrl = sanitizeRendererHref(typeof source?.url === "string" ? source.url : null, true);
  const observedEntries = isPlainRecord(source?.observed)
    ? Object.entries(source.observed).filter(
        ([k, v]) =>
          k !== "captured_at" &&
          (typeof v === "string" || typeof v === "number" || typeof v === "boolean") &&
          String(v).trim().length > 0,
      )
    : [];

  const metaItems: string[] = [];
  if (author) metaItems.push(author);
  if (publisher) metaItems.push(publisher);
  if (publishedAt) {
    metaItems.push(
      t("workspace.playbooks.sources.published", { date: formatters.formatDate(publishedAt) }),
    );
  } else if (dateNote) {
    metaItems.push(dateNote);
  }
  if (verifiedAt) {
    metaItems.push(
      t("workspace.playbooks.sources.verified", { date: formatters.formatDate(verifiedAt) }),
    );
  }

  return (
    <article
      id={rawRef ? sourceDomId(refKey) : undefined}
      className={joinClasses("qw-pb-source-card", isActive && "qw-pb-source-card--active")}
      data-source-ref={refKey}
      onMouseEnter={() => {
        if (rawRef) onHoverRef(refKey);
      }}
      onMouseLeave={() => onHoverRef(null)}
    >
      <div className="qw-pb-source-head">
        <div className="qw-pb-source-ident">
          <span className="qw-pb-source-ref">[{refKey}]</span>
          {safeUrl ? (
            <RendererLink href={safeUrl} external className="qw-pb-source-title qw-spec-link">
              <span>{title || safeUrl}</span>
              <ExternalLink size={12} aria-hidden="true" />
            </RendererLink>
          ) : (
            <span className="qw-pb-source-title">{title || refKey}</span>
          )}
        </div>
        {evidenceLevel || supportType || supportOrigin ? (
          <div className="qw-pb-source-badges">
            {evidenceLevel ? (
              <span className="qw-pb-evidence-badge" data-evidence-level={evidenceLevel}>
                {resolveEnumLabel(messages, t, "workspace.playbooks.evidenceLevel", evidenceLevel)}
              </span>
            ) : null}
            {supportType ? (
              <span className="qw-meta-chip">
                {resolveEnumLabel(messages, t, "workspace.playbooks.dataSupportType", supportType)}
              </span>
            ) : null}
            {supportOrigin ? (
              <span className="qw-meta-chip">
                {resolveEnumLabel(messages, t, "workspace.playbooks.dataOrigin", supportOrigin)}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {metaItems.length > 0 ? (
        <div className="qw-pb-source-meta">
          {metaItems.map((entry, idx) => (
            <Fragment key={`${idx}-${entry}`}>
              {idx > 0 ? (
                <span className="qw-pb-dot-sep" aria-hidden="true">
                  /
                </span>
              ) : null}
              <span>{entry}</span>
            </Fragment>
          ))}
        </div>
      ) : null}

      {locator ? (
        <div className="qw-pb-source-locator">
          <strong>{t("workspace.playbooks.sources.locator")}:</strong> {locator}
        </div>
      ) : null}

      {supportSummary ? (
        <p className="qw-pb-source-support">
          <strong>{t("workspace.playbooks.sources.dataSupport")}:</strong> {supportSummary}
        </p>
      ) : null}

      {observedEntries.length > 0 ? (
        <div className="qw-pb-source-observed">
          {observedEntries.map(([metric, val]) => (
            <span key={metric} className="qw-meta-chip">
              {metric.replace(/_/g, " ")}: {String(val)}
            </span>
          ))}
        </div>
      ) : null}

      {excerpt || caveats.length > 0 || skepticism.length > 0 ? (
        <details ref={detailsRef} className="qw-pb-source-more">
          <summary className="qw-pb-source-more-summary">
            {t("workspace.playbooks.sourceDetailsToggle")}
          </summary>
          <div className="qw-pb-source-more-body">
            {excerpt ? (
              <blockquote className="qw-pb-source-excerpt">
                <span className="qw-pb-source-excerpt-label">
                  {t("workspace.playbooks.sources.excerpt")}
                </span>
                <p>{excerpt}</p>
              </blockquote>
            ) : null}

            {caveats.length > 0 || skepticism.length > 0 ? (
              <div className="qw-pb-source-notes-grid">
                {caveats.length > 0 ? (
                  <div className="qw-pb-source-note-col">
                    <span className="qw-pb-mini-label">
                      {t("workspace.playbooks.sources.caveats")}
                    </span>
                    <ul className="qw-pb-bullets qw-pb-bullets--compact">
                      {caveats.map((item, i) => (
                        <li key={`${i}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {skepticism.length > 0 ? (
                  <div className="qw-pb-source-note-col">
                    <span className="qw-pb-mini-label">
                      {t("workspace.playbooks.sources.skepticism")}
                    </span>
                    <ul className="qw-pb-bullets qw-pb-bullets--compact">
                      {skepticism.map((item, i) => (
                        <li key={`${i}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </details>
      ) : null}
    </article>
  );
}

function PlaybookSiteVerificationCard({
  item,
  siteHref,
  formatters,
}: {
  item: PlaybookSiteVerification;
  siteHref?: (host: string) => string | null | undefined;
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>;
}) {
  const { t, messages } = useRendererContext();
  const host = asTrimmedText(item?.host);
  const alignment = (asTrimmedText(item?.alignment) || "insufficient_data") as PlaybookSiteVerification["alignment"];
  const tone = alignmentTone(alignment);
  const dataSources = asTextList(item?.data_sources);
  const observedSummary = asTrimmedText(item?.observed_summary);
  const verifiedAt = asTrimmedText(item?.verified_at) || null;
  const note = asTrimmedText(item?.note) || null;
  const rawHref = host && siteHref ? siteHref(host) : null;
  const safeHref = sanitizeRendererHref(rawHref, false);

  return (
    <article className="qw-pb-verify-card" data-alignment={alignment} data-tone={tone}>
      <div className="qw-pb-verify-head">
        <div className="qw-pb-example-ident">
          <WorkspaceSiteBadge host={host} size="sm" />
          {safeHref ? (
            <RendererLink href={safeHref} className="qw-pb-example-host qw-spec-link">
              {host}
            </RendererLink>
          ) : (
            <span className="qw-pb-example-host">{host}</span>
          )}
        </div>
        <div className="qw-pb-example-badges">
          <span className={`qw-pb-tone-badge qw-pb-tone-badge--${tone}`}>
            {resolveEnumLabel(messages, t, "workspace.playbooks.alignment", alignment)}
          </span>
          {verifiedAt ? <span className="qw-meta-period">{formatters.formatDate(verifiedAt)}</span> : null}
        </div>
      </div>

      {dataSources.length > 0 ? (
        <div className="qw-pb-tags qw-pb-tags--tight">
          {dataSources.map((src, idx) => (
            <span key={`${src}-${idx}`} className="qw-pb-tag">
              {resolveEnumLabel(messages, t, "workspace.playbooks.verificationSource", src)}
            </span>
          ))}
        </div>
      ) : null}

      {observedSummary ? <p className="qw-pb-verify-summary">{observedSummary}</p> : null}
      {note ? <p className="qw-pb-verify-note">{note}</p> : null}
    </article>
  );
}

function PlaybookDetectionPanel({ detection }: { detection: PlaybookDetection }) {
  const { t, messages } = useRendererContext();
  if (!isPlainRecord(detection)) return null;
  const observability = asTrimmedText(detection.observability) || "low";
  const reason = asTrimmedText(detection.observability_reason);
  const signals = asTextList(detection.signals);
  const falsePositives = asTextList(detection.false_positives);
  const falseNegatives = asTextList(detection.false_negatives);

  return (
    <div className="qw-pb-subsection" data-subsection="detection">
      <div className="qw-pb-subhead-row">
        <h3 className="qw-pb-subhead">{t("workspace.playbooks.detectionHeading")}</h3>
        <span className="qw-meta-chip" data-observability={observability}>
          {`${t("workspace.playbooks.detection.observability")}: ${resolveEnumLabel(messages, t, "workspace.playbooks.observability", observability)}`}
        </span>
      </div>
      {reason ? <p className="qw-pb-subcopy">{reason}</p> : null}
      {signals.length > 0 || falsePositives.length > 0 || falseNegatives.length > 0 ? (
        <div className="qw-pb-detection-grid">
          {signals.length > 0 ? (
            <div className="qw-pb-subbox">
              <span className="qw-pb-mini-label">{t("workspace.playbooks.detection.signals")}</span>
              <ul className="qw-pb-bullets qw-pb-bullets--compact">
                {signals.map((sig, i) => (
                  <li key={`${i}-${sig}`}>{sig}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {falsePositives.length > 0 ? (
            <div className="qw-pb-subbox">
              <span className="qw-pb-mini-label">
                {t("workspace.playbooks.detection.falsePositives")}
              </span>
              <ul className="qw-pb-bullets qw-pb-bullets--compact">
                {falsePositives.map((fp, i) => (
                  <li key={`${i}-${fp}`}>{fp}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {falseNegatives.length > 0 ? (
            <div className="qw-pb-subbox">
              <span className="qw-pb-mini-label">
                {t("workspace.playbooks.detection.falseNegatives")}
              </span>
              <ul className="qw-pb-bullets qw-pb-bullets--compact">
                {falseNegatives.map((fn, i) => (
                  <li key={`${i}-${fn}`}>{fn}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PlaybookConflictPanel({
  conflicts,
  knownRefs,
  activeRef,
  onHoverRef,
  onSelectRef,
}: {
  conflicts: readonly PlaybookConflict[];
  knownRefs: ReadonlySet<string>;
  activeRef: string | null;
  onHoverRef: (ref: string | null) => void;
  onSelectRef: (ref: string) => void;
}) {
  const { t } = useRendererContext();
  const conflictList = Array.isArray(conflicts) ? conflicts : [];
  if (conflictList.length === 0) return null;

  return (
    <section
      className="qw-pb-banner qw-pb-banner--contested"
      data-section-kind="conflicts"
      aria-label={t("workspace.playbooks.conflictsHeading")}
    >
      <div className="qw-pb-banner-head">
        <AlertTriangle size={15} aria-hidden="true" />
        <h2 className="qw-pb-banner-title">{t("workspace.playbooks.conflictsHeading")}</h2>
      </div>
      <div className="qw-pb-conflicts-list">
        {conflictList.map((conflict, idx) => (
          <div key={idx} className="qw-pb-conflict-card">
            <div className="qw-pb-conflict-sides">
              <div className="qw-pb-conflict-side" data-conflict-side="a">
                <span className="qw-pb-mini-label">{t("workspace.playbooks.conflictSideA")}</span>
                <p className="qw-pb-conflict-text">
                  <PlaybookCitedText
                    text={typeof conflict?.side_a === "string" ? conflict.side_a : ""}
                    knownRefs={knownRefs}
                    activeRef={activeRef}
                    onHoverRef={onHoverRef}
                    onSelectRef={onSelectRef}
                  />
                </p>
              </div>
              <div className="qw-pb-conflict-side" data-conflict-side="b">
                <span className="qw-pb-mini-label">{t("workspace.playbooks.conflictSideB")}</span>
                <p className="qw-pb-conflict-text">
                  <PlaybookCitedText
                    text={typeof conflict?.side_b === "string" ? conflict.side_b : ""}
                    knownRefs={knownRefs}
                    activeRef={activeRef}
                    onHoverRef={onHoverRef}
                    onSelectRef={onSelectRef}
                  />
                </p>
              </div>
            </div>
            <div className="qw-pb-conflict-question">
              <span className="qw-pb-mini-label">
                {t("workspace.playbooks.conflictOpenQuestion")}:
              </span>{" "}
              <PlaybookCitedText
                text={typeof conflict?.open_question === "string" ? conflict.open_question : ""}
                knownRefs={knownRefs}
                activeRef={activeRef}
                onHoverRef={onHoverRef}
                onSelectRef={onSelectRef}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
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
  formatters: formatterOverrides,
  className,
}: PlaybookCardViewProps) {
  const { t, messages } = useRendererContext();
  const formatters = useMergedWorkspaceFormatters(formatterOverrides);
  const [hoveredRef, setHoveredRef] = useState<string | null>(null);
  const [citationJump, setCitationJump] = useState<{ ref: string; seq: number } | null>(null);
  const [evidenceTab, setEvidenceTab] = useState<"sources" | "verifications" | "claims" | "more">(
    "sources",
  );
  const evidenceTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const currentPlaybookId = playbook?.id ?? null;

  useEffect(() => {
    setHoveredRef(null);
    setCitationJump(null);
    setEvidenceTab("sources");
  }, [currentPlaybookId]);

  const selectedRef = citationJump?.ref ?? null;
  const activeSourceRef = hoveredRef ?? selectedRef;
  const content: PlaybookContent | null = detail?.content ?? null;

  const knownSourceRefs = useMemo(() => {
    const refs = new Set<string>();
    if (content && Array.isArray(content.sources)) {
      for (const src of content.sources) {
        if (typeof src?.ref === "string" && src.ref.trim()) {
          refs.add(src.ref.trim().toUpperCase());
        }
      }
    }
    return refs;
  }, [content]);

  const handleSelectCitation = (refKey: string) => {
    setCitationJump((prev) => ({ ref: refKey, seq: (prev?.seq ?? 0) + 1 }));
    setEvidenceTab("sources");
  };

  useEffect(() => {
    if (!citationJump || evidenceTab !== "sources") return;
    if (typeof document === "undefined") return;
    document
      .getElementById(sourceDomId(citationJump.ref))
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [citationJump, evidenceTab]);

  const resolvedMode: "list" | "detail" = mode ?? (playbook ? "detail" : "list");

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

  // Detail mode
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

  const stats = playbook.latestStats ?? null;
  const sourceKey =
    playbook.source === "local"
      ? "workspace.playbooks.sourceLocal"
      : "workspace.playbooks.sourceOfficial";

  const resolvedPrimaryPhase = playbook.primaryPhase ?? content?.primary_phase ?? null;
  const resolvedSecondaryPhases =
    playbook.secondaryPhases && playbook.secondaryPhases.length > 0
      ? playbook.secondaryPhases
      : content?.secondary_phases ?? [];
  const resolvedCategories =
    playbook.categories && playbook.categories.length > 0
      ? playbook.categories
      : content?.categories ?? [];
  const resolvedEvidenceLevel = playbook.evidenceLevel ?? content?.evidence_level ?? null;
  const resolvedKnowledgeStatus = playbook.knowledgeStatus ?? content?.knowledge_status ?? null;
  const resolvedEntryKind = playbook.entryKind ?? content?.entry_kind ?? null;

  const appliesToBadges = formatAppliesToBadges(detail?.appliesTo);

  const allExamples = detail?.examples ?? [];
  const positiveExamples = allExamples.filter(
    (ex) => ex.role === "benchmark" || ex.role === "hosted_teardown",
  );
  const cautionaryExamples = allExamples.filter(
    (ex) => ex.role === "crash" || ex.role === "recovery",
  );

  const renderExampleCard = (example: PlaybookExampleData, idx: number) => {
    const details = detailSummaryEntries(example.detail);
    const refs = example.evidenceRefs ?? [];
    const evKeys = new Set(refs.map((ev, i) => normalizeEvidenceKey(ev, i).toLowerCase()));
    const periodLabel = formatters.formatMonth(example.period);
    const safeExampleHref = sanitizeRendererHref(example.href, false);

    return (
      <article
        key={`${example.host}-${example.period}-${example.role}-${idx}`}
        className={joinClasses("qw-pb-example", onInspect && "qw-pb-example--interactive")}
        data-role-tone={roleTone(example.role)}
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
        <div className="qw-pb-example-head">
          <div className="qw-pb-example-ident">
            <WorkspaceSiteBadge host={example.host} size="sm" />
            {safeExampleHref ? (
              <RendererLink
                href={safeExampleHref}
                className="qw-pb-example-host qw-spec-link"
                onClick={(event) => event.stopPropagation()}
              >
                {example.host}
              </RendererLink>
            ) : (
              <span className="qw-pb-example-host">{example.host}</span>
            )}
          </div>
          <div className="qw-pb-example-badges">
            <span className={`qw-role-badge qw-role-badge--${roleTone(example.role)}`}>
              {t(`workspace.playbooks.role.${example.role}`)}
            </span>
            <span className="qw-meta-period">{periodLabel}</span>
          </div>
        </div>

        {example.summary ? (
          <p className="qw-pb-example-summary">
            <EvidenceHighlightedText
              text={example.summary}
              highlightedRef={hoveredRef}
              itemEvidenceKeys={evKeys}
            />
          </p>
        ) : null}

        {details.length > 0 ? (
          <dl className="qw-pb-example-detail">
            {details.map(([label, val]) => (
              <div key={label} className="qw-pb-example-kv">
                <dt>{label}</dt>
                <dd>{val}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {refs.length > 0 ? (
          <div className="qw-spec-row-foot">
            <EvidenceChipList
              evidence={refs}
              contextId={`${playbook.slug}:${example.host}`}
              highlightedRef={hoveredRef}
              onHoverRef={setHoveredRef}
              onInspect={onInspect}
            />
          </div>
        ) : null}
      </article>
    );
  };

  const renderExamplesSection = () => (
    <section
      id="pb-sec-examples"
      className="qw-pb-doc-section"
      data-section-kind="examples"
    >
      <div className="qw-pb-doc-sec-head">
        <h2 className="qw-pb-doc-sec-title">{t("workspace.playbooks.examplesHeading")}</h2>
      </div>
      <div className="qw-pb-doc-sec-body">
        {allExamples.length === 0 ? (
          <p className="qw-spec-empty">{t("workspace.playbooks.examplesEmpty")}</p>
        ) : (
          <div className="qw-pb-examples-split">
            <div className="qw-pb-examples-col" data-examples-column="benchmarks">
              <h3 className="qw-pb-examples-col-title">
                {t("workspace.playbooks.benchmarksColumn")}
              </h3>
              {positiveExamples.length === 0 ? (
                <p className="qw-spec-empty">{t("workspace.playbooks.columnEmpty")}</p>
              ) : (
                <div className="qw-pb-examples-stack">
                  {positiveExamples.map((ex, idx) => renderExampleCard(ex, idx))}
                </div>
              )}
            </div>

            <div className="qw-pb-examples-col" data-examples-column="crashes">
              <h3 className="qw-pb-examples-col-title">
                {t("workspace.playbooks.crashesColumn")}
              </h3>
              {cautionaryExamples.length === 0 ? (
                <p className="qw-spec-empty">{t("workspace.playbooks.columnEmpty")}</p>
              ) : (
                <div className="qw-pb-examples-stack">
                  {cautionaryExamples.map((ex, idx) => renderExampleCard(ex, idx))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );

  const safeBackHref = sanitizeRendererHref(backHref, false);
  const superseded = isPlainRecord(content?.superseded) ? content.superseded : null;
  const supersededAt = asTrimmedText(superseded?.at);
  const supersededReason = asTrimmedText(superseded?.reason);
  const supersededBy = asTrimmedText(superseded?.by);
  const supersededByHref =
    supersededBy && relatedHref ? sanitizeRendererHref(relatedHref(supersededBy), false) : null;

  const mechanismItems = asTextList(content?.mechanism);
  const execInputs = asTextList(content?.execution?.inputs);
  const execSteps = Array.isArray(content?.execution?.steps)
    ? content.execution.steps.filter((step) => isPlainRecord(step))
    : [];
  const execChecks = Array.isArray(content?.execution?.checks)
    ? content.execution.checks.filter((chk) => isPlainRecord(chk))
    : [];
  const rcCost = asTextList(content?.reality_check?.cost_and_effort);
  const rcPrereqs = asTextList(content?.reality_check?.prerequisites_and_tailwinds);
  const rcPitfalls = asTextList(content?.reality_check?.pitfalls_and_bias);
  const ftExperiment = asTextList(content?.first_test?.experiment);
  const ftPassSignal = asTextList(content?.first_test?.pass_signal);
  const ftKillCriteria = asTextList(content?.first_test?.kill_criteria);
  const sourcesList = Array.isArray(content?.sources)
    ? content.sources.filter((src) => isPlainRecord(src))
    : [];
  const siteVerifications = Array.isArray(content?.site_verifications)
    ? content.site_verifications.filter((sv) => isPlainRecord(sv))
    : [];
  const claimsChecked = Array.isArray(content?.claims_checked)
    ? content.claims_checked.filter((cc) => isPlainRecord(cc))
    : [];
  const conflictsList = Array.isArray(content?.conflicts)
    ? content.conflicts.filter((c) => isPlainRecord(c))
    : [];
  const relatedList = Array.isArray(content?.related)
    ? content.related.filter((rel) => isPlainRecord(rel))
    : [];
  const historyList = Array.isArray(content?.history)
    ? content.history.filter((entry) => isPlainRecord(entry))
    : [];
  const notesText = asTrimmedText(content?.notes);

  const hasExecutionBlock = Boolean(
    content && (execInputs.length > 0 || execSteps.length > 0 || execChecks.length > 0),
  );
  const hasRealityCheckBlock = Boolean(
    content && (rcCost.length > 0 || rcPrereqs.length > 0 || rcPitfalls.length > 0),
  );
  const hasFirstTestBlock = Boolean(
    content && (ftExperiment.length > 0 || ftPassSignal.length > 0 || ftKillCriteria.length > 0),
  );
  const hasDetection = Boolean(content && isPlainRecord(content.detection));
  const hasMoreEvidence = Boolean(
    hasDetection || relatedList.length > 0 || notesText || historyList.length > 0,
  );
  const moreEvidenceCount =
    (hasDetection ? 1 : 0) + relatedList.length + (notesText ? 1 : 0) + historyList.length;

  const evidenceTabs: Array<{
    id: "sources" | "verifications" | "claims" | "more";
    label: string;
    count: number;
  }> = [
    { id: "sources", label: t("workspace.playbooks.tabSources"), count: sourcesList.length },
  ];
  if (siteVerifications.length > 0) {
    evidenceTabs.push({
      id: "verifications",
      label: t("workspace.playbooks.tabVerifications"),
      count: siteVerifications.length,
    });
  }
  if (claimsChecked.length > 0) {
    evidenceTabs.push({
      id: "claims",
      label: t("workspace.playbooks.tabClaims"),
      count: claimsChecked.length,
    });
  }
  if (hasMoreEvidence) {
    evidenceTabs.push({
      id: "more",
      label: t("workspace.playbooks.tabMore"),
      count: moreEvidenceCount,
    });
  }

  const effectiveEvidenceTab: "sources" | "verifications" | "claims" | "more" = evidenceTabs.some(
    (tab) => tab.id === evidenceTab,
  )
    ? evidenceTab
    : sourcesList.length === 0 && evidenceTabs.length > 1
      ? evidenceTabs[1]!.id
      : "sources";

  const safePrimaryPhase = asTrimmedText(resolvedPrimaryPhase);
  const safeSecondaryPhases = asTextList(resolvedSecondaryPhases);
  const safeCategories = asTextList(resolvedCategories);
  const safeEvidenceLevel = asTrimmedText(resolvedEvidenceLevel);
  const safeKnowledgeStatus = asTrimmedText(resolvedKnowledgeStatus);
  const safeEntryKind = asTrimmedText(resolvedEntryKind);

  const primaryPhaseLabel = safePrimaryPhase
    ? resolveEnumLabel(messages, t, "workspace.playbooks.phase", safePrimaryPhase)
    : "";
  const categoryLabels = safeCategories.map((cat) => ({
    key: cat,
    label: resolveEnumLabel(messages, t, "workspace.playbooks.category", cat),
  }));
  const evidenceLabel = safeEvidenceLevel
    ? resolveEnumLabel(messages, t, "workspace.playbooks.evidenceLevel", safeEvidenceLevel)
    : "";
  const statusLabel = safeKnowledgeStatus
    ? resolveEnumLabel(messages, t, "workspace.playbooks.knowledgeStatus", safeKnowledgeStatus)
    : "";
  const entryKindLabel = safeEntryKind
    ? resolveEnumLabel(messages, t, "workspace.playbooks.entryKind", safeEntryKind)
    : "";

  const headerMetaParts: Array<{ key: string; text: string; dataAttr?: Record<string, string> }> = [];
  if (primaryPhaseLabel) {
    headerMetaParts.push({
      key: "phase",
      text: primaryPhaseLabel,
      dataAttr: { "data-phase": safePrimaryPhase },
    });
  }
  if (categoryLabels[0]) {
    headerMetaParts.push({
      key: "cat",
      text: categoryLabels[0].label,
      dataAttr: { "data-category": categoryLabels[0].key },
    });
  }
  if (evidenceLabel) {
    headerMetaParts.push({
      key: "evidence",
      text: evidenceLabel,
      dataAttr: { "data-evidence-level": safeEvidenceLevel },
    });
  }
  headerMetaParts.push({
    key: "source",
    text: t(sourceKey),
    dataAttr: { "data-layer": playbook.source === "local" ? "local" : "official" },
  });
  if (typeof playbook.version === "number") {
    headerMetaParts.push({
      key: "version",
      text: t("workspace.playbooks.version", { version: playbook.version }),
    });
  }
  if (stats) {
    headerMetaParts.push({
      key: "period",
      text: t("workspace.playbooks.asOf", { period: formatters.formatMonth(stats.period) }),
    });
  }

  const tocItems: Array<{ id: string; num?: string; label: string }> = [];
  if (stats) {
    tocItems.push({ id: "pb-sec-stats", label: t("workspace.playbooks.statsHeading") });
  }
  if (content) {
    if (mechanismItems.length > 0) {
      tocItems.push({
        id: "pb-sec-mechanism",
        num: "01",
        label: t("workspace.playbooks.blocks.mechanism"),
      });
    }
    if (hasExecutionBlock) {
      tocItems.push({
        id: "pb-sec-execution",
        num: "02",
        label: t("workspace.playbooks.blocks.execution"),
      });
    }
    if (hasRealityCheckBlock) {
      tocItems.push({
        id: "pb-sec-reality",
        num: "03",
        label: t("workspace.playbooks.blocks.realityCheck"),
      });
    }
    if (hasFirstTestBlock) {
      tocItems.push({
        id: "pb-sec-first-test",
        num: "04",
        label: t("workspace.playbooks.blocks.firstTest"),
      });
    }
    tocItems.push({
      id: "pb-sec-evidence",
      num: "05",
      label: t("workspace.playbooks.blocks.sources"),
    });
  }
  if (allExamples.length > 0) {
    tocItems.push({ id: "pb-sec-examples", label: t("workspace.playbooks.examplesHeading") });
  }

  const hasSidebarProperties = Boolean(
    primaryPhaseLabel ||
      categoryLabels.length > 0 ||
      evidenceLabel ||
      statusLabel ||
      entryKindLabel ||
      appliesToBadges.length > 0 ||
      (playbook.tags && playbook.tags.length > 0),
  );
  const showAside = Boolean(tocItems.length > 0 || hasSidebarProperties || sidebarExtraSlot);

  return (
    <div className={joinClasses("qw-ui qw-playbook qw-playbook--detail", className)}>
      {safeBackHref ? (
        <div className="qw-pb-back-wrap">
          <RendererLink href={safeBackHref} className="qw-pb-back-link">
            <ArrowLeft size={14} aria-hidden="true" />
            <span>{backLabel || t("workspace.playbooks.back")}</span>
          </RendererLink>
        </div>
      ) : null}

      <header className="qw-pb-detail-head">
        <div className="qw-pb-detail-head-top">
          <div className="qw-pb-detail-ident">
            {playbook.isSample ||
            (safeKnowledgeStatus && safeKnowledgeStatus !== "active") ? (
              <div className="qw-pb-eyebrow-row">
                {playbook.isSample ? (
                  <span className="qw-pb-sample-badge" data-sample="true">
                    {t("workspace.playbooks.freeSample")}
                  </span>
                ) : null}
                {safeKnowledgeStatus && safeKnowledgeStatus !== "active" ? (
                  <span
                    className="qw-pb-status-badge"
                    data-knowledge-status={safeKnowledgeStatus}
                  >
                    {statusLabel}
                  </span>
                ) : null}
              </div>
            ) : null}

            <h1 className="qw-pb-detail-title">{playbook.title}</h1>

            {playbook.summary ? (
              <p className="qw-pb-detail-summary">{playbook.summary}</p>
            ) : null}

            <div className="qw-pb-meta-line">
              {headerMetaParts.map((part, idx) => (
                <Fragment key={part.key}>
                  {idx > 0 ? (
                    <span className="qw-pb-meta-sep" aria-hidden="true">
                      ·
                    </span>
                  ) : null}
                  <span className="qw-pb-meta-item" {...(part.dataAttr ?? {})}>
                    {part.text}
                  </span>
                </Fragment>
              ))}
            </div>
          </div>

          {headerActionsSlot || statusSelectorSlot || actionBridgeSlot ? (
            <div className="qw-pb-detail-actions">
              {headerActionsSlot ? (
                <div className="qw-pb-header-actions-slot">{headerActionsSlot}</div>
              ) : null}
              {statusSelectorSlot ? (
                <div className="qw-status-selector-slot">{statusSelectorSlot}</div>
              ) : null}
              {actionBridgeSlot ? (
                <div className="qw-action-bridge-slot">{actionBridgeSlot}</div>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <div className={joinClasses("qw-pb-detail-layout", !showAside && "qw-pb-detail-layout--single")}>
        <div className="qw-pb-detail-main">
          {resolvedKnowledgeStatus === "superseded" ? (
            <div
              className="qw-pb-banner qw-pb-banner--superseded"
              role="status"
              data-banner-kind="superseded"
            >
              <div className="qw-pb-banner-head">
                <ShieldAlert size={16} aria-hidden="true" />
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
                    knownRefs={knownSourceRefs}
                    activeRef={activeSourceRef}
                    onHoverRef={setHoveredRef}
                    onSelectRef={handleSelectCitation}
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
          ) : null}

          {projectFitSlot ? (
            <div className="qw-pb-project-fit-slot" data-slot="project-fit">
              {projectFitSlot}
            </div>
          ) : null}

          {content && conflictsList.length > 0 ? (
            <PlaybookConflictPanel
              conflicts={conflictsList}
              knownRefs={knownSourceRefs}
              activeRef={activeSourceRef}
              onHoverRef={setHoveredRef}
              onSelectRef={handleSelectCitation}
            />
          ) : null}

          {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}

          {stats ? (
            <section
              id="pb-sec-stats"
              className="qw-pb-doc-section"
              data-section-kind="cohort-stats"
            >
              <div className="qw-pb-doc-sec-head">
                <h2 className="qw-pb-doc-sec-title">{t("workspace.playbooks.statsHeading")}</h2>
              </div>
              <div className="qw-pb-doc-sec-body">
                <PlaybookStatsPanel
                  stats={stats}
                  statsScale={statsScale}
                  formatters={formatters}
                />
              </div>
            </section>
          ) : null}

          {content ? (
            <>
              {/* Block 1: Mechanism */}
              {mechanismItems.length > 0 ? (
                <section
                  id="pb-sec-mechanism"
                  className="qw-pb-doc-section"
                  data-block="1"
                  data-section-kind="mechanism"
                >
                  <div className="qw-pb-doc-sec-head">
                    <span className="qw-pb-block-num" aria-hidden="true">01</span>
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.blocks.mechanism")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body">
                    <ul className="qw-pb-bullets qw-pb-bullets--prominent">
                      {mechanismItems.map((item, idx) => (
                        <li key={`${idx}-${String(item).slice(0, 24)}`}>
                          <PlaybookCitedText
                            text={typeof item === "string" ? item : String(item ?? "")}
                            knownRefs={knownSourceRefs}
                            activeRef={activeSourceRef}
                            onHoverRef={setHoveredRef}
                            onSelectRef={handleSelectCitation}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              ) : null}

              {/* Block 2: Execution & Checks */}
              {hasExecutionBlock ? (
                <section
                  id="pb-sec-execution"
                  className="qw-pb-doc-section"
                  data-block="2"
                  data-section-kind="execution"
                >
                  <div className="qw-pb-doc-sec-head">
                    <span className="qw-pb-block-num" aria-hidden="true">02</span>
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.blocks.execution")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body qw-pb-block-stack">
                    {execInputs.length > 0 ? (
                      <div className="qw-pb-inputs-strip" data-subsection="inputs">
                        <h3 className="qw-pb-subhead">
                          {t("workspace.playbooks.execution.inputs")}
                        </h3>
                        <ul className="qw-pb-bullets">
                          {execInputs.map((inp, idx) => (
                            <li key={`${idx}-${String(inp).slice(0, 24)}`}>
                              <PlaybookCitedText
                                text={typeof inp === "string" ? inp : String(inp ?? "")}
                                knownRefs={knownSourceRefs}
                                activeRef={activeSourceRef}
                                onHoverRef={setHoveredRef}
                                onSelectRef={handleSelectCitation}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {execSteps.length > 0 ? (
                      <div className="qw-pb-subsection" data-subsection="steps">
                        <h3 className="qw-pb-subhead">
                          {t("workspace.playbooks.execution.steps")}
                        </h3>
                        <ol className="qw-pb-steps">
                          {execSteps.map((step, idx) => {
                            const stepTitle = asTrimmedText(step?.title);
                            const stepDetail = asText(step?.detail);
                            return (
                              <li key={`${idx}-${stepTitle || idx}`} className="qw-pb-step">
                                <span className="qw-pb-step-badge" aria-hidden="true">
                                  {idx + 1}
                                </span>
                                <div className="qw-pb-step-content">
                                  <h4 className="qw-pb-step-title">{stepTitle}</h4>
                                  <p className="qw-pb-step-detail">
                                    <PlaybookCitedText
                                      text={stepDetail}
                                      knownRefs={knownSourceRefs}
                                      activeRef={activeSourceRef}
                                      onHoverRef={setHoveredRef}
                                      onSelectRef={handleSelectCitation}
                                    />
                                  </p>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    ) : null}

                    {execChecks.length > 0 ? (
                      <div className="qw-pb-subsection" data-subsection="checks">
                        <h3 className="qw-pb-subhead">
                          {t("workspace.playbooks.execution.checks")}
                        </h3>
                        <div className="qw-pb-check-table-wrap">
                          <table className="qw-pb-check-table">
                            <thead>
                              <tr>
                                <th scope="col">{t("workspace.playbooks.execution.checkWhat")}</th>
                                <th scope="col">{t("workspace.playbooks.execution.howToCheck")}</th>
                                <th scope="col">{t("workspace.playbooks.checkCriteriaCol")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {execChecks.map((check, idx) => {
                                const checkWhat = asTrimmedText(check?.what);
                                const howToCheck = asTextList(check?.how_to_check);
                                const passCriteria = asTextList(check?.pass_criteria);
                                const onFail = asTextList(check?.on_fail);
                                return (
                                  <tr key={`${idx}-${checkWhat || idx}`}>
                                    <td className="qw-pb-check-cell-what">
                                      <PlaybookCitedText
                                        text={checkWhat}
                                        knownRefs={knownSourceRefs}
                                        activeRef={activeSourceRef}
                                        onHoverRef={setHoveredRef}
                                        onSelectRef={handleSelectCitation}
                                      />
                                    </td>
                                    <td className="qw-pb-check-cell-how">
                                      {howToCheck.length > 0 ? (
                                        <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                          {howToCheck.map((line, i) => (
                                            <li key={`${i}-${String(line).slice(0, 20)}`}>
                                              <PlaybookCitedText
                                                text={typeof line === "string" ? line : String(line ?? "")}
                                                knownRefs={knownSourceRefs}
                                                activeRef={activeSourceRef}
                                                onHoverRef={setHoveredRef}
                                                onSelectRef={handleSelectCitation}
                                              />
                                            </li>
                                          ))}
                                        </ul>
                                      ) : null}
                                    </td>
                                    <td className="qw-pb-check-cell-criteria">
                                      {passCriteria.length > 0 ? (
                                        <div className="qw-pb-criteria-group qw-pb-criteria-group--pass">
                                          <span className="qw-pb-criteria-label">
                                            {t("workspace.playbooks.execution.passCriteria")}
                                          </span>
                                          <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                            {passCriteria.map((line, i) => (
                                              <li key={`${i}-${String(line).slice(0, 20)}`}>
                                                <PlaybookCitedText
                                                  text={typeof line === "string" ? line : String(line ?? "")}
                                                  knownRefs={knownSourceRefs}
                                                  activeRef={activeSourceRef}
                                                  onHoverRef={setHoveredRef}
                                                  onSelectRef={handleSelectCitation}
                                                />
                                              </li>
                                            ))}
                                          </ul>
                                        </div>
                                      ) : null}
                                      {onFail.length > 0 ? (
                                        <div className="qw-pb-criteria-group qw-pb-criteria-group--fail">
                                          <span className="qw-pb-criteria-label">
                                            {t("workspace.playbooks.execution.onFail")}
                                          </span>
                                          <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                            {onFail.map((line, i) => (
                                              <li key={`${i}-${String(line).slice(0, 20)}`}>
                                                <PlaybookCitedText
                                                  text={typeof line === "string" ? line : String(line ?? "")}
                                                  knownRefs={knownSourceRefs}
                                                  activeRef={activeSourceRef}
                                                  onHoverRef={setHoveredRef}
                                                  onSelectRef={handleSelectCitation}
                                                />
                                              </li>
                                            ))}
                                          </ul>
                                        </div>
                                      ) : null}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {/* Block 3: Reality Check (stacked clean vertical groups, no 3-column squeeze) */}
              {hasRealityCheckBlock ? (
                <section
                  id="pb-sec-reality"
                  className="qw-pb-doc-section"
                  data-block="3"
                  data-section-kind="reality-check"
                >
                  <div className="qw-pb-doc-sec-head">
                    <span className="qw-pb-block-num" aria-hidden="true">03</span>
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.blocks.realityCheck")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body qw-pb-reality-stack">
                    {rcCost.length > 0 ? (
                      <div className="qw-pb-reality-group" data-reality-group="cost">
                        <h3 className="qw-pb-subhead">
                          {t("workspace.playbooks.realityCheck.costAndEffort")}
                        </h3>
                        <ul className="qw-pb-bullets">
                          {rcCost.map((item, idx) => (
                            <li key={`${idx}-${String(item).slice(0, 24)}`}>
                              <PlaybookCitedText
                                text={typeof item === "string" ? item : String(item ?? "")}
                                knownRefs={knownSourceRefs}
                                activeRef={activeSourceRef}
                                onHoverRef={setHoveredRef}
                                onSelectRef={handleSelectCitation}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {rcPrereqs.length > 0 ? (
                      <div className="qw-pb-reality-group" data-reality-group="prerequisites">
                        <h3 className="qw-pb-subhead">
                          {t("workspace.playbooks.realityCheck.prerequisitesAndTailwinds")}
                        </h3>
                        <ul className="qw-pb-bullets">
                          {rcPrereqs.map((item, idx) => (
                            <li key={`${idx}-${String(item).slice(0, 24)}`}>
                              <PlaybookCitedText
                                text={typeof item === "string" ? item : String(item ?? "")}
                                knownRefs={knownSourceRefs}
                                activeRef={activeSourceRef}
                                onHoverRef={setHoveredRef}
                                onSelectRef={handleSelectCitation}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {rcPitfalls.length > 0 ? (
                      <div
                        className="qw-pb-reality-group qw-pb-reality-group--caution"
                        data-reality-group="pitfalls"
                      >
                        <h3 className="qw-pb-subhead">
                          {t("workspace.playbooks.realityCheck.pitfallsAndBias")}
                        </h3>
                        <ul className="qw-pb-bullets">
                          {rcPitfalls.map((item, idx) => (
                            <li key={`${idx}-${String(item).slice(0, 24)}`}>
                              <PlaybookCitedText
                                text={typeof item === "string" ? item : String(item ?? "")}
                                knownRefs={knownSourceRefs}
                                activeRef={activeSourceRef}
                                onHoverRef={setHoveredRef}
                                onSelectRef={handleSelectCitation}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {/* Block 4: First Test & Kill Criteria (single highlighted experiment card) */}
              {hasFirstTestBlock ? (
                <section
                  id="pb-sec-first-test"
                  className="qw-pb-doc-section"
                  data-block="4"
                  data-section-kind="first-test"
                >
                  <div className="qw-pb-doc-sec-head">
                    <span className="qw-pb-block-num" aria-hidden="true">04</span>
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.blocks.firstTest")}
                    </h2>
                  </div>
                  <div className="qw-pb-experiment-card">
                    {ftExperiment.length > 0 ? (
                      <div className="qw-pb-subsection" data-subsection="experiment">
                        <h3 className="qw-pb-subhead">
                          {t("workspace.playbooks.firstTest.experiment")}
                        </h3>
                        <ul className="qw-pb-bullets">
                          {ftExperiment.map((item, idx) => (
                            <li key={`${idx}-${String(item).slice(0, 24)}`}>
                              <PlaybookCitedText
                                text={typeof item === "string" ? item : String(item ?? "")}
                                knownRefs={knownSourceRefs}
                                activeRef={activeSourceRef}
                                onHoverRef={setHoveredRef}
                                onSelectRef={handleSelectCitation}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {ftPassSignal.length > 0 || ftKillCriteria.length > 0 ? (
                      <div className="qw-pb-experiment-outcomes">
                        {ftPassSignal.length > 0 ? (
                          <div className="qw-pb-pass-callout" data-callout="pass-signal">
                            <h3 className="qw-pb-subhead">
                              {t("workspace.playbooks.firstTest.passSignal")}
                            </h3>
                            <ul className="qw-pb-bullets qw-pb-bullets--compact">
                              {ftPassSignal.map((item, idx) => (
                                <li key={`${idx}-${String(item).slice(0, 24)}`}>
                                  <PlaybookCitedText
                                    text={typeof item === "string" ? item : String(item ?? "")}
                                    knownRefs={knownSourceRefs}
                                    activeRef={activeSourceRef}
                                    onHoverRef={setHoveredRef}
                                    onSelectRef={handleSelectCitation}
                                  />
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}

                        {ftKillCriteria.length > 0 ? (
                          <div className="qw-pb-kill-callout" data-callout="kill-criteria">
                            <div className="qw-pb-kill-head">
                              <AlertTriangle size={14} aria-hidden="true" />
                              <h3 className="qw-pb-kill-title">
                                {t("workspace.playbooks.firstTest.killCriteria")}
                              </h3>
                            </div>
                            <ul className="qw-pb-bullets qw-pb-bullets--compact">
                              {ftKillCriteria.map((item, idx) => (
                                <li key={`${idx}-${String(item).slice(0, 24)}`}>
                                  <PlaybookCitedText
                                    text={typeof item === "string" ? item : String(item ?? "")}
                                    knownRefs={knownSourceRefs}
                                    activeRef={activeSourceRef}
                                    onHoverRef={setHoveredRef}
                                    onSelectRef={handleSelectCitation}
                                  />
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {/* Block 5: Tabbed Evidence & Verification Appendix */}
              <section
                id="pb-sec-evidence"
                className="qw-pb-doc-section"
                data-block="5"
                data-section-kind="sources"
              >
                <div className="qw-pb-doc-sec-head">
                  <span className="qw-pb-block-num" aria-hidden="true">05</span>
                  <h2 className="qw-pb-doc-sec-title">
                    {t("workspace.playbooks.blocks.sources")}
                  </h2>
                </div>

                {evidenceTabs.length > 1 ? (
                  <div
                    className="qw-pb-evidence-tabs"
                    role="tablist"
                    aria-label={t("workspace.playbooks.blocks.sources")}
                    onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                      const currentIdx = evidenceTabs.findIndex(
                        (tab) => tab.id === effectiveEvidenceTab,
                      );
                      if (currentIdx < 0) return;
                      let nextIdx = -1;
                      if (event.key === "ArrowRight") {
                        nextIdx = (currentIdx + 1) % evidenceTabs.length;
                      } else if (event.key === "ArrowLeft") {
                        nextIdx = (currentIdx - 1 + evidenceTabs.length) % evidenceTabs.length;
                      } else if (event.key === "Home") {
                        nextIdx = 0;
                      } else if (event.key === "End") {
                        nextIdx = evidenceTabs.length - 1;
                      }
                      if (nextIdx >= 0) {
                        event.preventDefault();
                        const nextTab = evidenceTabs[nextIdx];
                        if (nextTab) {
                          setEvidenceTab(nextTab.id);
                          evidenceTabRefs.current[nextTab.id]?.focus();
                        }
                      }
                    }}
                  >
                    {evidenceTabs.map((tab) => {
                      const isActive = effectiveEvidenceTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          ref={(node) => {
                            evidenceTabRefs.current[tab.id] = node;
                          }}
                          id={`pb-ev-tab-${tab.id}`}
                          type="button"
                          role="tab"
                          tabIndex={isActive ? 0 : -1}
                          aria-selected={isActive}
                          aria-controls={`pb-ev-panel-${tab.id}`}
                          data-active={isActive ? "true" : undefined}
                          className="qw-pb-evidence-tab"
                          onClick={() => setEvidenceTab(tab.id)}
                        >
                          <span>{tab.label}</span>
                          <span className="qw-pb-evidence-tab-count">{tab.count}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <div className="qw-pb-doc-sec-body">
                  {/* Tab 1: Sources */}
                  <div
                    id="pb-ev-panel-sources"
                    role={evidenceTabs.length > 1 ? "tabpanel" : undefined}
                    aria-labelledby={evidenceTabs.length > 1 ? "pb-ev-tab-sources" : undefined}
                    hidden={effectiveEvidenceTab !== "sources"}
                    className="qw-pb-evidence-panel"
                  >
                    {sourcesList.length === 0 ? (
                      <p className="qw-spec-empty">{t("workspace.playbooks.sources.empty")}</p>
                    ) : (
                      <div className="qw-pb-sources-list" data-subsection="sources-list">
                        {sourcesList.map((src, idx) => {
                          const normalizedRef =
                            typeof src?.ref === "string" ? src.ref.trim().toUpperCase() : "";
                          const jumpSeq =
                            normalizedRef && citationJump?.ref === normalizedRef
                              ? citationJump.seq
                              : undefined;
                          return (
                            <PlaybookSourceCard
                              key={`${normalizedRef || "src"}-${idx}`}
                              source={src}
                              isActive={Boolean(normalizedRef && activeSourceRef === normalizedRef)}
                              openDetailsSeq={jumpSeq}
                              onHoverRef={setHoveredRef}
                              formatters={formatters}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Tab 2: Site Verifications */}
                  {siteVerifications.length > 0 ? (
                    <div
                      id="pb-ev-panel-verifications"
                      role={evidenceTabs.length > 1 ? "tabpanel" : undefined}
                      aria-labelledby={
                        evidenceTabs.length > 1 ? "pb-ev-tab-verifications" : undefined
                      }
                      hidden={effectiveEvidenceTab !== "verifications"}
                      className="qw-pb-evidence-panel"
                      data-subsection="site-verifications"
                    >
                      <div className="qw-pb-verify-stack">
                        {siteVerifications.map((sv, idx) => (
                          <PlaybookSiteVerificationCard
                            key={`${sv?.host ?? "site"}-${sv?.verified_at ?? ""}-${idx}`}
                            item={sv}
                            siteHref={siteHref}
                            formatters={formatters}
                          />
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Tab 3: Claims Checked */}
                  {claimsChecked.length > 0 ? (
                    <div
                      id="pb-ev-panel-claims"
                      role={evidenceTabs.length > 1 ? "tabpanel" : undefined}
                      aria-labelledby={evidenceTabs.length > 1 ? "pb-ev-tab-claims" : undefined}
                      hidden={effectiveEvidenceTab !== "claims"}
                      className="qw-pb-evidence-panel"
                      data-subsection="claims-checked"
                    >
                      <div className="qw-pb-claims-list">
                        {claimsChecked.map((claim, idx) => {
                          const statement = asText(claim?.statement);
                          const verdict = (asTrimmedText(claim?.verdict) ||
                            "insufficient_evidence") as PlaybookClaimCheck["verdict"];
                          const tone = claimVerdictTone(verdict);
                          const evidenceSummary = asTextList(claim?.evidence_summary);
                          const counterEvidence = asTextList(claim?.counter_evidence);
                          return (
                            <article
                              key={`${idx}-${statement.slice(0, 24)}`}
                              className="qw-pb-claim-card"
                              data-verdict={verdict}
                            >
                              <div className="qw-pb-claim-head">
                                <p className="qw-pb-claim-statement">
                                  <PlaybookCitedText
                                    text={statement}
                                    knownRefs={knownSourceRefs}
                                    activeRef={activeSourceRef}
                                    onHoverRef={setHoveredRef}
                                    onSelectRef={handleSelectCitation}
                                  />
                                </p>
                                <span className={`qw-pb-tone-badge qw-pb-tone-badge--${tone}`}>
                                  {resolveEnumLabel(
                                    messages,
                                    t,
                                    "workspace.playbooks.claimVerdict",
                                    verdict,
                                  )}
                                </span>
                              </div>
                              {evidenceSummary.length > 0 || counterEvidence.length > 0 ? (
                                <div className="qw-pb-claim-evidence-grid">
                                  {evidenceSummary.length > 0 ? (
                                    <div className="qw-pb-subbox">
                                      <span className="qw-pb-mini-label">
                                        {t("workspace.playbooks.claims.supporting")}
                                      </span>
                                      <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                        {evidenceSummary.map((line, i) => (
                                          <li key={`${i}-${String(line).slice(0, 20)}`}>
                                            <PlaybookCitedText
                                              text={typeof line === "string" ? line : String(line ?? "")}
                                              knownRefs={knownSourceRefs}
                                              activeRef={activeSourceRef}
                                              onHoverRef={setHoveredRef}
                                              onSelectRef={handleSelectCitation}
                                            />
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  ) : null}
                                  {counterEvidence.length > 0 ? (
                                    <div className="qw-pb-subbox">
                                      <span className="qw-pb-mini-label">
                                        {t("workspace.playbooks.claims.counter")}
                                      </span>
                                      <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                        {counterEvidence.map((line, i) => (
                                          <li key={`${i}-${String(line).slice(0, 20)}`}>
                                            <PlaybookCitedText
                                              text={typeof line === "string" ? line : String(line ?? "")}
                                              knownRefs={knownSourceRefs}
                                              activeRef={activeSourceRef}
                                              onHoverRef={setHoveredRef}
                                              onSelectRef={handleSelectCitation}
                                            />
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Tab 4: Detection, Related, Notes & History */}
                  {hasMoreEvidence ? (
                    <div
                      id="pb-ev-panel-more"
                      role={evidenceTabs.length > 1 ? "tabpanel" : undefined}
                      aria-labelledby={evidenceTabs.length > 1 ? "pb-ev-tab-more" : undefined}
                      hidden={effectiveEvidenceTab !== "more"}
                      className="qw-pb-evidence-panel qw-pb-block-stack"
                    >
                      {hasDetection && isPlainRecord(content.detection) ? (
                        <PlaybookDetectionPanel detection={content.detection} />
                      ) : null}

                      {relatedList.length > 0 ? (
                        <div className="qw-pb-subsection" data-subsection="related">
                          <h3 className="qw-pb-subhead">
                            {t("workspace.playbooks.relatedHeading")}
                          </h3>
                          <ul className="qw-pb-related-list">
                            {relatedList.map((rel, idx) => {
                              const relId = asTrimmedText(rel?.id);
                              const relWhy = asText(rel?.why);
                              const rawHref = relId && relatedHref ? relatedHref(relId) : null;
                              const safeHref = sanitizeRendererHref(rawHref, false);
                              return (
                                <li
                                  key={`${relId || "rel"}-${idx}`}
                                  className="qw-pb-related-item"
                                >
                                  {safeHref ? (
                                    <RendererLink
                                      href={safeHref}
                                      className="qw-pb-related-id qw-spec-link"
                                    >
                                      {relId}
                                    </RendererLink>
                                  ) : (
                                    <code className="qw-pb-inline-code">{relId}</code>
                                  )}
                                  <span className="qw-pb-related-why">
                                    <PlaybookCitedText
                                      text={relWhy}
                                      knownRefs={knownSourceRefs}
                                      activeRef={activeSourceRef}
                                      onHoverRef={setHoveredRef}
                                      onSelectRef={handleSelectCitation}
                                    />
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ) : null}

                      {notesText ? (
                        <div className="qw-pb-subsection" data-subsection="notes">
                          <h3 className="qw-pb-subhead">
                            {t("workspace.playbooks.notesHeading")}
                          </h3>
                          <div className="qw-pb-notes-body">
                            {notesText
                              .replace(/\r\n/g, "\n")
                              .split(/\n{2,}/)
                              .map((para, idx) => (
                                <p key={idx} className="qw-pb-note-para">
                                  <PlaybookCitedText
                                    text={para.trim()}
                                    knownRefs={knownSourceRefs}
                                    activeRef={activeSourceRef}
                                    onHoverRef={setHoveredRef}
                                    onSelectRef={handleSelectCitation}
                                  />
                                </p>
                              ))}
                          </div>
                        </div>
                      ) : null}

                      {historyList.length > 0 ? (
                        <details className="qw-pb-history" data-subsection="history">
                          <summary className="qw-pb-history-summary">
                            <span>{t("workspace.playbooks.historyHeading")}</span>
                            <span className="qw-meta-chip">
                              {t("workspace.playbooks.historyCount", {
                                count: historyList.length,
                              })}
                            </span>
                          </summary>
                          <ol className="qw-pb-history-list">
                            {historyList.map((entry, idx) => {
                              const entryAt = asTrimmedText(entry?.at);
                              const entryAction = asTrimmedText(entry?.action);
                              const entrySummary = asText(entry?.summary);
                              return (
                                <li
                                  key={`${entryAt}-${entryAction}-${idx}`}
                                  className="qw-pb-history-item"
                                >
                                  {entryAt ? (
                                    <span className="qw-meta-period">
                                      {formatters.formatDate(entryAt)}
                                    </span>
                                  ) : null}
                                  {entryAction ? (
                                    <span
                                      className="qw-pb-history-action"
                                      data-action={entryAction}
                                    >
                                      {entryAction}
                                    </span>
                                  ) : null}
                                  <span className="qw-pb-history-text">{entrySummary}</span>
                                </li>
                              );
                            })}
                          </ol>
                        </details>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </section>

              {allExamples.length > 0 ? renderExamplesSection() : null}
            </>
          ) : detail ? (
            <>
              {detail.mechanismMd ? (
                <section className="qw-pb-doc-section">
                  <div className="qw-pb-doc-sec-head">
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.mechanismHeading")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body">
                    <WorkspaceMarkdown text={detail.mechanismMd} />
                  </div>
                </section>
              ) : null}

              {detail.prerequisites && detail.prerequisites.length > 0 ? (
                <section className="qw-pb-doc-section">
                  <div className="qw-pb-doc-sec-head">
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.prerequisitesHeading")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body">
                    <ul className="qw-pb-bullets">
                      {detail.prerequisites.map((req, idx) => (
                        <li key={`${idx}-${req}`}>{req}</li>
                      ))}
                    </ul>
                  </div>
                </section>
              ) : null}

              {detail.steps && detail.steps.length > 0 ? (
                <section className="qw-pb-doc-section">
                  <div className="qw-pb-doc-sec-head">
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.stepsHeading")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body">
                    <ol className="qw-pb-steps">
                      {detail.steps.map((step, idx) => (
                        <li key={`${idx}-${step.title}`} className="qw-pb-step">
                          <span className="qw-pb-step-badge" aria-hidden="true">
                            {idx + 1}
                          </span>
                          <div className="qw-pb-step-content">
                            <h3 className="qw-pb-step-title">{step.title}</h3>
                            <WorkspaceMarkdown text={step.detailMd} />
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                </section>
              ) : null}

              {detail.boundaries && detail.boundaries.length > 0 ? (
                <section className="qw-pb-doc-section">
                  <div className="qw-pb-doc-sec-head">
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.boundariesHeading")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body">
                    <ul className="qw-pb-bullets">
                      {detail.boundaries.map((item, idx) => (
                        <li key={`${idx}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </section>
              ) : null}

              {detail.risksMd ? (
                <section className="qw-pb-doc-section">
                  <div className="qw-pb-doc-sec-head">
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.risksHeading")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body">
                    <WorkspaceMarkdown text={detail.risksMd} />
                  </div>
                </section>
              ) : null}

              {!detail.mechanismMd &&
              (!detail.steps || detail.steps.length === 0) &&
              !detail.risksMd &&
              asTrimmedText(detail.bodyMarkdown) ? (
                <section className="qw-pb-doc-section" data-section-kind="markdown-fallback">
                  <div className="qw-pb-doc-sec-head">
                    <h2 className="qw-pb-doc-sec-title">
                      {t("workspace.playbooks.blocks.mechanism")}
                    </h2>
                  </div>
                  <div className="qw-pb-doc-sec-body">
                    <WorkspaceMarkdown text={asTrimmedText(detail.bodyMarkdown)} />
                  </div>
                </section>
              ) : null}

              {allExamples.length > 0 ? renderExamplesSection() : null}
            </>
          ) : null}
        </div>

        {showAside ? (
          <aside className="qw-pb-detail-aside" aria-label={t("workspace.playbooks.propertiesHeading")}>
            {sidebarExtraSlot ? (
              <div className="qw-pb-aside-block" data-slot="sidebar-extra">
                {sidebarExtraSlot}
              </div>
            ) : null}

            {tocItems.length > 0 ? (
              <nav className="qw-pb-aside-block" aria-label={t("workspace.playbooks.tocHeading")}>
                <h2 className="qw-pb-aside-heading">{t("workspace.playbooks.tocHeading")}</h2>
                <ul className="qw-pb-toc-list">
                  {tocItems.map((item) => (
                    <li key={item.id}>
                      <a href={`#${item.id}`} className="qw-pb-toc-link">
                        {item.num ? <span className="qw-pb-toc-num">{item.num}</span> : null}
                        <span>{item.label}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}

            {hasSidebarProperties ? (
              <div className="qw-pb-aside-block">
                <h2 className="qw-pb-aside-heading">
                  {t("workspace.playbooks.propertiesHeading")}
                </h2>
                <dl className="qw-pb-prop-list">
                  {primaryPhaseLabel ? (
                    <div className="qw-pb-prop-row">
                      <dt>{t("workspace.playbooks.propPhase")}</dt>
                      <dd>
                        <span data-phase={safePrimaryPhase}>{primaryPhaseLabel}</span>
                        {safeSecondaryPhases.length > 0
                          ? safeSecondaryPhases.map((phase) => (
                              <span key={phase} className="qw-pb-prop-sub" data-phase={phase}>
                                {`${t("workspace.playbooks.secondaryPhasePrefix")}: ${resolveEnumLabel(messages, t, "workspace.playbooks.phase", phase)}`}
                              </span>
                            ))
                          : null}
                      </dd>
                    </div>
                  ) : null}

                  {categoryLabels.length > 0 ? (
                    <div className="qw-pb-prop-row">
                      <dt>{t("workspace.playbooks.propCategories")}</dt>
                      <dd className="qw-pb-prop-chips">
                        {categoryLabels.map((cat) => (
                          <span key={cat.key} className="qw-pb-prop-chip" data-category={cat.key}>
                            {cat.label}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ) : null}

                  {evidenceLabel ? (
                    <div className="qw-pb-prop-row">
                      <dt>{t("workspace.playbooks.propEvidence")}</dt>
                      <dd>
                        <span
                          className="qw-pb-evidence-badge"
                          data-evidence-level={safeEvidenceLevel}
                        >
                          {evidenceLabel}
                        </span>
                      </dd>
                    </div>
                  ) : null}

                  {statusLabel ? (
                    <div className="qw-pb-prop-row">
                      <dt>{t("workspace.playbooks.propStatus")}</dt>
                      <dd>
                        <span
                          className="qw-pb-status-badge"
                          data-knowledge-status={safeKnowledgeStatus}
                        >
                          {statusLabel}
                        </span>
                      </dd>
                    </div>
                  ) : null}

                  {entryKindLabel ? (
                    <div className="qw-pb-prop-row">
                      <dt>{t("workspace.playbooks.propKind")}</dt>
                      <dd data-entry-kind={safeEntryKind}>{entryKindLabel}</dd>
                    </div>
                  ) : null}

                  {appliesToBadges.length > 0 ? (
                    <div className="qw-pb-prop-row">
                      <dt>{t("workspace.playbooks.appliesToHeading")}</dt>
                      <dd className="qw-pb-prop-chips">
                        {appliesToBadges.map((badge) => (
                          <span key={badge.key} className="qw-pb-prop-chip">
                            {badge.label}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ) : null}

                  {playbook.tags && playbook.tags.length > 0 ? (
                    <div className="qw-pb-prop-row">
                      <dt>{t("workspace.playbooks.propTags")}</dt>
                      <dd className="qw-pb-prop-chips">
                        {playbook.tags.map((tag) => (
                          <span key={tag.key} className="qw-pb-prop-chip">
                            {tag.label}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
