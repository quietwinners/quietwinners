import { type RefObject, useEffect } from "react";

import type { SmoothScrollContainerRef } from "./ui.js";

/**
 * Fades the top or bottom edge of a scroll area while there is more content beyond it, since the
 * scrollbars are hidden. Sets `data-fade` (`top`, `bottom`, or `both`) on the container, and
 * styles/base.css draws the fade. `slack` is white space at either end, in px, that does not count
 * as content. Horizontal areas use `edgeFade` of SmoothScrollContainer instead.
 */
export function useScrollFade(
  scroll: RefObject<SmoothScrollContainerRef | null>,
  slack = 4,
): void {
  useEffect(() => {
    const box = scroll.current?.container;
    if (!box) return;
    const update = () => {
      const max = box.scrollHeight - box.clientHeight;
      const up = max > slack && box.scrollTop > slack;
      const down = max > slack && box.scrollTop < max - slack;
      const fade = up && down ? "both" : up ? "top" : down ? "bottom" : "";
      if (fade) box.dataset.fade = fade;
      else delete box.dataset.fade;
    };
    update();
    box.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => {
      box.removeEventListener("scroll", update);
      observer.disconnect();
      delete box.dataset.fade;
    };
  }, [scroll, slack]);
}
