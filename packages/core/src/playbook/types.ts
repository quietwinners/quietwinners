// Pure, browser-safe unified playbook data model (v3 editorial structure + open-set tags + 4 conditions).

export type PlaybookTagGroupId =
  | "research"
  | "product"
  | "qa_infra"
  | "acquisition"
  | "conversion"
  | "retention"
  | "analytics"
  | "ops";

export type PlaybookBudgetCondition = "zero_budget" | "low_budget" | "high_budget";
export type PlaybookCadenceCondition = "one_off" | "monthly" | "weekly" | "daily";
export type PlaybookTeamSizeCondition = "solo" | "small_team" | "large_team";
export type PlaybookTimeToResultsCondition = "short_term" | "mid_term" | "long_term";

export interface PlaybookConditions {
  budget?: PlaybookBudgetCondition | null;
  cadence?: PlaybookCadenceCondition | null;
  team_size?: PlaybookTeamSizeCondition | null;
  time_to_results?: PlaybookTimeToResultsCondition | null;
}

export interface PlaybookCatalogTag {
  id: string;
  group_id: PlaybookTagGroupId;
  parent_id: string | null;
  name: string;
  description: string;
  ai_note?: string | null;
  aliases?: string[];
  playbook_count?: number;
  has_summary?: boolean;
}

export interface PlaybookCatalogGroup {
  id: PlaybookTagGroupId;
  name: string;
  tags: PlaybookCatalogTag[];
}

export interface PlaybookTagSummaryPage {
  tag_id: string;
  group_id: PlaybookTagGroupId;
  name: string;
  description: string;
  summary_markdown: string;
  updated_at: string | null;
  playbook_count: number;
}

export type PlaybookEntryKind = "tactic" | "claim_check";
/**
 * How far a playbook is proven: `idea` is reasoned out, with no site on record doing it; `has_cases` means a
 * real site does it, with no number for what this move did on its own; `proven` means it has a result of its
 * own. `superseded` (replaced) stands in place of those three. Sources that disagree do not change it.
 */
export type PlaybookKnowledgeStatus = "idea" | "has_cases" | "proven" | "superseded";
export type PlaybookEvolutionAction = "NEW" | "REINFORCE" | "REFINE" | "SUPERSEDE" | "CHECK";
/** History also records archiving and restoring, which are not evolution actions. */
export type PlaybookHistoryAction = PlaybookEvolutionAction | "ARCHIVE" | "RESTORE";
/**
 * How a content change alters a playbook's meaning, which decides its version label: `wording` keeps
 * the meaning, `addition` brings new evidence, examples or steps, `correction` says an earlier point
 * no longer holds, and `scope` changes who it fits.
 */
export type PlaybookChangeType = "wording" | "addition" | "correction" | "scope";
/** How a private playbook relates to an official one: it replaces it, disproves it, or says the same thing. */
export type PlaybookOfficialRelationKind = "replaces" | "disproves" | "duplicates";

export type PlaybookDataOrigin =
  | "official_doc"
  | "controlled_test"
  | "first_party_internal"
  | "observed_external"
  | "author_claim"
  | "synthesis";

export type PlaybookVerificationSource =
  | "live_traffic_lookup"
  | "graph_traffic"
  | "leaderboard"
  | "site_research"
  | "official_report"
  | "site_diffs"
  | "public_playbook_stats";

/** The `data_sources` a report page stands behind: a teardown the user saved, or an official report. */
export type PlaybookReportSource = Extract<PlaybookVerificationSource, "site_research" | "official_report">;

/** `reference` marks a live example worth looking at that reports no result for this tactic. */
export type PlaybookProofOutcome = "positive" | "mixed" | "cautionary" | "reference";
export type PlaybookRunOutcome = "positive" | "mixed" | "negative";

export type PlaybookClaimVerdict =
  | "supported"
  | "partially_supported"
  | "contradicted"
  | "insufficient_evidence";

export interface PlaybookQuote {
  /** Citation ref matching an entry in `content.sources` (for example "R1"). */
  ref: string;
  /** Verbatim original-language passage from the source. */
  text: string;
  /** True when transcribed from text inside an image, chart, or screenshot. */
  from_image?: boolean;
}

export interface PlaybookAtAGlance {
  best_for: string;
  /** Optional: who should not use it. */
  skip_if?: string;
}

export interface PlaybookFlowStep {
  label: string;
  sub?: string;
}

export interface PlaybookComparisonTableRow {
  cells: string[];
}

export interface PlaybookComparisonTable {
  caption?: string;
  columns: string[];
  rows: PlaybookComparisonTableRow[];
  /** Verbatim original-language quotes from `content.sources` backing this table. */
  quotes?: PlaybookQuote[];
}

/** The author's own reading of a tactic, kept apart from what the sources say. Readers see it marked as analysis. */
export interface PlaybookAnalysis {
  /** The chain of cause and effect the move rests on. Left out when `why_it_works` tells it from the source. */
  mechanism?: string;
  /** What has to be true of a product for that chain to hold, each a condition to check against one's own. */
  assumptions: string[];
}

/**
 * One way of making the decision a playbook is about, when doing one rules out the others: asking for
 * payment before the first use, or after it.
 */
export interface PlaybookOption {
  /** Short key that cases name in `option` (for example "before"). */
  id: string;
  /** The option in a few words, as readers see it. */
  label: string;
}

export interface PlaybookProofItem {
  subject: string;
  /** What the product is, in a few words the source supports (for example "ski tracking app, subscription"). */
  product?: string;
  outcome: PlaybookProofOutcome;
  /**
   * On a playbook about a choice, the id of the option this case went with: the one that came out ahead where it
   * compared them, otherwise the one it used. `outcome` says how that went.
   */
  option?: string;
  metric?: string;
  takeaway: string;
  host?: string;
  /** When the event or test happened (for example "2018"), only when different from source published_at. */
  when?: string;
  /** One concrete fact that changes how a reader would use the tactic. Most cases have none. */
  caveat?: string;
  /** Verbatim original-language quotes from `content.sources` backing this row. */
  quotes?: PlaybookQuote[];
  verified_at?: string;
  data_sources?: PlaybookVerificationSource[];
}

/** The report behind a case, looked up when the playbook is opened. */
export interface PlaybookCaseReport {
  /** Position of the case in `content.proof`. */
  proof: number;
  data_source: PlaybookReportSource;
  /** Site the report is about. */
  host: string;
  /** Page of the report, on the server that shows the playbook. */
  path: string;
  /** Day it was saved, or the day its data goes up to for an official report (YYYY-MM-DD). */
  date: string;
}

export interface PlaybookFirstTest {
  experiment: string;
  pass_signal?: string;
  kill_criteria: string;
}


export interface PlaybookStep {
  /** Stable step identifier assigned by the server (for example "s1") and preserved across edits. */
  id?: string;
  title: string;
  /** Left out when the title already says it all. */
  detail?: string;
  /** The one trap to avoid while doing this step. */
  caution?: string;
  /** Wording or code the reader copies while doing this step. */
  examples?: PlaybookExampleArtifact[];
}

export interface PlaybookCompareExample {
  kind: "compare";
  label: string;
  bad: string;
  good: string;
}

export interface PlaybookSnippetExample {
  kind: "snippet";
  label: string;
  text: string;
  style?: "prose" | "code";
}

export type PlaybookExampleArtifact = PlaybookCompareExample | PlaybookSnippetExample;

export interface PlaybookHowTo {
  prerequisites?: string;
  steps: PlaybookStep[];
}

export interface PlaybookSource {
  ref: string;
  /** Title as it stands on the page. Left out when there is none: readers then see the publisher and the address. */
  title?: string;
  author: string;
  publisher: string;
  url: string | null;
  locator?: string;
  /** What kind of evidence this is. Readers never see it. */
  origin: PlaybookDataOrigin;
  published_at: string | null;
  date_note?: string;
  verified_at: string;
  note?: string;
}

/** Corrects the details of a source already listed, found by `ref`. The page it points to never changes. */
export interface PlaybookSourceUpdate {
  ref: string;
  title?: string | null;
  author?: string;
  publisher?: string;
  locator?: string | null;
  origin?: PlaybookDataOrigin;
  published_at?: string | null;
  date_note?: string | null;
  verified_at?: string;
  note?: string | null;
}

/** Changes some fields of one case already listed. `index` counts from 0; null clears an optional field. */
export interface PlaybookProofUpdate {
  index: number;
  subject?: string;
  product?: string | null;
  host?: string | null;
  outcome?: PlaybookProofOutcome;
  option?: string | null;
  metric?: string | null;
  takeaway?: string;
  when?: string | null;
  caveat?: string | null;
  /** Replaces the quotes of this case only. */
  quotes?: PlaybookQuote[];
}

/** Changes some fields of one step already listed, found by `id`; null clears an optional field. */
export interface PlaybookStepUpdate {
  id: string;
  title?: string;
  detail?: string | null;
  caution?: string | null;
  examples?: PlaybookExampleArtifact[] | null;
}

export interface PlaybookClaimVerdictRecord {
  /** The belief, in the words people use. */
  statement: string;
  verdict: PlaybookClaimVerdict;
  /** What is actually true, in one sentence. Shown beside the belief. */
  reasoning: string;
  /** When the claim still holds or stays useful. */
  exceptions?: string;
}

export interface PlaybookConflict {
  side_a: string;
  side_b: string;
  /** Verbatim original-language quotes from `content.sources` backing side A. */
  side_a_quotes?: PlaybookQuote[];
  /** Verbatim original-language quotes from `content.sources` backing side B. */
  side_b_quotes?: PlaybookQuote[];
  open_question: string;
}

export interface PlaybookStepNote {
  /** Step id (`content.how_to.steps[].id`) this note attaches to, or null for playbook-level notes. */
  step_id?: string | null;
  /** Product-specific guidance or adaptation for this step or for the playbook as a whole; pass null to clear. */
  note?: string | null;
  /** Product-specific copyable examples (`compare` or `snippet`); pass null or [] to clear. */
  examples?: PlaybookExampleArtifact[] | null;
}

export interface PlaybookPersonalRun {
  date: string;
  outcome: PlaybookRunOutcome;
  summary: string;
  /** Optional provenance note (for example where the numbers came from or test window). */
  source_note?: string;
}

export interface PlaybookMyNotesInput {
  /** Optional project id from `get_my_projects`, or null when not tied to one project. */
  project_id?: string | null;
  /** Step-level and playbook-level product adaptations and examples. */
  step_notes?: PlaybookStepNote[];
  /** Optional product-specific validation test, or null to clear it. */
  first_test?: PlaybookFirstTest | null;
  /** Replaces stored test runs for this project scope. Cannot combine with `append_runs`. */
  runs?: PlaybookPersonalRun[];
  /** Appends test runs for this project scope without overwriting earlier ones. */
  append_runs?: PlaybookPersonalRun[];
}

export interface StoredPlaybookMyNotes {
  playbook_id: string;
  playbook_scope: "private" | "official";
  project_id: string | null;
  project_name?: string | null;
  /** Optional project website domain (used to render the project's logo on playbook pages). */
  project_domain?: string | null;
  /** True when `project_id` refers to a project that has since been deleted. */
  project_deleted?: boolean;
  step_notes: Array<{
    step_id: string | null;
    note?: string;
    examples?: PlaybookExampleArtifact[];
  }>;
  first_test?: PlaybookFirstTest | null;
  runs: PlaybookPersonalRun[];
  updated_at: string;
}

export interface PlaybookSuperseded {
  at: string;
  by?: string;
  reason: string;
}

/** What a linked playbook is to the one that links to it: done before it, done after it, from the same source, or worth reading with it. */
export type PlaybookLinkRelation = "prerequisite" | "next_step" | "same_source" | "see_also";

export interface PlaybookRelatedLink {
  id: string;
  why: string;
  relation?: PlaybookLinkRelation;
}

export interface PlaybookHistoryItem {
  at: string;
  action: PlaybookHistoryAction;
  summary: string;
}

export interface PlaybookAppliesTo {
  markets?: string[];
  languages?: string[];
}

export type PlaybookValidationScope = "public" | "private";

/** The official playbook and version a private copy was forked from or last aligned to. */
export interface PlaybookUpstream {
  playbook_id: string;
  version: number;
}

/** Private playbooks only: a judgment about an official playbook, made against one of its versions. */
export interface PlaybookOfficialRelation {
  playbook_id: string;
  version: number;
  relation: PlaybookOfficialRelationKind;
  reason: string;
}

export interface PlaybookContent {
  entry_kind: PlaybookEntryKind;
  knowledge_status: PlaybookKnowledgeStatus;
  /** 1-3 ordered catalog tag slugs (first = primary tag); 0-3 on a private `idea` or `has_cases`. */
  tags: string[];
  /** Four structured execution conditions (each optional/nullable when genuinely not applicable). */
  conditions?: PlaybookConditions;
  /** Who it fits, who it does not, and what it takes. */
  at_a_glance?: PlaybookAtAGlance;
  /**
   * Where the evidence comes from, in one sentence for readers: who tried it, on what product, how it was
   * measured and when, or who suggested it.
   */
  basis?: string;
  /** Optional short paragraph on why the tactic works when the source explains why. Tactics only. */
  why_it_works: string[];
  /** Verbatim original-language quotes from `content.sources` backing `why_it_works`. */
  why_it_works_quotes?: PlaybookQuote[];
  /** What makes the move work and what that takes, in the author's own reading. Tactics only. */
  analysis?: PlaybookAnalysis;
  /** Optional 2-6 node process/funnel flow diagram rendered when the tactic has a clear multi-stage pipeline. */
  flow?: PlaybookFlowStep[];
  /** Two or more ways of making the same decision, when the playbook is about a choice. Tactics only. */
  options?: PlaybookOption[];
  /** Real-world site, rule, or empirical evidence with source quotes. */
  proof: PlaybookProofItem[];
  /** Optional 2-6 row x 2-4 col benchmark or option comparison table when genuine numeric/structured data exists. */
  comparison_table?: PlaybookComparisonTable;
  /** What to do. Empty on claim checks, which change a belief instead of asking for work. */
  how_to: PlaybookHowTo;
  /** Grounded source records referenced by `quotes` or inline `[label](R#)` links. */
  sources: PlaybookSource[];
  /** Verdict record of a claim_check, required once it is written out in full. */
  claim_verdict?: PlaybookClaimVerdictRecord;
  /** Both sides of a disagreement, such as an objection to an idea. Empty when nobody disagrees. */
  conflicts: PlaybookConflict[];
  /** Required retirement record when knowledge_status is superseded. */
  superseded?: PlaybookSuperseded;
  /** Private copies only: the official playbook and version this copy was forked from or last aligned to. */
  upstream?: PlaybookUpstream | null;
  /** Private playbooks only: judgments about official playbooks, each made against one official version. */
  official_relations?: PlaybookOfficialRelation[];
  /** Linked official or private playbooks. */
  related: PlaybookRelatedLink[];
  /** Append-only evolution history. */
  history: PlaybookHistoryItem[];
  /** The owner's raw idea on a quick save. The page shows it until why_it_works or claim_verdict is written. */
  notes?: string;
}

export interface PlaybookEvolutionPatch {
  knowledge_status?: PlaybookKnowledgeStatus;
  set_tags?: string[];
  set_conditions?: PlaybookConditions | null;
  set_at_a_glance?: PlaybookAtAGlance | null;
  set_basis?: string | null;
  append_why_it_works?: string[];
  set_why_it_works?: string[];
  append_why_it_works_quotes?: PlaybookQuote[];
  set_why_it_works_quotes?: PlaybookQuote[] | null;
  set_analysis?: PlaybookAnalysis | null;
  set_flow?: PlaybookFlowStep[] | null;
  /** Replaces the options, or clears them (with every case's `option`) with null. */
  set_options?: PlaybookOption[] | null;
  append_proof?: PlaybookProofItem[];
  set_proof?: PlaybookProofItem[];
  update_proof?: PlaybookProofUpdate[];
  set_comparison_table?: PlaybookComparisonTable | null;
  set_prerequisites?: string | null;
  append_steps?: PlaybookStep[];
  set_steps?: PlaybookStep[];
  update_steps?: PlaybookStepUpdate[];
  append_sources?: PlaybookSource[];
  update_sources?: PlaybookSourceUpdate[];
  set_claim_verdict?: PlaybookClaimVerdictRecord | null;
  add_conflicts?: PlaybookConflict[];
  set_conflicts?: PlaybookConflict[];
  append_related?: PlaybookRelatedLink[];
  set_related?: PlaybookRelatedLink[];
  set_superseded?: PlaybookSuperseded | null;
  /** Move the official base after aligning or merging an official update, or clear it with null. */
  set_upstream?: PlaybookUpstream | null;
  /** Replace the judgments about official playbooks, or clear them with null. */
  set_official_relations?: PlaybookOfficialRelation[] | null;
  /** Record that the entry was checked against the official playbooks published so far. */
  mark_official_checked?: boolean;
  set_notes?: string | null;
}

export interface TermNormalization {
  field: string;
  from: string;
  to: string;
}

export interface PlaybookValidationIssue {
  severity: "error" | "warning";
  code: string;
  path: string;
  message: string;
}

export interface PlaybookQualityReport {
  warnings: PlaybookValidationIssue[];
}

export interface PlaybookValidationResult {
  ok: boolean;
  content: PlaybookContent;
  applies_to: PlaybookAppliesTo;
  normalizations: TermNormalization[];
  issues: PlaybookValidationIssue[];
  quality_report: PlaybookQualityReport;
}

export interface PlaybookDuplicateMatch {
  existing_playbook_id: string;
  reason: string;
  matched_url: string | null;
}

export interface PlaybookSameSourceMatch {
  private_playbook_id: string;
  title: string;
  matched_url: string;
}

export interface PlaybookAuditIssue {
  playbook_id: string;
  code: string;
  path: string;
  message: string;
}

export interface PlaybookAuditReport {
  ok: boolean;
  total_playbooks: number;
  idea_count: number;
  has_cases_count: number;
  proven_count: number;
  superseded_count: number;
  archived_count: number;
  stale_ids: string[];
  superseded_ids: string[];
  /** Private copies whose official playbook is newer than their base. */
  upstream_behind_ids?: string[];
  /** Private copies whose official playbook was withdrawn. */
  upstream_withdrawn_ids?: string[];
  /** Entries without an official base that may overlap official playbooks published since they were last checked. */
  align_candidate_ids?: string[];
  /** Entries whose official relation was judged against a version the official playbook has since changed. */
  relation_recheck_ids?: string[];
  issues: PlaybookAuditIssue[];
}

export interface PlaybookRelatedSummary {
  id: string;
  storage: "hosted" | "local";
  title: string;
  summary: string;
  tags: string[];
  knowledge_status: PlaybookKnowledgeStatus | null;
  relation?: PlaybookLinkRelation;
  why: string;
}
