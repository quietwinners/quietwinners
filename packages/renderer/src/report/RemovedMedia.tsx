import { reportText } from "./lib/copy.js";
import { useChartEnv } from "./ReportContext.js";

/**
 * Stands in for media taken down after publication, which is not requested. A span, so that it can
 * sit inside a paragraph.
 */
export function RemovedMedia({ kind }: { kind: "image" | "file" }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  return (
    <span className="rq-removed" role="note">
      {kind === "image" ? t("This image has been removed") : t("This file has been removed")}
    </span>
  );
}
