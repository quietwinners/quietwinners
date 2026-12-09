// Pure Traffic Profile data block renderer (TrafficArea / TrafficFigure).
// Renders headline visits, monthly trend chart, channel mix, top geographies, and engagement stats.

import type { ReactNode } from "react";

import { useRenderer } from "../i18n.js";
import {
  channelSlices,
  formatDuration,
  formatShare,
  shortDate,
  unwrapTeardownBlock,
} from "../model.js";
import type { DataBlockEnvelope, LineFigure, ShareFigure, TrafficData } from "../types.js";
import { ShareChart, TimeChart } from "./Charts.js";
import { Panel } from "./Panel.js";

export interface TrafficAreaProps {
  traffic?: TrafficData | null;
  block?: TrafficData | DataBlockEnvelope<TrafficData> | null;
  id?: string;
  figureNo?: string | null;
  title?: string | null;
  caption?: ReactNode;
  refs?: readonly string[];
}

export function TrafficArea({
  traffic,
  block,
  id = "traffic-block",
  figureNo,
  title,
  caption,
  refs,
}: TrafficAreaProps) {
  const { locale, format, t } = useRenderer();
  const unwrapped = traffic
    ? { data: traffic, fetchedAt: traffic.asOf ?? null, refs: traffic.refs ?? [] }
    : unwrapTeardownBlock<TrafficData>(block);
  const data = unwrapped.data;
  if (!data) return null;

  const monthly = (data.monthly ?? []).filter((pt) => pt.date);
  const channels = channelSlices(data.channels).map((s) => {
    const key = `channel.${s.label}`;
    return { ...s, label: t(key) === key ? s.label : t(key) };
  });
  const countries = (data.countries ?? []).slice(0, 6);
  const asOf = data.asOf ?? unwrapped.fetchedAt;

  const lineFig: LineFigure | null =
    monthly.length >= 2
      ? {
          id: `${id}-trend`,
          kind: "line",
          title: t("traffic.trend"),
          unit: "visits",
          series: [
            {
              name: data.domain,
              points: monthly.map((m) => ({ x: m.date, y: m.visits })),
            },
          ],
        }
      : null;

  const shareFig: ShareFigure | null =
    channels.length > 0
      ? {
          id: `${id}-channels`,
          kind: "share",
          title: t("traffic.channels"),
          unit: "pct",
          slices: channels,
        }
      : null;

  return (
    <Panel
      id={id}
      figureNo={figureNo}
      title={title || t("block.traffic")}
      subtitle={data.domain}
      meta={asOf ? t("common.asOf", { date: shortDate(asOf, locale) }) : undefined}
      caption={caption ?? data.summary}
      refs={refs ?? unwrapped.refs}
      className="rq-panel--traffic"
    >
      <div className="rq-traffic">
        <div className="rq-traffic-kpis">
          {typeof data.monthlyVisits === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("traffic.monthlyVisits")}</span>
              <strong>{format.compact(data.monthlyVisits)}</strong>
            </div>
          ) : null}
          {typeof data.engagement?.bounceRate === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("traffic.bounceRate")}</span>
              <strong>{formatShare(data.engagement.bounceRate, locale)}</strong>
            </div>
          ) : null}
          {typeof data.engagement?.pagesPerVisit === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("traffic.pagesPerVisit")}</span>
              <strong>
                {format.decimal(data.engagement.pagesPerVisit, { maximumFractionDigits: 1 })}
              </strong>
            </div>
          ) : null}
          {typeof data.engagement?.avgVisitDuration === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("traffic.avgDuration")}</span>
              <strong>{formatDuration(data.engagement.avgVisitDuration)}</strong>
            </div>
          ) : null}
          {typeof data.rank?.global === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("traffic.globalRank")}</span>
              <strong>#{format.decimal(data.rank.global, { maximumFractionDigits: 0 })}</strong>
            </div>
          ) : null}
        </div>

        {lineFig ? (
          <div className="rq-traffic-section">
            <h5 className="rq-subhead">{t("traffic.trend")}</h5>
            <TimeChart figure={lineFig} />
          </div>
        ) : null}

        {shareFig || countries.length > 0 ? (
          <div className="rq-traffic-split">
            {shareFig ? (
              <div className="rq-traffic-col">
                <h5 className="rq-subhead">{t("traffic.channels")}</h5>
                <ShareChart figure={shareFig} />
              </div>
            ) : null}

            {countries.length > 0 ? (
              <div className="rq-traffic-col">
                <h5 className="rq-subhead">{t("traffic.countries")}</h5>
                <div className="rq-hbars">
                  {countries.map((geo, idx) => {
                    const pct = geo.share <= 1 ? geo.share * 100 : geo.share;
                    return (
                      <div key={idx} className="rq-hbar-row">
                        <div className="rq-hbar-head">
                          <span className="rq-hbar-label">
                            {geo.code ? format.regionName(geo.code) : geo.country}
                          </span>
                          <span className="rq-hbar-val">{formatShare(pct, locale)}</span>
                        </div>
                        <div className="rq-hbar-track" aria-hidden="true">
                          <div className="rq-hbar-fill" style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

export const TrafficFigure = TrafficArea;
