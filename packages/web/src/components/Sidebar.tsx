import {
  BookOpen,
  ChevronDown,
  FileText,
  Globe,
  Grid2x2,
  Library,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
} from "lucide-react";
import { useState } from "react";

import { useWebI18n } from "../i18n.js";
import type { WorkspaceRoute } from "../routes.js";
import { PROJECT_ACCENT_COLORS, type ProjectRecord } from "../types.js";

export interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
  route: WorkspaceRoute;
  onNavigate: (href: string) => void;
  projects: readonly ProjectRecord[];
  activeProjectId: string | null;
  projectColors: Readonly<Record<string, string>>;
  onSelectProject: (projectId: string | null) => void;
  onOpenNewProject: () => void;
  sitesCount: number;
  teardownsCount: number;
  playbooksCount: number;
  authRequired: boolean;
  onLogout: () => void;
}

export function resolveProjectColor(
  projectId: string,
  index: number,
  projectColors: Readonly<Record<string, string>>,
): string {
  const custom = projectColors[projectId];
  if (custom) return custom;
  return PROJECT_ACCENT_COLORS[index % PROJECT_ACCENT_COLORS.length]!.hex;
}

export function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapsed,
  onCloseMobile,
  route,
  onNavigate,
  projects,
  activeProjectId,
  projectColors,
  onSelectProject,
  onOpenNewProject,
  sitesCount,
  teardownsCount,
  playbooksCount,
  authRequired,
  onLogout,
}: SidebarProps) {
  const { t } = useWebI18n();
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const activeIndex = projects.findIndex((p) => p.project_id === activeProjectId);
  const activeProject = activeIndex >= 0 ? projects[activeIndex] : null;
  const activeColor = activeProject
    ? resolveProjectColor(activeProject.project_id, activeIndex, projectColors)
    : "#a1a1aa";

  const go = (href: string) => {
    onNavigate(href);
    onCloseMobile();
  };

  return (
    <aside
      className={[
        "qw-sidebar",
        collapsed ? "is-collapsed" : "",
        mobileOpen ? "is-mobile-open" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={t("sidebar.navAria")}
    >
      <div className="qw-sidebar-header">
        <a
          href="/"
          className="qw-brand"
          onClick={(e) => {
            e.preventDefault();
            go(activeProject ? "/matrix" : "/library");
          }}
        >
          <span className="qw-brand-mark" aria-hidden="true">
            QW
          </span>
          {!collapsed ? <span>{t("app.brand")}</span> : null}
        </a>
        <button
          type="button"
          className="qw-icon-btn"
          onClick={onToggleCollapsed}
          title={collapsed ? t("sidebar.expandTitle") : t("sidebar.collapseTitle")}
          aria-label={collapsed ? t("sidebar.expandAria") : t("sidebar.collapseAria")}
        >
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
      </div>

      {/* Multi-project switcher with soft accent color dot */}
      <div className="qw-project-switcher">
        <button
          type="button"
          className="qw-project-trigger"
          aria-expanded={switcherOpen}
          title={activeProject ? activeProject.name : t("sidebar.browsingNoProject")}
          onClick={() => {
            if (collapsed) {
              onToggleCollapsed();
              setSwitcherOpen(true);
            } else {
              setSwitcherOpen((prev) => !prev);
            }
          }}
        >
          <span className="qw-project-trigger-left">
            <span
              className="qw-project-dot"
              style={{ backgroundColor: activeColor }}
              aria-hidden="true"
            />
            {!collapsed ? (
              <span className="qw-project-name">
                {activeProject ? activeProject.name : t("sidebar.noProject")}
              </span>
            ) : null}
          </span>
          {!collapsed ? <ChevronDown size={14} aria-hidden="true" /> : null}
        </button>

        {!collapsed && switcherOpen ? (
          <div className="qw-project-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              className={`qw-project-option ${activeProjectId === null ? "is-active" : ""}`}
              onClick={() => {
                onSelectProject(null);
                setSwitcherOpen(false);
              }}
            >
              <span>{t("sidebar.browsingNoProject")}</span>
            </button>
            {projects.length > 0 ? <div className="qw-project-divider" /> : null}
            {projects.map((proj, idx) => {
              const dotColor = resolveProjectColor(proj.project_id, idx, projectColors);
              const isSelected = proj.project_id === activeProjectId;
              return (
                <button
                  key={proj.project_id}
                  type="button"
                  role="menuitem"
                  className={`qw-project-option ${isSelected ? "is-active" : ""}`}
                  onClick={() => {
                    onSelectProject(proj.project_id);
                    setSwitcherOpen(false);
                  }}
                >
                  <span className="qw-project-trigger-left">
                    <span
                      className="qw-project-dot"
                      style={{ backgroundColor: dotColor }}
                      aria-hidden="true"
                    />
                    <span className="qw-project-name">{proj.name}</span>
                  </span>
                  <span className="qw-nav-badge">{proj.dispositions.length}</span>
                </button>
              );
            })}
            <div className="qw-project-divider" />
            <button
              type="button"
              role="menuitem"
              className="qw-project-option"
              onClick={() => {
                setSwitcherOpen(false);
                onOpenNewProject();
              }}
            >
              <span className="qw-project-trigger-left">
                <Plus size={13} aria-hidden="true" />
                <span>{t("sidebar.newProject")}</span>
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Project and Account workspace navigation groups */}
      <nav className="qw-nav-groups">
        <div>
          {!collapsed ? <div className="qw-nav-group-label">{t("sidebar.group.project")}</div> : null}
          <div className="qw-nav-list">
            <a
              href="/matrix"
              title={t("sidebar.nav.matrixTitle")}
              className={[
                "qw-nav-item",
                route.page === "matrix" ? "is-active" : "",
                !activeProject ? "is-muted" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={(e) => {
                e.preventDefault();
                go("/matrix");
              }}
            >
              <span className="qw-nav-item-left">
                <Grid2x2 size={15} aria-hidden="true" />
                {!collapsed ? <span>{t("sidebar.nav.matrix")}</span> : null}
              </span>
            </a>

            <a
              href="/brief"
              title={t("sidebar.nav.briefTitle")}
              className={[
                "qw-nav-item",
                route.page === "brief" ? "is-active" : "",
                !activeProject ? "is-muted" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={(e) => {
                e.preventDefault();
                go("/brief");
              }}
            >
              <span className="qw-nav-item-left">
                <FileText size={15} aria-hidden="true" />
                {!collapsed ? <span>{t("sidebar.nav.brief")}</span> : null}
              </span>
            </a>
          </div>
        </div>

        <div>
          {!collapsed ? <div className="qw-nav-group-label">{t("sidebar.group.workspace")}</div> : null}
          <div className="qw-nav-list">
            <a
              href="/sites"
              title={t("sidebar.nav.sitesTitle")}
              className={`qw-nav-item ${route.page === "sites" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/sites");
              }}
            >
              <span className="qw-nav-item-left">
                <Globe size={15} aria-hidden="true" />
                {!collapsed ? <span>{t("sidebar.nav.sites")}</span> : null}
              </span>
              {!collapsed ? <span className="qw-nav-badge">{sitesCount}</span> : null}
            </a>

            <a
              href="/library"
              title={t("sidebar.nav.libraryTitle")}
              className={`qw-nav-item ${route.page === "library" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/library");
              }}
            >
              <span className="qw-nav-item-left">
                <Library size={15} aria-hidden="true" />
                {!collapsed ? <span>{t("sidebar.nav.library")}</span> : null}
              </span>
              {!collapsed ? <span className="qw-nav-badge">{teardownsCount}</span> : null}
            </a>

            <a
              href="/playbooks"
              title={t("sidebar.nav.playbooksTitle")}
              className={`qw-nav-item ${route.page === "playbooks" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/playbooks");
              }}
            >
              <span className="qw-nav-item-left">
                <BookOpen size={15} aria-hidden="true" />
                {!collapsed ? <span>{t("sidebar.nav.playbooks")}</span> : null}
              </span>
              {!collapsed ? <span className="qw-nav-badge">{playbooksCount}</span> : null}
            </a>

            <a
              href="/settings"
              title={t("sidebar.nav.settingsTitle")}
              className={`qw-nav-item ${route.page === "settings" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/settings");
              }}
            >
              <span className="qw-nav-item-left">
                <Settings size={15} aria-hidden="true" />
                {!collapsed ? <span>{t("sidebar.nav.settings")}</span> : null}
              </span>
            </a>
          </div>
        </div>
      </nav>

      <div className="qw-sidebar-footer">
        {authRequired ? (
          <button
            type="button"
            className="qw-nav-item"
            onClick={onLogout}
            title={t("sidebar.lockTitle")}
          >
            <span className="qw-nav-item-left">
              <LogOut size={15} aria-hidden="true" />
              {!collapsed ? <span>{t("sidebar.lock")}</span> : null}
            </span>
          </button>
        ) : null}
      </div>
    </aside>
  );
}
