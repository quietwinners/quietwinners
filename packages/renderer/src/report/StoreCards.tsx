import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  type LucideIcon,
  ScanEye,
  ShieldCheck,
  UserRound,
  UserRoundX,
} from "lucide-react";
import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { holdPage, shiftPage } from "./anchor.js";
import { CellLines, type DataRow, DataTable } from "./ChannelPanels.js";
import { type ReportMessage, reportText } from "./lib/copy.js";
import { formatDecimal, formatList } from "./lib/format.js";
import {
  asOfDate,
  dataSafetyText,
  formatDate,
  formatNumber,
  formatShare,
  hasStoreFigure,
  listText,
  type PrivacyCard,
  privacyCards,
  privacyCategoryName,
  privacyPurposeName,
  privacySummary,
  PRODUCT_STORES_ID,
  purchasePrice,
  purchaseRange,
  rowStoreApp,
  safeHttpUrl,
  shownStoreApps,
  starFill,
  type StarRow,
  starRows,
  STORE_NAMES,
  storeContentRating,
  type StoreDetail,
  storeDetails,
  storeGenre,
  storeInstalls,
  storePrice,
  storesTitle,
  wrappingDate,
} from "./model.js";
import { ItemCites, Panel } from "./Panel.js";
import { RemovedMedia } from "./RemovedMedia.js";
import { useChartEnv } from "./ReportContext.js";
import { ShotImage, ShotStrip } from "./ShotStrip.js";
import { SiteIcon } from "./SiteIcon.js";
import { TallImage } from "./TallImage.js";
import type { ReportDocument, StoreApp } from "./types.js";

type Translate = ReturnType<typeof reportText>;

/** Five stars, filled up to the rating: 96% of the way for 4.8. */
export function StoreStars({ rating, label }: { rating: number; label: string }) {
  return (
    <span
      className="rq-store-stars"
      style={{ "--fill": starFill(rating) } as CSSProperties}
      role="img"
      aria-label={label}
    >
      ★★★★★
    </span>
  );
}

// The number is already written out; `count` only picks the plural form
function count(value: number, t: Translate, locale: Parameters<typeof formatNumber>[1]): string {
  return t("{number} ratings", {
    number: formatNumber(value, locale, undefined, "card"),
    count: value,
  });
}

/** Name of the store, after its icon. */
function StoreLabel({ app }: { app: StoreApp }) {
  return (
    <p className="rq-store-label">
      <SiteIcon source={{ url: app.url }} />
      {STORE_NAMES[app.store]}
    </p>
  );
}

/** Link to the listing: a plain button, not the download badge of the store. */
function StoreLink({ app }: { app: StoreApp }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const href = safeHttpUrl(app.url);
  if (!href) return null;
  return (
    <a className="rq-store-open" href={href} target="_blank" rel="noopener noreferrer">
      {app.store === "appstore" ? t("View on the App Store") : t("View on Google Play")}
      <ArrowUpRight aria-hidden="true" />
    </a>
  );
}

/** The link at the bottom of a small card, whose head has no room for it. */
function StoreFoot({ app }: { app: StoreApp }) {
  if (!safeHttpUrl(app.url)) return null;
  return (
    <p className="rq-store-foot">
      <StoreLink app={app} />
    </p>
  );
}

// The App Store lists every purchase, Google Play only gives a range of prices
const hasPurchases = (app: StoreApp) =>
  !!(app.in_app_purchase_items?.length || app.in_app_purchase_range);

/** Head of a store card. Small cards leave out the link and have it at the bottom. */
function StoreHead({ app, link = true }: { app: StoreApp; link?: boolean }) {
  const { locale, mediaUrl, mediaRemoved } = useChartEnv();
  const t = reportText(locale);
  const icon = app.icon && !mediaRemoved(app.icon.path) ? mediaUrl(app.icon.path) : null;
  const meta = [storePrice(app, locale), hasPurchases(app) ? t("In-app purchases") : ""].filter(
    Boolean,
  );
  return (
    <>
      <StoreLabel app={app} />
      <div className="rq-store-head">
        {icon ? (
          <img className="rq-store-icon" src={icon} alt="" loading="lazy" />
        ) : (
          <span className="rq-store-icon" aria-hidden="true" />
        )}
        <div className="rq-store-id">
          <h4 className="rq-store-name">
            {app.name}
            <ItemCites refs={Object.values(app.evidence_refs).filter(Boolean)} />
          </h4>
          {app.seller && <p className="rq-store-seller">{app.seller}</p>}
          {meta.length > 0 && <p className="rq-store-meta">{meta.join(" · ")}</p>}
        </div>
        {link && <StoreLink app={app} />}
      </div>
    </>
  );
}

/**
 * Screenshots in a row of equal heights, or one per line when a capture of a whole page is among
 * them (ShotStrip). Without `strip` they always get a line each, as captures of a desktop page
 * would be too small in a row. On a line of its own, a tall one is folded to the height `fold`.
 */
function Shots({
  items,
  fold,
  strip = true,
}: {
  items: { key: string; path: string; alt: string }[];
  fold?: number;
  strip?: boolean;
}) {
  const { mediaUrl, mediaRemoved } = useChartEnv();
  const shown = items.map((item) => ({
    ...item,
    src: mediaRemoved(item.path) ? null : mediaUrl(item.path),
  }));
  const removed = <RemovedMedia kind="image" />;
  const pages = (
    <div className="rq-pages">
      {shown.map((item) =>
        item.src ? (
          <TallImage key={item.key} src={item.src} alt={item.alt} fill max={fold} />
        ) : (
          <Fragment key={item.key}>{removed}</Fragment>
        ),
      )}
    </div>
  );
  if (!strip) return pages;
  return (
    <ShotStrip fallback={pages}>
      {shown.map((item) =>
        item.src ? (
          <ShotImage key={item.key} src={item.src} alt={item.alt} />
        ) : (
          <span key={item.key} className="rq-strip-item rq-strip-removed">
            {removed}
          </span>
        ),
      )}
    </ShotStrip>
  );
}

/** All screenshots of a listing in one row, which scrolls sideways when they do not fit. */
function StoreShots({ app, className = "rq-store-shots" }: { app: StoreApp; className?: string }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const shots = app.screenshots ?? [];
  if (!shots.length) return null;
  return (
    <div className={className}>
      <Shots
        items={shots.map((shot, i) => ({
          key: `${shot.path}-${i}`,
          path: shot.path,
          alt: t("{store} screenshot {index}", { store: STORE_NAMES[app.store], index: i + 1 }),
        }))}
      />
    </div>
  );
}

/** A bar for each number of stars, as long as its share of the total. */
function StarBars({ rows, value }: { rows: StarRow[]; value: (row: StarRow) => string }) {
  return (
    <ul className="rq-store-bars">
      {rows.map((row) => (
        <li key={row.star}>
          <span className="rq-store-star">{row.star}★</span>
          <span className="rq-store-track" aria-hidden="true">
            <span style={{ width: `${row.share * 100}%` }} />
          </span>
          <span className="rq-store-count">{value(row)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Ratings of a listing. Google Play tells how all of them are spread. The App Store does not, so
 * the stars of the reviews that were read are drawn instead, with a title and dates that say so.
 */
function StoreRatings({ app }: { app: StoreApp }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const all = starRows(app.histogram);
  if (all.length && app.rating != null) {
    const average = formatDecimal(app.rating, locale, 1, 1);
    return (
      <section className="rq-store-sec">
        <h5>{t("Ratings")}</h5>
        <div className="rq-store-rating">
          <div className="rq-store-big">
            <b>{average}</b>
            <StoreStars rating={app.rating} label={t("{rating} out of 5", { rating: average })} />
            {app.rating_count != null && <span>{count(app.rating_count, t, locale)}</span>}
          </div>
          <StarBars rows={all} value={(row) => formatShare(row.share * 100, locale)} />
        </div>
      </section>
    );
  }
  const sample = starRows(app.review_ratings);
  if (!sample.length) return null;
  const reviews = sample.reduce((sum, row) => sum + row.count, 0);
  const start = formatDate(app.reviews_date_min, locale);
  const end = formatDate(app.reviews_date_max, locale);
  return (
    <section className="rq-store-sec">
      <h5>{t("Stars in {count} reviews", { count: reviews })}</h5>
      {start && end && (
        <p className="rq-store-note">{t("Reviews posted {start} – {end}", { start, end })}</p>
      )}
      <StarBars rows={sample} value={(row) => formatNumber(row.count, locale, undefined, "card")} />
    </section>
  );
}

/** In-app purchases of an App Store listing, by the names they have in the store. */
function Purchases({ app }: { app: StoreApp }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const items = app.in_app_purchase_items ?? [];
  if (!items.length) return null;
  return (
    <section className="rq-store-sec">
      <h5>{t("In-app purchases")}</h5>
      <ul className="rq-store-iap">
        {items.map((item, i) => (
          <li key={i}>
            <span>{item.name}</span>
            <b>{purchasePrice(item, app.currency, locale)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

// The three cards of a privacy label in the App Store
const PRIVACY_COPY: Readonly<
  Record<PrivacyCard["type"], { title: ReportMessage; icon: LucideIcon }>
> = {
  "Data Used to Track You": { title: "Used to track you", icon: ScanEye },
  "Data Linked to You": { title: "Linked to you", icon: UserRound },
  "Data Not Linked to You": { title: "Not linked to you", icon: UserRoundX },
};

/** Privacy label of an App Store listing, with one card for each group of data. */
function AppPrivacy({ app }: { app: StoreApp }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const cards = privacyCards(app.privacy_entries ?? []);
  if (!cards.length) return null;
  return (
    <section className="rq-store-sec rq-store-wide">
      <h5>{t("App privacy")}</h5>
      <div className="rq-store-privacy">
        {cards.map((card) => {
          const { title, icon: Icon } = PRIVACY_COPY[card.type];
          return (
            <div
              key={card.type}
              className="rq-store-privacy-card"
              style={{ flexGrow: card.categories.length }}
            >
              <h6>
                <Icon aria-hidden="true" />
                {t(title)}
              </h6>
              <p>
                {card.categories
                  .map((category) => privacyCategoryName(category, locale))
                  .join(" · ")}
              </p>
              {card.purposes.length > 0 && (
                <p className="rq-store-privacy-use">
                  {t("Used for {purposes}", {
                    purposes: formatList(
                      card.purposes.map((purpose) => privacyPurposeName(purpose, locale)),
                      locale,
                      "plain",
                    ),
                  })}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Data safety section of a Google Play listing, one line per statement. */
function DataSafety({ app }: { app: StoreApp }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const items = app.data_safety ?? [];
  if (!items.length) return null;
  return (
    <section className="rq-store-sec">
      <h5>{t("Data safety")}</h5>
      <ul className="rq-store-safety">
        {items.map((item, i) => {
          const { headline, detail } = dataSafetyText(item, locale);
          return (
            <li key={i}>
              <ShieldCheck aria-hidden="true" />
              <span>
                {headline}
                {detail && <span className="rq-store-safety-detail">{detail}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface StripCell {
  key: string;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  small?: boolean;
}

// Cells that small cards keep
const COMPACT_CELLS = new Set(["rating", "version", "released"]);

/**
 * An App Store listing with the row of cells its store page has below the name. Cells are narrow,
 * so dates in the year of the research leave out the year. `compact` is the small card shown while
 * the details are closed.
 */
function AppStoreCard({ app, compact = false }: { app: StoreApp; compact?: boolean }) {
  const { locale, runDate } = useChartEnv();
  const t = reportText(locale);
  const dateText = (value: string) =>
    runDate ? asOfDate(value, runDate, locale) : formatDate(value, locale);
  const cells: StripCell[] = [];
  if (app.rating != null) {
    const average = formatDecimal(app.rating, locale, 1, 1);
    cells.push({
      key: "rating",
      label: app.rating_count != null ? count(app.rating_count, t, locale) : t("Ratings"),
      value: average,
      sub: <StoreStars rating={app.rating} label={t("{rating} out of 5", { rating: average })} />,
    });
  }
  if (app.content_rating)
    cells.push({
      key: "age",
      label: t("Age rating"),
      value: app.content_rating,
      // "12+" is an age and gets "Years old" below it, as in the store; ratings in words do not
      sub: /^\d+\+$/.test(app.content_rating) ? t("Years old") : undefined,
    });
  if (app.genre)
    cells.push({
      key: "category",
      label: t("Category"),
      value: <LayoutGrid aria-hidden="true" />,
      sub: storeGenre(app, locale),
    });
  if (app.version)
    cells.push({
      key: "version",
      label: t("Version"),
      value: app.version,
      sub: app.updated ? dateText(app.updated) : undefined,
    });
  if (app.released)
    cells.push({
      key: "released",
      label: t("Released"),
      // In some languages wider than its cell
      value: wrappingDate(dateText(app.released)),
      small: true,
      sub: app.versions_count ? t("{count} versions", { count: app.versions_count }) : undefined,
    });
  const shown = compact ? cells.filter((cell) => COMPACT_CELLS.has(cell.key)) : cells;
  return (
    <section
      className="rq-store"
      data-store="appstore"
      data-compact={compact ? "" : undefined}
      aria-label={STORE_NAMES.appstore}
    >
      <StoreHead app={app} link={!compact} />
      {shown.length > 0 && (
        <dl className="rq-as-strip" style={{ "--cells": shown.length } as CSSProperties}>
          {shown.map((cell) => (
            <div key={cell.key}>
              <dt>{cell.label}</dt>
              <dd className="rq-as-value" data-small={cell.small || undefined}>
                {cell.value}
              </dd>
              {cell.sub && <dd className="rq-as-sub">{cell.sub}</dd>}
            </div>
          ))}
        </dl>
      )}
      {compact ? (
        <StoreFoot app={app} />
      ) : (
        <>
          <StoreShots app={app} />
          <div className="rq-store-grid">
            <Purchases app={app} />
            <StoreRatings app={app} />
          </div>
          <AppPrivacy app={app} />
        </>
      )}
    </section>
  );
}

/** A Google Play listing with the figures its store page has below the name; `compact` as above. */
function PlayCard({ app, compact = false }: { app: StoreApp; compact?: boolean }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const stats: { key: string; value: ReactNode; label: string }[] = [
    ...(app.rating != null
      ? [
          {
            key: "rating",
            value: (
              <>
                {formatDecimal(app.rating, locale, 1, 1)}
                <span className="rq-gp-star" aria-hidden="true">
                  ★
                </span>
              </>
            ),
            label: app.rating_count != null ? count(app.rating_count, t, locale) : t("Ratings"),
          },
        ]
      : []),
    ...(storeInstalls(app, locale)
      ? [{ key: "installs", value: storeInstalls(app, locale), label: t("Downloads") }]
      : []),
    ...(app.content_rating
      ? [{ key: "content", value: storeContentRating(app, locale), label: t("Content rating") }]
      : []),
  ];
  const updated = [
    formatDate(app.updated, locale),
    app.version ? t("version {version}", { version: app.version }) : "",
    app.released ? t("released {date}", { date: formatDate(app.released, locale) }) : "",
  ].filter(Boolean);
  const facts: { key: string; label: string; value: string }[] = [
    ...(purchaseRange(app, locale)
      ? [{ key: "iap", label: t("In-app purchases"), value: purchaseRange(app, locale) }]
      : []),
    ...(app.real_installs != null
      ? [
          {
            key: "installs",
            label: t("Installs"),
            value: formatNumber(app.real_installs, locale, undefined, "card"),
          },
        ]
      : []),
    ...(app.genre
      ? [{ key: "category", label: t("Category"), value: storeGenre(app, locale) }]
      : []),
    ...(updated.length
      ? [{ key: "updated", label: t("Updated"), value: updated.join(" · ") }]
      : []),
  ];
  return (
    <section
      className="rq-store"
      data-store="play"
      data-compact={compact ? "" : undefined}
      aria-label={STORE_NAMES.play}
    >
      <StoreHead app={app} link={!compact} />
      {stats.length > 0 && (
        <ul className="rq-gp-stats">
          {stats.map((stat) => (
            <li key={stat.key}>
              <b>{stat.value}</b>
              <span>{stat.label}</span>
            </li>
          ))}
        </ul>
      )}
      {compact ? (
        <StoreFoot app={app} />
      ) : (
        <>
          <StoreShots app={app} />
          <div className="rq-store-grid">
            <StoreRatings app={app} />
            <DataSafety app={app} />
          </div>
          {facts.length > 0 && (
            <dl className="rq-store-facts">
              {facts.map((fact) => (
                <div key={fact.key}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </section>
  );
}

/** A line for an app that the website links to but that is not in the store. */
function MissingApp({ app }: { app: StoreApp }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const ref = app.evidence_refs.not_found;
  return (
    <p className="rq-store-missing">
      <SiteIcon source={{ url: app.url }} />
      <span>
        {t("{store}: the app the website links to can't be found in the US store", {
          store: STORE_NAMES[app.store],
        })}
        {ref && <ItemCites refs={[ref]} />}
      </span>
    </p>
  );
}

// Height that website screenshots are folded to: enough for the first row of plans on a pricing
// page, with names, prices, and buttons
const SITE_SHOT_FOLD = 420;

/** Website screenshots, one per line, with links to the pages they show. */
function SiteShots({ shots }: { shots: NonNullable<ReportDocument["product_panel"]["site_screenshots"]> }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  if (!shots.length) return null;
  // Pages that were captured signed in say so in their label
  const label = ({ page, signed_in }: { page: string; signed_in?: boolean }) =>
    page === "landing"
      ? signed_in
        ? t("Landing page (signed in)")
        : t("Landing page")
      : page === "pricing"
        ? signed_in
          ? t("Pricing page (signed in)")
          : t("Pricing page")
        : page;
  return (
    <section className="rq-product-site">
      <Shots
        items={shots.map((shot, i) => ({
          key: `${shot.path}-${i}`,
          path: shot.path,
          alt: label(shot),
        }))}
        fold={SITE_SHOT_FOLD}
        strip={false}
      />
      <p className="rq-product-links">
        {shots.map((shot, i) => {
          const href = safeHttpUrl(shot.url);
          return (
            <Fragment key={`${shot.path}-${i}`}>
              {i > 0 && " · "}
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {label(shot)}
                </a>
              ) : (
                label(shot)
              )}
            </Fragment>
          );
        })}
      </p>
    </section>
  );
}

// Names for what the store details hold. Screenshots are named after their store instead.
const DETAIL_LABELS: Readonly<Record<Exclude<StoreDetail["kind"], "shots">, ReportMessage>> = {
  iap: "in-app purchases",
  ratings: "rating distribution",
  privacy: "app privacy",
  safety: "data safety",
};

/** Website screenshots, with a line for each missing app and for a site that links to no store. */
function ProductLook({
  id,
  panel,
  missing,
  title,
  caption,
}: {
  id: string;
  panel: ReportDocument["product_panel"];
  missing: readonly StoreApp[];
  title?: string;
  caption?: ReactNode;
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const noLinks = (panel.notes ?? []).some((note) => note.kind === "no_store_links");
  return (
    <Panel id={id} title={title ?? t("Product look (website screenshots)")} caption={caption}>
      <div className="rq-product">
        <SiteShots shots={panel.site_screenshots ?? []} />
        {missing.map((app, i) => (
          <MissingApp key={i} app={app} />
        ))}
        {noLinks && (
          <p className="rq-product-note">
            {t("No App Store or Google Play link was found on the website's homepage.")}
          </p>
        )}
      </div>
    </Panel>
  );
}

/**
 * Store listings: small cards side by side and one row of screenshots, or full cards once the
 * reader opens the details. When they close again, the page moves to keep the button where it was.
 */
function StoresFigure({
  id,
  panel,
  table,
  title: titleProp,
  caption,
}: {
  id: string;
  panel: ReportDocument["product_panel"];
  table?: ReactNode;
  title?: string;
  caption?: ReactNode;
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const anchor = useRef<number | null>(null);
  useLayoutEffect(() => {
    const top = anchor.current;
    anchor.current = null;
    if (top === null || open || !button.current) return;
    shiftPage(button.current.getBoundingClientRect().top - top);
  }, [open]);
  const apps = shownStoreApps(panel);
  const listed = apps.filter((app) => app.status === "ok");
  const row = rowStoreApp(listed);
  const hint = listText(
    storeDetails(listed, row).map((detail) =>
      detail.kind === "shots"
        ? t("{store} screenshots", { store: STORE_NAMES[detail.store] })
        : t(DETAIL_LABELS[detail.kind]),
    ),
    locale,
  );
  const title = titleProp ?? storesTitle(listed, locale);
  // Stop the page first, in case it is still moving. The effect above then puts the button back.
  const toggle = () => {
    holdPage();
    if (open) anchor.current = button.current?.getBoundingClientRect().top ?? null;
    setOpen(!open);
  };
  const card = (app: StoreApp, compact: boolean) =>
    app.store === "appstore" ? (
      <AppStoreCard app={app} compact={compact} />
    ) : (
      <PlayCard app={app} compact={compact} />
    );
  return (
    <Panel id={id} title={title} table={table} caption={caption}>
      <div className="rq-product rq-stores">
        <div className="rq-stores-body" id={bodyId}>
          {open ? (
            apps.map((app, i) =>
              app.status === "ok" ? (
                <Fragment key={i}>{card(app, false)}</Fragment>
              ) : (
                <MissingApp key={i} app={app} />
              ),
            )
          ) : (
            <>
              <div className="rq-store-pair" data-count={listed.length}>
                {listed.map((app, i) => (
                  <Fragment key={i}>{card(app, true)}</Fragment>
                ))}
              </div>
              {apps
                .filter((app) => app.status !== "ok")
                .map((app, i) => (
                  <MissingApp key={i} app={app} />
                ))}
              {row && <StoreShots app={row} className="rq-store-shots rq-store-row" />}
            </>
          )}
        </div>
        <button
          ref={button}
          type="button"
          className="rq-store-more"
          aria-expanded={open}
          aria-controls={bodyId}
          onPointerDown={holdPage}
          onClick={toggle}
        >
          {open ? t("Hide store details") : t("Show store details")}
          {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>
        {!open && hint && <p className="rq-store-more-hint">{hint}</p>}
      </div>
    </Panel>
  );
}

/** The store listings as a table, one column per store. */
function StoreTable({ apps }: { apps: readonly StoreApp[] }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const ratings = (app: StoreApp) => {
    if (app.rating == null) return "";
    const rating = formatDecimal(app.rating, locale, 1, 1);
    return app.rating_count != null
      ? t("{rating} ({ratings})", { rating, ratings: count(app.rating_count, t, locale) })
      : rating;
  };
  const installs = (app: StoreApp) =>
    [
      storeInstalls(app, locale),
      app.real_installs != null
        ? t("{label}: {value}", {
            label: t("Installs"),
            value: formatNumber(app.real_installs, locale, undefined, "card"),
          })
        : "",
    ].filter(Boolean);
  const purchases = (app: StoreApp) =>
    app.store === "appstore"
      ? (app.in_app_purchase_items ?? []).map(
          (item) => `${item.name} ${purchasePrice(item, app.currency, locale)}`,
        )
      : [purchaseRange(app, locale)].filter(Boolean);
  const version = (app: StoreApp) =>
    app.version && app.updated
      ? t("{version} (updated {date})", {
          version: app.version,
          date: formatDate(app.updated, locale),
        })
      : (app.version ?? "");
  const released = (app: StoreApp) =>
    [
      formatDate(app.released, locale),
      app.versions_count ? t("{count} versions", { count: app.versions_count }) : "",
    ].filter(Boolean);
  const privacy = (app: StoreApp) =>
    app.store === "appstore"
      ? [privacySummary(app.privacy_entries ?? [], locale)].filter(Boolean)
      : (app.data_safety ?? []).map((item) => {
          const { headline, detail } = dataSafetyText(item, locale);
          return detail ? t("{label}: {value}", { label: headline, value: detail }) : headline;
        });
  const reviews = (app: StoreApp) => {
    const sample = starRows(app.review_ratings);
    const start = formatDate(app.reviews_date_min, locale);
    const end = formatDate(app.reviews_date_max, locale);
    return [
      app.reviews_count != null
        ? t("{value} written reviews", {
            value: formatNumber(app.reviews_count, locale, undefined, "card"),
            count: app.reviews_count,
          })
        : "",
      sample.length
        ? `${t("Stars in {count} reviews", { count: app.reviews_fetched ?? 0 })} · ${sample
            .filter((row) => row.count)
            .map((row) => `${row.star}★ ${formatNumber(row.count, locale)}`)
            .join(" · ")}`
        : "",
      start && end ? t("Reviews posted {start} – {end}", { start, end }) : "",
    ].filter(Boolean);
  };
  const rows: [string, string, (app: StoreApp) => string | string[]][] = [
    ["ratings", t("Ratings"), ratings],
    ["installs", t("Download count"), installs],
    ["category", t("Category"), (app) => storeGenre(app, locale)],
    ["rating", t("Age rating"), (app) => storeContentRating(app, locale)],
    ["price", t("Price"), (app) => storePrice(app, locale)],
    ["iap", t("In-app purchases"), purchases],
    ["version", t("Version"), version],
    ["released", t("Released"), released],
    ["privacy", t("App privacy"), privacy],
    ["reviews", t("Reviews"), reviews],
  ];
  const table: DataRow[] = rows.flatMap(([key, label, cell]) => {
    const values = apps.map((app) => {
      const value = cell(app);
      return Array.isArray(value) ? value : value ? [value] : [];
    });
    if (values.every((lines) => !lines.length)) return [];
    return [
      {
        key,
        cells: [
          label,
          ...values.map((lines, i) => (lines.length ? <CellLines key={i} lines={lines} /> : "")),
        ],
      },
    ];
  });
  return (
    <DataTable columns={[t("Item"), ...apps.map((app) => STORE_NAMES[app.store])]} rows={table} />
  );
}

/**
 * The product block. Website screenshots and store listings are a figure each, the second one under
 * `storesId`; with only one of the two there is one figure. Missing apps are named with the
 * listings or, without any, below the screenshots. Store cards follow the layout and the colors of
 * the stores' own pages.
 */
export function ProductFigures({
  id,
  storesId = PRODUCT_STORES_ID,
  panel,
  title,
  caption,
}: {
  id: string;
  storesId?: string;
  panel: ReportDocument["product_panel"];
  title?: string;
  caption?: ReactNode;
}) {
  const listed = shownStoreApps(panel).filter((app) => app.status === "ok");
  const table = listed.length ? <StoreTable apps={listed} /> : undefined;
  if (hasStoreFigure(panel))
    return (
      <>
        <ProductLook id={id} panel={panel} missing={[]} title={title} caption={caption} />
        <StoresFigure id={storesId} panel={panel} table={table} />
      </>
    );
  if (listed.length)
    return <StoresFigure id={id} panel={panel} table={table} title={title} caption={caption} />;
  return (
    <ProductLook
      id={id}
      panel={panel}
      missing={shownStoreApps(panel).filter((app) => app.status !== "ok")}
      title={title}
      caption={caption}
    />
  );
}
