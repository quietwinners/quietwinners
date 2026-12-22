import { citeGroups } from "./coverModel.js";
import { reportText } from "./lib/copy.js";
import { useReport } from "./ReportContext.js";

// Source numbers that are only shown. They have a file of their own, so that a page that needs
// nothing else does not load popovers and the Markdown renderer with them.

/** A source number. Screen readers say "Source" before it. */
export function CiteChip({ no }: { no: number }) {
  const { locale } = useReport();
  const t = reportText(locale);
  return (
    <span className="rq-cite" data-cite-no={no}>
      <span className="sr-only">{t("Source {n}", { n: no })}</span>
      <span aria-hidden="true">{no}</span>
    </span>
  );
}

/** Numbers for a list of source ids, one per page. Sources without a number are left out. */
export function CiteChips({ refs }: { refs: readonly string[] }) {
  const { numbers } = useReport();
  const groups = citeGroups(refs, numbers);
  if (!groups.length) return null;
  return (
    <span className="rq-cite-run">
      {groups.map(({ no }) => (
        <CiteChip key={no} no={no} />
      ))}
    </span>
  );
}
