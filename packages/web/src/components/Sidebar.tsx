import {
  BookOpen,
  ChevronDown,
  Eye,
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

import type { WorkspaceRoute } from "../routes.js";
import {
  PROJECT_ACCENT_COLORS,
  type ConnectionSummary,
  type ProjectRecord,
} from "../types.js";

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
  connection: ConnectionSummary;
  sitesCount: number;
  teardownsCount: number;
  playbooksCount: number;
  watchesCount: number;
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
  connection,
  sitesCount,
  teardownsCount,
  playbooksCount,
  watchesCount,
  authRequired,
  onLogout,
}: SidebarProps) {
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
      aria-label="Workspace navigation"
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
          {!collapsed ? <span>Quiet Winners</span> : null}
        </a>
        <button
          type="button"
          className="qw-icon-btn"
          onClick={onToggleCollapsed}
          title={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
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
          title={activeProject ? activeProject.name : "Browsing (No project)"}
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
                {activeProject ? activeProject.name : "No project"}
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
              <span>Browsing (No project)</span>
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
                <span>New project</span>
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Project and Account workspace navigation groups */}
      <nav className="qw-nav-groups">
        <div>
          {!collapsed ? <div className="qw-nav-group-label">Project</div> : null}
          <div className="qw-nav-list">
            <a
              href="/matrix"
              title="Comparison Matrix"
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
                {!collapsed ? <span>Matrix</span> : null}
              </span>
            </a>

            <a
              href="/brief"
              title="Brief & Logs"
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
                {!collapsed ? <span>Brief &amp; Logs</span> : null}
              </span>
            </a>
          </div>
        </div>

        <div>
          {!collapsed ? <div className="qw-nav-group-label">Workspace</div> : null}
          <div className="qw-nav-list">
            <a
              href="/sites"
              title="Sites"
              className={`qw-nav-item ${route.page === "sites" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/sites");
              }}
            >
              <span className="qw-nav-item-left">
                <Globe size={15} aria-hidden="true" />
                {!collapsed ? <span>Sites</span> : null}
              </span>
              {!collapsed ? <span className="qw-nav-badge">{sitesCount}</span> : null}
            </a>

            <a
              href="/library"
              title="Teardown Library"
              className={`qw-nav-item ${route.page === "library" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/library");
              }}
            >
              <span className="qw-nav-item-left">
                <Library size={15} aria-hidden="true" />
                {!collapsed ? <span>Library</span> : null}
              </span>
              {!collapsed ? <span className="qw-nav-badge">{teardownsCount}</span> : null}
            </a>

            <a
              href="/playbooks"
              title="Local Playbooks"
              className={`qw-nav-item ${route.page === "playbooks" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/playbooks");
              }}
            >
              <span className="qw-nav-item-left">
                <BookOpen size={15} aria-hidden="true" />
                {!collapsed ? <span>Playbooks</span> : null}
              </span>
              {!collapsed ? <span className="qw-nav-badge">{playbooksCount}</span> : null}
            </a>

            <a
              href="/watchlist"
              title="Watchlist"
              className={`qw-nav-item ${route.page === "watchlist" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/watchlist");
              }}
            >
              <span className="qw-nav-item-left">
                <Eye size={15} aria-hidden="true" />
                {!collapsed ? <span>Watchlist</span> : null}
              </span>
              {!collapsed ? <span className="qw-nav-badge">{watchesCount}</span> : null}
            </a>

            <a
              href="/settings"
              title="Settings"
              className={`qw-nav-item ${route.page === "settings" ? "is-active" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                go("/settings");
              }}
            >
              <span className="qw-nav-item-left">
                <Settings size={15} aria-hidden="true" />
                {!collapsed ? <span>Settings</span> : null}
              </span>
            </a>
          </div>
        </div>
      </nav>

      <div className="qw-sidebar-footer">
        <a
          href="/settings"
          className="qw-status-pill"
          title={connection.label}
          onClick={(e) => {
            e.preventDefault();
            go("/settings");
          }}
        >
          <span
            className={`qw-status-dot ${connection.connected ? "qw-status-dot--online" : "qw-status-dot--offline"}`}
            aria-hidden="true"
          />
          {!collapsed ? (
            <span className="qw-project-name">
              {connection.connected ? "Cloud connected" : "Offline local mode"}
            </span>
          ) : null}
        </a>

        {authRequired ? (
          <button
            type="button"
            className="qw-nav-item"
            onClick={onLogout}
            title="Sign out"
          >
            <span className="qw-nav-item-left">
              <LogOut size={15} aria-hidden="true" />
              {!collapsed ? <span>Sign out</span> : null}
            </span>
          </button>
        ) : null}
      </div>
    </aside>
  );
}
