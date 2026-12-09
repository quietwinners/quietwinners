// Freshness and TTL rules for knowledge base findings.
import type { Registry } from "./registry.js";

const DAY_MS = 86_400_000;

export const TTL_DAYS: Readonly<Record<string, number>> = {
  static: Number.POSITIVE_INFINITY,
  year: 365,
  "half-year": 183,
  quarter: 92,
  month: 31,
};

const DERIVED_FALLBACK_DAYS = TTL_DAYS.month!;
const NOT_FOUND_MAX_DAYS = 30;

export function ttlDays(reg: Registry, question: string, seen: Set<string> = new Set()): number {
  const q = reg.questions.get(question);
  if (!q) throw new Error(`freshness: unknown question ${question}`);
  if (q.ttl !== "derived") {
    const days = TTL_DAYS[q.ttl];
    if (days === undefined) throw new Error(`freshness: unknown ttl ${q.ttl} on ${question}`);
    return days;
  }
  if (seen.has(question)) return DERIVED_FALLBACK_DAYS;
  seen.add(question);
  let days = Number.POSITIVE_INFINITY;
  let inputs = 0;
  for (const rule of reg.rules) {
    if (rule.question !== question) continue;
    for (const [target] of rule.targets) {
      if (target === question) continue;
      inputs += 1;
      days = Math.min(days, ttlDays(reg, target, seen));
    }
  }
  seen.delete(question);
  return inputs ? days : DERIVED_FALLBACK_DAYS;
}

export function notFoundTtlDays(days: number): number {
  return Math.min(Math.ceil(days / 2), NOT_FOUND_MAX_DAYS);
}

export function freshUntil(asOf: string, days: number): Date | null {
  if (!Number.isFinite(days)) return null;
  return new Date(Date.parse(`${asOf}T00:00:00Z`) + days * DAY_MS);
}

export function isFresh(asOf: string, days: number, now: Date): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || Number.isNaN(Date.parse(`${asOf}T00:00:00Z`))) {
    return false;
  }
  const until = freshUntil(asOf, days);
  return until === null || until.getTime() >= now.getTime();
}
