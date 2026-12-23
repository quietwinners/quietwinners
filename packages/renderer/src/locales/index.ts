// Opt-in localized UI message dictionaries for @quietwinners/renderer.
// Exported via "@quietwinners/renderer/locales" so consumers that supply their own
// message bundle do not bundle extra locales.

import { DEFAULT_MESSAGES } from "../messages.js";
import { ES_LOCALE_LABEL, ES_MESSAGES } from "./es.js";
import { JA_LOCALE_LABEL, JA_MESSAGES } from "./ja.js";
import { KO_LOCALE_LABEL, KO_MESSAGES } from "./ko.js";
import { PT_BR_LOCALE_LABEL, PT_BR_MESSAGES } from "./pt-BR.js";
import { ZH_HANS_LOCALE_LABEL, ZH_HANS_MESSAGES } from "./zh-Hans.js";
import { ZH_HANT_LOCALE_LABEL, ZH_HANT_MESSAGES } from "./zh-Hant.js";

export type SupportedLocale = "en" | "zh-Hans" | "zh-Hant" | "ja" | "ko" | "es" | "pt-BR";

export interface LocaleOption {
  readonly code: SupportedLocale;
  readonly label: string;
}

/**
 * Menus list languages in this order: the default first, then Latin-script languages by the
 * alphabetical order of their own names, then the rest with both Chinese scripts together.
 */
export const SUPPORTED_LOCALES: readonly SupportedLocale[] = [
  "en",
  "es",
  "pt-BR",
  "ja",
  "ko",
  "zh-Hans",
  "zh-Hant",
];

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { code: "en", label: "English" },
  { code: "es", label: ES_LOCALE_LABEL },
  { code: "pt-BR", label: PT_BR_LOCALE_LABEL },
  { code: "ja", label: JA_LOCALE_LABEL },
  { code: "ko", label: KO_LOCALE_LABEL },
  { code: "zh-Hans", label: ZH_HANS_LOCALE_LABEL },
  { code: "zh-Hant", label: ZH_HANT_LOCALE_LABEL },
];

export const RENDERER_LOCALES: Readonly<Record<SupportedLocale, Readonly<Record<string, string>>>> = {
  en: DEFAULT_MESSAGES,
  "zh-Hans": ZH_HANS_MESSAGES,
  "zh-Hant": ZH_HANT_MESSAGES,
  ja: JA_MESSAGES,
  ko: KO_MESSAGES,
  es: ES_MESSAGES,
  "pt-BR": PT_BR_MESSAGES,
};

const TRADITIONAL_CHINESE_SUBTAGS = new Set(["hant", "tw", "hk", "mo"]);

/**
 * Resolves a BCP 47 language tag to a supported locale code, or null when unsupported.
 */
export function matchSupportedLocale(raw?: string | null): SupportedLocale | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/_/g, "-").toLowerCase();
  if (!cleaned) return null;
  const parts = cleaned.split("-").filter(Boolean);
  const primary = parts[0] ?? "";
  if (primary === "en") return "en";
  if (primary === "zh") {
    for (let i = 1; i < parts.length; i += 1) {
      if (TRADITIONAL_CHINESE_SUBTAGS.has(parts[i]!)) return "zh-Hant";
      if (parts[i] === "hans") return "zh-Hans";
    }
    return "zh-Hans";
  }
  if (primary === "ja") return "ja";
  if (primary === "ko") return "ko";
  if (primary === "es") return "es";
  if (primary === "pt") return "pt-BR";
  return null;
}

/**
 * Resolves a BCP 47 tag to a supported locale, falling back to "en" without throwing.
 */
export function resolveLocale(raw?: string | null): SupportedLocale {
  return matchSupportedLocale(raw) ?? "en";
}

/**
 * Picks the highest-priority supported locale from an HTTP Accept-Language header.
 */
export function resolveLocaleFromAcceptLanguage(header?: string | null): SupportedLocale {
  if (!header || typeof header !== "string") return "en";
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [rawTag = "", ...params] = part.split(";");
      let q = 1;
      for (const p of params) {
        const m = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(p);
        if (m) {
          const parsed = Number(m[1]);
          if (Number.isFinite(parsed)) q = parsed;
        }
      }
      return { tag: rawTag.trim(), q, index };
    })
    .filter((entry) => entry.tag && entry.q > 0)
    .sort((a, b) => (b.q !== a.q ? b.q - a.q : a.index - b.index));

  for (const entry of ranked) {
    const matched = matchSupportedLocale(entry.tag);
    if (matched) return matched;
  }
  return "en";
}

/**
 * Returns the UI message dictionary for any BCP 47 tag, falling back cleanly to English.
 */
export function getLocaleMessages(locale?: string | null): Record<string, string> {
  const resolved = resolveLocale(locale);
  if (resolved === "en") return { ...DEFAULT_MESSAGES };
  return { ...DEFAULT_MESSAGES, ...RENDERER_LOCALES[resolved] };
}
