// Adapts local SQLite knowledge-base records into @quietwinners/renderer view models.
import {
  findingIsFresh,
  type Registry,
  type StoredEvidence,
  type StoredFinding,
  type StoredPlan,
  type StoredTeardown,
} from "@quietwinners/core";
import type {
  ConnectionStatus,
  DashboardData,
  KnowledgeBaseData,
  KnowledgeEvidence,
  KnowledgeFinding,
  ScoreKey,
  TeardownData,
  TeardownEvidence,
  TeardownFigure,
  TeardownKeyFacts,
  TeardownScorecard,
} from "@quietwinners/renderer";

import type { SiteSummaryRow, TeardownSummaryRow } from "../storage/sqlite.js";

function mapScorecard(raw: Record<string, unknown> | null): TeardownScorecard | null {
  if (!raw) return null;
  const keyMap: Record<string, ScoreKey> = {
    demand_validation: "market",
    growth_validation: "traffic",
    entry_room: "defensibility",
    playbook_learnability: "replication",
    build_ease: "monetization",
  };
  const scores: TeardownScorecard["scores"] = {};
  const notes: Partial<Record<ScoreKey, string>> = {};
  const numericValues: number[] = [];

  for (const [srcKey, targetKey] of Object.entries(keyMap)) {
    const entry = raw[srcKey];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as { rank?: unknown; sentinel?: unknown; basis?: unknown; refs?: unknown };
    const refs = Array.isArray(obj.refs) ? obj.refs.map(String) : undefined;
    if (typeof obj.rank === "number" && Number.isFinite(obj.rank)) {
      numericValues.push(obj.rank);
      scores[targetKey] = {
        score: obj.rank,
        note: typeof obj.basis === "string" ? obj.basis : undefined,
        refs,
      };
    } else {
      scores[targetKey] = {
        score: "not_found",
        note: typeof obj.basis === "string" ? obj.basis : undefined,
        refs,
      };
    }
    if (typeof obj.basis === "string" && obj.basis.trim()) {
      notes[targetKey] = obj.basis;
    }
  }

  if (!Object.keys(scores).length) return null;
  const composite = numericValues.length
    ? Math.round((numericValues.reduce((a, b) => a + b, 0) / numericValues.length) * 10) / 10
    : null;
  return { composite, scores, notes };
}

function mapKeyFacts(raw: Record<string, unknown>): TeardownKeyFacts | null {
  const out: TeardownKeyFacts = {};
  const pick = (k: string) => {
    const item = raw[k];
    return item && typeof item === "object" ? (item as Record<string, unknown>) : null;
  };

  const visits = pick("monthly_visits");
  if (visits) {
    const val = visits.value;
    const num =
      typeof val === "number"
        ? val
        : val && typeof val === "object" && typeof (val as { low?: unknown }).low === "number"
          ? Number((val as { low: number }).low)
          : null;
    out.visits = {
      value: num,
      as_of: typeof visits.as_of === "string" ? visits.as_of : null,
      refs: Array.isArray(visits.evidence) ? visits.evidence.map(String) : undefined,
    };
  }

  const revenue = pick("revenue");
  if (revenue) {
    const val = revenue.value;
    const range = val && typeof val === "object" ? (val as Record<string, unknown>) : null;
    out.revenue = {
      value: typeof val === "number" ? val : null,
      low: range && typeof range.low === "number" ? range.low : null,
      high: range && typeof range.high === "number" ? range.high : null,
      unit: range && typeof range.currency === "string" ? range.currency.toLowerCase() : null,
      per: range && typeof range.period === "string" ? range.period : null,
      text: typeof revenue.statement === "string" ? revenue.statement : null,
      as_of: typeof revenue.as_of === "string" ? revenue.as_of : null,
      refs: Array.isArray(revenue.evidence) ? revenue.evidence.map(String) : undefined,
    };
  }

  const engine = pick("engine");
  if (engine) {
    out.engine = {
      primary: typeof engine.value === "string" ? engine.value : null,
      note: typeof engine.statement === "string" ? engine.statement : null,
      refs: Array.isArray(engine.evidence) ? engine.evidence.map(String) : undefined,
    };
  }

  const dep = pick("top_dependency");
  if (dep) {
    out.dependency = {
      text: typeof dep.statement === "string" ? dep.statement : null,
      refs: Array.isArray(dep.evidence) ? dep.evidence.map(String) : undefined,
    };
  }

  return Object.keys(out).length ? out : null;
}

function mapEvidenceItem(e: StoredEvidence): TeardownEvidence {
  const line = e.line ?? {};
  const quote = typeof line.quote === "string" ? line.quote : null;
  const steps = Array.isArray(line.steps) ? line.steps.map(String).join(" ") : null;
  return {
    id: e.no,
    title: typeof line.title === "string" ? line.title : null,
    url: e.url ?? (typeof line.url === "string" ? line.url : null),
    source: typeof line.source_name === "string" ? line.source_name : e.source,
    type: e.kind,
    date:
      typeof line.published_at === "string"
        ? line.published_at
        : typeof line.observed_at === "string"
          ? line.observed_at
          : null,
    as_of: typeof line.observed_at === "string" ? line.observed_at : null,
    quote,
    excerpt: quote ?? steps,
    claim_type: e.check === "verified" ? "verified" : null,
  };
}

export function toRendererTeardown(
  teardown: StoredTeardown,
  evidence: readonly StoredEvidence[],
): TeardownData {
  const citedSet = new Set(teardown.evidenceNos);
  const filteredEv = citedSet.size
    ? evidence.filter((e) => citedSet.has(e.no))
    : evidence;

  return {
    id: teardown.id,
    site: teardown.host,
    host: teardown.host,
    title: teardown.onePager.headline || `${teardown.host} Teardown`,
    language: teardown.language,
    created_at: teardown.createdAt,
    plan_id: teardown.planId,
    one_pager: teardown.onePager,
    key_facts: mapKeyFacts(teardown.keyFacts),
    scorecard: mapScorecard(teardown.scorecard),
    chapters: teardown.chapters.map((ch) => ({
      key: ch.key,
      title: ch.title,
      subtitle: ch.subtitle ?? null,
      sections: ch.sections.map((s) => ({
        heading: s.heading,
        body: s.body,
        takeaway: s.takeaway ?? null,
      })),
    })),
    figures: teardown.figures as unknown as TeardownFigure[],
    data_blocks: teardown.dataBlocks as TeardownData["data_blocks"],
    evidence: filteredEv.map(mapEvidenceItem),
    coverage: {
      answered: teardown.coverage.questionsAnswered,
      total: teardown.coverage.questionsTotal,
      missing: teardown.coverage.missing,
    },
  };
}

export function toDashboardData(params: {
  sites: readonly SiteSummaryRow[];
  teardowns: readonly TeardownSummaryRow[];
  connection: ConnectionStatus;
}): DashboardData {
  return {
    title: "Quiet Winners — Local Knowledge Base",
    subtitle: "Private site knowledge bases and saved teardowns stored locally in SQLite.",
    connection: params.connection,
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

export function toKnowledgeBaseData(params: {
  host: string;
  registry: Registry;
  findings: readonly StoredFinding[];
  evidence: readonly StoredEvidence[];
  plans: readonly StoredPlan[];
  teardowns: readonly TeardownSummaryRow[];
  connection: ConnectionStatus;
  now?: Date;
}): KnowledgeBaseData {
  const now = params.now ?? new Date();
  const validFindings = params.findings.filter((f) => f.state === "valid");

  const mappedFindings: KnowledgeFinding[] = validFindings.map((f) => {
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

  const mappedEvidence: KnowledgeEvidence[] = params.evidence.map((e) => {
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
    title: `${params.host} — Knowledge Base`,
    connection: params.connection,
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
