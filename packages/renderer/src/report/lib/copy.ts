// Messages of the report page. Dictionaries are registered per language: a server registers all of
// them (see allLocales.ts), a browser loads the one it needs before rendering. Hosts can register
// messages of their own next to them and read both through the same functions.

import type { ReportMessage } from "../../locales/en-report.js";
import type { Lang } from "./langs.js";
import { createCopyRegistry, createMessageLoader } from "./messages.js";

export type { ReportMessage };

const copy = createCopyRegistry<ReportMessage>("report");

/** `reportText(locale)("Sources")`: one function per language, safe to use as an effect dependency. */
export const reportText = copy.text;
/** Same lookup for messages with nodes inside: returns the pieces in the language's word order. */
export const reportParts = copy.parts;
/** Adds messages of one language to the ones already registered. */
export const addReportMessages = copy.add;
/** Whether a key exists, for terms taken from open-ended data. */
export const isReportMessage = copy.has;

async function dictionary(lang: Lang): Promise<Readonly<Record<ReportMessage, string>>> {
  switch (lang) {
    case "zh-Hans":
      return (await import("../../locales/zh-Hans-report.js")).default;
    case "zh-Hant":
      return (await import("../../locales/zh-Hant-report.js")).default;
    case "ja":
      return (await import("../../locales/ja-report.js")).default;
    case "ko":
      return (await import("../../locales/ko-report.js")).default;
    case "es":
      return (await import("../../locales/es-report.js")).default;
    case "pt-BR":
      return (await import("../../locales/pt-BR-report.js")).default;
    default:
      return (await import("../../locales/en-report.js")).default;
  }
}

/** Loads the messages of one language in the browser; call it before rendering in that language. */
export const loadReportMessages = createMessageLoader(copy, dictionary);
