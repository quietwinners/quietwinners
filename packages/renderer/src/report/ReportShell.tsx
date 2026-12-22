import { createContext, type ReactNode, useContext, useEffect } from "react";

import { aimLinkedAnchor, notePress, releaseWheel } from "./anchor.js";
import { EditorialFrame } from "./EditorialLayout.js";
import { reportText } from "./lib/copy.js";
import { hasRadar, Radar, RadarHead } from "./Radar.js";
import { ChapterTabs, navItems, RailIdent, RailNav } from "./Rail.js";
import { type ReportAccess, useReport } from "./ReportContext.js";

/**
 * Host content around the report: above and below the rail, and above the main column.
 * `mainOverride` takes the place of the main column and of `mainTopSlot` while the rail stays
 * mounted, so that a host can show views of its own beside it.
 */
export interface ReportShellSlots {
  railTopSlot?: ReactNode;
  railBottomSlot?: ReactNode;
  mainTopSlot?: ReactNode;
  mainOverride?: ReactNode;
}

export const ReportShellSlotContext = createContext<ReportShellSlots | null>(null);

/**
 * Whether the navigation lists the sections of the current chapter. It also does while the text is
 * loading for a reader known to have access, so that the outline stays open between chapters.
 */
export function showsOutline(access: ReportAccess): boolean {
  return access.state === "full" || (access.state === "pending" && access.entitled === true);
}

/** The frame around every page of a report: rail or chapter tabs, and the main column. */
export function ReportShell({ children }: { children: ReactNode }) {
  const { report, locale, access, flat } = useReport();
  const slots = useContext(ReportShellSlotContext);
  const hasMainOverride = Boolean(slots?.mainOverride);
  const t = reportText(locale);
  const items = navItems(report, locale, access.state === "locked");

  // A jump to an anchor notes its direction on the document and may hold the wheel; neither should
  // outlast the report
  useEffect(
    () => () => {
      delete document.documentElement.dataset.rqJump;
      releaseWheel();
    },
    [],
  );

  return (
    <EditorialFrame
      locale={locale}
      className={flat ? "rq-flat" : undefined}
      dataMainOverride={hasMainOverride}
      onPointerDownCapture={notePress}
      onClickCapture={aimLinkedAnchor}
      tabs={<ChapterTabs items={items} label={t("Report chapters")} />}
      railAriaLabel={t("Report overview")}
      rail={
        <>
          {slots?.railTopSlot}
          <RailIdent />
          {hasRadar(report) && (
            <div className="rq-radar-panel">
              <RadarHead />
              <Radar size={140} />
            </div>
          )}
          <RailNav
            items={items}
            outline={!hasMainOverride && showsOutline(access)}
            label={t("Report chapters")}
          />
          {slots?.railBottomSlot}
        </>
      }
      mainTop={hasMainOverride ? undefined : slots?.mainTopSlot}
    >
      {hasMainOverride ? slots?.mainOverride : children}
    </EditorialFrame>
  );
}
