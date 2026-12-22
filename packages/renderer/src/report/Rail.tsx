import { outlineSections, sectionNavTitles, siteHomeUrl } from "./coverModel.js";
import {
  EditorialChapterTabs,
  EditorialIdent,
  type EditorialNavItem,
  EditorialRailNav,
  useActiveSection,
} from "./EditorialLayout.js";
import { reportText } from "./lib/copy.js";
import { useReport } from "./ReportContext.js";
import type { ReportDocument } from "./types.js";
import { pageCopy, type ReportLocale, type ReportPageKey } from "./vocab.js";

export { useActiveSection };

// Connects the rail and the chapter tabs of EditorialLayout.tsx to the report context.

export interface NavItem {
  key: ReportPageKey;
  no: string;
  name: string;
  /** Shows a lock at the end of the row. */
  locked: boolean;
}

/** Rows of the navigation: the overview, the chapters, and the list of all sources. */
export function navItems(
  report: ReportDocument,
  locale: ReportLocale,
  locked: boolean,
): NavItem[] {
  const t = reportText(locale);
  const items: NavItem[] = [
    { key: "cover", no: "", name: t("Overview"), locked: false },
    ...report.parts.map((part, index): NavItem => ({
      key: part.id,
      no: String(index + 1),
      name: pageCopy(report, part.id, locale).name,
      locked,
    })),
  ];
  items.push({ key: "appendix", no: "", name: pageCopy(report, "appendix", locale).name, locked });
  return items;
}

/** The site at the top of the rail: icon, name, and kind of site. */
export function RailIdent() {
  const { report, siteHost, locale, categoryLabel, badge, onAction } = useReport();
  const t = reportText(locale);
  return (
    <EditorialIdent
      domain={report.domain}
      host={siteHost}
      subtitle={categoryLabel}
      externalUrl={siteHomeUrl(siteHost)}
      externalLabel={t("Open {domain} in a new tab", { domain: siteHost })}
      onExternalClick={() => onAction("visit_site")}
      badge={badge}
    />
  );
}

/** Chapters of the report. With `outline`, the current one lists its sections. */
export function RailNav({
  items,
  outline,
  label,
}: {
  items: readonly NavItem[];
  outline: boolean;
  label: string;
}) {
  const { report, page, locale, hrefFor, flat } = useReport();
  const t = reportText(locale);
  const showSections = outline && !flat;
  const editorialItems: EditorialNavItem[] = items.map((item) => {
    const index = report.parts.findIndex((part) => part.id === item.key);
    const part = index >= 0 ? report.parts[index] : undefined;
    if (!part || !showSections) return item;
    const sections = outlineSections(part);
    const titles = sectionNavTitles(sections, locale);
    return {
      ...item,
      sections: sections.map((section, i) => ({
        id: section.id,
        no: `${index + 1}.${i + 1}`,
        title: titles[i] ?? "",
      })),
    };
  });
  return (
    <EditorialRailNav
      items={editorialItems}
      activeKey={flat ? "" : page}
      hrefFor={(key) => hrefFor(key as ReportPageKey)}
      outline={showSections}
      label={label}
      outlineLabel={t("On this page")}
      lockedLabel={t("Locked")}
    />
  );
}

/** Chapter tabs of narrow screens. */
export function ChapterTabs({ items, label }: { items: readonly NavItem[]; label: string }) {
  const { page, locale, hrefFor, flat } = useReport();
  const t = reportText(locale);
  return (
    <EditorialChapterTabs
      items={items}
      activeKey={flat ? "" : page}
      hrefFor={(key) => hrefFor(key as ReportPageKey)}
      label={label}
      lockedLabel={t("Locked")}
    />
  );
}
