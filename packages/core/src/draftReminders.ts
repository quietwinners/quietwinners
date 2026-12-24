// Reminders on how a draft reads. A program can count words and match ids; whether a paragraph explains
// anything is for the writer to judge. So each reminder only says where to look again, and none stops a
// save.
import {
  type Draft,
  type DraftProblem,
  figurePointers,
  isFigureOnly,
  type LengthEntry,
} from "./draft.js";
import { isUploadedEvidence } from "./upload/index.js";

/** Below this share of its target, a chapter has probably left something out. */
const SHORT_SHARE = 0.5;

const CAPTION_LIMIT = 80;

const ONLY_A_REMINDER = "This is only a reminder: the report can be saved either way.";

/** A screenshot the user's agent sent while testing the site. */
export interface SentScreenshot {
  /** Its evidence ID. */
  no: string;
  caption: string;
}

/** The screenshots sent for a plan, out of the evidence of its site. */
export function sentScreenshots(
  evidence: Iterable<{ no: string; line: Readonly<Record<string, unknown>> }>,
  planId: string,
): SentScreenshot[] {
  return [...evidence]
    .filter(({ line }) => isUploadedEvidence(line, planId))
    .map(({ no, line }) => ({ no, caption: typeof line.title === "string" ? line.title : "" }))
    .sort((a, b) => Number(a.no.slice(1)) - Number(b.no.slice(1)));
}

export interface ReminderInput {
  /** What the length check counted. */
  lengths: readonly LengthEntry[];
  screenshots: readonly SentScreenshot[];
  /** Whether the draft is complete and has no errors left. */
  ready: boolean;
}

/**
 * At most one reminder of each kind, naming every chapter, figure or screenshot it is about. The ones
 * on prose wait until nothing else is wrong with the draft, so a writer who adds chapters one by one is
 * not told the same thing each time. Unused screenshots also come up while only figures are checked,
 * when adding one is easiest.
 */
export function draftReminders(
  draft: Pick<Draft, "one_pager" | "chapters" | "figures">,
  { lengths, screenshots, ready }: ReminderInput,
): DraftProblem[] {
  const chapters = draft.chapters ?? [];
  const onlyFigures = !!draft.figures?.length && !draft.one_pager && !chapters.length;
  if (!(ready && chapters.length) && !onlyFigures) return [];
  return [
    ...shortChapters(chapters, lengths),
    ...unlinkedFigures(chapters),
    ...unusedScreenshots(draft.figures ?? [], screenshots),
  ];
}

function shortChapters(
  chapters: NonNullable<Draft["chapters"]>,
  lengths: readonly LengthEntry[],
): DraftProblem[] {
  const counted = new Map(lengths.map((entry) => [entry.path, entry]));
  const short = chapters.flatMap(({ key }, i) => {
    const entry = counted.get(`chapters[${i}]`);
    return entry?.soft_limit && entry.count < entry.soft_limit * SHORT_SHARE
      ? [`\`${key}\` (${entry.count} of ${entry.soft_limit} ${entry.unit})`]
      : [];
  });
  if (!short.length) return [];
  return [
    {
      code: "CHAPTER_SHORT",
      path: "chapters",
      problem: `under half of the target length: ${short.join(", ")}. Look for a research item of the chapter left unanswered, a finding not used yet, or a fact without its explanation. When the research holds no more, leave the chapter short and say so when you report back. ${ONLY_A_REMINDER}`,
    },
  ];
}

/**
 * Figures that no paragraph before them in their section points to. The page draws a figure right after
 * the first paragraph that does.
 */
function unlinkedFigures(chapters: NonNullable<Draft["chapters"]>): DraftProblem[] {
  const unlinked = chapters.flatMap(({ key, sections }) => {
    const ids = sections.flatMap(({ body }) => {
      const linked = new Set<string>();
      return body.split(/\n\s*\n/).flatMap((paragraph) => {
        const pointers = figurePointers(paragraph);
        if (isFigureOnly(paragraph)) return pointers.filter((id) => !linked.has(id));
        for (const id of pointers) linked.add(id);
        return [];
      });
    });
    return ids.length ? [`${ids.map((id) => `\`${id}\``).join(", ")} in \`${key}\``] : [];
  });
  if (!unlinked.length) return [];
  return [
    {
      code: "FIGURE_NOT_LINKED",
      path: "chapters",
      problem: `the text before these figures never points to them: ${unlinked.join("; ")}. In the paragraph before each one, say what it shows and link it with \`[fig:<id>]\`. ${ONLY_A_REMINDER}`,
    },
  ];
}

function unusedScreenshots(
  figures: NonNullable<Draft["figures"]>,
  screenshots: readonly SentScreenshot[],
): DraftProblem[] {
  const drawn = new Set(
    figures.flatMap(({ kind, refs }) => (kind === "screenshot" || kind === "media" ? (refs ?? []) : [])),
  );
  const unused = screenshots.filter(({ no }) => !drawn.has(no));
  if (!unused.length) return [];
  const named = unused.map(({ no, caption }) => {
    const chars = [...caption];
    const short = chars.length > CAPTION_LIMIT ? `${chars.slice(0, CAPTION_LIMIT).join("").trimEnd()}\u2026` : caption;
    return short ? `${no} (${short})` : no;
  });
  return [
    {
      code: "SCREENSHOT_NOT_USED",
      path: "figures",
      problem: `screenshots from the hands-on test that no figure shows: ${named.join("; ")}. Show each in a \`screenshot\` figure beside the text about that moment, or leave it out when it adds nothing and say why when you report back. ${ONLY_A_REMINDER}`,
    },
  ];
}
