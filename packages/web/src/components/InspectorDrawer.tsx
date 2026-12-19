import { X } from "lucide-react";
import {
  RendererLink,
  type WorkspaceInspectPayload,
  type WorkspacePeekPayload,
} from "@quietwinners/renderer";

import { useWebI18n } from "../i18n.js";

export function InspectorDrawer({
  payload,
  onClose,
  onNavigate,
}: {
  payload: WorkspaceInspectPayload | null;
  onClose: () => void;
  onNavigate: (href: string) => void;
}) {
  const { t } = useWebI18n();
  if (!payload) return null;

  return (
    <div
      className="qw-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("inspector.dialogAria")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="qw-drawer">
        <div className="qw-row" style={{ justifyContent: "space-between" }}>
          <strong>{t("inspector.title")}</strong>
          <button
            type="button"
            className="qw-icon-btn"
            onClick={onClose}
            aria-label={t("inspector.closeAria")}
          >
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
              <div>{payload.cell?.display ?? t("inspector.noObservation")}</div>
              {payload.cell?.period ? (
                <div className="qw-page-sub" style={{ marginTop: 6 }}>
                  {t("inspector.period", { period: payload.cell.period })}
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
              {t("inspector.openFullSite")}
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
                  {t("inspector.period", { period: payload.finding.period })}
                </div>
              ) : null}
            </div>
            {payload.finding.evidence.length > 0 ? (
              <div className="qw-stack">
                <div className="qw-stat-label">{t("inspector.evidenceHeading")}</div>
                {payload.finding.evidence.map((ev, idx) => (
                  <div key={`${ev.ref ?? idx}`} className="qw-panel">
                    <div style={{ fontSize: 12, fontWeight: 600 }}>
                      [{ev.ref ?? ev.id ?? `e${idx + 1}`}] {ev.label}
                    </div>
                    {ev.excerpt ? <p className="qw-page-sub">{ev.excerpt}</p> : null}
                    {ev.url ? (
                      <div style={{ fontSize: 12, wordBreak: "break-all" }}>
                        <RendererLink href={ev.url} external className="qw-spec-link">
                          {ev.url}
                        </RendererLink>
                      </div>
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
              <div style={{ fontSize: 12, wordBreak: "break-all" }}>
                <RendererLink href={payload.ref.url} external className="qw-spec-link">
                  {payload.ref.url}
                </RendererLink>
              </div>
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
            {payload.metric.period ? (
              <div className="qw-page-sub">
                {t("inspector.period", { period: payload.metric.period })}
              </div>
            ) : null}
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
              {t("inspector.openSiteResearch")}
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
  const { t } = useWebI18n();
  if (!payload) return null;

  return (
    <div
      className="qw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("peek.dialogAria")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="qw-modal qw-stack">
        <div className="qw-row" style={{ justifyContent: "space-between" }}>
          <strong>{payload.title ?? payload.host ?? t("peek.defaultTitle")}</strong>
          <button
            type="button"
            className="qw-icon-btn"
            onClick={onClose}
            aria-label={t("peek.closeAria")}
          >
            <X size={16} />
          </button>
        </div>
        {payload.summary ? <div style={{ fontSize: 13 }}>{payload.summary}</div> : null}
        {payload.period ? (
          <div className="qw-page-sub">{t("inspector.period", { period: payload.period })}</div>
        ) : null}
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
              {t("peek.openHost", { host: payload.host })}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
