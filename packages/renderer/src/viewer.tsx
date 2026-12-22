// Pages of a viewer without the web app: the dashboard and the research on one site. Rendered on the
// server only.

import { ExternalLink, Globe, Moon, Printer } from "lucide-react";

import { formatDate } from "./format.js";
import { useRendererContext } from "./i18n.js";
import type {
  ConnectionStatus,
  DashboardData,
  SiteResearchData,
  SiteResearchFinding,
} from "./types.js";
import { displayUrl, iconHost, initialsOf, safeHttpUrl } from "./urls.js";

const shortDate = (date: string | null | undefined, locale: string) =>
  date ? formatDate(date, locale) : "";

/** Initials of a site: these pages load nothing from outside, icons included. */
function SiteMark({ site }: { site: string }) {
  return (
    <span className="qw-viewer-mark" aria-hidden="true">
      {initialsOf(site)}
    </span>
  );
}

function StatusMark({ status }: { status: string }) {
  const { t } = useRendererContext();
  const key = `status.${status}`;
  const label = t(key);
  return (
    <span className="qw-viewer-status" data-status={status}>
      {label === key ? status : label}
    </span>
  );
}

function safeViewerHref(href: string | null | undefined): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (trimmed.startsWith("./") || trimmed.startsWith("../") || trimmed.startsWith("#")) return trimmed;
  return safeHttpUrl(trimmed);
}

export function ConnectionBadge({ status }: { status?: ConnectionStatus | null }) {
  const { formatters, t } = useRendererContext();
  if (!status) return null;
  const label = status.label || (status.connected ? t("viewer.connected") : t("viewer.disconnected"));

  return (
    <span
      className={`qw-viewer-conn${status.connected ? " qw-viewer-conn--on" : ""}`}
      title={status.serverUrl ?? undefined}
    >
      <span className="qw-viewer-conn-dot" aria-hidden="true" />
      <span>{label}</span>
      {status.account ? <span className="qw-viewer-muted">({status.account})</span> : null}
      {typeof status.credits === "number" ? (
        <span>
          {"\u00B7"} {t("viewer.credits", {
            count: formatters.formatNumber(status.credits, { notation: "compact" }),
          })}
        </span>
      ) : null}
    </span>
  );
}

function formatFindingValue(finding: SiteResearchFinding): string | null {
  if (finding.displayValue && finding.displayValue.trim()) return finding.displayValue.trim();
  const v = finding.value;
  if (v === null || v === undefined) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return null;
  }
}

export function DashboardView({ data }: { data: DashboardData }) {
  const { locale, t } = useRendererContext();
  const sites = data.sites ?? [];
  const teardowns = data.teardowns ?? [];

  return (
    <div className="qw-viewer-shell">
      <header className="qw-viewer-bar">
        <div className="qw-viewer-bar-left">
          <span className="qw-viewer-brand">
            <span className="qw-viewer-brand-dot" aria-hidden="true" />
            <span>{t("viewer.brand")}</span>
          </span>
          <ConnectionBadge status={data.connection} />
        </div>
        <div className="qw-viewer-bar-right">
          <button type="button" className="qw-viewer-btn" data-qw-theme-toggle="true">
            <Moon size={14} aria-hidden="true" />
            <span>{t("common.theme")}</span>
          </button>
        </div>
      </header>

      <main className="qw-viewer-main">
        <section className="qw-viewer-hero">
          <h1>{data.title || t("viewer.dashboardTitle")}</h1>
          <p>{data.subtitle || t("viewer.dashboardSubtitle")}</p>
        </section>

        <div className="qw-viewer-search-wrap">
          <label htmlFor="qw-dashboard-search" className="sr-only">
            {t("viewer.searchPlaceholder")}
          </label>
          <input
            id="qw-dashboard-search"
            type="search"
            className="qw-viewer-search"
            placeholder={t("viewer.searchPlaceholder")}
            data-qw-search="true"
            autoComplete="off"
          />
        </div>

        <section className="qw-viewer-section" aria-labelledby="qw-sites-heading">
          <div className="qw-viewer-section-head">
            <h2 id="qw-sites-heading">
              {t("viewer.sitesHeading")} ({sites.length})
            </h2>
          </div>

          {sites.length === 0 ? (
            <p className="qw-viewer-empty">{t("viewer.noSites")}</p>
          ) : (
            <div className="qw-viewer-grid">
              {sites.map((site) => {
                const host = site.host || iconHost(site.site) || site.site;
                const href = safeViewerHref(site.href ?? `/sites/${encodeURIComponent(host)}`);
                const searchText = [site.site, host, ...(site.tags ?? [])].join(" ").toLowerCase();
                const content = (
                  <>
                    <div className="qw-viewer-card-top">
                      <SiteMark site={host} />
                      <div>
                        <h3 className="qw-viewer-card-title">{host}</h3>
                        {site.updatedAt ? (
                          <p className="qw-viewer-card-sub">
                            {shortDate(site.updatedAt, locale)}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="qw-viewer-card-meta">
                      <span className="qw-viewer-pill">
                        {t("viewer.findingsCount", { count: site.findingCount })}
                      </span>
                      <span className="qw-viewer-pill">
                        {t("viewer.teardownsCount", { count: site.teardownCount })}
                      </span>
                      {typeof site.staleCount === "number" && site.staleCount > 0 ? (
                        <span className="qw-badge qw-badge--stale">
                          {site.staleCount} {t("viewer.freshness.stale").toLowerCase()}
                        </span>
                      ) : null}
                    </div>
                  </>
                );

                return href ? (
                  <a
                    key={host}
                    href={href}
                    className="qw-viewer-card"
                    data-qw-filter-item="site"
                    data-qw-search-text={searchText}
                  >
                    {content}
                  </a>
                ) : (
                  <div
                    key={host}
                    className="qw-viewer-card"
                    data-qw-filter-item="site"
                    data-qw-search-text={searchText}
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="qw-viewer-section" aria-labelledby="qw-teardowns-heading">
          <div className="qw-viewer-section-head">
            <h2 id="qw-teardowns-heading">
              {t("viewer.teardownsHeading")} ({teardowns.length})
            </h2>
          </div>

          {teardowns.length === 0 ? (
            <p className="qw-viewer-empty">{t("viewer.noTeardowns")}</p>
          ) : (
            <div className="qw-viewer-grid">
              {teardowns.map((item) => {
                const host = iconHost(item.site) || item.site;
                const href = safeViewerHref(
                  item.href ?? `/teardowns/${encodeURIComponent(item.id)}`,
                );
                const searchText = [item.site, host, item.title ?? "", item.headline ?? ""]
                  .join(" ")
                  .toLowerCase();
                const content = (
                  <>
                    <div className="qw-viewer-card-top">
                      <SiteMark site={host} />
                      <div>
                        <h3 className="qw-viewer-card-title">{item.title || host}</h3>
                        <p className="qw-viewer-card-sub">{host}</p>
                      </div>
                    </div>
                    {item.headline ? (
                      <p className="qw-viewer-card-sub">{item.headline}</p>
                    ) : null}
                    <div className="qw-viewer-card-meta">
                      <span>{shortDate(item.created_at, locale)}</span>
                      {typeof item.chapter_count === "number" ? (
                        <span>{t("viewer.chaptersCount", { count: item.chapter_count })}</span>
                      ) : null}
                      {typeof item.figure_count === "number" ? (
                        <span>{t("viewer.figuresCount", { count: item.figure_count })}</span>
                      ) : null}
                    </div>
                  </>
                );

                return href ? (
                  <a
                    key={item.id}
                    href={href}
                    className="qw-viewer-card"
                    data-qw-filter-item="teardown"
                    data-qw-search-text={searchText}
                  >
                    {content}
                  </a>
                ) : (
                  <div
                    key={item.id}
                    className="qw-viewer-card"
                    data-qw-filter-item="teardown"
                    data-qw-search-text={searchText}
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export function SiteResearchView({ data }: { data: SiteResearchData }) {
  const { locale, t } = useRendererContext();
  const host = data.host || iconHost(data.site) || data.site;
  const backHref = safeViewerHref(data.dashboardHref ?? "/");
  const findings = data.findings ?? [];
  const evidence = data.evidence ?? [];
  const plans = data.plans ?? [];
  const teardowns = data.teardowns ?? [];

  // Group findings by unit preserving encounter order
  const groups = new Map<string, { unit: string; title: string; items: SiteResearchFinding[] }>();
  for (const f of findings) {
    const key = f.unit || "general";
    let group = groups.get(key);
    if (!group) {
      group = { unit: key, title: f.unitTitle || key, items: [] };
      groups.set(key, group);
    }
    group.items.push(f);
  }

  return (
    <div className="qw-viewer-shell">
      <header className="qw-viewer-bar">
        <div className="qw-viewer-bar-left">
          {backHref ? (
            <a href={backHref} className="qw-viewer-btn">
              {"\u2190"} {t("viewer.researchBack")}
            </a>
          ) : null}
          <span className="qw-viewer-brand">
            <span className="qw-viewer-brand-dot" aria-hidden="true" />
            <span>{host}</span>
          </span>
          <ConnectionBadge status={data.connection} />
        </div>
        <div className="qw-viewer-bar-right">
          <button type="button" className="qw-viewer-btn" data-qw-theme-toggle="true">
            <Moon size={14} aria-hidden="true" />
            <span>{t("common.theme")}</span>
          </button>
          <button type="button" className="qw-viewer-btn" data-qw-print-btn="true">
            <Printer size={14} aria-hidden="true" />
            <span>{t("common.print")}</span>
          </button>
        </div>
      </header>

      <main className="qw-viewer-main">
        <header className="qw-viewer-site">
          <SiteMark site={host} />
          <div>
            <span className="qw-viewer-eyebrow">{t("viewer.researchTitle")}</span>
            <h1>{data.title || host}</h1>
            <p className="qw-viewer-counts">
              <span>{t("viewer.findingsCount", { count: findings.length })}</span>
              <span>{t("viewer.sourcesCount", { count: evidence.length })}</span>
              {teardowns.length > 0 ? (
                <span>{t("viewer.teardownsCount", { count: teardowns.length })}</span>
              ) : null}
            </p>
          </div>
        </header>

        <section className="qw-viewer-section" aria-labelledby="qw-research-findings-heading">
          <div className="qw-viewer-section-head">
            <h2 id="qw-research-findings-heading">{t("viewer.researchFindings")}</h2>
          </div>

          {groups.size === 0 ? (
            <p className="qw-viewer-empty">{t("viewer.researchNoFindings")}</p>
          ) : (
            Array.from(groups.values()).map((group) => (
              <section key={group.unit} className="qw-research-unit">
                <header className="qw-research-unit-head">
                  <h3 className="qw-research-unit-title">{group.title}</h3>
                  <span className="qw-research-unit-id">{group.unit}</span>
                </header>

                <div className="qw-research-findings">
                  {group.items.map((f, idx) => {
                    const valText = formatFindingValue(f);
                    const freshKey = `viewer.freshness.${f.freshness}`;
                    const layerKey = `viewer.layer.${f.layer}`;
                    return (
                      <article key={f.id ?? `${f.question}-${idx}`} className="qw-research-finding">
                        <div className="qw-research-finding-top">
                          <div className="qw-research-q">
                            <span className="qw-research-q-title">{f.questionTitle || f.question}</span>
                            {f.questionTitle && f.questionTitle !== f.question ? (
                              <span className="qw-research-q-id">{f.question}</span>
                            ) : null}
                          </div>

                          <div className="qw-research-badges">
                            <span className={`qw-badge qw-badge--${f.layer}`}>
                              {t(layerKey) === layerKey ? f.layer : t(layerKey)}
                            </span>
                            <span
                              className={`qw-badge qw-badge--${f.freshness}`}
                              title={
                                f.freshUntil
                                  ? t("viewer.freshUntil", { date: f.freshUntil })
                                  : undefined
                              }
                            >
                              {t(freshKey) === freshKey ? f.freshness : t(freshKey)}
                            </span>
                            <StatusMark status={f.claimType || f.status} />
                          </div>
                        </div>

                        {valText ? <div className="qw-research-val">{valText}</div> : null}

                        {f.statement ? <p className="qw-research-stmt">{f.statement}</p> : null}

                        <div className="qw-research-foot">
                          {f.asOf ? (
                            <span>{t("common.asOf", { date: shortDate(f.asOf, locale) })}</span>
                          ) : null}
                          {f.evidenceIds && f.evidenceIds.length > 0 ? (
                            <span className="qw-viewer-refs">
                              {f.evidenceIds.map((eid) => (
                                <a key={eid} href={`#src-${eid}`} className="qw-viewer-ref">
                                  {eid}
                                </a>
                              ))}
                            </span>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </section>

        {teardowns.length > 0 ? (
          <section className="qw-viewer-section" aria-labelledby="qw-research-teardowns-heading">
            <div className="qw-viewer-section-head">
              <h2 id="qw-research-teardowns-heading">{t("viewer.researchTeardowns")}</h2>
            </div>
            <div className="qw-viewer-grid">
              {teardowns.map((item) => {
                const href = safeViewerHref(
                  item.href ?? `/teardowns/${encodeURIComponent(item.id)}`,
                );
                const inner = (
                  <>
                    <h3 className="qw-viewer-card-title">{item.title || item.id}</h3>
                    {item.headline ? (
                      <p className="qw-viewer-card-sub">{item.headline}</p>
                    ) : null}
                    <div className="qw-viewer-card-meta">
                      <span>{shortDate(item.created_at, locale)}</span>
                    </div>
                  </>
                );
                return href ? (
                  <a key={item.id} href={href} className="qw-viewer-card">
                    {inner}
                  </a>
                ) : (
                  <div key={item.id} className="qw-viewer-card">
                    {inner}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {plans.length > 0 ? (
          <section className="qw-viewer-section" aria-labelledby="qw-research-plans-heading">
            <div className="qw-viewer-section-head">
              <h2 id="qw-research-plans-heading">{t("viewer.researchPlans")}</h2>
            </div>
            <div className="qw-viewer-grid">
              {plans.map((p) => (
                <div key={p.id} className="qw-viewer-card">
                  <div className="qw-research-finding-top">
                    <strong className="qw-viewer-card-title">{p.preset || p.id}</strong>
                    <span className="qw-viewer-pill">{p.status}</span>
                  </div>
                  <div className="qw-viewer-card-meta">
                    <span className="qw-research-q-id">{p.id}</span>
                    {typeof p.answeredCount === "number" && typeof p.questionCount === "number" ? (
                      <span>
                        {t("viewer.answeredRatio", {
                          answered: p.answeredCount,
                          total: p.questionCount,
                        })}
                      </span>
                    ) : null}
                    {p.createdAt ? <span>{shortDate(p.createdAt, locale)}</span> : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="qw-viewer-section" id="mt-sources" aria-labelledby="qw-research-evidence-heading">
          <h2 className="qw-viewer-heading" id="qw-research-evidence-heading">
            {t("viewer.researchEvidence")}
          </h2>
          {evidence.length === 0 ? (
            <p className="qw-viewer-empty">{t("viewer.researchNoEvidence")}</p>
          ) : (
            <ol className="qw-viewer-srcs">
              {evidence.map((ev) => {
                const href = safeHttpUrl(ev.url);
                const label = ev.title || ev.source || displayUrl(ev.url) || ev.id;
                return (
                  <li key={ev.id} id={`src-${ev.id}`} className="qw-viewer-src">
                    <span className="qw-viewer-src-id">{ev.id}</span>
                    <div>
                      <div className="qw-viewer-src-head">
                        {href ? <Globe size={13} aria-hidden="true" /> : null}
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="qw-viewer-src-title"
                          >
                            <span>{label}</span>
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="qw-viewer-src-title">{label}</span>
                        )}
                        {ev.layer ? (
                          <span className={`qw-badge qw-badge--${ev.layer}`}>
                            {t(`viewer.layer.${ev.layer}`)}
                          </span>
                        ) : null}
                      </div>
                      <div className="qw-viewer-src-meta">
                        {ev.source && ev.source !== label ? <span>{ev.source}</span> : null}
                        {href ? <span>{displayUrl(href)}</span> : null}
                        {ev.date ? <span>{shortDate(ev.date, locale)}</span> : null}
                      </div>
                      {ev.excerpt ? <p className="qw-viewer-src-quote">{ev.excerpt}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </main>
    </div>
  );
}
