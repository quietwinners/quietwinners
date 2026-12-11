// Pure presentational ComparisonMatrixTable scoped under .qw-ui.
// Supports sticky columns/headers, disposition tabs, column presets, sparklines,
// 3px numeric data bars, 4-state async cell feedback, Space quick peek, and mobile vertical cards.

import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Columns3,
  Cpu,
  Loader2,
  Megaphone,
  Search,
  Sparkles,
  Star,
  Tag,
  TrendingUp,
  Users,
} from "lucide-react";
import { useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";

import { RendererLink, useRendererContext } from "../../i18n.js";
import type {
  ComparisonMatrixCell,
  ComparisonMatrixColumn,
  ComparisonMatrixRow,
  ComparisonMatrixTableProps,
  MatrixColumnType,
} from "../../workspaceTypes.js";
import {
  EvidenceChipList,
  InlineSparkline,
  isInteractiveTarget,
  joinClasses,
  normalizeSourceTone,
  shouldTriggerInspectClick,
  shouldTriggerSpacePeek,
  useMergedWorkspaceFormatters,
  WorkspaceSiteBadge,
} from "./WorkspacePrimitives.js";

function ColumnTypeIcon({ type }: { type?: MatrixColumnType }) {
  const props = { size: 14, className: "qw-col-type-icon", "aria-hidden": true as const };
  switch (type) {
    case "traffic":
      return <TrendingUp {...props} />;
    case "seo":
      return <Search {...props} />;
    case "pricing":
      return <Tag {...props} />;
    case "ads":
      return <Megaphone {...props} />;
    case "team":
      return <Users {...props} />;
    case "tech":
      return <Cpu {...props} />;
    case "reviews":
      return <Star {...props} />;
    case "analysis":
      return <Sparkles {...props} />;
    case "metric":
      return <BarChart3 {...props} />;
    default:
      return <Columns3 {...props} />;
  }
}

function clampRatio(ratio: number | null | undefined): number | null {
  if (typeof ratio !== "number" || !Number.isFinite(ratio)) return null;
  return Math.max(0, Math.min(1, ratio));
}

function formatCellDisplayValue(
  cell: ComparisonMatrixCell | undefined,
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>,
): string | null {
  if (!cell) return null;
  if (cell.display !== undefined && cell.display !== null && cell.display.trim().length > 0) {
    return cell.display;
  }
  if (typeof cell.numericValue === "number" && Number.isFinite(cell.numericValue)) {
    if (cell.numericKind === "currency") {
      return formatters.formatCurrency(cell.numericValue, cell.currency ?? "USD");
    }
    if (cell.numericKind === "percent") {
      return formatters.formatPercent(cell.numericValue);
    }
    return formatters.formatNumber(cell.numericValue);
  }
  return null;
}

export function ComparisonMatrixTable({
  columns,
  rows,
  dispositionTabs,
  activeDisposition,
  onDispositionChange,
  columnPresets,
  activePresetId,
  onPresetChange,
  onInspect,
  onPeek,
  toolbarSlot,
  headerActionSlot,
  cellActionSlot,
  rowHoverActionsSlot,
  sharedWatchBadgeSlot,
  libraryMatchBannerSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  emptySlot,
  formatters: formatterOverrides,
  className,
}: ComparisonMatrixTableProps) {
  const { t, ScrollContainer } = useRendererContext();
  const formatters = useMergedWorkspaceFormatters(formatterOverrides);

  const [internalPresetId, setInternalPresetId] = useState<string | undefined>(
    columnPresets && columnPresets.length > 0 ? columnPresets[0]!.id : undefined,
  );
  const resolvedPresetId = useMemo(() => {
    if (!columnPresets || columnPresets.length === 0) return undefined;
    const candidate = activePresetId ?? internalPresetId;
    if (candidate && columnPresets.some((item) => item.id === candidate)) {
      return candidate;
    }
    return columnPresets[0]!.id;
  }, [columnPresets, activePresetId, internalPresetId]);

  const visibleColumns = useMemo<readonly ComparisonMatrixColumn[]>(() => {
    if (!columnPresets || columnPresets.length === 0 || !resolvedPresetId) {
      return columns;
    }
    const preset = columnPresets.find((item) => item.id === resolvedPresetId);
    if (!preset) return columns;
    const byKey = new Map(columns.map((col) => [col.key, col]));
    const ordered: ComparisonMatrixColumn[] = [];
    for (const key of preset.columns) {
      const col = byKey.get(key);
      if (col) ordered.push(col);
    }
    return ordered.length > 0 ? ordered : columns;
  }, [columns, columnPresets, resolvedPresetId]);

  const [mobileColumnKey, setMobileColumnKey] = useState<string>(() => visibleColumns[0]?.key ?? "");
  const activeMobileColumn = useMemo(() => {
    if (visibleColumns.length === 0) return null;
    return visibleColumns.find((c) => c.key === mobileColumnKey) ?? visibleColumns[0]!;
  }, [visibleColumns, mobileColumnKey]);

  const handlePresetClick = (presetId: string) => {
    if (activePresetId === undefined) {
      setInternalPresetId(presetId);
    }
    onPresetChange?.(presetId);
  };

  const handleRowKeyDown = (event: KeyboardEvent<HTMLElement>, row: ComparisonMatrixRow) => {
    if (!onPeek || !shouldTriggerSpacePeek(event)) return;
    event.preventDefault();
    onPeek({
      kind: "site",
      host: row.host,
      slug: row.slug ?? null,
      title: row.title ?? row.host,
    });
  };

  const renderCellBody = (row: ComparisonMatrixRow, col: ComparisonMatrixColumn) => {
    const cell = row.cells[col.key];
    const layer = cell?.layer ?? "empty";
    const tone = normalizeSourceTone(layer);
    const cellStatus = cell?.cellStatus ?? "idle";
    const displayValue = formatCellDisplayValue(cell, formatters);
    const ratio = clampRatio(cell?.relativeRatio);
    const periodLabel = cell?.period ? formatters.formatMonth(cell.period) : null;
    const evidence = cell?.evidence ?? [];
    const customAction = cellActionSlot?.({ row, column: col, cell });

    const inspectHandler = onInspect
      ? (event: MouseEvent<HTMLDivElement>) => {
          if (!shouldTriggerInspectClick(event)) return;
          onInspect({
            kind: "matrix_cell",
            host: row.host,
            columnKey: col.key,
            cell,
            row,
          });
        }
      : undefined;

    return (
      <div
        className={joinClasses(
          "qw-matrix-cell-inner",
          inspectHandler && "qw-matrix-cell-inner--interactive",
        )}
        data-layer={tone}
        data-cell-status={cellStatus}
        onClick={inspectHandler}
      >
        {cellStatus === "running" ? (
          <div className="qw-cell-status qw-cell-status--running" role="status">
            <Loader2 size={13} className="qw-spin" aria-hidden="true" />
            <span>{cell?.statusNote || t("workspace.matrix.cellRunning")}</span>
          </div>
        ) : null}

        {cellStatus === "failed_refunded" ? (
          <div className="qw-cell-status qw-cell-status--failed" role="status">
            <AlertTriangle size={13} aria-hidden="true" />
            <span>{cell?.statusNote || t("workspace.matrix.cellFailedRefunded")}</span>
          </div>
        ) : null}

        <div className="qw-matrix-cell-main">
          {displayValue ? (
            <span className="qw-matrix-cell-value">{displayValue}</span>
          ) : (
            <span className="qw-matrix-cell-empty">{t("workspace.matrix.cellMissing")}</span>
          )}
          {cell?.sparkline && cell.sparkline.length >= 2 ? (
            <InlineSparkline
              values={cell.sparkline}
              label={t("workspace.matrix.sparklineAria", { host: row.host })}
            />
          ) : null}
        </div>

        {cellStatus === "fresh" ? (
          <div className="qw-cell-status qw-cell-status--fresh">
            <CheckCircle2 size={12} aria-hidden="true" />
            <span>{cell?.statusNote || t("workspace.matrix.cellFresh")}</span>
          </div>
        ) : null}

        {(periodLabel || evidence.length > 0 || customAction) ? (
          <div
            className="qw-matrix-cell-foot"
            onClick={(event) => {
              if (isInteractiveTarget(event.target)) {
                event.stopPropagation();
              }
            }}
          >
            {periodLabel ? <span className="qw-matrix-cell-period">{periodLabel}</span> : null}
            {evidence.length > 0 ? (
              <EvidenceChipList
                evidence={evidence}
                contextId={`${row.host}:${col.key}`}
                maxItems={2}
                onInspect={onInspect}
              />
            ) : null}
            {customAction ? (
              <div
                className="qw-matrix-cell-action"
                onClick={(event) => event.stopPropagation()}
              >
                {customAction}
              </div>
            ) : null}
          </div>
        ) : null}

        {ratio !== null ? (
          <div className="qw-matrix-databar" aria-hidden="true">
            <div
              className="qw-matrix-databar-fill"
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
        ) : null}
      </div>
    );
  };

  const hasControlsBar =
    Boolean(dispositionTabs && dispositionTabs.length > 0) ||
    Boolean(columnPresets && columnPresets.length > 0) ||
    Boolean(toolbarSlot) ||
    Boolean(actionBridgeSlot);

  return (
    <div className={joinClasses("qw-ui qw-matrix", className)}>
      {hasControlsBar ? (
        <div className="qw-matrix-controls">
          <div className="qw-matrix-controls-left">
            {dispositionTabs && dispositionTabs.length > 0 ? (
              <div
                className="qw-segmented"
                role="tablist"
                aria-label={t("workspace.matrix.dispositionLabel")}
              >
                {dispositionTabs.map((tab) => {
                  const selected = tab.id === activeDisposition;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className={joinClasses("qw-segmented-btn", selected && "is-active")}
                      onClick={() => onDispositionChange?.(tab.id)}
                    >
                      <span>{tab.label}</span>
                      {typeof tab.count === "number" ? (
                        <span className="qw-segmented-count">{formatters.formatNumber(tab.count)}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {columnPresets && columnPresets.length > 0 ? (
              <div
                className="qw-preset-bar"
                role="group"
                aria-label={t("workspace.matrix.presetLabel")}
              >
                {columnPresets.map((preset) => {
                  const active = preset.id === resolvedPresetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      className={joinClasses("qw-preset-btn", active && "is-active")}
                      onClick={() => handlePresetClick(preset.id)}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {toolbarSlot ? <div className="qw-matrix-toolbar-slot">{toolbarSlot}</div> : null}
          </div>

          {actionBridgeSlot ? <div className="qw-action-bridge-slot">{actionBridgeSlot}</div> : null}
        </div>
      ) : null}

      {libraryMatchBannerSlot ? (
        <div className="qw-matrix-banner">{libraryMatchBannerSlot}</div>
      ) : null}

      {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}

      {rows.length === 0 ? (
        emptySlot ?? (
          <div className="qw-empty-state" role="status">
            <h3 className="qw-empty-title">{t("workspace.matrix.emptyTitle")}</h3>
            <p className="qw-empty-body">{t("workspace.matrix.emptyBody")}</p>
          </div>
        )
      ) : (
        <>
          <div className="qw-matrix-desktop">
            <ScrollContainer axis="x" className="qw-matrix-scroll">
              <table className="qw-matrix-table">
                <thead>
                  <tr>
                    <th scope="col" className="qw-matrix-th qw-matrix-th--site">
                      <span>{t("workspace.matrix.siteColumn")}</span>
                    </th>
                    {visibleColumns.map((col) => {
                      const colPeriod = col.period ? formatters.formatMonth(col.period) : null;
                      const headerAction = headerActionSlot?.(col);
                      return (
                        <th
                          key={col.key}
                          scope="col"
                          className="qw-matrix-th"
                          title={col.description ?? undefined}
                        >
                          <div className="qw-matrix-th-inner">
                            <div className="qw-matrix-th-title-row">
                              <ColumnTypeIcon type={col.columnType} />
                              <span className="qw-matrix-th-label">{col.label}</span>
                              {col.watchActive ? (
                                <span
                                  className="qw-watch-dot-badge"
                                  title={t("workspace.matrix.watchActive")}
                                >
                                  <span className="qw-watch-dot" aria-hidden="true" />
                                  {col.watchFrequencyLabel ? (
                                    <span>{col.watchFrequencyLabel}</span>
                                  ) : null}
                                </span>
                              ) : null}
                            </div>
                            {colPeriod || headerAction ? (
                              <div className="qw-matrix-th-meta">
                                {colPeriod ? <span className="qw-matrix-th-period">{colPeriod}</span> : null}
                                {headerAction ? (
                                  <div className="qw-matrix-th-actions">{headerAction}</div>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const sharedWatchBadge = sharedWatchBadgeSlot?.(row);
                    const hoverActions = rowHoverActionsSlot?.(row);
                    return (
                      <tr
                        key={row.host}
                        className={joinClasses(
                          "qw-matrix-row",
                          row.isOwnSite && "qw-matrix-row--own",
                        )}
                        tabIndex={onPeek ? 0 : undefined}
                        onKeyDown={(event) => handleRowKeyDown(event, row)}
                      >
                        <th scope="row" className="qw-matrix-site-cell">
                          <div className="qw-matrix-site-top">
                            <WorkspaceSiteBadge host={row.host} size="sm" />
                            <div className="qw-matrix-site-ident">
                              <div className="qw-matrix-site-name-row">
                                {row.href ? (
                                  <RendererLink href={row.href} className="qw-matrix-site-link">
                                    {row.title || row.host}
                                  </RendererLink>
                                ) : (
                                  <span className="qw-matrix-site-name">{row.title || row.host}</span>
                                )}
                                {row.isOwnSite ? (
                                  <span className="qw-you-badge">
                                    {t("workspace.matrix.youBadge")}
                                  </span>
                                ) : null}
                                {row.riskIndicator ? (
                                  <span
                                    className={`qw-risk-dot qw-risk-dot--${row.riskIndicator.tone}`}
                                    title={row.riskIndicator.label}
                                    aria-label={row.riskIndicator.label}
                                  />
                                ) : null}
                              </div>
                              {row.title && row.title !== row.host ? (
                                <span className="qw-matrix-site-host">{row.host}</span>
                              ) : null}
                            </div>
                          </div>

                          {sharedWatchBadge || hoverActions ? (
                            <div className="qw-matrix-site-sub">
                              {sharedWatchBadge ? (
                                <div className="qw-shared-watch-slot">{sharedWatchBadge}</div>
                              ) : null}
                              {hoverActions ? (
                                <div className="qw-row-hover-actions">{hoverActions}</div>
                              ) : null}
                            </div>
                          ) : null}
                        </th>

                        {visibleColumns.map((col) => (
                          <td key={`${row.host}:${col.key}`} className="qw-matrix-td">
                            {renderCellBody(row, col)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollContainer>
          </div>

          <div className="qw-matrix-mobile">
            {visibleColumns.length > 0 ? (
              <div
                className="qw-matrix-mobile-tabs"
                role="tablist"
                aria-label={t("workspace.matrix.mobileMetricLabel")}
              >
                {visibleColumns.map((col) => {
                  const active = activeMobileColumn?.key === col.key;
                  return (
                    <button
                      key={col.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={joinClasses("qw-mobile-metric-btn", active && "is-active")}
                      onClick={() => setMobileColumnKey(col.key)}
                    >
                      <ColumnTypeIcon type={col.columnType} />
                      <span>{col.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {activeMobileColumn ? (
              <div className="qw-matrix-mobile-list">
                {rows.map((row) => {
                  const hoverActions = rowHoverActionsSlot?.(row);
                  const sharedWatchBadge = sharedWatchBadgeSlot?.(row);
                  return (
                    <article
                      key={`mobile:${row.host}`}
                      className={joinClasses(
                        "qw-matrix-mobile-card",
                        row.isOwnSite && "qw-matrix-mobile-card--own",
                      )}
                    >
                      <header className="qw-matrix-mobile-card-head">
                        <div className="qw-matrix-site-top">
                          <WorkspaceSiteBadge host={row.host} size="sm" />
                          <div className="qw-matrix-site-name-row">
                            {row.href ? (
                              <RendererLink href={row.href} className="qw-matrix-site-link">
                                {row.title || row.host}
                              </RendererLink>
                            ) : (
                              <span className="qw-matrix-site-name">{row.title || row.host}</span>
                            )}
                            {row.isOwnSite ? (
                              <span className="qw-you-badge">
                                {t("workspace.matrix.youBadge")}
                              </span>
                            ) : null}
                            {row.riskIndicator ? (
                              <span
                                className={`qw-risk-dot qw-risk-dot--${row.riskIndicator.tone}`}
                                title={row.riskIndicator.label}
                                aria-label={row.riskIndicator.label}
                              />
                            ) : null}
                          </div>
                        </div>
                        {sharedWatchBadge ? (
                          <div className="qw-shared-watch-slot">{sharedWatchBadge}</div>
                        ) : null}
                      </header>
                      <div className="qw-matrix-mobile-card-body">
                        {renderCellBody(row, activeMobileColumn)}
                      </div>
                      {hoverActions ? (
                        <footer className="qw-matrix-mobile-card-foot">{hoverActions}</footer>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
