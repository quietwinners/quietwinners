import { Globe } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { iconHost } from "./model.js";
import type { Source } from "./types.js";
import { siteIconUrl } from "./ui.js";

/**
 * Small icon (16px) of the site a source is on, for archived pages the original site's. A globe
 * stands in when there is no address or no icon. Decorative only, so screen readers skip it.
 */
export function SiteIcon({ source }: { source: Pick<Source, "url"> }) {
  const host = iconHost(source.url);
  const src = host ? siteIconUrl(host) : null;
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  // An image that failed before hydration never reports it, so look once after mounting
  useEffect(() => {
    const image = ref.current;
    if (image?.complete && image.naturalWidth === 0) setFailed(true);
  }, []);
  if (!src || failed) return <Globe className="rq-src-icon" aria-hidden="true" />;
  return (
    <img
      ref={ref}
      className="rq-src-icon"
      src={src}
      alt=""
      width={16}
      height={16}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
