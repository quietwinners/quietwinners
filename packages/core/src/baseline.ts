// The site baseline every card starts from: what the server read on the site itself when the plan was
// confirmed, who the site is and is not, and what already turned out to be missing or unreadable.
import type { PlanNotes, ResearchFinding } from "./cards.js";
import { SITE_MENTIONS_QUESTION } from "./posts.js";
import type { Registry } from "./registry.js";
import { searchedTerms, searchesMade } from "./siteMentions.js";
import { clip } from "./text.js";

/** Kinds of page worth a link of their own. */
export const PAGE_KINDS = ["pricing", "terms", "privacy", "about", "customers", "careers"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];
/** Links by what the page is for; `other` holds the rest, so nobody has to guess an address. */
export type SitePages = Partial<Record<PageKind | "other", string[]>>;

/** Path segments that name the page outright. Anything less certain stays in `other`. */
const PAGE_SLUGS: Readonly<Record<PageKind, readonly string[]>> = {
  pricing: ["pricing", "price", "prices", "plans", "plans-and-pricing"],
  terms: [
    "terms",
    "tos",
    "terms-of-service",
    "terms-of-use",
    "terms-and-conditions",
    "refund",
    "refunds",
    "refund-policy",
  ],
  privacy: ["privacy", "privacy-policy"],
  about: ["about", "about-us", "company", "team", "our-story"],
  customers: ["customers", "case-studies", "testimonials", "customer-stories"],
  careers: ["careers", "jobs", "join-us"],
};
const NAMED_PAGES_MAX = 3;
const OTHER_PAGES_MAX = 30;
const ASSET_RE = /\.(?:css|js|json|xml|txt|ico|png|jpe?g|gif|svg|webp|avif|mp4|webm|pdf|zip|woff2?)$/i;

/** Sorts links found on the site by what their address says the page is for. */
export function sortSitePages(
  urls: readonly string[],
  sameSite: (hostname: string) => boolean,
): SitePages {
  const seen = new Set<string>();
  const out = new Map<PageKind | "other", string[]>();
  const pages = urls
    .flatMap((raw) => {
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        return [];
      }
      if (!/^https?:$/.test(url.protocol) || !sameSite(url.hostname.toLowerCase())) return [];
      url.hash = "";
      url.search = "";
      const segments = url.pathname.split("/").filter(Boolean);
      const key = `${url.hostname}/${segments.join("/")}`.toLowerCase();
      // The front page has its own excerpt; a CDN's own paths are not pages of the site.
      if (!segments.length || segments[0] === "cdn-cgi" || ASSET_RE.test(url.pathname) || seen.has(key)) return [];
      seen.add(key);
      return [{ href: url.href.replace(/\/$/, ""), segments: segments.map((s) => s.toLowerCase().replace(/\.html?$/, "")) }];
    })
    .sort((a, b) => a.segments.length - b.segments.length);
  for (const { href, segments } of pages) {
    // Deeper paths are articles about pricing or a team page of someone else more often than the page itself.
    const last = segments.length <= 2 ? segments.at(-1) : undefined;
    const kind = PAGE_KINDS.find((k) => last !== undefined && PAGE_SLUGS[k].includes(last)) ?? "other";
    const list = out.get(kind) ?? [];
    if (list.length < (kind === "other" ? OTHER_PAGES_MAX : NAMED_PAGES_MAX)) list.push(href);
    out.set(kind, list);
  }
  return Object.fromEntries(out);
}

export interface PageExcerpt {
  /** `home` or one of the page kinds. */
  page: string;
  url: string;
  text: string;
}

/** What the server kept from its own visit to the site. */
export interface SiteVisit {
  as_of: string | null;
  /** The name the site gives itself. */
  brand: string | null;
  /** Names worth searching for besides the host. */
  search_as: string[];
  /** Company names to check a match against, not to search for as the product. */
  check_only: string[];
  pages: SitePages;
  excerpts: PageExcerpt[];
}

export interface BaselineInput {
  host: string;
  visit: SiteVisit | null;
  /** App listings the server matched to this site, such as `app_store:1234567890`. */
  storeIds: readonly string[];
  /** Valid findings of this plan's data questions. */
  findings: readonly Pick<ResearchFinding, "question" | "status" | "statement" | "value">[];
  /** Automatic sources that could not be read, with the reason. */
  failedSources: ReadonlyArray<{ source: string; reason: string }>;
  notes: PlanNotes;
}

export const EXCERPT_TOTAL_MAX_CHARS = 12_000;
/** How the excerpt budget is shared before unused room is passed on, in this order. */
const EXCERPT_SHARE: Readonly<Record<string, number>> = { home: 5_000, pricing: 4_500, about: 2_500 };

/**
 * Cuts page texts to the excerpt budget: each page gets its share, then what the short ones left over
 * goes to the long ones. A cut ends at a line or sentence end where one is near.
 */
export function fitExcerpts(pages: readonly PageExcerpt[], total = EXCERPT_TOTAL_MAX_CHARS): PageExcerpt[] {
  const list = pages.filter((p) => p.text.trim());
  const share = list.map((p) => Math.min(p.text.length, EXCERPT_SHARE[p.page] ?? 1_500));
  let left = total - share.reduce((sum, n) => sum + n, 0);
  list.forEach((p, i) => {
    if (left <= 0) return;
    const more = Math.min(left, p.text.length - share[i]!);
    share[i]! += more;
    left -= more;
  });
  return list.map((p, i) => ({ ...p, text: cutAtBreak(p.text, share[i]!) }));
}

function cutAtBreak(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = clip(text, max);
  const stop = Math.max(head.lastIndexOf("\n"), head.lastIndexOf(". "), head.lastIndexOf("\u3002"));
  return `${head.slice(0, stop > max * 0.8 ? stop + 1 : max).trimEnd()} …`;
}

const NOT_PROOF = "This does not prove there is none.";

/** The baseline as `get_site_research` returns it with a card. */
export function buildBaseline(reg: Registry, input: BaselineInput): Record<string, unknown> {
  const { visit } = input;
  const brand = visit?.brand?.trim() || null;
  const unique = (values: readonly (string | null | undefined)[]) => {
    const seen = new Set<string>();
    return values.flatMap((v) => {
      const text = v?.trim();
      if (!text || seen.has(text.toLowerCase())) return [];
      seen.add(text.toLowerCase());
      return [text];
    });
  };
  // Searches that found nothing were made all the same
  const posts = input.findings.find(
    (f) => f.question === SITE_MENTIONS_QUESTION && (f.status === "supported" || f.status === "not_found"),
  );
  // A name that also means other things is not one to search for by itself
  const searched = searchedTerms(posts?.value);
  const searchable = (name: string | null) =>
    !name || !searched.length || searched.some((t) => t.query.toLowerCase() === name.toLowerCase());
  const notThere = input.findings.filter(
    (f) =>
      f !== posts &&
      reg.questions.get(f.question)?.kind === "data" &&
      (f.status === "not_found" || f.status === "not_applicable"),
  );
  return {
    as_of: visit?.as_of ?? null,
    names: {
      site: input.host,
      brand,
      search_as: unique([
        ...[brand, input.host, ...(visit?.search_as ?? [])].filter(searchable),
        ...searched.filter((t) => t.by !== "seller").map((t) => t.query),
      ]),
      check_only: unique(visit?.check_only ?? []),
      store_ids: unique(input.storeIds),
      not_this_site: input.notes.deadEnds
        .filter((d) => d.kind === "wrong_entity")
        .map((d) => `${d.target}: ${d.result}`),
    },
    pages: Object.fromEntries(
      [...PAGE_KINDS, "other" as const].flatMap((kind) => {
        const urls = visit?.pages[kind] ?? [];
        return urls.length ? [[kind, urls]] : [];
      }),
    ),
    excerpts: fitExcerpts(visit?.excerpts ?? []),
    ...(posts
      ? {
          posts: {
            question: posts.question,
            summary: posts.statement,
            ...(searched.length ? { searched: searchesMade(posts.value) } : {}),
          },
        }
      : {}),
    not_there: notThere.map((f) => ({
      question: f.question,
      note: f.status === "not_applicable" ? `${f.statement} ${NOT_PROOF}` : f.statement,
    })),
    unreachable: [
      ...input.failedSources.map((s) => ({ source: s.source, reason: s.reason })),
      ...input.notes.deadEnds
        .filter((d) => d.kind === "blocked")
        .map((d) => ({ source: d.source, reason: d.result })),
    ],
  };
}
