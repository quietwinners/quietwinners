import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { reportText } from "./lib/copy.js";
import { useChartEnv } from "./ReportContext.js";
import { SmoothScrollContainer, type SmoothScrollContainerRef } from "./ui.js";

// Images more than this many times as tall as wide are captures of a whole page, which do not fit a
// row of equal heights
const PAGE_RATIO = 3;
// Share of the visible width that one press of a button scrolls
const TURN_SHARE = 0.8;

// Once the size of an image is known, it reports here whether it is a capture of a whole page
const ShotShape = createContext<((page: boolean) => void) | null>(null);

/**
 * Screenshots in a row that scrolls sideways, all at one height and shown whole. That does not work
 * for captures of a whole page: as soon as one turns up, `fallback` takes the place of the row. It
 * cannot be known earlier, because images are measured once they have loaded.
 */
export function ShotStrip({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const scroller = useRef<SmoothScrollContainerRef>(null);
  const [pages, setPages] = useState(false);
  const [ends, setEnds] = useState({ back: false, forward: false });
  const report = useCallback((page: boolean) => {
    if (page) setPages(true);
  }, []);

  useEffect(() => {
    const box = scroller.current?.container;
    if (pages || !box) return;
    const update = () => {
      const max = box.scrollWidth - box.clientWidth;
      setEnds({ back: box.scrollLeft > 4, forward: box.scrollLeft < max - 4 });
    };
    update();
    box.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => {
      box.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [pages]);

  if (pages) return fallback;

  const turn = (direction: -1 | 1) => {
    const box = scroller.current?.container;
    if (!box) return;
    const max = box.scrollWidth - box.clientWidth;
    const left = Math.min(
      Math.max(box.scrollLeft + direction * box.clientWidth * TURN_SHARE, 0),
      max,
    );
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = scroller.current?.lenis;
    if (lenis) lenis.scrollTo(left, { immediate: still });
    else box.scrollTo({ left, behavior: still ? "auto" : "smooth" });
  };

  return (
    <div className="rq-strip">
      <SmoothScrollContainer
        ref={scroller}
        direction="horizontal"
        edgeFade
        className="rq-strip-scroll"
        lenisOptions={{ gestureOrientation: "horizontal" }}
        role="region"
        aria-label={t("Screenshots")}
        tabIndex={0}
      >
        <span className="rq-strip-row">
          <ShotShape value={report}>{children}</ShotShape>
        </span>
      </SmoothScrollContainer>
      <button
        type="button"
        className="rq-strip-turn"
        data-side="back"
        aria-label={t("Earlier screenshots")}
        disabled={!ends.back}
        onClick={() => turn(-1)}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <button
        type="button"
        className="rq-strip-turn"
        data-side="forward"
        aria-label={t("More screenshots")}
        disabled={!ends.forward}
        onClick={() => turn(1)}
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}

/** An image of a strip. Once loaded, it reports whether it is a capture of a whole page. */
export function ShotImage({ src, alt }: { src: string; alt: string }) {
  const report = useContext(ShotShape);
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = image.current;
    if (!img || !report) return;
    const measure = () => {
      if (img.naturalWidth > 0) report(img.naturalHeight / img.naturalWidth > PAGE_RATIO);
    };
    if (img.complete) measure();
    img.addEventListener("load", measure);
    return () => img.removeEventListener("load", measure);
  }, [report]);
  return (
    <span className="rq-strip-item">
      <img ref={image} src={src} alt={alt} loading="lazy" />
    </span>
  );
}
