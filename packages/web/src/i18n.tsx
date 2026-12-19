import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { MessageValues } from "@quietwinners/renderer";

import {
  createWebTranslator,
  LOCALE_OPTIONS,
  matchSupportedLocale,
  resolveLocale,
  type LocaleOption,
  type SupportedLocale,
  type WebMessageKey,
} from "./locales/index.js";

const STORAGE_KEY = "qw-web-locale";
const LOCALE_COOKIE = "qw_locale";

export type WebTranslator = (key: WebMessageKey, values?: MessageValues) => string;

export interface WebI18nContextValue {
  locale: SupportedLocale;
  setLocale: (next: SupportedLocale) => void;
  t: WebTranslator;
  options: readonly LocaleOption[];
}

const DEFAULT_TRANSLATOR: WebTranslator = createWebTranslator("en");

const DEFAULT_CONTEXT: WebI18nContextValue = {
  locale: "en",
  setLocale: () => {},
  t: DEFAULT_TRANSLATOR,
  options: LOCALE_OPTIONS,
};

const WebI18nContext = createContext<WebI18nContextValue>(DEFAULT_CONTEXT);

export function detectInitialBrowserLocale(): SupportedLocale {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    const matchedSaved = matchSupportedLocale(saved);
    if (matchedSaved) return matchedSaved;
  } catch {
    // Storage unavailable (e.g. private browsing restrictions).
  }
  if (typeof navigator !== "undefined") {
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];
    for (const candidate of candidates) {
      const matched = matchSupportedLocale(candidate);
      if (matched) return matched;
    }
  }
  return "en";
}

function persistLocalePreference(locale: SupportedLocale): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors.
    }
  }
  if (typeof document !== "undefined") {
    try {
      document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      // Ignore cookie errors.
    }
  }
}

export function WebI18nProvider({
  initialLocale,
  children,
}: {
  initialLocale?: string | null;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<SupportedLocale>(() =>
    initialLocale ? resolveLocale(initialLocale) : detectInitialBrowserLocale(),
  );

  const setLocale = useCallback((next: SupportedLocale) => {
    const resolved = resolveLocale(next);
    setLocaleState(resolved);
    persistLocalePreference(resolved);
  }, []);

  const t = useMemo(() => createWebTranslator(locale), [locale]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = locale;
    document.title = t("app.documentTitle");
  }, [locale, t]);

  const value = useMemo<WebI18nContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      options: LOCALE_OPTIONS,
    }),
    [locale, setLocale, t],
  );

  return <WebI18nContext.Provider value={value}>{children}</WebI18nContext.Provider>;
}

export function useWebI18n(): WebI18nContextValue {
  return useContext(WebI18nContext);
}
