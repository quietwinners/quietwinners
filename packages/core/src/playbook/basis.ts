// What a playbook was distilled from, and whether an edit left its `basis`, the sentence that says so, behind.
import type { PlaybookContent, PlaybookDataOrigin, PlaybookQuote } from "./types.js";

const words = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
const listOf = <T extends object>(value: readonly T[] | undefined): T[] =>
  Array.isArray(value) ? value.filter((item) => Boolean(item) && typeof item === "object") : [];
const refsOf = (quotes: readonly PlaybookQuote[] | undefined): string[] => listOf(quotes).map((quote) => words(quote.ref));

/** What a playbook is distilled from, first kind present wins: write-ups, then pages seen live, then the rest. */
const DISTILLED_FROM: ReadonlyArray<ReadonlySet<string>> = [
  new Set<PlaybookDataOrigin>(["author_claim", "controlled_test"]),
  new Set<PlaybookDataOrigin>(["observed_external", "first_party_internal"]),
];

/**
 * The sources a playbook was distilled from: the articles and test write-ups it cites or, when it cites none,
 * the live pages it rests on. Next to an article, official docs cited for a caution and live pages shown as
 * examples only support it.
 */
export function distilledFrom<T extends { origin?: unknown }>(sources: readonly T[]): readonly T[] {
  const groups = DISTILLED_FROM.map((kinds) => sources.filter((src) => kinds.has(String(src.origin))));
  return groups.find((group) => group.length > 0) ?? sources;
}

/**
 * What `basis` sums up: how far the entry is proven, who tried it, on what product, which way it went, and the
 * sources that say so. Where there is no case to go by, that is every source but the ones that argue against it.
 */
function toldInBasis(content: PlaybookContent): unknown {
  const proof = listOf(content.proof);
  const quoted = new Set(proof.flatMap((item) => refsOf(item.quotes)));
  const against = new Set(listOf(content.objections).flatMap((objection) => refsOf(objection.quotes)));
  const byCases = content.knowledge_status !== "idea" && quoted.size > 0;
  return [
    content.knowledge_status,
    listOf(content.options).map((option) => [words(option.id), words(option.label)]),
    proof.map((item) => [item.subject, item.product, item.outcome, item.option, item.when].map(words)),
    listOf(content.sources)
      .filter(({ ref }) => (byCases ? quoted.has(words(ref)) : !against.has(words(ref))))
      .map((source) => [source.author, source.publisher, source.origin, source.published_at?.slice(0, 4)].map(words)),
  ];
}

/** True when an edit changed what `basis` tells and left the sentence as it was. */
export function basisLeftBehind(before: PlaybookContent, after: PlaybookContent): boolean {
  const kept = words(after.basis);
  if (!kept || kept !== words(before.basis)) return false;
  return JSON.stringify(toldInBasis(before)) !== JSON.stringify(toldInBasis(after));
}
