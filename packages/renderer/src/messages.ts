// Built-in English UI messages for Quiet Winners reports, teardowns, and local viewer pages.
// Consumers (such as localized web apps) can override any key through RendererProvider.

export type MessageValues = Record<string, string | number | boolean | null | undefined>;

export const DEFAULT_MESSAGES: Readonly<Record<string, string>> = {
  // General & navigation
  "common.notFound": "Not found",
  "common.unknown": "Unknown",
  "common.none": "None",
  "common.asOf": "As of {date}",
  "common.source": "Source",
  "common.sources": "Sources",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.expand": "Show full image",
  "common.collapse": "Collapse image",
  "common.details": "Details",
  "common.hideDetails": "Hide details",
  "common.openExternal": "Open link",
  "common.archived": "Archived {date}",
  "common.chart": "Chart",
  "common.table": "Table",
  "common.toggleView": "Switch chart and table view",
  "common.print": "Print",
  "common.theme": "Toggle theme",
  "common.back": "Back",
  "common.exportHtml": "Export HTML",

  // Claim / figure statuses
  "status.verified": "Verified",
  "status.self_reported": "Self-reported",
  "status.estimated": "Estimated",
  "status.unverified": "Unverified",
  "status.mixed": "Mixed",
  "status.not_found": "Not found",

  // Verdicts & probe results
  "verdict.pass": "Pass",
  "verdict.warn": "Caution",
  "verdict.fail": "Fail",
  "verdict.info": "Note",
  "check.ok": "OK",
  "check.fail": "Failed",
  "check.block": "Blocked",
  "check.timeout": "Timed out",
  "contrast.supports": "Supports",
  "contrast.contradicts": "Contradicts",
  "contrast.refines": "Refines",
  "contrast.mixed": "Mixed",

  // Scores & scorecard
  "score.title": "Scorecard",
  "score.composite": "Overall",
  "score.outOf": "{score} / 10",
  "score.replication": "Replicability",
  "score.traffic": "Traffic Engine",
  "score.monetization": "Monetization",
  "score.defensibility": "Defensibility",
  "score.market": "Market Depth",
  "score.notFound": "Not scored",

  // Key facts strip
  "facts.revenue": "Revenue",
  "facts.visits": "Monthly visits",
  "facts.traction": "Time to traction",
  "facts.engine": "Growth engine",
  "facts.dependency": "Top channel dependency",
  "facts.buildTime": "Estimated build time",
  "facts.vsPrev": "{delta} vs prior period",

  // Teardown one-pager & document structure
  "teardown.eyebrow": "Site Teardown",
  "teardown.onePager": "Executive Summary",
  "teardown.whyItGrew": "Why it grew",
  "teardown.channels": "Acquisition channels",
  "teardown.revenue": "Revenue model",
  "teardown.timeToBuild": "Time to build",
  "teardown.mainRisk": "Primary risk",
  "teardown.takeaway": "Takeaway",
  "teardown.coverage": "Research coverage",
  "teardown.coverageRatio": "{answered} of {total} questions answered",
  "teardown.gaps": "Open gaps",
  "teardown.evidenceTitle": "Evidence & Sources",
  "teardown.evidenceEmpty": "No external sources cited in this teardown.",
  "teardown.figureMissing": "Figure data unavailable",
  "teardown.figureJump": "Jump to {label}",
  "teardown.evidenceJump": "Jump to source {id}",
  "teardown.createdOn": "Generated {date}",
  "teardown.planId": "Plan {id}",

  // Chapters
  "chapter.overview": "Overview",
  "chapter.what_it_does": "What It Does",
  "chapter.growth": "Growth Engine",
  "chapter.monetization": "Monetization",
  "chapter.moat": "Defensibility & Moat",
  "chapter.verdict": "Verdict & Build Plan",
  "chapter.deep_dive": "Deep Dive",
  "chapter.methodology": "Methodology",

  // Traffic & channels
  "block.traffic": "Traffic Profile",
  "block.seo": "Search & SEO Footprint",
  "block.clusters": "Content & Keyword Clusters",
  "block.ads": "Paid Acquisition Signals",
  "block.product": "Product & Store Presence",
  "block.stores": "App Store Listings",
  "traffic.monthlyVisits": "Monthly visits",
  "traffic.trend": "Monthly traffic trend",
  "traffic.channels": "Channel mix",
  "traffic.countries": "Top geographies",
  "traffic.engagement": "Engagement",
  "traffic.bounceRate": "Bounce rate",
  "traffic.pagesPerVisit": "Pages / visit",
  "traffic.avgDuration": "Avg. visit duration",
  "traffic.globalRank": "Global rank",
  "channel.direct": "Direct",
  "channel.search": "Organic search",
  "channel.social": "Social",
  "channel.referrals": "Referrals",
  "channel.mail": "Email",
  "channel.paid": "Paid search",
  "channel.display": "Display ads",

  // SEO & clusters
  "seo.organicTraffic": "Organic traffic",
  "seo.organicKeywords": "Ranking keywords",
  "seo.brandShare": "Branded share",
  "seo.nonBrandShare": "Non-branded share",
  "seo.domainRating": "Domain rating",
  "seo.backlinks": "Backlinks",
  "seo.referringDomains": "Referring domains",
  "seo.topTerms": "Top search terms",
  "seo.topKeywords": "Top keywords",
  "seo.branded": "Branded",
  "seo.nonBranded": "Non-branded",
  "seo.markets": "Search markets",
  "seo.otherTerms": "{count, plural, one {# other term} other {# other terms}}",
  "cluster.pages": "{count} pages",
  "cluster.keywords": "{count} keywords",
  "cluster.traffic": "{count} traffic",
  "cluster.share": "{share} share",

  // Ads
  "ads.active": "Active",
  "ads.inactive": "No active ads",
  "ads.unknown": "Not checked",
  "ads.count": "{count, plural, one {# active ad} other {# active ads}}",
  "ads.since": "Running since {date}",
  "ads.formats": "Formats",
  "ads.regions": "Regions",
  "ads.network.meta": "Meta Ads",
  "ads.network.google": "Google Ads",
  "ads.network.tiktok": "TikTok Ads",
  "ads.network.linkedin": "LinkedIn Ads",
  "ads.network.reddit": "Reddit Ads",
  "ads.network.x": "X Ads",

  // Product & stores
  "store.ios": "Apple App Store",
  "store.android": "Google Play",
  "store.chrome": "Chrome Web Store",
  "store.shopify": "Shopify App Store",
  "store.mac": "Mac App Store",
  "store.windows": "Microsoft Store",
  "store.steam": "Steam",
  "store.free": "Free",
  "store.ratings": "{count} ratings",
  "store.installs": "Installs",
  "store.price": "Price",
  "store.iap": "In-app purchases",
  "store.genre": "Category",
  "store.contentRating": "Age rating",
  "store.version": "Version",
  "store.updated": "Updated",
  "store.released": "Released",
  "store.size": "Size",
  "store.languages": "Languages",
  "store.privacy": "Privacy labels",
  "store.dataSafety": "Data safety",
  "store.delisted": "Delisted",
  "media.removed": "Media preview unavailable",
  "media.youtube": "Watch on YouTube",

  // Figures
  "figure.bull": "Bull case",
  "figure.bear": "Bear case",
  "figure.before": "Before",
  "figure.after": "After",
  "figure.left": "Claim",
  "figure.right": "Counter-evidence",
  "figure.total": "Total",
  "figure.formula": "Calculation",
  "figure.result": "Result",
  "figure.phase": "Phase",
  "figure.duration": "Duration",
  "figure.deliverable": "Deliverable",
  "figure.owner": "Owner",
  "figure.date": "Date",
  "figure.value": "Value",
  "figure.label": "Metric",
  "figure.share": "Share",
  "figure.delta": "Change",
  "figure.noData": "No data available",
  "figure.moreCount": "+{count} more",

  // Growth engine pattern labels
  "pattern.programmatic_seo": "Programmatic SEO",
  "pattern.editorial_seo": "Editorial SEO",
  "pattern.tool_led_seo": "Tool-led SEO",
  "pattern.directory_seo": "Directory SEO",
  "pattern.community_led": "Community-led",
  "pattern.product_led": "Product-led viral",
  "pattern.creator_distribution": "Creator distribution",
  "pattern.social_organic": "Organic social",
  "pattern.paid_acquisition": "Paid acquisition",
  "pattern.marketplace_distribution": "Marketplace distribution",
  "pattern.extension_distribution": "Extension / plugin ecosystem",
  "pattern.word_of_mouth": "Word of mouth",
  "pattern.direct_brand": "Direct brand demand",
  "pattern.hybrid": "Hybrid distribution",

  // Local viewer (Dashboard & Site Research)
  "viewer.brand": "Quiet Winners",
  "viewer.dashboardTitle": "Local Research Workspace",
  "viewer.dashboardSubtitle": "Inspect site research, verify evidence trails, and read saved teardown reports.",
  "viewer.connected": "Connected",
  "viewer.disconnected": "Local only",
  "viewer.credits": "{count} credits",
  "viewer.searchPlaceholder": "Filter sites and teardowns...",
  "viewer.sitesHeading": "Tracked Sites",
  "viewer.teardownsHeading": "Saved Teardowns",
  "viewer.noSites": "No sites researched yet.",
  "viewer.noTeardowns": "No saved teardown reports yet.",
  "viewer.findingsCount": "{count, plural, one {# finding} other {# findings}}",
  "viewer.teardownsCount": "{count, plural, one {# teardown} other {# teardowns}}",
  "viewer.researchTitle": "Site Research",
  "viewer.researchBack": "All sites",
  "viewer.researchFindings": "Findings by unit",
  "viewer.researchEvidence": "Evidence appendix",
  "viewer.researchPlans": "Research plans",
  "viewer.researchTeardowns": "Teardown reports",
  "viewer.researchNoFindings": "No findings recorded for this site.",
  "viewer.researchNoEvidence": "No evidence items stored for this site.",
  "viewer.layer.official": "Official",
  "viewer.layer.local": "Local",
  "viewer.freshness.fresh": "Fresh",
  "viewer.freshness.expiring": "Expiring soon",
  "viewer.freshness.stale": "Stale",
  "viewer.freshness.unknown": "Undated",
};

function findMatchingBrace(input: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseBranches(body: string): Record<string, string> {
  const branches: Record<string, string> = {};
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i]!)) i += 1;
    if (i >= body.length) break;
    const keyStart = i;
    while (i < body.length && !/[\s{]/.test(body[i]!)) i += 1;
    const key = body.slice(keyStart, i);
    while (i < body.length && /\s/.test(body[i]!)) i += 1;
    if (body[i] !== "{") break;
    const close = findMatchingBrace(body, i);
    if (close === -1) break;
    branches[key] = body.slice(i + 1, close);
    i = close + 1;
  }
  return branches;
}

/**
 * Formats an ICU-lite message template supporting `{name}`, `{n, plural, one {...} other {...}}`,
 * `#` substitution inside plural branches, and `{k, select, a {...} other {...}}`.
 */
export function formatMessage(template: string, values?: MessageValues): string {
  if (!values || !template.includes("{")) return template;
  let out = "";
  let i = 0;
  while (i < template.length) {
    const ch = template[i];
    if (ch !== "{") {
      out += ch;
      i += 1;
      continue;
    }
    const close = findMatchingBrace(template, i);
    if (close === -1) {
      out += template.slice(i);
      break;
    }
    const expr = template.slice(i + 1, close);
    const firstComma = expr.indexOf(",");
    if (firstComma === -1) {
      const name = expr.trim();
      const val = values[name];
      out += val === undefined || val === null ? `{${name}}` : String(val);
    } else {
      const name = expr.slice(0, firstComma).trim();
      const rest = expr.slice(firstComma + 1);
      const secondComma = rest.indexOf(",");
      if (secondComma === -1) {
        const val = values[name];
        out += val === undefined || val === null ? "" : String(val);
      } else {
        const kind = rest.slice(0, secondComma).trim();
        const body = rest.slice(secondComma + 1).trim();
        const branches = parseBranches(body);
        const val = values[name];
        if (kind === "plural") {
          const num = typeof val === "number" ? val : Number(val);
          const exact = branches[`=${num}`];
          const chosen =
            exact ??
            (num === 1 ? branches.one : undefined) ??
            branches.other ??
            "";
          const replaced = chosen.replace(/#/g, Number.isFinite(num) ? String(num) : "");
          out += formatMessage(replaced, values);
        } else if (kind === "select") {
          const key = val === undefined || val === null ? "other" : String(val);
          const chosen = branches[key] ?? branches.other ?? "";
          out += formatMessage(chosen, values);
        } else {
          out += val === undefined || val === null ? "" : String(val);
        }
      }
    }
    i = close + 1;
  }
  return out;
}
