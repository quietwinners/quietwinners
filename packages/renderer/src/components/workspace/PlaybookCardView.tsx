// Playbook list rows and the entry point for the single playbook page (see PlaybookDetailBody).

import type { PlaybookConditions, PlaybookKnowledgeStatus } from "@quietwinners/core/browser";
import { ArrowRight } from "lucide-react";
import { Fragment } from "react";

import { RendererLink, sanitizeRendererHref, useRendererContext } from "../../i18n.js";
import type {
  PlaybookCardViewProps,
  PlaybookSummaryData,
  PlaybookTagData,
} from "../../workspaceTypes.js";
import {
  asTextList,
  asTrimmedText,
  humanizeToken,
  isPlainRecord,
  resolveEnumLabel,
} from "./PlaybookCitedText.js";
import { PlaybookDetailBody } from "./PlaybookDetailBody.js";
import { PlaybookStatsPanel } from "./PlaybookStatsPanel.js";
import {
  joinClasses,
  shouldTriggerSpacePeek,
  useMergedWorkspaceFormatters,
} from "./WorkspacePrimitives.js";

function resolvePlaybookTags(
  summaryTags?: readonly PlaybookTagData[],
  contentTags?: readonly string[],
): PlaybookTagData[] {
  if (Array.isArray(summaryTags) && summaryTags.length > 0) {
    return summaryTags
      .map((tag) => ({
        key: asTrimmedText(tag?.key),
        label: asTrimmedText(tag?.label) || humanizeToken(asTrimmedText(tag?.key)),
        groupId: tag?.groupId ?? null,
      }))
      .filter((tag) => Boolean(tag.key || tag.label));
  }
  return asTextList(contentTags).map((slug) => ({
    key: slug,
    label: humanizeToken(slug),
    groupId: null,
  }));
}

function resolveConditionBadges(
  conditions: PlaybookConditions | null | undefined,
  messages: Readonly<Record<string, string>>,
  t: (key: string) => string,
): Array<{ key: string; label: string }> {
  if (!isPlainRecord(conditions)) return [];
  const out: Array<{ key: string; label: string }> = [];
  const budget = asTrimmedText(conditions.budget);
  const cadence = asTrimmedText(conditions.cadence);
  const teamSize = asTrimmedText(conditions.team_size);
  const timeToResults = asTrimmedText(conditions.time_to_results);
  if (budget) {
    out.push({
      key: `budget:${budget}`,
      label: resolveEnumLabel(messages, t, "workspace.playbooks.condition.budget", budget),
    });
  }
  if (cadence) {
    out.push({
      key: `cadence:${cadence}`,
      label: resolveEnumLabel(messages, t, "workspace.playbooks.condition.cadence", cadence),
    });
  }
  if (timeToResults) {
    out.push({
      key: `time:${timeToResults}`,
      label: resolveEnumLabel(
        messages,
        t,
        "workspace.playbooks.condition.timeToResults",
        timeToResults,
      ),
    });
  }
  if (teamSize) {
    out.push({
      key: `team:${teamSize}`,
      label: resolveEnumLabel(messages, t, "workspace.playbooks.condition.teamSize", teamSize),
    });
  }
  return out;
}

function PlaybookTaxonomyBadges({
  tags,
  customTags,
  risingSitesCount,
  knowledgeStatus,
  isSample,
}: {
  tags?: readonly PlaybookTagData[];
  customTags?: readonly string[];
  risingSitesCount?: number | null;
  knowledgeStatus?: PlaybookKnowledgeStatus | null;
  isSample?: boolean;
}) {
  const { t, messages } = useRendererContext();
  const safeTags = resolvePlaybookTags(tags);
  const safeCustomTags = asTextList(customTags);
  // Evidence grades and "contested" help an assistant maintain the library; readers only need to know
  // when an entry is unfinished or replaced.
  const status =
    knowledgeStatus === "draft" || knowledgeStatus === "superseded" ? knowledgeStatus : "";
  const showRisingSites = typeof risingSitesCount === "number" && risingSitesCount > 0;

  const hasAny =
    Boolean(isSample) ||
    showRisingSites ||
    safeTags.length > 0 ||
    safeCustomTags.length > 0 ||
    Boolean(status);
  if (!hasAny) return null;

  return (
    <div className="qw-pb-taxonomy-row">
      {isSample ? (
        <span className="qw-pb-sample-badge" data-sample="true">
          {t("workspace.playbooks.freeSample")}
        </span>
      ) : null}

      {showRisingSites ? (
        <span className="qw-pb-rising-badge" data-rising-sites={risingSitesCount}>
          {t("workspace.playbooks.risingSites", { count: risingSitesCount })}
        </span>
      ) : null}

      {safeTags.map((tag, idx) => (
        <span
          key={tag.key || `${tag.label}-${idx}`}
          className={joinClasses("qw-pb-tag-pill", idx === 0 && "qw-pb-tag-pill--primary")}
          data-tag={tag.key}
          data-tag-group={tag.groupId ?? undefined}
        >
          {tag.label}
        </span>
      ))}

      {safeCustomTags.map((custom) => (
        <span key={`custom:${custom}`} className="qw-pb-custom-tag-pill" data-custom-tag={custom}>
          {custom}
        </span>
      ))}

      {status ? (
        <span className="qw-pb-status-badge" data-knowledge-status={status}>
          {resolveEnumLabel(messages, t, "workspace.playbooks.knowledgeStatus", status)}
        </span>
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
  railTopSlot,
  hideTopLine,
  headingLevel,
  filterBarSlot,
  emptySlot,
  itemHref,
  itemBadgeSlot,
  itemActionsSlot,
  relatedHref,
  relatedPlaybook,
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
  myRunsActionSlot,
  isPrivate,
  formatters: formatterOverrides,
  className,
}: PlaybookCardViewProps) {
  const { t, messages } = useRendererContext();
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
              if (typeof item.examplesCount === "number" && item.examplesCount > 0) {
                countBadges.push(
                  t("workspace.playbooks.examplesCount", { count: item.examplesCount }),
                );
              }

              const conditionBadges = resolveConditionBadges(item.conditions, messages, t);
              const cardInner = (
                <div
                  className={joinClasses(
                    "qw-pb-item-grid",
                    !hasStats && "qw-pb-item-grid--no-stats",
                  )}
                >
                  <div className="qw-pb-item-main">
                    <PlaybookTaxonomyBadges
                      tags={item.tags}
                      customTags={item.customTags}
                      risingSitesCount={item.risingSitesCount}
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
                    {conditionBadges.length > 0 || countBadges.length > 0 ? (
                      <div className="qw-pb-counts">
                        {conditionBadges.map((cond, idx) => (
                          <Fragment key={cond.key}>
                            {idx > 0 ? (
                              <span className="qw-pb-dot-sep" aria-hidden="true">
                                ·
                              </span>
                            ) : null}
                            <span className="qw-pb-cond-inline">{cond.label}</span>
                          </Fragment>
                        ))}
                        {conditionBadges.length > 0 && countBadges.length > 0 ? (
                          <span className="qw-pb-dot-sep" aria-hidden="true">
                            /
                          </span>
                        ) : null}
                        {countBadges.map((label, cIdx) => (
                          <Fragment key={label}>
                            {cIdx > 0 ? (
                              <span className="qw-pb-dot-sep" aria-hidden="true">
                                ·
                              </span>
                            ) : null}
                            <span>{label}</span>
                          </Fragment>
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
      tags={resolvePlaybookTags(playbook.tags, detail?.content?.tags)}
      statsScale={statsScale}
      backHref={backHref}
      backLabel={backLabel}
      railTopSlot={railTopSlot}
      hideTopLine={hideTopLine}
      headingLevel={headingLevel}
      relatedHref={relatedHref}
      relatedPlaybook={relatedPlaybook}
      siteHref={siteHref}
      onInspect={onInspect}
      projectFitSlot={projectFitSlot}
      headerActionsSlot={headerActionsSlot}
      statusSelectorSlot={statusSelectorSlot}
      actionBridgeSlot={actionBridgeSlot}
      accessNoticeSlot={accessNoticeSlot}
      sidebarExtraSlot={sidebarExtraSlot}
      updatedAt={updatedAt}
      myRunsActionSlot={myRunsActionSlot}
      isPrivate={isPrivate}
      formatters={formatters}
      className={className}
    />
  );
}
