import { Plus, RefreshCw } from "lucide-react";
import { useState, type FormEvent } from "react";

import { normalizeHost, type SiteDispositionStatus } from "@quietwinners/core/browser";
import {
  ComparisonMatrixTable,
  type MatrixCellAsyncStatus,
  type WorkspaceInspectPayload,
  type WorkspacePeekPayload,
} from "@quietwinners/renderer";

import { apiPost } from "../api.js";
import { buildMatrixViewModel } from "../matrixAdapter.js";
import type { ProjectRecord, TeardownSummaryItem } from "../types.js";

export function MatrixView({
  project,
  teardowns,
  watchedHosts,
  onReload,
  onOpenNewProject,
  onInspect,
  onPeek,
  onNavigate,
}: {
  project: ProjectRecord | null;
  teardowns: readonly TeardownSummaryItem[];
  watchedHosts: ReadonlySet<string>;
  onReload: () => Promise<void>;
  onOpenNewProject: () => void;
  onInspect: (payload: WorkspaceInspectPayload) => void;
  onPeek: (payload: WorkspacePeekPayload) => void;
  onNavigate: (href: string) => void;
}) {
  const [activeDisposition, setActiveDisposition] = useState("core_rival");
  const [activePresetId, setActivePresetId] = useState("overview");
  const [newSite, setNewSite] = useState("");
  const [newStatus, setNewStatus] = useState<SiteDispositionStatus>("core_rival");
  const [newReason, setNewReason] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cellStatuses, setCellStatuses] = useState<Record<string, MatrixCellAsyncStatus>>({});

  if (!project) {
    return (
      <div className="qw-empty-state">
        <h2 className="qw-empty-title">Select or create a project to open the matrix</h2>
        <p className="qw-empty-body">
          Projects live locally in SQLite and organize competitor dispositions, comparison columns,
          and your compact 800-token AI context pack.
        </p>
        <div style={{ marginTop: 14 }}>
          <button type="button" className="qw-btn-primary" onClick={onOpenNewProject}>
            <Plus size={14} /> New project
          </button>
        </div>
      </div>
    );
  }

  const model = buildMatrixViewModel(project, {
    activeDisposition,
    activePresetId,
    cellStatuses,
    watchedHosts,
  });

  const matchingTeardowns = teardowns.filter((t) =>
    project.dispositions.some((d) => d.site === t.host),
  );

  async function handleAddSite(event: FormEvent) {
    event.preventDefault();
    if (!project) return;
    const cleanHost = normalizeHost(newSite);
    if (!cleanHost) {
      setError("Enter a valid public website domain such as example.com.");
      return;
    }
    setAdding(true);
    setError(null);
    try {
      await apiPost(`/api/projects/${encodeURIComponent(project.project_id)}/dispositions`, {
        site: cleanHost,
        status: newStatus,
        reason: newReason.trim() || undefined,
      });
      setNewSite("");
      setNewReason("");
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add site to project.");
    } finally {
      setAdding(false);
    }
  }

  async function handleRefreshCell(host: string, question: string) {
    const key = `${host}::${question}`;
    setCellStatuses((prev) => ({ ...prev, [key]: "running" }));
    setError(null);
    try {
      await apiPost(`/api/sites/${encodeURIComponent(host)}/query`, {
        questions: [question],
      });
      setCellStatuses((prev) => ({ ...prev, [key]: "fresh" }));
      await onReload();
    } catch (err) {
      setCellStatuses((prev) => ({ ...prev, [key]: "failed_refunded" }));
      setError(err instanceof Error ? err.message : `Could not refresh ${question} for ${host}.`);
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{project.name} - Matrix</h1>
          <p className="qw-page-sub">
            Compare tracked sites side by side using local SQLite research findings. Press Space on
            any row to peek or click any cell to inspect.
          </p>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}

      <form className="qw-panel qw-inline-form" onSubmit={(e) => void handleAddSite(e)}>
        <div style={{ flex: "1 1 220px" }}>
          <label htmlFor="qw-matrix-site" className="qw-label">
            Add site to matrix
          </label>
          <input
            id="qw-matrix-site"
            className="qw-input"
            placeholder="competitor.com"
            value={newSite}
            onChange={(e) => setNewSite(e.target.value)}
          />
        </div>
        <div style={{ width: 160 }}>
          <label htmlFor="qw-matrix-disp" className="qw-label">
            Disposition
          </label>
          <select
            id="qw-matrix-disp"
            className="qw-select"
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as SiteDispositionStatus)}
          >
            <option value="core_rival">Core Rival</option>
            <option value="reference">Reference</option>
            <option value="due_diligence">Due Diligence</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>
        <div style={{ flex: "1 1 200px" }}>
          <label htmlFor="qw-matrix-reason" className="qw-label">
            Note (optional)
          </label>
          <input
            id="qw-matrix-reason"
            className="qw-input"
            placeholder="Direct competitor in self-serve tier"
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
          />
        </div>
        <button type="submit" className="qw-btn-primary" disabled={adding}>
          <Plus size={14} /> {adding ? "Adding..." : "Add site"}
        </button>
      </form>

      <ComparisonMatrixTable
        columns={model.columns}
        rows={model.rows}
        dispositionTabs={model.dispositionTabs}
        activeDisposition={activeDisposition}
        onDispositionChange={setActiveDisposition}
        columnPresets={model.presets}
        activePresetId={activePresetId}
        onPresetChange={setActivePresetId}
        onInspect={onInspect}
        onPeek={onPeek}
        libraryMatchBannerSlot={
          matchingTeardowns.length > 0 ? (
            <div className="qw-row" style={{ justifyContent: "space-between" }}>
              <span>
                Your local library holds {matchingTeardowns.length} saved teardown
                {matchingTeardowns.length === 1 ? "" : "s"} for sites in this project.
              </span>
              <button
                type="button"
                className="qw-btn-subtle"
                onClick={() => onNavigate("/library")}
              >
                Open Library
              </button>
            </div>
          ) : null
        }
        cellActionSlot={({ row, column }) => (
          <button
            type="button"
            className="qw-btn-subtle"
            style={{ height: 22, padding: "0 6px", fontSize: 11 }}
            title={`Fetch ${column.key} for ${row.host}`}
            onClick={(e) => {
              e.stopPropagation();
              void handleRefreshCell(row.host, column.key);
            }}
          >
            <RefreshCw size={10} /> Fetch
          </button>
        )}
        rowHoverActionsSlot={(row) => (
          <button
            type="button"
            className="qw-btn-subtle"
            style={{ height: 22, padding: "0 7px", fontSize: 11 }}
            onClick={(e) => {
              e.stopPropagation();
              onNavigate(`/sites/${encodeURIComponent(row.host)}`);
            }}
          >
            Open
          </button>
        )}
      />
    </div>
  );
}
