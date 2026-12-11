import { BellOff, Plus, Square } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { normalizeHost, type WatchFrequency, type WatchItemKind } from "@quietwinners/core/browser";
import {
  SiteTimelineFeed,
  WorkspaceSiteBadge,
  type WorkspaceInspectPayload,
} from "@quietwinners/renderer";

import { apiGet, apiPost } from "../api.js";
import type { ProjectRecord, WatchlistPayload } from "../types.js";

export function WatchlistView({
  activeProject,
  onNavigate,
  onInspect,
  onReloadBootstrap,
}: {
  activeProject: ProjectRecord | null;
  onNavigate: (href: string) => void;
  onInspect: (payload: WorkspaceInspectPayload) => void;
  onReloadBootstrap: () => Promise<void>;
}) {
  const [data, setData] = useState<WatchlistPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);

  const [siteInput, setSiteInput] = useState("");
  const [itemKind, setItemKind] = useState<WatchItemKind>("page_check");
  const [question, setQuestion] = useState("pricing");
  const [frequency, setFrequency] = useState<WatchFrequency>("weekly");
  const [linkActiveProject, setLinkActiveProject] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadWatchlist(withArchived = includeArchived) {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (withArchived) qs.set("include_archived", "1");
      const url = qs.toString() ? `/api/watchlist?${qs.toString()}` : "/api/watchlist";
      const res = await apiGet<WatchlistPayload>(url);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load watchlist.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWatchlist(includeArchived);
  }, [includeArchived]);

  async function handleAddWatch(event: FormEvent) {
    event.preventDefault();
    const cleanHost = normalizeHost(siteInput);
    if (!cleanHost) {
      setError("Enter a valid public website domain such as example.com.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const useProjectLink =
        data?.storage === "local" && activeProject !== null && linkActiveProject;
      await apiPost("/api/watchlist", {
        action: "upsert",
        site: cleanHost,
        ...(useProjectLink
          ? { link_project_ids: [activeProject!.project_id] }
          : { account_pinned: true }),
        items: [
          {
            item_kind: itemKind,
            question: question.trim() || "pricing",
            frequency,
          },
        ],
      });
      setSiteInput("");
      setNotice(`Added ${cleanHost} to your watchlist.`);
      await Promise.all([loadWatchlist(includeArchived), onReloadBootstrap()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update watchlist.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStopWatch(site: string) {
    setError(null);
    try {
      await apiPost("/api/watchlist", { action: "stop", site });
      await Promise.all([loadWatchlist(includeArchived), onReloadBootstrap()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not stop watch.");
    }
  }

  async function handleArchive(diffId: string, archived: boolean) {
    setError(null);
    try {
      await apiPost("/api/watch-feedback", {
        action: "archive",
        diff_source: "site_diffs",
        diff_id: diffId,
        archived,
      });
      await loadWatchlist(includeArchived);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update archive status.");
    }
  }

  async function handleMuteHost(host: string) {
    setError(null);
    try {
      await apiPost("/api/watch-feedback", {
        action: "mute",
        scope: "account",
        scope_json: { host },
      });
      setNotice(`Muted future updates for ${host} at the account level.`);
      await loadWatchlist(includeArchived);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add mute rule.");
    }
  }

  async function handleUnmute(ruleId: string) {
    setError(null);
    try {
      await apiPost("/api/watch-feedback", {
        action: "unmute",
        rule_id: ruleId,
      });
      await loadWatchlist(includeArchived);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove mute rule.");
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">Watchlist &amp; Changes</h1>
          <p className="qw-page-sub">
            {data?.note ??
              "Local diffs update when you re-run local teardown comparisons. Connect Quiet Winners Cloud in Settings for scheduled monitoring."}
          </p>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
      {notice ? <div className="qw-notice qw-notice--success">{notice}</div> : null}

      <div className="qw-stat-strip">
        <div className="qw-stat-box">
          <div className="qw-stat-label">Storage Mode</div>
          <div className="qw-stat-value" style={{ fontSize: 16 }}>
            {data?.storage === "hosted" ? "Quiet Winners Cloud" : "Offline Local SQLite"}
          </div>
        </div>
        <div className="qw-stat-box">
          <div className="qw-stat-label">Watched Sites</div>
          <div className="qw-stat-value">{data?.limits.active_sites ?? 0}</div>
        </div>
        <div className="qw-stat-box">
          <div className="qw-stat-label">Est. Monthly Credits</div>
          <div className="qw-stat-value">
            {data?.monthly_usage.estimated_monthly_credits ?? 0}
          </div>
        </div>
      </div>

      <form className="qw-panel qw-inline-form" onSubmit={(e) => void handleAddWatch(e)}>
        <div style={{ flex: "1 1 200px" }}>
          <label htmlFor="qw-watch-site" className="qw-label">
            Site to watch
          </label>
          <input
            id="qw-watch-site"
            className="qw-input"
            placeholder="example.com"
            value={siteInput}
            onChange={(e) => setSiteInput(e.target.value)}
            required
          />
        </div>
        <div style={{ width: 140 }}>
          <label htmlFor="qw-watch-kind" className="qw-label">
            Item Kind
          </label>
          <select
            id="qw-watch-kind"
            className="qw-select"
            value={itemKind}
            onChange={(e) => {
              const nextKind = e.target.value as WatchItemKind;
              setItemKind(nextKind);
              setQuestion(nextKind === "page_check" ? "pricing" : "traffic.visits");
            }}
          >
            <option value="page_check">Page Check</option>
            <option value="question">Question</option>
          </select>
        </div>
        <div style={{ flex: "1 1 160px" }}>
          <label htmlFor="qw-watch-question" className="qw-label">
            Target
          </label>
          <input
            id="qw-watch-question"
            className="qw-input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </div>
        <div style={{ width: 130 }}>
          <label htmlFor="qw-watch-freq" className="qw-label">
            Cadence
          </label>
          <select
            id="qw-watch-freq"
            className="qw-select"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as WatchFrequency)}
          >
            <option value="weekly">Weekly</option>
            <option value="biweekly">Biweekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </div>
        {data?.storage === "local" && activeProject ? (
          <label className="qw-row" style={{ fontSize: 12, paddingBottom: 6 }}>
            <input
              type="checkbox"
              checked={linkActiveProject}
              onChange={(e) => setLinkActiveProject(e.target.checked)}
            />
            Link to {activeProject.name}
          </label>
        ) : null}
        <button type="submit" className="qw-btn-primary" disabled={submitting}>
          <Plus size={14} /> {submitting ? "Saving..." : "Add Watch"}
        </button>
      </form>

      {/* Watched Sites Table */}
      <div className="qw-stack">
        <h2 className="qw-page-title" style={{ fontSize: 16 }}>
          Watched Sites ({data?.watches.length ?? 0})
        </h2>
        {loading ? <p className="qw-page-sub">Loading watchlist...</p> : null}
        {data && data.watches.length > 0 ? (
          <div className="qw-table-wrap">
            <table className="qw-table">
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Scope</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.watches.map((w) => (
                  <tr key={w.watch_id}>
                    <td>
                      <a
                        href={`/sites/${encodeURIComponent(w.target_key)}`}
                        className="qw-spec-link qw-row"
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(`/sites/${encodeURIComponent(w.target_key)}`);
                        }}
                      >
                        <WorkspaceSiteBadge host={w.target_key} size="sm" />
                        <strong>{w.target_key}</strong>
                      </a>
                    </td>
                    <td>
                      {w.account_pinned ? (
                        <span className="qw-meta-chip">Account-level</span>
                      ) : null}
                      {w.project_ids.length > 0 ? (
                        <span className="qw-meta-chip" style={{ marginLeft: 4 }}>
                          {w.project_ids.length} project{w.project_ids.length === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <span className="qw-meta-chip">{w.status}</span>
                    </td>
                    <td>{w.updated_at.slice(0, 10)}</td>
                    <td>
                      <button
                        type="button"
                        className="qw-btn-subtle"
                        onClick={() => void handleStopWatch(w.target_key)}
                      >
                        <Square size={11} /> Stop
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !loading ? (
          <div className="qw-notice">No active watches yet. Add a site above to start tracking.</div>
        ) : null}
      </div>

      {/* Changes Timeline Feed */}
      <div className="qw-stack">
        <div className="qw-row" style={{ justifyContent: "space-between" }}>
          <h2 className="qw-page-title" style={{ fontSize: 16 }}>
            Recent Changes ({data?.updates.length ?? 0})
          </h2>
          <label className="qw-row" style={{ fontSize: 12 }}>
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            Show archived
          </label>
        </div>

        <SiteTimelineFeed
          items={data?.updates ?? []}
          layout="split"
          lastVisitAt={data?.lastVisitedAt ?? null}
          onInspect={onInspect}
          itemActionSlot={(item) => (
            <div className="qw-row">
              <button
                type="button"
                className="qw-btn-subtle"
                onClick={() => void handleArchive(item.id, !item.archived)}
              >
                {item.archived ? "Restore" : "Archive"}
              </button>
              <button
                type="button"
                className="qw-btn-subtle"
                onClick={() => void handleMuteHost(item.host)}
              >
                <BellOff size={12} /> Mute {item.host}
              </button>
            </div>
          )}
          emptySlot={
            <div className="qw-empty-state">
              <h3 className="qw-empty-title">No watch updates yet</h3>
              <p className="qw-empty-body">
                In offline local mode, diffs are written when you re-run local teardown or research
                comparisons. Connect Quiet Winners Cloud for scheduled monitoring.
              </p>
            </div>
          }
        />
      </div>

      {/* Active mute rules */}
      {data && data.mute_rules.length > 0 ? (
        <div className="qw-panel qw-stack">
          <strong>Mute Rules ({data.mute_rules.length})</strong>
          {data.mute_rules.map((rule) => (
            <div
              key={rule.rule_id}
              className="qw-row"
              style={{ justifyContent: "space-between", fontSize: 13 }}
            >
              <span>
                <span className="qw-meta-chip">{rule.scope}</span>{" "}
                <code>{JSON.stringify(rule.scope_json)}</code>
              </span>
              <button
                type="button"
                className="qw-btn-subtle"
                onClick={() => void handleUnmute(rule.rule_id)}
              >
                Unmute
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
