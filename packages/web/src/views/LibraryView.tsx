import { Download, FileText, Plus } from "lucide-react";
import { useState } from "react";

import { WorkspaceSiteBadge } from "@quietwinners/renderer";

import { apiPost } from "../api.js";
import { useWebI18n } from "../i18n.js";
import type { WebMessageKey } from "../locales/index.js";
import { AppLink } from "../navigation.js";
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
  const { t } = useWebI18n();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const formatMode = (mode: string | null) => {
    const raw = mode ?? "custom";
    const key = `sites.mode.${raw}` as WebMessageKey;
    const translated = t(key);
    return translated === key ? raw : translated;
  };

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
      setNotice(t("library.addedNotice", { host, project: activeProject.name }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("library.addError"));
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{t("library.title")}</h1>
          <p className="qw-page-sub">{t("library.subtitle")}</p>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
      {notice ? <div className="qw-notice qw-notice--success">{notice}</div> : null}

      <div className="qw-stat-strip">
        <div className="qw-stat-box">
          <div className="qw-stat-label">{t("library.statTeardowns")}</div>
          <div className="qw-stat-value">{teardowns.length}</div>
        </div>
        <div className="qw-stat-box">
          <div className="qw-stat-label">{t("library.statSites")}</div>
          <div className="qw-stat-value">{sites.length}</div>
        </div>
      </div>

      {teardowns.length === 0 ? (
        <div className="qw-empty-state">
          <h2 className="qw-empty-title">{t("library.emptyTitle")}</h2>
          <p className="qw-empty-body">{t("library.emptyBody")}</p>
        </div>
      ) : (
        <div className="qw-table-wrap">
          <table className="qw-table">
            <thead>
              <tr>
                <th>{t("library.table.siteAndReport")}</th>
                <th>{t("library.table.referencedBy")}</th>
                <th>{t("library.table.mode")}</th>
                <th>{t("library.table.date")}</th>
                <th>{t("library.table.actions")}</th>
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
                            {td.headline || t("library.fallbackHeadline")}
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
                          <span className="qw-page-sub" style={{ whiteSpace: "nowrap" }}>
                            {t("library.unassigned")}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span className="qw-meta-chip">{formatMode(td.mode)}</span>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{td.createdAt.slice(0, 10)}</td>
                    <td>
                      <div className="qw-row">
                        <AppLink
                          to={`/teardowns/${encodeURIComponent(td.id)}`}
                          className="qw-btn-subtle"
                        >
                          <FileText size={12} /> {t("library.viewBtn")}
                        </AppLink>
                        <a
                          href={`/teardowns/${encodeURIComponent(td.id)}/export`}
                          className="qw-btn-subtle"
                        >
                          <Download size={12} /> {t("library.htmlBtn")}
                        </a>
                        {activeProject && !alreadyInActive ? (
                          <button
                            type="button"
                            className="qw-btn-subtle"
                            onClick={() => void addToActiveProject(td.host)}
                          >
                            <Plus size={12} /> {t("library.addToMatrixBtn")}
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
