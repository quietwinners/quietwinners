import { Download, ExternalLink, Plus } from "lucide-react";
import { useState } from "react";

import { WorkspaceSiteBadge } from "@quietwinners/renderer";

import { apiPost } from "../api.js";
import type {
  ProjectRecord,
  SiteReferenceBadge,
  SiteSummaryItem,
  TeardownSummaryItem,
} from "../types.js";

export function LibraryView({
  teardowns,
  sites,
  referencesByHost,
  activeProject,
  onNavigate,
  onReload,
}: {
  teardowns: readonly TeardownSummaryItem[];
  sites: readonly SiteSummaryItem[];
  referencesByHost: Readonly<Record<string, SiteReferenceBadge[]>>;
  activeProject: ProjectRecord | null;
  onNavigate: (href: string) => void;
  onReload: () => Promise<void>;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function addToActiveProject(host: string) {
    if (!activeProject) return;
    setError(null);
    setNotice(null);
    try {
      await apiPost(`/api/projects/${encodeURIComponent(activeProject.project_id)}/dispositions`, {
        site: host,
        status: "core_rival",
      });
      await onReload();
      setNotice(`Added ${host} to ${activeProject.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add site to project.");
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">Teardown Library</h1>
          <p className="qw-page-sub">
            Saved teardowns and site research stored locally in SQLite. Open interactive reports or
            export standalone offline HTML files.
          </p>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
      {notice ? <div className="qw-notice qw-notice--success">{notice}</div> : null}

      <div className="qw-stat-strip">
        <div className="qw-stat-box">
          <div className="qw-stat-label">Saved Teardowns</div>
          <div className="qw-stat-value">{teardowns.length}</div>
        </div>
        <div className="qw-stat-box">
          <div className="qw-stat-label">Researched Sites</div>
          <div className="qw-stat-value">{sites.length}</div>
        </div>
      </div>

      {teardowns.length === 0 ? (
        <div className="qw-empty-state">
          <h2 className="qw-empty-title">No saved teardowns yet</h2>
          <p className="qw-empty-body">
            Run a teardown through your MCP coding agent (plan_teardown, record_findings,
            save_teardown_report) to see reports appear here.
          </p>
        </div>
      ) : (
        <div className="qw-table-wrap">
          <table className="qw-table">
            <thead>
              <tr>
                <th>Site &amp; Report</th>
                <th>Referenced By</th>
                <th>Mode</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {teardowns.map((td) => {
                const refs = referencesByHost[td.host] ?? [];
                const alreadyInActive =
                  activeProject !== null &&
                  refs.some((r) => r.projectId === activeProject.project_id);
                return (
                  <tr key={td.id}>
                    <td>
                      <div className="qw-row">
                        <WorkspaceSiteBadge host={td.host} size="sm" />
                        <div>
                          <a
                            href={`/sites/${encodeURIComponent(td.host)}`}
                            className="qw-spec-link"
                            style={{ fontWeight: 600 }}
                            onClick={(e) => {
                              e.preventDefault();
                              onNavigate(`/sites/${encodeURIComponent(td.host)}`);
                            }}
                          >
                            {td.host}
                          </a>
                          <div className="qw-page-sub" style={{ marginTop: 2 }}>
                            {td.headline || "Saved teardown report"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="qw-row">
                        {refs.length > 0 ? (
                          refs.map((r) => (
                            <span key={`${td.id}-${r.projectId}`} className="qw-meta-chip">
                              {r.projectName}
                            </span>
                          ))
                        ) : (
                          <span className="qw-page-sub">Unassigned</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span className="qw-meta-chip">{td.mode ?? "custom"}</span>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{td.createdAt.slice(0, 10)}</td>
                    <td>
                      <div className="qw-row">
                        <a
                          href={`/teardowns/${encodeURIComponent(td.id)}`}
                          className="qw-btn-subtle"
                        >
                          <ExternalLink size={12} /> View
                        </a>
                        <a
                          href={`/teardowns/${encodeURIComponent(td.id)}/export`}
                          className="qw-btn-subtle"
                        >
                          <Download size={12} /> HTML
                        </a>
                        {activeProject && !alreadyInActive ? (
                          <button
                            type="button"
                            className="qw-btn-subtle"
                            onClick={() => void addToActiveProject(td.host)}
                          >
                            <Plus size={12} /> Matrix
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
