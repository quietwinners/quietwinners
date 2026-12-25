// Where a playbook's evidence comes from: who tried it, on what product, how that was measured and when,
// or who put the idea forward. Everything is read off the entry's own fields, so each playbook gets a line
// of its own that says the same thing wherever it is shown. It states facts and never rates them.
import { shorten } from "../text.js";
import type {
  PlaybookContent,
  PlaybookDataOrigin,
  PlaybookProofItem,
  PlaybookProofOutcome,
  PlaybookQuote,
  PlaybookSource,
} from "./types.js";
import { distilledFrom } from "./validate.js";

/** The three levels of `knowledge_status`. A contested or superseded entry gets the one its cases show. */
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
  /** The facts below in English, in a sentence or two; null when the entry names nobody. */
  line: string | null;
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

/** How a result was measured, in words. A case that quotes several kinds of source goes by the first one here. */
const MEASURED_BY: ReadonlyMap<PlaybookDataOrigin, string> = new Map([
  ["controlled_test", "controlled test"],
  ["first_party_internal", "the owner's own data"],
  ["author_claim", "reported by the author"],
  ["observed_external", "seen from outside"],
  ["official_doc", "official docs"],
  ["synthesis", "worked out from several sources"],
]);

/** What each outcome says about a tactic, and about the belief a claim check is on. */
const RESULTS: ReadonlyArray<readonly [PlaybookProofOutcome, tactic: string, claim: string]> = [
  ["positive", "positive", "for the belief"],
  ["mixed", "mixed", "mixed"],
  ["cautionary", "cautionary", "against the belief"],
  ["reference", "with no result given", "with no result given"],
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

/** What the sources behind some quotes say about how something was measured, and when. */
function measuredIn(refs: readonly string[], sources: Sources): Pick<PlaybookEvidenceCase, "origin" | "year"> {
  const quoted = refs.flatMap((ref) => sources.get(ref) ?? []);
  const origin = [...MEASURED_BY.keys()].find((kind) => quoted.some((source) => source.origin === kind));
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

/** Names put together with "and", and how many more there are. */
function nameList(names: readonly string[], more = 0): string {
  const all = more > 0 ? [...names, `${more} more`] : names;
  return all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
}

const caseName = ({ subject, product }: PlaybookEvidenceCase): string => (product ? `${subject} (${product})` : subject);
const voiceName = ({ author, publisher }: PlaybookEvidenceVoice): string =>
  nameKey(author) === nameKey(publisher) ? publisher : `${author} (${publisher})`;
/** One case with how and when it was measured, and its result where the cases differ. */
const measuredCase = (item: PlaybookEvidenceCase, result?: string): string =>
  [caseName(item), result, item.origin && MEASURED_BY.get(item.origin), item.year].filter(Boolean).join(", ");

/** The cases of a playbook, the ones that prove it apart from the rest, and the words for how each went. */
interface CasesOnRecord {
  proving: readonly PlaybookEvidenceCase[];
  others: readonly PlaybookEvidenceCase[];
  wordFor: ReadonlyMap<PlaybookProofOutcome | undefined, string>;
  isClaim: boolean;
}

/** How many went which way, where they differ. */
function counted(cases: readonly PlaybookEvidenceCase[], { wordFor }: CasesOnRecord): string {
  const counts = [...wordFor].flatMap(([outcome, word]) => {
    const count = cases.filter((item) => item.outcome === outcome).length;
    return count > 0 ? [`${count} ${word}`] : [];
  });
  return counts.length > 1 ? ` (${counts.join(", ")})` : "";
}

/**
 * Cases told by name. A case that went wrong is as often a product that went without the move as one it went
 * badly for, so those stand apart from the rest, and so do a platform's own rules.
 */
function namedCases(opening: string, cases: readonly PlaybookEvidenceCase[], record: CasesOnRecord): string[] {
  const docs = cases.filter((item) => item.origin === "official_doc");
  const warnings = cases.filter((item) => !docs.includes(item) && !record.isClaim && item.outcome === "cautionary");
  const rest = cases.filter((item) => !docs.includes(item) && !warnings.includes(item));
  const sentence = (heading: string, items: readonly PlaybookEvidenceCase[], after = "") =>
    items.length > 0 ? [`${heading} ${nameList(items.slice(0, LISTED).map(caseName), items.length - LISTED)}${after}.`] : [];
  // A case can be a study as well as a product, so the line names them and leaves it at that
  return [
    ...sentence(opening, rest, counted(rest, record)),
    ...sentence("Cautionary:", warnings),
    ...sentence("Official docs:", docs),
  ];
}

function casesLine(record: CasesOnRecord): string {
  const { proving, others, wordFor, isClaim } = record;
  if (proving.length === 0) return namedCases(isClaim ? "Evidence from" : "Cases:", others, record).join(" ");
  const counts = counted(proving, record);
  const listed = pickListed(proving);
  const each = listed.map((item) =>
    measuredCase(item, counts || (item.outcome === "cautionary" && !isClaim) ? wordFor.get(item.outcome) : undefined),
  );
  const more = proving.length - listed.length;
  return [
    `${counts ? `${proving.length} cases${counts}: ` : ""}${[...each, ...(more > 0 ? [`and ${more} more`] : [])].join("; ")}.`,
    ...namedCases("Other cases:", others, record),
  ].join(" ");
}

/** A choice is told option by option: how it went for those that reported it, and who else does it that way. */
function choiceLine(record: CasesOnRecord, options: readonly string[]): string {
  const { proving, others, wordFor } = record;
  const cases = [...proving, ...others];
  const told = (item: PlaybookEvidenceCase, result?: string) =>
    proving.includes(item) ? measuredCase(item, result) : [caseName(item), result].filter(Boolean).join(", ");
  const some = (items: readonly PlaybookEvidenceCase[], tell: (item: PlaybookEvidenceCase) => string): string[] => {
    const listed = pickListed(items);
    const more = items.length - listed.length;
    return [...listed.map(tell), ...(more > 0 ? [`and ${more} more`] : [])];
  };
  const ofOption = options.flatMap((option) => {
    const went = cases.filter((item) => item.option === option && item.outcome !== "reference");
    const using = cases.filter((item) => item.option === option && item.outcome === "reference");
    const parts = [
      ...some(went, (item) => told(item, wordFor.get(item.outcome))),
      ...(using.length > 0 ? [`in use at ${nameList(using.slice(0, LISTED).map(caseName), using.length - LISTED)}`] : []),
    ];
    return parts.length > 0 ? [`${option}: ${parts.join("; ")}.`] : [];
  });
  const undecided = cases.filter((item) => !item.option && item.outcome === "mixed");
  return [
    ...ofOption,
    ...(undecided.length > 0 ? [`No clear winner: ${some(undecided, (item) => told(item)).join("; ")}.`] : []),
    ...namedCases("Other cases:", cases.filter((item) => !item.option && item.outcome !== "mixed"), record),
  ].join(" ");
}

function ideaEvidence(content: PlaybookContent, sources: Sources): PlaybookEvidence {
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
  const names = (voices: readonly PlaybookEvidenceVoice[]) =>
    nameList(voices.slice(0, LISTED).map(voiceName), voices.length - LISTED);
  const origin = proposed.length > 0
    ? `Put forward by ${names(proposed)}.`
    : fromOwner
      ? "The owner's own idea."
      : behind.length > 0
        ? "Worked out from several sources."
        : "";
  const dissent = opposed.length > 0 ? `${names(opposed)} ${opposed.length === 1 ? "argues" : "argue"} against it.` : "";
  return {
    level: "idea",
    line: [origin, dissent].filter(Boolean).join(" ") || null,
    ...(proposed.length > 0 ? { proposed_by: proposed.slice(0, LISTED), proposed_count: proposed.length } : {}),
    ...(opposed.length > 0 ? { opposed_by: opposed.slice(0, LISTED), opposed_count: opposed.length } : {}),
    ...(fromOwner ? { from_owner: true } : {}),
  };
}

function levelOf(content: PlaybookContent, proof: readonly PlaybookProofItem[]): PlaybookEvidenceLevel {
  const status = content.knowledge_status;
  if (status === "idea" || status === "has_cases" || status === "proven") return status;
  if (proof.some(hasFigure)) return "proven";
  return proof.length > 0 || content.comparison_table ? "has_cases" : "idea";
}

/** Where this playbook's evidence comes from, as facts and as one English line. */
export function playbookEvidence(content: PlaybookContent): PlaybookEvidence {
  const sources: Sources = new Map(listOf(content.sources).map((source) => [words(source.ref), source]));
  const options = new Map(listOf(content.options).map((option) => [words(option.id), words(option.label)]));
  const proof = listOf(content.proof);
  const level = levelOf(content, proof);
  if (level === "idea") return ideaEvidence(content, sources);

  const proves = level === "proven" ? casesThatProve(content, proof) : [];
  const onRecord = distinctCases([...proves, ...proof.filter((item) => !proves.includes(item))]);
  let cases = onRecord.map((item) => factsOf(item, level, sources, options));
  let proving = cases.slice(0, onRecord.filter((item) => proves.includes(item)).length);
  if (cases.length === 0) {
    // An entry may rest on a table alone: then its sources are what there is to name
    const quoted = [...new Set(refsOf(content.comparison_table?.quotes))].flatMap((ref) => sources.get(ref) ?? []);
    cases = distinctVoices(quoted).map((source) =>
      known({ subject: voiceName(voiceOf(source)), ...measuredIn([words(source.ref)], sources) }),
    );
    proving = level === "proven" ? cases : [];
  }
  if (cases.length === 0) {
    // What proves an entry without a case or a table is a run of the owner's own. A case nobody can name is not that
    return level === "proven" && proof.length === 0 && !content.comparison_table
      ? { level, line: "The owner's own runs.", from_owner: true }
      : { level, line: null };
  }
  const outcomes: Partial<Record<PlaybookProofOutcome, number>> = {};
  for (const { outcome } of cases) if (outcome) outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  const isClaim = content.entry_kind === "claim_check";
  const record: CasesOnRecord = {
    proving,
    others: cases.slice(proving.length),
    wordFor: new Map(RESULTS.map(([outcome, tactic, claim]) => [outcome, isClaim ? claim : tactic])),
    isClaim,
  };
  return {
    level,
    line: cases.some((item) => item.option) ? choiceLine(record, [...options.values()]) : casesLine(record),
    cases: pickListed(cases),
    case_count: cases.length,
    ...(Object.keys(outcomes).length > 1 ? { outcomes } : {}),
  };
}
