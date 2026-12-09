// Rich tabular & comparative figure renderers: DataTable, TimelineView, ProbeLogView, ContrastView, BullBearView.

import { Fragment } from "react";

import { useRenderer } from "../i18n.js";
import { shortDate, tableForm } from "../model.js";
import type {
  BullBearFigure,
  ContrastFigure,
  ProbeLogFigure,
  TableFigure,
} from "../types.js";
import { CiteChips, FigureText } from "./CiteChips.js";
import { CheckBadge, ContrastBadge, VerdictBadge } from "./Marks.js";
import { TableScroll } from "./Panel.js";

export function DataTable({ figure }: { figure: TableFigure }) {
  const { locale, t } = useRenderer();
  if (!figure.rows || figure.rows.length === 0) {
    return <p className="rq-empty">{t("figure.noData")}</p>;
  }

  const form = tableForm(figure);
  if (form === "timeline") {
    return <TimelineView figure={figure} />;
  }

  const cols =
    figure.columns.length > 0
      ? figure.columns
      : [
          t("figure.label"),
          ...Array.from({ length: figure.rows[0]?.values.length ?? 0 }, (_, i) => `Col ${i + 1}`),
        ];

  const hasVerdict = form === "verdict";
  const hasSteps = form === "steps";

  // Group rows if grouped form
  let lastGroup: string | undefined;

  return (
    <TableScroll label={figure.title}>
      <table className={`rq-table rq-table--${form}`}>
        <thead>
          <tr>
            {hasSteps ? <th className="rq-th-step">#</th> : null}
            <th>{cols[0] ?? t("figure.label")}</th>
            {cols.slice(1).map((col, ci) => (
              <th key={ci}>{col}</th>
            ))}
            {hasVerdict ? <th>{t("figure.result")}</th> : null}
          </tr>
        </thead>
        <tbody>
          {figure.rows.map((row, ri) => {
            const showGroup = form === "grouped" && row.group && row.group !== lastGroup;
            if (row.group) lastGroup = row.group;
            const colSpan = cols.length + (hasSteps ? 1 : 0) + (hasVerdict ? 1 : 0);

            return (
              <Fragment key={ri}>
                {showGroup ? (
                  <tr className="rq-table-group-row">
                    <td colSpan={colSpan} className="rq-table-group-banner">
                      {row.group}
                    </td>
                  </tr>
                ) : null}
                <tr className={row.highlight ? "is-hi" : undefined}>
                  {hasSteps ? <td className="rq-td-step">{row.step ?? ri + 1}</td> : null}
                  <th scope="row" className="rq-td-label">
                    <FigureText text={row.label} />
                    <CiteChips ids={row.refs} />
                    {row.note ? (
                      <div className="rq-td-note">
                        <FigureText text={row.note} />
                      </div>
                    ) : null}
                  </th>
                  {row.values.map((val, ci) => (
                    <td key={ci}>
                      {val === null || val === undefined || val === "" ? (
                        <span className="rq-muted">{"\u2014"}</span>
                      ) : typeof val === "number" ? (
                        String(val)
                      ) : (
                        <FigureText text={val} />
                      )}
                    </td>
                  ))}
                  {hasVerdict ? (
                    <td className="rq-td-verdict">
                      <VerdictBadge verdict={row.verdict} />
                    </td>
                  ) : null}
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {figure.summary ? (
        <p className="rq-table-summary">
          <FigureText text={figure.summary} />
        </p>
      ) : null}
      {locale ? null : null}
    </TableScroll>
  );
}

export function TimelineView({ figure }: { figure: TableFigure }) {
  const { locale } = useRenderer();
  return (
    <ol className="rq-timeline rq-timeline--figure">
      {figure.rows.map((row, idx) => (
        <li key={idx} className="rq-timeline-item">
          <span className="rq-timeline-node rq-tl-dot" aria-hidden="true" />
          <div className="rq-timeline-content">
            <div className="rq-timeline-head">
              <span className="rq-timeline-date">{shortDate(row.label, locale)}</span>
              {row.values[0] !== undefined && row.values[0] !== null ? (
                <strong className="rq-timeline-title">
                  <FigureText text={String(row.values[0])} />
                </strong>
              ) : null}
              <CiteChips ids={row.refs} />
            </div>
            {row.values.slice(1).filter(Boolean).length > 0 ? (
              <p className="rq-timeline-detail">
                <FigureText text={row.values.slice(1).filter(Boolean).join(" \u00B7 ")} />
              </p>
            ) : null}
            {row.note ? (
              <p className="rq-timeline-detail">
                <FigureText text={row.note} />
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ProbeLogView({ figure }: { figure: ProbeLogFigure }) {
  const { t } = useRenderer();
  if (!figure.checks || figure.checks.length === 0) {
    return <p className="rq-empty">{t("figure.noData")}</p>;
  }
  return (
    <TableScroll label={figure.title}>
      <table className="rq-table rq-table--probe">
        <thead>
          <tr>
            <th>{t("figure.label")}</th>
            <th>{t("figure.result")}</th>
            <th>{t("common.details")}</th>
          </tr>
        </thead>
        <tbody>
          {figure.checks.map((chk, idx) => (
            <tr key={idx}>
              <th scope="row" className="rq-td-label">
                <span>{chk.label}</span>
                {chk.target ? <code className="rq-probe-target">{chk.target}</code> : null}
                <CiteChips ids={chk.refs} />
              </th>
              <td>
                <CheckBadge result={chk.result} />
                {chk.status !== undefined ? (
                  <span className="rq-probe-status">{String(chk.status)}</span>
                ) : null}
                {typeof chk.latencyMs === "number" ? (
                  <span className="rq-probe-ms">{Math.round(chk.latencyMs)} ms</span>
                ) : null}
              </td>
              <td>
                {chk.note ? <FigureText text={chk.note} /> : <span className="rq-muted">{"\u2014"}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

export function ContrastView({ figure }: { figure: ContrastFigure }) {
  const { t } = useRenderer();
  if (!figure.pairs || figure.pairs.length === 0) {
    return <p className="rq-empty">{t("figure.noData")}</p>;
  }
  return (
    <div className="rq-contrast">
      <div className="rq-contrast-head" aria-hidden="true">
        <span>{figure.leftLabel || t("figure.left")}</span>
        <span>{figure.rightLabel || t("figure.right")}</span>
      </div>
      <div className="rq-contrast-list">
        {figure.pairs.map((pair, idx) => (
          <div key={idx} className="rq-contrast-pair">
            {pair.topic || pair.relation || pair.refs?.length ? (
              <div className="rq-contrast-meta">
                {pair.topic ? <strong className="rq-contrast-topic">{pair.topic}</strong> : null}
                <ContrastBadge relation={pair.relation} />
                <CiteChips ids={pair.refs} />
              </div>
            ) : null}
            <div className="rq-contrast-cols">
              <div className="rq-contrast-cell rq-contrast-cell--left">
                <span className="rq-contrast-mobile-lbl">{figure.leftLabel || t("figure.left")}</span>
                <FigureText text={pair.left} />
              </div>
              <div className="rq-contrast-cell rq-contrast-cell--right">
                <span className="rq-contrast-mobile-lbl">{figure.rightLabel || t("figure.right")}</span>
                <FigureText text={pair.right} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BullBearView({ figure }: { figure: BullBearFigure }) {
  const { t } = useRenderer();
  const bullTitle = figure.bullTitle || t("figure.bull");
  const bearTitle = figure.bearTitle || t("figure.bear");

  if (figure.pairs && figure.pairs.length > 0) {
    return (
      <div className="rq-bullbear rq-bullbear--pairs">
        <div className="rq-bb-pair-head" aria-hidden="true">
          <span className="rq-bb-head-bull">{bullTitle}</span>
          <span className="rq-bb-head-bear">{bearTitle}</span>
        </div>
        {figure.pairs.map((pair, idx) => (
          <div key={idx} className="rq-bb-pair">
            {pair.topic || pair.refs?.length ? (
              <div className="rq-bb-pair-topic">
                {pair.topic ? <strong>{pair.topic}</strong> : null}
                <CiteChips ids={pair.refs} />
              </div>
            ) : null}
            <div className="rq-bb-pair-cols">
              <div className="rq-bb-col rq-bb-col--bull">
                <span className="rq-bb-mobile-lbl">{bullTitle}</span>
                <FigureText text={pair.bull} />
              </div>
              <div className="rq-bb-col rq-bb-col--bear">
                <span className="rq-bb-mobile-lbl">{bearTitle}</span>
                <FigureText text={pair.bear} />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="rq-bullbear rq-bullbear--cols">
      <div className="rq-bb-card rq-bb-card--bull">
        <h5 className="rq-bb-card-title">{bullTitle}</h5>
        <ul className="rq-bb-list">
          {figure.bull.map((item, idx) => (
            <li key={idx}>
              {item.title ? <strong>{item.title}: </strong> : null}
              <FigureText text={item.text} />
              <CiteChips ids={item.refs} />
            </li>
          ))}
        </ul>
      </div>

      <div className="rq-bb-card rq-bb-card--bear">
        <h5 className="rq-bb-card-title">{bearTitle}</h5>
        <ul className="rq-bb-list">
          {figure.bear.map((item, idx) => (
            <li key={idx}>
              {item.title ? <strong>{item.title}: </strong> : null}
              <FigureText text={item.text} />
              <CiteChips ids={item.refs} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
