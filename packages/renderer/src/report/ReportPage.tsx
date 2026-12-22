import { type ReactNode, useCallback, useMemo } from "react";

import { Appendix } from "./Appendix.js";
import { ChapterPage } from "./ChapterPage.js";
import { Cover } from "./Cover.js";
import { uiLocaleOf } from "./lib/langs.js";
import { coverCitations, type FigureLocation, type Ledger, mediaRemovedFrom } from "./model.js";
import {
  type MediaUrlResolver,
  type ReportAccess,
  type ReportAction,
  type ReportEvidence,
  ReportProvider,
  type ReportSlots,
  type VisitsTrend,
} from "./ReportContext.js";
import { ReportShell } from "./ReportShell.js";
import type { ReportDocument, ReportRevision } from "./types.js";
import type { ReportLocale, ReportPageKey } from "./vocab.js";

export type { Ledger } from "./model.js";
export type {
  MediaUrlResolver,
  ReportAccess,
  ReportAction,
  ReportEvidence,
  ReportSlots,
} from "./ReportContext.js";

const noop = () => {};
const NONE: readonly never[] = [];

export interface ReportPageProps {
  report: ReportDocument;
  page: ReportPageKey;
  access: ReportAccess;
  /** Source numbers, page titles, and their total for the whole report. */
  ledger: Ledger;
  evidence: (evidenceRef: string) => ReportEvidence | undefined;
  mediaUrl: MediaUrlResolver;
  hrefFor: (page: ReportPageKey, hash?: string) => string;
  /** Fetches the original text of a source that was opened before it arrived. */
  loadEvidence?: (evidenceRef: string) => void;
  /** Position of every figure, for hosts that hold one chapter at a time. */
  figures?: ReadonlyMap<string, FigureLocation>;
  /** SHA-256 of media taken down after publication. */
  removedMedia?: readonly string[];
  revisions?: readonly ReportRevision[];
  visitsTrend?: VisitsTrend | null;
  openHost?: string | null;
  categoryLabel?: string | null;
  badge?: ReactNode;
  slots?: ReportSlots;
  onAction?: (action: ReportAction) => void;
}

/** What a page holds inside the shell. */
export function PageBody({ page }: { page: ReportPageKey }) {
  if (page === "cover") return <Cover />;
  if (page === "appendix") return <Appendix />;
  return <ChapterPage chapter={page} />;
}

/**
 * One page of a report: the overview, a chapter, or the appendix, inside the shared shell.
 * A locked report only holds its free part, so source numbers and totals come from the host, and
 * only the sources cited on the overview can be opened.
 */
export function ReportPage({
  report,
  page,
  access,
  ledger,
  evidence,
  mediaUrl,
  hrefFor,
  loadEvidence = noop,
  figures,
  removedMedia = NONE,
  revisions = NONE,
  visitsTrend,
  openHost = null,
  categoryLabel,
  badge,
  slots,
  onAction,
}: ReportPageProps) {
  const locale: ReportLocale = uiLocaleOf(report.language);
  const free = useMemo(() => {
    const refOf = new Map(report.sources.map((source) => [source.id, source.evidence_ref]));
    return new Set(coverCitations(report, ledger.numbers).map((id) => refOf.get(id) ?? id));
  }, [report, ledger]);
  const mediaRemoved = useMemo(() => mediaRemovedFrom(removedMedia), [removedMedia]);
  const full = access.state === "full";
  const lookup = (evidenceRef: string) =>
    !full && !free.has(evidenceRef) ? undefined : evidence(evidenceRef);
  const load = useCallback(
    (evidenceRef: string) => {
      if (full || free.has(evidenceRef)) loadEvidence(evidenceRef);
    },
    [full, free, loadEvidence],
  );
  return (
    <ReportProvider
      report={report}
      locale={locale}
      page={page}
      access={access}
      categoryLabel={categoryLabel}
      badge={badge}
      slots={slots}
      onAction={onAction}
      mediaUrl={mediaUrl}
      mediaRemoved={mediaRemoved}
      revisions={revisions}
      hrefFor={hrefFor}
      evidence={lookup}
      loadEvidence={load}
      ledger={ledger}
      figures={figures}
      visitsTrend={visitsTrend}
      openHost={openHost}
    >
      <ReportShell>
        {(access.state === "locked" && slots?.lockedPage) || <PageBody page={page} />}
      </ReportShell>
    </ReportProvider>
  );
}
