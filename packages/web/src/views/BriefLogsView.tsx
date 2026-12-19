import { Check, Copy, Plus } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import {
  buildProjectContextPacket,
  type PlaybookStatus,
  type ProjectLogType,
} from "@quietwinners/core/browser";

import { apiPost } from "../api.js";
import { useWebI18n } from "../i18n.js";
import type { WebMessageKey } from "../locales/index.js";
import {
  PROJECT_ACCENT_COLORS,
  type ProjectRecord,
} from "../types.js";

export function BriefLogsView({
  project,
  colorHex,
  onReload,
  onColorChange,
  onOpenNewProject,
}: {
  project: ProjectRecord | null;
  colorHex: string;
  onReload: () => Promise<void>;
  onColorChange: (projectId: string, hex: string) => Promise<void>;
  onOpenNewProject: () => void;
}) {
  const { t } = useWebI18n();
  const [name, setName] = useState("");
  const [myDomain, setMyDomain] = useState("");
  const [pitch, setPitch] = useState("");
  const [saving, setSaving] = useState(false);

  const [logType, setLogType] = useState<ProjectLogType>("decision_note");
  const [logSite, setLogSite] = useState("");
  const [playbookId, setPlaybookId] = useState("");
  const [playbookStatus, setPlaybookStatus] = useState<PlaybookStatus>("testing");
  const [logNote, setLogNote] = useState("");
  const [appending, setAppending] = useState(false);

  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!project) return;
    setName(project.name);
    setMyDomain(project.my_domain ?? "");
    setPitch(project.pitch ?? "");
  }, [project]);

  // Compute live client-side 800-token context pack using @quietwinners/core/browser.
  const liveContextPacket = useMemo(() => {
    if (!project) return null;
    return buildProjectContextPacket(
      {
        id: project.project_id,
        name: name.trim() || project.name,
        myDomain: myDomain.trim() || null,
        pitch: pitch.trim() || null,
        matrixColumns: project.matrix_columns,
        status: project.status,
        baseVersion: project.base_version,
        createdAt: project.updated_at,
        updatedAt: project.updated_at,
        updatedVia: project.updated_via,
      },
      project.dispositions.map((d) => ({
        projectId: project.project_id,
        host: d.site,
        status: d.status,
        reason: d.reason,
        updatedAt: d.updated_at,
      })),
      project.recent_logs.map((l) => ({
        id: l.log_id,
        projectId: project.project_id,
        logType: l.log_type,
        playbookId: l.playbook_id,
        playbookStatus: l.playbook_status,
        host: l.site,
        note: l.note,
        source: l.source as "user_ui" | "ai_via_mcp" | "local_cli",
        createdAt: l.created_at,
      })),
    );
  }, [project, name, myDomain, pitch]);

  if (!project) {
    return (
      <div className="qw-empty-state">
        <h2 className="qw-empty-title">{t("brief.emptyTitle")}</h2>
        <p className="qw-empty-body">{t("brief.emptyBody")}</p>
        <div style={{ marginTop: 14 }}>
          <button type="button" className="qw-btn-primary" onClick={onOpenNewProject}>
            <Plus size={14} /> {t("matrix.newProject")}
          </button>
        </div>
      </div>
    );
  }

  async function handleSaveProfile(event: FormEvent) {
    event.preventDefault();
    if (!project) return;
    setSaving(true);
    setMessage(null);
    try {
      await apiPost(`/api/projects/${encodeURIComponent(project.project_id)}/update`, {
        base_version: project.base_version,
        name: name.trim(),
        ...(myDomain.trim() ? { my_domain: myDomain.trim() } : {}),
        ...(pitch.trim() ? { pitch: pitch.trim() } : {}),
      });
      await onReload();
      setMessage({ tone: "success", text: t("brief.savedNotice") });
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : t("brief.saveError"),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAppendLog(event: FormEvent) {
    event.preventDefault();
    if (!project || !logNote.trim()) return;
    setAppending(true);
    setMessage(null);
    try {
      await apiPost(`/api/projects/${encodeURIComponent(project.project_id)}/logs`, {
        log_type: logType,
        note: logNote.trim(),
        ...(logSite.trim() ? { site: logSite.trim() } : {}),
        ...(logType === "playbook_status"
          ? { playbook_id: playbookId.trim(), playbook_status: playbookStatus }
          : {}),
      });
      setLogNote("");
      setLogSite("");
      setPlaybookId("");
      await onReload();
      setMessage({ tone: "success", text: t("brief.logAppendedNotice") });
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : t("brief.logAppendError"),
      });
    } finally {
      setAppending(false);
    }
  }

  async function copyContextPack() {
    if (!liveContextPacket) return;
    try {
      await navigator.clipboard.writeText(liveContextPacket.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable.
    }
  }

  const formatLogType = (lt: string) => {
    const key = `brief.logType.${lt}` as WebMessageKey;
    const translated = t(key);
    return translated === key ? lt : translated;
  };

  const formatPlaybookStatus = (st: string | null) => {
    if (!st) return "";
    const key = `brief.playbookStatus.${st}` as WebMessageKey;
    const translated = t(key);
    return translated === key ? st : translated;
  };

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{t("brief.pageTitle", { project: project.name })}</h1>
          <p className="qw-page-sub">
            {t("brief.pageSubtitle", {
              version: project.base_version,
              source: project.updated_via,
            })}
          </p>
        </div>
      </div>

      {message ? (
        <div
          className={`qw-notice ${message.tone === "error" ? "qw-notice--error" : "qw-notice--success"}`}
        >
          {message.text}
        </div>
      ) : null}

      <div className="qw-grid-2">
        <div className="qw-stack">
          <form className="qw-panel qw-stack" onSubmit={(e) => void handleSaveProfile(e)}>
            <div className="qw-row" style={{ justifyContent: "space-between" }}>
              <strong>{t("brief.sectionTitle")}</strong>
              <div className="qw-swatches" role="group" aria-label={t("brief.accentColorGroupAria")}>
                {PROJECT_ACCENT_COLORS.map((c) => {
                  const colorLabel = t(`color.${c.id}` as WebMessageKey);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`qw-swatch ${colorHex === c.hex ? "is-selected" : ""}`}
                      style={{ backgroundColor: c.hex }}
                      title={colorLabel}
                      aria-label={t("brief.setColorAria", { color: colorLabel })}
                      onClick={() => void onColorChange(project.project_id, c.hex)}
                    />
                  );
                })}
              </div>
            </div>

            <div className="qw-inline-form">
              <div style={{ flex: "1 1 200px" }}>
                <label htmlFor="qw-proj-name" className="qw-label">
                  {t("brief.projectNameLabel")}
                </label>
                <input
                  id="qw-proj-name"
                  className="qw-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div style={{ flex: "1 1 200px" }}>
                <label htmlFor="qw-proj-domain" className="qw-label">
                  {t("brief.domainLabel")}
                </label>
                <input
                  id="qw-proj-domain"
                  className="qw-input"
                  placeholder={t("brief.domainPlaceholder")}
                  value={myDomain}
                  onChange={(e) => setMyDomain(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="qw-proj-pitch" className="qw-label">
                {t("brief.pitchLabel")}
              </label>
              <textarea
                id="qw-proj-pitch"
                className="qw-textarea"
                rows={3}
                value={pitch}
                onChange={(e) => setPitch(e.target.value)}
                placeholder={t("brief.pitchPlaceholder")}
              />
            </div>

            <div>
              <button type="submit" className="qw-btn-primary" disabled={saving}>
                {saving ? t("brief.saving") : t("brief.saveBtn")}
              </button>
            </div>
          </form>

          {/* Append-only activity & decision logs */}
          <form className="qw-panel qw-stack" onSubmit={(e) => void handleAppendLog(e)}>
            <strong>{t("brief.logsTitle")}</strong>
            <div className="qw-inline-form">
              <div style={{ width: 170 }}>
                <label htmlFor="qw-log-type" className="qw-label">
                  {t("brief.logTypeLabel")}
                </label>
                <select
                  id="qw-log-type"
                  className="qw-select"
                  value={logType}
                  onChange={(e) => setLogType(e.target.value as ProjectLogType)}
                >
                  <option value="decision_note">{t("brief.logType.decision_note")}</option>
                  <option value="launch_change">{t("brief.logType.launch_change")}</option>
                  <option value="playbook_status">{t("brief.logType.playbook_status")}</option>
                </select>
              </div>
              <div style={{ flex: "1 1 160px" }}>
                <label htmlFor="qw-log-site" className="qw-label">
                  {t("brief.logSiteLabel")}
                </label>
                <input
                  id="qw-log-site"
                  className="qw-input"
                  placeholder={t("brief.logSitePlaceholder")}
                  value={logSite}
                  onChange={(e) => setLogSite(e.target.value)}
                />
              </div>
              {logType === "playbook_status" ? (
                <>
                  <div style={{ flex: "1 1 140px" }}>
                    <label htmlFor="qw-log-pb" className="qw-label">
                      {t("brief.playbookIdLabel")}
                    </label>
                    <input
                      id="qw-log-pb"
                      className="qw-input"
                      placeholder={t("brief.playbookIdPlaceholder")}
                      value={playbookId}
                      onChange={(e) => setPlaybookId(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ width: 130 }}>
                    <label htmlFor="qw-log-pb-status" className="qw-label">
                      {t("brief.statusLabel")}
                    </label>
                    <select
                      id="qw-log-pb-status"
                      className="qw-select"
                      value={playbookStatus}
                      onChange={(e) => setPlaybookStatus(e.target.value as PlaybookStatus)}
                    >
                      <option value="considering">{t("brief.playbookStatus.considering")}</option>
                      <option value="testing">{t("brief.playbookStatus.testing")}</option>
                      <option value="working">{t("brief.playbookStatus.working")}</option>
                      <option value="dropped">{t("brief.playbookStatus.dropped")}</option>
                    </select>
                  </div>
                </>
              ) : null}
            </div>
            <div>
              <label htmlFor="qw-log-note" className="qw-label">
                {t("brief.logNoteLabel")}
              </label>
              <input
                id="qw-log-note"
                className="qw-input"
                placeholder={t("brief.logNotePlaceholder")}
                value={logNote}
                onChange={(e) => setLogNote(e.target.value)}
                required
              />
            </div>
            <div>
              <button type="submit" className="qw-btn-subtle" disabled={appending}>
                <Plus size={13} /> {appending ? t("brief.appending") : t("brief.appendBtn")}
              </button>
            </div>

            {project.recent_logs.length > 0 ? (
              <div className="qw-table-wrap">
                <table className="qw-table">
                  <thead>
                    <tr>
                      <th>{t("brief.table.date")}</th>
                      <th>{t("brief.table.type")}</th>
                      <th>{t("brief.table.note")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.recent_logs.map((entry) => (
                      <tr key={entry.log_id}>
                        <td style={{ whiteSpace: "nowrap" }}>{entry.created_at.slice(0, 10)}</td>
                        <td>
                          <span className="qw-meta-chip">{formatLogType(entry.log_type)}</span>
                          {entry.playbook_id ? (
                            <span className="qw-meta-chip" style={{ marginLeft: 4 }}>
                              {entry.playbook_id}: {formatPlaybookStatus(entry.playbook_status)}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          {entry.site ? <strong>[{entry.site}] </strong> : null}
                          {entry.note}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="qw-page-sub">{t("brief.noLogs")}</p>
            )}
          </form>
        </div>

        {/* Live 800-token Context Pack preview */}
        <div className="qw-panel qw-stack">
          <div className="qw-row" style={{ justifyContent: "space-between" }}>
            <div>
              <strong>{t("brief.contextPackTitle")}</strong>
              <p className="qw-page-sub">
                {t("brief.contextPackSubtitle", {
                  tokens: liveContextPacket?.approx_tokens ?? project.context_packet.approx_tokens,
                })}
              </p>
            </div>
            <button type="button" className="qw-btn-subtle" onClick={() => void copyContextPack()}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? t("brief.copied") : t("brief.copy")}
            </button>
          </div>
          <pre className="qw-mono-box">
            {liveContextPacket?.text ?? project.context_packet.text}
          </pre>
        </div>
      </div>
    </div>
  );
}
