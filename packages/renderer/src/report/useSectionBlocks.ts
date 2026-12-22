import { reportText } from "./lib/copy.js";
import {
  layoutSection,
  linkTitle,
  type SectionBlock,
  sectionFigureIds,
  SERIES_LABEL_KEYS,
} from "./model.js";
import { useReport } from "./ReportContext.js";
import type { ChapterKey, Section } from "./types.js";
import { pageCopy } from "./vocab.js";

/**
 * Splits a section's text at its figure pointers into blocks of text and figures (layoutSection). A
 * pointer inside the text becomes a small "Fig. N" link with the figure's title as its tooltip, and
 * with the chapter's name when the figure is in another one. Pointers to figures that are not in
 * the index are dropped.
 */
export function useSectionBlocks(chapter: ChapterKey, section: Section): SectionBlock[] {
  const { report, figures, hrefFor, locale } = useReport();
  const t = reportText(locale);
  return layoutSection(section, sectionFigureIds(report, chapter, section), (id, where) => {
    const location = figures.get(id);
    if (!location) return "";
    const tip = linkTitle(location.title);
    const label = t(SERIES_LABEL_KEYS[location.series], { no: location.no });
    if (where === "below" || location.chapter === chapter) return `[${label}](#fig-${id} ${tip})`;
    const { name } = pageCopy(report, location.chapter, locale);
    return `[${label} · ${name}](${hrefFor(location.chapter, `fig-${id}`)} ${tip})`;
  });
}
