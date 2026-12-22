
import {
  type FactMarkStatus,
  footLine,
  FOOTNOTE_MARKS,
  type FootnoteLayout,
  WORD_JOINER,
} from "./coverModel.js";
import { factMarkLabel } from "./factModel.js";
import type { FigureStatus, RevenueStatus } from "./types.js";
import { FOOTNOTE_COPY, type ReportLocale, STATUS_COPY } from "./vocab.js";

const STATUS_GLYPHS: Record<RevenueStatus, string> = {
  verified: "✓",
  self_reported: "◐",
  estimated: "≈",
  not_found: "∅",
  not_monetized: "∅",
};

/**
 * How well a fact is established, as a sign and a word, so that it does not rely on color alone.
 * `compact` draws only the sign and leaves the word to screen readers.
 */
export function StatusMark({
  status,
  locale,
  compact = false,
}: {
  status: RevenueStatus;
  locale: ReportLocale;
  compact?: boolean;
}) {
  const label = STATUS_COPY[status].label[locale];
  return (
    <span className="rq-status" data-status={status} data-compact={compact || undefined}>
      <span className="rq-status-glyph" aria-hidden="true">
        {STATUS_GLYPHS[status]}
      </span>
      {compact ? <span className="sr-only">{label}</span> : label}
    </span>
  );
}

type FigureFootnote = FootnoteLayout<FigureStatus>;

/**
 * Footnote mark after the name of an item in a figure; screen readers say the status instead. The
 * word joiner keeps it from starting a line on its own. Verified items have none, nor do items of a
 * figure whose footnote covers them all.
 */
export function FootMark({
  layout,
  status,
  locale,
}: {
  layout: FigureFootnote;
  status: FigureStatus;
  locale: ReportLocale;
}) {
  const mark = layout.marks.get(status);
  if (!mark) return null;
  return (
    <span className="rq-foot-mark">
      {WORD_JOINER}
      <span aria-hidden="true">{mark}</span>
      <span className="sr-only">{STATUS_COPY[status].label[locale]}</span>
    </span>
  );
}

/**
 * Footnote of a figure. `text` is the line below it; `titleMark` goes after the title when the note
 * holds for the whole figure. Neither is set when everything is verified.
 */
export interface FigureFoot {
  titleMark?: string;
  text?: string;
}

/** Footnote for a whole figure: the same mark after the title and in front of the line below. */
export function wholeFoot(text: string): FigureFoot {
  return { titleMark: FOOTNOTE_MARKS[0], text: `${FOOTNOTE_MARKS[0]} ${text}` };
}

/** Footnote of a figure: one for all of it, or one line that explains the marks of its items. */
export function figureFoot(layout: FigureFootnote, locale: ReportLocale): FigureFoot {
  if (layout.whole && layout.whole !== "verified")
    return wholeFoot(FOOTNOTE_COPY[layout.whole].whole[locale]);
  const text = footLine(
    [...layout.marks].flatMap(([status, mark]) =>
      status === "verified" ? [] : [{ mark, text: FOOTNOTE_COPY[status].item[locale] }],
    ),
    locale,
  );
  return text ? { text } : {};
}

/** Like FootMark, after a value of the key facts, which can also be inferred. */
export function FactMark({
  layout,
  status,
  locale,
}: {
  layout: FootnoteLayout<FactMarkStatus>;
  status: FactMarkStatus;
  locale: ReportLocale;
}) {
  const mark = layout.marks.get(status);
  const label = factMarkLabel(status, locale);
  if (!mark || !label) return null;
  return (
    <span className="rq-foot-mark">
      {WORD_JOINER}
      <span aria-hidden="true">{mark}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
