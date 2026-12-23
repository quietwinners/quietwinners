import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";

import {
  Excerpt,
  foundBy,
  LineName,
  listedVisibility,
  SourceDetails,
  SourceNumber,
  sourcesOf,
  usePageName,
} from "./Citations.js";
import { reportText } from "./lib/copy.js";
import {
  citeGroups,
  formatDate,
  pageAddress,
  pageVisibility,
  safeHttpUrl,
  sourceExcerpt,
} from "./model.js";
import { useReport } from "./ReportContext.js";
import { SiteIcon } from "./SiteIcon.js";
import type { Source } from "./types.js";
import { useMedia } from "./useMedia.js";

// Screens without a rail, where the list would otherwise be dozens of screens long
const FOLD_MEDIA = "(max-width: 1023.98px)";

const rowId = (no: number) => `source-${no}`;

/** The anchor in the address, as it changes. Only for parts that are not rendered on the server. */
function useAnchor(): string {
  const [anchor, setAnchor] = useState(() =>
    typeof window === "undefined" ? "" : window.location.hash.slice(1),
  );
  useEffect(() => {
    const update = () => setAnchor(window.location.hash.slice(1));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return anchor;
}

/** All sources of the report by number, one entry for each page that is cited. */
export function SourceLedger() {
  const { report, numbers, flat } = useReport();
  const folds = useMedia(FOLD_MEDIA) && !flat;
  const anchor = useAnchor();
  const pages = citeGroups(
    report.sources.map((source) => source.id),
    numbers,
  );
  return (
    <ol className="rq-src rq-src-ledger">
      {pages.map(({ no, ids: page }) =>
        folds ? (
          <FoldedRow key={no} no={no} page={page} pointedAt={anchor === rowId(no)} />
        ) : (
          <LedgerRow key={no} no={no} page={page} />
        ),
      )}
    </ol>
  );
}

/**
 * What stands below the name of a page: its address or, for a page that goes by its address, the name
 * of the site unless that starts with it.
 */
function placeOf(source: Source, address: string, label: string): string {
  if (address && address !== label) return address;
  return label.startsWith(source.name) ? "" : source.name;
}

/** A page with all there is to say about it: title, address, number of excerpts, and date. */
function LedgerRow({ no, page }: { no: number; page: readonly string[] }) {
  const { evidence, locale, sources } = useReport();
  const t = reportText(locale);
  const source = sources.get(page[0] as string) as Source;
  const { label } = usePageName(no);
  const url = safeHttpUrl(source.url);
  const address = url ? pageAddress(url) : "";
  const place = placeOf(source, address, label);
  const linked = (text: string) =>
    url && text === address ? (
      <a className="rq-ledger-link" href={url} target="_blank" rel="noopener noreferrer">
        {text}
      </a>
    ) : (
      <span>{text}</span>
    );
  const fetched = page
    .map((id) => sources.get(id)?.fetched_at ?? "")
    .sort()
    .at(-1);
  const shared = pageVisibility(sourcesOf(page, sources));
  const visibility = listedVisibility(shared, locale);
  // A reader's own agent leaves a trail: every excerpt, where it was seen, and who found it
  const trail = page.flatMap((id) => {
    const item = sources.get(id) as Source;
    const line = evidence(item.evidence_ref);
    if (line?.collected === undefined) return [];
    const excerpt = sourceExcerpt(item, line, label);
    const notes = [
      shared ? "" : listedVisibility(item.visibility, locale),
      foundBy(line, locale),
    ].filter(Boolean);
    return excerpt || notes.length > 0 ? [{ ref: item.evidence_ref, excerpt, notes }] : [];
  });
  return (
    <li className="rq-src-row" id={rowId(no)}>
      <SourceNumber ids={page} className="rq-src-n" />
      <span className="rq-src-label">
        <span className="rq-src-title">
          <SiteIcon source={source} />
          {linked(label)}
        </span>
        <span className="rq-src-meta">
          {place && linked(place)}
          {visibility && <span>{visibility}</span>}
          {page.length > 1 && <span>{t("{count} excerpts", { count: page.length })}</span>}
          {fetched && <span>{t("Retrieved {date}", { date: formatDate(fetched, locale) })}</span>}
        </span>
      </span>
      {trail.length > 0 && (
        <ul className="rq-src-trail">
          {trail.map(({ ref, excerpt, notes }) => (
            <li key={ref} data-evidence={ref}>
              {excerpt && <Excerpt excerpt={excerpt} />}
              {notes.length > 0 && (
                <p className="rq-src-meta">
                  {notes.map((note) => (
                    <span key={note}>{note}</span>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * The same page as one line that opens on its excerpts. What is folded stays in the document, where
 * browsers find it when a reader searches the page, and open the row. Excerpts that have not
 * arrived are only requested once the row is opened. A link to the row opens it as well.
 */
export function FoldedRow({
  no,
  page,
  pointedAt,
}: {
  no: number;
  page: readonly string[];
  pointedAt: boolean;
}) {
  const { evidence, locale, sources } = useReport();
  const t = reportText(locale);
  const [open, setOpen] = useState(pointedAt);
  useEffect(() => {
    if (pointedAt) setOpen(true);
  }, [pointedAt]);
  const source = sources.get(page[0] as string) as Source;
  const name = usePageName(no);
  const { label } = name;
  const url = safeHttpUrl(source.url);
  const address = url ? pageAddress(url) : "";
  const arrived = page.every((id) => evidence(sources.get(id)?.evidence_ref ?? ""));
  return (
    <li className="rq-src-row" id={rowId(no)} data-folds="">
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>
          <span className="rq-src-n">{no}</span>
          <span className="rq-src-label">
            <span className="rq-src-title">
              <SiteIcon source={source} />
              {open ? label : <LineName {...name} />}
            </span>
            <span className="rq-src-meta">
              <span>{placeOf(source, address, label)}</span>
              <span>{t("{count} excerpts", { count: page.length })}</span>
            </span>
          </span>
          <ChevronDown aria-hidden="true" strokeWidth={1.8} />
        </summary>
        {(open || arrived) && <SourceDetails ids={page} heading={label} inRow />}
      </details>
    </li>
  );
}
