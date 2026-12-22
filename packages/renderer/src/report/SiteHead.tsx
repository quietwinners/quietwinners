import { siteHomeUrl } from "./coverModel.js";
import { EditorialIdent } from "./EditorialLayout.js";
import { reportText } from "./lib/copy.js";
import { useReport } from "./ReportContext.js";

/** The site at the top of a page on narrow screens, which have no rail. Wide ones hide it. */
export function SiteHead() {
  const { report, siteHost, locale, categoryLabel, badge, onAction } = useReport();
  const t = reportText(locale);
  return (
    <EditorialIdent
      className="rq-site-head"
      domain={report.domain}
      host={siteHost}
      externalUrl={siteHomeUrl(siteHost)}
      externalLabel={t("Open {domain} in a new tab", { domain: siteHost })}
      onExternalClick={() => onAction("visit_site")}
      subNode={
        categoryLabel || badge ? (
          <span className="rq-site-head-sub">
            {categoryLabel && <span>{categoryLabel}</span>}
            {badge}
          </span>
        ) : null
      }
    />
  );
}
