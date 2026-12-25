// Built-in English messages of the workspace components and the viewer pages.
// Consumers (such as localized web apps) can override any key through RendererProvider.

export type MessageValues = Record<string, string | number | boolean | null | undefined>;

export const DEFAULT_MESSAGES: Readonly<Record<string, string>> = {
  // General & navigation
  "common.asOf": "As of {date}",
  "common.sources": "Sources",
  "common.print": "Print",
  "common.theme": "Toggle theme",

  // Shared inline & margin citations
  "citation.openSource": "Open source",
  "citation.viewAll": "View all",
  "citation.showFewer": "Show fewer",
  "citation.showMoreGroup": "{count, plural, one {Show # more in this group} other {Show # more in this group}}",
  "citation.showMoreSources": "{count, plural, one {Show # more source} other {Show # more sources}}",
  "citation.sourceAria": "Source {no}",

  // Statuses of findings
  "status.verified": "Verified",
  "status.self_reported": "Self-reported",
  "status.estimated": "Estimated",
  "status.not_found": "Not found",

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
  "workspace.playbooks.knowledgeStatus.idea": "Idea",
  "workspace.playbooks.knowledgeStatus.has_cases": "From experience",
  "workspace.playbooks.knowledgeStatus.proven": "Proven",
  "workspace.playbooks.knowledgeStatus.contested": "Contested",
  "workspace.playbooks.knowledgeStatus.superseded": "Superseded",
  "workspace.playbooks.evidence.idea": "An idea drawn from research. Try it on a small scale first.",
  "workspace.playbooks.evidence.has_cases": "Learned from real sites that do this. See how in the examples.",
  "workspace.playbooks.evidence.proven": "Proven to work, with a controlled test or before-and-after numbers.",
  "workspace.playbooks.evidence.contested": "Contested. The evidence conflicts, with no consensus yet.",
  "workspace.playbooks.evidence.claim.idea": "A view drawn from research.",
  "workspace.playbooks.evidence.claim.has_cases": "Learned from real sites. See the evidence for details.",
  "workspace.playbooks.evidence.claim.proven": "Proven by an official rule, a controlled test, or several independent cases.",
  "workspace.playbooks.updatedOn": "Updated {date}",
  "workspace.playbooks.listSeparator": ", ",
  "workspace.playbooks.facts.requirements": "Requirements",
  "workspace.playbooks.facts.time": "Time to results",
  "workspace.playbooks.facts.claim": "Claim",
  "workspace.playbooks.facts.myth": "Common myth",
  "workspace.playbooks.facts.reality": "What's true",
  "workspace.playbooks.facts.evidence": "Evidence",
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
  "workspace.playbooks.proof.report": "{site} teardown",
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
