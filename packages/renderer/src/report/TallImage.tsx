import { ChevronDown, ChevronUp } from "lucide-react";
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";

import { holdPage, shiftPage } from "./anchor.js";
import { reportText } from "./lib/copy.js";
import { useChartEnv } from "./ReportContext.js";

// Height that tall images are folded to
const IMAGE_MAX = 560;
// Images up to this many times the limit are shown whole, so that no fold hides just a narrow strip
const COLLAPSE_RATIO = 1.25;
// Width of an image in a figure on a wide screen. Until images can be measured, which the server
// cannot do, those of known size are judged by it.
const ASSUMED_WIDTH = 628;

/**
 * Image that is folded to `max` when it shows much taller, with a button to unfold it. Folding it
 * again moves the page until that button is where the one just pressed was, so that eyes and
 * pointer can stay put. Pressing either button first stops a page that is still gliding, or it
 * would undo the move.
 *
 * Whether to fold is guessed for a wide screen and then measured in the browser, since the same
 * image shows smaller in a narrow column. The frame is a span, so that it may stand inside a
 * paragraph. With `fill` false the image keeps its own width, up to that of the column.
 */
export function TallImage({
  src,
  alt,
  width,
  height,
  fill = true,
  max = IMAGE_MAX,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  fill?: boolean;
  max?: number;
}) {
  const { locale, flat } = useChartEnv();
  const t = reportText(locale);
  const frame = useRef<HTMLSpanElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const collapseAt = max * COLLAPSE_RATIO;
  const [tall, setTall] = useState(() =>
    width && height ? (ASSUMED_WIDTH * height) / width > collapseAt : false,
  );
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const img = image.current;
    if (!img) return;
    // The fold clips the frame, not the image, so this is the full height. It is 0 while an image
    // of unknown size is loading.
    const measure = () => {
      if (img.offsetHeight > 0) setTall(img.offsetHeight > collapseAt);
    };
    measure();
    img.addEventListener("load", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(img);
    return () => {
      img.removeEventListener("load", measure);
      observer.disconnect();
    };
  }, [collapseAt]);
  // Where the button to fold was on screen when it was pressed. The page is moved before the folded
  // image is painted, so that the button to unfold appears in the same place.
  const less = useRef<HTMLButtonElement>(null);
  const anchor = useRef<number | null>(null);
  useLayoutEffect(() => {
    const top = anchor.current;
    anchor.current = null;
    if (top === null || open) return;
    const expand = frame.current?.querySelector(".rq-tall-btn");
    if (expand) shiftPage(expand.getBoundingClientRect().top - top);
  }, [open]);
  const expand = () => {
    holdPage();
    setOpen(true);
  };
  const collapse = () => {
    holdPage();
    anchor.current = less.current?.getBoundingClientRect().top ?? null;
    setOpen(false);
  };
  const folded = tall && !open && !flat;
  return (
    <span
      ref={frame}
      className="rq-tall"
      data-folded={folded ? "" : undefined}
      style={{ "--rq-tall-max": `${max}px` } as CSSProperties}
    >
      <img
        ref={image}
        className={fill ? "rq-shot" : undefined}
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
      />
      {folded && (
        <button
          type="button"
          className="rq-tall-fade"
          aria-expanded="false"
          onPointerDown={holdPage}
          onClick={expand}
        >
          <span className="rq-tall-btn">
            {t("Show the full image")}
            <ChevronDown aria-hidden="true" />
          </span>
        </button>
      )}
      {tall && open && (
        <button
          ref={less}
          type="button"
          className="rq-tall-less"
          aria-expanded="true"
          onPointerDown={holdPage}
          onClick={collapse}
        >
          {t("Collapse the image")}
          <ChevronUp aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
