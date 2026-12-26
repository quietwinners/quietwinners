// Looks playbooks up by the words of a query. It matches words, not meaning: whoever asks reads the hits and picks.
import { comparePlaybookStatus } from "./mixedOrder.js";
import type { PlaybookKnowledgeStatus } from "./types.js";

/** What one playbook is looked up by. Every language it comes in goes into the same three fields. */
export interface PlaybookWordFields {
  title: string;
  /** Names and aliases of its tags, and the labels its owner made up. */
  tags: string;
  /** The summary, whom it suits, and the sentence on its evidence. Never whom it does not suit. */
  body: string;
}

export interface PlaybookWordMatch {
  /** Position in the list that was searched. */
  at: number;
  /** Higher is closer. */
  score: number;
  /** How many words of the query it has. */
  words: number;
}

export interface PlaybookWordSearch {
  /** How many words the query came down to; 0 when nothing in it is worth looking up. */
  words: number;
  /** Every playbook with at least one of them, in the order of the list. */
  matches: PlaybookWordMatch[];
}

/** One word of the query, in every way a playbook may write it. */
interface Term {
  /** Folded, without its hyphens. Null for a word of a script without spaces. */
  word: string | null;
  /** Looked up as a stretch of text: words of scripts without spaces, and other names of the same tag. */
  texts: readonly string[];
}

/** Hyphenated words of the query by their first part, to find them written apart: "opt-in" as "opt in". */
type WrittenApart = ReadonlyMap<string, ReadonlyArray<{ word: string; parts: number }>>;

/** A word in the title counts three times. One in a tag name counts twice, however many aliases repeat it. */
const TITLE_WEIGHT = 3;
const TAGS_WEIGHT = 2;
/** How fast repeating a word stops paying off, and how much a long text counts against a match (BM25). */
const SATURATION = 1.2;
const LENGTH_SHARE = 0.75;
const MAX_WORDS = 24;

const FUNCTION_WORDS = new Set(
  (
    "a an the of to for in on with and or my our your is are was were be do does how what which i we you it this that from by " +
    "at as can should would need want let get make have has not no into more most best any they them then but people never " +
    "ever after when who why so just very too there their its if than about will"
  ).split(" "),
);

// Scripts that run words together or attach endings to them, where a word is found as a stretch of text.
const RUN_ON = "\\u3040-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff";
const HANGUL = "\\uac00-\\ud7af";
const RUN_ON_CHAR = new RegExp(`[${RUN_ON}]`);
const HANGUL_CHAR = new RegExp(`[${HANGUL}]`);
const BY_TEXT_RUN = new RegExp(`[${RUN_ON}${HANGUL}]+`, "g");
const NOT_ASCII = /[^\x00-\x7f]/;
const ASCII_WORD = /[a-z0-9]+(?:-[a-z0-9]+)*/g;
const ANY_WORD = /[\p{L}\p{N}]+(?:[-\u2010\u2011][\p{L}\p{N}]+)*/gu;
const JOINER = /[-\u2010\u2011]/;
const APOSTROPHE = /['\u2019\u02bc]/;

// Function words of Chinese and Japanese: single characters end a word, the longer ones are left out.
const RUN_ON_BREAKS = new Set(
  "\u7684\u4e86\u5c31\u5728\u662f\u548c\u4e0e\u4e5f\u90fd\u628a\u88ab\u7ed9\u8ba9\u5417\u5462\u6211\u4f60\u4ed6\u4e0d\u5f88\u4e00\u306e\u3092\u306b\u306f\u304c\u3078\u3068\u3067\u3082",
);
const RUN_ON_FUNCTION_WORDS = new Set(
  (
    "\u600e\u4e48 \u5982\u4f55 \u4ec0\u4e48 \u4e3a\u4ec0\u4e48 \u54ea\u4e9b \u53ea\u6709 \u6ca1\u6709 \u53ef\u4ee5 \u9700\u8981 \u5e94\u8be5 " +
    "\u6211\u4eec \u4f60\u4eec \u8fd9\u4e2a \u90a3\u4e2a \u4e00\u4e2a \u5df2\u7ecf \u56e0\u4e3a \u6240\u4ee5 \u4f46\u662f \u6216\u8005 \u4ee5\u53ca \u4e4b\u524d \u4e4b\u540e " +
    "\u304b\u3089 \u307e\u3067 \u3059\u308b \u3057\u3066"
  ).split(" "),
);

/** Three-letter plurals. Others of that length ("ios", "sms", "aws") are names and stay whole. */
const SHORT_PLURALS: Readonly<Record<string, string>> = { ads: "ad", dms: "dm", ids: "id", prs: "pr" };

/** Singular and plural come out the same. No other ending is touched. */
function foldPlural(word: string): string {
  const short = SHORT_PLURALS[word];
  if (short) return short;
  let out = word;
  if (out.length > 4 && out.endsWith("ies")) return `${out.slice(0, -3)}y`;
  if (out.length > 3 && out.endsWith("s") && !out.endsWith("ss")) out = out.slice(0, -1);
  if (out.length > 3 && out.endsWith("ie")) return `${out.slice(0, -2)}y`;
  return /(?:ch|sh|x|ss|z)e$/.test(out) ? out.slice(0, -1) : out;
}

/**
 * Lower case, without the marks that would cut a word in pieces: "1,000" is one number, "don't" goes the way of "do" and
 * "not", "user's" is "user", and "a/b" and "q&a" are one word each where "onboarding/activation" is two.
 */
function plain(text: string): string {
  let out = text.toLowerCase();
  if (out.includes(",")) out = out.replace(/(\d),(?=\d{3})/g, "$1");
  if (APOSTROPHE.test(out)) {
    out = out.replace(/[a-z]+n['\u2019\u02bc]t\b/g, " ").replace(/(?<=[a-z\d])['\u2019\u02bc](?:s|re|ve|ll|d|m)\b/g, "");
  }
  if (/[/&]/.test(out)) {
    out = out
      .replace(/(?<![a-z\d])[a-z\d](?:[/&][a-z\d])+s?(?![a-z\d])/g, (word) => word.replaceAll("/", "").replaceAll("&", "n"))
      .replaceAll("/", " ");
  }
  return out;
}

/**
 * Calls `visit` with each word. A hyphenated one counts as written together, and each of its parts as a word too. A
 * hyphenated word of the query counts wherever its parts follow each other, whatever hyphens the text puts between them.
 */
function eachWord(text: string, apart: WrittenApart, visit: (word: string) => void): void {
  const ascii = !NOT_ASCII.test(text);
  const pieces: string[] = [];
  /** How many parts the hyphenated word starting at a piece has: it is counted already. */
  const together = new Map<number, number>();
  for (const word of (ascii ? text : text.replace(BY_TEXT_RUN, " ")).match(ascii ? ASCII_WORD : ANY_WORD) ?? []) {
    if (!JOINER.test(word)) {
      pieces.push(word);
      visit(word);
      continue;
    }
    const parts = word.split(JOINER);
    together.set(pieces.length, parts.length);
    pieces.push(...parts);
    visit(parts.join(""));
    parts.forEach(visit);
  }
  if (apart.size === 0) return;
  pieces.forEach((piece, at) => {
    for (const { word, parts } of apart.get(piece) ?? []) {
      if (together.get(at) !== parts && foldPlural(pieces.slice(at, at + parts).join("")) === word) visit(word);
    }
  });
}

/** Whether a text has this stretch in it. Up to three letters have to start a word: "ai" is not in "email". */
function hasText(text: string, stretch: string): boolean {
  if (!/^[a-z0-9]{1,3}$/.test(stretch)) return text.includes(stretch);
  for (let at = text.indexOf(stretch); at >= 0; at = text.indexOf(stretch, at + 1)) {
    if (at === 0 || !/[a-z0-9]/.test(text[at - 1]!)) return true;
  }
  return false;
}

let segmenter: Intl.Segmenter | null = null;

/**
 * Words in a run of Chinese or Japanese. The segmenter knows few trade terms and hands them back a character at a
 * time, so one character on its own joins the word next to it, and several in a row are read in pairs.
 */
function splitRunOn(run: string): string[][] {
  if (run.length <= 2) return [[run]];
  segmenter ??= new Intl.Segmenter("zh", { granularity: "word" });
  const words: string[][] = [];
  let singles = "";
  const flush = (next?: string) => {
    if (singles.length === 1 && next) words.push([singles + next, next]);
    else if (next) {
      flush();
      words.push([next]);
    } else if (singles.length === 1 && words.length > 0) {
      const last = words[words.length - 1]!;
      words[words.length - 1] = [last[0]! + singles, ...last];
    } else if (singles.length > 1) {
      for (let at = 0; at + 2 <= singles.length; at += 1) words.push([singles.slice(at, at + 2)]);
    }
    singles = "";
  };
  for (const { segment, isWordLike } of segmenter.segment(run)) {
    if (!isWordLike || RUN_ON_BREAKS.has(segment) || RUN_ON_FUNCTION_WORDS.has(segment)) flush();
    else if (segment.length === 1) singles += segment;
    else flush(segment);
  }
  flush();
  return words.length > 0 ? words : [[run]];
}

/** The words of a query. `names` lists, for each tag, everything it goes by. */
function termsOf(query: string, names: ReadonlyArray<readonly string[]>): { terms: Term[]; apart: WrittenApart } {
  const text = plain(query);
  const known = names.map((group) => [...new Set(group.map((name) => plain(name).trim()).filter(Boolean))]);
  const terms = new Map<string, Term>();
  const apart = new Map<string, Array<{ word: string; parts: number }>>();
  const add = (key: string, term: Term) => {
    if (!terms.has(key)) terms.set(key, term);
  };
  /** Other names of the tags this word names, in any language. */
  const otherNames = (word: string): string[] => [
    ...new Set(known.filter((group) => group.includes(word)).flat().filter((name) => name !== word)),
  ];

  for (const written of text.replace(BY_TEXT_RUN, " ").match(ANY_WORD) ?? []) {
    const parts = written.split(JOINER);
    const joined = parts.join("");
    const word = foldPlural(joined);
    if (word.length < 2 || FUNCTION_WORDS.has(joined) || FUNCTION_WORDS.has(word)) continue;
    add(word, { word, texts: otherNames(written) });
    if (parts.length > 1) apart.set(parts[0]!, [...(apart.get(parts[0]!) ?? []), { word, parts: parts.length }]);
  }

  const runOnNames = [...new Set(known.flat())]
    .filter((name) => name.length > 1 && RUN_ON_CHAR.test(name))
    .sort((a, b) => b.length - a.length);
  for (const run of text.match(BY_TEXT_RUN) ?? []) {
    if (HANGUL_CHAR.test(run)) {
      add(run, { word: null, texts: [run, ...otherNames(run)] });
      continue;
    }
    // A tag named inside the run is a word of its own
    let rest = run;
    for (const name of runOnNames) {
      if (!rest.includes(name)) continue;
      add(name, { word: null, texts: [name, ...otherNames(name)] });
      rest = rest.replaceAll(name, " ");
    }
    for (const piece of rest.split(" ").filter(Boolean)) {
      if (rest !== run && piece.length === 1) continue;
      for (const texts of splitRunOn(piece)) {
        if (!RUN_ON_FUNCTION_WORDS.has(texts[0]!)) add(texts[0]!, { word: null, texts });
      }
    }
  }
  return { terms: [...terms.values()].slice(0, MAX_WORDS), apart };
}

/**
 * Finds the playbooks that have any word of the query. More of the words, words fewer playbooks have, and words in the
 * title or a tag name score higher. `tagNames` lists, for each tag, everything it goes by: a query that names one finds
 * the other names too.
 */
export function searchPlaybookWords(
  query: string,
  playbooks: readonly PlaybookWordFields[],
  tagNames: ReadonlyArray<readonly string[]> = [],
): PlaybookWordSearch {
  const { terms, apart } = termsOf(query, tagNames);
  if (terms.length === 0 || playbooks.length === 0) return { words: terms.length, matches: [] };

  const termOf = new Map(terms.flatMap((term, at) => (term.word === null ? [] : [[term.word, at] as const])));
  // The same few thousand words make up most of a library, so each is folded once
  const seen = new Map<string, number | null>();
  const lookUp = (word: string): number | null => {
    let found = seen.get(word);
    if (found === undefined) {
      found = termOf.get(foldPlural(word)) ?? null;
      seen.set(word, found);
    }
    return found;
  };

  const lengths: number[] = [];
  const counts: Float64Array[] = [];
  for (const fields of playbooks) {
    const filled = new Float64Array(terms.length);
    let length = 0;
    for (const [raw, weight, counted] of [
      [fields.title, TITLE_WEIGHT, null],
      [fields.tags, TAGS_WEIGHT, new Set<string>()],
      [fields.body, 1, null],
    ] as const) {
      const text = plain(raw);
      eachWord(text, apart, (word) => {
        if (counted) {
          const folded = foldPlural(word);
          if (counted.has(folded)) return;
          counted.add(folded);
        }
        length += weight;
        const term = lookUp(word);
        if (term !== null) filled[term]! += weight;
      });
      terms.forEach((term, at) => {
        if (term.texts.some((stretch) => hasText(text, stretch))) filled[at]! += weight;
      });
    }
    lengths.push(length);
    counts.push(filled);
  }

  const total = playbooks.length;
  const average = lengths.reduce((sum, length) => sum + length, 0) / total || 1;
  const rarity = terms.map((_, at) => {
    const having = counts.reduce((sum, filled) => sum + (filled[at]! > 0 ? 1 : 0), 0);
    return Math.log(1 + (total - having + 0.5) / (having + 0.5));
  });
  const matches: PlaybookWordMatch[] = [];
  counts.forEach((filled, at) => {
    let score = 0;
    let words = 0;
    const drag = SATURATION * (1 - LENGTH_SHARE + (LENGTH_SHARE * lengths[at]!) / average);
    for (let term = 0; term < terms.length; term += 1) {
      const count = filled[term]!;
      if (count === 0) continue;
      words += 1;
      score += (rarity[term]! * count * (SATURATION + 1)) / (count + drag);
    }
    if (words > 0) matches.push({ at, score, words });
  });
  return { words: terms.length, matches };
}

/** Whether a hit has at least half of the words of the query. Of one or two words, any one will do. */
export function hasHalfTheWords(match: Pick<PlaybookWordMatch, "words">, search: Pick<PlaybookWordSearch, "words">): boolean {
  return match.words * 2 >= search.words;
}

export interface RankedPlaybooks<T> {
  /**
   * Every playbook with any word of the query, closest first. Empty when none has at least half of the words: those that
   * share a word or two are worth a place after closer ones, not as an answer of their own.
   */
  hits: T[];
  /** Those with at least half of the words. How many there are is the number worth telling the user. */
  close: ReadonlySet<T>;
  /** How many words the query came down to; 0 when nothing in it is worth looking up. */
  words: number;
}

/** Equals go by how far they are proven, then in the order they came in: pass the list in the order it has unsearched. */
export function rankPlaybooksByWords<T>(
  items: readonly T[],
  query: string,
  factsOf: (item: T) => PlaybookWordFields & { status: PlaybookKnowledgeStatus },
  tagNames: ReadonlyArray<readonly string[]> = [],
): RankedPlaybooks<T> {
  const facts = items.map(factsOf);
  const search = searchPlaybookWords(query, facts, tagNames);
  const close = new Set(search.matches.filter((match) => hasHalfTheWords(match, search)).map((match) => items[match.at]!));
  const hits = [...search.matches]
    .sort((a, b) => b.score - a.score || comparePlaybookStatus(facts[a.at]!.status, facts[b.at]!.status) || a.at - b.at)
    .map((match) => items[match.at]!);
  return { hits: close.size > 0 ? hits : [], close, words: search.words };
}

/** Everything a tag goes by, and the tag above it. */
export interface PlaybookTagNames {
  id: string;
  parentId: string | null;
  names: readonly string[];
}

export interface PlaybookTagWords {
  /** The names of each tag, for `searchPlaybookWords`. */
  names: ReadonlyArray<readonly string[]>;
  /** What a playbook with these tags is looked up by: their names, and those of the tags above them. */
  textOf(tags: readonly string[]): string;
}

/** A tag the catalog does not list goes by its slug. */
export function playbookTagWords(catalog: readonly PlaybookTagNames[] = []): PlaybookTagWords {
  const byId = new Map(catalog.map((tag) => [tag.id, tag]));
  const texts = new Map<string, string>();
  const textOfTag = (id: string): string => {
    const known = texts.get(id);
    if (known !== undefined) return known;
    const tag = byId.get(id);
    const above = tag?.parentId ? (byId.get(tag.parentId)?.names ?? []) : [];
    const text = tag ? [...tag.names, ...above].join("\n") : id.replaceAll("_", " ");
    texts.set(id, text);
    return text;
  };
  return { names: catalog.map((tag) => tag.names), textOf: (tags) => tags.map(textOfTag).join("\n") };
}
