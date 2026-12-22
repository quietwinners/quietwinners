import { Download } from "lucide-react";
import { useState } from "react";

import { reportText } from "./lib/copy.js";
import { formatBytes, formatDuration } from "./model.js";
import { RemovedMedia } from "./RemovedMedia.js";
import { useChartEnv } from "./ReportContext.js";
import { TallImage } from "./TallImage.js";
import type { ProductAsset } from "./types.js";

/**
 * An image, a recording, or a file from the product. When a recording does not play here, its
 * preview and the download remain. Missing subtitles are not added: generated ones would be
 * unchecked.
 */
export function ProductMedia({ asset }: { asset: ProductAsset }) {
  const { mediaUrl, mediaRemoved, locale } = useChartEnv();
  const t = reportText(locale);
  const [failed, setFailed] = useState(false);
  if (mediaRemoved(asset.path))
    return <RemovedMedia kind={asset.kind === "image" ? "image" : "file"} />;
  const src = mediaUrl(asset.path);
  const preview =
    asset.preview && !mediaRemoved(asset.preview.path) ? mediaUrl(asset.preview.path) : "";
  if (!src) return null;
  const facts = [
    formatBytes(asset.bytes),
    asset.duration_seconds ? formatDuration(asset.duration_seconds) : "",
  ].filter(Boolean);
  return (
    <div className="rq-media">
      {asset.kind === "image" && <TallImage src={src} alt={asset.caption} />}
      {asset.kind === "audio" && !failed && (
        <audio controls preload="none" aria-label={asset.caption} onError={() => setFailed(true)}>
          <source src={src} type={asset.content_type} onError={() => setFailed(true)} />
        </audio>
      )}
      {asset.kind === "video" && !failed && (
        <video
          controls
          preload="none"
          poster={preview || undefined}
          aria-label={asset.caption}
          onError={() => setFailed(true)}
        >
          <source src={src} type={asset.content_type} onError={() => setFailed(true)} />
        </video>
      )}
      {(asset.kind === "file" || failed) && (
        <div className="rq-media-file">
          {preview ? <img src={preview} alt={asset.caption} loading="lazy" /> : <span />}
          <div>
            {failed && (
              <p className="rq-fig-caption">{t("This file can't play here. Download it below.")}</p>
            )}
            <p className="rq-fig-caption">{asset.name}</p>
            <p className="rq-muted">{facts.join(t("punct.comma"))}</p>
          </div>
        </div>
      )}
      {asset.excerpt && <pre className="rq-media-excerpt">{asset.excerpt}</pre>}
      {asset.kind !== "image" && (
        <a className="rq-media-download" href={`${src}?download=1`} download={asset.name}>
          <Download aria-hidden="true" />
          {t("Download {name}", { name: asset.name })}
        </a>
      )}
    </div>
  );
}
