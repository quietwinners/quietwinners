// The facts behind a playbook's evidence: who tried it, on what product, how that was measured and when, or
// who put the idea forward. A program reads them off the entry's own fields, for lists, filters and AIs. The
// sentence readers see, `content.basis`, is written by whoever writes the entry.
import { shorten } from "../text.js";
import type {
  PlaybookContent,
  PlaybookDataOrigin,
  PlaybookProofItem,
  PlaybookProofOutcome,
  PlaybookQuote,
  PlaybookSource,
} from "./types.js";

/** The three levels of `knowledge_status`. A superseded entry gets the one its cases show. */
export type PlaybookEvidenceLevel = "idea" | "has_cases" | "proven";

export interface PlaybookEvidenceCase {
  /** Who it happened to: a product, a site, a study, or the platform whose rule it is. */
  subject: string;
  /** What the product is, when the entry says. */
  product?: string;
  outcome?: PlaybookProofOutcome;
  /** How it was measured: the kind of source the case quotes. */
  origin?: PlaybookDataOrigin;
  year?: number;
  /** True on a proven playbook's cases that have a number of this move's own. */
  has_figure?: true;
  /** On a playbook about a choice, the option this case went with, in the words readers see. */
  option?: string;
}

/** Someone who spoke for or against an idea. */
export interface PlaybookEvidenceVoice {
  author: string;
  publisher: string;
}

export interface PlaybookEvidence {
  level: PlaybookEvidenceLevel;
  /** The cases on record, each name once per result, the ones that prove it first. The first few are listed. */
  cases?: PlaybookEvidenceCase[];
  /** How many such cases there are in all. */
  case_count?: number;
  /** How many cases ended which way, when they did not all end the same way. */
  outcomes?: Partial<Record<PlaybookProofOutcome, number>>;
  /** Ideas: who put it forward, each author and publisher once. The first few are listed. */
  proposed_by?: PlaybookEvidenceVoice[];
  proposed_count?: number;
  /** Ideas: who argues against it. The first few are listed. */
  opposed_by?: PlaybookEvidenceVoice[];
  opposed_count?: number;
  /** True when it rests on the owner's own runs or idea. */
  from_owner?: true;
}

const LISTED = 3;
const NAME_CHARS = 80;

/** How a result was measured. A case that quotes several kinds of source goes by the first one here. */
const ORIGINS: readonly PlaybookDataOrigin[] = [
  "controlled_test",
  "first_party_internal",
  "author_claim",
  "observed_external",
  "official_doc",
  "synthesis",
];

/** Networks where every author speaks for themselves, so two people there are two voices. */
const NETWORKS: readonly string[] = [
  "x.com",
  "twitter.com",
  "reddit.com",
  "youtube.com",
  "youtu.be",
  "linkedin.com",
  "facebook.com",
  "instagram.com",
  "tiktok.com",
  "threads.com",
  "threads.net",
  "bsky.app",
  "news.ycombinator.com",
  "indiehackers.com",
  "producthunt.com",
  "medium.com",
  "github.com",
  "quora.com",
  "dev.to",
];

const words = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
const nameKey = (value: unknown): string => words(value).toLowerCase();
const listOf = <T extends object>(value: readonly T[] | undefined): T[] =>
  Array.isArray(value) ? value.filter((item) => Boolean(item) && typeof item === "object") : [];
const refsOf = (quotes: readonly PlaybookQuote[] | undefined): string[] => listOf(quotes).map((quote) => words(quote.ref));
/** The same facts without the ones that are not known. */
const known = <T extends object>(facts: T): T =>
  Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined && value !== "")) as T;

type Sources = ReadonlyMap<string, PlaybookSource>;

function hostOf(url: string | null): string {
  try {
    return new URL(url ?? "").hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** The last year a text names: a test that ran from 2019 to 2020 ended in 2020. */
function yearIn(value: unknown): number | undefined {
  const years = words(value).match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g);
  return years ? Math.max(...years.map(Number)) : undefined;
}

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

/** What the sources behind some quotes say about how something was measured, and when. */
function measuredIn(refs: readonly string[], sources: Sources): Pick<PlaybookEvidenceCase, "origin" | "year"> {
  const quoted = refs.flatMap((ref) => sources.get(ref) ?? []);
  const origin = ORIGINS.find((kind) => quoted.some((source) => source.origin === kind));
  const dated = [...quoted.filter((source) => source.origin === origin), ...quoted];
  return { origin, year: dated.map((source) => yearIn(source.published_at)).find((year) => year !== undefined) };
}

/** What a case goes by: whoever it names or, in a file written by hand that names nobody, its site. */
const nameOf = (item: PlaybookProofItem): string => words(item.subject) || words(item.host).replace(/^www\./i, "");
const hasFigure = (item: PlaybookProofItem): boolean => item.outcome !== "reference" && words(item.metric) !== "";

function factsOf(
  item: PlaybookProofItem,
  level: PlaybookEvidenceLevel,
  sources: Sources,
  options: ReadonlyMap<string, string>,
): PlaybookEvidenceCase {
  const { origin, year } = measuredIn(refsOf(item.quotes), sources);
  return known({
    subject: shorten(nameOf(item), NAME_CHARS),
    product: shorten(words(item.product), NAME_CHARS),
    outcome: item.outcome,
    // A case that quotes no page rests on our own look at the site
    origin: origin ?? (item.data_sources?.length ? "observed_external" : undefined),
    year: yearIn(item.when) ?? year,
    has_figure: level === "proven" && hasFigure(item) ? true : undefined,
    option: options.get(words(item.option)),
  });
}

/**
 * The cases that make a playbook proven: the ones with a number of this move's own or, when none has one, the
 * ones that report a result. What settles a belief is as often a rule as a number, so there every result counts.
 * A product that only does it proves nothing: with no other case, the proof lies outside the entry's cases.
 */
function casesThatProve(content: PlaybookContent, proof: readonly PlaybookProofItem[]): readonly PlaybookProofItem[] {
  const results = proof.filter((item) => item.outcome !== "reference");
  const numbered = content.entry_kind === "claim_check" ? [] : results.filter(hasFigure);
  return numbered.length > 0 ? numbered : results;
}

/** Each name once per result: two tests on one product that agree are one case. */
function distinctCases(proof: readonly PlaybookProofItem[]): PlaybookProofItem[] {
  const seen = new Set<string>();
  return proof.filter((item) => {
    const who = nameKey(nameOf(item));
    const key = [who, item.outcome, words(item.option)].join("\n");
    if (!who || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The first few cases, with at least one for every way it went with every option. */
function pickListed(cases: readonly PlaybookEvidenceCase[]): PlaybookEvidenceCase[] {
  const picked = new Set(
    cases.filter((item) => cases.find((other) => other.option === item.option && other.outcome === item.outcome) === item),
  );
  for (const item of cases) if (picked.size < LISTED) picked.add(item);
  return cases.filter((item) => picked.has(item));
}

/**
 * The first source of every voice: each author and each publication once. On a network the author tells
 * people apart, since everyone there has the same publisher.
 */
function distinctVoices(sources: readonly PlaybookSource[]): PlaybookSource[] {
  const seen = new Set<string>();
  return sources.filter((source) => {
    const host = hostOf(source.url);
    const author = nameKey(source.author);
    const onNetwork = NETWORKS.some((network) => host === network || host.endsWith(`.${network}`));
    const publisher = onNetwork && author ? "" : nameKey(source.publisher);
    const names = [author && `author ${author}`, publisher && `publisher ${publisher}`].filter(Boolean);
    const isNew = names.length > 0 && !names.some((name) => seen.has(name));
    for (const name of names) seen.add(name);
    return isNew;
  });
}

function voiceOf(source: PlaybookSource): PlaybookEvidenceVoice {
  const [author, publisher] = [source.author, source.publisher].map((name) => shorten(words(name), NAME_CHARS));
  return { author: author || publisher!, publisher: publisher || author! };
}

const voiceName = ({ author, publisher }: PlaybookEvidenceVoice): string =>
  nameKey(author) === nameKey(publisher) ? publisher : `${author} (${publisher})`;

/** Who is behind an idea, and who is against it. */
interface EvidenceVoices {
  proposed: readonly PlaybookEvidenceVoice[];
  opposed: readonly PlaybookEvidenceVoice[];
  fromOwner: boolean;
}

/** Everything on record behind an entry, before a list cuts it short. */
interface EvidenceRecord extends EvidenceVoices {
  level: PlaybookEvidenceLevel;
  cases: readonly PlaybookEvidenceCase[];
}

function voicesOn(content: PlaybookContent, sources: Sources): EvidenceVoices {
  const conflicts = listOf(content.conflicts);
  const quotedOn = (side: "side_a_quotes" | "side_b_quotes") =>
    new Set(conflicts.flatMap((conflict) => refsOf(conflict[side])));
  const [sideA, sideB, explained] = [quotedOn("side_a_quotes"), quotedOn("side_b_quotes"), new Set(refsOf(content.why_it_works_quotes))];
  // Only `conflicts` says who is against it: whoever is quoted on the other side alone, whatever else they wrote.
  // A case says nothing on that, and an opponent may well explain how the idea would work
  const isAgainst = (ref: string) => sideB.has(ref) && !sideA.has(ref);
  const listed = [...sources];
  const opponents = new Set(listed.flatMap(([ref, source]) => (isAgainst(ref) ? [nameKey(source.author)] : [])).filter(Boolean));
  let proposing = listed.filter(([ref, source]) => !isAgainst(ref) && !opponents.has(nameKey(source.author)));
  // Nobody else speaks for it: then whoever puts it forward names its drawbacks too
  if (proposing.length === 0) proposing = listed.filter(([ref]) => sideA.has(ref) || explained.has(ref));
  const opposing = listed.filter((item) => isAgainst(item[0]) && !proposing.includes(item));
  const behind = distilledFrom(proposing.map(([, source]) => source));
  const ofOwner = (source: PlaybookSource) => source.origin === "first_party_internal";
  const proposed = distinctVoices(behind.filter((source) => !ofOwner(source) && source.origin !== "synthesis")).map(voiceOf);
  const opposed = distinctVoices(opposing.map(([, source]) => source)).map(voiceOf);
  const fromOwner = behind.length > 0 ? behind.every(ofOwner) : words(content.notes) !== "";
  return { proposed, opposed, fromOwner };
}

function levelOf(content: PlaybookContent, proof: readonly PlaybookProofItem[]): PlaybookEvidenceLevel {
  const status = content.knowledge_status;
  if (status === "idea" || status === "has_cases" || status === "proven") return status;
  if (proof.some(hasFigure)) return "proven";
  return proof.length > 0 || content.comparison_table ? "has_cases" : "idea";
}

function recordOf(content: PlaybookContent): EvidenceRecord {
  const sources: Sources = new Map(listOf(content.sources).map((source) => [words(source.ref), source]));
  const options = new Map(listOf(content.options).map((option) => [words(option.id), words(option.label)]));
  const proof = listOf(content.proof);
  const level = levelOf(content, proof);
  const proves = level === "proven" ? casesThatProve(content, proof) : [];
  const cases = distinctCases([...proves, ...proof.filter((item) => !proves.includes(item))]).map((item) =>
    factsOf(item, level, sources, options),
  );
  if (cases.length === 0) {
    // An entry may rest on a table alone: then its sources are what there is to name
    const quoted = [...new Set(refsOf(content.comparison_table?.quotes))].flatMap((ref) => sources.get(ref) ?? []);
    for (const source of distinctVoices(quoted)) {
      cases.push(known({ subject: voiceName(voiceOf(source)), ...measuredIn([words(source.ref)], sources) }));
    }
  }
  if (level === "idea") return { level, cases, ...voicesOn(content, sources) };
  // What proves an entry without a case or a table is a run of the owner's own. A case nobody can name is not that
  const fromOwner = level === "proven" && cases.length === 0 && proof.length === 0 && !content.comparison_table;
  return { level, cases, proposed: [], opposed: [], fromOwner };
}

/** The facts behind this playbook's evidence, cut to what a list has room for. */
export function playbookEvidence(content: PlaybookContent): PlaybookEvidence {
  const { level, proposed, opposed, fromOwner, ...record } = recordOf(content);
  // An idea goes by who speaks for it, whatever cases it lists
  const cases = level === "idea" ? [] : record.cases;
  const outcomes: Partial<Record<PlaybookProofOutcome, number>> = {};
  for (const { outcome } of cases) if (outcome) outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  return {
    level,
    ...(cases.length > 0 ? { cases: pickListed(cases), case_count: cases.length } : {}),
    ...(Object.keys(outcomes).length > 1 ? { outcomes } : {}),
    ...(proposed.length > 0 ? { proposed_by: proposed.slice(0, LISTED), proposed_count: proposed.length } : {}),
    ...(opposed.length > 0 ? { opposed_by: opposed.slice(0, LISTED), opposed_count: opposed.length } : {}),
    ...(fromOwner ? { from_owner: true } : {}),
  };
}

/** True when an edit changed the facts `basis` tells and left its sentence as it was. */
export function basisLeftBehind(before: PlaybookContent, after: PlaybookContent): boolean {
  const kept = words(after.basis);
  if (!kept || kept !== words(before.basis)) return false;
  return JSON.stringify(recordOf(before)) !== JSON.stringify(recordOf(after));
}
