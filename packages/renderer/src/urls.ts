// Addresses and site names as the workspace and viewer pages show them.

/**
 * Returns a sanitized http(s) URL string, or null for any unsafe or invalid scheme
 * (including javascript:, data:, vbscript:, file:).
 */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function displayUrl(raw: string | null | undefined): string {
  const safe = safeHttpUrl(raw);
  if (!safe) return "";
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
    const combined = `${host}${path}`;
    return combined.length > 56 ? `${combined.slice(0, 53)}...` : combined;
  } catch {
    return safe;
  }
}

export function iconHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export function initialsOf(name: string): string {
  const clean = name.replace(/^www\./, "").trim();
  if (!clean) return "?";
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}
