// What people posted about the site itself: which searches to make once a plan is confirmed, when the
// site's name means other things too, and what in a post shows that it is about this site. Fetching is
// left to the caller, so every server searches the same way and labels what it finds the same way.
import type { SiteVisit } from "./baseline.js";
import { isReadAlong, isSearchExcerpt, MATCHED_BY_NOTHING, type PostRecord, postTextKey } from "./posts.js";
import { clip } from "./text.js";

export const MENTION_PLATFORMS = ["reddit", "x", "youtube", "tiktok", "hacker_news"] as const;
export type MentionPlatform = (typeof MENTION_PLATFORMS)[number];

const PLATFORM_LABELS: Readonly<Record<MentionPlatform, string>> = {
  reddit: "Reddit",
  x: "X",
  youtube: "YouTube",
  tiktok: "TikTok",
  hacker_news: "Hacker News",
};

/** What a search goes by: the site's address, its name, the name of its app, or who sells that app. */
export type MentionTerm = "address" | "name" | "app_name" | "seller";
const TERMS: readonly MentionTerm[] = ["address", "name", "app_name", "seller"];

/** Every platform once per term, and one web search that says whether the name means other things. */
export const SITE_MENTIONS_MAX_LOOKUPS = MENTION_PLATFORMS.length * TERMS.length + 1;

const LOOK_BACK_DAYS = 365;

/** The first day posts are looked for: a year back. */
export function siteMentionsSince(now: Date): string {
  return new Date(now.getTime() - LOOK_BACK_DAYS * 86_400_000).toISOString().slice(0, 10);
}

/** An app the site links to, as its store lists it. */
export interface StoreApp {
  store: string;
  /** The number in an App Store link, or the package name on Google Play. */
  id: string;
  name: string;
  seller: string;
}

/** What identifies the site in a post. */
export interface SiteSubject {
  host: string;
  /** The registered domain, for a site on a subdomain of it. */
  domain: string;
  /** Other hosts that are the site too, such as the one its homepage redirects to. */
  otherHosts: readonly string[];
  /** The name people know it by; null when neither the site nor its address gives one. */
  name: string | null;
  /** Company names the site gives. */
  companies: readonly string[];
  apps: readonly StoreApp[];
}

export interface MentionSearch {
  platform: MentionPlatform;
  by: MentionTerm;
  /** The address or the name it goes by. */
  words: string;
  /** What to send: the words as this platform is best asked for them; see `queryFor`. */
  query: string;
  since: string;
}

export interface MentionOutcome {
  status: "ok" | "not_found" | "failed";
  /** Posts and comments, best first, with the comments read alongside at the end. */
  records: readonly unknown[];
  /** Why it failed. */
  reason?: string | null;
}

/** What a web search for the site's name shows. */
export interface NameCheck {
  /** Whether the first result is the site; null when that could not be told. */
  isSite: boolean | null;
  /** The address of the first result. */
  first: string | null;
  /** The hosts of the next results that are someone else's sites. */
  others?: readonly string[];
}

export interface SiteMentions {
  status: "ok" | "not_found" | "failed";
  /** One entry per search that was answered; `query` is the words it went by, without added quotes. */
  value: Array<{ platform: MentionPlatform; by: MentionTerm; query: string; posts: number; about_site: number }>;
  statement: string;
  /** Each post once, those about the site first, with `matched_by`. */
  records: PostRecord[];
  /** The platforms or single searches that did not answer, in words; null when all did. */
  missing: string | null;
}

// ---- Names ----

const clean = (value: unknown): string =>
  typeof value === "string" ? value.normalize("NFKC").replace(/\s+/g, " ").trim() : "";
const keyOf = (value: string): string => clean(value).toLowerCase();
const bareHost = (host: string): string => host.trim().toLowerCase().replace(/^www\./, "");
const hostOf = (url: unknown): string => {
  try {
    return bareHost(new URL(String(url)).hostname);
  } catch {
    return "";
  }
};
const firstLabel = (host: string): string => bareHost(host).split(".")[0] ?? "";

/** What comes before a tagline: "Example" in "Example - Free Timers" and "Example (beta)". */
const withoutTagline = (name: string): string =>
  clean(name).split(/\s+[-\u2013\u2014|\u00b7\u2022]\s+|:\s+|\s+\(/)[0]!.trim();

/** Longer than this it is a slogan, and nobody writes a slogan in a post. */
const NAME_MAX_WORDS = 4;
const NAME_MAX_CHARS = 60;

const isName = (name: string, host: string): boolean =>
  name.length > 1 &&
  name.length <= NAME_MAX_CHARS &&
  name.split(" ").length <= NAME_MAX_WORDS &&
  bareHost(name) !== bareHost(host);

/** The name to search by: the one the site gives itself, else the one in its address. */
export function siteNameOf(
  visit: Pick<SiteVisit, "brand" | "search_as"> | null,
  host: string,
  domain: string,
): string | null {
  const given = [visit?.brand, ...(visit?.search_as ?? [])]
    .map((name) => withoutTagline(name ?? ""))
    .find((name) => isName(name, host));
  const fromAddress = firstLabel(domain).replace(/-/g, " ");
  return given ?? (isName(fromAddress, host) ? fromAddress : null);
}

/** What is known about the site before its apps are: its addresses, the name to search by, and its companies. */
export function siteSubjectOf(
  site: { host: string; domain: string },
  visit: SiteVisit | null,
): Omit<SiteSubject, "apps"> {
  const landed = hostOf(visit?.excerpts.find((excerpt) => excerpt.page === "home")?.url);
  // A homepage can also redirect to a store or a social page, which is not the site
  const [own, other] = [firstLabel(site.domain), firstLabel(landed)];
  const isSite = other.length > 1 && (other.includes(own) || own.includes(other));
  return {
    host: bareHost(site.host),
    domain: bareHost(site.domain),
    otherHosts: isSite ? [landed] : [],
    name: siteNameOf(visit, site.host, site.domain),
    companies: visit?.check_only ?? [],
  };
}

/** The legal form at the end of a company's name, which people leave out. */
const LEGAL_FORM =
  /[\s,]+(?:co\.?,? ltd|inc|incorporated|llc|l\.l\.c|ltd|limited|corp|(?:public benefit )?corporation|pbc|plc|gmbh|srl|s\.r\.l|b\.v)\.?$/i;
const withoutLegalForm = (name: string): string => clean(name).replace(LEGAL_FORM, "");

const QUERY_MAX_CHARS = 100;

/** A name as words to search by: a colon or a quote mark is an operator to some platforms. */
const wordsOf = (name: string): string =>
  clip(clean(name.replace(/["\u201c\u201d:|()]/g, " ")), QUERY_MAX_CHARS).trim();

/** A name of one word. */
const isOneWord = (name: string): boolean => !name.includes(" ");
/** A capital inside a word, as in "QuimbleBox". */
const INNER_CAPITAL = /\p{Ll}\p{Lu}/u;

/**
 * An address or a name as a platform is best asked for it. Quotes ask for posts with exactly these
 * words. They go where a search without them mostly finds other things, and nowhere they would leave
 * out posts about the site.
 */
function queryFor(platform: MentionPlatform, by: MentionTerm, words: string): string {
  const quoted = `"${words}"`;
  switch (platform) {
    case "reddit":
      // Without quotes it looks for posts on the same subject, few of which give the address. A capital
      // inside a name starts a new word to it, and then it misses posts that write the name in one case
      if (by === "address") return quoted;
      return INNER_CAPITAL.test(words) ? words.toLowerCase() : words;
    case "tiktok":
      // An address by itself finds few videos, most of them about something else. Names do as well either way
      return by === "address" ? quoted : words;
    case "hacker_news":
      // A single word also finds longer words that start with it. In quotes, the words of a longer name
      // have to stand together, which leaves out posts that give only part of it. An address finds the
      // same posts either way
      return by !== "address" && isOneWord(words) ? quoted : words;
    case "x":
    case "youtube":
      // Quotes would leave out posts that give only the name, or only part of it
      return words;
  }
}

/** The searches by app and seller name: one of each, and none that another search already covers. */
function appTerms(subject: SiteSubject, nameIsSearched: boolean): Array<{ by: MentionTerm; words: string }> {
  const taken = new Set([subject.host, subject.name ?? ""].map(keyOf));
  const pick = (by: MentionTerm, names: readonly string[]) => {
    const name = names.map(clean).find(
      (n) => n.length > 1 && !taken.has(keyOf(n)) && !(nameIsSearched && subject.name && hasPhrase(n, subject.name)),
    );
    if (!name) return [];
    taken.add(keyOf(name));
    return [{ by, words: wordsOf(name) }];
  };
  return [
    ...pick("app_name", subject.apps.map((app) => app.name)),
    ...pick("seller", subject.apps.map((app) => withoutLegalForm(app.seller))),
  ];
}

// ---- What shows that a post is about the site ----

const escaped = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Letters of scripts that put spaces between words, and digits: a name does not end inside a run of them. */
const WORD = "[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{N}]";
const startsWord = new RegExp(`^${WORD}`, "u");
const endsWord = new RegExp(`${WORD}$`, "u");

/** Whether a text has these words as they are, not as part of a longer word. */
function hasPhrase(text: string, phrase: string): boolean {
  const wanted = keyOf(phrase);
  if (wanted.length < 2) return false;
  const pattern = `${startsWord.test(wanted) ? `(?<!${WORD})` : ""}${escaped(wanted)}${endsWord.test(wanted) ? `(?!${WORD})` : ""}`;
  return new RegExp(pattern, "u").test(keyOf(text));
}

/**
 * Whether a text has this host, or a subdomain of it, and not a longer host that contains it. Words
 * of a script written without spaces, like Japanese, may touch it, and so may a dash or an underscore
 * that does not lead to more of an address: "_example.com_", "example.com-like".
 */
export function hasHost(text: string, host: string): boolean {
  const wanted = bareHost(host);
  const more = `${WORD}|(?:[_-][\\p{L}\\p{N}_-]*)?\\.[a-z0-9]`;
  return wanted !== "" && new RegExp(`(?<!${WORD}[_-]*)${escaped(wanted)}(?!${more})`, "u").test(keyOf(text));
}

/** Host names and package names: runs of words with dots and no space between them. */
const OTHER_ADDRESS = /[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+/gu;

/** Whether a text has the id of an app, on its own or in a store link. */
function hasAppId(text: string, id: string): boolean {
  if (id.length < 6) return false;
  return new RegExp(`(?<![\\w.-])(?:id)?${escaped(id.toLowerCase())}(?![\\w-]|\\.[a-z0-9])`).test(keyOf(text));
}

const isWithin = (host: string, parent: string): boolean => host === parent || host.endsWith(`.${parent}`);

const subjectHosts = (subject: Pick<SiteSubject, "host" | "otherHosts">): string[] => [
  ...new Set([subject.host, ...subject.otherHosts].map(bareHost).filter(Boolean)),
];

/** Stores and networks where a page can be anyone's, the site's own included. */
const SHARED_HOSTS: readonly string[] = [
  "apps.apple.com",
  "itunes.apple.com",
  "play.google.com",
  "chromewebstore.google.com",
  "apps.microsoft.com",
  "x.com",
  "twitter.com",
  "instagram.com",
  "tiktok.com",
  "youtube.com",
  "facebook.com",
  "linkedin.com",
  "reddit.com",
  "threads.com",
  "discord.com",
  "github.com",
  "producthunt.com",
];

const OTHERS_NAMED = 3;

/** Reads the results of a web search for the site's name, best first. */
export function nameCheckOf(results: readonly unknown[], subject: Omit<SiteSubject, "apps">): NameCheck {
  const first = results
    .map((row) => (row as { url?: unknown } | null)?.url)
    .find((url): url is string => typeof url === "string" && hostOf(url) !== "");
  if (first === undefined) return { isSite: null, first: null };
  const own = [...subjectHosts(subject), bareHost(subject.domain)];
  const isOn = (host: string, hosts: readonly string[]) => hosts.some((known) => isWithin(host, known));
  if (isOn(hostOf(first), own)) {
    const hosts = results.map((row) => hostOf((row as { url?: unknown } | null)?.url));
    const others = hosts.filter((host) => host !== "" && !isOn(host, own) && !isOn(host, SHARED_HOSTS));
    return { isSite: true, first, others: [...new Set(others)].slice(0, OTHERS_NAMED) };
  }
  return { isSite: isOn(hostOf(first), SHARED_HOSTS) ? null : false, first };
}

type Sure = "sure" | "maybe" | "no";
interface Match {
  /** `maybe`: the words are there, but they can mean something else. */
  sure: Sure;
  label: string;
  /** Tied to the site by its name alone, which others may share. */
  byName?: boolean;
}

const NOTHING: Match = { sure: "no", label: MATCHED_BY_NOTHING };

/** Finds what ties a post to the site, strongest first, by looking for exact words only. */
function matchOf(record: PostRecord, subject: SiteSubject, nameIsOwn: boolean): Match {
  const on = record.on as { title?: unknown } | undefined;
  // A comment read alongside its post counts by its own words; its link repeats the title of the post
  const around = isReadAlong(record) ? [] : on ? [on.title] : [record.title, record.community, record.url, record.link];
  const text = [record.text, record.author, ...around].map((part) => (typeof part === "string" ? part : "")).join("\n");
  if (subjectHosts(subject).some((host) => hasHost(text, host))) return { sure: "sure", label: "address" };
  const app = subject.apps.find((a) => hasAppId(text, a.id));
  if (app) return { sure: "sure", label: `app id ${app.id}` };
  const { name } = subject;
  // The word inside some other address, as in trend-example.com, is not the name
  const words = text.replace(OTHER_ADDRESS, " ");
  const has = (phrase: string) => hasPhrase(phrase.includes(".") ? text : words, phrase);
  const others = (names: readonly string[]) =>
    names.map(clean).find((other) => other && !(name && keyOf(other) === keyOf(name)) && has(other));
  // An app named after the site and more is this one; any other app name can be a common phrase
  const appName = others(subject.apps.map((a) => a.name));
  if (appName && name && hasPhrase(appName, name)) return { sure: "sure", label: `app name ${appName}` };
  if (name && nameIsOwn && has(name)) return { sure: "sure", label: `name ${name}`, byName: true };
  if (appName) return { sure: "maybe", label: `maybe app name ${appName}` };
  if (name && has(name)) return { sure: "maybe", label: `maybe name ${name}` };
  // The word in its address, as in the handle @acmeapp of acmeapp.com
  const label = firstLabel(subject.domain);
  if (has(label)) return { sure: "maybe", label: `maybe name ${label}` };
  // A seller is often a person, whose name others share
  const company = others([...subject.companies, ...subject.apps.map((a) => a.seller)].map(withoutLegalForm));
  return company ? { sure: "maybe", label: `maybe company ${company}` } : NOTHING;
}

// ---- The searches ----

export interface SiteMentionsPorts {
  /** Makes these searches and gives one outcome for each, in the same order. */
  search(searches: readonly MentionSearch[]): Promise<readonly MentionOutcome[]>;
  /** Looks the name up in a web search; see `nameCheckOf`. */
  checkName(name: string): Promise<NameCheck>;
  /** The apps the site links to, once the store data is in. */
  apps: Promise<readonly StoreApp[]>;
}

interface Searched {
  search: MentionSearch;
  outcome: MentionOutcome;
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Searches every platform by the site's address, and by its name when a web search for the name opens
 * on the site. App and seller names follow once the store data is in. A search that fails leaves the
 * others alone. With `inTurn` the address goes first, and a platform that did not answer it is not
 * asked again.
 */
export async function collectSiteMentions(
  subject: Omit<SiteSubject, "apps">,
  ports: SiteMentionsPorts,
  options: { since: string; inTurn?: boolean },
): Promise<SiteMentions> {
  const { since } = options;
  const done: Searched[] = [];
  const silent = new Set<MentionPlatform>();
  const run = async (terms: ReadonlyArray<{ by: MentionTerm; words: string }>) => {
    const searches = terms.flatMap(({ by, words }) =>
      MENTION_PLATFORMS.filter((platform) => !silent.has(platform)).map(
        (platform): MentionSearch => ({ platform, by, words, query: queryFor(platform, by, words), since }),
      ),
    );
    if (!searches.length) return;
    const outcomes = await ports
      .search(searches)
      .catch((error: unknown) => searches.map((): MentionOutcome => ({ status: "failed", records: [], reason: reasonOf(error) })));
    searches.forEach((search, i) => {
      done.push({ search, outcome: outcomes[i] ?? { status: "failed", records: [], reason: "no answer" } });
    });
  };

  const byAddress = run([{ by: "address", words: bareHost(subject.host) }]);
  if (options.inTurn) {
    await byAddress;
    for (const { search, outcome } of done) if (outcome.status === "failed") silent.add(search.platform);
  }
  const { name } = subject;
  const listed = ports.apps.catch((): readonly StoreApp[] => []);
  const check = async (words: string): Promise<NameCheck> => {
    const found = await ports.checkName(words).catch((): NameCheck => ({ isSite: null, first: null }));
    const { isSite, first } = found;
    // The store page of an app the site links to is the site's own
    return isSite === null && first && (await listed).some((app) => hasAppId(first, app.id)) ? { isSite: true, first } : found;
  };
  const checking: Promise<NameCheck | null> = name ? check(name) : Promise.resolve(null);
  const byName = checking.then((checked) => (name && checked?.isSite ? run([{ by: "name", words: wordsOf(name) }]) : undefined));
  const byApp = Promise.all([checking, listed]).then(([checked, apps]) =>
    run(appTerms({ ...subject, apps }, checked?.isSite === true)),
  );
  await Promise.all([byAddress, byName, byApp]);

  const order = ({ search }: Searched) =>
    TERMS.indexOf(search.by) * MENTION_PLATFORMS.length + MENTION_PLATFORMS.indexOf(search.platform);
  done.sort((a, b) => order(a) - order(b));
  return siteMentionsOf({ ...subject, apps: await listed }, await checking, done, since);
}

const RANK: Readonly<Record<Sure, number>> = { sure: 0, maybe: 1, no: 2 };

function siteMentionsOf(
  subject: SiteSubject,
  check: NameCheck | null,
  searched: readonly Searched[],
  since: string,
): SiteMentions {
  const nameIsOwn = check?.isSite === true;
  const answered = searched.filter(({ outcome }) => outcome.status !== "failed");
  const recordsOf = ({ outcome }: Searched): PostRecord[] =>
    outcome.records.filter((r): r is PostRecord => !!r && typeof r === "object" && !Array.isArray(r));

  // A post several searches found counts once: the copy that says more, at its best place in any of them
  interface Hit {
    record: PostRecord;
    place: number;
    platform: number;
    match: Match;
  }
  const hits = new Map<string, Hit>();
  const comments = new Map<string, PostRecord>();
  const aboutIts = new Set<string>();
  for (const entry of answered) {
    let place = 0;
    for (const record of recordsOf(entry)) {
      const key = postTextKey(record);
      const match = matchOf(record, subject, nameIsOwn);
      if (isReadAlong(record)) {
        if (!comments.has(key)) comments.set(key, match.sure === "no" ? record : { ...record, matched_by: match.label });
        if (match.sure === "sure") aboutIts.add(postTextKey({ url: (record.on as { url?: unknown }).url }));
        continue;
      }
      const held = hits.get(key);
      const fuller = !held || (isSearchExcerpt(held.record) && !isSearchExcerpt(record));
      hits.set(key, {
        record: fuller ? record : held.record,
        place: Math.min(place, held?.place ?? place),
        platform: MENTION_PLATFORMS.indexOf(entry.search.platform),
        match: fuller || RANK[match.sure] < RANK[held.match.sure] ? match : held.match,
      });
      place += 1;
    }
  }
  for (const [key, hit] of hits) {
    if (hit.match.sure !== "sure" && aboutIts.has(key)) hit.match = { sure: "sure", label: "its comments" };
  }
  // Platforms take turns, so the first page shows a bit of each
  const ranked = [...hits.values()].sort(
    (a, b) => RANK[a.match.sure] - RANK[b.match.sure] || a.place - b.place || a.platform - b.platform,
  );

  const value = answered.map((entry) => {
    const own = recordsOf(entry).filter((record) => !isReadAlong(record));
    const about = own.filter((record) => hits.get(postTextKey(record))?.match.sure === "sure");
    const { platform, by, words } = entry.search;
    return { platform, by, query: words, posts: own.length, about_site: about.length };
  });
  const failed = searched.filter(({ outcome }) => outcome.status === "failed");
  const missing = missingText(answered, failed).join(" ") || null;
  return {
    status: !answered.length ? "failed" : hits.size ? "ok" : "not_found",
    value,
    statement: statementOf(subject, check, { answered, missing, since, ranked: ranked.map((hit) => hit.match) }),
    records: [...ranked.map(({ record, match }) => ({ ...record, matched_by: match.label })), ...comments.values()],
    missing,
  };
}

// ---- What the agent is told ----

const andList = (items: readonly string[]): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

const TERM_WORDS: Readonly<Record<MentionTerm, string>> = {
  address: "",
  name: "the name ",
  app_name: "the app name ",
  seller: "the seller ",
};
const termText = ({ by, words }: Pick<MentionSearch, "by" | "words">): string => `${TERM_WORDS[by]}${words}`;
const platformList = (entries: readonly Searched[]): string =>
  andList([...new Set(entries.map(({ search }) => PLATFORM_LABELS[search.platform]))]);

function statementOf(
  subject: SiteSubject,
  check: NameCheck | null,
  input: { answered: readonly Searched[]; missing: string | null; since: string; ranked: readonly Match[] },
): string {
  const { answered, missing, ranked } = input;
  const parts: string[] = [];
  if (answered.length) {
    const terms = andList([...new Set(answered.map(({ search }) => termText(search)))]);
    const where = `since ${input.since} for ${terms} on ${platformList(answered)}`;
    if (!ranked.length) parts.push(`No posts were found ${where}.`);
    else {
      const about = ranked.filter((match) => match.sure === "sure");
      const byName = about.filter((match) => match.byName).length;
      const byAddress = about.length - byName;
      const [first, second] = [
        ...(byAddress ? [{ count: byAddress, what: "the site's address or app" }] : []),
        ...(byName ? [{ count: byName, what: byAddress ? "only its name" : "only the site's name" }] : []),
      ];
      parts.push(`${ranked.length} ${ranked.length === 1 ? "post" : "posts"} ${where}.`);
      parts.push(
        first
          ? `${first.count} of them ${first.count === 1 ? "gives" : "give"} ${first.what}${second ? ` and ${second.count} ${second.what}` : ""}${about.length < ranked.length ? "; the others come last" : ""} (\`matched_by\` says what ties each to the site).`
          : "None of them gives the site's address or app (`matched_by` says what else ties one to the site).",
      );
    }
  }
  if (missing) parts.push(missing);
  if (subject.name && check) {
    const { name } = subject;
    const opensOn = hostOf(check.first);
    if (check.isSite) {
      const others = check.others?.length ? `; other results are on ${andList(check.others)}` : "";
      parts.push(`A web search for ${name} opens on this site, so the name was searched alone${others}.`);
    }
    else if (check.isSite === false) {
      parts.push(
        `${name} also means other things (a web search for it opens on ${opensOn}), so it was not searched alone: add a word for what the site does.`,
      );
    } else {
      const why = opensOn
        ? `a web search for it opens on ${opensOn}, which does not show whether it also means other things`
        : "no web search could show whether it also means other things";
      parts.push(`${name} was not searched alone: ${why}. If it is distinctive, search for it with \`social.mentions\`.`);
    }
  }
  return parts.join(" ");
}

/** The platforms that did not answer at all, then single searches that failed on one that otherwise did. */
function missingText(answered: readonly Searched[], failed: readonly Searched[]): string[] {
  const up = new Set(answered.map(({ search }) => search.platform));
  const down = failed.filter(({ search }) => !up.has(search.platform));
  const partly = failed.filter(({ search }) => up.has(search.platform));
  const byReason = new Map<string, Searched[]>();
  for (const entry of down) {
    const reason = entry.outcome.reason?.trim() || "the source failed.";
    byReason.set(reason, [...(byReason.get(reason) ?? []), entry]);
  }
  return [
    ...[...byReason].map(([reason, entries]) => `Not searched: ${platformList(entries)} (${reason.replace(/\.$/, "")}).`),
    ...(partly.length
      ? [`Failed: ${andList(partly.map(({ search }) => `${PLATFORM_LABELS[search.platform]} for ${termText(search)}`))}.`]
      : []),
  ];
}

// ---- What a card is told ----

/**
 * The searches the server made already, from a recorded answer to `social.site_mentions`: each query
 * once, with how many of the posts every platform gave for it are about the site, such as "5 of 16".
 */
export function searchesMade(value: unknown): Array<{ query: string; about_site: Record<string, string> }> {
  const made = new Map<string, Record<string, string>>();
  for (const item of (Array.isArray(value) ? value : []) as Array<Partial<SiteMentions["value"][number]> | null>) {
    if (typeof item?.query !== "string" || typeof item.platform !== "string") continue;
    made.set(item.query, { ...made.get(item.query), [item.platform]: `${Number(item.about_site)} of ${Number(item.posts)}` });
  }
  return [...made].map(([query, about_site]) => ({ query, about_site }));
}

/** The words the server searched the site by, from a recorded answer to `social.site_mentions`. */
export function searchedTerms(value: unknown): Array<{ by: MentionTerm; query: string }> {
  if (!Array.isArray(value)) return [];
  const terms = new Map<string, { by: MentionTerm; query: string }>();
  for (const item of value as Array<{ by?: unknown; query?: unknown } | null>) {
    if (typeof item?.query === "string" && TERMS.includes(item.by as MentionTerm)) {
      terms.set(`${String(item.by)} ${item.query}`, { by: item.by as MentionTerm, query: item.query });
    }
  }
  return [...terms.values()];
}
