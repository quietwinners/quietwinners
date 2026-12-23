// Languages a report can be written in. Data uses `code` (BCP 47), the interface uses `ui_locale`;
// this table is the only place the two are mapped. The first entry is the default language; the
// order matches SUPPORTED_LOCALES in ../../locales/index.ts.

export const REPORT_LANGUAGES = [
  { code: "en", ui_locale: "en" },
  { code: "es", ui_locale: "es" },
  { code: "pt-BR", ui_locale: "pt-BR" },
  { code: "ja", ui_locale: "ja" },
  { code: "ko", ui_locale: "ko" },
  { code: "zh-Hans", ui_locale: "zh-CN" },
  { code: "zh-Hant", ui_locale: "zh-TW" },
] as const;

export type Lang = (typeof REPORT_LANGUAGES)[number]["code"];
export type UiLocale = (typeof REPORT_LANGUAGES)[number]["ui_locale"];

export const DEFAULT_LANG: Lang = REPORT_LANGUAGES[0].code;

export function isLang(value: unknown): value is Lang {
  return REPORT_LANGUAGES.some((language) => language.code === value);
}

/** Interface locale of a language, or the default one when the code is unknown. */
export function uiLocaleOf(lang: string): UiLocale {
  return (REPORT_LANGUAGES.find((language) => language.code === lang) ?? REPORT_LANGUAGES[0])
    .ui_locale;
}

/** Language of an interface locale, or the default one when the locale is unknown. */
export function langOfUiLocale(locale: string): Lang {
  return (REPORT_LANGUAGES.find((language) => language.ui_locale === locale) ?? REPORT_LANGUAGES[0])
    .code;
}

/** Narrows any string to a known interface locale, or the default one. */
export function asUiLocale(locale: string): UiLocale {
  return (REPORT_LANGUAGES.find((language) => language.ui_locale === locale) ?? REPORT_LANGUAGES[0])
    .ui_locale;
}
