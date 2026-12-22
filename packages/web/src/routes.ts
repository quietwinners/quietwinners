export type WorkspaceRoute =
  | { page: "matrix" }
  | { page: "brief" }
  | { page: "sites"; host: string | null }
  | { page: "library" }
  | { page: "teardown"; id: string }
  | { page: "playbooks"; playbookId: string | null }
  | { page: "settings" };

const TEARDOWN_PATH_RE = /^\/teardowns\/([^/]+)$/;

export function parseWorkspaceRoute(pathname: string, hasProjects = true): WorkspaceRoute {
  const clean = pathname.replace(/\/+$/, "") || "/";

  if (clean === "/") {
    return hasProjects ? { page: "matrix" } : { page: "library" };
  }
  if (clean === "/matrix") {
    return { page: "matrix" };
  }
  if (clean === "/brief") {
    return { page: "brief" };
  }
  if (clean === "/sites") {
    return { page: "sites", host: null };
  }
  if (clean.startsWith("/sites/")) {
    const raw = clean.slice("/sites/".length);
    try {
      const host = decodeURIComponent(raw).trim().toLowerCase();
      return { page: "sites", host: host || null };
    } catch {
      return { page: "sites", host: null };
    }
  }
  if (clean === "/library") {
    return { page: "library" };
  }
  const teardownId = TEARDOWN_PATH_RE.exec(clean)?.[1];
  if (teardownId) {
    try {
      return { page: "teardown", id: decodeURIComponent(teardownId) };
    } catch {
      return { page: "library" };
    }
  }
  if (clean === "/playbooks") {
    return { page: "playbooks", playbookId: null };
  }
  if (clean.startsWith("/playbooks/")) {
    const raw = clean.slice("/playbooks/".length);
    try {
      const playbookId = decodeURIComponent(raw).trim();
      return { page: "playbooks", playbookId: playbookId || null };
    } catch {
      return { page: "playbooks", playbookId: null };
    }
  }
  if (clean === "/settings") {
    return { page: "settings" };
  }
  return hasProjects ? { page: "matrix" } : { page: "library" };
}

/** Whether the app shows this address itself. The server sends the files of a teardown. */
export function isSpaInternalPath(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  const path = href.split(/[?#]/)[0] ?? "";
  return (
    path === "/" ||
    path === "/matrix" ||
    path === "/brief" ||
    path === "/sites" ||
    path.startsWith("/sites/") ||
    path === "/library" ||
    TEARDOWN_PATH_RE.test(path) ||
    path === "/playbooks" ||
    path.startsWith("/playbooks/") ||
    path === "/settings"
  );
}
