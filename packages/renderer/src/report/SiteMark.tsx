import { useEffect, useRef, useState } from "react";

import { iconHost } from "./coverModel.js";
import { siteIconUrl } from "./ui.js";

// Narrower icons are too small to make out, so the letter is shown instead
const SITE_ICON_MIN = 16;
// From this width an icon is drawn at `size`. Smaller ones, mostly old 16px favicons, keep their
// own size, where they are as sharp as in a browser tab.
const SITE_ICON_FULL = 32;

/** How to draw an icon of this width: as the letter, at its own size, or at `size`. */
function iconFit(naturalWidth: number): "letter" | "native" | "full" {
  if (naturalWidth < SITE_ICON_MIN) return "letter";
  return naturalWidth < SITE_ICON_FULL ? "native" : "full";
}

/**
 * Icon of a site, or a letter if there is none that can be used. The classes `<prefix>-icon`
 * (around the image) and `<prefix>-mark` (around the letter) style it. Decorative only, so screen
 * readers skip it.
 */
export function SiteMark({
  domain,
  prefix,
  size,
  lazy = false,
  fill = false,
  letter = domain.charAt(0).toUpperCase(),
}: {
  domain: string;
  prefix: string;
  size: number;
  /** Shown when there is no icon; the first letter of the domain by default. */
  letter?: string;
  /** Fetches the icon only when it is about to scroll into view, for long lists. */
  lazy?: boolean;
  /** Fills the box to its edges, small icons included. */
  fill?: boolean;
}) {
  const host = iconHost(`https://${domain}`);
  const ref = useRef<HTMLImageElement>(null);
  const src = host ? siteIconUrl(host) : null;
  const [fallback, setFallback] = useState(!src);
  // Width of a small icon, which is drawn at that size; null for all others
  const [native, setNative] = useState<number | null>(null);
  // An image that loaded or failed before hydration never reports it, so look once after mounting
  useEffect(() => {
    const image = ref.current;
    if (!image?.complete) return;
    const fit = iconFit(image.naturalWidth);
    if (fit === "letter") setFallback(true);
    else if (!fill && fit === "native") setNative(image.naturalWidth);
  }, [fill]);
  if (fallback || !src)
    return (
      <span className={`${prefix}-mark`} aria-hidden="true">
        {letter}
      </span>
    );
  // A small icon keeps its own size, unless the box is smaller still
  const shown = fill || native === null ? null : Math.min(size, native);
  return (
    <span className={`${prefix}-icon`} aria-hidden="true">
      <img
        ref={ref}
        src={src}
        alt=""
        width={size}
        height={size}
        style={shown === null ? undefined : { width: shown, height: shown }}
        loading={lazy ? "lazy" : undefined}
        decoding="async"
        onLoad={(event) => {
          const width = event.currentTarget.naturalWidth;
          const fit = iconFit(width);
          if (fit === "letter") setFallback(true);
          else if (!fill && fit === "native") setNative(width);
        }}
        onError={() => setFallback(true)}
      />
    </span>
  );
}
