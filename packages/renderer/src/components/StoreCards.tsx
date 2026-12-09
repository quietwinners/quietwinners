// App store listing cards and product presence panel (ProductFigures, StoreCard, StoreStars).

import { ExternalLink } from "lucide-react";

import { useRenderer } from "../i18n.js";
import {
  formatBytes,
  purchaseRange,
  safeHttpUrl,
  shortDate,
  shownStoreApps,
  STORE_NAMES,
  storePrice,
} from "../model.js";
import type { ProductPanel, StoreApp } from "../types.js";
import { CiteChips, FigureText } from "./CiteChips.js";
import { ScoreStars } from "./Marks.js";
import { Panel } from "./Panel.js";
import { ShotStrip } from "./ProductMedia.js";

export function StoreStars({
  rating,
  ratingCount,
}: {
  rating?: number | null;
  ratingCount?: number | null;
}) {
  const { format, t } = useRenderer();
  if (typeof rating !== "number" || !Number.isFinite(rating)) return null;
  return (
    <div className="rq-store-stars">
      <ScoreStars rating={rating} size={14} showValue />
      {typeof ratingCount === "number" && ratingCount > 0 ? (
        <span className="rq-store-rcount">
          ({t("store.ratings", { count: format.compact(ratingCount) })})
        </span>
      ) : null}
    </div>
  );
}

export function StoreCard({ app }: { app: StoreApp }) {
  const { locale, format, t } = useRenderer();
  const storeKey = `store.${app.store}`;
  const storeLabel = t(storeKey) === storeKey ? STORE_NAMES[app.store] ?? app.store : t(storeKey);
  const href = safeHttpUrl(app.url);
  const price = storePrice(app, t("store.free"), locale);
  const iap = purchaseRange(app, locale);
  const hasDetails =
    Boolean(app.version) ||
    Boolean(app.updatedAt) ||
    Boolean(app.releasedAt) ||
    typeof app.sizeBytes === "number" ||
    Boolean(app.languages?.length) ||
    Boolean(app.privacy?.length) ||
    Boolean(app.dataSafety);

  return (
    <article className={`rq-store-card${app.status === "delisted" ? " is-delisted" : ""}`}>
      <header className="rq-store-head">
        <div className="rq-store-title-wrap">
          <span className="rq-store-badge">{storeLabel}</span>
          {app.status === "delisted" ? (
            <span className="rq-store-delisted">{t("store.delisted")}</span>
          ) : null}
          <h5 className="rq-store-name">
            {href ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                <span>{app.name}</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            ) : (
              app.name
            )}
          </h5>
          {app.developer ? <span className="rq-store-dev">{app.developer}</span> : null}
        </div>
        <StoreStars rating={app.rating} ratingCount={app.ratingCount} />
      </header>

      <dl className="rq-store-metrics">
        <div>
          <dt>{t("store.price")}</dt>
          <dd>{price}</dd>
        </div>
        {iap ? (
          <div>
            <dt>{t("store.iap")}</dt>
            <dd>{iap}</dd>
          </div>
        ) : null}
        {app.installs !== null && app.installs !== undefined ? (
          <div>
            <dt>{t("store.installs")}</dt>
            <dd>
              {typeof app.installs === "number" ? format.compact(app.installs) : String(app.installs)}
            </dd>
          </div>
        ) : null}
        {app.genre ? (
          <div>
            <dt>{t("store.genre")}</dt>
            <dd>{app.genre}</dd>
          </div>
        ) : null}
        {app.contentRating ? (
          <div>
            <dt>{t("store.contentRating")}</dt>
            <dd>{app.contentRating}</dd>
          </div>
        ) : null}
      </dl>

      {app.note ? (
        <p className="rq-store-note">
          <FigureText text={app.note} />
          <CiteChips ids={app.refs} />
        </p>
      ) : app.refs?.length ? (
        <div className="rq-store-refs">
          <CiteChips ids={app.refs} />
        </div>
      ) : null}

      {hasDetails ? (
        <details className="rq-store-details">
          <summary>{t("common.details")}</summary>
          <dl className="rq-store-kv">
            {app.version ? (
              <div>
                <dt>{t("store.version")}</dt>
                <dd>{app.version}</dd>
              </div>
            ) : null}
            {app.releasedAt ? (
              <div>
                <dt>{t("store.released")}</dt>
                <dd>{shortDate(app.releasedAt, locale)}</dd>
              </div>
            ) : null}
            {app.updatedAt ? (
              <div>
                <dt>{t("store.updated")}</dt>
                <dd>{shortDate(app.updatedAt, locale)}</dd>
              </div>
            ) : null}
            {typeof app.sizeBytes === "number" ? (
              <div>
                <dt>{t("store.size")}</dt>
                <dd>{formatBytes(app.sizeBytes, locale)}</dd>
              </div>
            ) : null}
            {app.languages && app.languages.length > 0 ? (
              <div>
                <dt>{t("store.languages")}</dt>
                <dd>{app.languages.slice(0, 6).join(", ")}</dd>
              </div>
            ) : null}
          </dl>

          {app.privacy && app.privacy.length > 0 ? (
            <div className="rq-store-privacy">
              <h6>{t("store.privacy")}</h6>
              <ul>
                {app.privacy.map((p, idx) => (
                  <li key={idx}>
                    <strong>{p.category}</strong>
                    {p.purposes?.length ? `: ${p.purposes.join(", ")}` : ""}
                    {p.items?.length ? ` (${p.items.join(", ")})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {app.dataSafety ? (
            <div className="rq-store-privacy">
              <h6>{t("store.dataSafety")}</h6>
              <p>
                {app.dataSafety.collected?.length
                  ? `Collected: ${app.dataSafety.collected.join(", ")}. `
                  : ""}
                {app.dataSafety.shared?.length
                  ? `Shared: ${app.dataSafety.shared.join(", ")}. `
                  : ""}
                {app.dataSafety.encrypted === true ? "Encrypted in transit. " : ""}
                {app.dataSafety.deletable === true ? "Data deletion available." : ""}
              </p>
            </div>
          ) : null}
        </details>
      ) : null}
    </article>
  );
}

export interface ProductFiguresProps {
  panel: ProductPanel;
  id?: string;
  figureNo?: string | null;
  title?: string | null;
  caption?: string | null;
  refs?: readonly string[];
}

export function ProductFigures({
  panel,
  id = "product-panel",
  figureNo,
  title,
  caption,
  refs,
}: ProductFiguresProps) {
  const { locale, t } = useRenderer();
  const stores = shownStoreApps(panel);
  const allRefs = refs ?? panel.refs;

  return (
    <Panel
      id={id}
      figureNo={figureNo}
      title={title || panel.name || t("block.product")}
      subtitle={panel.tagline}
      meta={panel.asOf ? t("common.asOf", { date: shortDate(panel.asOf, locale) }) : undefined}
      caption={caption ?? panel.summary}
      refs={allRefs}
      className="rq-panel--product"
    >
      <div className="rq-product">
        {panel.platforms?.length || panel.pricingModel || panel.category ? (
          <div className="rq-product-tags">
            {panel.category ? <span className="rq-tag">{panel.category}</span> : null}
            {panel.pricingModel ? <span className="rq-tag">{panel.pricingModel}</span> : null}
            {panel.platforms?.map((plat) => (
              <span key={plat} className="rq-tag rq-tag--soft">
                {plat}
              </span>
            ))}
          </div>
        ) : null}

        {panel.highlights && panel.highlights.length > 0 ? (
          <ul className="rq-product-highlights">
            {panel.highlights.map((h, idx) => (
              <li key={idx}>
                <FigureText text={h} />
              </li>
            ))}
          </ul>
        ) : null}

        {panel.media && panel.media.length > 0 ? <ShotStrip items={panel.media} /> : null}

        {stores.length > 0 ? (
          <div className="rq-store-grid">
            {stores.map((app, idx) => (
              <StoreCard key={`${app.store}-${app.name}-${idx}`} app={app} />
            ))}
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
