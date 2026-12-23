import { createContext, type ReactNode, useContext, useMemo } from "react";

import { figureIndex, type FigureLocation, TRAFFIC_BLOCK_ID } from "./coverModel.js";
import { reportText } from "./lib/copy.js";
import { siteHost as shownSiteHost } from "./lib/site.js";
import { type CoverVisitsTrend, coverVisitsTrend } from "./lib/visitsTrend.js";
import type { Ledger } from "./model.js";
import type { ChapterKey, ReportDocument, ReportEvidence, ReportRevision, Source } from "./types.js";
import type { ReportLocale, ReportPageKey } from "./vocab.js";

export type { ReportEvidence } from "./types.js";

/** Turns a media path stored in a report into a URL. An empty string leaves the media out. */
export type MediaUrlResolver = (path: string) => string;

/** Small visits line next to the monthly visits; `chapter` holds the full chart it links to. */
export type VisitsTrend = CoverVisitsTrend & { chapter: ChapterKey | null };

/**
 * What the reader can see.
 * - `full`: everything.
 * - `pending`: access or text is still on its way, so a skeleton is shown rather than a lock.
 *   `onRetry` is set once loading has failed; `entitled` means access is confirmed and only the text
 *   of this page is missing, which keeps the outline in the rail open while paging.
 * - `locked`: the overview, and the question and score of each chapter. The host fills the place of
 *   the text through `ReportSlots`.
 */
export type ReportAccess =
  | { state: "full" }
  | { state: "pending"; onRetry?: () => void; entitled?: boolean }
  | { state: "locked" };

/** Host content placed inside the report. */
export interface ReportSlots {
  /**
   * In place of every page while the report is locked, heads included. Without it a locked report
   * shows its free part, and the slots below fill the gaps.
   */
  lockedPage?: ReactNode;
  /** After the overview text. */
  overviewEnd?: ReactNode;
  /** In place of the link to the first chapter while the report is locked. */
  lockedOverview?: ReactNode;
  /** In place of a locked chapter's text or of the locked source list. */
  lockedBody?: (page: ChapterKey | "appendix", no: number) => ReactNode;
  /** In the closing panel, between the starter prompt and the link to the sources. */
  endingLink?: ReactNode;
}

/** Things readers do on the page that a host may want to count. */
export type ReportAction =
  | "visit_site"
  | "prompt_copy"
  | "prompt_download"
  | "ending_prompt_copy"
  | "ending_prompt_view"
  | "ending_sources";

interface ReportContextValue {
  report: ReportDocument;
  /** Host name that is shown and opened: the `www.` one for sites that only open there. */
  siteHost: string;
  /** Language of the interface text. */
  locale: ReportLocale;
  page: ReportPageKey;
  access: ReportAccess;
  /** Kind of site, written under its name. Teardowns a reader's agent saved say so instead. */
  categoryLabel: string | null;
  /** Chip under the site name, such as a mark for samples. */
  badge: ReactNode;
  slots: ReportSlots;
  onAction: (action: ReportAction) => void;
  mediaUrl: MediaUrlResolver;
  /** Media taken down after publication: a placeholder is drawn and the file is not requested. */
  mediaRemoved: (path: string) => boolean;
  /** Revision notes, newest first, listed at the end of the appendix. */
  revisions: readonly ReportRevision[];
  /** Address of a page of this report; `hash` is an anchor on that page. */
  hrefFor: (page: ReportPageKey, hash?: string) => string;
  /** Original text behind a source, by its `evidence_ref`; undefined while it is not available. */
  evidence: (evidenceRef: string) => ReportEvidence | undefined;
  /** Called when a source is opened before its original text has arrived. */
  loadEvidence: (evidenceRef: string) => void;
  /** Source id to number. Sources on the same page share one; sources without one are not shown. */
  numbers: ReadonlyMap<string, number>;
  /** Source id to page title. */
  titles: ReadonlyMap<string, string>;
  /** Number of numbered sources in the whole report. */
  ledgerTotal: number;
  sources: Map<string, Source>;
  /** Sources by number, that is, all of the report that are on the same page. */
  pages: ReadonlyMap<number, readonly Source[]>;
  figures: ReadonlyMap<string, FigureLocation>;
  visitsTrend: VisitsTrend | null;
  /** Research date: splits timeline tables into before and after, and decides when a year is shown. */
  runDate: string;
  domain: string;
  /**
   * The page is read without scripts, as a file or on paper: nothing is folded away or waits for a
   * click, and source numbers link to the source list.
   */
  flat: boolean;
}

const ReportContext = createContext<ReportContextValue | null>(null);

const NO_SLOTS: ReportSlots = {};
const ignore = () => {};

export function ReportProvider({
  report,
  locale,
  page,
  access,
  categoryLabel,
  badge = null,
  slots = NO_SLOTS,
  onAction = ignore,
  mediaUrl,
  mediaRemoved,
  revisions,
  hrefFor,
  evidence,
  loadEvidence,
  ledger,
  figures,
  visitsTrend,
  openHost = null,
  flat = false,
  children,
}: Pick<
  ReportContextValue,
  | "report"
  | "locale"
  | "page"
  | "access"
  | "mediaUrl"
  | "mediaRemoved"
  | "revisions"
  | "hrefFor"
  | "evidence"
  | "loadEvidence"
> &
  Partial<Pick<ReportContextValue, "categoryLabel" | "badge" | "slots" | "onAction" | "flat">> & {
    /** Host name the site opens at, when it is known to differ from the domain. */
    openHost?: string | null;
    ledger: Ledger;
    /** Position of every figure; worked out from the report when it holds all chapters. */
    figures?: ReadonlyMap<string, FigureLocation>;
    /** Worked out from the monthly visits when the report has them. */
    visitsTrend?: VisitsTrend | null;
    children: ReactNode;
  }) {
  const { numbers } = ledger;
  const pages = useMemo(() => {
    const byNumber = new Map<number, Source[]>();
    for (const source of report.sources) {
      const no = numbers.get(source.id);
      if (no !== undefined) byNumber.set(no, [...(byNumber.get(no) ?? []), source]);
    }
    return byNumber;
  }, [report, numbers]);
  const derived = useMemo(() => {
    const index = figures ?? figureIndex(report);
    const local = (): VisitsTrend | null => {
      const trend = coverVisitsTrend(
        report.stats?.traffic_trend,
        report.verdict.key_numbers.monthly_visits.as_of,
      );
      return trend ? { ...trend, chapter: index.get(TRAFFIC_BLOCK_ID)?.chapter ?? null } : null;
    };
    return {
      sources: new Map(report.sources.map((source) => [source.id, source])),
      figures: index,
      visitsTrend: visitsTrend === undefined ? local() : visitsTrend,
    };
  }, [report, figures, visitsTrend]);
  const value: ReportContextValue = {
    report,
    siteHost: shownSiteHost(report.domain, openHost),
    locale,
    page,
    access,
    categoryLabel: categoryLabel ?? (report.saved ? reportText(locale)("AI teardown") : null),
    badge,
    slots,
    onAction,
    mediaUrl,
    mediaRemoved,
    revisions,
    hrefFor,
    evidence,
    loadEvidence,
    numbers,
    titles: ledger.titles,
    pages,
    ledgerTotal: ledger.total,
    runDate: report.run_date,
    domain: report.domain,
    flat,
    ...derived,
  };
  return <ReportContext value={value}>{children}</ReportContext>;
}

export function useReport(): ReportContextValue {
  const value = useContext(ReportContext);
  if (!value) throw new Error("useReport must be used inside ReportProvider");
  return value;
}

/** What chart components read. Inside a report this is the report's own context. */
export interface ChartEnv {
  locale: ReportLocale;
  numbers: ReadonlyMap<string, number>;
  figures: ReadonlyMap<string, FigureLocation>;
  sources: ReadonlyMap<string, Source>;
  titles: ReadonlyMap<string, string>;
  mediaUrl: MediaUrlResolver;
  mediaRemoved: (path: string) => boolean;
  runDate: string | null;
  /** Search terms naming this site are set in bold. */
  domain: string;
  /** Read without scripts, see the report context. */
  flat: boolean;
}

const ChartEnvContext = createContext<ChartEnv | null>(null);
const NO_NUMBERS: ReadonlyMap<string, number> = new Map();
const NO_FIGURES: ReadonlyMap<string, FigureLocation> = new Map();
const NO_SOURCES: ReadonlyMap<string, Source> = new Map();
const NO_TITLES: ReadonlyMap<string, string> = new Map();
const NO_MEDIA: MediaUrlResolver = () => "";
const NOTHING_REMOVED = () => false;

/**
 * Lets pages other than a report use its charts. Without numbers and figures, charts carry no
 * citations and no figure numbers; without `mediaUrl`, screenshots and avatars are left out.
 */
export function ChartEnvProvider({
  locale,
  numbers = NO_NUMBERS,
  figures = NO_FIGURES,
  sources = NO_SOURCES,
  titles = NO_TITLES,
  mediaUrl = NO_MEDIA,
  runDate = null,
  domain = "",
  children,
}: Partial<
  Pick<ChartEnv, "numbers" | "figures" | "sources" | "titles" | "mediaUrl" | "runDate" | "domain">
> & {
  locale: ReportLocale;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({
      locale,
      numbers,
      figures,
      sources,
      titles,
      mediaUrl,
      mediaRemoved: NOTHING_REMOVED,
      runDate,
      domain,
      flat: false,
    }),
    [locale, numbers, figures, sources, titles, mediaUrl, runDate, domain],
  );
  return <ChartEnvContext value={value}>{children}</ChartEnvContext>;
}

export function useChartEnv(): ChartEnv {
  const report = useContext(ReportContext);
  const env = useContext(ChartEnvContext);
  if (report) return report;
  if (env) return env;
  throw new Error("charts must be used inside ReportProvider or ChartEnvProvider");
}
