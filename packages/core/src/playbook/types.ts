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
export type PlaybookKnowledgeStatus = "draft" | "active" | "contested" | "superseded";
export type PlaybookEvidenceLevel = "L1" | "L2" | "L3" | "L4" | "L5";
export type PlaybookEvolutionAction = "NEW" | "REINFORCE" | "REFINE" | "CONFLICT" | "SUPERSEDE" | "CHECK";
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

/** `reference` marks a live example worth looking at that reports no result for this tactic. */
export type PlaybookProofOutcome = "positive" | "mixed" | "cautionary" | "reference";
export type PlaybookRunOutcome = "positive" | "mixed" | "negative";

export type PlaybookClaimVerdict =
  | "supported"
  | "partially_supported"
  | "contradicted"
  | "insufficient_evidence";

export interface PlaybookAtAGlance {
  best_for: string;
  /** Who should not use it. Required on tactics. */
  skip_if?: string;
  /** The work or money it takes, in a few words, shown next to the conditions (e.g. "one afternoon"). */
  cost_note?: string;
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
}

export interface PlaybookProofItem {
  subject: string;
  outcome: PlaybookProofOutcome;
  metric?: string;
  takeaway: string;
  host?: string;
  verified_at?: string;
  data_sources?: PlaybookVerificationSource[];
}

export interface PlaybookFirstTest {
  experiment: string;
  pass_signal?: string;
  kill_criteria: string;
}


export interface PlaybookStep {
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

export interface PlaybookCheckItem {
  what: string;
  verify: string;
}

export interface PlaybookHowTo {
  prerequisites?: string;
  steps: PlaybookStep[];
  /** Checks an assistant can run after the steps. Not shown on the page. */
  checks?: PlaybookCheckItem[];
}

export interface PlaybookSource {
  ref: string;
  title: string;
  author: string;
  publisher: string;
  url: string | null;
  locator?: string;
  evidence_level: PlaybookEvidenceLevel;
  origin: PlaybookDataOrigin;
  published_at: string | null;
  date_note?: string;
  verified_at: string;
  /** Short original-language excerpt preserved without translation to guard against link rot. */
  excerpt?: string;
  note?: string;
}

/** Corrects the details of a source already listed, found by `ref`. The page it points to never changes. */
export interface PlaybookSourceUpdate {
  ref: string;
  title?: string;
  author?: string;
  publisher?: string;
  locator?: string | null;
  evidence_level?: PlaybookEvidenceLevel;
  origin?: PlaybookDataOrigin;
  published_at?: string | null;
  date_note?: string | null;
  verified_at?: string;
  excerpt?: string | null;
  note?: string | null;
}

export interface PlaybookRunLog {
  date: string;
  project?: string;
  outcome: PlaybookRunOutcome;
  summary: string;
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
  open_question: string;
}

export interface PlaybookSuperseded {
  at: string;
  by?: string;
  reason: string;
}

export interface PlaybookRelatedLink {
  id: string;
  why: string;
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
  evidence_level: PlaybookEvidenceLevel;
  /** 1-3 ordered catalog tag slugs (first = primary tag); 0-3 allowed on private drafts. */
  tags: string[];
  /** Four structured execution conditions (each optional/nullable when genuinely not applicable). */
  conditions?: PlaybookConditions;
  /** Who it fits, who it does not, and what it takes. */
  at_a_glance?: PlaybookAtAGlance;
  /** One short paragraph on why the tactic works. Tactics only. */
  why_it_works: string[];
  /** Optional 2-6 node process/funnel flow diagram rendered when the tactic has a clear multi-stage pipeline. */
  flow?: PlaybookFlowStep[];
  /** Real-world site or empirical evidence surfaced directly under why_it_works (optional when community-sourced). */
  proof: PlaybookProofItem[];
  /** Optional 2-6 row x 2-4 col benchmark or option comparison table when genuine numeric/structured data exists. */
  comparison_table?: PlaybookComparisonTable;
  /** Optional smallest practical validation test, pass signal, and explicit stop-loss criteria (recommended for experiments; omit for compliance/architecture rules). */
  first_test?: PlaybookFirstTest;
  /** What to do. Empty on claim checks, which change a belief instead of asking for work. */
  how_to: PlaybookHowTo;
  /** Grounded citations referenced inline via [R#]. */
  sources: PlaybookSource[];
  /** Optional first-party run history recorded on private playbooks. */
  my_runs?: PlaybookRunLog[];
  /** Required verdict record for active claim_check entries. */
  claim_verdict?: PlaybookClaimVerdictRecord;
  /** Required conflicting evidence entries when knowledge_status is contested. */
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
  /** The owner's raw idea on a quick draft. The page shows it until why_it_works or claim_verdict is written. */
  notes?: string;
}

export interface PlaybookFirstTestPatch {
  experiment?: string;
  pass_signal?: string;
  kill_criteria?: string;
}

export interface PlaybookEvolutionPatch {
  knowledge_status?: PlaybookKnowledgeStatus;
  evidence_level?: PlaybookEvidenceLevel;
  set_tags?: string[];
  set_conditions?: PlaybookConditions | null;
  set_at_a_glance?: PlaybookAtAGlance | null;
  append_why_it_works?: string[];
  set_why_it_works?: string[];
  set_flow?: PlaybookFlowStep[] | null;
  append_proof?: PlaybookProofItem[];
  set_proof?: PlaybookProofItem[];
  set_comparison_table?: PlaybookComparisonTable | null;
  set_first_test?: PlaybookFirstTestPatch | null;
  set_prerequisites?: string | null;
  append_steps?: PlaybookStep[];
  set_steps?: PlaybookStep[];
  append_checks?: PlaybookCheckItem[];
  set_checks?: PlaybookCheckItem[];
  append_sources?: PlaybookSource[];
  update_sources?: PlaybookSourceUpdate[];
  append_my_runs?: PlaybookRunLog[];
  set_my_runs?: PlaybookRunLog[];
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
  total_statements: number;
  cited_statements: number;
  inference_only_statements: number;
  unverified_statements: number;
  inference_only_ratio: number;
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

export interface PlaybookAuditIssue {
  playbook_id: string;
  code: string;
  path: string;
  message: string;
}

export interface PlaybookAuditReport {
  ok: boolean;
  total_playbooks: number;
  active_count: number;
  draft_count: number;
  contested_count: number;
  superseded_count: number;
  archived_count: number;
  contested_ids: string[];
  stale_ids: string[];
  high_inference_ids: string[];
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
  evidence_level: PlaybookEvidenceLevel | null;
  why: string;
}
