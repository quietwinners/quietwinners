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

  // Shared inline & margin citations
  "citation.openSource": "Open source",
  "citation.viewAll": "View all",
  "citation.showFewer": "Show fewer",
  "citation.showMoreGroup": "{count, plural, one {Show # more in this group} other {Show # more in this group}}",
  "citation.showMoreSources": "{count, plural, one {Show # more source} other {Show # more sources}}",
  "citation.sourceAria": "Source {no}",

  // Claim / figure statuses
  "status.verified": "Verified",
  "status.self_reported": "Self-reported",
  "status.estimated": "Estimated",
  "status.unverified": "Unverified",
  "status.mixed": "Mixed",
  "status.not_found": "Not found",
  "status.not_judged": "Not judged",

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
  "score.traffic": "Traffic engine",
  "score.monetization": "Monetization",
  "score.defensibility": "Defensibility",
  "score.market": "Market depth",
  "score.notFound": "Not scored",

  // Key facts strip
  "facts.sectionAria": "Key facts",
  "facts.revenue": "Revenue",
  "facts.visits": "Monthly visits",
  "facts.traction": "Time to traction",
  "facts.engine": "Growth engine",
  "facts.dependency": "Top channel dependency",
  "facts.buildTime": "Estimated build time",
  "facts.vsPrev": "{delta} vs prior period",

  // Teardown one-pager & document structure
  "teardown.eyebrow": "Site teardown",
  "teardown.onePager": "Executive summary",
  "teardown.whyItGrew": "Why it grew",
  "teardown.channels": "Acquisition channels",
  "teardown.revenue": "Revenue model",
  "teardown.timeToBuild": "Time to build",
  "teardown.mainRisk": "Primary risk",
  "teardown.takeaway": "Takeaway",
  "teardown.coverage": "Research coverage",
  "teardown.coverageRatio": "{answered} of {total} questions answered",
  "teardown.gaps": "Open gaps",
  "teardown.evidenceTitle": "Evidence & sources",
  "teardown.evidenceEmpty": "No external sources cited in this teardown.",
  "teardown.figureMissing": "Figure data unavailable",
  "teardown.figureJump": "Jump to {label}",
  "teardown.evidenceJump": "Jump to source {id}",
  "teardown.createdOn": "Generated {date}",
  "teardown.planId": "Plan {id}",

  // Chapters
  "chapter.overview": "Overview",
  "chapter.what_it_does": "What it does",
  "chapter.growth": "Growth engine",
  "chapter.monetization": "Monetization",
  "chapter.moat": "Defensibility & moat",
  "chapter.verdict": "Verdict & build plan",
  "chapter.deep_dive": "Deep dive",
  "chapter.methodology": "Methodology",

  // Traffic & channels
  "block.traffic": "Traffic profile",
  "block.seo": "Search & SEO footprint",
  "block.clusters": "Content & keyword clusters",
  "block.ads": "Paid acquisition signals",
  "block.product": "Product & store presence",
  "block.stores": "App store listings",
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
  "viewer.dashboardTitle": "Local research",
  "viewer.dashboardSubtitle": "Inspect site research, verify evidence trails, and read saved teardown reports.",
  "viewer.connected": "Connected",
  "viewer.disconnected": "Local only",
  "viewer.credits": "{count} credits",
  "viewer.searchPlaceholder": "Filter sites and teardowns...",
  "viewer.sitesHeading": "Monitored sites",
  "viewer.teardownsHeading": "Saved teardowns",
  "viewer.noSites": "No sites researched yet.",
  "viewer.noTeardowns": "No saved teardown reports yet.",
  "viewer.findingsCount": "{count, plural, one {# finding} other {# findings}}",
  "viewer.teardownsCount": "{count, plural, one {# teardown} other {# teardowns}}",
  "viewer.chaptersCount": "{count, plural, one {# chapter} other {# chapters}}",
  "viewer.figuresCount": "{count, plural, one {# figure} other {# figures}}",
  "viewer.sourcesCount": "{count, plural, one {# source} other {# sources}}",
  "viewer.freshUntil": "Fresh until {date}",
  "viewer.answeredRatio": "{answered}/{total} answered",
  "viewer.researchTitle": "Site research",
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

  // Shared workspace components: ComparisonMatrixTable
  "workspace.matrix.siteColumn": "Site",
  "workspace.matrix.youBadge": "You",
  "workspace.matrix.presetLabel": "Columns",
  "workspace.matrix.dispositionLabel": "View",
  "workspace.matrix.mobileMetricLabel": "Metric",
  "workspace.matrix.emptyTitle": "No sites in comparison",
  "workspace.matrix.emptyBody": "Add sites to compare metrics, pricing, and acquisition signals side by side.",
  "workspace.matrix.cellMissing": "Not collected",
  "workspace.matrix.cellRunning": "Updating...",
  "workspace.matrix.cellFresh": "Updated",
  "workspace.matrix.cellFailedRefunded": "Unavailable (refunded)",
  "workspace.matrix.layerOfficial": "Official",
  "workspace.matrix.layerLocal": "Local",
  "workspace.matrix.layerAi": "Your AI",
  "workspace.matrix.watchActive": "Monitoring",
  "workspace.matrix.viewModeLabel": "Comparison display mode",
  "workspace.matrix.viewModeNow": "Now",
  "workspace.matrix.viewModeChange": "3-month change",
  "workspace.matrix.recentChange": "Changed in the last 30 days",
  "workspace.matrix.noChangeData": "No 3m history",
  "workspace.matrix.inspectCell": "Inspect {host} {column}",
  "workspace.matrix.peekSite": "Quick peek {host}",
  "workspace.matrix.sparklineAria": "6-month trend for {host}",
  "workspace.matrix.moreEvidence": "+{count}",

  // Shared workspace components: SiteLiveCardGrid
  "workspace.liveCard.asOf": "As of {period}",
  "workspace.liveCard.sourceOfficial": "Official",
  "workspace.liveCard.sourceLocal": "Local",
  "workspace.liveCard.sourceAi": "Your AI",
  "workspace.liveCard.sourceMixed": "Official + private",
  "workspace.liveCard.metricsHeading": "Key metrics",
  "workspace.liveCard.findingsHeading": "Official observations",
  "workspace.liveCard.findingsEmpty": "No official observations recorded yet.",
  "workspace.liveCard.insightsHeading": "Summary insights",
  "workspace.liveCard.changesHeading": "Recent changes",
  "workspace.liveCard.changesEmpty": "No recent changes recorded.",
  "workspace.liveCard.operatorsHeading": "Site attribution",
  "workspace.liveCard.operatorsNote": "Attribution reflects our assessment of public clues with linked sources.",
  "workspace.liveCard.operatorsEmpty": "No public attribution signals recorded.",
  "workspace.liveCard.operatorTier.confirmed": "Confirmed",
  "workspace.liveCard.operatorTier.likely": "Likely",
  "workspace.liveCard.operatorTier.possible": "Possible",
  "workspace.liveCard.privateLayerDivider": "Your private research notes",
  "workspace.liveCard.privateHeading": "Your private notes",
  "workspace.liveCard.privateEmpty": "No private or local findings recorded for this site.",
  "workspace.liveCard.inspect": "Inspect",
  "workspace.liveCard.peek": "Peek",

  // Shared workspace components: PlaybookCardView
  "workspace.playbooks.back": "All playbooks",
  "workspace.playbooks.version": "v{version}",
  "workspace.playbooks.sourceOfficial": "Official",
  "workspace.playbooks.sourceLocal": "Local",
  "workspace.playbooks.asOf": "Through {period}",
  "workspace.playbooks.openDetail": "View playbook",
  "workspace.playbooks.emptyTitle": "No playbooks available",
  "workspace.playbooks.emptyBody": "Try adjusting filters or add a local playbook.",
  "workspace.playbooks.prevalenceHeading": "Adoption & leaderboard rate",
  "workspace.playbooks.adoptedRateLabel": "Adopted",
  "workspace.playbooks.nonAdoptedRateLabel": "Not adopted",
  "workspace.playbooks.poolCount": "{adopted} of {denominator} observed sites",
  "workspace.playbooks.trajectoryHeading": "Post-board trajectory",
  "workspace.playbooks.trackingGrowing": "Growing",
  "workspace.playbooks.trackingCrash": "Declining / crash",
  "workspace.playbooks.trackingRecovery": "Rebounding",
  "workspace.playbooks.boundariesHeading": "Boundaries & limits",
  "workspace.playbooks.role.benchmark": "Benchmark",
  "workspace.playbooks.role.hosted_teardown": "Teardown",
  "workspace.playbooks.role.crash": "Decline",
  "workspace.playbooks.role.recovery": "Rebound",
  "workspace.playbooks.freeSample": "Free sample",
  "workspace.playbooks.risingSites": "{count, plural, one {# rising site} other {# rising sites}}",
  "workspace.playbooks.flowHeading": "Workflow",
  "workspace.playbooks.stepsCount": "{count, plural, one {# step} other {# steps}}",
  "workspace.playbooks.examplesCount": "{count, plural, one {# real example} other {# real examples}}",
  "workspace.playbooks.condition.budget": "Budget",
  "workspace.playbooks.condition.cadence": "Cadence",
  "workspace.playbooks.condition.teamSize": "Team size",
  "workspace.playbooks.condition.timeToResults": "Time to results",
  "workspace.playbooks.condition.budget.zero_budget": "Zero budget",
  "workspace.playbooks.condition.budget.low_budget": "Low budget",
  "workspace.playbooks.condition.budget.high_budget": "High budget",
  "workspace.playbooks.condition.cadence.one_off": "One-off",
  "workspace.playbooks.condition.cadence.monthly": "Monthly",
  "workspace.playbooks.condition.cadence.weekly": "Weekly",
  "workspace.playbooks.condition.cadence.daily": "Daily",
  "workspace.playbooks.condition.teamSize.solo": "Solo",
  "workspace.playbooks.condition.teamSize.small_team": "Small team",
  "workspace.playbooks.condition.teamSize.large_team": "Large team",
  "workspace.playbooks.condition.timeToResults.short_term": "Short-term",
  "workspace.playbooks.condition.timeToResults.mid_term": "Mid-term",
  "workspace.playbooks.condition.timeToResults.long_term": "Long-term",
  "workspace.playbooks.knowledgeStatus.draft": "Draft",
  "workspace.playbooks.knowledgeStatus.superseded": "Superseded",
  "workspace.playbooks.updatedOn": "Updated {date}",
  "workspace.playbooks.listSeparator": ", ",
  "workspace.playbooks.facts.requirements": "Requirements",
  "workspace.playbooks.facts.time": "Time to results",
  "workspace.playbooks.facts.claim": "Claim",
  "workspace.playbooks.facts.myth": "Common myth",
  "workspace.playbooks.facts.reality": "What's true",
  "workspace.playbooks.timeRange.short_term": "Under 2 weeks",
  "workspace.playbooks.timeRange.mid_term": "2 weeks to 3 months",
  "workspace.playbooks.timeRange.long_term": "Over 3 months",
  "workspace.playbooks.secExamples": "Real examples",
  "workspace.playbooks.secClaimEvidence": "Evidence",
  "workspace.playbooks.secComparison": "Comparison",
  "workspace.playbooks.secExceptions": "Where it still applies",
  "workspace.playbooks.cautionLabel": "Note",
  "workspace.playbooks.supersededTitle": "Superseded playbook",
  "workspace.playbooks.secWhy": "Why it works",
  "workspace.playbooks.secHowTo": "Steps",
  "workspace.playbooks.secSources": "Sources",
  "workspace.playbooks.atAGlance.bestFor": "Best for",
  "workspace.playbooks.atAGlance.skipIf": "Not for",
  "workspace.playbooks.myRuns.heading": "My runs",
  "workspace.playbooks.myRuns.outcome.positive": "Worked",
  "workspace.playbooks.myRuns.outcome.mixed": "Mixed",
  "workspace.playbooks.myRuns.outcome.negative": "Did not work",
  "workspace.playbooks.myRuns.source": "Source: {source}",
  "workspace.playbooks.firstTest.heading": "Validate before scaling",
  "workspace.playbooks.firstTest.passSignal": "Keep going if",
  "workspace.playbooks.firstTest.killCriteria": "Stop if",
  "workspace.playbooks.howTo.prerequisites": "Prerequisites",
  "workspace.playbooks.howTo.compareAvoid": "Avoid",
  "workspace.playbooks.howTo.compareBetter": "Better",
  "workspace.playbooks.howTo.copy": "Copy",
  "workspace.playbooks.howTo.copied": "Copied",
  "workspace.playbooks.relatedHeading": "Related playbooks",
  "workspace.playbooks.notesHeading": "Notes",
  "workspace.playbooks.proof.year": "{year}",
  "workspace.playbooks.proof.origin.official_doc": "Official docs",
  "workspace.playbooks.proof.origin.controlled_test": "Controlled test",
  "workspace.playbooks.proof.origin.first_party_internal": "First-party data",
  "workspace.playbooks.proof.origin.observed_external": "Observed externally",
  "workspace.playbooks.proof.origin.author_claim": "Author reported",
  "workspace.playbooks.proof.origin.synthesis": "Multi-source roundup",
  "workspace.playbooks.proof.dataSources": "Data from Quiet Winners: {sources}",
  "workspace.playbooks.proof.dataSourcesWithDate": "Data from Quiet Winners: {sources} ({date})",
  "workspace.playbooks.proof.dataSourcesAdded": "Additional data from Quiet Winners: {sources}",
  "workspace.playbooks.proof.dataSourcesAddedWithDate": "Additional data from Quiet Winners: {sources} ({date})",
  "workspace.playbooks.proof.dataSourcesSeparator": ", ",
  "workspace.playbooks.proof.dataSource.live_traffic_lookup": "Traffic checker",
  "workspace.playbooks.proof.dataSource.graph_traffic": "Traffic history",
  "workspace.playbooks.proof.dataSource.leaderboard": "Rising sites",
  "workspace.playbooks.proof.dataSource.site_research": "Site research",
  "workspace.playbooks.proof.dataSource.official_report": "Official report",
  "workspace.playbooks.proof.dataSource.site_diffs": "Observed site changes",
  "workspace.playbooks.proof.dataSource.public_playbook_stats": "Playbook stats",
  "workspace.playbooks.secConflicts": "Conflicting results",
  "workspace.playbooks.contested.context": "Context",
  "workspace.playbooks.contested.claimSummary": "Where it stands",
  "workspace.playbooks.contested.secClaimEvidence": "Reported evidence",
  "workspace.playbooks.contested.secExceptions": "Possible conditions",
  "workspace.playbooks.contested.secConflictsTactic": "Contested tactic: conflicting results",
  "workspace.playbooks.contested.secConflictsClaim": "Contested claim: conflicting results",
  "workspace.playbooks.contested.secWhy": "Why proponents use it",
  "workspace.playbooks.contested.secExamples": "Reported cases",
  "workspace.playbooks.contested.secHowTo": "Steps used by proponents (unverified)",
  "workspace.playbooks.contested.prerequisites": "Assumptions",
  "workspace.playbooks.conflicts.sideA": "One result",
  "workspace.playbooks.conflicts.sideB": "Opposing result",
  "workspace.playbooks.conflicts.openQuestion": "Open question",
  "workspace.playbooks.myNotes.heading": "My notes",
  "workspace.playbooks.myNotes.forProject": "{project}",
  "workspace.playbooks.myNotes.general": "My note",
  "workspace.playbooks.myNotes.deletedProject": "Deleted project",
  "workspace.playbooks.myNotes.deletedProjectNamed": "{project} (deleted)",

  // Shared workspace components: SiteTimelineFeed
  "workspace.timeline.newSinceLastVisit": "New since your last visit",
  "workspace.timeline.emptyTitle": "No changes to review",
  "workspace.timeline.emptyBody": "When monitored sites change pricing, traffic, or structure, updates appear here.",
  "workspace.timeline.selectPrompt": "Select an update from the list to inspect details and evidence.",
  "workspace.timeline.asOf": "As of {period}",
  "workspace.timeline.archived": "Archived",
  "workspace.timeline.lowPriorityPromo": "Temporary promo",
  "workspace.timeline.promoToggleShow": "Show {count, plural, one {# temporary promo update} other {# temporary promo updates}}",
  "workspace.timeline.promoToggleHide": "Hide temporary promo updates",
  "workspace.timeline.pricingTable.plan": "Plan",
  "workspace.timeline.pricingTable.before": "Before",
  "workspace.timeline.pricingTable.after": "After",
  "workspace.timeline.objectiveInsightHeading": "Event analysis",
  "workspace.timeline.contextTakeawayHeading": "For your project",
  "workspace.timeline.evidenceHeading": "Evidence",
  "workspace.timeline.beforeAfterLabel": "Observed shift",
  "workspace.timeline.notRelevant": "Not relevant",
  "workspace.timeline.moreActions": "More actions",
  "workspace.timeline.variant.suspected_ab_test": "Multiple prices observed (possible A/B test)",
  "workspace.timeline.variant.regional_or_variant_pricing": "Multiple prices observed (variant pricing)",
  "workspace.timeline.variant.default": "Multiple price sets observed",
  "workspace.timeline.diffType.pricing_changed": "Pricing changed",
  "workspace.timeline.diffType.pricing_variants_detected": "Price variants observed",
  "workspace.timeline.diffType.pricing_promo_detected": "Temporary promo",
  "workspace.timeline.diffType.traffic_surge": "Traffic surge",
  "workspace.timeline.diffType.traffic_drop": "Traffic drop",
  "workspace.timeline.diffType.new_entrant": "New entrant",
  "workspace.timeline.diffType.rank_jump": "Rank jump",
  "workspace.timeline.diffType.crash_watch_entered": "Traffic drop alert",
  "workspace.timeline.diffType.site_down": "Site unavailable",
  "workspace.timeline.diffType.sitemap_surge": "Sitemap expansion",
  "workspace.timeline.diffType.blindspot": "Blindspot candidate",
  "workspace.timeline.diffType.playbook_alert": "Playbook alert",
  "workspace.timeline.diffType.fallback": "Observed update",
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
