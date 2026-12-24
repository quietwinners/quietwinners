// Cases that rest on our own research of a site. A case says so in `data_sources`, and readers can open
// that research as the report on the site. Which report it is comes from the reports already saved, so
// neither the user nor the assistant has to name one.
import type {
  PlaybookContent,
  PlaybookProofItem,
  PlaybookReportSource,
  PlaybookValidationScope,
} from "./types.js";

const DAY_MS = 86_400_000;

export interface CaseReportRequest {
  /** Position of the case in `content.proof`. */
  proof: number;
  data_source: PlaybookReportSource;
  /** The site to find a report on, as the case names it. */
  host: string;
  /** Day the case was checked, when it says. */
  verified_at?: string;
}

/**
 * True when readers can open a report behind this case. Someone's own research stays theirs, so for
 * readers of an official playbook only an official report counts.
 */
export function caseRestsOnReport(
  item: Pick<PlaybookProofItem, "data_sources">,
  scope: PlaybookValidationScope = "private",
): boolean {
  return (item.data_sources ?? []).some(
    (source) => source === "official_report" || (source === "site_research" && scope === "private"),
  );
}

/** Every report the cases of a playbook call for. A case that names no site calls for none. */
export function caseReportRequests(content: Pick<PlaybookContent, "proof">): CaseReportRequest[] {
  return (content.proof ?? []).flatMap((item, proof) => {
    const host = item.host?.trim();
    if (!host) return [];
    return (["site_research", "official_report"] as const)
      .filter((source) => item.data_sources?.includes(source))
      .map((data_source) => ({
        proof,
        data_source,
        host,
        ...(item.verified_at ? { verified_at: item.verified_at } : {}),
      }));
  });
}

/**
 * The saved report a case was written from: the first one saved since the case was checked, or the
 * newest when none was. A later teardown of the same site therefore leaves the link where it was. One
 * day of slack covers time zones.
 */
export function pickCaseReport<T extends { createdAt: Date | string }>(
  saved: readonly T[],
  verifiedAt?: string,
): T | null {
  const time = (report: T) => new Date(report.createdAt).getTime();
  const oldestFirst = [...saved].sort((a, b) => time(a) - time(b));
  const checked = Date.parse(verifiedAt ?? "");
  const since = Number.isNaN(checked)
    ? undefined
    : oldestFirst.find((report) => time(report) >= checked - DAY_MS);
  return since ?? oldestFirst.at(-1) ?? null;
}

const OUR_NAME_RE = /^quiet winners\b/i;

/**
 * Refs of the sources an assistant wrote for our own research: published by Quiet Winners, with no page
 * to open, and quoted by a case that names the research in `data_sources`. The report stands in for them.
 */
export function ownResearchRefs(content: Pick<PlaybookContent, "proof" | "sources">): Set<string> {
  const quoted = new Set(
    (content.proof ?? [])
      .filter((item) => caseRestsOnReport(item))
      .flatMap((item) => (item.quotes ?? []).map((quote) => quote.ref)),
  );
  return new Set(
    (content.sources ?? [])
      .filter(
        (source) =>
          !source.url &&
          quoted.has(source.ref) &&
          [source.publisher, source.author].some((name) => OUR_NAME_RE.test(name ?? "")),
      )
      .map((source) => source.ref),
  );
}
