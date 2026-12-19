// Localized UI string lookup for @quietwinners/web.

import { formatMessage, type MessageValues } from "@quietwinners/renderer";
import {
  LOCALE_OPTIONS,
  matchSupportedLocale,
  resolveLocale,
  SUPPORTED_LOCALES,
  type LocaleOption,
  type SupportedLocale,
} from "@quietwinners/renderer/locales";

import { EN_WEB_MESSAGES, type WebMessageKey } from "./en.js";
import { ES_WEB_MESSAGES } from "./es.js";
import { JA_WEB_MESSAGES } from "./ja.js";
import { KO_WEB_MESSAGES } from "./ko.js";
import { PT_BR_WEB_MESSAGES } from "./pt-BR.js";
import { ZH_HANS_WEB_MESSAGES } from "./zh-Hans.js";
import { ZH_HANT_WEB_MESSAGES } from "./zh-Hant.js";

export {
  LOCALE_OPTIONS,
  matchSupportedLocale,
  resolveLocale,
  SUPPORTED_LOCALES,
  type LocaleOption,
  type SupportedLocale,
  type WebMessageKey,
};

export const WEB_LOCALES: Readonly<Record<SupportedLocale, Readonly<Record<WebMessageKey, string>>>> =
  {
    en: EN_WEB_MESSAGES,
    "zh-Hans": ZH_HANS_WEB_MESSAGES,
    "zh-Hant": ZH_HANT_WEB_MESSAGES,
    ja: JA_WEB_MESSAGES,
    ko: KO_WEB_MESSAGES,
    es: ES_WEB_MESSAGES,
    "pt-BR": PT_BR_WEB_MESSAGES,
  };

export function getWebMessages(locale?: string | null): Readonly<Record<WebMessageKey, string>> {
  const resolved = resolveLocale(locale);
  return WEB_LOCALES[resolved] ?? EN_WEB_MESSAGES;
}

export function createWebTranslator(
  locale?: string | null,
): (key: WebMessageKey, values?: MessageValues) => string {
  const dict = getWebMessages(locale);
  return (key: WebMessageKey, values?: MessageValues) =>
    formatMessage(dict[key] ?? EN_WEB_MESSAGES[key] ?? key, values);
}
