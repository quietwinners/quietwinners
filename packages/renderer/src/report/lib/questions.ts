// Names of research questions for readers. The registry words them for the agents that answer them.

import type { ReportMessage } from "../../locales/en-report.js";
import { isReportMessage, reportText } from "./copy.js";
import type { FormatLocale } from "./format.js";

/** Questions whose answers go by a name of their own on the page. */
const NAMED: Readonly<Record<string, ReportMessage>> = {
  "traction.time": "Time to traction",
  "top_dependency.fact": "Biggest dependency",
  "build_time.estimate": "Time to build",
  "origin.launch": "keyNumber.launch",
  "team.funding": "keyNumber.funding",
  "scores.demand": "score.demand_validation.name",
  "scores.growth": "score.growth_validation.name",
  "scores.entry": "score.entry_room.name",
  "scores.playbook": "score.playbook_learnability.name",
  "scores.build": "score.build_ease.name",
};

/** Name of a question by its id, or null when it has none. */
export function questionTitle(question: string, locale: FormatLocale): string | null {
  const key = Object.hasOwn(NAMED, question) ? NAMED[question] : `question.${question}`;
  return key && isReportMessage(key) ? reportText(locale)(key) : null;
}
