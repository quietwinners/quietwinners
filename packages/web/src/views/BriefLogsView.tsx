import { Check, Copy, Plus } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import {
  buildProjectContextPacket,
  type BudgetTier,
  type PlaybookStatus,
  type ProjectLogType,
  type ProjectStage,
} from "@quietwinners/core/browser";

import { apiPost } from "../api.js";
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
  const [name, setName] = useState("");
  const [myDomain, setMyDomain] = useState("");
  const [pitch, setPitch] = useState("");
  const [stage, setStage] = useState<string>("");
  const [budgetTier, setBudgetTier] = useState<string>("");
  const [markets, setMarkets] = useState("");
  const [languages, setLanguages] = useState("");
  const [channels, setChannels] = useState("");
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
    setStage(project.stage ?? "");
    setBudgetTier(project.budget_tier ?? "");
    setMarkets(project.markets.join(", "));
    setLanguages(project.languages.join(", "));
    setChannels(project.channels.join(", "));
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
        stage: (stage || null) as ProjectStage | null,
        markets: markets
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
        languages: languages
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
        budgetTier: (budgetTier || null) as BudgetTier | null,
        channels: channels
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        exclusions: project.exclusions,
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
  }, [project, name, myDomain, pitch, stage, budgetTier, markets, languages, channels]);

  if (!project) {
    return (
      <div className="qw-empty-state">
        <h2 className="qw-empty-title">No active project selected</h2>
        <p className="qw-empty-body">
          Create a local project to store your brief, track playbook outcomes, and export a compact
          context pack for your AI assistant.
        </p>
        <div style={{ marginTop: 14 }}>
          <button type="button" className="qw-btn-primary" onClick={onOpenNewProject}>
            <Plus size={14} /> New project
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
        ...(stage ? { stage } : {}),
        ...(budgetTier ? { budget_tier: budgetTier } : {}),
        markets: markets
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
        languages: languages
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
        channels: channels
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      await onReload();
      setMessage({ tone: "success", text: "Project brief saved locally in SQLite." });
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not save project brief.",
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
      setMessage({ tone: "success", text: "Log entry appended." });
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not append log entry.",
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

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{project.name} - Brief &amp; Logs</h1>
          <p className="qw-page-sub">
            Stored 100% locally in SQLite (version {project.base_version}, last updated via{" "}
            {project.updated_via}).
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
              <strong>Project Brief</strong>
              <div className="qw-swatches" role="group" aria-label="Project accent color">
                {PROJECT_ACCENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`qw-swatch ${colorHex === c.hex ? "is-selected" : ""}`}
                    style={{ backgroundColor: c.hex }}
                    title={c.label}
                    aria-label={`Set project color to ${c.label}`}
                    onClick={() => void onColorChange(project.project_id, c.hex)}
                  />
                ))}
              </div>
            </div>

            <div className="qw-inline-form">
              <div style={{ flex: "1 1 200px" }}>
                <label htmlFor="qw-proj-name" className="qw-label">
                  Project Name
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
                  Your Domain (optional)
                </label>
                <input
                  id="qw-proj-domain"
                  className="qw-input"
                  placeholder="myproduct.com"
                  value={myDomain}
                  onChange={(e) => setMyDomain(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="qw-proj-pitch" className="qw-label">
                Pitch &amp; Positioning
              </label>
              <textarea
                id="qw-proj-pitch"
                className="qw-textarea"
                rows={3}
                value={pitch}
                onChange={(e) => setPitch(e.target.value)}
                placeholder="One or two sentences describing what you are building and who it serves."
              />
            </div>

            <div className="qw-inline-form">
              <div style={{ flex: "1 1 160px" }}>
                <label htmlFor="qw-proj-stage" className="qw-label">
                  Stage
                </label>
                <select
                  id="qw-proj-stage"
                  className="qw-select"
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                >
                  <option value="">Unspecified</option>
                  <option value="exploring">Exploring</option>
                  <option value="pre_launch">Pre-launch</option>
                  <option value="launched">Launched</option>
                  <option value="scaling">Scaling</option>
                </select>
              </div>
              <div style={{ flex: "1 1 160px" }}>
                <label htmlFor="qw-proj-budget" className="qw-label">
                  Budget Tier
                </label>
                <select
                  id="qw-proj-budget"
                  className="qw-select"
                  value={budgetTier}
                  onChange={(e) => setBudgetTier(e.target.value)}
                >
                  <option value="">Unspecified</option>
                  <option value="bootstrapped">Bootstrapped</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            <div className="qw-inline-form">
              <div style={{ flex: "1 1 140px" }}>
                <label htmlFor="qw-proj-markets" className="qw-label">
                  Markets (ISO-2)
                </label>
                <input
                  id="qw-proj-markets"
                  className="qw-input"
                  placeholder="US, GB"
                  value={markets}
                  onChange={(e) => setMarkets(e.target.value)}
                />
              </div>
              <div style={{ flex: "1 1 140px" }}>
                <label htmlFor="qw-proj-langs" className="qw-label">
                  Languages
                </label>
                <input
                  id="qw-proj-langs"
                  className="qw-input"
                  placeholder="en"
                  value={languages}
                  onChange={(e) => setLanguages(e.target.value)}
                />
              </div>
              <div style={{ flex: "1 1 180px" }}>
                <label htmlFor="qw-proj-channels" className="qw-label">
                  Channels
                </label>
                <input
                  id="qw-proj-channels"
                  className="qw-input"
                  placeholder="seo, reddit, directory"
                  value={channels}
                  onChange={(e) => setChannels(e.target.value)}
                />
              </div>
            </div>

            <div>
              <button type="submit" className="qw-btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save brief"}
              </button>
            </div>
          </form>

          {/* Append-only activity & decision logs */}
          <form className="qw-panel qw-stack" onSubmit={(e) => void handleAppendLog(e)}>
            <strong>Project Logs</strong>
            <div className="qw-inline-form">
              <div style={{ width: 170 }}>
                <label htmlFor="qw-log-type" className="qw-label">
                  Log Type
                </label>
                <select
                  id="qw-log-type"
                  className="qw-select"
                  value={logType}
                  onChange={(e) => setLogType(e.target.value as ProjectLogType)}
                >
                  <option value="decision_note">Decision Note</option>
                  <option value="launch_change">Launch Change</option>
                  <option value="playbook_status">Playbook Status</option>
                </select>
              </div>
              <div style={{ flex: "1 1 160px" }}>
                <label htmlFor="qw-log-site" className="qw-label">
                  Site (optional)
                </label>
                <input
                  id="qw-log-site"
                  className="qw-input"
                  placeholder="example.com"
                  value={logSite}
                  onChange={(e) => setLogSite(e.target.value)}
                />
              </div>
              {logType === "playbook_status" ? (
                <>
                  <div style={{ flex: "1 1 140px" }}>
                    <label htmlFor="qw-log-pb" className="qw-label">
                      Playbook ID
                    </label>
                    <input
                      id="qw-log-pb"
                      className="qw-input"
                      placeholder="free-calculators"
                      value={playbookId}
                      onChange={(e) => setPlaybookId(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ width: 130 }}>
                    <label htmlFor="qw-log-pb-status" className="qw-label">
                      Status
                    </label>
                    <select
                      id="qw-log-pb-status"
                      className="qw-select"
                      value={playbookStatus}
                      onChange={(e) => setPlaybookStatus(e.target.value as PlaybookStatus)}
                    >
                      <option value="considering">Considering</option>
                      <option value="testing">Testing</option>
                      <option value="working">Working</option>
                      <option value="dropped">Dropped</option>
                    </select>
                  </div>
                </>
              ) : null}
            </div>
            <div>
              <label htmlFor="qw-log-note" className="qw-label">
                Note
              </label>
              <input
                id="qw-log-note"
                className="qw-input"
                placeholder="Shipped two free calculator pages and submitted to directories."
                value={logNote}
                onChange={(e) => setLogNote(e.target.value)}
                required
              />
            </div>
            <div>
              <button type="submit" className="qw-btn-subtle" disabled={appending}>
                <Plus size={13} /> {appending ? "Appending..." : "Append log"}
              </button>
            </div>

            {project.recent_logs.length > 0 ? (
              <div className="qw-table-wrap">
                <table className="qw-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.recent_logs.map((entry) => (
                      <tr key={entry.log_id}>
                        <td style={{ whiteSpace: "nowrap" }}>{entry.created_at.slice(0, 10)}</td>
                        <td>
                          <span className="qw-meta-chip">{entry.log_type}</span>
                          {entry.playbook_id ? (
                            <span className="qw-meta-chip" style={{ marginLeft: 4 }}>
                              {entry.playbook_id}: {entry.playbook_status}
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
              <p className="qw-page-sub">No project logs yet.</p>
            )}
          </form>
        </div>

        {/* Live 800-token Context Pack preview */}
        <div className="qw-panel qw-stack">
          <div className="qw-row" style={{ justifyContent: "space-between" }}>
            <div>
              <strong>AI Context Pack Preview</strong>
              <p className="qw-page-sub">
                ~{liveContextPacket?.approx_tokens ?? project.context_packet.approx_tokens} / 800
                tokens (local SQLite only, never uploaded automatically)
              </p>
            </div>
            <button type="button" className="qw-btn-subtle" onClick={() => void copyContextPack()}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy"}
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
