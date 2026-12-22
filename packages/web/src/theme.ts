// Light or dark for the report page. The system setting decides until the reader picks one; exported
// reports keep the choice under the same key.

const STORAGE_KEY = "qw-viewer-theme";

type Theme = "light" | "dark";

function savedTheme(): Theme | null {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null;
  }
}

export function applySavedTheme(): void {
  const saved = savedTheme();
  if (saved) document.documentElement.dataset.theme = saved;
}

export function toggleTheme(): void {
  const root = document.documentElement;
  const shown =
    root.dataset.theme ??
    (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next: Theme = shown === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // The choice then lasts until the page is loaded again.
  }
}
