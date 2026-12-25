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
  /** The option that came out ahead, in the words readers see, on a playbook about a choice. */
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
  /** The cases this level rests on, each product once per result. The first few are listed. */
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

function factsOf(item: PlaybookProofItem, sources: Sources, options: ReadonlyMap<string, string>): PlaybookEvidenceCase {
  const { origin, year } = measuredIn(refsOf(item.quotes), sources);
  return known({
    subject: shorten(words(item.subject), NAME_CHARS),
    product: shorten(words(item.product), NAME_CHARS),
    outcome: item.outcome,
    // A case that quotes no page rests on our own look at the site
    origin: origin ?? (item.data_sources?.length ? "observed_external" : undefined),
    year: yearIn(item.when) ?? year ?? yearIn(item.verified_at),
    option: options.get(words(item.supports_option)),
  });
}

/** The cases a level rests on: for a proven move, the ones with a result of its own. */
function casesBehind(proof: readonly PlaybookProofItem[], level: PlaybookEvidenceLevel): readonly PlaybookProofItem[] {
  if (level !== "proven") return proof;
  const results = proof.filter((item) => item.outcome !== "reference");
  const numbered = results.filter((item) => words(item.metric));
  return [numbered, results, proof].find((items) => items.length > 0) ?? [];
}

/** Each product once per result: two tests on one product that agree are one case. */
function distinctCases(proof: readonly PlaybookProofItem[]): PlaybookProofItem[] {
  const seen = new Set<string>();
  return proof.filter((item) => {
    const who = nameKey(item.host).replace(/^www\./, "") || nameKey(item.subject);
    const key = [who, item.outcome, words(item.supports_option)].join("\n");
    if (!who || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The first few cases, with at least one for every option and every result there is. */
function pickListed(cases: readonly PlaybookEvidenceCase[]): PlaybookEvidenceCase[] {
  const isFirst = (key: "option" | "outcome", item: PlaybookEvidenceCase) =>
    cases.find((other) => other[key] === item[key]) === item;
  const picked = new Set(cases.filter((item) => isFirst("option", item) || isFirst("outcome", item)));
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

/** The results of a choice only mean something option by option. */
function choiceLine(facts: PlaybookEvidence, all: readonly PlaybookEvidenceCase[], options: readonly string[]): string {
  const cases = facts.cases ?? [];
  const without = (matches: (outcome?: PlaybookProofOutcome) => boolean) => cases.filter((item) => !item.option && matches(item.outcome));
  const groups: Array<readonly [string, PlaybookEvidenceCase[]]> = [
    ...options.map((option) => [option, cases.filter((item) => item.option === option)] as const),
    ["No clear winner", without((outcome) => outcome === "mixed")],
    ["Cautionary", without((outcome) => outcome === "cautionary")],
    ["Other cases", without((outcome) => outcome !== "mixed" && outcome !== "cautionary")],
  ];
  const more = all.length - cases.length;
  return [
    ...groups.flatMap(([heading, items]) => {
      if (items.length === 0) return [];
      return [`${heading}: ${facts.level === "proven" ? items.map((item) => measuredCase(item)).join("; ") : nameList(items.map(caseName))}.`];
    }),
    ...(more > 0 ? [`${more} more on record.`] : []),
  ].join(" ");
}

function casesLine(facts: PlaybookEvidence, all: readonly PlaybookEvidenceCase[], isClaim: boolean): string {
  const wordFor = new Map(RESULTS.map(([outcome, tactic, claim]) => [outcome, isClaim ? claim : tactic]));
  /** How many came out which way, where they differ. */
  const counted = (items: readonly PlaybookEvidenceCase[]): string => {
    const counts = [...wordFor].flatMap(([outcome, word]) => {
      const count = items.filter((item) => item.outcome === outcome).length;
      return count > 0 ? [`${count} ${word}`] : [];
    });
    return counts.length > 1 ? ` (${counts.join(", ")})` : "";
  };
  if (facts.level === "proven") {
    const cases = facts.cases ?? [];
    const counts = counted(all);
    const each = cases.map((item) => {
      const says = counts || (item.outcome === "cautionary" && !isClaim);
      return measuredCase(item, says && item.outcome ? wordFor.get(item.outcome) : undefined);
    });
    const more = all.length - cases.length;
    return `${counts ? `${all.length} cases${counts}: ` : ""}${[...each, ...(more > 0 ? [`and ${more} more`] : [])].join("; ")}.`;
  }
  // A cautionary case is as often one that went without the move as one it went badly for, so it stands apart from the rest.
  // A case can be a study as well as a product, so the line names them and leaves it at that
  const isWarning = (item: PlaybookEvidenceCase) => !isClaim && item.outcome === "cautionary";
  const docs = all.filter((item) => item.origin === "official_doc");
  const rest = all.filter((item) => item.origin !== "official_doc");
  const others = rest.filter((item) => !isWarning(item));
  const sentence = (opening: string, items: readonly PlaybookEvidenceCase[], after = "") =>
    items.length > 0 ? [`${opening} ${nameList(items.slice(0, LISTED).map(caseName), items.length - LISTED)}${after}.`] : [];
  return [
    ...sentence(isClaim ? "Evidence from" : "Cases:", others, counted(others)),
    ...sentence("Cautionary:", rest.filter(isWarning)),
    ...sentence("Official docs:", docs),
  ].join(" ");
}

function ideaEvidence(content: PlaybookContent, sources: Sources): PlaybookEvidence {
  const proof = listOf(content.proof);
  const conflicts = listOf(content.conflicts);
  // Who tells of a case that went wrong is often the one putting the idea forward: only `conflicts` says who is against it
  const inFavor = new Set([
    ...refsOf(content.why_it_works_quotes),
    ...proof.flatMap((item) => refsOf(item.quotes)),
    ...conflicts.flatMap((conflict) => refsOf(conflict.side_a_quotes)),
  ]);
  const against = new Set(conflicts.flatMap((conflict) => refsOf(conflict.side_b_quotes)));
  const all = [...sources].map(([ref, source]) => ({ source, opposes: against.has(ref) && !inFavor.has(ref) }));
  const behind = distilledFrom(all.filter((item) => !item.opposes).map((item) => item.source));
  const ofOwner = (source: PlaybookSource) => source.origin === "first_party_internal";
  const proposed = distinctVoices(behind.filter((source) => !ofOwner(source) && source.origin !== "synthesis")).map(voiceOf);
  const opposed = distinctVoices(all.filter((item) => item.opposes).map((item) => item.source)).map(voiceOf);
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
  if (proof.some((item) => item.outcome !== "reference" && words(item.metric))) return "proven";
  return proof.length > 0 ? "has_cases" : "idea";
}

/** Where this playbook's evidence comes from, as facts and as one English line. */
export function playbookEvidence(content: PlaybookContent): PlaybookEvidence {
  const sources: Sources = new Map(listOf(content.sources).map((source) => [words(source.ref), source]));
  const options = new Map(listOf(content.options).map((option) => [words(option.id), words(option.label)]));
  const proof = listOf(content.proof);
  const level = levelOf(content, proof);
  if (level === "idea") return ideaEvidence(content, sources);

  let cases = distinctCases(casesBehind(proof, level)).map((item) => factsOf(item, sources, options));
  if (cases.length === 0) {
    // A claim check may rest on a table alone: then its sources are what there is to name
    const quoted = [...new Set(refsOf(content.comparison_table?.quotes))].flatMap((ref) => sources.get(ref) ?? []);
    cases = distinctVoices(quoted).map((source) =>
      known({ subject: voiceName(voiceOf(source)), ...measuredIn([words(source.ref)], sources) }),
    );
  }
  if (cases.length === 0) {
    // What proves an entry without a case or a table is a run of the owner's own
    return level === "proven" && !content.comparison_table
      ? { level, line: "The owner's own runs.", from_owner: true }
      : { level, line: null };
  }
  const outcomes: Partial<Record<PlaybookProofOutcome, number>> = {};
  for (const { outcome } of cases) if (outcome) outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  const facts: PlaybookEvidence = {
    level,
    line: null,
    cases: pickListed(cases),
    case_count: cases.length,
    ...(Object.keys(outcomes).length > 1 ? { outcomes } : {}),
  };
  const isChoice = cases.some((item) => item.option);
  return {
    ...facts,
    line: isChoice
      ? choiceLine(facts, cases, [...options.values()])
      : casesLine(facts, cases, content.entry_kind === "claim_check"),
  };
}
