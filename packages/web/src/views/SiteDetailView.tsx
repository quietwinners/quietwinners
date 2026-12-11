import { Download, ExternalLink, Eye, GitCompare, Search } from "lucide-react";
import { useEffect, useState } from "react";

import { isLocalProjectId } from "@quietwinners/core/browser";
import {
  SiteLiveCardGrid,
  SiteTimelineFeed,
  WorkspaceSiteBadge,
  type WorkspaceInspectPayload,
  type WorkspacePeekPayload,
} from "@quietwinners/renderer";

import { apiGet, apiPost } from "../api.js";
import type { SiteDetailPayload, SiteSummaryItem } from "../types.js";

export function SiteDetailView({
  host,
  sites,
  activeProjectId,
  connected,
  onNavigate,
  onInspect,
  onPeek,
  onReloadBootstrap,
}: {
  host: string | null;
  sites: readonly SiteSummaryItem[];
  activeProjectId: string | null;
  connected: boolean;
  onNavigate: (href: string) => void;
  onInspect: (payload: WorkspaceInspectPayload) => void;
  onPeek: (payload: WorkspacePeekPayload) => void;
  onReloadBootstrap: () => Promise<void>;
}) {
  const [filter, setFilter] = useState("");
  const [detail, setDetail] = useState<SiteDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
          setError(err instanceof Error ? err.message : "Could not load site details.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [host]);

  if (!host) {
    const q = filter.trim().toLowerCase();
    const visibleSites = q ? sites.filter((s) => s.host.toLowerCase().includes(q)) : sites;
    return (
      <div className="qw-stack">
        <div className="qw-page-head">
          <div>
            <h1 className="qw-page-title">Researched Sites</h1>
            <p className="qw-page-sub">
              All sites stored in your local SQLite research database. Select a site to inspect live
              findings, change diffs, and saved teardowns.
            </p>
          </div>
        </div>

        <div className="qw-row" style={{ maxWidth: 360 }}>
          <Search size={14} aria-hidden="true" />
          <input
            className="qw-input"
            style={{ flex: 1 }}
            placeholder="Filter by hostname..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>

        {visibleSites.length === 0 ? (
          <div className="qw-empty-state">
            <h2 className="qw-empty-title">No researched sites yet</h2>
            <p className="qw-empty-body">
              Run a local teardown or query site data through MCP to populate your local site
              research store.
            </p>
          </div>
        ) : (
          <div className="qw-table-wrap">
            <table className="qw-table">
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Findings</th>
                  <th>Evidence</th>
                  <th>Teardowns</th>
                  <th>Last Activity</th>
                  <th>Actions</th>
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
                          Inspect
                        </button>
                        {site.latestTeardownId ? (
                          <a
                            href={`/teardowns/${encodeURIComponent(site.latestTeardownId)}`}
                            className="qw-btn-subtle"
                          >
                            Latest Report
                          </a>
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
          ? `Recorded ${res.recordedDiffs} local change diff(s) from the latest findings.`
          : "Baseline updated; no changes detected since the last local comparison.",
      );
      const refreshed = await apiGet<SiteDetailPayload>(`/api/sites/${encodeURIComponent(host)}`);
      setDetail(refreshed);
      await onReloadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run local comparison.");
    }
  }

  async function handleToggleWatch() {
    if (!host) return;
    setError(null);
    try {
      const isWatched = detail?.watch && detail.watch.status === "active";
      const canLinkProject =
        Boolean(activeProjectId) && (!connected || !isLocalProjectId(activeProjectId!));
      await apiPost("/api/watchlist", {
        action: isWatched ? "stop" : "upsert",
        site: host,
        ...(!isWatched && canLinkProject ? { link_project_ids: [activeProjectId] } : {}),
        ...(!isWatched && !canLinkProject ? { account_pinned: true } : {}),
      });
      const refreshed = await apiGet<SiteDetailPayload>(`/api/sites/${encodeURIComponent(host)}`);
      setDetail(refreshed);
      await onReloadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update watchlist.");
    }
  }

  async function handleArchiveDiff(diffId: string, archived: boolean) {
    if (!host) return;
    setError(null);
    try {
      await apiPost("/api/watch-feedback", {
        action: "archive",
        diff_source: "site_diffs",
        diff_id: diffId,
        archived,
      });
      const refreshed = await apiGet<SiteDetailPayload>(`/api/sites/${encodeURIComponent(host)}`);
      setDetail(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not archive diff.");
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{host}</h1>
          <p className="qw-page-sub">
            Local research observations, saved teardowns, and re-run comparison timeline.
          </p>
        </div>
        <div className="qw-row">
          <button type="button" className="qw-btn-subtle" onClick={() => void handleRunCompare()}>
            <GitCompare size={13} /> Compare &amp; Record Diffs
          </button>
          <button type="button" className="qw-btn-primary" onClick={() => void handleToggleWatch()}>
            <Eye size={13} /> {detail?.watch?.status === "active" ? "Stop Watching" : "Watch Site"}
          </button>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
      {notice ? <div className="qw-notice qw-notice--success">{notice}</div> : null}

      {loading ? <p className="qw-page-sub">Loading site records...</p> : null}

      {detail ? (
        <>
          <SiteLiveCardGrid
            site={{
              host: detail.host,
              displayHost: detail.canonicalHost,
              summary:
                detail.referencedBy.length > 0
                  ? `Tracked in ${detail.referencedBy.map((r) => r.projectName).join(", ")}`
                  : null,
            }}
            metrics={detail.metrics}
            findings={detail.findings}
            recentChanges={detail.diffs}
            onInspect={onInspect}
            onPeek={onPeek}
            sharedWatchBadgeSlot={
              detail.watch?.status === "active" ? (
                <span className="qw-meta-chip">Watched locally</span>
              ) : null
            }
          />

          <div className="qw-stack">
            <h2 className="qw-page-title" style={{ fontSize: 16 }}>
              Saved Teardowns ({detail.teardowns.length})
            </h2>
            {detail.teardowns.length === 0 ? (
              <div className="qw-notice">No saved teardowns yet for {detail.host}.</div>
            ) : (
              <div className="qw-table-wrap">
                <table className="qw-table">
                  <thead>
                    <tr>
                      <th>Headline</th>
                      <th>Mode</th>
                      <th>Created</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.teardowns.map((td) => (
                      <tr key={td.id}>
                        <td>{td.headline || `${td.host} teardown`}</td>
                        <td>
                          <span className="qw-meta-chip">{td.mode ?? "custom"}</span>
                        </td>
                        <td>{td.createdAt.slice(0, 10)}</td>
                        <td>
                          <div className="qw-row">
                            <a
                              href={`/teardowns/${encodeURIComponent(td.id)}`}
                              className="qw-btn-subtle"
                            >
                              <ExternalLink size={12} /> Open Report
                            </a>
                            <a
                              href={`/teardowns/${encodeURIComponent(td.id)}/export`}
                              className="qw-btn-subtle"
                            >
                              <Download size={12} /> Export HTML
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
              Local Comparison Changes ({detail.diffs.length})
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
                  {item.archived ? "Unarchive" : "Archive"}
                </button>
              )}
              emptySlot={
                <div className="qw-notice">
                  No local comparison diffs recorded yet for {detail.host}. Re-run a teardown or
                  click Compare &amp; Record Diffs after updating findings.
                </div>
              }
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
