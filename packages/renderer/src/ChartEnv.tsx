// Shared rendering environment for figures, charts, channel panels, and media embeds.
// Preserves the ChartEnvProvider / useChartEnv contract for both standalone and website hosts.

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { Figure, Source } from "./types.js";

export type ChartDraw = "live" | "static" | "print";

export type MediaUrlResolver = (path: string) => string | null;

export interface FigureLocation {
  id: string;
  number: string;
  title: string;
}

export interface ChartEnv {
  locale: string;
  numbers: ReadonlyMap<string, string>;
  figures: ReadonlyMap<string, FigureLocation>;
  sources: ReadonlyMap<string, Source>;
  titles: ReadonlyMap<string, string>;
  mediaUrl: MediaUrlResolver;
  mediaRemoved: ReadonlySet<string>;
  runDate?: string | null;
  domain?: string | null;
  draw: ChartDraw;
  resolveFigure?: (id: string) => Figure | undefined;
}

const DEFAULT_ENV: ChartEnv = {
  locale: "en",
  numbers: new Map(),
  figures: new Map(),
  sources: new Map(),
  titles: new Map(),
  mediaUrl: () => null,
  mediaRemoved: new Set(),
  runDate: null,
  domain: null,
  draw: "live",
};

const ChartEnvContext = createContext<ChartEnv>(DEFAULT_ENV);

export interface ChartEnvProviderProps {
  locale?: string;
  numbers?: ReadonlyMap<string, string>;
  figures?: ReadonlyMap<string, FigureLocation>;
  sources?: ReadonlyMap<string, Source>;
  titles?: ReadonlyMap<string, string>;
  mediaUrl?: MediaUrlResolver;
  mediaRemoved?: ReadonlySet<string>;
  runDate?: string | null;
  domain?: string | null;
  draw?: ChartDraw;
  resolveFigure?: (id: string) => Figure | undefined;
  children: ReactNode;
}

export function ChartEnvProvider({
  locale = "en",
  numbers,
  figures,
  sources,
  titles,
  mediaUrl,
  mediaRemoved,
  runDate = null,
  domain = null,
  draw = "live",
  resolveFigure,
  children,
}: ChartEnvProviderProps) {
  const value = useMemo<ChartEnv>(
    () => ({
      locale,
      numbers: numbers ?? DEFAULT_ENV.numbers,
      figures: figures ?? DEFAULT_ENV.figures,
      sources: sources ?? DEFAULT_ENV.sources,
      titles: titles ?? DEFAULT_ENV.titles,
      mediaUrl: mediaUrl ?? DEFAULT_ENV.mediaUrl,
      mediaRemoved: mediaRemoved ?? DEFAULT_ENV.mediaRemoved,
      runDate,
      domain,
      draw,
      resolveFigure,
    }),
    [
      locale,
      numbers,
      figures,
      sources,
      titles,
      mediaUrl,
      mediaRemoved,
      runDate,
      domain,
      draw,
      resolveFigure,
    ],
  );

  return <ChartEnvContext.Provider value={value}>{children}</ChartEnvContext.Provider>;
}

export function useChartEnv(): ChartEnv {
  return useContext(ChartEnvContext);
}
