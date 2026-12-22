import type { Lang } from "./langs.js";

/** Titles whose width is estimated before they are laid out. */
export type TextSlot = "list_title" | "report_title" | "figure_title";

/**
 * Average character widths in ems. Characters in `wideRanges` (Han, kana, Hangul, and full-width
 * forms, as code points) take a full em; the rest take the average of the slot's typeface in that
 * language.
 */
export const TEXT_WIDTHS: {
  readonly wideEm: number;
  readonly wideRanges: readonly (readonly [number, number])[];
  readonly narrowEm: Readonly<Record<TextSlot, Readonly<Record<Lang, number>>>>;
} = {
  wideEm: 1,
  wideRanges: [
    [0x1100, 0x115f],
    [0x2e80, 0xa4cf],
    [0xac00, 0xd7a3],
    [0xf900, 0xfaff],
    [0xfe30, 0xfe4f],
    [0xff00, 0xff60],
    [0xffe0, 0xffe6],
    [0x20000, 0x3fffd],
  ],
  narrowEm: {
    list_title: {
      en: 0.484,
      "zh-Hans": 0.484,
      "zh-Hant": 0.484,
      ja: 0.484,
      ko: 0.484,
      es: 0.484,
      "pt-BR": 0.484,
    },
    report_title: {
      en: 0.427,
      "zh-Hans": 0.463,
      "zh-Hant": 0.463,
      ja: 0.463,
      ko: 0.463,
      es: 0.427,
      "pt-BR": 0.427,
    },
    figure_title: {
      en: 0.473,
      "zh-Hans": 0.487,
      "zh-Hant": 0.487,
      ja: 0.487,
      ko: 0.487,
      es: 0.473,
      "pt-BR": 0.473,
    },
  },
};
