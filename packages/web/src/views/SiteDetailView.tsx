import { Download, FileText, GitCompare, Search } from "lucide-react";
import { useEffect, useState } from "react";

import {
  SiteLiveCardGrid,
  SiteTimelineFeed,
  WorkspaceSiteBadge,
  type WorkspaceInspectPayload,
  type WorkspacePeekPayload,
} from "@quietwinners/renderer";

import { apiGet, apiPost } from "../api.js";
import { useWebI18n } from "../i18n.js";
import type { WebMessageKey } from "../locales/index.js";
import { AppLink } from "../navigation.js";
import type { SiteDetailPayload, SiteSummaryItem } from "../types.js";

export function SiteDetailView({
  host,
  sites,
  onNavigate,
  onInspect,
  onPeek,
  onReloadBootstrap,
}: {
  host: string | null;
  sites: readonly SiteSummaryItem[];
  onNavigate: (href: string) => void;
  onInspect: (payload: WorkspaceInspectPayload) => void;
  onPeek: (payload: WorkspacePeekPayload) => void;
  onReloadBootstrap: () => Promise<void>;
}) {
  const { t } = useWebI18n();
  const [filter, setFilter] = useState("");
  const [detail, setDetail] = useState<SiteDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const formatMode = (mode: string | null) => {
    const raw = mode ?? "custom";
    const key = `sites.mode.${raw}` as WebMessageKey;
    const translated = t(key);
    return translated === key ? raw : translated;
  };

  useEffect(() => {
    if (!host) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotice(null);
    apiGet<SiteDetailPayload>(`/api/sites/${encodeURIComponent(host)}`)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setDetail(null);
          setError(err instanceof Error ? err.message : t("sites.loadError"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [host, t]);

  if (!host) {
    const q = filter.trim().toLowerCase();
    const visibleSites = q ? sites.filter((s) => s.host.toLowerCase().includes(q)) : sites;
    return (
      <div className="qw-stack">
        <div className="qw-page-head">
          <div>
            <h1 className="qw-page-title">{t("sites.listTitle")}</h1>
            <p className="qw-page-sub">{t("sites.listSubtitle")}</p>
          </div>
        </div>

        <div className="qw-row" style={{ maxWidth: 360 }}>
          <Search size={14} aria-hidden="true" />
          <input
            className="qw-input"
            style={{ flex: 1 }}
            placeholder={t("sites.filterPlaceholder")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>

        {visibleSites.length === 0 ? (
          <div className="qw-empty-state">
            <h2 className="qw-empty-title">{t("sites.emptyTitle")}</h2>
            <p className="qw-empty-body">{t("sites.emptyBody")}</p>
          </div>
        ) : (
          <div className="qw-table-wrap">
            <table className="qw-table">
              <thead>
                <tr>
                  <th>{t("sites.table.site")}</th>
                  <th>{t("sites.table.findings")}</th>
                  <th>{t("sites.table.evidence")}</th>
                  <th>{t("sites.table.teardowns")}</th>
                  <th>{t("sites.table.lastActivity")}</th>
                  <th>{t("sites.table.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {visibleSites.map((site) => (
                  <tr key={site.host}>
                    <td>
                      <a
                        href={`/sites/${encodeURIComponent(site.host)}`}
                        className="qw-spec-link qw-row"
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(`/sites/${encodeURIComponent(site.host)}`);
                        }}
                      >
                        <WorkspaceSiteBadge host={site.host} size="sm" />
                        <strong>{site.host}</strong>
                      </a>
                    </td>
                    <td>{site.findingsCount}</td>
                    <td>{site.evidenceCount}</td>
                    <td>{site.teardownsCount}</td>
                    <td>{site.latestActivityAt ? site.latestActivityAt.slice(0, 10) : "-"}</td>
                    <td>
                      <div className="qw-row">
                        <button
                          type="button"
                          className="qw-btn-subtle"
                          onClick={() => onNavigate(`/sites/${encodeURIComponent(site.host)}`)}
                        >
                          {t("sites.inspectBtn")}
                        </button>
                        {site.latestTeardownId ? (
                          <AppLink
                            to={`/teardowns/${encodeURIComponent(site.latestTeardownId)}`}
                            className="qw-btn-subtle"
                          >
                            {t("sites.latestReportBtn")}
                          </AppLink>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  async function handleRunCompare() {
    if (!host) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiPost<{ recordedDiffs: number }>(
        `/api/sites/${encodeURIComponent(host)}/compare`,
        {},
      );
      setNotice(
        res.recordedDiffs > 0
          ? t("sites.compareDiffsNotice", { count: res.recordedDiffs })
          : t("sites.compareNoDiffsNotice"),
      );
      const refreshed = await apiGet<SiteDetailPayload>(`/api/sites/${encodeURIComponent(host)}`);
      setDetail(refreshed);
      await onReloadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("sites.compareError"));
    }
  }

  async function handleArchiveDiff(diffId: string, archived: boolean) {
    if (!host) return;
    setError(null);
    try {
      await apiPost("/api/site-diffs/archive", { diff_id: diffId, archived });
      const refreshed = await apiGet<SiteDetailPayload>(`/api/sites/${encodeURIComponent(host)}`);
      setDetail(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("sites.archiveError"));
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{host}</h1>
          <p className="qw-page-sub">{t("sites.detailSubtitle")}</p>
        </div>
        <div className="qw-row">
          <button type="button" className="qw-btn-primary" onClick={() => void handleRunCompare()}>
            <GitCompare size={13} /> {t("sites.compareBtn")}
          </button>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
      {notice ? <div className="qw-notice qw-notice--success">{notice}</div> : null}

      {loading ? <p className="qw-page-sub">{t("sites.loadingDetail")}</p> : null}

      {detail ? (
        <>
          <SiteLiveCardGrid
            site={{
              host: detail.host,
              displayHost: detail.canonicalHost,
              summary:
                detail.referencedBy.length > 0
                  ? t("sites.trackedIn", {
                      projects: detail.referencedBy.map((r) => r.projectName).join(", "),
                    })
                  : null,
            }}
            metrics={detail.metrics}
            findings={detail.findings}
            recentChanges={detail.diffs}
            onInspect={onInspect}
            onPeek={onPeek}
          />

          <div className="qw-stack">
            <h2 className="qw-page-title" style={{ fontSize: 16 }}>
              {t("sites.savedTeardownsHeading", { count: detail.teardowns.length })}
            </h2>
            {detail.teardowns.length === 0 ? (
              <div className="qw-notice">
                {t("sites.noSavedTeardowns", { host: detail.host })}
              </div>
            ) : (
              <div className="qw-table-wrap">
                <table className="qw-table">
                  <thead>
                    <tr>
                      <th>{t("sites.teardownsTable.headline")}</th>
                      <th>{t("sites.teardownsTable.mode")}</th>
                      <th>{t("sites.teardownsTable.created")}</th>
                      <th>{t("sites.teardownsTable.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.teardowns.map((td) => (
                      <tr key={td.id}>
                        <td>{td.headline || t("sites.teardownFallbackTitle", { host: td.host })}</td>
                        <td>
                          <span className="qw-meta-chip">{formatMode(td.mode)}</span>
                        </td>
                        <td>{td.createdAt.slice(0, 10)}</td>
                        <td>
                          <div className="qw-row">
                            <AppLink
                              to={`/teardowns/${encodeURIComponent(td.id)}`}
                              className="qw-btn-subtle"
                            >
                              <FileText size={12} /> {t("sites.openReportBtn")}
                            </AppLink>
                            <a
                              href={`/teardowns/${encodeURIComponent(td.id)}/export`}
                              className="qw-btn-subtle"
                            >
                              <Download size={12} /> {t("sites.exportHtmlBtn")}
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="qw-stack">
            <h2 className="qw-page-title" style={{ fontSize: 16 }}>
              {t("sites.changesHeading", { count: detail.diffs.length })}
            </h2>
            <SiteTimelineFeed
              items={detail.diffs}
              layout="list"
              onInspect={onInspect}
              itemActionSlot={(item) => (
                <button
                  type="button"
                  className="qw-btn-subtle"
                  onClick={() => void handleArchiveDiff(item.id, !item.archived)}
                >
                  {item.archived ? t("sites.unarchiveBtn") : t("sites.archiveBtn")}
                </button>
              )}
              emptySlot={
                <div className="qw-notice">{t("sites.noChanges", { host: detail.host })}</div>
              }
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
