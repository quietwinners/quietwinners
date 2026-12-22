import { Menu, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import {
  RendererProvider,
  sanitizeRendererHref,
  type RendererLinkProps,
  type WorkspaceInspectPayload,
  type WorkspacePeekPayload,
} from "@quietwinners/renderer";
import { getLocaleMessages } from "@quietwinners/renderer/locales";

import { ApiError, apiGet, apiPost } from "./api.js";
import { InspectorDrawer, PeekModal } from "./components/InspectorDrawer.js";
import { LanguageSwitcher } from "./components/LanguageSwitcher.js";
import { LoginGate } from "./components/LoginGate.js";
import { resolveProjectColor, Sidebar } from "./components/Sidebar.js";
import { useWebI18n, WebI18nProvider } from "./i18n.js";
import type { WebMessageKey } from "./locales/index.js";
import { NavigateProvider } from "./navigation.js";
import { isSpaInternalPath, parseWorkspaceRoute } from "./routes.js";
import {
  PROJECT_ACCENT_COLORS,
  type AuthStatusPayload,
  type BootstrapPayload,
} from "./types.js";
import { BriefLogsView } from "./views/BriefLogsView.js";
import { LibraryView } from "./views/LibraryView.js";
import { MatrixView } from "./views/MatrixView.js";
import { PlaybooksView } from "./views/PlaybooksView.js";
import { SettingsView } from "./views/SettingsView.js";
import { SiteDetailView } from "./views/SiteDetailView.js";

// The report page brings its own styles and charts, so it loads when a teardown is opened
const TeardownView = lazy(async () => {
  const { TeardownView } = await import("./views/TeardownView.js");
  return { default: TeardownView };
});

interface Address {
  pathname: string;
  search: string;
}

const currentAddress = (): Address =>
  typeof window === "undefined"
    ? { pathname: "/", search: "" }
    : { pathname: window.location.pathname, search: window.location.search };

function readInitialAuthRequired(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.getElementById("qw-initial-state");
  if (!el?.textContent) return false;
  try {
    const parsed = JSON.parse(el.textContent) as { authRequired?: boolean; authenticated?: boolean };
    return Boolean(parsed.authRequired && !parsed.authenticated);
  } catch {
    return false;
  }
}

export function App({ initialLocale }: { initialLocale?: string | null } = {}) {
  return (
    <WebI18nProvider initialLocale={initialLocale}>
      <AppShell />
    </WebI18nProvider>
  );
}

function AppShell() {
  const { locale, t } = useWebI18n();
  const rendererMessages = useMemo(() => getLocaleMessages(locale), [locale]);
  const [{ pathname, search }, setAddress] = useState<Address>(currentAddress);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [needsAuth, setNeedsAuth] = useState<boolean>(readInitialAuthRequired);
  const [authChecked, setAuthChecked] = useState(false);
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [inspectPayload, setInspectPayload] = useState<WorkspaceInspectPayload | null>(null);
  const [peekPayload, setPeekPayload] = useState<WorkspacePeekPayload | null>(null);

  // New project modal
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [newProjDomain, setNewProjDomain] = useState("");
  const [newProjPitch, setNewProjPitch] = useState("");
  const [newProjColor, setNewProjColor] = useState<string>(PROJECT_ACCENT_COLORS[2]!.hex);
  const [creatingProj, setCreatingProj] = useState(false);
  const [newProjError, setNewProjError] = useState<string | null>(null);

  const navigate = useCallback((href: string) => {
    if (typeof window === "undefined") return;
    if (!isSpaInternalPath(href)) {
      window.location.assign(href);
      return;
    }
    const url = new URL(href, window.location.href);
    if (url.href !== window.location.href) window.history.pushState(null, "", href);
    setAddress({ pathname: url.pathname, search: url.search });
    const anchor = decodeURIComponent(url.hash.slice(1));
    requestAnimationFrame(() => {
      const target = anchor ? document.getElementById(anchor) : null;
      if (target) target.scrollIntoView();
      else window.scrollTo(0, 0);
    });
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const auth = await apiGet<AuthStatusPayload>("/api/auth/status");
      setAuthChecked(true);
      if (auth.authRequired && !auth.authenticated) {
        setNeedsAuth(true);
        setBootstrap(null);
        return;
      }
      setNeedsAuth(false);
      const data = await apiGet<BootstrapPayload>("/api/bootstrap");
      setBootstrap(data);
      setActiveProjectId((prev) => {
        if (prev && data.projects.some((p) => p.project_id === prev)) return prev;
        if (data.activeProjectId && data.projects.some((p) => p.project_id === data.activeProjectId)) {
          return data.activeProjectId;
        }
        return data.projects[0]?.project_id ?? null;
      });
      setLoadError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthChecked(true);
        setNeedsAuth(true);
        setBootstrap(null);
        return;
      }
      setAuthChecked(true);
      setLoadError(err instanceof Error ? err.message : t("app.loadError"));
    }
  }, [t]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPop = () => setAddress(currentAddress());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Keyboard shortcut '[' toggles collapsible sidebar.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      setSidebarCollapsed((prev) => !prev);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const projects = bootstrap?.projects ?? [];
  const projectColors = bootstrap?.projectColors ?? {};
  const activeProjectIndex = projects.findIndex((p) => p.project_id === activeProjectId);
  const activeProject = activeProjectIndex >= 0 ? projects[activeProjectIndex]! : null;
  const activeProjectColor = activeProject
    ? resolveProjectColor(activeProject.project_id, activeProjectIndex, projectColors)
    : "#a1a1aa";

  const route = useMemo(
    () => parseWorkspaceRoute(pathname, projects.length > 0),
    [pathname, projects.length],
  );

  const renderLink = useCallback(
    ({ href, children, className, title, target, rel, external, onClick }: RendererLinkProps) => {
      const safeHref = sanitizeRendererHref(href, external === true);
      if (!safeHref) {
        return (
          <span className={className} title={title}>
            {children}
          </span>
        );
      }
      if (!external && isSpaInternalPath(safeHref)) {
        return (
          <a
            href={safeHref}
            className={className}
            title={title}
            onClick={(e) => {
              onClick?.(e);
              if (!e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                navigate(safeHref);
              }
            }}
          >
            {children}
          </a>
        );
      }
      return (
        <a
          href={safeHref}
          className={className}
          title={title}
          target={target ?? (external ? "_blank" : undefined)}
          rel={rel ?? (external ? "nofollow noopener noreferrer" : undefined)}
          onClick={onClick}
        >
          {children}
        </a>
      );
    },
    [navigate],
  );

  async function handleSelectProject(projectId: string | null) {
    setActiveProjectId(projectId);
    try {
      await apiPost("/api/preferences", { activeProjectId: projectId });
    } catch {
      // Non-fatal UI preference save failure.
    }
  }

  async function handleColorChange(projectId: string, hex: string) {
    const nextColors = { ...projectColors, [projectId]: hex };
    setBootstrap((prev) => (prev ? { ...prev, projectColors: nextColors } : prev));
    try {
      await apiPost("/api/preferences", { projectColors: nextColors });
    } catch {
      // Non-fatal UI preference save failure.
    }
  }

  async function handleCreateProject(event: FormEvent) {
    event.preventDefault();
    if (!newProjName.trim()) {
      setNewProjError(t("app.newProject.nameRequired"));
      return;
    }
    setCreatingProj(true);
    setNewProjError(null);
    try {
      const created = await apiPost<{ project_id: string }>("/api/projects", {
        name: newProjName.trim(),
        ...(newProjDomain.trim() ? { my_domain: newProjDomain.trim() } : {}),
        ...(newProjPitch.trim() ? { pitch: newProjPitch.trim() } : {}),
        color: newProjColor,
      });
      setNewProjOpen(false);
      setNewProjName("");
      setNewProjDomain("");
      setNewProjPitch("");
      await loadBootstrap();
      setActiveProjectId(created.project_id);
      navigate("/matrix");
    } catch (err) {
      setNewProjError(err instanceof Error ? err.message : t("app.newProject.createError"));
    } finally {
      setCreatingProj(false);
    }
  }

  async function handleLogout() {
    try {
      await apiPost("/api/auth/logout", {});
    } finally {
      setNeedsAuth(true);
      setBootstrap(null);
    }
  }

  const signedOut = useCallback(() => setNeedsAuth(true), []);

  if (needsAuth) {
    return (
      <div className="qw-ui qw-app-root">
        <LoginGate onAuthenticated={() => void loadBootstrap()} />
      </div>
    );
  }

  if (route.page === "teardown") {
    return (
      <NavigateProvider value={navigate}>
        <Suspense fallback={null}>
          <TeardownView key={route.id} id={route.id} search={search} onSignedOut={signedOut} />
        </Suspense>
      </NavigateProvider>
    );
  }

  const pageLabel =
    route.page === "matrix"
      ? t("app.page.matrix")
      : route.page === "brief"
        ? t("app.page.brief")
        : route.page === "sites"
          ? route.host
            ? t("app.page.sitesDetail", { host: route.host })
            : t("app.page.sites")
          : route.page === "library"
            ? t("app.page.library")
            : route.page === "playbooks"
              ? route.playbookId
                ? t("app.page.playbooksDetail", { id: route.playbookId })
                : t("app.page.playbooks")
              : t("app.page.settings");

  return (
    <NavigateProvider value={navigate}>
      <RendererProvider locale={locale} messages={rendererMessages} renderLink={renderLink}>
        <div className="qw-ui qw-app-root">
          <Sidebar
            collapsed={sidebarCollapsed}
            mobileOpen={mobileMenuOpen}
            onToggleCollapsed={() => setSidebarCollapsed((prev) => !prev)}
            onCloseMobile={() => setMobileMenuOpen(false)}
            route={route}
            onNavigate={navigate}
            projects={projects}
            activeProjectId={activeProjectId}
            projectColors={projectColors}
            onSelectProject={(id) => void handleSelectProject(id)}
            onOpenNewProject={() => setNewProjOpen(true)}
            sitesCount={bootstrap?.sites.length ?? 0}
            teardownsCount={bootstrap?.teardowns.length ?? 0}
            playbooksCount={bootstrap?.playbooksCount ?? 0}
            authRequired={bootstrap?.authRequired ?? false}
            onLogout={() => void handleLogout()}
          />

          <div className="qw-main">
            <header className="qw-topbar">
              <div className="qw-topbar-left">
                <button
                  type="button"
                  className="qw-icon-btn qw-mobile-menu-btn"
                  aria-label={t("app.openNavMenu")}
                  onClick={() => setMobileMenuOpen((prev) => !prev)}
                >
                  <Menu size={16} />
                </button>
                <div className="qw-breadcrumb">
                  {activeProject ? (
                    <>
                      <span
                        className="qw-project-dot"
                        style={{ backgroundColor: activeProjectColor }}
                        aria-hidden="true"
                      />
                      <span>{activeProject.name}</span>
                      <span className="qw-breadcrumb-sep">/</span>
                    </>
                  ) : null}
                  <span>{pageLabel}</span>
                </div>
              </div>
              <div className="qw-topbar-right">
                <LanguageSwitcher />
                <span className="qw-meta-chip qw-topbar-chip">{t("app.localSqlite")}</span>
              </div>
            </header>

            <main className="qw-canvas">
              {loadError ? <div className="qw-notice qw-notice--error">{loadError}</div> : null}

              {!authChecked && !bootstrap ? (
                <p className="qw-page-sub">{t("app.loadingWorkspace")}</p>
              ) : null}

              {bootstrap ? (
                <>
                  {route.page === "matrix" ? (
                    <MatrixView
                      project={activeProject}
                      teardowns={bootstrap.teardowns}
                      onReload={loadBootstrap}
                      onOpenNewProject={() => setNewProjOpen(true)}
                      onInspect={setInspectPayload}
                      onPeek={setPeekPayload}
                      onNavigate={navigate}
                    />
                  ) : null}

                  {route.page === "brief" ? (
                    <BriefLogsView
                      project={activeProject}
                      colorHex={activeProjectColor}
                      onReload={loadBootstrap}
                      onColorChange={handleColorChange}
                      onOpenNewProject={() => setNewProjOpen(true)}
                    />
                  ) : null}

                  {route.page === "sites" ? (
                    <SiteDetailView
                      host={route.host}
                      sites={bootstrap.sites}
                      onNavigate={navigate}
                      onInspect={setInspectPayload}
                      onPeek={setPeekPayload}
                      onReloadBootstrap={loadBootstrap}
                    />
                  ) : null}

                  {route.page === "library" ? (
                    <LibraryView
                      teardowns={bootstrap.teardowns}
                      sites={bootstrap.sites}
                      referencesByHost={bootstrap.referencesByHost}
                      activeProject={activeProject}
                      onNavigate={navigate}
                      onReload={loadBootstrap}
                    />
                  ) : null}

                  {route.page === "playbooks" ? (
                    <PlaybooksView
                      playbookId={route.playbookId}
                      onNavigate={navigate}
                      onInspect={setInspectPayload}
                      onPeek={setPeekPayload}
                    />
                  ) : null}

                  {route.page === "settings" ? (
                    <SettingsView onReloadBootstrap={loadBootstrap} />
                  ) : null}
                </>
              ) : null}
            </main>
          </div>

          <InspectorDrawer
            payload={inspectPayload}
            onClose={() => setInspectPayload(null)}
            onNavigate={navigate}
          />

          <PeekModal
            payload={peekPayload}
            onClose={() => setPeekPayload(null)}
            onNavigate={navigate}
          />

          {newProjOpen ? (
            <div
              className="qw-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label={t("app.newProject.dialogAria")}
              onClick={(e) => {
                if (e.target === e.currentTarget) setNewProjOpen(false);
              }}
            >
              <form className="qw-modal qw-stack" onSubmit={(e) => void handleCreateProject(e)}>
                <div className="qw-row" style={{ justifyContent: "space-between" }}>
                  <strong>{t("app.newProject.title")}</strong>
                  <button
                    type="button"
                    className="qw-icon-btn"
                    onClick={() => setNewProjOpen(false)}
                    aria-label={t("app.newProject.closeAria")}
                  >
                    <X size={16} />
                  </button>
                </div>
                {newProjError ? <div className="qw-notice qw-notice--error">{newProjError}</div> : null}
                <div>
                  <label htmlFor="qw-new-proj-name" className="qw-label">
                    {t("app.newProject.nameLabel")}
                  </label>
                  <input
                    id="qw-new-proj-name"
                    className="qw-input"
                    placeholder={t("app.newProject.namePlaceholder")}
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="qw-new-proj-domain" className="qw-label">
                    {t("app.newProject.domainLabel")}
                  </label>
                  <input
                    id="qw-new-proj-domain"
                    className="qw-input"
                    placeholder={t("app.newProject.domainPlaceholder")}
                    value={newProjDomain}
                    onChange={(e) => setNewProjDomain(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="qw-new-proj-pitch" className="qw-label">
                    {t("app.newProject.pitchLabel")}
                  </label>
                  <textarea
                    id="qw-new-proj-pitch"
                    className="qw-textarea"
                    rows={2}
                    value={newProjPitch}
                    onChange={(e) => setNewProjPitch(e.target.value)}
                  />
                </div>
                <div>
                  <span className="qw-label">{t("app.newProject.colorLabel")}</span>
                  <div className="qw-swatches">
                    {PROJECT_ACCENT_COLORS.map((c) => {
                      const colorLabel = t(`color.${c.id}` as WebMessageKey);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          className={`qw-swatch ${newProjColor === c.hex ? "is-selected" : ""}`}
                          style={{ backgroundColor: c.hex }}
                          title={colorLabel}
                          aria-label={colorLabel}
                          onClick={() => setNewProjColor(c.hex)}
                        />
                      );
                    })}
                  </div>
                </div>
                <div className="qw-row" style={{ justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="qw-btn-subtle"
                    onClick={() => setNewProjOpen(false)}
                  >
                    {t("app.newProject.cancel")}
                  </button>
                  <button type="submit" className="qw-btn-primary" disabled={creatingProj}>
                    {creatingProj ? t("app.newProject.creating") : t("app.newProject.submit")}
                  </button>
                </div>
              </form>
            </div>
          ) : null}
        </div>
      </RendererProvider>
    </NavigateProvider>
  );
}
