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
import { useWebI18n } from "../i18n.js";
import { buildMatrixViewModel } from "../matrixAdapter.js";
import type { ProjectRecord, TeardownSummaryItem } from "../types.js";

export function MatrixView({
  project,
  teardowns,
  onReload,
  onOpenNewProject,
  onInspect,
  onPeek,
  onNavigate,
}: {
  project: ProjectRecord | null;
  teardowns: readonly TeardownSummaryItem[];
  onReload: () => Promise<void>;
  onOpenNewProject: () => void;
  onInspect: (payload: WorkspaceInspectPayload) => void;
  onPeek: (payload: WorkspacePeekPayload) => void;
  onNavigate: (href: string) => void;
}) {
  const { t } = useWebI18n();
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
        <h2 className="qw-empty-title">{t("matrix.emptyTitle")}</h2>
        <p className="qw-empty-body">{t("matrix.emptyBody")}</p>
        <div style={{ marginTop: 14 }}>
          <button type="button" className="qw-btn-primary" onClick={onOpenNewProject}>
            <Plus size={14} /> {t("matrix.newProject")}
          </button>
        </div>
      </div>
    );
  }

  const model = buildMatrixViewModel(project, {
    activeDisposition,
    activePresetId,
    cellStatuses,
    t,
  });

  const matchingTeardowns = teardowns.filter((td) =>
    project.dispositions.some((d) => d.site === td.host),
  );

  async function handleAddSite(event: FormEvent) {
    event.preventDefault();
    if (!project) return;
    const cleanHost = normalizeHost(newSite);
    if (!cleanHost) {
      setError(t("matrix.invalidDomain"));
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
      setError(err instanceof Error ? err.message : t("matrix.addSiteError"));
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
      setError(err instanceof Error ? err.message : t("matrix.refreshError", { question, host }));
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{t("matrix.pageTitle", { project: project.name })}</h1>
          <p className="qw-page-sub">{t("matrix.pageSubtitle")}</p>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}

      <form className="qw-panel qw-inline-form" onSubmit={(e) => void handleAddSite(e)}>
        <div style={{ flex: "1 1 220px" }}>
          <label htmlFor="qw-matrix-site" className="qw-label">
            {t("matrix.addSiteLabel")}
          </label>
          <input
            id="qw-matrix-site"
            className="qw-input"
            placeholder={t("matrix.addSitePlaceholder")}
            value={newSite}
            onChange={(e) => setNewSite(e.target.value)}
          />
        </div>
        <div style={{ width: 160 }}>
          <label htmlFor="qw-matrix-disp" className="qw-label">
            {t("matrix.dispositionLabel")}
          </label>
          <select
            id="qw-matrix-disp"
            className="qw-select"
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as SiteDispositionStatus)}
          >
            <option value="core_rival">{t("matrix.dispositionOption.core_rival")}</option>
            <option value="reference">{t("matrix.dispositionOption.reference")}</option>
            <option value="due_diligence">{t("matrix.dispositionOption.due_diligence")}</option>
            <option value="dismissed">{t("matrix.dispositionOption.dismissed")}</option>
          </select>
        </div>
        <div style={{ flex: "1 1 200px" }}>
          <label htmlFor="qw-matrix-reason" className="qw-label">
            {t("matrix.noteLabel")}
          </label>
          <input
            id="qw-matrix-reason"
            className="qw-input"
            placeholder={t("matrix.notePlaceholder")}
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
          />
        </div>
        <button type="submit" className="qw-btn-primary" disabled={adding}>
          <Plus size={14} /> {adding ? t("matrix.adding") : t("matrix.addSiteBtn")}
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
              <span>{t("matrix.libraryBanner", { count: matchingTeardowns.length })}</span>
              <button
                type="button"
                className="qw-btn-subtle"
                onClick={() => onNavigate("/library")}
              >
                {t("matrix.openLibrary")}
              </button>
            </div>
          ) : null
        }
        cellActionSlot={({ row, column }) => (
          <button
            type="button"
            className="qw-btn-subtle"
            style={{ height: 22, padding: "0 6px", fontSize: 11 }}
            title={t("matrix.fetchTitle", { column: column.label || column.key, host: row.host })}
            onClick={(e) => {
              e.stopPropagation();
              void handleRefreshCell(row.host, column.key);
            }}
          >
            <RefreshCw size={10} /> {t("matrix.fetchBtn")}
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
            {t("matrix.openBtn")}
          </button>
        )}
      />
    </div>
  );
}
