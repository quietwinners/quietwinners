// Dispatches a TeardownFigure to either a data-block panel or FigureBody.

import { useRenderer } from "../i18n.js";
import { drawnFigure, unwrapTeardownBlock } from "../model.js";
import type {
  AdsPanel,
  ClusterPanel,
  ProductPanel,
  SeoPanel,
  TeardownDataBlocks,
  TeardownFigure,
  TrafficData,
} from "../types.js";
import { AdsFigure, ClusterFigure, SeoFigure } from "./ChannelPanels.js";
import { FigureBody } from "./Figures.js";
import { Panel } from "./Panel.js";
import { ProductFigures } from "./StoreCards.js";
import { TrafficArea } from "./TrafficArea.js";

export interface TeardownFigureProps {
  figure: TeardownFigure;
  dataBlocks?: TeardownDataBlocks | null;
}

export function TeardownFigureView({ figure, dataBlocks }: TeardownFigureProps) {
  const { t } = useRenderer();
  const caption = figure.takeaway ?? figure.caption ?? null;

  if (figure.kind === "data_block" || figure.block) {
    const blockKey = figure.block || figure.id;
    const rawBlock = dataBlocks?.[blockKey];

    if (blockKey === "traffic-block") {
      const { data, refs } = unwrapTeardownBlock<TrafficData>(
        rawBlock as TrafficData | undefined,
      );
      if (data) {
        return (
          <TrafficArea
            traffic={data}
            id={figure.id}
            figureNo={figure.figure_no}
            title={figure.title}
            caption={caption}
            refs={figure.refs?.length ? figure.refs : refs}
          />
        );
      }
    }

    if (blockKey === "seo-panel") {
      const { data, refs } = unwrapTeardownBlock<SeoPanel>(rawBlock as SeoPanel | undefined);
      if (data) {
        return (
          <SeoFigure
            panel={data}
            id={figure.id}
            figureNo={figure.figure_no}
            title={figure.title}
            caption={caption}
            refs={figure.refs?.length ? figure.refs : refs}
          />
        );
      }
    }

    if (blockKey === "cluster-panel") {
      const { data, refs } = unwrapTeardownBlock<ClusterPanel>(
        rawBlock as ClusterPanel | undefined,
      );
      if (data) {
        return (
          <ClusterFigure
            panel={data}
            id={figure.id}
            figureNo={figure.figure_no}
            title={figure.title}
            caption={caption}
            refs={figure.refs?.length ? figure.refs : refs}
          />
        );
      }
    }

    if (blockKey === "ads-panel") {
      const { data, refs } = unwrapTeardownBlock<AdsPanel>(rawBlock as AdsPanel | undefined);
      if (data) {
        return (
          <AdsFigure
            panel={data}
            id={figure.id}
            figureNo={figure.figure_no}
            title={figure.title}
            caption={caption}
            refs={figure.refs?.length ? figure.refs : refs}
          />
        );
      }
    }

    if (blockKey === "product-panel") {
      const { data, refs } = unwrapTeardownBlock<ProductPanel>(
        rawBlock as ProductPanel | undefined,
      );
      if (data) {
        return (
          <ProductFigures
            panel={data}
            id={figure.id}
            figureNo={figure.figure_no}
            title={figure.title}
            caption={caption}
            refs={figure.refs?.length ? figure.refs : refs}
          />
        );
      }
    }
  }

  const native = drawnFigure(figure);
  if (native) {
    return (
      <FigureBody
        figure={native}
        figureNo={figure.figure_no}
        caption={caption}
      />
    );
  }

  return (
    <Panel
      id={figure.id}
      figureNo={figure.figure_no}
      title={figure.title}
      caption={caption}
      refs={figure.refs}
      className="rq-panel--empty"
    >
      <p className="rq-empty">{t("teardown.figureMissing")}</p>
    </Panel>
  );
}
