// The hard limits a draft has to meet, by language. check-examples.mjs runs before the packages are built,
// so it cannot import them from packages/core/src/lengthLimits.ts; scripts/test/length-limits.test.mjs compares the two.
const ENGLISH = { unit: 'words', onePager: 200, subtitle: 90, heading: 60 };
export const HARD_LIMITS = {
  en: ENGLISH,
  es: { unit: 'words', onePager: 230, subtitle: 90, heading: 60 },
  ja: { unit: 'chars', onePager: 530, subtitle: 45, heading: 30 },
  ko: { unit: 'words', onePager: 150, subtitle: 52, heading: 35 },
  pt: { unit: 'words', onePager: 210, subtitle: 90, heading: 60 },
  zh: { unit: 'chars', onePager: 400, subtitle: 14, heading: 14 },
};
export const hardLimits = (language) => HARD_LIMITS[(language ?? 'en').toLowerCase().split('-')[0]] ?? ENGLISH;
