// Pure presentational PlaybookCardView scoped under .qw-ui.
// Supports list/grid overview and unified 5-block detail layout with AARRR x tactical category badges,
// inline [R#] citation highlighting, [Inference]/[Unverified] pills, superseded tombstones, conflict panels,
// grounded sources, site verifications, claim checks, optional detection signals, and dynamic host slots.

import type {
  AarrrGoal,
  PlaybookAppliesTo,
  PlaybookCategory,
  PlaybookClaimCheck,
  PlaybookConflict,
  PlaybookContent,
  PlaybookDetection,
  PlaybookEntryKind,
  PlaybookEvidenceLevel,
  PlaybookKnowledgeStatus,
  PlaybookSiteVerification,
  PlaybookSource,
} from "@quietwinners/core/browser";
import { AlertTriangle, ArrowLeft, ArrowRight, ExternalLink, ShieldAlert } from "lucide-react";
import { Fragment, useMemo, useState } from "react";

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

const INLINE_TOKEN_RE =
  /(\[R[1-9]\d*(?:\s*,\s*R[1-9]\d*|\s+[^\]]+)?\]|\[Inference\]|\[Unverified\]|\u3014\u63a8\u6f14\u3015|\u3014\u672a\u6838\u3015)/gi;
const SINGLE_REF_RE = /^\[(R[1-9]\d*)(?:\s+([^\]]+))?\]$/i;
const MULTI_REF_RE = /^\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)+)\]$/i;
const INFERENCE_TOKEN_RE = /^(?:\[Inference\]|\u3014\u63a8\u6f14\u3015)$/i;
const UNVERIFIED_TOKEN_RE = /^(?:\[Unverified\]|\u3014\u672a\u6838\u3015)$/i;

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
  if (!appliesTo) return [];
  const out: Array<{ key: string; label: string }> = [];
  for (const s of appliesTo.site_types ?? []) {
    out.push({ key: `site_type:${s}`, label: humanizeToken(s) });
  }
  for (const st of appliesTo.stages ?? []) {
    out.push({ key: `stage:${st}`, label: humanizeToken(st) });
  }
  for (const b of appliesTo.budget_tiers ?? []) {
    out.push({ key: `budget:${b}`, label: `${humanizeToken(b)} budget` });
  }
  for (const c of appliesTo.channels ?? []) {
    out.push({ key: `channel:${c}`, label: humanizeToken(c) });
  }
  for (const m of appliesTo.markets ?? []) {
    out.push({ key: `market:${m}`, label: m });
  }
  for (const l of appliesTo.languages ?? []) {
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
  if (!text) return null;
  const parts = text.split(INLINE_TOKEN_RE);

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
                    onClick={() => onSelectRef(refKey)}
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
              onClick={() => onSelectRef(refKey)}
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
  primaryGoal,
  secondaryGoals,
  categories,
  evidenceLevel,
  knowledgeStatus,
  entryKind,
  isSample,
  showCategories = true,
  showEntryKind = false,
}: {
  primaryGoal?: AarrrGoal | null;
  secondaryGoals?: readonly AarrrGoal[];
  categories?: readonly PlaybookCategory[];
  evidenceLevel?: PlaybookEvidenceLevel | null;
  knowledgeStatus?: PlaybookKnowledgeStatus | null;
  entryKind?: PlaybookEntryKind | null;
  isSample?: boolean;
  showCategories?: boolean;
  showEntryKind?: boolean;
}) {
  const { t } = useRendererContext();
  const hasAny =
    Boolean(primaryGoal) ||
    Boolean(secondaryGoals && secondaryGoals.length > 0) ||
    Boolean(showCategories && categories && categories.length > 0) ||
    Boolean(evidenceLevel) ||
    Boolean(knowledgeStatus) ||
    Boolean(showEntryKind && entryKind) ||
    Boolean(isSample);
  if (!hasAny) return null;

  return (
    <div className="qw-pb-taxonomy-row">
      {isSample ? (
        <span className="qw-pb-sample-badge" data-sample="true">
          {t("workspace.playbooks.freeSample")}
        </span>
      ) : null}

      {primaryGoal ? (
        <span className="qw-pb-goal-badge" data-goal={primaryGoal}>
          {t(`workspace.playbooks.goal.${primaryGoal}`)}
        </span>
      ) : null}

      {secondaryGoals && secondaryGoals.length > 0
        ? secondaryGoals.map((goal) => (
            <span
              key={goal}
              className="qw-pb-goal-badge qw-pb-goal-badge--secondary"
              data-goal={goal}
            >
              {`${t("workspace.playbooks.secondaryGoalPrefix")}: ${t(`workspace.playbooks.goal.${goal}`)}`}
            </span>
          ))
        : null}

      {evidenceLevel ? (
        <span className="qw-pb-evidence-badge" data-evidence-level={evidenceLevel}>
          {t(`workspace.playbooks.evidenceLevel.${evidenceLevel}`)}
        </span>
      ) : null}

      {knowledgeStatus ? (
        <span className="qw-pb-status-badge" data-knowledge-status={knowledgeStatus}>
          {t(`workspace.playbooks.knowledgeStatus.${knowledgeStatus}`)}
        </span>
      ) : null}

      {showEntryKind && entryKind ? (
        <span className="qw-meta-chip" data-entry-kind={entryKind}>
          {t(`workspace.playbooks.entryKind.${entryKind}`)}
        </span>
      ) : null}

      {showCategories && categories && categories.length > 0
        ? categories.map((cat) => (
            <span key={cat} className="qw-pb-cat-pill" data-category={cat}>
              {t(`workspace.playbooks.category.${cat}`)}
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
  onHoverRef,
  formatters,
}: {
  source: PlaybookSource;
  isActive: boolean;
  onHoverRef: (ref: string | null) => void;
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>;
}) {
  const { t } = useRendererContext();
  const refKey = source.ref.toUpperCase();
  const safeUrl = sanitizeRendererHref(source.url, true);
  const observedEntries = source.observed
    ? Object.entries(source.observed).filter(
        ([k, v]) => k !== "captured_at" && v !== null && v !== undefined && String(v).trim().length > 0,
      )
    : [];

  return (
    <article
      id={sourceDomId(refKey)}
      className={joinClasses("qw-pb-source-card", isActive && "qw-pb-source-card--active")}
      data-source-ref={refKey}
      onMouseEnter={() => onHoverRef(refKey)}
      onMouseLeave={() => onHoverRef(null)}
    >
      <div className="qw-pb-source-head">
        <div className="qw-pb-source-ident">
          <span className="qw-pb-source-ref">[{refKey}]</span>
          {safeUrl ? (
            <RendererLink href={safeUrl} external className="qw-pb-source-title qw-spec-link">
              <span>{source.title}</span>
              <ExternalLink size={12} aria-hidden="true" />
            </RendererLink>
          ) : (
            <span className="qw-pb-source-title">{source.title}</span>
          )}
        </div>
        <div className="qw-pb-source-badges">
          <span className="qw-pb-evidence-badge" data-evidence-level={source.evidence_level}>
            {t(`workspace.playbooks.evidenceLevel.${source.evidence_level}`)}
          </span>
          <span className="qw-meta-chip">
            {t(`workspace.playbooks.dataSupportType.${source.data_support.type}`)}
          </span>
          <span className="qw-meta-chip">
            {t(`workspace.playbooks.dataOrigin.${source.data_support.origin}`)}
          </span>
        </div>
      </div>

      <div className="qw-pb-source-meta">
        <span>{source.author}</span>
        <span className="qw-pb-dot-sep" aria-hidden="true">/</span>
        <span>{source.publisher}</span>
        {source.published_at ? (
          <>
            <span className="qw-pb-dot-sep" aria-hidden="true">/</span>
            <span>
              {t("workspace.playbooks.sources.published", {
                date: formatters.formatDate(source.published_at),
              })}
            </span>
          </>
        ) : source.date_note ? (
          <>
            <span className="qw-pb-dot-sep" aria-hidden="true">/</span>
            <span>{source.date_note}</span>
          </>
        ) : null}
        <span className="qw-pb-dot-sep" aria-hidden="true">/</span>
        <span>
          {t("workspace.playbooks.sources.verified", {
            date: formatters.formatDate(source.verified_at),
          })}
        </span>
      </div>

      {source.locator ? (
        <div className="qw-pb-source-locator">
          <strong>{t("workspace.playbooks.sources.locator")}:</strong> {source.locator}
        </div>
      ) : null}

      {source.data_support.summary ? (
        <p className="qw-pb-source-support">
          <strong>{t("workspace.playbooks.sources.dataSupport")}:</strong>{" "}
          {source.data_support.summary}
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

      {source.excerpt ? (
        <blockquote className="qw-pb-source-excerpt">
          <span className="qw-pb-source-excerpt-label">
            {t("workspace.playbooks.sources.excerpt")}
          </span>
          <p>{source.excerpt}</p>
        </blockquote>
      ) : null}

      {source.caveats.length > 0 || source.source_skepticism.length > 0 ? (
        <div className="qw-pb-source-notes-grid">
          {source.caveats.length > 0 ? (
            <div className="qw-pb-source-note-col">
              <span className="qw-pb-mini-label">{t("workspace.playbooks.sources.caveats")}</span>
              <ul className="qw-pb-bullets qw-pb-bullets--compact">
                {source.caveats.map((item, i) => (
                  <li key={`${i}-${item}`}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {source.source_skepticism.length > 0 ? (
            <div className="qw-pb-source-note-col">
              <span className="qw-pb-mini-label">
                {t("workspace.playbooks.sources.skepticism")}
              </span>
              <ul className="qw-pb-bullets qw-pb-bullets--compact">
                {source.source_skepticism.map((item, i) => (
                  <li key={`${i}-${item}`}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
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
  const { t } = useRendererContext();
  const tone = alignmentTone(item.alignment);
  const rawHref = siteHref ? siteHref(item.host) : null;
  const safeHref = sanitizeRendererHref(rawHref, false);

  return (
    <article className="qw-pb-verify-card" data-alignment={item.alignment} data-tone={tone}>
      <div className="qw-pb-verify-head">
        <div className="qw-pb-example-ident">
          <WorkspaceSiteBadge host={item.host} size="sm" />
          {safeHref ? (
            <RendererLink href={safeHref} className="qw-pb-example-host qw-spec-link">
              {item.host}
            </RendererLink>
          ) : (
            <span className="qw-pb-example-host">{item.host}</span>
          )}
        </div>
        <div className="qw-pb-example-badges">
          <span className={`qw-pb-tone-badge qw-pb-tone-badge--${tone}`}>
            {t(`workspace.playbooks.alignment.${item.alignment}`)}
          </span>
          <span className="qw-meta-period">{formatters.formatDate(item.verified_at)}</span>
        </div>
      </div>

      {item.data_sources.length > 0 ? (
        <div className="qw-pb-tags qw-pb-tags--tight">
          {item.data_sources.map((src) => (
            <span key={src} className="qw-pb-tag">
              {t(`workspace.playbooks.verificationSource.${src}`)}
            </span>
          ))}
        </div>
      ) : null}

      <p className="qw-pb-verify-summary">{item.observed_summary}</p>
      {item.note ? <p className="qw-pb-verify-note">{item.note}</p> : null}
    </article>
  );
}

function PlaybookDetectionPanel({ detection }: { detection: PlaybookDetection }) {
  const { t } = useRendererContext();
  return (
    <div className="qw-pb-subsection" data-subsection="detection">
      <div className="qw-pb-subhead-row">
        <h3 className="qw-pb-subhead">{t("workspace.playbooks.detectionHeading")}</h3>
        <span className="qw-meta-chip" data-observability={detection.observability}>
          {`${t("workspace.playbooks.detection.observability")}: ${t(`workspace.playbooks.observability.${detection.observability}`)}`}
        </span>
      </div>
      <p className="qw-pb-subcopy">{detection.observability_reason}</p>
      <div className="qw-pb-detection-grid">
        {detection.signals.length > 0 ? (
          <div className="qw-pb-subbox">
            <span className="qw-pb-mini-label">{t("workspace.playbooks.detection.signals")}</span>
            <ul className="qw-pb-bullets qw-pb-bullets--compact">
              {detection.signals.map((sig, i) => (
                <li key={`${i}-${sig}`}>{sig}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {detection.false_positives.length > 0 ? (
          <div className="qw-pb-subbox">
            <span className="qw-pb-mini-label">
              {t("workspace.playbooks.detection.falsePositives")}
            </span>
            <ul className="qw-pb-bullets qw-pb-bullets--compact">
              {detection.false_positives.map((fp, i) => (
                <li key={`${i}-${fp}`}>{fp}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {detection.false_negatives.length > 0 ? (
          <div className="qw-pb-subbox">
            <span className="qw-pb-mini-label">
              {t("workspace.playbooks.detection.falseNegatives")}
            </span>
            <ul className="qw-pb-bullets qw-pb-bullets--compact">
              {detection.false_negatives.map((fn, i) => (
                <li key={`${i}-${fn}`}>{fn}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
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
  if (conflicts.length === 0) return null;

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
        {conflicts.map((conflict, idx) => (
          <div key={idx} className="qw-pb-conflict-card">
            <div className="qw-pb-conflict-sides">
              <div className="qw-pb-conflict-side" data-conflict-side="a">
                <span className="qw-pb-mini-label">{t("workspace.playbooks.conflictSideA")}</span>
                <p className="qw-pb-conflict-text">
                  <PlaybookCitedText
                    text={conflict.side_a}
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
                    text={conflict.side_b}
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
                text={conflict.open_question}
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
  formatters: formatterOverrides,
  className,
}: PlaybookCardViewProps) {
  const { t } = useRendererContext();
  const formatters = useMergedWorkspaceFormatters(formatterOverrides);
  const [hoveredRef, setHoveredRef] = useState<string | null>(null);
  const [selectedRef, setSelectedRef] = useState<string | null>(null);

  const activeSourceRef = hoveredRef ?? selectedRef;
  const content: PlaybookContent | null = detail?.content ?? null;

  const knownSourceRefs = useMemo(() => {
    const refs = new Set<string>();
    if (content) {
      for (const src of content.sources) {
        if (src.ref) refs.add(src.ref.toUpperCase());
      }
    }
    return refs;
  }, [content]);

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
              const href = itemHref ? itemHref(item) : item.href ?? null;
              const badgeNode = itemBadgeSlot?.(item);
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
                      primaryGoal={item.primaryGoal}
                      secondaryGoals={item.secondaryGoals}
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

              return (
                <li
                  key={item.id}
                  className="qw-pb-item"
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
                  {href ? (
                    <RendererLink
                      href={href}
                      className="qw-pb-item-link"
                      onClick={() => onSelectPlaybook?.(item)}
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

  const resolvedPrimaryGoal = playbook.primaryGoal ?? content?.primary_goal ?? null;
  const resolvedSecondaryGoals =
    playbook.secondaryGoals && playbook.secondaryGoals.length > 0
      ? playbook.secondaryGoals
      : content?.secondary_goals ?? [];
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
            {example.href ? (
              <RendererLink
                href={example.href}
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
    <section className="qw-spec-section" data-section-kind="examples">
      <div className="qw-spec-rail">
        <h2 className="qw-spec-label">{t("workspace.playbooks.examplesHeading")}</h2>
      </div>
      <div className="qw-spec-body">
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

  const superseded = content?.superseded ?? null;
  const supersededByHref =
    superseded?.by && relatedHref
      ? sanitizeRendererHref(relatedHref(superseded.by), false)
      : null;

  const hasExecutionBlock = Boolean(
    content &&
      (content.execution.inputs.length > 0 ||
        content.execution.steps.length > 0 ||
        content.execution.checks.length > 0),
  );
  const hasRealityCheckBlock = Boolean(
    content &&
      (content.reality_check.cost_and_effort.length > 0 ||
        content.reality_check.prerequisites_and_tailwinds.length > 0 ||
        content.reality_check.pitfalls_and_bias.length > 0),
  );
  const hasFirstTestBlock = Boolean(
    content &&
      (content.first_test.experiment.length > 0 ||
        content.first_test.pass_signal.length > 0 ||
        content.first_test.kill_criteria.length > 0),
  );

  return (
    <div className={joinClasses("qw-ui qw-playbook qw-playbook--detail", className)}>
      {backHref ? (
        <div className="qw-pb-back-wrap">
          <RendererLink href={backHref} className="qw-pb-back-link">
            <ArrowLeft size={14} aria-hidden="true" />
            <span>{backLabel || t("workspace.playbooks.back")}</span>
          </RendererLink>
        </div>
      ) : null}

      <header className="qw-pb-detail-head">
        <div className="qw-pb-detail-head-top">
          <div className="qw-pb-detail-ident">
            <PlaybookTaxonomyBadges
              primaryGoal={resolvedPrimaryGoal}
              secondaryGoals={resolvedSecondaryGoals}
              categories={resolvedCategories}
              evidenceLevel={resolvedEvidenceLevel}
              knowledgeStatus={resolvedKnowledgeStatus}
              entryKind={resolvedEntryKind}
              isSample={playbook.isSample}
              showEntryKind
            />
            <h1 className="qw-pb-detail-title">{playbook.title}</h1>
            <div className="qw-pb-meta-row">
              <span
                className="qw-source-tag"
                data-layer={playbook.source === "local" ? "local" : "official"}
              >
                {t(sourceKey)}
              </span>
              {typeof playbook.version === "number" ? (
                <span className="qw-meta-chip">
                  {t("workspace.playbooks.version", { version: playbook.version })}
                </span>
              ) : null}
              {stats ? (
                <span className="qw-meta-period">
                  {t("workspace.playbooks.asOf", {
                    period: formatters.formatMonth(stats.period),
                  })}
                </span>
              ) : null}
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
            {superseded?.at ? (
              <span className="qw-meta-period">
                {t("workspace.playbooks.supersededOn", {
                  date: formatters.formatDate(superseded.at),
                })}
              </span>
            ) : null}
          </div>
          {superseded?.reason ? (
            <p className="qw-pb-banner-body">
              <PlaybookCitedText
                text={superseded.reason}
                knownRefs={knownSourceRefs}
                activeRef={activeSourceRef}
                onHoverRef={setHoveredRef}
                onSelectRef={setSelectedRef}
              />
            </p>
          ) : null}
          {superseded?.by ? (
            <div className="qw-pb-banner-replacement">
              <span>{t("workspace.playbooks.supersededBy")}:</span>{" "}
              {supersededByHref ? (
                <RendererLink href={supersededByHref} className="qw-spec-link">
                  {superseded.by}
                </RendererLink>
              ) : (
                <code className="qw-pb-inline-code">{superseded.by}</code>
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

      {content && content.conflicts.length > 0 ? (
        <PlaybookConflictPanel
          conflicts={content.conflicts}
          knownRefs={knownSourceRefs}
          activeRef={activeSourceRef}
          onHoverRef={setHoveredRef}
          onSelectRef={setSelectedRef}
        />
      ) : null}

      <section className="qw-spec-section" data-section-kind="overview">
        <div className="qw-spec-rail">
          <h2 className="qw-spec-label">{t("workspace.playbooks.summaryHeading")}</h2>
        </div>
        <div className="qw-spec-body">
          <p className="qw-pb-overview-text">{playbook.summary}</p>
          {appliesToBadges.length > 0 ? (
            <div className="qw-pb-tags" aria-label={t("workspace.playbooks.appliesToHeading")}>
              {appliesToBadges.map((badge) => (
                <span key={badge.key} className="qw-pb-tag">
                  {badge.label}
                </span>
              ))}
            </div>
          ) : null}
          {playbook.tags && playbook.tags.length > 0 ? (
            <div className="qw-pb-tags">
              {playbook.tags.map((tag) => (
                <span key={tag.key} className="qw-pb-tag">
                  {tag.label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {stats ? (
        <section className="qw-spec-section" data-section-kind="cohort-stats">
          <div className="qw-spec-rail">
            <h2 className="qw-spec-label">{t("workspace.playbooks.statsHeading")}</h2>
          </div>
          <div className="qw-spec-body">
            <PlaybookStatsPanel
              stats={stats}
              statsScale={statsScale}
              formatters={formatters}
            />
          </div>
        </section>
      ) : null}

      {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}

      {content ? (
        <>
          {/* Block 1: Mechanism */}
          {content.mechanism.length > 0 ? (
            <section className="qw-spec-section" data-block="1" data-section-kind="mechanism">
              <div className="qw-spec-rail">
                <span className="qw-pb-block-num" aria-hidden="true">01</span>
                <h2 className="qw-spec-label">{t("workspace.playbooks.blocks.mechanism")}</h2>
              </div>
              <div className="qw-spec-body">
                <ul className="qw-pb-bullets qw-pb-bullets--prominent">
                  {content.mechanism.map((item, idx) => (
                    <li key={`${idx}-${item.slice(0, 24)}`}>
                      <PlaybookCitedText
                        text={item}
                        knownRefs={knownSourceRefs}
                        activeRef={activeSourceRef}
                        onHoverRef={setHoveredRef}
                        onSelectRef={setSelectedRef}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ) : null}

          {/* Block 2: Execution & Checks */}
          {hasExecutionBlock ? (
            <section className="qw-spec-section" data-block="2" data-section-kind="execution">
              <div className="qw-spec-rail">
                <span className="qw-pb-block-num" aria-hidden="true">02</span>
                <h2 className="qw-spec-label">{t("workspace.playbooks.blocks.execution")}</h2>
              </div>
              <div className="qw-spec-body qw-pb-block-stack">
                {content.execution.inputs.length > 0 ? (
                  <div className="qw-pb-subsection" data-subsection="inputs">
                    <h3 className="qw-pb-subhead">{t("workspace.playbooks.execution.inputs")}</h3>
                    <ul className="qw-pb-bullets">
                      {content.execution.inputs.map((inp, idx) => (
                        <li key={`${idx}-${inp.slice(0, 24)}`}>
                          <PlaybookCitedText
                            text={inp}
                            knownRefs={knownSourceRefs}
                            activeRef={activeSourceRef}
                            onHoverRef={setHoveredRef}
                            onSelectRef={setSelectedRef}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {content.execution.steps.length > 0 ? (
                  <div className="qw-pb-subsection" data-subsection="steps">
                    <h3 className="qw-pb-subhead">{t("workspace.playbooks.execution.steps")}</h3>
                    <ol className="qw-pb-steps">
                      {content.execution.steps.map((step, idx) => (
                        <li key={`${idx}-${step.title}`} className="qw-pb-step">
                          <div className="qw-pb-step-head">
                            <span className="qw-pb-step-num">#{idx + 1}</span>
                            <h4 className="qw-pb-step-title">{step.title}</h4>
                          </div>
                          <p className="qw-pb-step-detail">
                            <PlaybookCitedText
                              text={step.detail}
                              knownRefs={knownSourceRefs}
                              activeRef={activeSourceRef}
                              onHoverRef={setHoveredRef}
                              onSelectRef={setSelectedRef}
                            />
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : null}

                {content.execution.checks.length > 0 ? (
                  <div className="qw-pb-subsection" data-subsection="checks">
                    <h3 className="qw-pb-subhead">{t("workspace.playbooks.execution.checks")}</h3>
                    <div className="qw-pb-checks">
                      {content.execution.checks.map((check, idx) => (
                        <article key={`${idx}-${check.what}`} className="qw-pb-check-card">
                          <h4 className="qw-pb-check-what">
                            <PlaybookCitedText
                              text={check.what}
                              knownRefs={knownSourceRefs}
                              activeRef={activeSourceRef}
                              onHoverRef={setHoveredRef}
                              onSelectRef={setSelectedRef}
                            />
                          </h4>
                          <div className="qw-pb-check-grid">
                            {check.how_to_check.length > 0 ? (
                              <div className="qw-pb-check-col">
                                <span className="qw-pb-mini-label">
                                  {t("workspace.playbooks.execution.howToCheck")}
                                </span>
                                <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                  {check.how_to_check.map((line, i) => (
                                    <li key={`${i}-${line.slice(0, 20)}`}>
                                      <PlaybookCitedText
                                        text={line}
                                        knownRefs={knownSourceRefs}
                                        activeRef={activeSourceRef}
                                        onHoverRef={setHoveredRef}
                                        onSelectRef={setSelectedRef}
                                      />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}

                            {check.pass_criteria.length > 0 ? (
                              <div className="qw-pb-check-col qw-pb-check-col--pass">
                                <span className="qw-pb-mini-label">
                                  {t("workspace.playbooks.execution.passCriteria")}
                                </span>
                                <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                  {check.pass_criteria.map((line, i) => (
                                    <li key={`${i}-${line.slice(0, 20)}`}>
                                      <PlaybookCitedText
                                        text={line}
                                        knownRefs={knownSourceRefs}
                                        activeRef={activeSourceRef}
                                        onHoverRef={setHoveredRef}
                                        onSelectRef={setSelectedRef}
                                      />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}

                            {check.on_fail && check.on_fail.length > 0 ? (
                              <div className="qw-pb-check-col qw-pb-check-col--fail">
                                <span className="qw-pb-mini-label">
                                  {t("workspace.playbooks.execution.onFail")}
                                </span>
                                <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                  {check.on_fail.map((line, i) => (
                                    <li key={`${i}-${line.slice(0, 20)}`}>
                                      <PlaybookCitedText
                                        text={line}
                                        knownRefs={knownSourceRefs}
                                        activeRef={activeSourceRef}
                                        onHoverRef={setHoveredRef}
                                        onSelectRef={setSelectedRef}
                                      />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* Block 3: Reality Check */}
          {hasRealityCheckBlock ? (
            <section className="qw-spec-section" data-block="3" data-section-kind="reality-check">
              <div className="qw-spec-rail">
                <span className="qw-pb-block-num" aria-hidden="true">03</span>
                <h2 className="qw-spec-label">{t("workspace.playbooks.blocks.realityCheck")}</h2>
              </div>
              <div className="qw-spec-body">
                <div className="qw-pb-reality-grid">
                  {content.reality_check.cost_and_effort.length > 0 ? (
                    <div className="qw-pb-reality-card" data-reality-group="cost">
                      <h3 className="qw-pb-subhead">
                        {t("workspace.playbooks.realityCheck.costAndEffort")}
                      </h3>
                      <ul className="qw-pb-bullets qw-pb-bullets--compact">
                        {content.reality_check.cost_and_effort.map((item, idx) => (
                          <li key={`${idx}-${item.slice(0, 24)}`}>
                            <PlaybookCitedText
                              text={item}
                              knownRefs={knownSourceRefs}
                              activeRef={activeSourceRef}
                              onHoverRef={setHoveredRef}
                              onSelectRef={setSelectedRef}
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {content.reality_check.prerequisites_and_tailwinds.length > 0 ? (
                    <div className="qw-pb-reality-card" data-reality-group="prerequisites">
                      <h3 className="qw-pb-subhead">
                        {t("workspace.playbooks.realityCheck.prerequisitesAndTailwinds")}
                      </h3>
                      <ul className="qw-pb-bullets qw-pb-bullets--compact">
                        {content.reality_check.prerequisites_and_tailwinds.map((item, idx) => (
                          <li key={`${idx}-${item.slice(0, 24)}`}>
                            <PlaybookCitedText
                              text={item}
                              knownRefs={knownSourceRefs}
                              activeRef={activeSourceRef}
                              onHoverRef={setHoveredRef}
                              onSelectRef={setSelectedRef}
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {content.reality_check.pitfalls_and_bias.length > 0 ? (
                    <div
                      className="qw-pb-reality-card qw-pb-reality-card--caution"
                      data-reality-group="pitfalls"
                    >
                      <h3 className="qw-pb-subhead">
                        {t("workspace.playbooks.realityCheck.pitfallsAndBias")}
                      </h3>
                      <ul className="qw-pb-bullets qw-pb-bullets--compact">
                        {content.reality_check.pitfalls_and_bias.map((item, idx) => (
                          <li key={`${idx}-${item.slice(0, 24)}`}>
                            <PlaybookCitedText
                              text={item}
                              knownRefs={knownSourceRefs}
                              activeRef={activeSourceRef}
                              onHoverRef={setHoveredRef}
                              onSelectRef={setSelectedRef}
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </div>
            </section>
          ) : null}

          {/* Block 4: First Test & Kill Criteria */}
          {hasFirstTestBlock ? (
            <section className="qw-spec-section" data-block="4" data-section-kind="first-test">
              <div className="qw-spec-rail">
                <span className="qw-pb-block-num" aria-hidden="true">04</span>
                <h2 className="qw-spec-label">{t("workspace.playbooks.blocks.firstTest")}</h2>
              </div>
              <div className="qw-spec-body qw-pb-block-stack">
                {content.first_test.experiment.length > 0 ? (
                  <div className="qw-pb-subsection" data-subsection="experiment">
                    <h3 className="qw-pb-subhead">{t("workspace.playbooks.firstTest.experiment")}</h3>
                    <ul className="qw-pb-bullets">
                      {content.first_test.experiment.map((item, idx) => (
                        <li key={`${idx}-${item.slice(0, 24)}`}>
                          <PlaybookCitedText
                            text={item}
                            knownRefs={knownSourceRefs}
                            activeRef={activeSourceRef}
                            onHoverRef={setHoveredRef}
                            onSelectRef={setSelectedRef}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {content.first_test.pass_signal.length > 0 ? (
                  <div className="qw-pb-pass-callout" data-callout="pass-signal">
                    <h3 className="qw-pb-subhead">{t("workspace.playbooks.firstTest.passSignal")}</h3>
                    <ul className="qw-pb-bullets qw-pb-bullets--compact">
                      {content.first_test.pass_signal.map((item, idx) => (
                        <li key={`${idx}-${item.slice(0, 24)}`}>
                          <PlaybookCitedText
                            text={item}
                            knownRefs={knownSourceRefs}
                            activeRef={activeSourceRef}
                            onHoverRef={setHoveredRef}
                            onSelectRef={setSelectedRef}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {content.first_test.kill_criteria.length > 0 ? (
                  <div className="qw-pb-kill-callout" data-callout="kill-criteria">
                    <div className="qw-pb-kill-head">
                      <AlertTriangle size={14} aria-hidden="true" />
                      <h3 className="qw-pb-kill-title">
                        {t("workspace.playbooks.firstTest.killCriteria")}
                      </h3>
                    </div>
                    <ul className="qw-pb-bullets qw-pb-bullets--compact">
                      {content.first_test.kill_criteria.map((item, idx) => (
                        <li key={`${idx}-${item.slice(0, 24)}`}>
                          <PlaybookCitedText
                            text={item}
                            knownRefs={knownSourceRefs}
                            activeRef={activeSourceRef}
                            onHoverRef={setHoveredRef}
                            onSelectRef={setSelectedRef}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* Block 5: Grounded Sources, Site Verifications, Claims Checked, Detection, Related, Notes & History */}
          <section className="qw-spec-section" data-block="5" data-section-kind="sources">
            <div className="qw-spec-rail">
              <span className="qw-pb-block-num" aria-hidden="true">05</span>
              <h2 className="qw-spec-label">{t("workspace.playbooks.blocks.sources")}</h2>
            </div>
            <div className="qw-spec-body qw-pb-block-stack">
              {content.sources.length === 0 ? (
                <p className="qw-spec-empty">{t("workspace.playbooks.sources.empty")}</p>
              ) : (
                <div className="qw-pb-sources-list" data-subsection="sources-list">
                  {content.sources.map((src, idx) => (
                    <PlaybookSourceCard
                      key={`${src.ref}-${idx}`}
                      source={src}
                      isActive={activeSourceRef === src.ref.toUpperCase()}
                      onHoverRef={setHoveredRef}
                      formatters={formatters}
                    />
                  ))}
                </div>
              )}

              {content.site_verifications.length > 0 ? (
                <div className="qw-pb-subsection" data-subsection="site-verifications">
                  <h3 className="qw-pb-subhead">
                    {t("workspace.playbooks.verificationsHeading")}
                  </h3>
                  <div className="qw-pb-verify-grid">
                    {content.site_verifications.map((sv, idx) => (
                      <PlaybookSiteVerificationCard
                        key={`${sv.host}-${sv.verified_at}-${idx}`}
                        item={sv}
                        siteHref={siteHref}
                        formatters={formatters}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {content.claims_checked.length > 0 ? (
                <div className="qw-pb-subsection" data-subsection="claims-checked">
                  <h3 className="qw-pb-subhead">{t("workspace.playbooks.claimsHeading")}</h3>
                  <div className="qw-pb-claims-list">
                    {content.claims_checked.map((claim, idx) => {
                      const tone = claimVerdictTone(claim.verdict);
                      return (
                        <article
                          key={`${idx}-${claim.statement.slice(0, 24)}`}
                          className="qw-pb-claim-card"
                          data-verdict={claim.verdict}
                        >
                          <div className="qw-pb-claim-head">
                            <p className="qw-pb-claim-statement">
                              <PlaybookCitedText
                                text={claim.statement}
                                knownRefs={knownSourceRefs}
                                activeRef={activeSourceRef}
                                onHoverRef={setHoveredRef}
                                onSelectRef={setSelectedRef}
                              />
                            </p>
                            <span className={`qw-pb-tone-badge qw-pb-tone-badge--${tone}`}>
                              {t(`workspace.playbooks.claimVerdict.${claim.verdict}`)}
                            </span>
                          </div>
                          <div className="qw-pb-claim-evidence-grid">
                            {claim.evidence_summary.length > 0 ? (
                              <div className="qw-pb-subbox">
                                <span className="qw-pb-mini-label">
                                  {t("workspace.playbooks.claims.supporting")}
                                </span>
                                <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                  {claim.evidence_summary.map((line, i) => (
                                    <li key={`${i}-${line.slice(0, 20)}`}>
                                      <PlaybookCitedText
                                        text={line}
                                        knownRefs={knownSourceRefs}
                                        activeRef={activeSourceRef}
                                        onHoverRef={setHoveredRef}
                                        onSelectRef={setSelectedRef}
                                      />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                            {claim.counter_evidence.length > 0 ? (
                              <div className="qw-pb-subbox">
                                <span className="qw-pb-mini-label">
                                  {t("workspace.playbooks.claims.counter")}
                                </span>
                                <ul className="qw-pb-bullets qw-pb-bullets--compact">
                                  {claim.counter_evidence.map((line, i) => (
                                    <li key={`${i}-${line.slice(0, 20)}`}>
                                      <PlaybookCitedText
                                        text={line}
                                        knownRefs={knownSourceRefs}
                                        activeRef={activeSourceRef}
                                        onHoverRef={setHoveredRef}
                                        onSelectRef={setSelectedRef}
                                      />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {content.detection ? (
                <PlaybookDetectionPanel detection={content.detection} />
              ) : null}

              {content.related.length > 0 ? (
                <div className="qw-pb-subsection" data-subsection="related">
                  <h3 className="qw-pb-subhead">{t("workspace.playbooks.relatedHeading")}</h3>
                  <ul className="qw-pb-related-list">
                    {content.related.map((rel, idx) => {
                      const rawHref = relatedHref ? relatedHref(rel.id) : null;
                      const safeHref = sanitizeRendererHref(rawHref, false);
                      return (
                        <li key={`${rel.id}-${idx}`} className="qw-pb-related-item">
                          {safeHref ? (
                            <RendererLink href={safeHref} className="qw-pb-related-id qw-spec-link">
                              {rel.id}
                            </RendererLink>
                          ) : (
                            <code className="qw-pb-inline-code">{rel.id}</code>
                          )}
                          <span className="qw-pb-related-why">
                            <PlaybookCitedText
                              text={rel.why}
                              knownRefs={knownSourceRefs}
                              activeRef={activeSourceRef}
                              onHoverRef={setHoveredRef}
                              onSelectRef={setSelectedRef}
                            />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {content.notes ? (
                <div className="qw-pb-subsection" data-subsection="notes">
                  <h3 className="qw-pb-subhead">{t("workspace.playbooks.notesHeading")}</h3>
                  <div className="qw-pb-notes-body">
                    {content.notes
                      .replace(/\r\n/g, "\n")
                      .split(/\n{2,}/)
                      .map((para, idx) => (
                        <p key={idx} className="qw-pb-note-para">
                          <PlaybookCitedText
                            text={para.trim()}
                            knownRefs={knownSourceRefs}
                            activeRef={activeSourceRef}
                            onHoverRef={setHoveredRef}
                            onSelectRef={setSelectedRef}
                          />
                        </p>
                      ))}
                  </div>
                </div>
              ) : null}

              {content.history.length > 0 ? (
                <details className="qw-pb-history" data-subsection="history">
                  <summary className="qw-pb-history-summary">
                    <span>{t("workspace.playbooks.historyHeading")}</span>
                    <span className="qw-meta-chip">
                      {t("workspace.playbooks.historyCount", { count: content.history.length })}
                    </span>
                  </summary>
                  <ol className="qw-pb-history-list">
                    {content.history.map((entry, idx) => (
                      <li key={`${entry.at}-${entry.action}-${idx}`} className="qw-pb-history-item">
                        <span className="qw-meta-period">{formatters.formatDate(entry.at)}</span>
                        <span className="qw-pb-history-action" data-action={entry.action}>
                          {entry.action}
                        </span>
                        <span className="qw-pb-history-text">{entry.summary}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              ) : null}
            </div>
          </section>

          {allExamples.length > 0 ? renderExamplesSection() : null}
        </>
      ) : detail ? (
        <>
          {detail.mechanismMd ? (
            <section className="qw-spec-section">
              <div className="qw-spec-rail">
                <h2 className="qw-spec-label">{t("workspace.playbooks.mechanismHeading")}</h2>
              </div>
              <div className="qw-spec-body">
                <WorkspaceMarkdown text={detail.mechanismMd} />
              </div>
            </section>
          ) : null}

          {detail.prerequisites && detail.prerequisites.length > 0 ? (
            <section className="qw-spec-section">
              <div className="qw-spec-rail">
                <h2 className="qw-spec-label">{t("workspace.playbooks.prerequisitesHeading")}</h2>
              </div>
              <div className="qw-spec-body">
                <ul className="qw-pb-bullets">
                  {detail.prerequisites.map((req, idx) => (
                    <li key={`${idx}-${req}`}>{req}</li>
                  ))}
                </ul>
              </div>
            </section>
          ) : null}

          {detail.steps && detail.steps.length > 0 ? (
            <section className="qw-spec-section">
              <div className="qw-spec-rail">
                <h2 className="qw-spec-label">{t("workspace.playbooks.stepsHeading")}</h2>
              </div>
              <div className="qw-spec-body">
                <ol className="qw-pb-steps">
                  {detail.steps.map((step, idx) => (
                    <li key={`${idx}-${step.title}`} className="qw-pb-step">
                      <div className="qw-pb-step-head">
                        <span className="qw-pb-step-num">#{idx + 1}</span>
                        <h3 className="qw-pb-step-title">{step.title}</h3>
                      </div>
                      <WorkspaceMarkdown text={step.detailMd} />
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          ) : null}

          {detail.boundaries && detail.boundaries.length > 0 ? (
            <section className="qw-spec-section">
              <div className="qw-spec-rail">
                <h2 className="qw-spec-label">{t("workspace.playbooks.boundariesHeading")}</h2>
              </div>
              <div className="qw-spec-body">
                <ul className="qw-pb-bullets">
                  {detail.boundaries.map((item, idx) => (
                    <li key={`${idx}-${item}`}>{item}</li>
                  ))}
                </ul>
              </div>
            </section>
          ) : null}

          {detail.risksMd ? (
            <section className="qw-spec-section">
              <div className="qw-spec-rail">
                <h2 className="qw-spec-label">{t("workspace.playbooks.risksHeading")}</h2>
              </div>
              <div className="qw-spec-body">
                <WorkspaceMarkdown text={detail.risksMd} />
              </div>
            </section>
          ) : null}

          {renderExamplesSection()}
        </>
      ) : null}
    </div>
  );
}
