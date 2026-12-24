import { createContext, Fragment, type ReactNode, useContext, useId, useState } from "react";

import { Cites } from "./Citations.js";
import { reportText } from "./lib/copy.js";
import { writingScript } from "./lib/format.js";
import { FigureIcon } from "./Marks.js";
import {
  FIGURE_SWITCH_MIN,
  type FigureIconKey,
  figureIconKey,
  figureStep,
  figureTitle,
  SERIES_LABEL_KEYS,
  WORD_JOINER,
} from "./model.js";
import { useChartEnv } from "./ReportContext.js";
import type { FigureFoot } from "./StatusMark.js";
import { useHydrated } from "./useMedia.js";

// Source ids already written a level up, after the title of the figure or the heading of a group.
// The items below leave them out.
const NO_CITES: ReadonlySet<string> = new Set();
const LiftedCitesContext = createContext(NO_CITES);

/** Source numbers of an item, without those already written a level up. */
export function ItemCites({ refs }: { refs: readonly string[] }) {
  const lifted = useContext(LiftedCitesContext);
  return <Cites refs={refs.filter((id) => !lifted.has(id))} />;
}

/** Source ids already written at any level above. */
export function useLiftedCites(): ReadonlySet<string> {
  return useContext(LiftedCitesContext);
}

/** Goes around the items of a group whose heading already has these sources. */
export function LiftedCites({ ids, children }: { ids: readonly string[]; children: ReactNode }) {
  const lifted = useContext(LiftedCitesContext);
  return (
    <LiftedCitesContext.Provider value={new Set([...lifted, ...ids])}>
      {children}
    </LiftedCitesContext.Provider>
  );
}

export type PanelView = "chart" | "table";

/** Switch between a chart and its table. `controls` is the id of the box they are shown in. */
export function ViewSwitch({
  view,
  controls,
  onChange,
}: {
  view: PanelView;
  controls: string;
  onChange: (view: PanelView) => void;
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const labels: Record<PanelView, string> = { chart: t("Chart"), table: t("Table") };
  return (
    <div className="rq-view" role="group" aria-label={t("Show as")} data-view={view}>
      <span className="rq-view-thumb" aria-hidden="true" />
      {(["chart", "table"] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={view === option}
          aria-controls={controls}
          onClick={() => onChange(option)}
        >
          {labels[option]}
        </button>
      ))}
    </div>
  );
}

/**
 * Frame of every figure: number, title, and shared sources above the chart, takeaway and footnote
 * below it. With a `table` readers can switch between the two. Only the one in use is rendered, so
 * that no source number is on the page twice.
 *
 * `width` is an estimate of what the chart needs, rounded up to one of a few steps so that figures
 * on a page do not differ by just a few pixels. Without one the figure fills the column. It also
 * does in a column hardly wider than the step, which figures.css measures on the outer element. The
 * step is the same for both views, so that the switch stays in place.
 */
export function Panel({
  id,
  title,
  sub,
  foot,
  cites,
  liftedCites = NO_CITES,
  icon,
  table,
  width,
  caption,
  children,
}: {
  id: string;
  title: string;
  sub?: ReactNode;
  /** Footnote, with a mark after the title when it goes for the whole figure. */
  foot?: FigureFoot;
  /** Sources written after the title. */
  cites?: readonly string[];
  /** Sources that items leave out, because the title has them. */
  liftedCites?: ReadonlySet<string>;
  /** Icon beside the number, when it is not the usual one for this type of figure. */
  icon?: FigureIconKey;
  table?: ReactNode;
  /** Width the chart needs in px, frame included. */
  width?: number | null;
  /** Goes between the chart and the footnote, in both views. */
  caption?: ReactNode;
  children?: ReactNode;
}) {
  const { locale, figures, flat } = useChartEnv();
  const t = reportText(locale);
  const [view, setView] = useState<PanelView>("chart");
  const bodyId = useId();
  const location = figures.get(id);
  const no = location?.no;
  const shown = table && view === "table" ? table : children;
  const step = figureStep(table && width != null ? Math.max(width, FIGURE_SWITCH_MIN) : width);
  // Titles in Han or kana have no spaces to break at, so they get places to break where scripts
  // meet. Korean has spaces, and a title in Latin letters can turn up in any language.
  const script = writingScript(locale);
  const useCjkTitle =
    script !== "Latn" &&
    script !== "Kore" &&
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title);
  // A file has nothing to hydrate
  const words = (useHydrated() || flat) && script !== "Jpan";
  const zhTitle = useCjkTitle ? figureTitle(title, { words }) : null;
  return (
    <div className="rq-fig-slot">
      <figure
        className="rq-fig"
        id={`fig-${id}`}
        data-switch={table && !flat ? "" : undefined}
        data-w={step}
      >
        <figcaption className="rq-fig-cap">
          <h3 className="rq-fig-title" data-keep={zhTitle?.keep ? "" : undefined}>
            {no ? (
              <span className="rq-figno">
                <FigureIcon icon={icon ?? figureIconKey(location, locale)} />
                {t(SERIES_LABEL_KEYS[location?.series ?? "figure"], { no })}
              </span>
            ) : null}
            {zhTitle
              ? zhTitle.runs.map((run, i) => (
                  <Fragment key={i}>
                    {i > 0 && <wbr />}
                    {run}
                  </Fragment>
                ))
              : title}
            {foot?.titleMark && (
              <span className="rq-foot-mark">
                {WORD_JOINER}
                <span aria-hidden="true">{foot.titleMark}</span>
              </span>
            )}
            {cites && cites.length > 0 && <Cites refs={cites} />}
          </h3>
          {sub && <p className="rq-fig-sub">{sub}</p>}
        </figcaption>
        {table && !flat && <ViewSwitch view={view} controls={bodyId} onChange={setView} />}
        <div className="rq-fig-body" id={bodyId}>
          <LiftedCitesContext.Provider value={liftedCites}>{shown}</LiftedCitesContext.Provider>
        </div>
        {caption}
        {foot?.text && <p className="rq-fig-foot">{foot.text}</p>}
      </figure>
    </div>
  );
}

/** Short remarks below the title, separated by middle dots. Undefined when there are none. */
export function subLine(parts: readonly ReactNode[]): ReactNode {
  const shown = parts.filter((part) => part !== null && part !== undefined && part !== false);
  if (!shown.length) return undefined;
  return shown.map((part, i) => (
    <span key={i}>
      {i > 0 && " · "}
      {part}
    </span>
  ));
}
