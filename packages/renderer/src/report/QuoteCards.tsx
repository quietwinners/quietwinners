import {
  ArrowBigUp,
  BadgeCheck,
  ChartNoAxesColumn,
  Eye,
  Heart,
  type LucideIcon,
  MessageCircle,
  Repeat2,
  Star,
  ThumbsUp,
} from "lucide-react";
import type { CSSProperties } from "react";

import { Cites, RichText } from "./Citations.js";
import { type ReportMessage, reportText } from "./lib/copy.js";
import { formatDecimal } from "./lib/format.js";
import {
  asOfDate,
  compactNumber,
  formatDate,
  groupCites,
  initialsOf,
  notableDate,
  postAuthor,
  type PostStatKey,
  postStats,
  type QuoteAuthor,
  quoteAuthor,
  quoteLink,
  safeHttpUrl,
  STORE_NAMES,
  storeOfUrl,
} from "./model.js";
import { ItemCites, LiftedCites, useLiftedCites } from "./Panel.js";
import { useChartEnv } from "./ReportContext.js";
import { SiteIcon } from "./SiteIcon.js";
import { StoreStars } from "./StoreCards.js";
import type { Figure, PostImage, QuotePost, Source } from "./types.js";

type QuoteItem = Extract<Figure, { type: "quotes" }>["items"][number];

interface CardItem {
  item: QuoteItem;
  index: number;
  url: string | null;
}

interface Card {
  key: string;
  author: QuoteAuthor;
  /** One of the quotes has the title in front, see quotesTitle. */
  told: boolean;
  source: Source | undefined;
  /** Details of the post, from the first quote here that has them. */
  post: QuotePost | undefined;
  items: CardItem[];
}

// Derived from the name, so that a person has the same color all through the report
function avatarColor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return `var(--rq-cat-${(hash % 5) + 1})`;
}

// Default icons; LinkedIn and YouTube have others for some numbers, see `statIcon`
const STAT_ICONS: Readonly<Record<PostStatKey, LucideIcon>> = {
  replies: MessageCircle,
  reposts: Repeat2,
  likes: Heart,
  views: ChartNoAxesColumn,
  score: ArrowBigUp,
  comments: MessageCircle,
  rating: Star,
};

const STAT_LABELS: Readonly<Record<PostStatKey, ReportMessage>> = {
  replies: "Replies",
  reposts: "Reposts",
  likes: "Likes",
  views: "Views",
  score: "Points",
  comments: "Comments",
  rating: "Rating",
};

function statIcon(platform: QuotePost["platform"], key: PostStatKey): LucideIcon {
  if (key === "likes" && (platform === "linkedin" || platform === "youtube")) return ThumbsUp;
  if (key === "views" && platform === "youtube") return Eye;
  return STAT_ICONS[key];
}

// Pages whose icon stands for a platform that has several addresses, some with an icon of their own
const YOUTUBE_HOME = { url: "https://www.youtube.com" };
const STORE_HOMES = {
  appstore: { url: "https://apps.apple.com" },
  play: { url: "https://play.google.com" },
};

interface CardHead {
  /** Has the author's picture or initials on the left and the platform's icon on the right. */
  person: boolean;
  primary: string;
  secondary: string | null;
  icon: Pick<Source, "url"> | undefined;
}

/** What the head of a card says: who wrote the post, or the place it was written in. */
function cardHead(author: QuoteAuthor, source: Source | undefined): CardHead {
  const { platform, name, handle, community } = author;
  const site = source?.name ?? "";
  const who = name ?? handle ?? site;
  switch (platform) {
    case "x":
      return { person: true, primary: who, secondary: handle && `@${handle}`, icon: source };
    case "linkedin":
      return { person: true, primary: who, secondary: "LinkedIn", icon: source };
    case "product_hunt":
      return { person: true, primary: who, secondary: site, icon: source };
    case "youtube":
      // A page of YouTube itself, or a video whose channel is not known, is nobody's
      return name
        ? { person: true, primary: name, secondary: "YouTube", icon: YOUTUBE_HOME }
        : { person: false, primary: "YouTube", secondary: null, icon: YOUTUBE_HOME };
    case "reddit":
      return { person: false, primary: community ?? site, secondary: name, icon: source };
    case "hn":
      return { person: false, primary: "Hacker News", secondary: name, icon: source };
    case "app_store": {
      const store = storeOfUrl(source?.url);
      return store
        ? { person: false, primary: STORE_NAMES[store], secondary: name, icon: STORE_HOMES[store] }
        : { person: false, primary: site, secondary: name, icon: source };
    }
    case "web":
      return { person: false, primary: site, secondary: name, icon: source };
  }
}

/**
 * Numbers of a post: likes, comments, and so on. The date they were counted on is written when it
 * is not in the month of the research.
 */
function PostStats({ post }: { post: QuotePost }) {
  const { locale, runDate } = useChartEnv();
  const t = reportText(locale);
  const stats = postStats(post);
  const countedAt = runDate ? notableDate(post.counted_at, runDate) : undefined;
  if (!stats.length) return null;
  return (
    <ul className="rq-qcard-stats">
      {stats.map(({ key, value }) => {
        const Icon = statIcon(post.platform, key);
        return (
          <li key={key}>
            <Icon aria-hidden="true" strokeWidth={1.8} />
            <span>
              {key === "rating" ? formatDecimal(value, locale, 1, 1) : compactNumber(value, locale)}
            </span>
            <span className="sr-only">{t(STAT_LABELS[key])}</span>
          </li>
        );
      })}
      {countedAt && (
        <li className="rq-qcard-asof">
          {t("as of {date}", { date: asOfDate(countedAt, runDate ?? "", locale) })}
        </li>
      )}
    </ul>
  );
}

/** X's mark for verified accounts: a blue disc with a scalloped edge and a white check. */
function XVerified({ label }: { label: string }) {
  return (
    <svg className="rq-x-badge" viewBox="0 0 22 22" role="img" aria-label={label}>
      <g fill="currentColor">
        <circle cx={11} cy={11} r={7.4} />
        {X_BADGE_BUMPS.map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={3.3} />
        ))}
      </g>
      <path className="rq-x-badge-check" d="M7.3 11.2l2.5 2.5 4.9-5.3" />
    </svg>
  );
}

// Centers of the circles that make the scalloped edge
const X_BADGE_BUMPS: readonly (readonly [number, number])[] = [
  [11, 4.4],
  [15.7, 6.3],
  [17.6, 11],
  [15.7, 15.7],
  [11, 17.6],
  [6.3, 15.7],
  [4.4, 11],
  [6.3, 6.3],
];

/**
 * Foot of a card for a post on X, in the layout used there: date and views, then replies, reposts,
 * and likes. The date is the link to the post.
 */
function XPostFooter({
  url,
  texts,
  date,
  post,
}: {
  url: string | null;
  texts: readonly string[];
  date: string | undefined;
  post: QuotePost | undefined;
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const stats = post ? postStats(post) : [];
  const views = stats.find((stat) => stat.key === "views");
  const actions = stats.filter((stat) => stat.key !== "views");
  const when = date ? formatDate(date, locale) : t("Open the original");
  return (
    <>
      {(url || date || views) && (
        <p className="rq-x-time">
          {url ? (
            <a href={quoteLink(url, texts)} target="_blank" rel="noopener noreferrer">
              {when}
            </a>
          ) : (
            date && <span>{when}</span>
          )}
          {views && (
            <span>
              {(url || date) && "· "}
              <b>{compactNumber(views.value, locale)}</b> {t("views")}
            </span>
          )}
        </p>
      )}
      {actions.length > 0 && (
        <ul className="rq-x-actions">
          {actions.map(({ key, value }) => {
            const Icon = STAT_ICONS[key];
            return (
              <li key={key}>
                <Icon aria-hidden="true" strokeWidth={1.8} />
                <span>{compactNumber(value, locale)}</span>
                <span className="sr-only">{t(STAT_LABELS[key])}</span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/**
 * Whether a quote has the title of its post in front already, so that the card need not repeat it.
 * Words that go on behind the title are a sentence that starts alike, except for videos, apps, and
 * reviews, whose own words often start that way.
 */
function quotesTitle(text: string, { platform, context }: QuoteAuthor): boolean {
  if (context === null || !text.startsWith(context)) return false;
  if (platform === "youtube" || platform === "app_store") return true;
  return !/^ *[\p{L}\p{N}]/u.test(text.slice(context.length));
}

/**
 * Quotes as cards that look like the place they come from: posts, forum threads, store reviews, or
 * passages of an article. Neighboring quotes from the same author, post, or article share a card;
 * when they come from several links, each keeps its own date, numbers, and link.
 */
export function QuoteCards({ figure }: { figure: Extract<Figure, { type: "quotes" }> }) {
  const { locale, sources, titles, mediaUrl, mediaRemoved, numbers } = useChartEnv();
  const lifted = useLiftedCites();
  const t = reportText(locale);
  const image = (picture: PostImage | undefined) =>
    picture && !mediaRemoved(picture.path) ? mediaUrl(picture.path) : null;
  const cards: Card[] = [];
  figure.items.forEach((item, index) => {
    const id = item.source[0] ?? "";
    const source = sources.get(id);
    const url = source && source.visibility !== "desk" ? safeHttpUrl(source.url) : null;
    const title = titles.get(id);
    // The name of the site stands in for a missing title, and says nothing new
    const read = quoteAuthor(url, item.speaker, title === source?.name ? undefined : title);
    const author = item.post ? postAuthor(item.post, read) : read;
    const told = quotesTitle(item.text, author);
    // One card per page on websites and on X, per author everywhere else, and per video of a channel
    const { platform } = author;
    const page =
      platform === "web" || platform === "x"
        ? (url ?? id)
        : (author.handle ?? author.name ?? url ?? id);
    const key = [platform, page, ...(platform === "youtube" ? [title] : [])].join(":");
    const last = cards.at(-1);
    if (last && last.key === key) {
      last.items.push({ item, index, url });
      // Some sources of a page may lack its title, so it comes from the first one that has it
      if (!last.author.context && author.context)
        last.author = { ...last.author, context: author.context };
      if (told && author.context === last.author.context) last.told = true;
      if (!last.post && item.post) last.post = item.post;
    } else cards.push({ key, author, told, source, post: item.post, items: [{ item, index, url }] });
  });
  return (
    <div className="rq-qcards" data-many={cards.length > 2 || undefined}>
      {cards.map((card) => {
        const { source, post } = card;
        const author = card.told ? { ...card.author, context: null } : card.author;
        const { person, primary, secondary, icon } = cardHead(author, source);
        // A single store review shows its stars in the corner; several on one card keep them below
        const stars =
          author.platform === "app_store" && card.items.length === 1
            ? post?.metrics?.rating
            : undefined;
        const avatar = image(post?.avatar);
        const communityIcon = image(post?.community_icon);
        const urls = new Set(card.items.map(({ url }) => url));
        const dates = new Set(card.items.map(({ item }) => item.date ?? ""));
        const perItem = urls.size > 1;
        const sharedDate = !perItem && dates.size === 1 ? card.items[0]?.item.date : undefined;
        const link = (url: string | null, texts: readonly string[]) =>
          url && (
            <a
              className="rq-qcard-open"
              href={quoteLink(url, texts)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("Open the original")}
            </a>
          );
        const meta = (date: string | undefined, url: string | null, texts: readonly string[]) =>
          (date || url) && (
            <p className="rq-qcard-meta">
              {date && <span>{formatDate(date, locale)}</span>}
              {link(url, texts)}
            </p>
          );
        const who = author.name ?? author.handle ?? source?.name ?? "";
        // Sources that all quotes on the card share go after the name at the top
        const cardCites = groupCites(
          card.items.map(({ item }) => item.source),
          lifted,
          numbers,
        );
        return (
          <article
            key={`${card.key}-${card.items[0]?.index}`}
            className="rq-qcard"
            data-platform={author.platform}
          >
            <header className="rq-qcard-head">
              {person ? (
                avatar ? (
                  <img className="rq-qcard-photo" src={avatar} alt="" loading="lazy" />
                ) : (
                  <span
                    className="rq-qcard-av"
                    style={{ "--av": avatarColor(who) } as CSSProperties}
                    aria-hidden="true"
                  >
                    {initialsOf(who)}
                  </span>
                )
              ) : communityIcon ? (
                <img className="rq-qcard-community" src={communityIcon} alt="" loading="lazy" />
              ) : (
                icon && (
                  <span className="rq-qcard-mark">
                    <SiteIcon source={icon} />
                  </span>
                )
              )}
              <span className="rq-qcard-who">
                <b>
                  {primary}
                  {person &&
                    post?.verified &&
                    (author.platform === "x" ? (
                      <XVerified label={t("Verified account")} />
                    ) : (
                      <BadgeCheck
                        className="rq-qcard-verified"
                        role="img"
                        aria-label={t("Verified account")}
                      />
                    ))}
                  <Cites refs={cardCites} />
                </b>
                {secondary && (
                  <span>
                    {author.platform === "reddit" && avatar && (
                      <img className="rq-qcard-mini" src={avatar} alt="" loading="lazy" />
                    )}
                    {secondary}
                  </span>
                )}
              </span>
              {person && icon && (
                <span className="rq-qcard-platform">
                  <SiteIcon source={icon} />
                </span>
              )}
              {stars !== undefined && (
                <StoreStars rating={stars} label={t("{rating} out of 5", { rating: stars })} />
              )}
            </header>
            {author.context && <p className="rq-qcard-context">{author.context}</p>}
            <LiftedCites ids={cardCites}>
              <ul className="rq-qcard-list">
                {card.items.map(({ item, index, url }) => (
                  <li key={index}>
                    <p className="rq-qcard-text">
                      {author.platform === "web" ? (
                        `“${item.text}”`
                      ) : author.platform === "reddit" ? (
                        <RichText markdown={item.text} inline />
                      ) : (
                        item.text
                      )}
                      <ItemCites refs={item.source} />
                    </p>
                    {perItem && meta(item.date, url, [item.text])}
                    {perItem && item.post && <PostStats post={item.post} />}
                    {!perItem && !sharedDate && item.date && author.platform !== "x" && (
                      <p className="rq-qcard-meta">{formatDate(item.date, locale)}</p>
                    )}
                  </li>
                ))}
              </ul>
            </LiftedCites>
            {author.platform === "x" ? (
              <XPostFooter
                url={card.items[0]?.url ?? null}
                texts={card.items.map(({ item }) => item.text)}
                date={card.items.find(({ item }) => item.date)?.item.date ?? undefined}
                post={post}
              />
            ) : (
              <>
                {!perItem &&
                  meta(
                    sharedDate,
                    card.items[0]?.url ?? null,
                    card.items.map(({ item }) => item.text),
                  )}
                {!perItem && post && stars === undefined && <PostStats post={post} />}
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
