import { X } from "lucide-react";
import type { WorkspaceInspectPayload, WorkspacePeekPayload } from "@quietwinners/renderer";

export function InspectorDrawer({
  payload,
  onClose,
  onNavigate,
}: {
  payload: WorkspaceInspectPayload | null;
  onClose: () => void;
  onNavigate: (href: string) => void;
}) {
  if (!payload) return null;

  return (
    <div
      className="qw-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Evidence inspector"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="qw-drawer">
        <div className="qw-row" style={{ justifyContent: "space-between" }}>
          <strong>Inspector</strong>
          <button type="button" className="qw-icon-btn" onClick={onClose} aria-label="Close inspector">
            <X size={16} />
          </button>
        </div>

        {payload.kind === "matrix_cell" ? (
          <div className="qw-stack">
            <div>
              <div className="qw-stat-label">{payload.columnKey}</div>
              <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>{payload.host}</div>
            </div>
            <div className="qw-panel">
              <div>{payload.cell?.display ?? "No local observation recorded yet."}</div>
              {payload.cell?.period ? (
                <div className="qw-page-sub" style={{ marginTop: 6 }}>
                  Period: {payload.cell.period}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="qw-btn-subtle"
              onClick={() => {
                onClose();
                onNavigate(`/sites/${encodeURIComponent(payload.host)}`);
              }}
            >
              Open full site view
            </button>
          </div>
        ) : null}

        {payload.kind === "live_finding" ? (
          <div className="qw-stack">
            <div>
              <div className="qw-stat-label">{payload.finding.question}</div>
              <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>{payload.finding.label}</div>
            </div>
            <div className="qw-panel">
              <div>{payload.finding.summary}</div>
              {payload.finding.period ? (
                <div className="qw-page-sub" style={{ marginTop: 6 }}>
                  Period: {payload.finding.period}
                </div>
              ) : null}
            </div>
            {payload.finding.evidence.length > 0 ? (
              <div className="qw-stack">
                <div className="qw-stat-label">Evidence</div>
                {payload.finding.evidence.map((ev, idx) => (
                  <div key={`${ev.ref ?? idx}`} className="qw-panel">
                    <div style={{ fontSize: 12, fontWeight: 600 }}>
                      [{ev.ref ?? ev.id ?? `e${idx + 1}`}] {ev.label}
                    </div>
                    {ev.excerpt ? <p className="qw-page-sub">{ev.excerpt}</p> : null}
                    {ev.url ? (
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="nofollow noopener noreferrer"
                        className="qw-spec-link"
                        style={{ fontSize: 12 }}
                      >
                        {ev.url}
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {payload.kind === "evidence" ? (
          <div className="qw-stack">
            <div style={{ fontSize: 15, fontWeight: 600 }}>
              [{payload.ref.ref ?? payload.ref.id ?? "e"}] {payload.ref.label}
            </div>
            {payload.ref.excerpt ? <div className="qw-panel">{payload.ref.excerpt}</div> : null}
            {payload.ref.url ? (
              <a
                href={payload.ref.url}
                target="_blank"
                rel="nofollow noopener noreferrer"
                className="qw-spec-link"
                style={{ fontSize: 12 }}
              >
                {payload.ref.url}
              </a>
            ) : null}
          </div>
        ) : null}

        {payload.kind === "timeline_item" ? (
          <div className="qw-stack">
            <div className="qw-stat-label">{payload.item.diffType}</div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{payload.item.host}</div>
            <div className="qw-panel">{payload.item.summary}</div>
          </div>
        ) : null}

        {payload.kind === "live_metric" ? (
          <div className="qw-stack">
            <div className="qw-stat-label">{payload.metric.label}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{payload.metric.value}</div>
            {payload.metric.period ? <div className="qw-page-sub">Period: {payload.metric.period}</div> : null}
          </div>
        ) : null}

        {payload.kind === "matrix_row" ? (
          <div className="qw-stack">
            <div style={{ fontSize: 16, fontWeight: 700 }}>{payload.host}</div>
            <button
              type="button"
              className="qw-btn-primary"
              onClick={() => {
                onClose();
                onNavigate(`/sites/${encodeURIComponent(payload.host)}`);
              }}
            >
              Open site research
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function PeekModal({
  payload,
  onClose,
  onNavigate,
}: {
  payload: WorkspacePeekPayload | null;
  onClose: () => void;
  onNavigate: (href: string) => void;
}) {
  if (!payload) return null;

  return (
    <div
      className="qw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick peek"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="qw-modal qw-stack">
        <div className="qw-row" style={{ justifyContent: "space-between" }}>
          <strong>{payload.title ?? payload.host ?? "Quick Peek"}</strong>
          <button type="button" className="qw-icon-btn" onClick={onClose} aria-label="Close quick peek">
            <X size={16} />
          </button>
        </div>
        {payload.summary ? <div style={{ fontSize: 13 }}>{payload.summary}</div> : null}
        {payload.period ? <div className="qw-page-sub">Period: {payload.period}</div> : null}
        {payload.host ? (
          <div className="qw-row">
            <button
              type="button"
              className="qw-btn-primary"
              onClick={() => {
                onClose();
                onNavigate(`/sites/${encodeURIComponent(payload.host!)}`);
              }}
            >
              Open {payload.host}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
