// Pure presentational PlaybookCardView scoped under .qw-ui.
// Supports both list/grid overview and spec-sheet detail view with candidate-pool prevalence bars,
// tracking-pool growth/crash/rebound bars, cutoff month and external-factors disclaimer,
// and two-column positive benchmark vs decline/rebound example comparisons.

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";

import { RendererLink, useRendererContext } from "../../i18n.js";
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

function toPercentageValue(raw: number | null | undefined, scale: "ratio" | "percent"): number | null {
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
  onSelectPlaybook,
  onInspect,
  onPeek,
  statusSelectorSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  formatters: formatterOverrides,
  className,
}: PlaybookCardViewProps) {
  const { t } = useRendererContext();
  const formatters = useMergedWorkspaceFormatters(formatterOverrides);
  const [hoveredRef, setHoveredRef] = useState<string | null>(null);

  const resolvedMode: "list" | "detail" =
    mode ?? (playbook ? "detail" : "list");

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

              const cardInner = (
                <div className="qw-pb-item-grid">
                  <div className="qw-pb-item-main">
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

                  <div className="qw-pb-item-stats">
                    {item.latestStats ? (
                      <PlaybookStatsPanel
                        stats={item.latestStats}
                        statsScale={statsScale}
                        compact
                        formatters={formatters}
                      />
                    ) : (
                      <span className="qw-meta-period">{t("workspace.playbooks.noStats")}</span>
                    )}
                  </div>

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
        className={joinClasses(
          "qw-pb-example",
          onInspect && "qw-pb-example--interactive",
        )}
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
          <div>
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

          <div className="qw-pb-detail-actions">
            {statusSelectorSlot ? (
              <div className="qw-status-selector-slot">{statusSelectorSlot}</div>
            ) : null}
            {actionBridgeSlot ? (
              <div className="qw-action-bridge-slot">{actionBridgeSlot}</div>
            ) : null}
          </div>
        </div>
      </header>

      <section className="qw-spec-section">
        <div className="qw-spec-rail">
          <h2 className="qw-spec-label">{t("workspace.playbooks.summaryHeading")}</h2>
        </div>
        <div className="qw-spec-body">
          <p className="qw-pb-overview-text">{playbook.summary}</p>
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

      {detail ? (
        <>
          <section className="qw-spec-section">
            <div className="qw-spec-rail">
              <h2 className="qw-spec-label">{t("workspace.playbooks.mechanismHeading")}</h2>
            </div>
            <div className="qw-spec-body">
              <WorkspaceMarkdown text={detail.mechanismMd} />
            </div>
          </section>

          {detail.prerequisites.length > 0 ? (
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

          {detail.steps.length > 0 ? (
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

          {detail.boundaries.length > 0 ? (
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
        </>
      ) : null}
    </div>
  );
}
