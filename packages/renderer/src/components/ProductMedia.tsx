// Product screenshots, tall-image expander, horizontal shot strip, YouTube embed link, and removed media placeholder.

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, ImageOff, Play } from "lucide-react";

import { glideBy } from "../anchor.js";
import { useChartEnv } from "../ChartEnv.js";
import { useRenderer } from "../i18n.js";
import { displayUrl, parseYouTubeId, safeHttpUrl, shortDate } from "../model.js";
import type { MediaFigure, ProductMediaItem, ScreenshotFigure } from "../types.js";
import { CiteChips, FigureText } from "./CiteChips.js";

export function RemovedMedia({ alt }: { alt?: string }) {
  const { t } = useRenderer();
  return (
    <div className="rq-media-removed" role="img" aria-label={alt || t("media.removed")}>
      <ImageOff size={18} aria-hidden="true" />
      <span>{t("media.removed")}</span>
    </div>
  );
}

export interface TallImageProps {
  src: string;
  alt: string;
  tall?: boolean;
  className?: string;
}

export function TallImage({ src, alt, tall = false, className = "" }: TallImageProps) {
  const { t } = useRenderer();
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={`rq-tall${tall ? " rq-tall--clipped" : ""}${expanded ? " is-open" : ""} ${className}`.trim()}
      data-qw-tall={tall ? "true" : undefined}
    >
      <div className="rq-tall-frame">
        <img src={src} alt={alt} className="rq-tall-img" loading="lazy" />
      </div>
      {tall ? (
        <button
          type="button"
          className="rq-tall-btn"
          data-qw-tall-btn="true"
          data-qw-expand-label={t("common.expand")}
          data-qw-collapse-label={t("common.collapse")}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? t("common.collapse") : t("common.expand")}
        </button>
      ) : null}
    </div>
  );
}

export function YouTubeVideo({ url, title }: { url: string; title?: string }) {
  const { t } = useRenderer();
  const safe = safeHttpUrl(url);
  const id = parseYouTubeId(safe);
  if (!safe) return null;

  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="rq-yt-card"
    >
      <span className="rq-yt-badge" aria-hidden="true">
        <Play size={16} />
      </span>
      <span className="rq-yt-text">
        <strong>{title || t("media.youtube")}</strong>
        <span className="rq-yt-url">{id ? `youtube.com/watch?v=${id}` : displayUrl(safe)}</span>
      </span>
      <ExternalLink size={14} aria-hidden="true" />
    </a>
  );
}

function resolveMediaSource(path: string, mediaUrl: (p: string) => string | null): string | null {
  const mapped = mediaUrl(path)?.trim();
  if (!mapped) return null;
  if (mapped.startsWith("/") && !mapped.startsWith("//")) return mapped;
  if (mapped.startsWith("data:image/")) return mapped;
  return safeHttpUrl(mapped);
}

export function ScreenshotView({ figure }: { figure: ScreenshotFigure }) {
  const { mediaUrl, mediaRemoved } = useChartEnv();
  const { locale } = useRenderer();
  const removed = mediaRemoved.has(figure.path);
  const src = removed ? null : resolveMediaSource(figure.path, mediaUrl);
  const safePage = safeHttpUrl(figure.url);

  return (
    <div className="rq-shot">
      {src ? (
        <TallImage src={src} alt={figure.alt || figure.title} tall />
      ) : (
        <RemovedMedia alt={figure.alt || figure.title} />
      )}
      {safePage || figure.capturedAt ? (
        <div className="rq-shot-meta">
          {safePage ? (
            <a href={safePage} target="_blank" rel="noopener noreferrer" className="rq-shot-url">
              <ExternalLink size={12} aria-hidden="true" />
              <span>{displayUrl(safePage)}</span>
            </a>
          ) : null}
          {figure.capturedAt ? (
            <span className="rq-shot-date">{shortDate(figure.capturedAt, locale)}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function ShotStrip({ items }: { items: readonly ProductMediaItem[] }) {
  const { mediaUrl, mediaRemoved } = useChartEnv();
  const { ScrollContainer } = useRenderer();
  const railRef = useRef<HTMLDivElement>(null);

  if (!items || items.length === 0) return null;

  return (
    <div className="rq-strip-wrap">
      {items.length > 2 ? (
        <div className="rq-strip-controls" aria-hidden="true">
          <button
            type="button"
            className="rq-strip-nav"
            onClick={() => glideBy(railRef.current, -320)}
            tabIndex={-1}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="rq-strip-nav"
            onClick={() => glideBy(railRef.current, 320)}
            tabIndex={-1}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      ) : null}

      <ScrollContainer ref={railRef} axis="x" className="rq-strip">
        {items.map((item, idx) => {
          if (item.kind === "youtube" && item.url) {
            return (
              <div key={idx} className="rq-strip-item rq-strip-item--yt">
                <YouTubeVideo url={item.url} title={item.label || item.alt} />
              </div>
            );
          }
          const isRemoved = item.removed || mediaRemoved.has(item.path);
          const src = isRemoved ? null : resolveMediaSource(item.path, mediaUrl);
          return (
            <figure key={idx} className={`rq-strip-item rq-strip-item--${item.aspect ?? "wide"}`}>
              {src ? (
                <TallImage src={src} alt={item.alt} tall={item.aspect === "tall"} />
              ) : (
                <RemovedMedia alt={item.alt} />
              )}
              {item.label || item.caption || item.refs?.length ? (
                <figcaption className="rq-strip-cap">
                  {item.label ? <strong>{item.label}</strong> : null}
                  {item.caption ? (
                    <span>
                      <FigureText text={item.caption} />
                    </span>
                  ) : null}
                  <CiteChips ids={item.refs} />
                </figcaption>
              ) : null}
            </figure>
          );
        })}
      </ScrollContainer>
    </div>
  );
}

export function ProductMedia({ figure }: { figure: MediaFigure }) {
  const mapped: ProductMediaItem[] = figure.items.map((it) => ({
    kind: "image",
    path: it.path,
    alt: it.alt,
    label: it.label,
    caption: it.caption,
    aspect: it.aspect,
    url: it.url,
    capturedAt: it.capturedAt,
    refs: it.refs,
  }));
  return <ShotStrip items={mapped} />;
}
