// Length limits of a teardown draft in each language.
// English sets the limits and a ratio converts them, so supporting another language takes one row here.
// Body text converts by how long the same content runs in that language. Subtitles and headings convert by
// how wide its characters are, because they have to fit the same slot on the page in every language.

export type LengthUnit = "words" | "chars";

export interface LengthLimits {
  /** What the one-pager and chapter bodies are counted in: words split on whitespace, or characters. */
  unit: LengthUnit;
  /** The headline and the five fields of the one-pager together. */
  onePager: number;
  /** Characters in a chapter subtitle, whatever the unit. */
  subtitle: number;
  /** Characters in a section heading, whatever the unit. */
  heading: number;
  /** Target length of a chapter body, by chapter key. */
  chapters: Readonly<Record<string, number>>;
}

interface LanguageRatio {
  /** "chars" for languages written without spaces between words. */
  unit: LengthUnit;
  /** Words or characters that carry as much as one English word, averaged over professional translations. */
  perWord: number;
  /** Characters that take the width of one English character. */
  perChar: number;
}

const ENGLISH: LengthLimits = {
  unit: "words",
  onePager: 200,
  subtitle: 90,
  heading: 60,
  chapters: { overview: 900, demand: 975, growth: 1040, entry: 975, playbook: 1690, build: 2400 },
};

/** Chinese has limits of its own instead of a ratio. */
const CHINESE: LengthLimits = {
  unit: "chars",
  onePager: 400,
  subtitle: 14,
  heading: 14,
  chapters: { overview: 1400, demand: 1500, growth: 1600, entry: 1500, playbook: 2600, build: 3700 },
};

const RATIOS: Readonly<Record<string, LanguageRatio>> = {
  es: { unit: "words", perWord: 1.16, perChar: 1 },
  ja: { unit: "chars", perWord: 2.64, perChar: 0.5 },
  ko: { unit: "words", perWord: 0.73, perChar: 0.58 },
  pt: { unit: "words", perWord: 1.05, perChar: 1 },
};

const toTen = (n: number) => Math.round(n / 10) * 10;

const convert = ({ unit, perWord, perChar }: LanguageRatio): LengthLimits => ({
  unit,
  onePager: toTen(ENGLISH.onePager * perWord),
  subtitle: Math.round(ENGLISH.subtitle * perChar),
  heading: Math.round(ENGLISH.heading * perChar),
  chapters: Object.fromEntries(
    Object.entries(ENGLISH.chapters).map(([key, words]) => [key, toTen(words * perWord)]),
  ),
});

const LIMITS = new Map<string, LengthLimits>([
  ["zh", CHINESE],
  ...Object.entries(RATIOS).map(([tag, ratio]): [string, LengthLimits] => [tag, convert(ratio)]),
]);

/** Limits for a BCP 47 tag. Regional tags (pt-BR) share their language's row; languages without one use English. */
export function lengthLimits(language: string): LengthLimits {
  return LIMITS.get(language.toLowerCase().split("-")[0]!) ?? ENGLISH;
}
