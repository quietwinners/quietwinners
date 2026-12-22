// ICU message catalogs: placeholders, plurals, and selects written per language. Numbers and dates
// are formatted by format.ts first and passed in as strings; plural selection takes the raw number.

import { IntlMessageFormat } from "intl-messageformat";

import { type FormatLocale, langOf, pinned } from "./format.js";
import { DEFAULT_LANG, type Lang } from "./langs.js";

export type MessageValue = string | number;

export interface Copy<K extends string> {
  /**
   * Message function of a language: `t("Sources")`, `t("{count} sources", { count })`. Each language
   * always returns the same function, so it can be an effect or memo dependency.
   */
  text: (
    locale: FormatLocale,
  ) => (key: K, values?: Readonly<Record<string, MessageValue>>) => string;
  /**
   * For messages with nodes inside (a bold number, a link): text and nodes in the language's word
   * order, for the caller to render one by one.
   */
  parts: <T>(
    locale: FormatLocale,
  ) => (key: K, values: Readonly<Record<string, MessageValue | T>>) => (string | T)[];
}

export interface CopyRegistry<K extends string> extends Copy<K> {
  /** Adds messages to a language; a key that is already there takes the new wording. */
  add: (lang: Lang, messages: Readonly<Record<string, string>>) => void;
  /** Whether a key exists in any registered language. */
  has: (key: string) => key is K;
  isLoaded: (locale: FormatLocale) => boolean;
}

type Text = (key: string, values?: Readonly<Record<string, MessageValue>>) => string;
type Parts = (key: string, values: Readonly<Record<string, unknown>>) => unknown[];

/**
 * Catalogs that are filled in while the program runs. A message missing from a language falls back
 * to the default language, then to its key.
 */
export function createCopyRegistry<K extends string>(domain: string): CopyRegistry<K> {
  const catalogs = new Map<Lang, Map<string, string>>();
  const compiled = new Map<string, IntlMessageFormat>();
  const texts = new Map<Lang, Text>();
  const partsOf = new Map<Lang, Parts>();

  const compile = (lang: Lang, key: string): IntlMessageFormat => {
    const id = `${lang}|${key}`;
    let format = compiled.get(id);
    if (!format) {
      const message = catalogs.get(lang)?.get(key) ?? catalogs.get(DEFAULT_LANG)?.get(key) ?? key;
      // ignoreTag: angle brackets in a message are plain characters, not rich text.
      format = new IntlMessageFormat(message, lang, undefined, { ignoreTag: true });
      compiled.set(id, format);
    }
    return format;
  };

  return {
    add: (lang, messages) => {
      let catalog = catalogs.get(lang);
      if (!catalog) catalogs.set(lang, (catalog = new Map()));
      for (const [key, message] of Object.entries(messages)) catalog.set(key, message);
      // Formats compiled before this may have used a fallback.
      compiled.clear();
    },
    has: (key): key is K => [...catalogs.values()].some((catalog) => catalog.has(key)),
    isLoaded: (locale) => catalogs.has(langOf(locale)),
    text: (locale) => {
      const lang = langOf(locale);
      let text = texts.get(lang);
      if (!text) {
        text = (key, values) => {
          const run = () => String(compile(lang, key).format(values));
          // Messages with numbers go through Intl, so the browser reuses what the server wrote.
          return values && Object.values(values).some((value) => typeof value === "number")
            ? pinned(`m|${domain}|${lang}|${key}|${JSON.stringify(values)}`, run)
            : run();
        };
        texts.set(lang, text);
      }
      return text;
    },
    parts: <T>(locale: FormatLocale) => {
      const lang = langOf(locale);
      let parts = partsOf.get(lang);
      if (!parts) {
        parts = (key, values) => {
          const result = compile(lang, key).format<unknown>(values as Record<string, unknown>);
          return Array.isArray(result) ? result : [result];
        };
        partsOf.set(lang, parts);
      }
      return parts as (
        key: K,
        values: Readonly<Record<string, MessageValue | T>>,
      ) => (string | T)[];
    },
  };
}

/**
 * Loads languages into a registry on demand. Calls made while a language is loading share the
 * request, later ones return at once, and a request that failed can be made again.
 */
export function createMessageLoader(
  registry: Pick<CopyRegistry<string>, "add">,
  load: (lang: Lang) => Promise<Readonly<Record<string, string>>>,
): (locale: FormatLocale) => Promise<void> {
  const loading = new Map<Lang, Promise<void>>();
  return (locale) => {
    const lang = langOf(locale);
    let pending = loading.get(lang);
    if (!pending) {
      pending = load(lang).then(
        (messages) => registry.add(lang, messages),
        (error: unknown) => {
          loading.delete(lang);
          throw error;
        },
      );
      loading.set(lang, pending);
    }
    return pending;
  };
}
