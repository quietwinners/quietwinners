// Site monogram badge and icon helpers.
// Uses RendererProvider's faviconUrl (default null) so standalone exports emit zero network requests.

import { useState } from "react";
import { Globe } from "lucide-react";

import { useRenderer } from "../i18n.js";
import { iconHost, initialsOf, safeHttpUrl } from "../model.js";

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const SENTINEL_ORIGIN = "https://example.invalid";
const RASTER_DATA_IMAGE_RE =
  /^data:image\/(?:png|jpeg|jpg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i;

function safeFaviconSrc(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  if (CONTROL_CHAR_RE.test(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("\\")) return null;
    try {
      const resolved = new URL(trimmed, SENTINEL_ORIGIN);
      return resolved.origin === SENTINEL_ORIGIN ? trimmed : null;
    } catch {
      return null;
    }
  }
  if (/^data:/i.test(trimmed)) {
    return RASTER_DATA_IMAGE_RE.test(trimmed) ? trimmed : null;
  }
  return safeHttpUrl(trimmed);
}

export interface SiteMarkProps {
  site: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function SiteMark({ site, size = "md", className = "" }: SiteMarkProps) {
  const { faviconUrl } = useRenderer();
  const [failed, setFailed] = useState(false);
  const host = iconHost(site) ?? site;
  const rawSrc = !failed && host ? faviconUrl(host) : null;
  const src = safeFaviconSrc(rawSrc);
  const initials = initialsOf(host || site);

  return (
    <span
      className={`mt-site-mark mt-site-mark--${size} ${className}`.trim()}
      aria-hidden="true"
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="mt-site-mark-img"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="mt-site-mark-initials">{initials}</span>
      )}
    </span>
  );
}

export interface SiteIconProps {
  urlOrHost?: string | null;
  size?: number;
  className?: string;
}

export function SiteIcon({ urlOrHost, size = 14, className = "" }: SiteIconProps) {
  const { faviconUrl } = useRenderer();
  const [failed, setFailed] = useState(false);
  const host = iconHost(urlOrHost);
  const rawSrc = !failed && host ? faviconUrl(host) : null;
  const src = safeFaviconSrc(rawSrc);

  if (src) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className={`rq-site-icon ${className}`.trim()}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }
  return <Globe size={size} className={`rq-site-icon rq-site-icon--fallback ${className}`.trim()} aria-hidden="true" />;
}
