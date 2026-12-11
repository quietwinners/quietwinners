export type WorkspaceRoute =
  | { page: "matrix" }
  | { page: "brief" }
  | { page: "sites"; host: string | null }
  | { page: "library" }
  | { page: "playbooks"; playbookId: string | null }
  | { page: "watchlist" }
  | { page: "settings" };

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
  if (clean === "/watchlist") {
    return { page: "watchlist" };
  }
  if (clean === "/settings") {
    return { page: "settings" };
  }
  return hasProjects ? { page: "matrix" } : { page: "library" };
}

export function isSpaInternalPath(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  if (href.startsWith("/teardowns/") || href.startsWith("/api/") || href === "/styles.css") {
    return false;
  }
  return (
    href === "/" ||
    href === "/matrix" ||
    href === "/brief" ||
    href === "/sites" ||
    href.startsWith("/sites/") ||
    href === "/library" ||
    href === "/playbooks" ||
    href.startsWith("/playbooks/") ||
    href === "/watchlist" ||
    href === "/settings"
  );
}
