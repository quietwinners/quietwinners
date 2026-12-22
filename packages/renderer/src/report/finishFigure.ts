// Finishes the figures of a draft: with the values it cites filled in, each figure becomes what the
// report page draws. A dry run and a save both go through here, so a figure that saves also draws.

import type { DraftFigure, DraftProblem, ResolvedFigure } from "@quietwinners/core";

import { media, screenshot } from "./finish/assets.js";
import {
  type FinishContext,
  type FinishJob,
  pathOf,
  refuse,
  type SavedMedia,
} from "./finish/job.js";
import { bars, calc, change, kpis, line, share } from "./finish/numbers.js";
import { buildPlan, contrast, probeLog, quotes, table } from "./finish/words.js";
import type { Figure } from "./types.js";

export type { FinishContext, SavedMedia };

type Kind = Exclude<DraftFigure["kind"], "data_block">;

const FINISH: Readonly<Record<Kind, (job: FinishJob) => Figure | null>> = {
  table,
  kpis,
  bars,
  line,
  share,
  change,
  calc,
  quotes,
  bull_bear: contrast,
  probe_log: probeLog,
  build_plan: buildPlan,
  screenshot,
  media,
};

/** Kinds whose values all sit in cells, so that a list in `refs` has nowhere to go. */
const CELLS_ONLY: ReadonlySet<string> = new Set<Kind>(["change", "calc", "bull_bear", "build_plan"]);

/**
 * Finishes the figure at `index` of a draft, whose references are resolved already. When there is no
 * figure, `problems` say why, each pointing at the part of the draft to change. Data blocks draw
 * collected data instead and have no finished figure.
 */
export function finishFigure(
  figure: ResolvedFigure,
  index: number,
  context: FinishContext,
): { figure: Figure | null; problems: DraftProblem[] } {
  const { kind, id, title } = figure;
  const { figureNo } = context;
  const problems: DraftProblem[] = [];
  if (kind === "data_block") return { figure: null, problems };
  const job: FinishJob = {
    figure,
    index,
    base: { ...(figureNo ? { figure_no: figureNo } : {}), fig_id: id, title },
    context,
    problems,
  };
  if (figure.refs?.length && CELLS_ONLY.has(kind))
    refuse(
      job,
      "FIGURE_CONTRACT",
      pathOf(job, "refs"),
      `refs don't expand into a ${kind}; put each value in a row's cell`,
    );
  return { figure: problems.length ? null : FINISH[kind](job), problems };
}
