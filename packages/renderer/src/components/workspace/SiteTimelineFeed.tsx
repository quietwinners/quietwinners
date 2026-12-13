// Pure presentational SiteTimelineFeed scoped under .qw-ui.
// Supports pricing_changed (3-column structuredDiff table), pricing_variants_detected
// (suspected_ab_test vs regional_or_variant_pricing), collapsible pricing_promo_detected,
// objective public diffs, graceful neutral fallback for unknown future diff_type values,
// objective vs project-context insight split, "New since your last visit" divider,
// [eN] hover evidence highlighting, and dual-pane split triage with keyboard navigation.

import { ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { RendererLink, useRendererContext } from "../../i18n.js";
import type {
  SiteTimelineFeedProps,
  SiteTimelineItem,
  StructuredPricingDiff,
  TimelineOverflowAction,
} from "../../workspaceTypes.js";
import {
  EvidenceChipList,
  EvidenceHighlightedText,
  hasKeyboardModifier,
  InlineSparkline,
  isEditableKeyboardTarget,
  isInteractiveTarget,
  joinClasses,
  normalizeEvidenceKey,
  normalizeSourceTone,
  safeCssColor,
  shouldTriggerInspectClick,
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
 * Formats a human-readable label for a timeline diff item (known, variant, or future unknown).
 */
export function formatTimelineDiffLabel(
  item: Pick<SiteTimelineItem, "diffType" | "variantKind">,
  t: (key: string) => string,
): string {
  const normalizedType = item.diffType.trim();
  const meta = classifyTimelineDiffType(normalizedType);
  if (normalizedType === "pricing_variants_detected") {
    const kind = item.variantKind?.trim();
    if (kind === "suspected_ab_test") {
      return t("workspace.timeline.variant.suspected_ab_test");
    }
    if (kind === "regional_or_variant_pricing") {
      return t("workspace.timeline.variant.regional_or_variant_pricing");
    }
    return t("workspace.timeline.variant.default");
  }
  if (meta.known) {
    return t(meta.messageKey);
  }
  const base = t(meta.messageKey);
  return meta.fallbackLabel ? `${base}: ${meta.fallbackLabel}` : base;
}

/**
 * Deterministically computes where to insert the "New since your last visit" divider.
 * Returns the boundary index when both newer items above and older items below exist,
 * or -1 when no divider applies (hiding trailing dividers at the end of the list).
 */
export function computeNewSinceDividerIndex(
  items: readonly SiteTimelineItem[],
  lastVisitAt?: string | null,
): number {
  if (items.length < 2) return -1;

  const hasExplicitFlags = items.some((item) => item.isNewAfterDivider === true);
  if (hasExplicitFlags) {
    let lastNewIdx = -1;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i]!.isNewAfterDivider === true) {
        lastNewIdx = i;
      }
    }
    const boundary = lastNewIdx + 1;
    return boundary > 0 && boundary < items.length ? boundary : -1;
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
  return newCount > 0 && newCount < items.length ? newCount : -1;
}

/**
 * Guarded keyboard triage helper for timeline queue keydown events.
 * Ignores modifier chords (Cmd/Ctrl/Alt) and editable targets (inputs, textareas, contenteditable, role=textbox).
 */
export function resolveTimelineQueueKeySelection(
  items: readonly SiteTimelineItem[],
  currentId: string | null,
  event: {
    key: string;
    metaKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    target: EventTarget | null;
  },
): SiteTimelineItem | null {
  if (hasKeyboardModifier(event) || isEditableKeyboardTarget(event.target)) return null;
  return resolveNextTimelineSelection(items, currentId, event.key);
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

function inferDeltaTone(text: string): "positive" | "negative" | "neutral" {
  const trimmed = text.trim();
  if (trimmed.startsWith("+")) return "positive";
  if (trimmed.startsWith("-") || trimmed.startsWith("\u2212")) return "negative";
  return "neutral";
}

/**
 * Returns true when an Enter or Space keydown on an interactive observatory row should activate it
 * (no modifier chords and focus is not inside an interactive or editable child).
 */
export function shouldTriggerTimelineRowKeyActivation(event: {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target: EventTarget | null;
}): boolean {
  if (hasKeyboardModifier(event)) return false;
  if (isInteractiveTarget(event.target)) return false;
  return event.key === "Enter" || event.key === " " || event.code === "Space";
}

/**
 * Pure ARIA menu keyboard index helper for ArrowDown/ArrowUp/Home/End navigation.
 */
export function resolveOverflowMenuKeyIndex(
  count: number,
  currentIndex: number,
  key: string,
): number | null {
  if (count <= 0) return null;
  if (key === "ArrowDown") return currentIndex < 0 ? 0 : (currentIndex + 1) % count;
  if (key === "ArrowUp") return currentIndex <= 0 ? count - 1 : currentIndex - 1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

function getEnabledMenuItems(container: ParentNode | null | undefined): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>('[role="menuitem"]')).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true",
  );
}

function escapeAttrSelector(value: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(value)
    : value.replace(/["\\]/g, "\\$&");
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
  primaryActionSlot,
  onMarkIrrelevant,
  irrelevantLabel,
  secondaryActions,
  overflowActionsSlot,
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
  const [openOverflowId, setOpenOverflowId] = useState<string | null>(null);
  const feedRootRef = useRef<HTMLDivElement | null>(null);
  const pendingOverflowFocusRef = useRef<{ itemId: string; target: "first" | "last" } | null>(
    null,
  );
  const overflowIdPrefix = useId();
  const resolvedLayout = layout === "default" ? "split" : layout;

  useEffect(() => {
    if (!openOverflowId || typeof document === "undefined") return;
    const pending = pendingOverflowFocusRef.current;
    if (pending && pending.itemId === openOverflowId) {
      pendingOverflowFocusRef.current = null;
      const rootEl = feedRootRef.current?.querySelector<HTMLElement>(
        `[data-timeline-overflow-root="${escapeAttrSelector(openOverflowId)}"]`,
      );
      const menuEl = rootEl?.querySelector<HTMLElement>('[role="menu"]');
      const menuItems = getEnabledMenuItems(menuEl);
      if (menuItems.length > 0) {
        const targetEl =
          pending.target === "last" ? menuItems[menuItems.length - 1] : menuItems[0];
        targetEl?.focus();
      }
    }
    const handlePointerDown = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const root = target?.closest?.("[data-timeline-overflow-root]");
      if (
        root &&
        feedRootRef.current?.contains(root) &&
        root.getAttribute("data-timeline-overflow-root") === openOverflowId
      ) {
        return;
      }
      setOpenOverflowId(null);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const closingId = openOverflowId;
      setOpenOverflowId(null);
      const trigger = feedRootRef.current?.querySelector<HTMLButtonElement>(
        `[data-timeline-overflow-trigger="${escapeAttrSelector(closingId)}"]`,
      );
      trigger?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openOverflowId]);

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
    const next = resolveTimelineQueueKeySelection(
      visibleItems,
      selectedItem?.id ?? null,
      event,
    );
    if (next && next.id !== selectedItem?.id) {
      event.preventDefault();
      selectItem(next);
    }
  };

  const badgeLabelForItem = (item: SiteTimelineItem): string => formatTimelineDiffLabel(item, t);

  const renderOverflowControl = (
    item: SiteTimelineItem,
    secondaryList: readonly TimelineOverflowAction[],
    overflowNode: ReturnType<NonNullable<SiteTimelineFeedProps["overflowActionsSlot"]>>,
    itemIndex: number,
  ) => {
    if (secondaryList.length === 0 && !overflowNode) return null;
    const isOpen = openOverflowId === item.id;
    const menuId = `${overflowIdPrefix}-overflow-${itemIndex}`;
    const moreLabel = t("workspace.timeline.moreActions");
    return (
      <div
        className="qw-timeline-overflow"
        data-timeline-overflow-root={item.id}
        onClick={(event) => event.stopPropagation()}
        onBlur={(event) => {
          if (!isOpen) return;
          const nextFocus = event.relatedTarget as Node | null;
          if (!nextFocus || !event.currentTarget.contains(nextFocus)) {
            setOpenOverflowId(null);
          }
        }}
      >
        <button
          type="button"
          className="qw-timeline-overflow-trigger"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-controls={menuId}
          aria-label={moreLabel}
          title={moreLabel}
          data-timeline-overflow-trigger={item.id}
          onClick={(event) => {
            event.stopPropagation();
            pendingOverflowFocusRef.current = null;
            setOpenOverflowId((prev) => (prev === item.id ? null : item.id));
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
              if (!isOpen) {
                event.preventDefault();
                event.stopPropagation();
                pendingOverflowFocusRef.current = { itemId: item.id, target: "first" };
                setOpenOverflowId(item.id);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                event.stopPropagation();
                const menuEl = event.currentTarget.parentElement?.querySelector<HTMLElement>(
                  '[role="menu"]',
                );
                getEnabledMenuItems(menuEl)[0]?.focus();
              }
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              event.stopPropagation();
              if (!isOpen) {
                pendingOverflowFocusRef.current = { itemId: item.id, target: "last" };
                setOpenOverflowId(item.id);
              } else {
                const menuEl = event.currentTarget.parentElement?.querySelector<HTMLElement>(
                  '[role="menu"]',
                );
                const menuItems = getEnabledMenuItems(menuEl);
                menuItems[menuItems.length - 1]?.focus();
              }
            }
          }}
        >
          <MoreHorizontal size={14} aria-hidden="true" />
        </button>
        <div
          id={menuId}
          role="menu"
          className="qw-timeline-overflow-menu"
          hidden={!isOpen}
          onKeyDown={(event) => {
            if (event.key === "Tab") {
              setOpenOverflowId(null);
              return;
            }
            const menuItems = getEnabledMenuItems(event.currentTarget);
            const activeEl =
              typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
            const currentIdx = activeEl ? menuItems.indexOf(activeEl) : -1;
            const nextIdx = resolveOverflowMenuKeyIndex(menuItems.length, currentIdx, event.key);
            if (nextIdx !== null) {
              event.preventDefault();
              event.stopPropagation();
              menuItems[nextIdx]?.focus();
            }
          }}
        >
          {secondaryList.map((action) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              disabled={action.disabled}
              data-overflow-action={action.id}
              className={joinClasses(
                "qw-timeline-overflow-item",
                action.tone === "danger" && "qw-timeline-overflow-item--danger",
              )}
              onClick={(event) => {
                event.stopPropagation();
                setOpenOverflowId(null);
                action.onSelect(item);
              }}
            >
              {action.label}
            </button>
          ))}
          {overflowNode ? (
            <div className="qw-timeline-overflow-slot">{overflowNode}</div>
          ) : null}
        </div>
      </div>
    );
  };

  const renderItemActionsFooter = (
    item: SiteTimelineItem,
    compact: boolean,
    itemIndex: number,
  ) => {
    const primaryNode = primaryActionSlot?.(item);
    const actionsNode = itemActionSlot?.(item);
    const bridgeNode =
      typeof actionBridgeSlot === "function" ? actionBridgeSlot(item) : actionBridgeSlot;
    const secondaryList = secondaryActions ? secondaryActions(item) : [];
    const overflowNode = overflowActionsSlot?.(item);
    const overflowControl = renderOverflowControl(item, secondaryList, overflowNode, itemIndex);
    const hasLeft = Boolean(primaryNode || actionsNode || onMarkIrrelevant);
    const hasRight = Boolean(bridgeNode || overflowControl);
    if (!hasLeft && !hasRight) return null;

    return (
      <footer
        className={joinClasses(
          compact ? "qw-timeline-obs-foot" : "qw-timeline-detail-foot",
        )}
        onClick={(event) => event.stopPropagation()}
      >
        {hasLeft ? (
          <div className="qw-timeline-item-actions">
            {primaryNode ? (
              <div className="qw-timeline-primary-action" data-timeline-action="primary">
                {primaryNode}
              </div>
            ) : null}
            {actionsNode}
            {onMarkIrrelevant ? (
              <button
                type="button"
                className="qw-timeline-subtle-action"
                data-timeline-action="not-relevant"
                onClick={(event) => {
                  event.stopPropagation();
                  onMarkIrrelevant(item);
                }}
              >
                {irrelevantLabel || t("workspace.timeline.notRelevant")}
              </button>
            ) : null}
          </div>
        ) : null}

        {hasRight ? (
          <div className="qw-timeline-foot-right">
            {bridgeNode ? <div className="qw-action-bridge-slot">{bridgeNode}</div> : null}
            {overflowControl}
          </div>
        ) : null}
      </footer>
    );
  };

  const renderObservatoryRow = (item: SiteTimelineItem, itemIndex: number) => {
    const meta = classifyTimelineDiffType(item.diffType);
    const badgeText = badgeLabelForItem(item);
    const evidence = item.evidence ?? [];
    const evKeys = new Set(evidence.map((ev, idx) => normalizeEvidenceKey(ev, idx).toLowerCase()));
    const trimmedOccurredAt = item.occurredAt?.trim() || null;
    const timestampText =
      item.timestampLabel?.trim() ||
      (trimmedOccurredAt
        ? formatters.formatDate(trimmedOccurredAt)
        : formatters.formatMonth(item.period));
    const deltaText = item.delta?.trim() || null;
    const deltaTone = deltaText ? (item.deltaTone ?? inferDeltaTone(deltaText)) : "neutral";
    const hasSparkline = Boolean(item.sparkline && item.sparkline.length >= 2);
    const footNode = renderItemActionsFooter(item, true, itemIndex);
    const isRowClickable = Boolean(onSelect || onInspect);

    return (
      <article
        className={joinClasses(
          "qw-timeline-obs-row",
          isRowClickable && "qw-timeline-obs-row--interactive",
          item.archived && "is-archived",
        )}
        data-timeline-item-id={item.id}
        data-diff-type={safeDiffTypeAttr(item.diffType)}
        data-diff-known={meta.known ? "true" : "false"}
        data-diff-tone={meta.tone}
        tabIndex={isRowClickable ? 0 : undefined}
        onClick={
          isRowClickable
            ? (event) => {
                if (!shouldTriggerInspectClick(event)) return;
                if (onSelect) selectItem(item);
                if (onInspect) onInspect({ kind: "timeline_item", item });
              }
            : undefined
        }
        onKeyDown={
          isRowClickable
            ? (event) => {
                if (!shouldTriggerTimelineRowKeyActivation(event)) return;
                event.preventDefault();
                if (onSelect) selectItem(item);
                if (onInspect) onInspect({ kind: "timeline_item", item });
              }
            : undefined
        }
      >
        <div className="qw-timeline-obs-line">
          <div className="qw-timeline-obs-site">
            {item.projectTag ? (() => {
              const tagColor = safeCssColor(item.projectTag.color);
              return (
                <span
                  className="qw-project-dot"
                  title={item.projectTag.name}
                  style={tagColor ? { backgroundColor: tagColor } : undefined}
                  aria-hidden="true"
                />
              );
            })() : null}
            <WorkspaceSiteBadge host={item.host} size="sm" />
            {item.siteHref ? (
              <RendererLink
                href={item.siteHref}
                className="qw-timeline-obs-host qw-spec-link"
                onClick={(event) => event.stopPropagation()}
              >
                {item.host}
              </RendererLink>
            ) : (
              <span className="qw-timeline-obs-host">{item.host}</span>
            )}
          </div>

          <div className="qw-timeline-obs-body">
            <span className={`qw-diff-badge qw-diff-badge--${meta.tone}`}>{badgeText}</span>
            <span className="qw-timeline-obs-summary" title={item.summary}>
              <EvidenceHighlightedText
                text={item.summary}
                highlightedRef={hoveredRef}
                itemEvidenceKeys={evKeys}
              />
            </span>
          </div>

          <div className="qw-timeline-obs-signal">
            {hasSparkline ? (
              <InlineSparkline
                values={item.sparkline}
                label={t("workspace.matrix.sparklineAria", { host: item.host })}
              />
            ) : null}
            {deltaText ? (
              <span className={`qw-delta-tag qw-delta-tag--${deltaTone}`}>{deltaText}</span>
            ) : null}
          </div>

          <time
            className="qw-timeline-obs-time qw-meta-period"
            dateTime={trimmedOccurredAt ?? undefined}
          >
            {timestampText}
          </time>
        </div>

        {footNode}
      </article>
    );
  };

  const renderDetailCard = (item: SiteTimelineItem, itemIndex: number) => {
    const meta = classifyTimelineDiffType(item.diffType);
    const badgeText = badgeLabelForItem(item);
    const periodLabel = formatters.formatMonth(item.period);
    const sourceTone = normalizeSourceTone(item.source ?? "official");
    const evidence = item.evidence ?? [];
    const evKeys = new Set(evidence.map((ev, idx) => normalizeEvidenceKey(ev, idx).toLowerCase()));
    const detailFooter = renderItemActionsFooter(item, false, itemIndex);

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
                {item.projectTag ? (() => {
                  const tagColor = safeCssColor(item.projectTag.color);
                  return (
                    <span className="qw-project-tag">
                      <span
                        className="qw-project-dot"
                        style={tagColor ? { backgroundColor: tagColor } : undefined}
                        aria-hidden="true"
                      />
                      <span>{item.projectTag.name}</span>
                    </span>
                  );
                })() : null}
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

        {detailFooter}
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
            {item.projectTag ? (() => {
              const tagColor = safeCssColor(item.projectTag.color);
              return (
                <span
                  className="qw-project-dot"
                  title={item.projectTag.name}
                  style={tagColor ? { backgroundColor: tagColor } : undefined}
                  aria-hidden="true"
                />
              );
            })() : null}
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
      ref={feedRootRef}
      className={joinClasses(
        "qw-ui qw-timeline",
        resolvedLayout === "list" && "qw-timeline--list",
        resolvedLayout === "observatory" && "qw-timeline--observatory",
        className,
      )}
      data-timeline-layout={resolvedLayout}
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
      ) : resolvedLayout === "observatory" ? (
        <div className="qw-timeline-obs-list">
          {visibleItems.map((item, idx) => (
            <Fragment key={item.id}>
              {renderObservatoryRow(item, idx)}
              {dividerIndex > 0 &&
              dividerIndex < visibleItems.length &&
              dividerIndex === idx + 1 ? (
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
      ) : resolvedLayout === "list" ? (
        <div className="qw-timeline-list-stack">
          {visibleItems.map((item, idx) => (
            <Fragment key={item.id}>
              {renderDetailCard(item, idx)}
              {dividerIndex > 0 &&
              dividerIndex < visibleItems.length &&
              dividerIndex === idx + 1 ? (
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
          <div className="qw-timeline-queue-pane">
            <ScrollContainer axis="y" className="qw-timeline-queue-scroll">
              <div
                className="qw-timeline-queue-list"
                onKeyDown={handleQueueKeyDown}
                tabIndex={0}
                role="listbox"
                aria-label={t("workspace.liveCard.changesHeading")}
              >
                {visibleItems.map((item, idx) => (
                  <Fragment key={item.id}>
                    {renderQueueRow(item)}
                    {dividerIndex > 0 &&
                    dividerIndex < visibleItems.length &&
                    dividerIndex === idx + 1 ? (
                      <div className="qw-timeline-divider" role="presentation">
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
                renderDetailCard(selectedItem, Math.max(0, items.indexOf(selectedItem)))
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
