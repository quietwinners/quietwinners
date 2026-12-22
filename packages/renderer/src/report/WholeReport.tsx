import type { ReactNode } from "react";

import { uiLocaleOf } from "./lib/langs.js";
import { type Ledger, mediaRemovedFrom } from "./model.js";
import { type MediaUrlResolver, type ReportEvidence, ReportProvider } from "./ReportContext.js";
import { PageBody } from "./ReportPage.js";
import { ReportShell, ReportShellSlotContext } from "./ReportShell.js";
import type { ReportDocument } from "./types.js";
import type { ReportPageKey } from "./vocab.js";

const NOTHING_REMOVED = mediaRemovedFrom([]);
const FULL = { state: "full" } as const;
const noop = () => {};

const anchorOf = (page: ReportPageKey) => `page-${page}`;
const hrefFor = (page: ReportPageKey, hash?: string) => `#${hash ?? anchorOf(page)}`;

/**
 * Every page of a report under one another, with nothing folded away: for a file that is read or
 * printed without scripts. Links between pages become anchors on this one.
 */
export function WholeReport({
  report,
  ledger,
  evidence,
  mediaUrl,
  actions,
}: {
  report: ReportDocument;
  ledger: Ledger;
  evidence: (evidenceRef: string) => ReportEvidence | undefined;
  mediaUrl: MediaUrlResolver;
  /** Placed above the report, such as a print button. */
  actions?: ReactNode;
}) {
  const pages: ReportPageKey[] = ["cover", ...report.parts.map(({ id }) => id), "appendix"];
  const on = (page: ReportPageKey, children: ReactNode) => (
    <ReportProvider
      report={report}
      locale={uiLocaleOf(report.language)}
      page={page}
      access={FULL}
      mediaUrl={mediaUrl}
      mediaRemoved={NOTHING_REMOVED}
      revisions={[]}
      hrefFor={hrefFor}
      evidence={evidence}
      loadEvidence={noop}
      ledger={ledger}
      flat
    >
      {children}
    </ReportProvider>
  );
  return (
    <ReportShellSlotContext value={{ mainTopSlot: actions }}>
      {on(
        "cover",
        <ReportShell>
          {pages.map((page) => (
            <section key={page} className="rq-whole-page" id={anchorOf(page)}>
              {on(page, <PageBody page={page} />)}
            </section>
          ))}
        </ReportShell>,
      )}
    </ReportShellSlotContext>
  );
}
