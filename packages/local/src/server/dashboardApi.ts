// Read and mutation helpers backing the local web dashboard JSON API (/api/*).
// Secrets (cloud tokens and BYOK API keys) are strictly write-only and never echoed back.
import {
  McpToolError,
  OFFICIAL_BYOK_PROVIDERS,
  checkAnalyzableHost,
  linkedPlaybookIds,
  normalizeHost,
  validateProviderQuestionOverrides,
  type McpToolName,
  type McpToolOutcome,
  type OfficialByokProviderId,
  type PlaybookAppliesTo,
  type PlaybookAuditReport,
  type PlaybookContent,
  type StoredFinding,
  type StoredPrivatePlaybookSummary,
  type StoredProvidersConfig,
} from "@quietwinners/core";
import type {
  PlaybookDetailData,
  PlaybookRelatedData,
  PlaybookSummaryData,
  PlaybookTagData,
  SiteLiveFindingItem,
  SiteLiveMetricItem,
  SiteTimelineItem,
  WorkspaceEvidenceRef,
} from "@quietwinners/renderer";

import {
  clearStoredToken,
  normalizeEndpointForComparison,
  readStoredConfig,
  resolveExpectedEnvApiUrl,
  writeStoredConfig,
} from "../config.js";
import {
  buildEffectiveRedactedProvidersStatus,
  OFFICIAL_BYOK_ENV_VARS,
  ProvidersConfigError,
  resolveByokCredentials,
} from "../providers/configStore.js";
import { validateByokBaseUrl, validateEndpointUrl } from "../providers/httpHelpers.js";
import type { LocalRuntime } from "../runtime.js";
import { LocalPlaybookStore } from "../storage/localPlaybooks.js";
import type { StoredSiteDiff } from "../storage/sqlite.js";

const BYOK_DISPLAY_NAMES: Readonly<Record<OfficialByokProviderId, string>> = {
  similarweb: "Similarweb",
  ahrefs: "Ahrefs",
  semrush: "Semrush",
  firecrawl: "Firecrawl",
  tavily: "Tavily",
};

const VALID_BYOK_SET = new Set<string>(OFFICIAL_BYOK_PROVIDERS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function safeDispatch(
  runtime: LocalRuntime,
  name: McpToolName,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  try {
    return await runtime.dispatch(name, args);
  } catch (err) {
    if (err instanceof McpToolError) return err.toOutcome();
    throw err;
  }
}

export interface LocalUiPreferences {
  activeProjectId: string | null;
  projectColors: Record<string, string>;
  lastVisitedAt: string | null;
}

export function readUiPreferences(runtime: LocalRuntime): LocalUiPreferences {
  const raw = runtime.siteResearch.getMetaJson<Partial<LocalUiPreferences>>("local_ui_preferences", {});
  return {
    activeProjectId: typeof raw.activeProjectId === "string" ? raw.activeProjectId : null,
    projectColors: isRecord(raw.projectColors)
      ? Object.fromEntries(
          Object.entries(raw.projectColors).filter(
            ([, v]) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v),
          ) as Array<[string, string]>,
        )
      : {},
    lastVisitedAt: typeof raw.lastVisitedAt === "string" ? raw.lastVisitedAt : null,
  };
}

export function updateUiPreferences(
  runtime: LocalRuntime,
  patch: Record<string, unknown>,
): LocalUiPreferences {
  const current = readUiPreferences(runtime);
  const next: LocalUiPreferences = { ...current };
  if ("activeProjectId" in patch) {
    next.activeProjectId =
      typeof patch.activeProjectId === "string" && patch.activeProjectId.trim()
        ? patch.activeProjectId.trim()
        : null;
  }
  if (isRecord(patch.projectColors)) {
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(patch.projectColors)) {
      if (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v)) {
        cleaned[k] = v;
      }
    }
    next.projectColors = cleaned;
  }
  if (typeof patch.lastVisitedAt === "string" && patch.lastVisitedAt.trim()) {
    next.lastVisitedAt = patch.lastVisitedAt.trim();
  }
  runtime.siteResearch.setMetaJson("local_ui_preferences", next);
  return next;
}

function mapStoredDiffToTimelineItem(
  diff: StoredSiteDiff,
  evidenceMap?: ReadonlyMap<string, WorkspaceEvidenceRef>,
): SiteTimelineItem {
  const evidence: WorkspaceEvidenceRef[] = diff.evidenceNos
    .map((no) => evidenceMap?.get(no) ?? { id: no, ref: no, label: no })
    .filter(Boolean);
  return {
    id: diff.id,
    host: diff.host,
    siteHref: `/sites/${encodeURIComponent(diff.host)}`,
    diffType: diff.diffType,
    questionOrMetric: diff.question,
    period: diff.dataMonth,
    occurredAt: diff.createdAt,
    summary: diff.summary,
    beforeText: typeof diff.detail?.before_statement === "string" ? diff.detail.before_statement : null,
    afterText: typeof diff.detail?.after_statement === "string" ? diff.detail.after_statement : null,
    variantKind: diff.variantKind,
    structuredDiff: diff.structuredDiff,
    objectiveInsight:
      "Recorded locally during a teardown or site research comparison re-run (no local background daemon).",
    source: "local",
    archived: diff.archivedAt !== null,
    evidence,
  };
}

function formatNumericMetric(val: unknown): string | null {
  const num =
    typeof val === "number"
      ? val
      : isRecord(val) && typeof val.low === "number"
        ? val.low
        : null;
  if (num === null || !Number.isFinite(num)) return null;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${Math.round(num / 1_000)}k`;
  return String(num);
}

function buildMetricsFromFindings(
  findings: readonly StoredFinding[],
  evidenceMap: ReadonlyMap<string, WorkspaceEvidenceRef>,
): SiteLiveMetricItem[] {
  const latest = new Map<string, StoredFinding>();
  for (const f of findings) {
    if (f.state !== "valid") continue;
    latest.set(f.question, f);
  }
  const metrics: SiteLiveMetricItem[] = [];
  const visits = latest.get("traffic.visits");
  if (visits) {
    const formatted = formatNumericMetric(visits.value) ?? visits.statement.slice(0, 40);
    metrics.push({
      id: "traffic.visits",
      label: "Monthly Visits",
      value: formatted,
      period: visits.asOf.slice(0, 7),
      source: visits.layer === "official" ? "official" : "local",
      evidence: visits.evidenceNos.map((no) => evidenceMap.get(no) ?? { id: no, ref: no, label: no }),
    });
  }
  const rev = latest.get("revenue.fact") ?? latest.get("revenue.estimate");
  if (rev) {
    metrics.push({
      id: rev.question,
      label: "Revenue",
      value: rev.statement.slice(0, 48),
      period: rev.asOf.slice(0, 7),
      source: rev.layer === "official" ? "official" : "local",
      evidence: rev.evidenceNos.map((no) => evidenceMap.get(no) ?? { id: no, ref: no, label: no }),
    });
  }
  const engine = latest.get("engine.primary");
  if (engine) {
    metrics.push({
      id: "engine.primary",
      label: "Primary Engine",
      value: typeof engine.value === "string" ? engine.value : engine.statement.slice(0, 40),
      period: engine.asOf.slice(0, 7),
      source: engine.layer === "official" ? "official" : "local",
      evidence: engine.evidenceNos.map((no) => evidenceMap.get(no) ?? { id: no, ref: no, label: no }),
    });
  }
  const pricing = latest.get("pricing.plans");
  if (pricing) {
    const plansCount = Array.isArray(pricing.value) ? `${pricing.value.length} tiers` : pricing.statement.slice(0, 40);
    metrics.push({
      id: "pricing.plans",
      label: "Pricing",
      value: plansCount,
      period: pricing.asOf.slice(0, 7),
      source: pricing.layer === "official" ? "official" : "local",
      evidence: pricing.evidenceNos.map((no) => evidenceMap.get(no) ?? { id: no, ref: no, label: no }),
    });
  }
  return metrics;
}

export async function buildBootstrapPayload(
  runtime: LocalRuntime,
  authRequired: boolean,
): Promise<Record<string, unknown>> {
  const projectsOutcome = await safeDispatch(runtime, "get_my_projects", {
    include_matrix: true,
    logs_limit: 50,
  });
  const projects =
    projectsOutcome.type === "ok" && Array.isArray(projectsOutcome.value.projects)
      ? projectsOutcome.value.projects
      : [];
  const sites = runtime.siteResearch.listSites();
  const teardowns = runtime.siteResearch.listTeardowns();
  const allDisps = runtime.siteResearch.listAllProjectDispositions();
  const referencesByHost: Record<
    string,
    Array<{ projectId: string; projectName: string; status: string }>
  > = {};
  for (const disp of allDisps) {
    const list = referencesByHost[disp.host] ?? [];
    list.push({
      projectId: disp.projectId,
      projectName: disp.projectName,
      status: disp.status,
    });
    referencesByHost[disp.host] = list;
  }

  const localPlaybooks = runtime.ports.playbooks
    ? await runtime.ports.playbooks.searchLocalPlaybooks({
        limit: Number.MAX_SAFE_INTEGER,
        includeSuperseded: true,
      })
    : [];
  const watches = runtime.siteResearch.listLocalWatches({ includeStopped: false });
  const diffs = runtime.siteResearch.listSiteDiffs({ includeArchived: false, limit: 200 });
  const prefs = readUiPreferences(runtime);
  const connected = runtime.remote.isConnected();

  return {
    connection: {
      connected,
      label: connected ? "Quiet Winners connected" : "Offline local mode",
      apiUrl: runtime.config.apiUrl,
    },
    schemaVersion: runtime.siteResearch.getSchemaVersion(),
    dbPath: runtime.config.dbPath,
    playbooksDir: runtime.config.playbooksDir,
    authRequired,
    projects,
    projectColors: prefs.projectColors,
    activeProjectId: prefs.activeProjectId,
    sites,
    teardowns,
    referencesByHost,
    playbooksCount: localPlaybooks.length,
    watchesCount: watches.length,
    diffsCount: diffs.length,
  };
}

export async function buildSiteDetailPayload(
  runtime: LocalRuntime,
  rawHost: string,
): Promise<Record<string, unknown> | null> {
  const normalized = normalizeHost(rawHost) ?? rawHost.trim().toLowerCase();
  const canonicalHost = runtime.siteResearch.resolveCanonicalHost(normalized);
  const [findings, evidence] = await Promise.all([
    runtime.siteResearch.getFindings(canonicalHost),
    runtime.siteResearch.getEvidence(canonicalHost),
  ]);
  const plans = runtime.siteResearch.listPlans(canonicalHost);
  const teardowns = runtime.siteResearch.listTeardowns(canonicalHost);
  const diffs = runtime.siteResearch.listSiteDiffs({
    host: canonicalHost,
    includeArchived: true,
    limit: 100,
  });
  const watch = runtime.siteResearch.getLocalWatchByHost(canonicalHost);
  const referencedBy = runtime.siteResearch
    .listAllProjectDispositions()
    .filter((d) => d.host === canonicalHost)
    .map((d) => ({
      projectId: d.projectId,
      projectName: d.projectName,
      status: d.status,
    }));

  if (
    !findings.length &&
    !evidence.length &&
    !plans.length &&
    !teardowns.length &&
    !diffs.length &&
    !watch &&
    !referencedBy.length
  ) {
    return null;
  }

  const evidenceItems: WorkspaceEvidenceRef[] = evidence.map((e) => {
    const line = e.line ?? {};
    const quote = typeof line.quote === "string" ? line.quote : null;
    const steps = Array.isArray(line.steps) ? line.steps.map(String).join(" ") : null;
    return {
      id: e.no,
      ref: e.no,
      label: typeof line.title === "string" && line.title.trim() ? line.title : e.no,
      url: e.url ?? (typeof line.url === "string" ? line.url : null),
      source: typeof line.source_name === "string" ? line.source_name : e.source,
      asOf: typeof line.observed_at === "string" ? line.observed_at : null,
      excerpt: quote ?? steps,
    };
  });
  const evidenceMap = new Map(evidenceItems.map((e) => [e.id!, e]));

  const validFindings = findings.filter((f) => f.state === "valid");
  const mappedFindings: SiteLiveFindingItem[] = validFindings.map((f) => {
    const qInfo = runtime.registry.questions.get(f.question);
    const unitKey = qInfo?.unit ?? f.question.split(".")[0] ?? "general";
    const unitTitle = runtime.registry.raw.units[unitKey]?.title ?? unitKey;
    return {
      id: f.findingId,
      question: f.question,
      label: qInfo?.title ?? f.question,
      summary: f.statement,
      section: unitTitle,
      source: f.layer === "official" ? "official" : "local",
      period: f.asOf.slice(0, 7),
      displayValue: typeof f.value === "string" ? f.value : null,
      evidence: f.evidenceNos.map((no) => evidenceMap.get(no) ?? { id: no, ref: no, label: no }),
    };
  });

  const metrics = buildMetricsFromFindings(validFindings, evidenceMap);
  const mappedDiffs = diffs.map((d) => mapStoredDiffToTimelineItem(d, evidenceMap));

  return {
    host: normalized,
    canonicalHost,
    findings: mappedFindings,
    metrics,
    evidence: evidenceItems,
    diffs: mappedDiffs,
    teardowns,
    plans: plans.map((p) => ({
      id: p.id,
      mode: p.mode,
      status: p.status,
      createdAt: p.createdAt,
      questionCount: Object.keys(p.scope.required).length,
    })),
    watch: watch
      ? {
          watchId: watch.watchId,
          status: watch.status,
          accountPinned: watch.accountPinned,
          projectIds: watch.projectIds,
        }
      : null,
    referencedBy,
  };
}

const SAFE_LOCAL_PLAYBOOK_PATH_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export function isValidPlaybookPathId(raw: string): boolean {
  return (
    raw.length >= 1 &&
    raw.length <= 80 &&
    SAFE_LOCAL_PLAYBOOK_PATH_ID.test(raw) &&
    !raw.includes("..")
  );
}

function stripPlaybookExt(fileName: string): string {
  return fileName.replace(/\.(?:ya?ml|md)$/i, "");
}

function buildLocalPlaybookTags(
  catalogTags: readonly string[],
): PlaybookTagData[] {
  const seen = new Set<string>();
  const out: PlaybookTagData[] = [];
  for (const tag of catalogTags) {
    const cleaned = tag.trim();
    const dedupKey = cleaned.toLowerCase();
    if (!dedupKey || seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push({ key: cleaned, label: cleaned.replace(/_/g, " ") });
  }
  return out;
}

export async function buildPlaybooksListPayload(
  runtime: LocalRuntime,
): Promise<{
  playbooksDir: string;
  items: PlaybookSummaryData[];
  audit: PlaybookAuditReport | null;
}> {
  const [summaries, privateSummaries, audit] = await Promise.all([
    runtime.ports.playbooks
      ? runtime.ports.playbooks.searchLocalPlaybooks({
          limit: Number.MAX_SAFE_INTEGER,
          includeSuperseded: true,
        })
      : Promise.resolve([]),
    runtime.ports.privatePlaybooks
      ? runtime.ports.privatePlaybooks.listPrivatePlaybooks({
          includeArchived: false,
          includeSuperseded: true,
        })
      : Promise.resolve([]),
    runtime.ports.privatePlaybooks
      ? runtime.ports.privatePlaybooks.auditPrivatePlaybooks(
          runtime.ports.clock.now().toISOString(),
        )
      : Promise.resolve(null),
  ]);

  const privateBySlug = new Map<string, StoredPrivatePlaybookSummary>();
  const privateById = new Map<string, StoredPrivatePlaybookSummary>();
  for (const priv of privateSummaries) {
    privateById.set(priv.privatePlaybookId, priv);
    if (priv.location) {
      privateBySlug.set(stripPlaybookExt(priv.location), priv);
    }
  }

  const items: PlaybookSummaryData[] = summaries.map((p) => {
    const priv =
      privateBySlug.get(p.playbookId) ??
      privateById.get(p.playbookId) ??
      privateById.get(`local_pb_${p.playbookId}`);
    return {
      id: priv?.privatePlaybookId ?? p.playbookId,
      slug: p.playbookId,
      title: p.title,
      summary: p.summary,
      version: priv?.baseVersion ?? null,
      source: "local",
      href: `/playbooks/${encodeURIComponent(p.playbookId)}`,
      tags: buildLocalPlaybookTags(p.tags),
      customTags: priv?.customTags ?? [],
      conditions: p.conditions,
      entryKind: p.entryKind,
      knowledgeStatus: p.knowledgeStatus,
      evidenceLevel: p.evidenceLevel,
      stepsCount: p.stepsCount,
      updatedAt: p.updatedAt,
    };
  });

  return {
    playbooksDir: runtime.config.playbooksDir,
    items,
    audit,
  };
}

/** Names for the playbooks this one links to. Official ids have no local copy, so they are left out. */
async function relatedPlaybookNames(
  runtime: LocalRuntime,
  content: PlaybookContent,
): Promise<Record<string, PlaybookRelatedData>> {
  const ids = new Set(linkedPlaybookIds(content));
  if (ids.size === 0 || !runtime.ports.privatePlaybooks) return {};
  const all = await runtime.ports.privatePlaybooks.listPrivatePlaybooks({
    includeArchived: true,
    includeSuperseded: true,
  });
  return Object.fromEntries(
    all
      .filter((item) => ids.has(item.privatePlaybookId))
      .map((item) => [
        item.privatePlaybookId,
        { title: item.title, summary: item.summary, tags: buildLocalPlaybookTags(item.tags) },
      ]),
  );
}

export async function buildPlaybookDetailPayload(
  runtime: LocalRuntime,
  playbookId: string,
): Promise<{
  playbook: PlaybookSummaryData;
  detail: PlaybookDetailData;
  related: Record<string, PlaybookRelatedData>;
  content: PlaybookContent;
  appliesTo: PlaybookAppliesTo;
  baseVersion: number;
  location: string | null;
} | null> {
  if (!isValidPlaybookPathId(playbookId)) return null;

  const privateLoaded = runtime.ports.privatePlaybooks
    ? await runtime.ports.privatePlaybooks.getPrivatePlaybook(playbookId)
    : null;

  if (privateLoaded) {
    const slug = privateLoaded.location
      ? stripPlaybookExt(privateLoaded.location)
      : privateLoaded.privatePlaybookId;
    const playbook: PlaybookSummaryData = {
      id: privateLoaded.privatePlaybookId,
      slug,
      title: privateLoaded.title,
      summary: privateLoaded.summary,
      version: privateLoaded.baseVersion,
      source: "local",
      href: `/playbooks/${encodeURIComponent(slug)}`,
      tags: buildLocalPlaybookTags(privateLoaded.tags),
      customTags: privateLoaded.customTags,
      conditions: privateLoaded.conditions,
      entryKind: privateLoaded.entryKind,
      knowledgeStatus: privateLoaded.knowledgeStatus,
      evidenceLevel: privateLoaded.evidenceLevel,
      stepsCount: privateLoaded.content.how_to.steps.length,
      updatedAt: privateLoaded.updatedAt,
    };
    const detail: PlaybookDetailData = {
      content: privateLoaded.content,
      appliesTo: privateLoaded.appliesTo,
      bodyMarkdown: privateLoaded.bodyMarkdown,
      examples: [],
    };
    return {
      playbook,
      detail,
      related: await relatedPlaybookNames(runtime, privateLoaded.content),
      content: privateLoaded.content,
      appliesTo: privateLoaded.appliesTo,
      baseVersion: privateLoaded.baseVersion,
      location: privateLoaded.location,
    };
  }

  if (!runtime.ports.playbooks) return null;
  const loaded = await runtime.ports.playbooks.getLocalPlaybook(playbookId);
  if (!loaded) return null;

  let privMeta: StoredPrivatePlaybookSummary | undefined;
  if (runtime.ports.privatePlaybooks) {
    const allPrivate = await runtime.ports.privatePlaybooks.listPrivatePlaybooks({
      includeArchived: true,
      includeSuperseded: true,
    });
    privMeta = allPrivate.find(
      (item) =>
        (item.location !== null && stripPlaybookExt(item.location) === loaded.playbookId) ||
        item.privatePlaybookId === loaded.playbookId ||
        item.privatePlaybookId === `local_pb_${loaded.playbookId}`,
    );
  }

  const baseVersion = privMeta?.baseVersion ?? 1;
  const location = privMeta?.location ?? null;
  const playbook: PlaybookSummaryData = {
    id: privMeta?.privatePlaybookId ?? loaded.playbookId,
    slug: loaded.playbookId,
    title: loaded.title,
    summary: loaded.summary,
    version: baseVersion,
    source: "local",
    href: `/playbooks/${encodeURIComponent(loaded.playbookId)}`,
    tags: buildLocalPlaybookTags(loaded.tags),
    customTags: privMeta?.customTags ?? [],
    conditions: loaded.conditions,
    entryKind: loaded.entryKind,
    knowledgeStatus: loaded.knowledgeStatus,
    evidenceLevel: loaded.evidenceLevel,
    stepsCount: loaded.stepsCount,
    updatedAt: loaded.updatedAt,
  };
  const detail: PlaybookDetailData = {
    content: loaded.content,
    appliesTo: loaded.appliesTo,
    bodyMarkdown: loaded.bodyMarkdown,
    examples: [],
  };
  return {
    playbook,
    detail,
    related: await relatedPlaybookNames(runtime, loaded.content),
    content: loaded.content,
    appliesTo: loaded.appliesTo,
    baseVersion,
    location,
  };
}

export async function exportLocalPlaybookPayload(
  runtime: LocalRuntime,
  playbookId: string,
  format: "yaml" | "md",
): Promise<{ fileName: string; content: string } | null> {
  if (!isValidPlaybookPathId(playbookId)) return null;
  const store =
    runtime.ports.playbooks instanceof LocalPlaybookStore
      ? runtime.ports.playbooks
      : runtime.ports.privatePlaybooks instanceof LocalPlaybookStore
        ? runtime.ports.privatePlaybooks
        : null;
  if (!store) return null;
  return store.exportLocalPlaybook(playbookId, format);
}

export async function buildWatchlistPayload(
  runtime: LocalRuntime,
  options: { projectId?: string; includeArchived?: boolean } = {},
): Promise<Record<string, unknown>> {
  const watchListArgs: Record<string, unknown> = {};
  if (options.projectId && !runtime.remote.isConnected()) {
    watchListArgs.project_id = options.projectId;
  }
  const updatesArgs: Record<string, unknown> = {
    limit: 50,
    include_archived: options.includeArchived === true,
  };
  if (options.projectId) {
    updatesArgs.project_id = options.projectId;
  }

  const [listOutcome, updatesOutcome] = await Promise.all([
    safeDispatch(runtime, "get_watchlist", watchListArgs),
    safeDispatch(runtime, "get_watch_updates", updatesArgs),
  ]);

  const listVal =
    listOutcome.type === "ok"
      ? listOutcome.value
      : {
          storage: "local",
          limits: { max_sites: 0, active_sites: 0, cooldown_sites: 0, cooldown_days: 0, next_slot_available_at: null },
          watches: [],
          watch_items: [],
          mute_rules: [],
          monthly_usage: { estimated_monthly_credits: 0, spent_this_month_credits: 0 },
        };

  const rawItems =
    updatesOutcome.type === "ok" && Array.isArray(updatesOutcome.value.items)
      ? (updatesOutcome.value.items as Array<Record<string, unknown>>)
      : [];

  const updates: SiteTimelineItem[] = rawItems.map((item) => {
    const detail = isRecord(item.detail) ? item.detail : null;
    const structuredDiff =
      detail && isRecord(detail.structured_diff) && Array.isArray(detail.structured_diff.rows)
        ? (detail.structured_diff as unknown as SiteTimelineItem["structuredDiff"])
        : null;
    const host = typeof item.host === "string" ? item.host : "unknown";
    const insightObj = isRecord(item.insight) ? item.insight : null;
    return {
      id: String(item.id),
      host,
      siteHref: host !== "unknown" ? `/sites/${encodeURIComponent(host)}` : null,
      diffType: String(item.diff_type ?? "research_updated"),
      questionOrMetric: typeof item.question === "string" ? item.question : null,
      period:
        typeof item.data_month === "string"
          ? item.data_month
          : String(item.created_at ?? "").slice(0, 7) || "2026-12",
      occurredAt: typeof item.created_at === "string" ? item.created_at : null,
      summary: String(item.summary ?? ""),
      beforeText:
        detail && typeof detail.before_statement === "string" ? detail.before_statement : null,
      afterText:
        detail && typeof detail.after_statement === "string" ? detail.after_statement : null,
      variantKind:
        item.variant_kind === "suspected_ab_test" ||
        item.variant_kind === "regional_or_variant_pricing"
          ? item.variant_kind
          : null,
      structuredDiff,
      objectiveInsight:
        insightObj && typeof insightObj.note === "string" ? insightObj.note : null,
      source: listVal.storage === "hosted" && item.diff_source !== "site_diffs" ? "official" : "local",
      archived: item.archived === true,
    };
  });

  const prefs = readUiPreferences(runtime);
  const note =
    listVal.storage === "hosted"
      ? "Connected to Quiet Winners Cloud. Hosted watch alerts are merged with local comparison diffs."
      : "Offline local mode: site_diffs update only when you re-run local teardown comparisons (no background daemon). Connect Quiet Winners Cloud in Settings for scheduled monitoring.";

  return {
    ...listVal,
    updates,
    lastVisitedAt: prefs.lastVisitedAt,
    note,
  };
}

export async function buildSettingsPayload(
  runtime: LocalRuntime,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Record<string, unknown>> {
  const providersConfig = await runtime.providersConfigStore.read();
  const redacted = buildEffectiveRedactedProvidersStatus(providersConfig, env);
  const storedCfg = readStoredConfig(runtime.config.configPath);
  const expectedEnvApiUrl = resolveExpectedEnvApiUrl(env);
  const envTokenApplies =
    normalizeEndpointForComparison(runtime.config.apiUrl) === expectedEnvApiUrl;
  const envToken = envTokenApplies ? (env.QUIETWINNERS_TOKEN?.trim() || null) : null;
  const storedToken = storedCfg.token?.trim() || null;
  const activeToken = runtime.config.token?.trim() || null;
  const connected = runtime.remote.isConnected();
  const tokenSource: "env" | "config" | "none" =
    !connected || !activeToken
      ? "none"
      : storedToken && activeToken === storedToken && activeToken !== envToken
        ? "config"
        : envToken && activeToken === envToken
          ? "env"
          : "config";
  const storedTokenConfigured = Boolean(storedToken);
  const envTokenNotice =
    envToken && storedToken
      ? tokenSource === "config"
        ? "QUIETWINNERS_TOKEN is set in the environment and will take precedence over the saved config token on restart."
        : "QUIETWINNERS_TOKEN is set in the environment and currently overrides the saved config token."
      : null;

  const localWatches = runtime.siteResearch.listLocalWatches({ includeStopped: false });
  const localActiveItems = localWatches.reduce(
    (sum, w) => sum + w.items.filter((i) => i.status === "active").length,
    0,
  );

  let estimatedMonthlyCredits = 0;
  let spentThisMonthCredits = 0;
  let activeWatches = localWatches.length;
  let activeWatchItems = localActiveItems;
  let usageNote = "Offline local mode uses 0 cloud credits.";

  if (runtime.remote.isConnected()) {
    usageNote = "Quiet Winners Cloud connected; check your hosted watchlist for recurring credit usage.";
    try {
      const wl = await runtime.dispatch("get_watchlist", {});
      if (wl.type === "ok") {
        const usage = isRecord(wl.value.monthly_usage) ? wl.value.monthly_usage : null;
        if (usage && typeof usage.estimated_monthly_credits === "number") {
          estimatedMonthlyCredits = usage.estimated_monthly_credits;
        }
        if (usage && typeof usage.spent_this_month_credits === "number") {
          spentThisMonthCredits = usage.spent_this_month_credits;
        }
        if (Array.isArray(wl.value.watches)) activeWatches = wl.value.watches.length;
        if (Array.isArray(wl.value.watch_items)) activeWatchItems = wl.value.watch_items.length;
      }
    } catch {
      // Keep zero fallback if remote endpoint is temporarily unreachable.
    }
  }

  const byokDetails = OFFICIAL_BYOK_PROVIDERS.map((id) => {
    const resolved = resolveByokCredentials(id, providersConfig, env);
    return {
      id,
      displayName: BYOK_DISPLAY_NAMES[id],
      envVar: OFFICIAL_BYOK_ENV_VARS[id],
      enabled: resolved.enabled,
      configured: Boolean(resolved.enabled && resolved.apiKey),
      source: resolved.source,
      baseUrl: resolved.baseUrl ?? null,
    };
  });

  return {
    cloud: {
      connected,
      enabled: providersConfig.cloud?.enabled ?? true,
      apiUrl: runtime.config.apiUrl,
      tokenSource,
      tokenConfigured: connected,
      storedTokenConfigured,
      envTokenNotice,
    },
    monthlyUsage: {
      estimatedMonthlyCredits,
      spentThisMonthCredits,
      activeWatches,
      activeWatchItems,
      note: usageNote,
    },
    providers: redacted,
    byokDetails,
    storage: {
      dbPath: runtime.config.dbPath,
      schemaVersion: runtime.siteResearch.getSchemaVersion(),
      playbooksDir: runtime.config.playbooksDir,
      providersConfigPath: runtime.config.providersConfigPath,
    },
  };
}

export async function applyCloudSettingsUpdate(
  runtime: LocalRuntime,
  body: Record<string, unknown>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ ok: true; settings: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const action = typeof body.action === "string" ? body.action : "save";
  let providersConfig: StoredProvidersConfig;
  try {
    providersConfig = await runtime.providersConfigStore.read();
  } catch (err) {
    if (err instanceof ProvidersConfigError) {
      return { ok: false, status: 400, error: err.message };
    }
    throw err;
  }

  const expectedEnvApiUrl = resolveExpectedEnvApiUrl(env);

  if (action === "disconnect") {
    clearStoredToken(runtime.config.configPath);
    const envToken =
      normalizeEndpointForComparison(runtime.config.apiUrl) === expectedEnvApiUrl
        ? (env.QUIETWINNERS_TOKEN?.trim() || null)
        : null;
    runtime.updateCloudCredentials(envToken, runtime.config.apiUrl);
    return { ok: true, settings: await buildSettingsPayload(runtime, env) };
  }

  if (action === "toggle") {
    const enabled = body.enabled !== false;
    const nextCfg: StoredProvidersConfig = {
      ...providersConfig,
      cloud: {
        ...(providersConfig.cloud ?? { enabled: true }),
        enabled,
      },
    };
    try {
      await runtime.providersConfigStore.write(nextCfg);
    } catch (err) {
      if (err instanceof ProvidersConfigError) {
        return { ok: false, status: 400, error: err.message };
      }
      throw err;
    }
    return { ok: true, settings: await buildSettingsPayload(runtime, env) };
  }

  const rawApiUrl =
    typeof body.apiUrl === "string" && body.apiUrl.trim()
      ? body.apiUrl.trim().replace(/\/+$/, "")
      : runtime.config.apiUrl.replace(/\/+$/, "");
  const endpointCheck = validateEndpointUrl(rawApiUrl);
  if (!endpointCheck.ok) {
    return { ok: false, status: 400, error: endpointCheck.error };
  }
  const normalizedApiUrl = endpointCheck.url;
  const normalizedApiUrlKey = normalizeEndpointForComparison(normalizedApiUrl);

  const newToken = typeof body.token === "string" && body.token.trim() ? body.token.trim() : null;
  const currentStored = readStoredConfig(runtime.config.configPath);
  const prevRuntimeApiUrl = normalizeEndpointForComparison(runtime.config.apiUrl);
  const prevStoredApiUrl = normalizeEndpointForComparison(currentStored.apiUrl);
  const prevProvidersApiUrl = normalizeEndpointForComparison(providersConfig.cloud?.apiUrl);
  const apiUrlChanged =
    normalizedApiUrlKey !== prevRuntimeApiUrl ||
    (prevStoredApiUrl !== undefined && normalizedApiUrlKey !== prevStoredApiUrl) ||
    (prevProvidersApiUrl !== undefined && normalizedApiUrlKey !== prevProvidersApiUrl);

  if (apiUrlChanged && !newToken) {
    // Wipe any previously stored credential when refusing to reuse it across a changed endpoint.
    if (currentStored.token) {
      clearStoredToken(runtime.config.configPath);
      runtime.updateCloudCredentials(null, runtime.config.apiUrl);
    }
    return {
      ok: false,
      status: 400,
      error:
        "Changing the Quiet Winners Cloud endpoint URL clears any stored token and requires providing a token in the same request.",
    };
  }

  const enabled = typeof body.enabled === "boolean" ? body.enabled : (providersConfig.cloud?.enabled ?? true);
  try {
    await runtime.providersConfigStore.write({
      ...providersConfig,
      cloud: {
        ...(providersConfig.cloud ?? { enabled: true }),
        enabled,
        apiUrl: normalizedApiUrl,
      },
    });
  } catch (err) {
    if (err instanceof ProvidersConfigError) {
      return { ok: false, status: 400, error: err.message };
    }
    throw err;
  }

  if (apiUrlChanged) {
    clearStoredToken(runtime.config.configPath);
    writeStoredConfig({ token: newToken!, apiUrl: normalizedApiUrl }, runtime.config.configPath);
    runtime.updateCloudCredentials(newToken!, normalizedApiUrl);
  } else {
    const tokenToStore = newToken ?? currentStored.token;
    if (tokenToStore) {
      writeStoredConfig({ token: tokenToStore, apiUrl: normalizedApiUrl }, runtime.config.configPath);
    } else {
      writeStoredConfig({ apiUrl: normalizedApiUrl }, runtime.config.configPath);
    }
    const envToken =
      normalizedApiUrlKey === expectedEnvApiUrl ? (env.QUIETWINNERS_TOKEN?.trim() || null) : null;
    const effectiveToken = newToken ?? envToken ?? currentStored.token ?? null;
    runtime.updateCloudCredentials(effectiveToken, normalizedApiUrl);
  }

  return { ok: true, settings: await buildSettingsPayload(runtime, env) };
}

export async function applyByokProviderUpdate(
  runtime: LocalRuntime,
  body: Record<string, unknown>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ ok: true; settings: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  let current: StoredProvidersConfig;
  try {
    current = await runtime.providersConfigStore.read();
  } catch (err) {
    if (err instanceof ProvidersConfigError) {
      return { ok: false, status: 400, error: err.message };
    }
    throw err;
  }

  let nextQuestionOverrides = current.questionOverrides ? { ...current.questionOverrides } : {};
  if (body.questionOverrides !== undefined) {
    if (!isRecord(body.questionOverrides)) {
      return { ok: false, status: 400, error: "questionOverrides must be an object mapping question IDs to provider IDs." };
    }
    const candidateOverrides: Record<string, string> = {};
    for (const [q, rawProvider] of Object.entries(body.questionOverrides)) {
      if (typeof rawProvider !== "string" || !rawProvider.trim()) {
        return {
          ok: false,
          status: 400,
          error: `Invalid provider override for question "${q}": expected a non-empty provider ID.`,
        };
      }
      candidateOverrides[q] = rawProvider.trim();
    }
    const activeProviders = await runtime.listProviders();
    const overrideProblems = validateProviderQuestionOverrides(
      candidateOverrides,
      activeProviders,
      runtime.registry.questions,
    );
    if (overrideProblems.length > 0) {
      return {
        ok: false,
        status: 400,
        error: overrideProblems.map((p) => `${p.path}: ${p.problem}`).join("; "),
      };
    }
    nextQuestionOverrides = candidateOverrides;
  }

  const hasProviderId = body.providerId !== undefined;
  if (!hasProviderId && body.questionOverrides !== undefined) {
    const nextConfig: StoredProvidersConfig = {
      ...current,
      questionOverrides: nextQuestionOverrides,
    };
    try {
      await runtime.providersConfigStore.write(nextConfig);
    } catch (err) {
      if (err instanceof ProvidersConfigError) {
        return { ok: false, status: 400, error: err.message };
      }
      throw err;
    }
    return { ok: true, settings: await buildSettingsPayload(runtime, env) };
  }

  const providerId = typeof body.providerId === "string" ? body.providerId.trim().toLowerCase() : "";
  if (!VALID_BYOK_SET.has(providerId)) {
    return { ok: false, status: 400, error: `Unsupported BYOK provider "${providerId}".` };
  }
  const typedId = providerId as OfficialByokProviderId;
  const prevEntry = current.byok?.[typedId];
  const prevBaseUrl = prevEntry?.baseUrl?.trim().replace(/\/+$/, "") || undefined;
  const prevBaseUrlKey = normalizeEndpointForComparison(prevEntry?.baseUrl);
  const allowLoopback = env.QUIETWINNERS_ALLOW_LOOPBACK_BYOK === "1";

  let nextBaseUrl = prevBaseUrl;
  let baseUrlChanged = false;
  if (body.baseUrl === null || (typeof body.baseUrl === "string" && !body.baseUrl.trim())) {
    nextBaseUrl = undefined;
    baseUrlChanged = prevBaseUrlKey !== undefined;
  } else if (typeof body.baseUrl === "string" && body.baseUrl.trim()) {
    const baseCheck = validateByokBaseUrl(typedId, body.baseUrl.trim(), { allowLoopback });
    if (!baseCheck.ok) {
      return { ok: false, status: 400, error: baseCheck.error };
    }
    nextBaseUrl = baseCheck.url;
    baseUrlChanged = normalizeEndpointForComparison(baseCheck.url) !== prevBaseUrlKey;
  }

  const enabled = typeof body.enabled === "boolean" ? body.enabled : (prevEntry?.enabled ?? true);
  const suppliedApiKey =
    typeof body.apiKey === "string" && body.apiKey.trim() ? body.apiKey.trim() : null;

  if (baseUrlChanged && !suppliedApiKey) {
    // Wipe any previously stored credential so it can never be reused across endpoints.
    if (prevEntry?.apiKey) {
      const wipedEntry = {
        enabled: prevEntry.enabled,
        ...(prevBaseUrl ? { baseUrl: prevBaseUrl } : {}),
      };
      try {
        await runtime.providersConfigStore.write({
          ...current,
          byok: {
            ...(current.byok ?? {}),
            [typedId]: wipedEntry,
          },
        });
      } catch (err) {
        if (err instanceof ProvidersConfigError) {
          return { ok: false, status: 400, error: err.message };
        }
        throw err;
      }
    }
    return {
      ok: false,
      status: 400,
      error: `Changing ${BYOK_DISPLAY_NAMES[typedId]} baseUrl clears any stored API key and requires providing the API key in the same request.`,
    };
  }

  let apiKey: string | undefined;
  if (baseUrlChanged) {
    apiKey = suppliedApiKey!;
  } else if (body.clearApiKey === true) {
    apiKey = undefined;
  } else if (suppliedApiKey) {
    apiKey = suppliedApiKey;
  } else {
    apiKey = prevEntry?.apiKey;
  }

  const nextEntry = {
    enabled,
    ...(apiKey ? { apiKey } : {}),
    ...(nextBaseUrl ? { baseUrl: nextBaseUrl } : {}),
  };

  const nextConfig: StoredProvidersConfig = {
    ...current,
    byok: {
      ...(current.byok ?? {}),
      [typedId]: nextEntry,
    },
    questionOverrides: nextQuestionOverrides,
  };
  try {
    await runtime.providersConfigStore.write(nextConfig);
  } catch (err) {
    if (err instanceof ProvidersConfigError) {
      return { ok: false, status: 400, error: err.message };
    }
    throw err;
  }
  return { ok: true, settings: await buildSettingsPayload(runtime, env) };
}

export function validateMutationSiteParam(raw: unknown): string | null {
  const checked = checkAnalyzableHost(String(raw ?? ""));
  return checked.ok ? checked.site.host : null;
}
