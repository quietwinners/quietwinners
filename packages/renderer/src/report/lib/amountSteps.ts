import type { Lang } from "./langs.js";

/**
 * Where an amount switches to a larger unit, largest first: every three digits in most languages,
 * every four in East Asian ones. The steps follow the compact notation of CLDR.
 */
export const AMOUNT_STEPS: Readonly<Record<Lang, readonly number[]>> = {
  en: [1_000_000_000_000, 1_000_000_000, 1_000_000, 1_000],
  "zh-Hans": [1_000_000_000_000, 100_000_000, 10_000],
  "zh-Hant": [1_000_000_000_000, 100_000_000, 10_000],
  ja: [1_000_000_000_000, 100_000_000, 10_000],
  ko: [1_000_000_000_000, 100_000_000, 10_000, 1_000],
  es: [1_000_000_000_000, 1_000_000, 1_000],
  "pt-BR": [1_000_000_000_000, 1_000_000_000, 1_000_000, 1_000],
};
