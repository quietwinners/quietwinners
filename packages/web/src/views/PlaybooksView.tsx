import {
  PLAYBOOK_BUDGET_CONDITIONS,
  PLAYBOOK_CADENCE_CONDITIONS,
  PLAYBOOK_TEAM_SIZE_CONDITIONS,
  PLAYBOOK_TIME_TO_RESULTS_CONDITIONS,
  type PlaybookAuditReport,
  type PlaybookBudgetCondition,
  type PlaybookCadenceCondition,
  type PlaybookTeamSizeCondition,
  type PlaybookTimeToResultsCondition,
} from "@quietwinners/core/browser";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  FileText,
  Search,
} from "lucide-react";
import { Component, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  PlaybookCardView,
  type PlaybookSummaryData,
  type WorkspaceInspectPayload,
  type WorkspacePeekPayload,
} from "@quietwinners/renderer";

import { apiGet } from "../api.js";
import { useWebI18n, type WebTranslator } from "../i18n.js";
import type { WebMessageKey } from "../locales/index.js";
import type { LocalPlaybookDetailPayload, LocalPlaybooksListPayload } from "../types.js";

export const BUDGET_LABELS: Readonly<Record<PlaybookBudgetCondition, string>> = {
  zero_budget: "Zero budget",
  low_budget: "Low budget",
  high_budget: "High budget",
};

export const CADENCE_LABELS: Readonly<Record<PlaybookCadenceCondition, string>> = {
  one_off: "One-off",
  monthly: "Monthly",
  weekly: "Weekly",
  daily: "Daily",
};

export const TEAM_SIZE_LABELS: Readonly<Record<PlaybookTeamSizeCondition, string>> = {
  solo: "Solo",
  small_team: "Small team",
  large_team: "Large team",
};

export const TIME_TO_RESULTS_LABELS: Readonly<Record<PlaybookTimeToResultsCondition, string>> = {
  short_term: "Short-term",
  mid_term: "Mid-term",
  long_term: "Long-term",
};

export function matchesPlaybookTag(item: PlaybookSummaryData, tagKey: string): boolean {
  const target = tagKey.trim().toLowerCase();
  if (!target) return true;
  if (item.tags?.some((t) => t.key.toLowerCase() === target)) return true;
  if (item.customTags?.some((t) => t.toLowerCase() === target)) return true;
  return false;
}

export function computePlaybookFacetCounts(
  items: readonly PlaybookSummaryData[],
  activeTag: string | "all",
  t?: WebTranslator,
): {
  effectiveTag: string | "all";
  tags: Array<{ id: string; label: string; count: number; isCustom?: boolean }>;
  budgets: Array<{ id: PlaybookBudgetCondition; label: string; count: number }>;
  cadences: Array<{ id: PlaybookCadenceCondition; label: string; count: number }>;
  teamSizes: Array<{ id: PlaybookTeamSizeCondition; label: string; count: number }>;
  timeToResults: Array<{ id: PlaybookTimeToResultsCondition; label: string; count: number }>;
} {
  const tagMap = new Map<string, { id: string; label: string; count: number; isCustom?: boolean }>();
  for (const item of items) {
    const seen = new Set<string>();
    for (const tag of item.tags ?? []) {
      const id = tag.key.trim().toLowerCase();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const prev = tagMap.get(id);
      if (prev) prev.count += 1;
      else tagMap.set(id, { id, label: tag.label || id, count: 1 });
    }
    for (const raw of item.customTags ?? []) {
      const id = raw.trim().toLowerCase();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const prev = tagMap.get(id);
      if (prev) prev.count += 1;
      else tagMap.set(id, { id, label: raw.trim(), count: 1, isCustom: true });
    }
  }

  const tags = Array.from(tagMap.values()).sort((a, b) =>
    b.count !== a.count ? b.count - a.count : a.label.localeCompare(b.label),
  );

  const effectiveTag: string | "all" =
    activeTag === "all" || tags.some((t) => t.id === activeTag) ? activeTag : "all";

  const scoped =
    effectiveTag === "all" ? items : items.filter((item) => matchesPlaybookTag(item, effectiveTag));

  const budgets = PLAYBOOK_BUDGET_CONDITIONS.map((budget) => ({
    id: budget,
    label: t ? t(`playbooks.condition.budget.${budget}` as WebMessageKey) : BUDGET_LABELS[budget],
    count: scoped.filter((item) => item.conditions?.budget === budget).length,
  })).filter((entry) => entry.count > 0);

  const cadences = PLAYBOOK_CADENCE_CONDITIONS.map((cadence) => ({
    id: cadence,
    label: t
      ? t(`playbooks.condition.cadence.${cadence}` as WebMessageKey)
      : CADENCE_LABELS[cadence],
    count: scoped.filter((item) => item.conditions?.cadence === cadence).length,
  })).filter((entry) => entry.count > 0);

  const teamSizes = PLAYBOOK_TEAM_SIZE_CONDITIONS.map((teamSize) => ({
    id: teamSize,
    label: t
      ? t(`playbooks.condition.teamSize.${teamSize}` as WebMessageKey)
      : TEAM_SIZE_LABELS[teamSize],
    count: scoped.filter((item) => item.conditions?.team_size === teamSize).length,
  })).filter((entry) => entry.count > 0);

  const timeToResults = PLAYBOOK_TIME_TO_RESULTS_CONDITIONS.map((ttr) => ({
    id: ttr,
    label: t
      ? t(`playbooks.condition.timeToResults.${ttr}` as WebMessageKey)
      : TIME_TO_RESULTS_LABELS[ttr],
    count: scoped.filter((item) => item.conditions?.time_to_results === ttr).length,
  })).filter((entry) => entry.count > 0);

  return { effectiveTag, tags, budgets, cadences, teamSizes, timeToResults };
}

export function filterLocalPlaybooks(
  items: readonly PlaybookSummaryData[],
  options: {
    tag: string | "all";
    budget?: PlaybookBudgetCondition | "all";
    cadence?: PlaybookCadenceCondition | "all";
    teamSize?: PlaybookTeamSizeCondition | "all";
    timeToResults?: PlaybookTimeToResultsCondition | "all";
    query: string;
  },
): PlaybookSummaryData[] {
  const needle = options.query.trim().toLowerCase();
  const budget = options.budget ?? "all";
  const cadence = options.cadence ?? "all";
  const teamSize = options.teamSize ?? "all";
  const timeToResults = options.timeToResults ?? "all";

  return items.filter((item) => {
    if (options.tag !== "all" && !matchesPlaybookTag(item, options.tag)) {
      return false;
    }
    if (budget !== "all" && item.conditions?.budget !== budget) {
      return false;
    }
    if (cadence !== "all" && item.conditions?.cadence !== cadence) {
      return false;
    }
    if (teamSize !== "all" && item.conditions?.team_size !== teamSize) {
      return false;
    }
    if (timeToResults !== "all" && item.conditions?.time_to_results !== timeToResults) {
      return false;
    }
    if (needle) {
      const haystack = [
        item.id,
        item.slug,
        item.title,
        item.summary,
        item.conditions?.budget ?? "",
        item.conditions?.cadence ?? "",
        item.conditions?.team_size ?? "",
        item.conditions?.time_to_results ?? "",
        ...(item.tags ?? []).flatMap((t) => [t.key, t.label]),
        ...(item.customTags ?? []),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}

function PlaybookAuditBanner({
  audit,
  items,
  open,
  onToggleOpen,
  onNavigate,
}: {
  audit: PlaybookAuditReport;
  items: readonly PlaybookSummaryData[];
  open: boolean;
  onToggleOpen: () => void;
  onNavigate: (href: string) => void;
}) {
  const { t } = useWebI18n();
  const itemById = useMemo(() => {
    const map = new Map<string, PlaybookSummaryData>();
    for (const item of items) {
      map.set(item.id, item);
      map.set(item.slug, item);
    }
    return map;
  }, [items]);

  const warningCount =
    audit.contested_ids.length +
    audit.stale_ids.length +
    audit.high_inference_ids.length +
    audit.issues.length;
  const hasDetails = warningCount > 0 || audit.superseded_ids.length > 0;

  const renderIdChip = (rawId: string, keyPrefix: string) => {
    const matched = itemById.get(rawId);
    const targetSlug = matched?.slug ?? rawId;
    const label = matched ? `${matched.title} (${rawId})` : rawId;
    return (
      <button
        key={`${keyPrefix}-${rawId}`}
        type="button"
        className="qw-audit-id-btn"
        onClick={() => onNavigate(`/playbooks/${encodeURIComponent(targetSlug)}`)}
      >
        {label}
      </button>
    );
  };

  return (
    <section
      className={`qw-audit-banner ${warningCount > 0 ? "qw-audit-banner--warn" : "qw-audit-banner--ok"}`}
      aria-label={t("playbooks.audit.aria")}
      data-audit-status={warningCount > 0 ? "attention" : "healthy"}
    >
      <div className="qw-audit-banner-top">
        <div className="qw-audit-banner-summary">
          <div className="qw-audit-banner-title">
            {warningCount > 0 ? (
              <AlertTriangle size={15} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={15} aria-hidden="true" />
            )}
            <strong>{t("playbooks.audit.title")}</strong>
          </div>
          <div className="qw-audit-counts">
            <span className="qw-audit-metric" data-audit-metric="active">
              {t("playbooks.audit.active")} <strong>{audit.active_count}</strong>
            </span>
            <span className="qw-audit-metric" data-audit-metric="draft">
              {t("playbooks.audit.draft")} <strong>{audit.draft_count}</strong>
            </span>
            <span
              className={`qw-audit-metric ${audit.contested_count > 0 ? "qw-audit-metric--warn" : ""}`}
              data-audit-metric="contested"
            >
              {t("playbooks.audit.contested")} <strong>{audit.contested_count}</strong>
            </span>
            <span
              className={`qw-audit-metric ${audit.stale_ids.length > 0 ? "qw-audit-metric--warn" : ""}`}
              data-audit-metric="stale"
            >
              {t("playbooks.audit.stale")} <strong>{audit.stale_ids.length}</strong>
            </span>
            <span
              className={`qw-audit-metric ${audit.high_inference_ids.length > 0 ? "qw-audit-metric--warn" : ""}`}
              data-audit-metric="high_inference"
            >
              {t("playbooks.audit.highInference")} <strong>{audit.high_inference_ids.length}</strong>
            </span>
            {audit.superseded_count > 0 ? (
              <span className="qw-audit-metric" data-audit-metric="superseded">
                {t("playbooks.audit.superseded")} <strong>{audit.superseded_count}</strong>
              </span>
            ) : null}
            {audit.issues.length > 0 ? (
              <span className="qw-audit-metric qw-audit-metric--risk" data-audit-metric="issues">
                {t("playbooks.audit.issues")} <strong>{audit.issues.length}</strong>
              </span>
            ) : null}
          </div>
        </div>

        {hasDetails ? (
          <button
            type="button"
            className="qw-btn-subtle"
            aria-expanded={open}
            onClick={onToggleOpen}
          >
            <span>{open ? t("playbooks.audit.hideDetails") : t("playbooks.audit.inspectDetails")}</span>
            {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        ) : null}
      </div>

      {open && hasDetails ? (
        <div className="qw-audit-drawer" data-audit-drawer="open">
          {audit.contested_ids.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="contested">
              <span className="qw-audit-group-label">{t("playbooks.audit.group.contested")}</span>
              <div className="qw-audit-id-list">
                {audit.contested_ids.map((id) => renderIdChip(id, "contested"))}
              </div>
            </div>
          ) : null}

          {audit.stale_ids.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="stale">
              <span className="qw-audit-group-label">{t("playbooks.audit.group.stale")}</span>
              <div className="qw-audit-id-list">
                {audit.stale_ids.map((id) => renderIdChip(id, "stale"))}
              </div>
            </div>
          ) : null}

          {audit.high_inference_ids.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="high_inference">
              <span className="qw-audit-group-label">{t("playbooks.audit.group.highInference")}</span>
              <div className="qw-audit-id-list">
                {audit.high_inference_ids.map((id) => renderIdChip(id, "high-inf"))}
              </div>
            </div>
          ) : null}

          {audit.superseded_ids.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="superseded">
              <span className="qw-audit-group-label">{t("playbooks.audit.group.superseded")}</span>
              <div className="qw-audit-id-list">
                {audit.superseded_ids.map((id) => renderIdChip(id, "superseded"))}
              </div>
            </div>
          ) : null}

          {audit.issues.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="issues">
              <span className="qw-audit-group-label">{t("playbooks.audit.group.issues")}</span>
              <ul className="qw-audit-issue-list">
                {audit.issues.map((issue, idx) => {
                  const matched = itemById.get(issue.playbook_id);
                  const targetSlug = matched?.slug ?? issue.playbook_id;
                  return (
                    <li key={`${issue.playbook_id}-${issue.code}-${idx}`} className="qw-audit-issue-row">
                      <button
                        type="button"
                        className="qw-audit-id-btn"
                        onClick={() => onNavigate(`/playbooks/${encodeURIComponent(targetSlug)}`)}
                      >
                        {issue.playbook_id}
                      </button>
                      <span className="qw-meta-chip">{issue.code}</span>
                      <span>
                        <code>{issue.path}</code>: {issue.message}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

class PlaybookDetailErrorBoundary extends Component<
  { playbookId: string; onBack: () => void; t: WebTranslator; children: ReactNode },
  { hasError: boolean; message: string | null }
> {
  constructor(props: { playbookId: string; onBack: () => void; t: WebTranslator; children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: null };
  }

  static getDerivedStateFromError(error: unknown): { hasError: boolean; message: string | null } {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : null,
    };
  }

  render() {
    if (this.state.hasError) {
      const { t } = this.props;
      return (
        <div className="qw-notice qw-notice--error" role="alert">
          <p>
            {t("playbooks.error.renderHeading")} <code>{this.props.playbookId}</code>:{" "}
            {this.state.message ?? t("playbooks.error.malformed")}
          </p>
          <button type="button" className="qw-btn-subtle" onClick={this.props.onBack}>
            {t("playbooks.error.backAll")}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function PlaybooksView({
  playbookId,
  onNavigate,
  onInspect,
  onPeek,
  initialListData,
  initialDetailData,
  defaultAuditOpen = false,
}: {
  playbookId: string | null;
  onNavigate: (href: string) => void;
  onInspect: (payload: WorkspaceInspectPayload) => void;
  onPeek: (payload: WorkspacePeekPayload) => void;
  initialListData?: LocalPlaybooksListPayload | null;
  initialDetailData?: LocalPlaybookDetailPayload | null;
  defaultAuditOpen?: boolean;
}) {
  const { t } = useWebI18n();
  const [listData, setListData] = useState<LocalPlaybooksListPayload | null>(
    initialListData ?? null,
  );
  const [detailData, setDetailData] = useState<LocalPlaybookDetailPayload | null>(
    initialDetailData ?? null,
  );
  const [activeTag, setActiveTag] = useState<string | "all">("all");
  const [activeBudget, setActiveBudget] = useState<PlaybookBudgetCondition | "all">("all");
  const [activeCadence, setActiveCadence] = useState<PlaybookCadenceCondition | "all">("all");
  const [activeTeamSize, setActiveTeamSize] = useState<PlaybookTeamSizeCondition | "all">("all");
  const [activeTimeToResults, setActiveTimeToResults] = useState<
    PlaybookTimeToResultsCondition | "all"
  >("all");
  const [auditOpen, setAuditOpen] = useState<boolean>(defaultAuditOpen);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(
    playbookId ? !initialDetailData : !initialListData,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    if (playbookId) {
      setDetailData((prev) =>
        prev && (prev.playbook.slug === playbookId || prev.playbook.id === playbookId)
          ? prev
          : null,
      );
      apiGet<LocalPlaybookDetailPayload>(`/api/playbooks/${encodeURIComponent(playbookId)}`)
        .then((res) => {
          if (!cancelled) setDetailData(res);
        })
        .catch((err) => {
          if (!cancelled) {
            setDetailData(null);
            setError(err instanceof Error ? err.message : t("playbooks.loadDetailError"));
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      setDetailData(null);
      apiGet<LocalPlaybooksListPayload>("/api/playbooks")
        .then((res) => {
          if (!cancelled) setListData(res);
        })
        .catch((err) => {
          if (!cancelled) {
            setListData(null);
            setError(err instanceof Error ? err.message : t("playbooks.loadListError"));
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [playbookId, t]);

  const allItems = listData?.items ?? [];

  const facetCounts = useMemo(
    () => computePlaybookFacetCounts(allItems, activeTag, t),
    [allItems, activeTag, t],
  );

  const effectiveTag = facetCounts.effectiveTag;
  const effectiveBudget: PlaybookBudgetCondition | "all" =
    activeBudget === "all" || facetCounts.budgets.some((b) => b.id === activeBudget)
      ? activeBudget
      : "all";
  const effectiveCadence: PlaybookCadenceCondition | "all" =
    activeCadence === "all" || facetCounts.cadences.some((c) => c.id === activeCadence)
      ? activeCadence
      : "all";
  const effectiveTeamSize: PlaybookTeamSizeCondition | "all" =
    activeTeamSize === "all" || facetCounts.teamSizes.some((ts) => ts.id === activeTeamSize)
      ? activeTeamSize
      : "all";
  const effectiveTimeToResults: PlaybookTimeToResultsCondition | "all" =
    activeTimeToResults === "all" ||
    facetCounts.timeToResults.some((t) => t.id === activeTimeToResults)
      ? activeTimeToResults
      : "all";

  const visibleItems = useMemo(
    () =>
      filterLocalPlaybooks(allItems, {
        tag: effectiveTag,
        budget: effectiveBudget,
        cadence: effectiveCadence,
        teamSize: effectiveTeamSize,
        timeToResults: effectiveTimeToResults,
        query,
      }),
    [allItems, effectiveTag, effectiveBudget, effectiveCadence, effectiveTeamSize, effectiveTimeToResults, query],
  );

  if (playbookId) {
    const activeDetailData =
      detailData &&
      (detailData.playbook.slug === playbookId || detailData.playbook.id === playbookId)
        ? detailData
        : null;
    const exportId = activeDetailData?.playbook.slug ?? playbookId;
    const yamlExportHref = `/api/playbooks/${encodeURIComponent(exportId)}/export?format=yaml`;
    const mdExportHref = `/api/playbooks/${encodeURIComponent(exportId)}/export?format=md`;

    return (
      <div className="qw-stack">
        {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
        {loading ? <p className="qw-page-sub">{t("playbooks.loadingDetail")}</p> : null}
        {activeDetailData ? (
          <PlaybookDetailErrorBoundary
            key={playbookId}
            playbookId={playbookId}
            onBack={() => onNavigate("/playbooks")}
            t={t}
          >
            <PlaybookCardView
              mode="detail"
              playbook={activeDetailData.playbook}
              detail={activeDetailData.detail}
              backHref="/playbooks"
              backLabel={t("playbooks.backAllLabel")}
              relatedHref={(id) =>
                id.startsWith("pb_") ? null : `/playbooks/${encodeURIComponent(id)}`
              }
              relatedPlaybook={(id) => activeDetailData.related?.[id] ?? null}
              onInspect={onInspect}
              onPeek={onPeek}
              headerActionsSlot={
                <div className="qw-row" data-playbook-export-actions="true">
                  {activeDetailData.location ? (
                    <span className="qw-meta-chip" title={t("playbooks.localFileTitle")}>
                      {activeDetailData.location}
                    </span>
                  ) : null}
                  <a
                    href={yamlExportHref}
                    download
                    className="qw-btn-subtle"
                    data-export-format="yaml"
                  >
                    <FileCode2 size={13} aria-hidden="true" />
                    <span>{t("playbooks.exportYaml")}</span>
                    <Download size={12} aria-hidden="true" />
                  </a>
                  <a
                    href={mdExportHref}
                    download
                    className="qw-btn-subtle"
                    data-export-format="md"
                  >
                    <FileText size={13} aria-hidden="true" />
                    <span>{t("playbooks.exportMd")}</span>
                    <Download size={12} aria-hidden="true" />
                  </a>
                </div>
              }
            />
          </PlaybookDetailErrorBoundary>
        ) : null}
      </div>
    );
  }

  const hasActiveFilters =
    effectiveTag !== "all" ||
    effectiveBudget !== "all" ||
    effectiveCadence !== "all" ||
    effectiveTeamSize !== "all" ||
    effectiveTimeToResults !== "all" ||
    query.trim().length > 0;
  const hasConditionChips =
    facetCounts.budgets.length > 0 ||
    facetCounts.cadences.length > 0 ||
    facetCounts.teamSizes.length > 0 ||
    facetCounts.timeToResults.length > 0;

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{t("playbooks.title")}</h1>
          <p className="qw-page-sub">
            {t("playbooks.subtitleBefore")}
            <code>{listData?.playbooksDir ?? "~/.quietwinners/playbooks"}</code>
            {t("playbooks.subtitleAfter")}
          </p>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
      {loading ? <p className="qw-page-sub">{t("playbooks.scanning")}</p> : null}

      {listData?.audit && listData.audit.total_playbooks > 0 ? (
        <PlaybookAuditBanner
          audit={listData.audit}
          items={allItems}
          open={auditOpen}
          onToggleOpen={() => setAuditOpen((prev) => !prev)}
          onNavigate={onNavigate}
        />
      ) : null}

      <PlaybookCardView
        mode="list"
        items={visibleItems}
        itemHref={(item) => `/playbooks/${encodeURIComponent(item.slug)}`}
        onInspect={onInspect}
        onPeek={onPeek}
        filterBarSlot={
          <div className="qw-pb-dual-filter">
            <div className="qw-pb-filter-top">
              <div className="qw-preset-bar" role="group" aria-label={t("playbooks.filterTagAria")}>
                <button
                  type="button"
                  data-tag-chip="all"
                  aria-pressed={effectiveTag === "all"}
                  className={`qw-preset-btn ${effectiveTag === "all" ? "is-active" : ""}`}
                  onClick={() => setActiveTag("all")}
                >
                  {t("playbooks.filterAll", { count: allItems.length })}
                </button>
                {facetCounts.tags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    data-tag-chip={tag.id}
                    aria-pressed={effectiveTag === tag.id}
                    className={`qw-preset-btn ${effectiveTag === tag.id ? "is-active" : ""}`}
                    onClick={() => setActiveTag(effectiveTag === tag.id ? "all" : tag.id)}
                  >
                    {tag.label} ({tag.count})
                  </button>
                ))}
              </div>

              <div className="qw-row qw-pb-search-wrap">
                <Search size={14} aria-hidden="true" />
                <input
                  className="qw-input"
                  style={{ flex: 1 }}
                  placeholder={t("playbooks.searchPlaceholder")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>

            {hasConditionChips ? (
              <div className="qw-preset-bar" role="group" aria-label={t("playbooks.filterConditionsAria")}>
                {facetCounts.budgets.map((item) => (
                  <button
                    key={`budget:${item.id}`}
                    type="button"
                    data-condition-chip={`budget:${item.id}`}
                    aria-pressed={effectiveBudget === item.id}
                    className={`qw-preset-btn ${effectiveBudget === item.id ? "is-active" : ""}`}
                    onClick={() =>
                      setActiveBudget(effectiveBudget === item.id ? "all" : item.id)
                    }
                  >
                    {item.label} ({item.count})
                  </button>
                ))}
                {facetCounts.cadences.map((item) => (
                  <button
                    key={`cadence:${item.id}`}
                    type="button"
                    data-condition-chip={`cadence:${item.id}`}
                    aria-pressed={effectiveCadence === item.id}
                    className={`qw-preset-btn ${effectiveCadence === item.id ? "is-active" : ""}`}
                    onClick={() =>
                      setActiveCadence(effectiveCadence === item.id ? "all" : item.id)
                    }
                  >
                    {item.label} ({item.count})
                  </button>
                ))}
                {facetCounts.teamSizes.map((item) => (
                  <button
                    key={`team:${item.id}`}
                    type="button"
                    data-condition-chip={`team_size:${item.id}`}
                    aria-pressed={effectiveTeamSize === item.id}
                    className={`qw-preset-btn ${effectiveTeamSize === item.id ? "is-active" : ""}`}
                    onClick={() =>
                      setActiveTeamSize(effectiveTeamSize === item.id ? "all" : item.id)
                    }
                  >
                    {item.label} ({item.count})
                  </button>
                ))}
                {facetCounts.timeToResults.map((item) => (
                  <button
                    key={`time:${item.id}`}
                    type="button"
                    data-condition-chip={`time_to_results:${item.id}`}
                    aria-pressed={effectiveTimeToResults === item.id}
                    className={`qw-preset-btn ${effectiveTimeToResults === item.id ? "is-active" : ""}`}
                    onClick={() =>
                      setActiveTimeToResults(
                        effectiveTimeToResults === item.id ? "all" : item.id,
                      )
                    }
                  >
                    {item.label} ({item.count})
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        }
        emptySlot={
          hasActiveFilters && allItems.length > 0 ? (
            <div className="qw-empty-state">
              <h2 className="qw-empty-title">{t("playbooks.noMatchTitle")}</h2>
              <p className="qw-empty-body">{t("playbooks.noMatchBody")}</p>
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="qw-btn-subtle"
                  onClick={() => {
                    setActiveTag("all");
                    setActiveBudget("all");
                    setActiveCadence("all");
                    setActiveTeamSize("all");
                    setActiveTimeToResults("all");
                    setQuery("");
                  }}
                >
                  {t("playbooks.clearFilters")}
                </button>
              </div>
            </div>
          ) : (
            <div className="qw-empty-state">
              <h2 className="qw-empty-title">{t("playbooks.emptyTitle")}</h2>
              <p className="qw-empty-body">
                {t("playbooks.emptyBodyBefore")}
                <code>{listData?.playbooksDir ?? "~/.quietwinners/playbooks"}</code>
                {t("playbooks.emptyBodyAfter")}
              </p>
            </div>
          )
        }
      />
    </div>
  );
}
