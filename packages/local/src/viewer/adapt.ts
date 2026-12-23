// Adapts records of the local store to what @quietwinners/renderer shows.
import {
  evidenceInfo,
  evidenceVisibility,
  findingIsFresh,
  type Registry,
  type StoredEvidence,
  type StoredFinding,
  type StoredPlan,
  type StoredTeardown,
} from "@quietwinners/core";
import type {
  DashboardData,
  SiteResearchData,
  SiteResearchEvidence,
  SiteResearchFinding,
} from "@quietwinners/renderer";
import type { TeardownEvidence } from "@quietwinners/renderer/report/fromTeardown";
import type { SavedTeardown } from "@quietwinners/renderer/report/savedTeardown";

import type { LocalEvidenceImages } from "../storage/localEvidenceImages.js";
import type { SiteSummaryRow, TeardownSummaryRow } from "../storage/sqlite.js";

const numberOf = (evidenceNo: string) => Number(evidenceNo.slice(1));

function toTeardownEvidence({
  no,
  kind,
  line,
  url,
  check,
  source,
}: StoredEvidence): TeardownEvidence {
  const text = (value: unknown) => (typeof value === "string" && value ? value : null);
  const info = evidenceInfo({ ...line, kind, url: url ?? line.url });
  return {
    id: no,
    kind,
    quote: info.quote,
    quote_lang: text(line.quote_lang),
    source_name: info.source_name ?? null,
    url: info.url,
    title: info.title ?? null,
    visibility: evidenceVisibility(line, { check, source }),
    published_at: info.published_at,
    observed_at: info.observed_at ?? null,
    // Only what an agent handed in was checked; the rest this server collected itself
    check: source === "host" && check !== "rejected" ? check : null,
  };
}

/** A stored teardown as the report page reads it, with the evidence it shows. */
export function toSavedTeardown(
  teardown: StoredTeardown,
  evidence: readonly StoredEvidence[],
): SavedTeardown {
  const shown = new Set(teardown.evidenceNos);
  return {
    id: teardown.id,
    site: teardown.host,
    language: teardown.language,
    created_at: teardown.createdAt,
    coverage: teardown.coverage,
    one_pager: { ...teardown.onePager },
    key_facts: teardown.keyFacts,
    scorecard: teardown.scorecard,
    chapters: teardown.chapters,
    figures: teardown.figures,
    timeline: teardown.timeline ?? [],
    data_blocks: teardown.dataBlocks,
    evidence: evidence
      .filter(({ no }) => shown.has(no))
      .sort((a, b) => numberOf(a.no) - numberOf(b.no))
      .map(toTeardownEvidence),
  };
}

/** Paths of the images the figures of a teardown show. */
export function imagePathsOf({ figures }: Pick<StoredTeardown, "figures">): string[] {
  const paths = figures.flatMap(({ figure }) => {
    const { asset } = (figure ?? {}) as { asset?: { path?: unknown } };
    return typeof asset?.path === "string" ? [asset.path] : [];
  });
  return [...new Set(paths)];
}

/** The same images as data URLs by path, for a report that has to stand on its own. */
export async function embeddedImages(
  teardown: Pick<StoredTeardown, "figures">,
  images: Pick<LocalEvidenceImages, "read">,
): Promise<Map<string, string>> {
  const embedded = new Map<string, string>();
  for (const path of imagePathsOf(teardown)) {
    const image = await images.read(path);
    if (image)
      embedded.set(path, `data:${image.contentType};base64,${image.bytes.toString("base64")}`);
  }
  return embedded;
}

export function toDashboardData(params: {
  sites: readonly SiteSummaryRow[];
  teardowns: readonly TeardownSummaryRow[];
}): DashboardData {
  return {
    connection: null,
    sites: params.sites.map((s) => ({
      site: s.host,
      host: s.host,
      findingCount: s.findingsCount,
      teardownCount: s.teardownsCount,
      updatedAt: s.latestActivityAt,
      href: `/sites/${encodeURIComponent(s.host)}`,
    })),
    teardowns: params.teardowns.map((t) => ({
      id: t.id,
      site: t.host,
      title: t.headline || `${t.host} (${t.mode ?? "custom"})`,
      headline: t.headline || null,
      language: t.language,
      created_at: t.createdAt,
      chapter_count: t.chapterCount,
      figure_count: t.figureCount,
      href: `/teardowns/${encodeURIComponent(t.id)}`,
    })),
    generatedAt: new Date().toISOString(),
  };
}

export function toSiteResearchData(params: {
  host: string;
  registry: Registry;
  findings: readonly StoredFinding[];
  evidence: readonly StoredEvidence[];
  plans: readonly StoredPlan[];
  teardowns: readonly TeardownSummaryRow[];
  now?: Date;
}): SiteResearchData {
  const now = params.now ?? new Date();
  const validFindings = params.findings.filter((f) => f.state === "valid");

  const mappedFindings: SiteResearchFinding[] = validFindings.map((f) => {
    const qInfo = params.registry.questions.get(f.question);
    const unit = qInfo?.unit ?? f.question.split(".")[0] ?? "general";
    const unitRaw = params.registry.raw.units[unit];
    const fresh = findingIsFresh(params.registry, f, now);
    return {
      id: f.findingId,
      unit,
      unitTitle: unitRaw?.title ?? unit,
      question: f.question,
      questionTitle: qInfo?.title ?? f.question,
      layer: f.layer === "official" ? "official" : "local",
      status: f.status === "supported" ? "answered" : f.status,
      freshness: fresh ? "fresh" : "stale",
      asOf: f.asOf,
      value: f.value,
      statement: f.statement,
      claimType: f.claimType,
      evidenceIds: f.evidenceNos,
    };
  });

  const mappedEvidence: SiteResearchEvidence[] = params.evidence.map((e) => {
    const line = e.line ?? {};
    const quote = typeof line.quote === "string" ? line.quote : null;
    const steps = Array.isArray(line.steps) ? line.steps.map(String).join(" ") : null;
    return {
      id: e.no,
      title: typeof line.title === "string" ? line.title : null,
      url: e.url ?? (typeof line.url === "string" ? line.url : null),
      source: typeof line.source_name === "string" ? line.source_name : e.source,
      date:
        typeof line.published_at === "string"
          ? line.published_at
          : typeof line.observed_at === "string"
            ? line.observed_at
            : null,
      excerpt: quote ?? steps,
      layer: e.layer === "official" ? "official" : "local",
    };
  });

  return {
    site: params.host,
    host: params.host,
    connection: null,
    findings: mappedFindings,
    evidence: mappedEvidence,
    plans: params.plans.map((p) => ({
      id: p.id,
      preset: p.mode,
      status: p.status,
      createdAt: p.createdAt,
      questionCount: Object.keys(p.scope.required).length,
    })),
    teardowns: params.teardowns.map((t) => ({
      id: t.id,
      site: t.host,
      title: t.headline || `${t.host} (${t.mode ?? "custom"})`,
      headline: t.headline || null,
      language: t.language,
      created_at: t.createdAt,
      chapter_count: t.chapterCount,
      figure_count: t.figureCount,
      href: `/teardowns/${encodeURIComponent(t.id)}`,
    })),
    dashboardHref: "/",
    generatedAt: now.toISOString(),
  };
}
