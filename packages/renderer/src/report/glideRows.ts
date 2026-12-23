import { flushSync } from "react-dom";

const MOTION = { duration: 260, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" };

/**
 * Makes a change that folds or unfolds rows of a list, and lets them glide to their new heights.
 * The change is laid out in full first, so that what depends on the height of the list, such as the
 * sources beside it (settlePiles), is right from the start. `data-moving` then keeps that from being
 * worked out again for every height on the way. A second change midway goes on from there.
 */
export function glideRows(list: HTMLElement | null, change: () => void): void {
  if (!list || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    change();
    return;
  }
  const rows = [...list.children] as HTMLElement[];
  const look = (row: HTMLElement) => ({
    height: row.getBoundingClientRect().height,
    opacity: Number(getComputedStyle(row).opacity),
  });
  const before = rows.map(look);
  for (const row of rows) for (const motion of row.getAnimations()) motion.cancel();
  delete list.dataset.moving;
  flushSync(change);
  const motions = rows.flatMap((row, i) => {
    const from = before[i] as ReturnType<typeof look>;
    const { height } = look(row);
    if (Math.abs(from.height - height) < 0.5) return [];
    const frame = (at: number, opacity: number) => ({
      height: `${at}px`,
      opacity,
      visibility: "visible",
    });
    return row.animate([frame(from.height, from.opacity), frame(height, height ? 1 : 0)], MOTION);
  });
  if (!motions.length) return;
  list.dataset.moving = "";
  void Promise.all(motions.map((motion) => motion.finished)).then(
    () => delete list.dataset.moving,
    // Cancelled by the next change, which has marked the list anew
    () => {},
  );
}
