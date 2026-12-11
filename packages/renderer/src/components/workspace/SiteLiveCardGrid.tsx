// Pure presentational SiteLiveCardGrid scoped under .qw-ui.
// Spec-sheet two-column layout: left sticky label rail + right thin-line rows.
// Objective hard data always precedes summary insights, with explicit official vs private layer separation
// and interactive [eN] evidence hover highlighting.

import { useMemo, useState } from "react";

import { RendererLink, useRendererContext } from "../../i18n.js";
import type {
  SiteLiveCardGridProps,
  SiteLiveFindingItem,
  SiteLiveMetricItem,
  SiteOperatorItem,
} from "../../workspaceTypes.js";
import {
  EvidenceChipList,
  EvidenceHighlightedText,
  InlineSparkline,
  joinClasses,
  normalizeEvidenceKey,
  normalizeSourceTone,
  shouldTriggerInspectClick,
  sourceLayerLabel,
  useMergedWorkspaceFormatters,
  WorkspaceSiteBadge,
} from "./WorkspacePrimitives.js";
import { formatTimelineDiffLabel } from "./SiteTimelineFeed.js";

function collectEvidenceKeySet(
  evidence?: readonly { id?: string; ref?: string; label: string }[],
): ReadonlySet<string> {
  if (!evidence || evidence.length === 0) return new Set<string>();
  return new Set(evidence.map((ev, idx) => normalizeEvidenceKey(ev, idx).toLowerCase()));
}

export function SiteLiveCardGrid({
  site,
  metrics,
  findings,
  summaryInsights,
  recentChanges,
  operators,
  privateFindings,
  showPrivateSection,
  onInspect,
  onPeek,
  headerMetaSlot,
  cellActionSlot,
  sharedWatchBadgeSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  changesNoticeSlot,
  formatters: formatterOverrides,
  className,
}: SiteLiveCardGridProps) {
  const { t } = useRendererContext();
  const formatters = useMergedWorkspaceFormatters(formatterOverrides);
  const [hoveredRef, setHoveredRef] = useState<string | null>(null);

  const displayHost = site.displayHost || site.host;
  const sitePeriod = site.period ? formatters.formatMonth(site.period) : null;
  const hasPrivate = Boolean(privateFindings && privateFindings.length > 0);
  const renderPrivateLayer = showPrivateSection ?? privateFindings !== undefined;

  const findingGroups = useMemo(() => {
    const groups = new Map<string, SiteLiveFindingItem[]>();
    const defaultHeading = t("workspace.liveCard.findingsHeading");
    for (const item of findings) {
      const key = item.section?.trim() || defaultHeading;
      const list = groups.get(key);
      if (list) list.push(item);
      else groups.set(key, [item]);
    }
    return Array.from(groups.entries());
  }, [findings, t]);

  const renderMetricRow = (metric: SiteLiveMetricItem) => {
    const tone = normalizeSourceTone(metric.source ?? "official");
    const period = metric.period ? formatters.formatMonth(metric.period) : null;
    const evKeys = collectEvidenceKeySet(metric.evidence);
    return (
      <article
        key={metric.id}
        className={joinClasses("qw-spec-row", onInspect && "qw-spec-row--interactive")}
        data-layer={tone}
        onClick={
          onInspect
            ? (event) => {
                if (!shouldTriggerInspectClick(event)) return;
                onInspect({ kind: "live_metric", host: site.host, metric });
              }
            : undefined
        }
      >
        <div className="qw-spec-row-top">
          <span className="qw-spec-metric-label">{metric.label}</span>
          <div className="qw-spec-row-meta">
            {period ? (
              <span className="qw-meta-period">
                {t("workspace.liveCard.asOf", { period })}
              </span>
            ) : null}
          </div>
        </div>
        <div className="qw-spec-metric-main">
          <span className="qw-spec-metric-value">
            <EvidenceHighlightedText
              text={metric.value}
              highlightedRef={hoveredRef}
              itemEvidenceKeys={evKeys}
            />
          </span>
          {metric.delta ? (
            <span className={`qw-delta-tag qw-delta-tag--${metric.deltaTone ?? "neutral"}`}>
              {metric.delta}
            </span>
          ) : null}
          {metric.sparkline && metric.sparkline.length >= 2 ? (
            <InlineSparkline
              values={metric.sparkline}
              label={t("workspace.matrix.sparklineAria", { host: displayHost })}
            />
          ) : null}
        </div>
        {metric.evidence && metric.evidence.length > 0 ? (
          <div className="qw-spec-row-foot">
            <EvidenceChipList
              evidence={metric.evidence}
              contextId={metric.id}
              highlightedRef={hoveredRef}
              onHoverRef={setHoveredRef}
              onInspect={onInspect}
            />
          </div>
        ) : null}
      </article>
    );
  };

  const renderFindingRow = (finding: SiteLiveFindingItem) => {
    const tone = normalizeSourceTone(finding.source);
    const period = finding.period ? formatters.formatMonth(finding.period) : null;
    const evKeys = collectEvidenceKeySet(finding.evidence);
    const actionNode = cellActionSlot?.(finding);

    return (
      <article
        key={finding.id}
        className={joinClasses("qw-spec-row", onInspect && "qw-spec-row--interactive")}
        data-layer={tone}
        onClick={
          onInspect
            ? (event) => {
                if (!shouldTriggerInspectClick(event)) return;
                onInspect({ kind: "live_finding", host: site.host, finding });
              }
            : undefined
        }
      >
        <div className="qw-spec-row-top">
          <div className="qw-spec-row-heading">
            <h3 className="qw-spec-row-title">{finding.label}</h3>
            {finding.displayValue ? (
              <span className="qw-spec-row-value">{finding.displayValue}</span>
            ) : null}
          </div>
          <div className="qw-spec-row-meta">
            <span className="qw-source-tag" data-layer={tone}>
              {sourceLayerLabel(finding.source, t)}
            </span>
            {period ? (
              <span className="qw-meta-period">
                {t("workspace.liveCard.asOf", { period })}
              </span>
            ) : null}
            {actionNode ? (
              <div
                className="qw-spec-row-action"
                onClick={(event) => event.stopPropagation()}
              >
                {actionNode}
              </div>
            ) : null}
          </div>
        </div>

        <p className="qw-spec-row-summary">
          <EvidenceHighlightedText
            text={finding.summary}
            highlightedRef={hoveredRef}
            itemEvidenceKeys={evKeys}
          />
        </p>

        {finding.evidence.length > 0 ? (
          <div className="qw-spec-row-foot">
            <EvidenceChipList
              evidence={finding.evidence}
              contextId={finding.id}
              highlightedRef={hoveredRef}
              onHoverRef={setHoveredRef}
              onInspect={onInspect}
            />
          </div>
        ) : null}
      </article>
    );
  };

  const renderOperatorRow = (operator: SiteOperatorItem, idx: number) => {
    const period = operator.period ? formatters.formatMonth(operator.period) : null;
    const evKeys = collectEvidenceKeySet(operator.evidence);
    return (
      <article
        key={`${operator.name}-${operator.tier}-${idx}`}
        className={joinClasses("qw-spec-row", onInspect && "qw-spec-row--interactive")}
        data-attribution-tier={operator.tier}
        onClick={
          onInspect
            ? (event) => {
                if (!shouldTriggerInspectClick(event)) return;
                onInspect({ kind: "live_operator", host: site.host, operator });
              }
            : undefined
        }
      >
        <div className="qw-spec-row-top">
          <div className="qw-spec-row-heading">
            {operator.href ? (
              <RendererLink
                href={operator.href}
                className="qw-spec-row-title qw-spec-link"
                onClick={(event) => event.stopPropagation()}
              >
                {operator.name}
              </RendererLink>
            ) : (
              <h3 className="qw-spec-row-title">{operator.name}</h3>
            )}
            <span className={`qw-tier-badge qw-tier-badge--${operator.tier}`}>
              {t(`workspace.liveCard.operatorTier.${operator.tier}`)}
            </span>
          </div>
          {period ? (
            <span className="qw-meta-period">
              {t("workspace.liveCard.asOf", { period })}
            </span>
          ) : null}
        </div>
        {operator.summary ? (
          <p className="qw-spec-row-summary">
            <EvidenceHighlightedText
              text={operator.summary}
              highlightedRef={hoveredRef}
              itemEvidenceKeys={evKeys}
            />
          </p>
        ) : null}
        {operator.evidence.length > 0 ? (
          <div className="qw-spec-row-foot">
            <EvidenceChipList
              evidence={operator.evidence}
              contextId={`operator:${operator.name}`}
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
    <div className={joinClasses("qw-ui qw-live-card", className)}>
      <header className="qw-live-head">
        <div className="qw-live-head-main">
          <div className="qw-live-ident">
            <WorkspaceSiteBadge host={site.host} size="lg" />
            <div>
              <div className="qw-live-title-row">
                <h1 className="qw-live-title">{site.title || displayHost}</h1>
                {sitePeriod ? (
                  <span className="qw-source-tag" data-layer="official">
                    {t("workspace.liveCard.asOf", { period: sitePeriod })}
                  </span>
                ) : null}
                <span className="qw-meta-chip">
                  {t(
                    hasPrivate
                      ? "workspace.liveCard.sourceMixed"
                      : "workspace.liveCard.sourceOfficial",
                  )}
                </span>
                {site.category ? <span className="qw-meta-chip">{site.category}</span> : null}
                {sharedWatchBadgeSlot ? (
                  <div className="qw-shared-watch-slot">{sharedWatchBadgeSlot}</div>
                ) : null}
              </div>
              {site.title && site.title !== displayHost ? (
                <p className="qw-live-host">{displayHost}</p>
              ) : null}
              {site.summary ? <p className="qw-live-summary">{site.summary}</p> : null}
            </div>
          </div>

          <div className="qw-live-head-actions">
            {onPeek ? (
              <button
                type="button"
                className="qw-btn-subtle"
                onClick={() =>
                  onPeek({
                    kind: "site",
                    host: site.host,
                    slug: site.slug ?? null,
                    title: site.title || displayHost,
                    summary: site.summary ?? null,
                    period: site.period ?? null,
                  })
                }
              >
                {t("workspace.liveCard.peek")}
              </button>
            ) : null}
            {headerMetaSlot}
            {actionBridgeSlot ? (
              <div className="qw-action-bridge-slot">{actionBridgeSlot}</div>
            ) : null}
          </div>
        </div>
      </header>

      {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}

      {/* 1. Objective hard metrics (strictly above summary insights) */}
      {metrics && metrics.length > 0 ? (
        <section className="qw-spec-section" data-section-kind="metrics">
          <div className="qw-spec-rail">
            <h2 className="qw-spec-label">{t("workspace.liveCard.metricsHeading")}</h2>
          </div>
          <div className="qw-spec-body qw-spec-metrics-grid">
            {metrics.map((metric) => renderMetricRow(metric))}
          </div>
        </section>
      ) : null}

      {/* 2. Official structured observations (objective facts before synthesis) */}
      {findingGroups.length === 0 ? (
        <section className="qw-spec-section" data-section-kind="findings">
          <div className="qw-spec-rail">
            <h2 className="qw-spec-label">{t("workspace.liveCard.findingsHeading")}</h2>
          </div>
          <div className="qw-spec-body">
            <p className="qw-spec-empty">{t("workspace.liveCard.findingsEmpty")}</p>
          </div>
        </section>
      ) : (
        findingGroups.map(([sectionTitle, sectionFindings]) => (
          <section key={sectionTitle} className="qw-spec-section" data-section-kind="findings">
            <div className="qw-spec-rail">
              <h2 className="qw-spec-label">{sectionTitle}</h2>
            </div>
            <div className="qw-spec-body qw-spec-rows">
              {sectionFindings.map((finding) => renderFindingRow(finding))}
            </div>
          </section>
        ))
      )}

      {/* 3. Summary insights (strictly below objective hard data) */}
      {summaryInsights && summaryInsights.length > 0 ? (
        <section className="qw-spec-section" data-section-kind="insights">
          <div className="qw-spec-rail">
            <h2 className="qw-spec-label">{t("workspace.liveCard.insightsHeading")}</h2>
          </div>
          <div className="qw-spec-body qw-spec-rows">
            {summaryInsights.map((insight, idx) => {
              const evKeys = collectEvidenceKeySet(insight.evidence);
              const period = insight.period ? formatters.formatMonth(insight.period) : null;
              return (
                <article key={insight.id ?? `insight-${idx}`} className="qw-spec-row qw-spec-row--insight">
                  {insight.heading || period ? (
                    <div className="qw-spec-row-top">
                      {insight.heading ? (
                        <h3 className="qw-spec-row-title">{insight.heading}</h3>
                      ) : (
                        <span />
                      )}
                      {period ? (
                        <span className="qw-meta-period">
                          {t("workspace.liveCard.asOf", { period })}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  <p className="qw-spec-row-summary">
                    <EvidenceHighlightedText
                      text={insight.body}
                      highlightedRef={hoveredRef}
                      itemEvidenceKeys={evKeys}
                    />
                  </p>
                  {insight.evidence && insight.evidence.length > 0 ? (
                    <div className="qw-spec-row-foot">
                      <EvidenceChipList
                        evidence={insight.evidence}
                        contextId={insight.id ?? `insight-${idx}`}
                        highlightedRef={hoveredRef}
                        onHoverRef={setHoveredRef}
                        onInspect={onInspect}
                      />
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 4. Recent changes preview */}
      {(recentChanges !== undefined || changesNoticeSlot) ? (
        <section className="qw-spec-section" data-section-kind="changes">
          <div className="qw-spec-rail">
            <h2 className="qw-spec-label">{t("workspace.liveCard.changesHeading")}</h2>
          </div>
          <div className="qw-spec-body qw-spec-rows">
            {changesNoticeSlot ? <div className="qw-changes-notice">{changesNoticeSlot}</div> : null}
            {recentChanges && recentChanges.length > 0 ? (
              recentChanges.map((diff) => {
                const tone = normalizeSourceTone(diff.source ?? "official");
                const evKeys = collectEvidenceKeySet(diff.evidence);
                return (
                  <article
                    key={diff.id}
                    className={joinClasses("qw-spec-row", onInspect && "qw-spec-row--interactive")}
                    data-layer={tone}
                    onClick={
                      onInspect
                        ? (event) => {
                            if (!shouldTriggerInspectClick(event)) return;
                            onInspect({ kind: "timeline_item", item: diff });
                          }
                        : undefined
                    }
                  >
                    <div className="qw-spec-row-top">
                      <div className="qw-spec-row-heading">
                        <span className="qw-spec-row-title">
                          {diff.questionOrMetric || formatTimelineDiffLabel(diff, t)}
                        </span>
                        <span className="qw-source-tag" data-layer={tone}>
                          {sourceLayerLabel(diff.source ?? "official", t)}
                        </span>
                      </div>
                      <span className="qw-meta-period">
                        {formatters.formatMonth(diff.period)}
                      </span>
                    </div>
                    <p className="qw-spec-row-summary">
                      <EvidenceHighlightedText
                        text={diff.summary}
                        highlightedRef={hoveredRef}
                        itemEvidenceKeys={evKeys}
                      />
                    </p>
                    {diff.beforeText || diff.afterText ? (
                      <p className="qw-shift-line">
                        <span>{diff.beforeText ?? "-"}</span>
                        <span className="qw-shift-arrow" aria-hidden="true">
                          -&gt;
                        </span>
                        <span>{diff.afterText ?? "-"}</span>
                      </p>
                    ) : null}
                    {diff.evidence && diff.evidence.length > 0 ? (
                      <div className="qw-spec-row-foot">
                        <EvidenceChipList
                          evidence={diff.evidence}
                          contextId={diff.id}
                          highlightedRef={hoveredRef}
                          onHoverRef={setHoveredRef}
                          onInspect={onInspect}
                        />
                      </div>
                    ) : null}
                  </article>
                );
              })
            ) : !changesNoticeSlot ? (
              <p className="qw-spec-empty">{t("workspace.liveCard.changesEmpty")}</p>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* 5. Site attribution signals */}
      {operators !== undefined ? (
        <section className="qw-spec-section" data-section-kind="operators">
          <div className="qw-spec-rail">
            <h2 className="qw-spec-label">{t("workspace.liveCard.operatorsHeading")}</h2>
            <p className="qw-spec-rail-note">{t("workspace.liveCard.operatorsNote")}</p>
          </div>
          <div className="qw-spec-body qw-spec-rows">
            {operators.length === 0 ? (
              <p className="qw-spec-empty">{t("workspace.liveCard.operatorsEmpty")}</p>
            ) : (
              operators.map((op, idx) => renderOperatorRow(op, idx))
            )}
          </div>
        </section>
      ) : null}

      {/* 6. Explicit physical separator between Official Layer and Private / Local Layer */}
      {renderPrivateLayer ? (
        <div className="qw-live-private-zone" data-layer-zone="private">
          <div className="qw-live-layer-divider" role="separator">
            <span className="qw-live-layer-divider-label">
              {t("workspace.liveCard.privateLayerDivider")}
            </span>
          </div>
          <section className="qw-spec-section qw-spec-section--private" data-section-kind="private">
            <div className="qw-spec-rail">
              <h2 className="qw-spec-label">{t("workspace.liveCard.privateHeading")}</h2>
            </div>
            <div className="qw-spec-body qw-spec-rows">
              {!privateFindings || privateFindings.length === 0 ? (
                <p className="qw-spec-empty">{t("workspace.liveCard.privateEmpty")}</p>
              ) : (
                privateFindings.map((finding) => renderFindingRow(finding))
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
