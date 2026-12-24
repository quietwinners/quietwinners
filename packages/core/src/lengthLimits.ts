// Length limits of a teardown draft, one row per language. To support another language, add a row.
// Languages without a row use the English one. This file has no imports: scripts/check-examples.mjs loads its build.

export type LengthUnit = "words" | "chars";

export interface LengthLimits {
  /** What the one-pager and chapter bodies are counted in: words split on whitespace, or characters. */
  unit: LengthUnit;
  /** The headline, the introduction and the three paragraphs of the one-pager together. */
  onePager: number;
  /** Characters in a chapter subtitle, whatever the unit. */
  subtitle: number;
  /** Characters in a section heading, whatever the unit. */
  heading: number;
  /** Target length of a chapter body, by chapter key. */
  chapters: Readonly<Record<string, number>>;
}

/**
 * Chapter targets in English words. Every other row multiplies them by its `body` and rounds to ten. They
 * count prose only: the moves worth borrowing stand in a table, so `playbook` has less of it.
 */
const CHAPTERS = { overview: 900, demand: 975, growth: 1040, entry: 975, playbook: 1330, build: 2400 };

// onePager and body follow how long the same content runs: one English word takes about 1.15 Spanish or
// Portuguese words, 0.73 Korean words, 2.85 Japanese or 2.2 Chinese characters. Subtitles and headings follow
// the width of the characters, because the slot on the page is the same in every language; Chinese titles are kept
// shorter than that, within 14 characters.
const TABLE: Readonly<Record<string, Omit<LengthLimits, "chapters"> & { body: number }>> = {
  en: { unit: "words", onePager: 260, body: 1, subtitle: 90, heading: 60 },
  es: { unit: "words", onePager: 300, body: 1.16, subtitle: 90, heading: 60 },
  ja: { unit: "chars", onePager: 740, body: 2.85, subtitle: 45, heading: 30 },
  ko: { unit: "words", onePager: 190, body: 0.73, subtitle: 52, heading: 35 },
  pt: { unit: "words", onePager: 300, body: 1.15, subtitle: 90, heading: 60 },
  zh: { unit: "chars", onePager: 570, body: 2.2, subtitle: 14, heading: 14 },
};

const LIMITS = new Map<string, LengthLimits>(
  Object.entries(TABLE).map(([language, { body, ...limits }]) => [
    language,
    {
      ...limits,
      chapters: Object.fromEntries(
        Object.entries(CHAPTERS).map(([key, words]) => [
          key,
          body === 1 ? words : Math.round((words * body) / 10) * 10,
        ]),
      ),
    },
  ]),
);

/** The languages that have a row of their own, as primary BCP 47 subtags. */
export const LENGTH_LANGUAGES: readonly string[] = [...LIMITS.keys()];

/** Limits for a BCP 47 tag. Regional tags (pt-BR) share their language's row. */
export function lengthLimits(language: string): LengthLimits {
  return LIMITS.get(language.toLowerCase().split("-")[0]!) ?? LIMITS.get("en")!;
}
