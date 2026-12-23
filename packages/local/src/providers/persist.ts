// Shared SQLite persistence for provider query results with deterministic parameterized finding IDs.
import { createHash } from "node:crypto";

import {
  type FindingSource,
  postAnswer,
  type PostRecord,
  hasTextRecords,
  POSTS_QUESTION,
  type ProviderQuestionResult,
  type Registry,
} from "@quietwinners/core";

import { canonicalParamsJson, type SqliteSiteResearchStore } from "../storage/sqlite.js";

const VALID_ITEM_STATUSES = new Set<ProviderQuestionResult["status"]>([
  "ok",
  "cached",
  "not_found",
  "not_applicable",
  "failed",
  "rejected",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Normalizes a raw hosted `query_site_data` item into a typed `ProviderQuestionResult`. */
export function normalizeRemoteQuestionResult(raw: unknown): ProviderQuestionResult | null {
  if (!isRecord(raw) || typeof raw.question !== "string") return null;
  const status =
    typeof raw.status === "string" &&
    VALID_ITEM_STATUSES.has(raw.status as ProviderQuestionResult["status"])
      ? (raw.status as ProviderQuestionResult["status"])
      : "failed";
  const chargedCredits =
    typeof raw.charged_credits === "number" && Number.isFinite(raw.charged_credits)
      ? raw.charged_credits
      : 0;
  const asOf = typeof raw.as_of === "string" ? raw.as_of : null;
  const summary = typeof raw.summary === "string" ? raw.summary : null;
  const errorCode = typeof raw.error_code === "string" ? raw.error_code : null;
  const records = Array.isArray(raw.records) ? raw.records : undefined;
  return {
    question: raw.question,
    status,
    chargedCredits,
    asOf,
    ...(raw.value !== undefined ? { value: raw.value } : {}),
    summary,
    ...(records ? { records } : {}),
    errorCode,
  };
}

/**
 * Derives a deterministic `findingId` and human-readable `param` key.
 * When `params` is non-empty, appends a 12-hex SHA-256 suffix of canonical sorted params so
 * parameterized queries (such as different rivals or search terms) never overwrite each other.
 */
export function deriveProviderFindingIdentity(
  question: string,
  params?: Readonly<Record<string, string>> | null,
): { findingId: string; param: string | null } {
  const base = `d-${question.replace(".", "-")}`;
  const canonical = canonicalParamsJson(params);
  if (canonical === "{}") {
    return { findingId: base, param: null };
  }
  const hash = createHash("sha256").update(canonical).digest("hex").slice(0, 12);
  const paramLabel =
    params?.rival_site ??
    params?.keyword ??
    params?.query ??
    params?.url ??
    canonical;
  return {
    findingId: `${base}-${hash}`,
    param: paramLabel,
  };
}

export interface PersistProviderResultsInput {
  siteResearch: SqliteSiteResearchStore;
  registry: Registry;
  host: string;
  providerId: string;
  sourceName: string;
  findingSource: FindingSource;
  results: readonly ProviderQuestionResult[];
  params?: Readonly<Record<string, string>> | null;
  now?: Date;
}

/**
 * Persists normalized provider question results and observation evidence into local SQLite. Returns
 * the results as saved: posts carry the numbers this server cites them by, not the provider's own.
 */
export async function persistProviderResultsToSiteResearch(
  input: PersistProviderResultsInput,
): Promise<ProviderQuestionResult[]> {
  const today = (input.now ?? new Date()).toISOString().slice(0, 10);
  const saved: ProviderQuestionResult[] = [];
  for (const item of input.results) {
    if (
      item.status !== "ok" &&
      item.status !== "cached" &&
      item.status !== "not_found" &&
      item.status !== "not_applicable"
    ) {
      saved.push(item);
      continue;
    }
    const asOf = item.asOf && /^\d{4}-\d{2}-\d{2}$/.test(item.asOf) ? item.asOf : today;
    const evidenceRows = await input.siteResearch.storeEvidence(input.host, [
      {
        kind: "observation",
        url: `https://${input.host}`,
        source: input.findingSource,
        line: {
          kind: "observation",
          url: `https://${input.host}`,
          source_name: input.sourceName,
          steps: [
            item.summary ??
              `Fetched ${item.question} for ${input.host} via ${input.sourceName} (${item.status}).`,
          ],
          // The day it was looked up; the finding has the day the data is from
          observed_at: today,
          visibility: "public",
        },
      },
    ]);
    const findingStatus =
      item.status === "ok" || item.status === "cached"
        ? "supported"
        : item.status === "not_found"
          ? "not_found"
          : "not_applicable";
    const { findingId, param } = deriveProviderFindingIdentity(item.question, input.params);
    // What people wrote is kept in full, to read, quote and cite later
    const texts =
      hasTextRecords(item.question) && findingStatus === "supported" && item.records?.length
        ? item.records
        : null;
    const finding = await input.siteResearch.writeFinding(input.host, {
      layer: "private",
      findingId,
      question: item.question,
      param,
      level: "quick",
      status: findingStatus,
      state: "valid",
      claimType: findingStatus === "supported" ? "estimated" : null,
      value:
        texts && item.question === POSTS_QUESTION
          ? postAnswer(texts as PostRecord[])
          : findingStatus === "supported"
            ? (item.value ?? null)
            : null,
      statement: item.summary ?? `${item.question}: ${item.status}`,
      subItems: null,
      extra: {
        provider: input.providerId,
        data_as_of: asOf,
        ...(item.records ? { records_count: item.records.length } : {}),
        ...(texts ? { records: texts } : {}),
      },
      evidenceNos: evidenceRows.map((e) => e.no),
      source: input.findingSource,
      planId: null,
      assignmentId: null,
      asOf,
      registryVersion: input.registry.version,
    });
    saved.push(texts ? { ...item, records: finding.extra?.records as unknown[] } : item);
  }
  return saved;
}
