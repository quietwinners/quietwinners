// Pure presentational SiteTimelineFeed scoped under .qw-ui.
// Supports pricing_changed (3-column structuredDiff table), pricing_variants_detected
// (suspected_ab_test vs regional_or_variant_pricing), collapsible pricing_promo_detected,
// objective public diffs, graceful neutral fallback for unknown future diff_type values,
// objective vs project-context insight split, "New since your last visit" divider,
// [eN] hover evidence highlighting, and dual-pane split triage with keyboard navigation.

import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useMemo, useState, type KeyboardEvent } from "react";

import { RendererLink, useRendererContext } from "../../i18n.js";
import type {
  SiteTimelineFeedProps,
  SiteTimelineItem,
  StructuredPricingDiff,
} from "../../workspaceTypes.js";
import {
  EvidenceChipList,
  EvidenceHighlightedText,
  joinClasses,
  normalizeEvidenceKey,
  normalizeSourceTone,
  sourceLayerLabel,
  useMergedWorkspaceFormatters,
  WorkspaceSiteBadge,
} from "./WorkspacePrimitives.js";

export type TimelineDiffTone = "signal" | "pending" | "data" | "accent" | "muted" | "neutral";

export interface ClassifiedTimelineDiff {
  known: boolean;
  tone: TimelineDiffTone;
  lowPriority: boolean;
  messageKey: string;
  fallbackLabel: string;
}

const KNOWN_DIFF_META: Readonly<Record<string, Omit<ClassifiedTimelineDiff, "known" | "fallbackLabel">>> = {
  pricing_changed: {
    tone: "signal",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.pricing_changed",
  },
  pricing_variants_detected: {
    tone: "pending",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.pricing_variants_detected",
  },
  pricing_promo_detected: {
    tone: "muted",
    lowPriority: true,
    messageKey: "workspace.timeline.diffType.pricing_promo_detected",
  },
  traffic_surge: {
    tone: "data",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.traffic_surge",
  },
  traffic_drop: {
    tone: "signal",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.traffic_drop",
  },
  new_entrant: {
    tone: "data",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.new_entrant",
  },
  rank_jump: {
    tone: "data",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.rank_jump",
  },
  crash_watch_entered: {
    tone: "signal",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.crash_watch_entered",
  },
  site_down: {
    tone: "signal",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.site_down",
  },
  sitemap_surge: {
    tone: "data",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.sitemap_surge",
  },
  blindspot: {
    tone: "accent",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.blindspot",
  },
  playbook_alert: {
    tone: "signal",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.playbook_alert",
  },
};

function safeDiffTypeAttr(diffType: string): string {
  const trimmed = diffType.trim();
  return /^[A-Za-z0-9_.:-]{1,64}$/.test(trimmed) ? trimmed : "custom";
}

function humanizeUnknownDiffType(diffType: string): string {
  const cleaned = diffType
    .trim()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Classifies known and future unknown diff_type values into safe visual metadata.
 */
export function classifyTimelineDiffType(diffType: string): ClassifiedTimelineDiff {
  const key = diffType.trim();
  const known = KNOWN_DIFF_META[key];
  if (known) {
    return {
      known: true,
      ...known,
      fallbackLabel: key,
    };
  }
  return {
    known: false,
    tone: "neutral",
    lowPriority: false,
    messageKey: "workspace.timeline.diffType.fallback",
    fallbackLabel: humanizeUnknownDiffType(key),
  };
}

/**
 * Deterministically computes where to insert the "New since your last visit" divider.
 * Returns the 0-based boundary count of new items at the top of `items`, or -1 when no divider applies.
 */
export function computeNewSinceDividerIndex(
  items: readonly SiteTimelineItem[],
  lastVisitAt?: string | null,
): number {
  if (items.length === 0) return -1;

  const hasExplicitFlags = items.some((item) => item.isNewAfterDivider === true);
  if (hasExplicitFlags) {
    let lastNewIdx = -1;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i]!.isNewAfterDivider === true) {
        lastNewIdx = i;
      }
    }
    return lastNewIdx >= 0 ? lastNewIdx + 1 : -1;
  }

  if (!lastVisitAt) return -1;
  const threshold = Date.parse(lastVisitAt);
  if (!Number.isFinite(threshold)) return -1;

  let newCount = 0;
  for (const item of items) {
    if (!item.occurredAt) break;
    const ts = Date.parse(item.occurredAt);
    if (!Number.isFinite(ts) || ts <= threshold) break;
    newCount += 1;
  }
  return newCount > 0 ? newCount : -1;
}

/**
 * Pure keyboard triage helper for ArrowUp/ArrowDown/j/k navigation.
 */
export function resolveNextTimelineSelection(
  items: readonly SiteTimelineItem[],
  currentId: string | null,
  key: string,
): SiteTimelineItem | null {
  if (items.length === 0) return null;
  const idx = currentId ? items.findIndex((item) => item.id === currentId) : -1;
  if (key === "ArrowDown" || key === "j" || key === "J") {
    const nextIdx = idx < 0 ? 0 : Math.min(items.length - 1, idx + 1);
    return items[nextIdx] ?? null;
  }
  if (key === "ArrowUp" || key === "k" || key === "K") {
    const nextIdx = idx < 0 ? 0 : Math.max(0, idx - 1);
    return items[nextIdx] ?? null;
  }
  return null;
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const tag =
    "tagName" in target && typeof target.tagName === "string"
      ? target.tagName.toUpperCase()
      : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if ("isContentEditable" in target && target.isContentEditable === true) return true;
  return false;
}

function StructuredPricingTable({ diff }: { diff: StructuredPricingDiff }) {
  const { t } = useRendererContext();
  if (!diff.rows || diff.rows.length === 0) return null;

  return (
    <div className="qw-pricing-diff">
      {diff.headline ? <p className="qw-pricing-diff-headline">{diff.headline}</p> : null}
      <div className="qw-pricing-diff-scroll">
        <table className="qw-pricing-diff-table">
          <thead>
            <tr>
              <th scope="col">{t("workspace.timeline.pricingTable.plan")}</th>
              <th scope="col">{t("workspace.timeline.pricingTable.before")}</th>
              <th scope="col">{t("workspace.timeline.pricingTable.after")}</th>
            </tr>
          </thead>
          <tbody>
            {diff.rows.map((row, idx) => (
              <tr
                key={`${row.plan}-${idx}`}
                data-change-kind={row.changeKind ?? "changed"}
              >
                <th scope="row" className="qw-pricing-plan">
                  {row.plan}
                </th>
                <td className="qw-pricing-before">{row.before ?? "-"}</td>
                <td className="qw-pricing-after">{row.after ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SiteTimelineFeed({
  items,
  layout = "split",
  selectedId,
  defaultSelectedId,
  onSelect,
  lastVisitAt,
  collapseLowPriorityPromos = true,
  onInspect,
  topAlertSlot,
  filterBarSlot,
  itemActionSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  emptySlot,
  formatters: formatterOverrides,
  className,
}: SiteTimelineFeedProps) {
  const { t, ScrollContainer } = useRendererContext();
  const formatters = useMergedWorkspaceFormatters(formatterOverrides);
  const [hoveredRef, setHoveredRef] = useState<string | null>(null);
  const [showPromos, setShowPromos] = useState(false);

  const { primaryItems, promoItems } = useMemo(() => {
    if (!collapseLowPriorityPromos) {
      return { primaryItems: items, promoItems: [] as SiteTimelineItem[] };
    }
    const primary: SiteTimelineItem[] = [];
    const promos: SiteTimelineItem[] = [];
    for (const item of items) {
      if (classifyTimelineDiffType(item.diffType).lowPriority) {
        promos.push(item);
      } else {
        primary.push(item);
      }
    }
    return { primaryItems: primary, promoItems: promos };
  }, [items, collapseLowPriorityPromos]);

  const visibleItems = useMemo(
    () => (showPromos ? [...primaryItems, ...promoItems] : primaryItems),
    [primaryItems, promoItems, showPromos],
  );

  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(
    () => defaultSelectedId ?? visibleItems[0]?.id ?? null,
  );
  const activeSelectedId = selectedId !== undefined ? selectedId : internalSelectedId;

  const selectedItem = useMemo(() => {
    if (activeSelectedId) {
      const foundVisible = visibleItems.find((item) => item.id === activeSelectedId);
      if (foundVisible) return foundVisible;
      if (selectedId !== undefined) {
        const foundAny = items.find((item) => item.id === activeSelectedId);
        if (foundAny) return foundAny;
      }
    }
    return visibleItems[0] ?? null;
  }, [visibleItems, items, activeSelectedId, selectedId]);

  const dividerIndex = useMemo(
    () => computeNewSinceDividerIndex(visibleItems, lastVisitAt),
    [visibleItems, lastVisitAt],
  );

  const selectItem = (item: SiteTimelineItem) => {
    if (selectedId === undefined) {
      setInternalSelectedId(item.id);
    }
    onSelect?.(item.id, item);
  };

  const handleQueueKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isEditableKeyboardTarget(event.target)) return;
    if (
      event.key === "ArrowDown" ||
      event.key === "ArrowUp" ||
      event.key === "j" ||
      event.key === "J" ||
      event.key === "k" ||
      event.key === "K"
    ) {
      const next = resolveNextTimelineSelection(
        visibleItems,
        selectedItem?.id ?? null,
        event.key,
      );
      if (next && next.id !== selectedItem?.id) {
        event.preventDefault();
        selectItem(next);
      }
    }
  };

  const badgeLabelForItem = (item: SiteTimelineItem): string => {
    const meta = classifyTimelineDiffType(item.diffType);
    if (item.diffType === "pricing_variants_detected") {
      if (item.variantKind === "suspected_ab_test") {
        return t("workspace.timeline.variant.suspected_ab_test");
      }
      if (item.variantKind === "regional_or_variant_pricing") {
        return t("workspace.timeline.variant.regional_or_variant_pricing");
      }
      return t("workspace.timeline.variant.default");
    }
    if (meta.known) {
      return t(meta.messageKey);
    }
    const base = t(meta.messageKey);
    return meta.fallbackLabel ? `${base}: ${meta.fallbackLabel}` : base;
  };

  const renderDetailCard = (item: SiteTimelineItem) => {
    const meta = classifyTimelineDiffType(item.diffType);
    const badgeText = badgeLabelForItem(item);
    const periodLabel = formatters.formatMonth(item.period);
    const sourceTone = normalizeSourceTone(item.source ?? "official");
    const evidence = item.evidence ?? [];
    const evKeys = new Set(evidence.map((ev, idx) => normalizeEvidenceKey(ev, idx).toLowerCase()));
    const actionsNode = itemActionSlot?.(item);
    const bridgeNode =
      typeof actionBridgeSlot === "function" ? actionBridgeSlot(item) : actionBridgeSlot;

    return (
      <article
        className="qw-timeline-detail-card"
        data-diff-type={safeDiffTypeAttr(item.diffType)}
        data-diff-known={meta.known ? "true" : "false"}
        data-diff-tone={meta.tone}
      >
        <header className="qw-timeline-detail-head">
          <div className="qw-timeline-detail-ident">
            <WorkspaceSiteBadge host={item.host} size="md" />
            <div>
              <div className="qw-timeline-detail-title-row">
                {item.siteHref ? (
                  <RendererLink href={item.siteHref} className="qw-timeline-host qw-spec-link">
                    {item.host}
                  </RendererLink>
                ) : (
                  <h3 className="qw-timeline-host">{item.host}</h3>
                )}
                <span className={`qw-diff-badge qw-diff-badge--${meta.tone}`}>
                  {badgeText}
                </span>
                {item.archived ? (
                  <span className="qw-meta-chip">{t("workspace.timeline.archived")}</span>
                ) : null}
              </div>
              <div className="qw-timeline-detail-meta">
                {item.projectTag ? (
                  <span className="qw-project-tag">
                    <span
                      className="qw-project-dot"
                      style={item.projectTag.color ? { backgroundColor: item.projectTag.color } : undefined}
                      aria-hidden="true"
                    />
                    <span>{item.projectTag.name}</span>
                  </span>
                ) : null}
                {item.questionOrMetric ? (
                  <span className="qw-timeline-metric-name">{item.questionOrMetric}</span>
                ) : null}
                <span className="qw-source-tag" data-layer={sourceTone}>
                  {sourceLayerLabel(item.source ?? "official", t)}
                </span>
                <span className="qw-meta-period">
                  {t("workspace.timeline.asOf", { period: periodLabel })}
                </span>
              </div>
            </div>
          </div>

          {onInspect ? (
            <button
              type="button"
              className="qw-btn-subtle"
              onClick={() => onInspect({ kind: "timeline_item", item })}
            >
              {t("workspace.liveCard.inspect")}
            </button>
          ) : null}
        </header>

        <p className="qw-timeline-detail-summary">
          <EvidenceHighlightedText
            text={item.summary}
            highlightedRef={hoveredRef}
            itemEvidenceKeys={evKeys}
          />
        </p>

        {item.beforeText || item.afterText ? (
          <div className="qw-timeline-shift-box">
            <span className="qw-timeline-shift-label">
              {t("workspace.timeline.beforeAfterLabel")}
            </span>
            <div className="qw-shift-line">
              <span className="qw-shift-before">{item.beforeText ?? "-"}</span>
              <span className="qw-shift-arrow" aria-hidden="true">
                -&gt;
              </span>
              <span className="qw-shift-after">{item.afterText ?? "-"}</span>
            </div>
          </div>
        ) : null}

        {item.structuredDiff && item.structuredDiff.rows.length > 0 ? (
          <StructuredPricingTable diff={item.structuredDiff} />
        ) : null}

        {/* Physical visual split between Objective Event Analysis and Project-Context Takeaway */}
        {item.objectiveInsight || item.contextTakeaway ? (
          <div className="qw-timeline-insights">
            {item.objectiveInsight ? (
              <div className="qw-timeline-insight-objective" data-insight-layer="objective">
                <h4 className="qw-timeline-insight-heading">
                  {t("workspace.timeline.objectiveInsightHeading")}
                </h4>
                <p className="qw-timeline-insight-body">
                  <EvidenceHighlightedText
                    text={item.objectiveInsight}
                    highlightedRef={hoveredRef}
                    itemEvidenceKeys={evKeys}
                  />
                </p>
              </div>
            ) : null}

            {item.contextTakeaway ? (
              <div className="qw-timeline-insight-context" data-insight-layer="context">
                <h4 className="qw-timeline-insight-heading">
                  {t("workspace.timeline.contextTakeawayHeading")}
                </h4>
                <p className="qw-timeline-insight-body">
                  <EvidenceHighlightedText
                    text={item.contextTakeaway}
                    highlightedRef={hoveredRef}
                    itemEvidenceKeys={evKeys}
                  />
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {evidence.length > 0 ? (
          <div className="qw-timeline-evidence">
            <h4 className="qw-timeline-evidence-heading">
              {t("workspace.timeline.evidenceHeading")}
            </h4>
            <EvidenceChipList
              evidence={evidence}
              contextId={item.id}
              highlightedRef={hoveredRef}
              onHoverRef={setHoveredRef}
              onInspect={onInspect}
              showExcerpt
            />
          </div>
        ) : null}

        {actionsNode || bridgeNode ? (
          <footer className="qw-timeline-detail-foot">
            {actionsNode ? <div className="qw-timeline-item-actions">{actionsNode}</div> : null}
            {bridgeNode ? <div className="qw-action-bridge-slot">{bridgeNode}</div> : null}
          </footer>
        ) : null}
      </article>
    );
  };

  const renderQueueRow = (item: SiteTimelineItem) => {
    const meta = classifyTimelineDiffType(item.diffType);
    const selected = selectedItem?.id === item.id;
    const badgeText = badgeLabelForItem(item);
    const periodLabel = formatters.formatMonth(item.period);
    const shiftLine =
      item.beforeText || item.afterText
        ? `${item.beforeText ?? "-"} -> ${item.afterText ?? "-"}`
        : item.summary;

    return (
      <button
        type="button"
        role="option"
        aria-selected={selected}
        data-timeline-item-id={item.id}
        data-diff-type={safeDiffTypeAttr(item.diffType)}
        className={joinClasses(
          "qw-timeline-row",
          selected && "is-selected",
          item.archived && "is-archived",
          meta.lowPriority && "is-low-priority",
        )}
        onClick={() => selectItem(item)}
      >
        <div className="qw-timeline-row-top">
          <div className="qw-timeline-row-ident">
            {item.projectTag ? (
              <span
                className="qw-project-dot"
                title={item.projectTag.name}
                style={item.projectTag.color ? { backgroundColor: item.projectTag.color } : undefined}
                aria-hidden="true"
              />
            ) : null}
            <WorkspaceSiteBadge host={item.host} size="sm" />
            <span className="qw-timeline-row-host">{item.host}</span>
          </div>
          <span className={`qw-diff-badge qw-diff-badge--${meta.tone}`}>
            {badgeText}
          </span>
        </div>

        <p className="qw-timeline-row-summary">{shiftLine}</p>

        <div className="qw-timeline-row-foot">
          <span className="qw-meta-period">{periodLabel}</span>
          {item.archived ? (
            <span className="qw-timeline-row-archived">{t("workspace.timeline.archived")}</span>
          ) : null}
        </div>
      </button>
    );
  };

  return (
    <div
      className={joinClasses(
        "qw-ui qw-timeline",
        layout === "list" && "qw-timeline--list",
        className,
      )}
    >
      {topAlertSlot ? <div className="qw-timeline-alert">{topAlertSlot}</div> : null}
      {filterBarSlot ? <div className="qw-timeline-filters">{filterBarSlot}</div> : null}
      {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}

      {items.length === 0 ? (
        emptySlot ?? (
          <div className="qw-empty-state" role="status">
            <h3 className="qw-empty-title">{t("workspace.timeline.emptyTitle")}</h3>
            <p className="qw-empty-body">{t("workspace.timeline.emptyBody")}</p>
          </div>
        )
      ) : layout === "list" ? (
        <div className="qw-timeline-list-stack">
          {visibleItems.map((item, idx) => (
            <Fragment key={item.id}>
              {renderDetailCard(item)}
              {dividerIndex === idx + 1 ? (
                <div className="qw-timeline-divider" role="separator">
                  <span className="qw-timeline-divider-label">
                    {t("workspace.timeline.newSinceLastVisit")}
                  </span>
                </div>
              ) : null}
            </Fragment>
          ))}
          {promoItems.length > 0 ? (
            <div className="qw-timeline-promo-toggle-wrap">
              <button
                type="button"
                className="qw-timeline-promo-toggle"
                aria-expanded={showPromos}
                onClick={() => setShowPromos((prev) => !prev)}
              >
                {showPromos ? (
                  <ChevronDown size={14} aria-hidden="true" />
                ) : (
                  <ChevronRight size={14} aria-hidden="true" />
                )}
                <span>
                  {showPromos
                    ? t("workspace.timeline.promoToggleHide")
                    : t("workspace.timeline.promoToggleShow", { count: promoItems.length })}
                </span>
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="qw-timeline-split">
          <div
            className="qw-timeline-queue-pane"
            onKeyDown={handleQueueKeyDown}
            tabIndex={0}
            role="listbox"
            aria-label={t("workspace.liveCard.changesHeading")}
          >
            <ScrollContainer axis="y" className="qw-timeline-queue-scroll">
              <div className="qw-timeline-queue-list">
                {visibleItems.map((item, idx) => (
                  <Fragment key={item.id}>
                    {renderQueueRow(item)}
                    {dividerIndex === idx + 1 ? (
                      <div className="qw-timeline-divider" role="separator">
                        <span className="qw-timeline-divider-label">
                          {t("workspace.timeline.newSinceLastVisit")}
                        </span>
                      </div>
                    ) : null}
                  </Fragment>
                ))}
              </div>

              {promoItems.length > 0 ? (
                <div className="qw-timeline-promo-toggle-wrap">
                  <button
                    type="button"
                    className="qw-timeline-promo-toggle"
                    aria-expanded={showPromos}
                    onClick={() => setShowPromos((prev) => !prev)}
                  >
                    {showPromos ? (
                      <ChevronDown size={14} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={14} aria-hidden="true" />
                    )}
                    <span>
                      {showPromos
                        ? t("workspace.timeline.promoToggleHide")
                        : t("workspace.timeline.promoToggleShow", { count: promoItems.length })}
                    </span>
                  </button>
                </div>
              ) : null}
            </ScrollContainer>
          </div>

          <div className="qw-timeline-detail-pane">
            <ScrollContainer axis="y" className="qw-timeline-detail-scroll">
              {selectedItem ? (
                renderDetailCard(selectedItem)
              ) : (
                <div className="qw-empty-state" role="status">
                  <p className="qw-empty-body">{t("workspace.timeline.selectPrompt")}</p>
                </div>
              )}
            </ScrollContainer>
          </div>
        </div>
      )}
    </div>
  );
}
