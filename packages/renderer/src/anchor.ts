// Browser-safe scroll anchor helpers with SSR no-op guards.

export function holdPage(el: HTMLElement | null): () => void {
  if (typeof window === "undefined" || !el) return () => {};
  const top = el.getBoundingClientRect().top;
  return () => {
    const after = el.getBoundingClientRect().top;
    const delta = after - top;
    if (Math.abs(delta) > 1) {
      window.scrollBy({ top: delta, behavior: "instant" as ScrollBehavior });
    }
  };
}

export function shiftPage(deltaY: number): void {
  if (typeof window === "undefined" || !Number.isFinite(deltaY) || deltaY === 0) return;
  window.scrollBy({ top: deltaY, behavior: "smooth" });
}

export function glideBy(el: HTMLElement | null, deltaX: number): void {
  if (typeof window === "undefined" || !el) return;
  el.scrollBy({ left: deltaX, behavior: "smooth" });
}

export function scrollToAnchor(id: string): void {
  if (typeof document === "undefined" || !id) return;
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.classList.add("mt-flash");
  window.setTimeout(() => {
    target.classList.remove("mt-flash");
  }, 1600);
}
