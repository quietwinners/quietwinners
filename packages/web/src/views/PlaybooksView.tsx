import {
  PLAYBOOK_CATEGORIES,
  PLAYBOOK_PHASES,
  type PlaybookAuditReport,
  type PlaybookCategory,
  type PlaybookPhase,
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
import type { LocalPlaybookDetailPayload, LocalPlaybooksListPayload } from "../types.js";

export const PHASE_LABELS: Readonly<Record<PlaybookPhase, string>> = {
  idea_validation: "Idea & Validation",
  product_design: "Product & Design",
  build_ship: "Build & Launch",
  acquisition: "Acquisition",
  activation_revenue: "Activation & Revenue",
  retention_growth: "Retention & Compounding",
};

export const CATEGORY_LABELS: Readonly<Record<PlaybookCategory, string>> = {
  idea_discovery: "Idea Discovery",
  demand_validation: "Demand & Competitor Validation",
  positioning_mvp: "Positioning & MVP Scoping",
  ux_copywriting: "UX & Conversion Copy",
  engineering_launch: "AI Build & Launch Infra",
  programmatic_seo: "Programmatic SEO & Free Tools",
  content_social: "Content & Social",
  creators_affiliates: "Creators, KOLs & Affiliates",
  paid_acquisition: "Paid Ads & Funnels",
  directories_ecosystems: "Directories & Ecosystems",
  geo_ai_search: "GEO & AI Search",
  outbound_partnerships: "Outbound & Partnerships",
  landing_onboarding: "Landing Pages & Onboarding",
  pricing_paywalls: "Pricing & Paywalls",
  lifecycle_retention: "Lifecycle & Retention Loops",
  product_led_virality: "Product-Led Virality",
  analytics_experiments: "Analytics & Experiments",
  ops_compliance: "Survival Ops & Guardrails",
};

export function matchesPlaybookPhase(item: PlaybookSummaryData, phase: PlaybookPhase): boolean {
  return (
    item.primaryPhase === phase ||
    Boolean(item.secondaryPhases && item.secondaryPhases.includes(phase))
  );
}

export function computePlaybookAxisCounts(
  items: readonly PlaybookSummaryData[],
  activePhase: PlaybookPhase | "all",
): {
  effectivePhase: PlaybookPhase | "all";
  phases: Array<{ id: PlaybookPhase; label: string; count: number }>;
  categories: Array<{ id: PlaybookCategory; label: string; count: number }>;
} {
  const phases = PLAYBOOK_PHASES.map((phase) => ({
    id: phase,
    label: PHASE_LABELS[phase],
    count: items.filter((item) => matchesPlaybookPhase(item, phase)).length,
  })).filter((entry) => entry.count > 0);

  const effectivePhase: PlaybookPhase | "all" =
    activePhase === "all" || phases.some((p) => p.id === activePhase) ? activePhase : "all";

  const scoped =
    effectivePhase === "all"
      ? items
      : items.filter((item) => matchesPlaybookPhase(item, effectivePhase));

  const categories = PLAYBOOK_CATEGORIES.map((category) => ({
    id: category,
    label: CATEGORY_LABELS[category],
    count: scoped.filter((item) => Boolean(item.categories?.includes(category))).length,
  })).filter((entry) => entry.count > 0);

  return { effectivePhase, phases, categories };
}

export function filterLocalPlaybooks(
  items: readonly PlaybookSummaryData[],
  options: {
    phase: PlaybookPhase | "all";
    category: PlaybookCategory | "all";
    query: string;
  },
): PlaybookSummaryData[] {
  const needle = options.query.trim().toLowerCase();
  return items.filter((item) => {
    if (options.phase !== "all" && !matchesPlaybookPhase(item, options.phase)) {
      return false;
    }
    if (options.category !== "all" && !item.categories?.includes(options.category)) {
      return false;
    }
    if (needle) {
      const haystack = [
        item.id,
        item.slug,
        item.title,
        item.summary,
        item.primaryPhase ?? "",
        ...(item.secondaryPhases ?? []),
        ...(item.categories ?? []),
        ...(item.tags ?? []).map((t) => t.label),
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
      aria-label="Playbook library health audit"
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
            <strong>Library Health Audit</strong>
          </div>
          <div className="qw-audit-counts">
            <span className="qw-audit-metric" data-audit-metric="active">
              Active: <strong>{audit.active_count}</strong>
            </span>
            <span className="qw-audit-metric" data-audit-metric="draft">
              Draft: <strong>{audit.draft_count}</strong>
            </span>
            <span
              className={`qw-audit-metric ${audit.contested_count > 0 ? "qw-audit-metric--warn" : ""}`}
              data-audit-metric="contested"
            >
              Contested: <strong>{audit.contested_count}</strong>
            </span>
            <span
              className={`qw-audit-metric ${audit.stale_ids.length > 0 ? "qw-audit-metric--warn" : ""}`}
              data-audit-metric="stale"
            >
              Stale (&gt;180d): <strong>{audit.stale_ids.length}</strong>
            </span>
            <span
              className={`qw-audit-metric ${audit.high_inference_ids.length > 0 ? "qw-audit-metric--warn" : ""}`}
              data-audit-metric="high_inference"
            >
              High inference: <strong>{audit.high_inference_ids.length}</strong>
            </span>
            {audit.superseded_count > 0 ? (
              <span className="qw-audit-metric" data-audit-metric="superseded">
                Superseded: <strong>{audit.superseded_count}</strong>
              </span>
            ) : null}
            {audit.issues.length > 0 ? (
              <span className="qw-audit-metric qw-audit-metric--risk" data-audit-metric="issues">
                Validation issues: <strong>{audit.issues.length}</strong>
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
            <span>{open ? "Hide audit details" : "Inspect audit details"}</span>
            {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        ) : null}
      </div>

      {open && hasDetails ? (
        <div className="qw-audit-drawer" data-audit-drawer="open">
          {audit.contested_ids.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="contested">
              <span className="qw-audit-group-label">Contested playbooks</span>
              <div className="qw-audit-id-list">
                {audit.contested_ids.map((id) => renderIdChip(id, "contested"))}
              </div>
            </div>
          ) : null}

          {audit.stale_ids.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="stale">
              <span className="qw-audit-group-label">Stale (unverified for over 180 days)</span>
              <div className="qw-audit-id-list">
                {audit.stale_ids.map((id) => renderIdChip(id, "stale"))}
              </div>
            </div>
          ) : null}

          {audit.high_inference_ids.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="high_inference">
              <span className="qw-audit-group-label">High inference ratio (&gt;50%)</span>
              <div className="qw-audit-id-list">
                {audit.high_inference_ids.map((id) => renderIdChip(id, "high-inf"))}
              </div>
            </div>
          ) : null}

          {audit.superseded_ids.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="superseded">
              <span className="qw-audit-group-label">Superseded tombstones</span>
              <div className="qw-audit-id-list">
                {audit.superseded_ids.map((id) => renderIdChip(id, "superseded"))}
              </div>
            </div>
          ) : null}

          {audit.issues.length > 0 ? (
            <div className="qw-audit-group" data-audit-group="issues">
              <span className="qw-audit-group-label">Validation errors</span>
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
  { playbookId: string; onBack: () => void; children: ReactNode },
  { hasError: boolean; message: string | null }
> {
  constructor(props: { playbookId: string; onBack: () => void; children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: null };
  }

  static getDerivedStateFromError(error: unknown): { hasError: boolean; message: string | null } {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "Could not render playbook.",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="qw-notice qw-notice--error" role="alert">
          <p>
            Could not render playbook <code>{this.props.playbookId}</code>:{" "}
            {this.state.message ?? "Malformed playbook data."}
          </p>
          <button type="button" className="qw-btn-subtle" onClick={this.props.onBack}>
            Back to all local playbooks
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
  const [listData, setListData] = useState<LocalPlaybooksListPayload | null>(
    initialListData ?? null,
  );
  const [detailData, setDetailData] = useState<LocalPlaybookDetailPayload | null>(
    initialDetailData ?? null,
  );
  const [activePhase, setActivePhase] = useState<PlaybookPhase | "all">("all");
  const [activeCategory, setActiveCategory] = useState<PlaybookCategory | "all">("all");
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
            setError(err instanceof Error ? err.message : "Could not load local playbook.");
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
            setError(err instanceof Error ? err.message : "Could not list local playbooks.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [playbookId]);

  const allItems = listData?.items ?? [];

  const axisCounts = useMemo(
    () => computePlaybookAxisCounts(allItems, activePhase),
    [allItems, activePhase],
  );

  const effectivePhase = axisCounts.effectivePhase;

  const effectiveCategory: PlaybookCategory | "all" =
    activeCategory === "all" || axisCounts.categories.some((c) => c.id === activeCategory)
      ? activeCategory
      : "all";

  const visibleItems = useMemo(
    () =>
      filterLocalPlaybooks(allItems, {
        phase: effectivePhase,
        category: effectiveCategory,
        query,
      }),
    [allItems, effectivePhase, effectiveCategory, query],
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
        {loading ? <p className="qw-page-sub">Loading local playbook...</p> : null}
        {activeDetailData ? (
          <PlaybookDetailErrorBoundary
            key={playbookId}
            playbookId={playbookId}
            onBack={() => onNavigate("/playbooks")}
          >
            <PlaybookCardView
              mode="detail"
              playbook={activeDetailData.playbook}
              detail={activeDetailData.detail}
              backHref="/playbooks"
              backLabel="All Local Playbooks"
              relatedHref={(id) =>
                id.startsWith("pb_") ? null : `/playbooks/${encodeURIComponent(id)}`
              }
              siteHref={(host) => `/sites/${encodeURIComponent(host)}`}
              onInspect={onInspect}
              onPeek={onPeek}
              headerActionsSlot={
                <div className="qw-row" data-playbook-export-actions="true">
                  {activeDetailData.location ? (
                    <span className="qw-meta-chip" title="Local file">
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
                    <span>Export .yaml</span>
                    <Download size={12} aria-hidden="true" />
                  </a>
                  <a
                    href={mdExportHref}
                    download
                    className="qw-btn-subtle"
                    data-export-format="md"
                  >
                    <FileText size={13} aria-hidden="true" />
                    <span>Export .md</span>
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
    effectivePhase !== "all" || effectiveCategory !== "all" || query.trim().length > 0;

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">Local Playbooks</h1>
          <p className="qw-page-sub">
            Private YAML and Markdown playbooks read from{" "}
            <code>{listData?.playbooksDir ?? "~/.quietwinners/playbooks"}</code> (zero network
            upload).
          </p>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
      {loading ? <p className="qw-page-sub">Scanning local playbooks...</p> : null}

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
              <div className="qw-segmented" role="tablist" aria-label="Filter by lifecycle phase">
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectivePhase === "all"}
                  data-phase-tab="all"
                  className={`qw-segmented-btn ${effectivePhase === "all" ? "is-active" : ""}`}
                  onClick={() => {
                    setActivePhase("all");
                    setActiveCategory("all");
                  }}
                >
                  <span>All</span>
                  <span className="qw-segmented-count">{allItems.length}</span>
                </button>
                {axisCounts.phases.map((phase) => (
                  <button
                    key={phase.id}
                    type="button"
                    role="tab"
                    aria-selected={effectivePhase === phase.id}
                    data-phase-tab={phase.id}
                    className={`qw-segmented-btn ${effectivePhase === phase.id ? "is-active" : ""}`}
                    onClick={() => {
                      setActivePhase(phase.id);
                      setActiveCategory("all");
                    }}
                  >
                    <span>{phase.label}</span>
                    <span className="qw-segmented-count">{phase.count}</span>
                  </button>
                ))}
              </div>

              <div className="qw-row qw-pb-search-wrap">
                <Search size={14} aria-hidden="true" />
                <input
                  className="qw-input"
                  style={{ flex: 1 }}
                  placeholder="Filter local playbooks..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>

            {axisCounts.categories.length > 0 ? (
              <div className="qw-preset-bar" role="group" aria-label="Filter by category">
                <button
                  type="button"
                  data-category-chip="all"
                  aria-pressed={effectiveCategory === "all"}
                  className={`qw-preset-btn ${effectiveCategory === "all" ? "is-active" : ""}`}
                  onClick={() => setActiveCategory("all")}
                >
                  All categories
                </button>
                {axisCounts.categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    data-category-chip={cat.id}
                    aria-pressed={effectiveCategory === cat.id}
                    className={`qw-preset-btn ${effectiveCategory === cat.id ? "is-active" : ""}`}
                    onClick={() => setActiveCategory(cat.id)}
                  >
                    {cat.label} ({cat.count})
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        }
        emptySlot={
          hasActiveFilters && allItems.length > 0 ? (
            <div className="qw-empty-state">
              <h2 className="qw-empty-title">No matching playbooks</h2>
              <p className="qw-empty-body">
                No local playbooks match the current phase, category, and search filters.
              </p>
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="qw-btn-subtle"
                  onClick={() => {
                    setActivePhase("all");
                    setActiveCategory("all");
                    setQuery("");
                  }}
                >
                  Clear filters
                </button>
              </div>
            </div>
          ) : (
            <div className="qw-empty-state">
              <h2 className="qw-empty-title">No local playbook files found</h2>
              <p className="qw-empty-body">
                Drop YAML (.yaml) or Markdown (.md) files into{" "}
                <code>{listData?.playbooksDir ?? "~/.quietwinners/playbooks"}</code> to browse,
                audit, and export them locally.
              </p>
            </div>
          )
        }
      />
    </div>
  );
}
