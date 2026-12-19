import type {
  ComparisonColumnPreset,
  ComparisonDispositionTab,
  ComparisonMatrixCell,
  ComparisonMatrixColumn,
  ComparisonMatrixRow,
  MatrixCellAsyncStatus,
  MatrixColumnType,
} from "@quietwinners/renderer";

import type { WebTranslator } from "./i18n.js";
import { createWebTranslator, type WebMessageKey } from "./locales/index.js";
import type { ProjectRecord } from "./types.js";

const DEFAULT_TRANSLATOR: WebTranslator = createWebTranslator("en");

const COLUMN_METADATA: Readonly<
  Record<
    string,
    { labelKey: WebMessageKey; columnType: MatrixColumnType; descKey?: WebMessageKey }
  >
> = {
  "traffic.visits": {
    labelKey: "matrix.col.traffic.visits.label",
    columnType: "traffic",
    descKey: "matrix.col.traffic.visits.desc",
  },
  "traffic.channels": {
    labelKey: "matrix.col.traffic.channels.label",
    columnType: "traffic",
    descKey: "matrix.col.traffic.channels.desc",
  },
  "pricing.plans": {
    labelKey: "matrix.col.pricing.plans.label",
    columnType: "pricing",
    descKey: "matrix.col.pricing.plans.desc",
  },
  "revenue.estimate": {
    labelKey: "matrix.col.revenue.estimate.label",
    columnType: "metric",
    descKey: "matrix.col.revenue.estimate.desc",
  },
  "revenue.fact": {
    labelKey: "matrix.col.revenue.fact.label",
    columnType: "metric",
    descKey: "matrix.col.revenue.fact.desc",
  },
  "engine.primary": {
    labelKey: "matrix.col.engine.primary.label",
    columnType: "analysis",
    descKey: "matrix.col.engine.primary.desc",
  },
  "search.overview": {
    labelKey: "matrix.col.search.overview.label",
    columnType: "seo",
    descKey: "matrix.col.search.overview.desc",
  },
  "search.backlinks": {
    labelKey: "matrix.col.search.backlinks.label",
    columnType: "seo",
    descKey: "matrix.col.search.backlinks.desc",
  },
  "ads.libraries": {
    labelKey: "matrix.col.ads.libraries.label",
    columnType: "ads",
    descKey: "matrix.col.ads.libraries.desc",
  },
  "stack.fingerprint": {
    labelKey: "matrix.col.stack.fingerprint.label",
    columnType: "tech",
    descKey: "matrix.col.stack.fingerprint.desc",
  },
  "team_data.headcount": {
    labelKey: "matrix.col.team_data.headcount.label",
    columnType: "team",
    descKey: "matrix.col.team_data.headcount.desc",
  },
  "reviews.sentiment": {
    labelKey: "matrix.col.reviews.sentiment.label",
    columnType: "reviews",
    descKey: "matrix.col.reviews.sentiment.desc",
  },
  "admission.identity": {
    labelKey: "matrix.col.admission.identity.label",
    columnType: "analysis",
    descKey: "matrix.col.admission.identity.desc",
  },
};

const PRESET_DEFS: ReadonlyArray<{
  id: string;
  labelKey: WebMessageKey;
  columns: readonly string[];
}> = [
  {
    id: "overview",
    labelKey: "matrix.preset.overview",
    columns: ["traffic.visits", "pricing.plans", "engine.primary", "revenue.estimate"],
  },
  {
    id: "acquisition",
    labelKey: "matrix.preset.acquisition",
    columns: ["traffic.visits", "traffic.channels", "search.overview", "search.backlinks", "ads.libraries"],
  },
  {
    id: "monetization",
    labelKey: "matrix.preset.monetization",
    columns: ["pricing.plans", "stack.fingerprint", "team_data.headcount", "admission.identity"],
  },
];

export const LOCAL_MATRIX_PRESETS: readonly ComparisonColumnPreset[] = PRESET_DEFS.map((p) => ({
  id: p.id,
  label: DEFAULT_TRANSLATOR(p.labelKey),
  columns: p.columns,
}));

const DISPOSITION_DEFS: ReadonlyArray<{ id: string; labelKey: WebMessageKey }> = [
  { id: "core_rival", labelKey: "matrix.disposition.core_rival" },
  { id: "reference", labelKey: "matrix.disposition.reference" },
  { id: "due_diligence", labelKey: "matrix.disposition.due_diligence" },
  { id: "dismissed", labelKey: "matrix.disposition.dismissed" },
];

export const DISPOSITION_LABELS: ReadonlyArray<{ id: string; label: string }> = DISPOSITION_DEFS.map(
  (d) => ({
    id: d.id,
    label: DEFAULT_TRANSLATOR(d.labelKey),
  }),
);

function extractNumericValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const rec = value as Record<string, unknown>;
    if (typeof rec.low === "number" && Number.isFinite(rec.low)) return rec.low;
    if (typeof rec.value === "number" && Number.isFinite(rec.value)) return rec.value;
    if (typeof rec.count === "number" && Number.isFinite(rec.count)) return rec.count;
  }
  return null;
}

function summarizeCellValue(
  question: string,
  value: unknown,
  statement: string | null,
  t: WebTranslator,
): string | null {
  if (question === "pricing.plans" && Array.isArray(value) && value.length > 0) {
    const formatted = value
      .slice(0, 2)
      .map((entry) => {
        if (!entry || typeof entry !== "object") return null;
        const rec = entry as Record<string, unknown>;
        const plan = typeof rec.plan === "string" ? rec.plan : "";
        const price = typeof rec.price === "number" ? `$${rec.price}` : "";
        const period = typeof rec.period === "string" ? `/${rec.period}` : "";
        return [plan, `${price}${period}`].filter(Boolean).join(" ");
      })
      .filter(Boolean);
    if (formatted.length > 0) return formatted.join(", ");
  }
  if (question === "traffic.visits") {
    const num = extractNumericValue(value);
    if (num !== null) {
      if (num >= 1_000_000) {
        return t("matrix.visitsPerMonth", { value: `${(num / 1_000_000).toFixed(1)}M` });
      }
      if (num >= 1_000) {
        return t("matrix.visitsPerMonth", { value: `${Math.round(num / 1_000)}k` });
      }
      return t("matrix.visitsPerMonth", { value: String(num) });
    }
  }
  if (typeof value === "string" && value.trim()) {
    return value.trim().slice(0, 72);
  }
  if (statement && statement.trim()) {
    return statement.trim().slice(0, 88);
  }
  return null;
}

export function buildMatrixViewModel(
  project: ProjectRecord,
  options: {
    activeDisposition: string;
    activePresetId: string;
    cellStatuses?: Readonly<Record<string, MatrixCellAsyncStatus>>;
    t?: WebTranslator;
  },
): {
  columns: ComparisonMatrixColumn[];
  rows: ComparisonMatrixRow[];
  dispositionTabs: ComparisonDispositionTab[];
  presets: ComparisonColumnPreset[];
} {
  const t = options.t ?? DEFAULT_TRANSLATOR;
  const snapshot = project.matrix_snapshot;
  const basePresets: ComparisonColumnPreset[] = PRESET_DEFS.map((p) => ({
    id: p.id,
    label: t(p.labelKey),
    columns: p.columns,
  }));
  const preset =
    basePresets.find((p) => p.id === options.activePresetId) ?? basePresets[0]!;

  const snapshotColumns = snapshot?.columns ?? [];
  const rawColumnKeys =
    options.activePresetId === "project" && snapshotColumns.length > 0
      ? snapshotColumns
      : [...new Set([...preset.columns, ...snapshotColumns.filter((c) => preset.columns.includes(c))])];

  const columns: ComparisonMatrixColumn[] = rawColumnKeys.map((key) => {
    const meta = COLUMN_METADATA[key];
    return {
      key,
      label: meta ? t(meta.labelKey) : key,
      columnType: meta?.columnType ?? "custom",
      description: meta?.descKey ? t(meta.descKey) : null,
    };
  });

  const allRows = snapshot?.rows ?? [];
  const countsByDisposition = new Map<string, number>();
  for (const row of allRows) {
    if (row.is_self) continue;
    const disp = row.disposition ?? "core_rival";
    countsByDisposition.set(disp, (countsByDisposition.get(disp) ?? 0) + 1);
  }

  const dispositionTabs: ComparisonDispositionTab[] = DISPOSITION_DEFS.map((tab) => ({
    id: tab.id,
    label: t(tab.labelKey),
    count: countsByDisposition.get(tab.id) ?? 0,
  }));

  const filteredRows = allRows.filter(
    (row) => row.is_self || (row.disposition ?? "core_rival") === options.activeDisposition,
  );

  // Compute column maximums for 3px relative data bars.
  const maxByColumn = new Map<string, number>();
  for (const row of filteredRows) {
    for (const cell of row.cells) {
      const n = extractNumericValue(cell.value);
      if (n !== null && n > 0) {
        maxByColumn.set(cell.question, Math.max(maxByColumn.get(cell.question) ?? 0, n));
      }
    }
  }

  const rows: ComparisonMatrixRow[] = filteredRows.map((row) => {
    const cellMap: Record<string, ComparisonMatrixCell> = {};
    for (const col of columns) {
      const rawCell = row.cells.find((c) => c.question === col.key);
      const statusKey = `${row.site}::${col.key}`;
      const cellStatus = options.cellStatuses?.[statusKey] ?? "idle";
      if (!rawCell || rawCell.status === "missing") {
        cellMap[col.key] = {
          question: col.key,
          layer: "empty",
          display: null,
          cellStatus,
        };
      } else {
        const numericValue = extractNumericValue(rawCell.value);
        const colMax = maxByColumn.get(col.key) ?? 0;
        const relativeRatio =
          numericValue !== null && colMax > 0 ? Math.min(1, numericValue / colMax) : null;
        cellMap[col.key] = {
          question: col.key,
          layer: rawCell.by === "official" ? "official" : "local",
          display: summarizeCellValue(col.key, rawCell.value, rawCell.statement, t),
          numericValue,
          period: rawCell.as_of ? rawCell.as_of.slice(0, 7) : null,
          relativeRatio,
          cellStatus,
        };
      }
    }
    return {
      host: row.site,
      href: `/sites/${encodeURIComponent(row.site)}`,
      isOwnSite: row.is_self,
      disposition: row.disposition,
      riskIndicator: null,
      cells: cellMap,
    };
  });

  const presets: ComparisonColumnPreset[] =
    snapshotColumns.length > 0
      ? [
          { id: "project", label: t("matrix.preset.project"), columns: snapshotColumns },
          ...basePresets,
        ]
      : basePresets;

  return { columns, rows, dispositionTabs, presets };
}
