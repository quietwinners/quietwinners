import type {
  ComparisonColumnPreset,
  ComparisonDispositionTab,
  ComparisonMatrixCell,
  ComparisonMatrixColumn,
  ComparisonMatrixRow,
  MatrixCellAsyncStatus,
  MatrixColumnType,
} from "@quietwinners/renderer";

import type { ProjectRecord } from "./types.js";

const COLUMN_METADATA: Readonly<
  Record<string, { label: string; columnType: MatrixColumnType; description?: string }>
> = {
  "traffic.visits": { label: "Monthly Visits", columnType: "traffic", description: "Estimated monthly site visits" },
  "traffic.channels": { label: "Traffic Channels", columnType: "traffic", description: "Channel share breakdown" },
  "pricing.plans": { label: "Pricing Plans", columnType: "pricing", description: "Public pricing tiers and model" },
  "revenue.estimate": { label: "Revenue Est.", columnType: "metric", description: "Estimated revenue range" },
  "revenue.fact": { label: "Revenue Fact", columnType: "metric", description: "Self-reported or verified revenue" },
  "engine.primary": { label: "Growth Engine", columnType: "analysis", description: "Primary acquisition engine" },
  "search.overview": { label: "SEO Overview", columnType: "seo", description: "Organic search visibility" },
  "search.backlinks": { label: "Backlinks", columnType: "seo", description: "Referring domains and backlinks" },
  "ads.libraries": { label: "Ad Libraries", columnType: "ads", description: "Active paid ad creatives" },
  "stack.fingerprint": { label: "Tech Stack", columnType: "tech", description: "Detected frontend, analytics, and payments" },
  "team_data.headcount": { label: "Team Size", columnType: "team", description: "Public team headcount" },
  "reviews.sentiment": { label: "Reviews", columnType: "reviews", description: "Customer review sentiment" },
  "admission.identity": { label: "Positioning", columnType: "analysis", description: "Site headline and summary" },
};

export const LOCAL_MATRIX_PRESETS: readonly ComparisonColumnPreset[] = [
  {
    id: "overview",
    label: "Growth Overview",
    columns: ["traffic.visits", "pricing.plans", "engine.primary", "revenue.estimate"],
  },
  {
    id: "acquisition",
    label: "Acquisition & SEO",
    columns: ["traffic.visits", "traffic.channels", "search.overview", "search.backlinks", "ads.libraries"],
  },
  {
    id: "monetization",
    label: "Pricing & Stack",
    columns: ["pricing.plans", "stack.fingerprint", "team_data.headcount", "admission.identity"],
  },
];

export const DISPOSITION_LABELS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "core_rival", label: "Core Rivals" },
  { id: "reference", label: "Reference" },
  { id: "due_diligence", label: "Due Diligence" },
  { id: "dismissed", label: "Dismissed" },
];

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

function summarizeCellValue(question: string, value: unknown, statement: string | null): string | null {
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
      if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M/mo`;
      if (num >= 1_000) return `${Math.round(num / 1_000)}k/mo`;
      return `${num}/mo`;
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
    watchedHosts?: ReadonlySet<string>;
  },
): {
  columns: ComparisonMatrixColumn[];
  rows: ComparisonMatrixRow[];
  dispositionTabs: ComparisonDispositionTab[];
  presets: ComparisonColumnPreset[];
} {
  const snapshot = project.matrix_snapshot;
  const preset =
    LOCAL_MATRIX_PRESETS.find((p) => p.id === options.activePresetId) ?? LOCAL_MATRIX_PRESETS[0]!;

  const snapshotColumns = snapshot?.columns ?? [];
  const rawColumnKeys =
    options.activePresetId === "project" && snapshotColumns.length > 0
      ? snapshotColumns
      : [...new Set([...preset.columns, ...snapshotColumns.filter((c) => preset.columns.includes(c))])];

  const columns: ComparisonMatrixColumn[] = rawColumnKeys.map((key) => {
    const meta = COLUMN_METADATA[key];
    return {
      key,
      label: meta?.label ?? key,
      columnType: meta?.columnType ?? "custom",
      description: meta?.description ?? null,
    };
  });

  const allRows = snapshot?.rows ?? [];
  const countsByDisposition = new Map<string, number>();
  for (const row of allRows) {
    if (row.is_self) continue;
    const disp = row.disposition ?? "core_rival";
    countsByDisposition.set(disp, (countsByDisposition.get(disp) ?? 0) + 1);
  }

  const dispositionTabs: ComparisonDispositionTab[] = DISPOSITION_LABELS.map((tab) => ({
    id: tab.id,
    label: tab.label,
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
          display: summarizeCellValue(col.key, rawCell.value, rawCell.statement),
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
      riskIndicator: options.watchedHosts?.has(row.site)
        ? { tone: "info", label: "Watched locally" }
        : null,
      cells: cellMap,
    };
  });

  const presets: ComparisonColumnPreset[] =
    snapshotColumns.length > 0
      ? [
          { id: "project", label: "Project Columns", columns: snapshotColumns },
          ...LOCAL_MATRIX_PRESETS,
        ]
      : [...LOCAL_MATRIX_PRESETS];

  return { columns, rows, dispositionTabs, presets };
}
