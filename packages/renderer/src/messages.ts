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
  "workspace.matrix.cellFailedRefunded": "Unavailable (reversed)",
  "workspace.matrix.layerOfficial": "Official",
  "workspace.matrix.layerLocal": "Local",
  "workspace.matrix.layerAi": "Your AI",
  "workspace.matrix.watchActive": "Tracked",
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
  "workspace.liveCard.sourceMixed": "Official + Private",
  "workspace.liveCard.metricsHeading": "Key Metrics",
  "workspace.liveCard.findingsHeading": "Official Observations",
  "workspace.liveCard.findingsEmpty": "No official observations recorded yet.",
  "workspace.liveCard.insightsHeading": "Summary Insights",
  "workspace.liveCard.changesHeading": "Recent Changes",
  "workspace.liveCard.changesEmpty": "No recent changes recorded.",
  "workspace.liveCard.operatorsHeading": "Site Attribution",
  "workspace.liveCard.operatorsNote": "Attribution reflects our assessment of public clues with linked sources.",
  "workspace.liveCard.operatorsEmpty": "No public attribution signals recorded.",
  "workspace.liveCard.operatorTier.confirmed": "Confirmed",
  "workspace.liveCard.operatorTier.likely": "Likely",
  "workspace.liveCard.operatorTier.possible": "Possible",
  "workspace.liveCard.privateLayerDivider": "Private and local workspace layer",
  "workspace.liveCard.privateHeading": "Your Workspace Notes",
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
  "workspace.playbooks.noStats": "Cohort stats pending",
  "workspace.playbooks.emptyTitle": "No playbooks available",
  "workspace.playbooks.emptyBody": "Try adjusting filters or add a local playbook.",
  "workspace.playbooks.summaryHeading": "Overview",
  "workspace.playbooks.statsHeading": "Cohort Distribution",
  "workspace.playbooks.prevalenceHeading": "Candidate Pool Prevalence",
  "workspace.playbooks.adoptedRateLabel": "Adopted",
  "workspace.playbooks.nonAdoptedRateLabel": "Not adopted",
  "workspace.playbooks.poolCount": "{adopted} of {denominator} candidate sites",
  "workspace.playbooks.trajectoryHeading": "Tracking Pool Distribution",
  "workspace.playbooks.trackingGrowing": "Growing",
  "workspace.playbooks.trackingCrash": "Declining / Crash",
  "workspace.playbooks.trackingRecovery": "Rebounding",
  "workspace.playbooks.disclaimer": "Observed cohort distribution through {period} across {denominator} candidate sites. Figures describe historical prevalence only and do not imply causation; market shifts, algorithm updates, and execution quality all influence outcomes.",
  "workspace.playbooks.mechanismHeading": "How It Works",
  "workspace.playbooks.prerequisitesHeading": "Prerequisites",
  "workspace.playbooks.stepsHeading": "Execution Steps",
  "workspace.playbooks.boundariesHeading": "Boundaries & Limits",
  "workspace.playbooks.risksHeading": "Observed Risks",
  "workspace.playbooks.examplesHeading": "Observed Examples",
  "workspace.playbooks.benchmarksColumn": "Positive Benchmarks",
  "workspace.playbooks.crashesColumn": "Declines & Rebounds",
  "workspace.playbooks.examplesEmpty": "No observed examples listed yet.",
  "workspace.playbooks.columnEmpty": "None recorded in this period.",
  "workspace.playbooks.role.benchmark": "Benchmark",
  "workspace.playbooks.role.hosted_teardown": "Teardown",
  "workspace.playbooks.role.crash": "Decline",
  "workspace.playbooks.role.recovery": "Rebound",
  "workspace.playbooks.freeSample": "Free Sample",
  "workspace.playbooks.secondaryPhasePrefix": "Also",
  "workspace.playbooks.stepsCount": "{count, plural, one {# step} other {# steps}}",
  "workspace.playbooks.checksCount": "{count, plural, one {# check} other {# checks}}",
  "workspace.playbooks.examplesCount": "{count, plural, one {# real example} other {# real examples}}",
  "workspace.playbooks.phase.idea_validation": "Idea & Validation",
  "workspace.playbooks.phase.product_design": "Product & Design",
  "workspace.playbooks.phase.build_ship": "Build & Launch",
  "workspace.playbooks.phase.acquisition": "Acquisition",
  "workspace.playbooks.phase.activation_revenue": "Activation & Revenue",
  "workspace.playbooks.phase.retention_growth": "Retention & Compounding",
  "workspace.playbooks.category.idea_discovery": "Idea Discovery",
  "workspace.playbooks.category.demand_validation": "Demand & Competitor Validation",
  "workspace.playbooks.category.positioning_mvp": "Positioning & MVP Scoping",
  "workspace.playbooks.category.ux_copywriting": "UX & Conversion Copy",
  "workspace.playbooks.category.engineering_launch": "AI Build & Launch Infra",
  "workspace.playbooks.category.programmatic_seo": "Programmatic SEO & Free Tools",
  "workspace.playbooks.category.content_social": "Content & Social",
  "workspace.playbooks.category.creators_affiliates": "Creators, KOLs & Affiliates",
  "workspace.playbooks.category.paid_acquisition": "Paid Ads & Funnels",
  "workspace.playbooks.category.directories_ecosystems": "Directories & Ecosystems",
  "workspace.playbooks.category.geo_ai_search": "GEO & AI Search",
  "workspace.playbooks.category.outbound_partnerships": "Outbound & Partnerships",
  "workspace.playbooks.category.landing_onboarding": "Landing Pages & Onboarding",
  "workspace.playbooks.category.pricing_paywalls": "Pricing & Paywalls",
  "workspace.playbooks.category.lifecycle_retention": "Lifecycle & Retention Loops",
  "workspace.playbooks.category.product_led_virality": "Product-Led Virality",
  "workspace.playbooks.category.analytics_experiments": "Analytics & Experiments",
  "workspace.playbooks.category.ops_compliance": "Survival Ops & Guardrails",
  "workspace.playbooks.entryKind.tactic": "Tactic",
  "workspace.playbooks.entryKind.case_study": "Case Study",
  "workspace.playbooks.entryKind.claim_check": "Claim Check",
  "workspace.playbooks.knowledgeStatus.draft": "Draft",
  "workspace.playbooks.knowledgeStatus.active": "Active",
  "workspace.playbooks.knowledgeStatus.contested": "Contested",
  "workspace.playbooks.knowledgeStatus.superseded": "Superseded",
  "workspace.playbooks.evidenceLevel.L1": "L1 Official",
  "workspace.playbooks.evidenceLevel.L2": "L2 Study",
  "workspace.playbooks.evidenceLevel.L3": "L3 Observed",
  "workspace.playbooks.evidenceLevel.L4": "L4 Self-reported",
  "workspace.playbooks.evidenceLevel.L5": "L5 Synthesis",
  "workspace.playbooks.supersededTitle": "Superseded Playbook",
  "workspace.playbooks.supersededOn": "Superseded on {date}",
  "workspace.playbooks.supersededBy": "Replaced by",
  "workspace.playbooks.conflictsHeading": "Open Conflicts",
  "workspace.playbooks.conflictSideA": "Side A",
  "workspace.playbooks.conflictSideB": "Side B",
  "workspace.playbooks.conflictOpenQuestion": "Open question",
  "workspace.playbooks.blocks.mechanism": "Mechanism",
  "workspace.playbooks.blocks.execution": "Execution & Checks",
  "workspace.playbooks.blocks.realityCheck": "Reality Check",
  "workspace.playbooks.blocks.firstTest": "First Test & Kill Criteria",
  "workspace.playbooks.blocks.sources": "Grounded Sources",
  "workspace.playbooks.execution.inputs": "Required Inputs",
  "workspace.playbooks.execution.steps": "Execution Steps",
  "workspace.playbooks.execution.checks": "Verification Checks",
  "workspace.playbooks.execution.checkWhat": "Check",
  "workspace.playbooks.execution.howToCheck": "How to verify",
  "workspace.playbooks.execution.passCriteria": "Pass criteria",
  "workspace.playbooks.execution.onFail": "If it fails",
  "workspace.playbooks.realityCheck.costAndEffort": "Cost & effort",
  "workspace.playbooks.realityCheck.prerequisitesAndTailwinds": "Prerequisites & hidden tailwinds",
  "workspace.playbooks.realityCheck.pitfallsAndBias": "Pitfalls & source bias",
  "workspace.playbooks.firstTest.experiment": "Smallest first test",
  "workspace.playbooks.firstTest.passSignal": "Pass signal",
  "workspace.playbooks.firstTest.killCriteria": "Kill criteria (stop-loss)",
  "workspace.playbooks.sources.verified": "Verified {date}",
  "workspace.playbooks.sources.published": "Published {date}",
  "workspace.playbooks.sources.locator": "Locator",
  "workspace.playbooks.sources.dataSupport": "Evidence basis",
  "workspace.playbooks.sources.caveats": "Caveats",
  "workspace.playbooks.sources.skepticism": "Source skepticism",
  "workspace.playbooks.sources.excerpt": "Original excerpt",
  "workspace.playbooks.sources.empty": "No grounded sources recorded yet.",
  "workspace.playbooks.dataSupportType.quantitative": "Quantitative",
  "workspace.playbooks.dataSupportType.qualitative_only": "Qualitative",
  "workspace.playbooks.dataSupportType.official_policy": "Official policy",
  "workspace.playbooks.dataOrigin.official_doc": "Official doc",
  "workspace.playbooks.dataOrigin.controlled_test": "Controlled test",
  "workspace.playbooks.dataOrigin.first_party_internal": "First-party data",
  "workspace.playbooks.dataOrigin.observed_external": "Observed external",
  "workspace.playbooks.dataOrigin.author_claim": "Author claim",
  "workspace.playbooks.dataOrigin.synthesis": "Synthesis",
  "workspace.playbooks.verificationsHeading": "Site Verifications",
  "workspace.playbooks.alignment.supports": "Supports",
  "workspace.playbooks.alignment.mixed": "Mixed",
  "workspace.playbooks.alignment.contradicts": "Contradicts",
  "workspace.playbooks.alignment.insufficient_data": "Insufficient data",
  "workspace.playbooks.verificationSource.live_traffic_lookup": "Live traffic lookup",
  "workspace.playbooks.verificationSource.graph_traffic": "Graph traffic",
  "workspace.playbooks.verificationSource.leaderboard": "Leaderboard",
  "workspace.playbooks.verificationSource.site_research": "Site research",
  "workspace.playbooks.verificationSource.official_report": "Official report",
  "workspace.playbooks.verificationSource.site_diffs": "Site diffs",
  "workspace.playbooks.verificationSource.public_playbook_stats": "Public playbook stats",
  "workspace.playbooks.claimsHeading": "Claims Checked",
  "workspace.playbooks.claimVerdict.supported": "Supported",
  "workspace.playbooks.claimVerdict.partially_supported": "Partially supported",
  "workspace.playbooks.claimVerdict.contradicted": "Contradicted",
  "workspace.playbooks.claimVerdict.insufficient_evidence": "Insufficient evidence",
  "workspace.playbooks.claims.supporting": "Supporting evidence",
  "workspace.playbooks.claims.counter": "Counter-evidence",
  "workspace.playbooks.detectionHeading": "External Detection Signals",
  "workspace.playbooks.detection.observability": "Observability",
  "workspace.playbooks.detection.signals": "Observable signals",
  "workspace.playbooks.detection.falsePositives": "False positives",
  "workspace.playbooks.detection.falseNegatives": "False negatives",
  "workspace.playbooks.observability.high": "High",
  "workspace.playbooks.observability.medium": "Medium",
  "workspace.playbooks.observability.low": "Low",
  "workspace.playbooks.relatedHeading": "Related Playbooks",
  "workspace.playbooks.historyHeading": "Evolution History",
  "workspace.playbooks.historyCount": "{count, plural, one {# revision entry} other {# revision entries}}",
  "workspace.playbooks.notesHeading": "Notes",
  "workspace.playbooks.citationJump": "Jump to source {ref}",
  "workspace.playbooks.badgeInference": "Inference",
  "workspace.playbooks.badgeUnverified": "Unverified",
  "workspace.playbooks.appliesToHeading": "Applicability",
  "workspace.playbooks.tocHeading": "On this page",
  "workspace.playbooks.propertiesHeading": "Properties",
  "workspace.playbooks.propPhase": "Phase",
  "workspace.playbooks.propCategories": "Categories",
  "workspace.playbooks.propEvidence": "Evidence",
  "workspace.playbooks.propStatus": "Status",
  "workspace.playbooks.propKind": "Type",
  "workspace.playbooks.propTags": "Tags",
  "workspace.playbooks.tabSources": "Sources",
  "workspace.playbooks.tabVerifications": "Site checks",
  "workspace.playbooks.tabClaims": "Claims",
  "workspace.playbooks.tabMore": "Details & history",
  "workspace.playbooks.checkCriteriaCol": "Pass / If it fails",
  "workspace.playbooks.sourceDetailsToggle": "Quote & caveats",

  // Shared workspace components: SiteTimelineFeed
  "workspace.timeline.newSinceLastVisit": "New since your last visit",
  "workspace.timeline.emptyTitle": "No changes to review",
  "workspace.timeline.emptyBody": "When tracked sites change pricing, traffic, or structure, updates appear here.",
  "workspace.timeline.selectPrompt": "Select an update from the list to inspect details and evidence.",
  "workspace.timeline.asOf": "As of {period}",
  "workspace.timeline.archived": "Archived",
  "workspace.timeline.lowPriorityPromo": "Temporary promo",
  "workspace.timeline.promoToggleShow": "Show {count, plural, one {# temporary promo update} other {# temporary promo updates}}",
  "workspace.timeline.promoToggleHide": "Hide temporary promo updates",
  "workspace.timeline.pricingTable.plan": "Plan",
  "workspace.timeline.pricingTable.before": "Before",
  "workspace.timeline.pricingTable.after": "After",
  "workspace.timeline.objectiveInsightHeading": "Event Analysis",
  "workspace.timeline.contextTakeawayHeading": "For Your Project",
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
  "workspace.timeline.diffType.crash_watch_entered": "Decline tracking",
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
