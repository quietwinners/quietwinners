// Pure, browser-safe unified playbook data model (v2 editorial structure + 6 phases x 18 categories).

export type PlaybookPhase =
  | "idea_validation"
  | "product_design"
  | "build_ship"
  | "acquisition"
  | "activation_revenue"
  | "retention_growth";

export type PlaybookCategory =
  | "idea_discovery"
  | "demand_validation"
  | "positioning_mvp"
  | "ux_copywriting"
  | "engineering_launch"
  | "programmatic_seo"
  | "content_social"
  | "creators_affiliates"
  | "paid_acquisition"
  | "directories_ecosystems"
  | "geo_ai_search"
  | "outbound_partnerships"
  | "landing_onboarding"
  | "pricing_paywalls"
  | "lifecycle_retention"
  | "product_led_virality"
  | "analytics_experiments"
  | "ops_compliance";

export type PlaybookEntryKind = "tactic" | "claim_check";
export type PlaybookKnowledgeStatus = "draft" | "active" | "contested" | "superseded";
export type PlaybookEvidenceLevel = "L1" | "L2" | "L3" | "L4" | "L5";
export type PlaybookEvolutionAction = "NEW" | "REINFORCE" | "REFINE" | "CONFLICT" | "SUPERSEDE";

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

export type PlaybookProofOutcome = "positive" | "mixed" | "cautionary";
export type PlaybookRunOutcome = "positive" | "mixed" | "negative";

export type PlaybookClaimVerdict =
  | "supported"
  | "partially_supported"
  | "contradicted"
  | "insufficient_evidence";

export interface PlaybookAtAGlance {
  cost: string;
  time_to_signal: string;
  best_for: string;
  skip_if: string;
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

export interface PlaybookWatchOut {
  title: string;
  detail: string;
}

export interface PlaybookFirstTest {
  experiment: string;
  pass_signal: string;
  kill_criteria: string;
}

export interface PlaybookStep {
  title: string;
  detail: string;
}

export interface PlaybookCompareExample {
  kind: "compare";
  label: string;
  bad: string;
  good: string;
  why?: string;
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
  examples?: PlaybookExampleArtifact[];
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

export interface PlaybookRunLog {
  date: string;
  project?: string;
  outcome: PlaybookRunOutcome;
  summary: string;
}

export interface PlaybookClaimVerdictRecord {
  statement: string;
  verdict: PlaybookClaimVerdict;
  reasoning: string;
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
  action: PlaybookEvolutionAction;
  summary: string;
}

export interface PlaybookAppliesTo {
  site_types?: string[];
  stages?: string[];
  budget_tiers?: string[];
  markets?: string[];
  languages?: string[];
  channels?: string[];
}

export type PlaybookValidationScope = "public" | "private";

export interface PlaybookContent {
  entry_kind: PlaybookEntryKind;
  knowledge_status: PlaybookKnowledgeStatus;
  evidence_level: PlaybookEvidenceLevel;
  primary_phase: PlaybookPhase | null;
  secondary_phases: PlaybookPhase[];
  categories: PlaybookCategory[];
  /** Candid 1-2 sentence thesis explaining the real lever and who should skip it. */
  thesis?: string;
  /** Four ultra-short scan phrases rendered beneath the thesis. */
  at_a_glance?: PlaybookAtAGlance;
  /** 1-3 concise editorial paragraphs explaining why the tactic works. */
  why_it_works: string[];
  /** Real-world site or empirical evidence surfaced directly under why_it_works. */
  proof: PlaybookProofItem[];
  /** Honest watch-outs, hidden prerequisites, source bias, and real-world risks read before execution. */
  watch_outs: PlaybookWatchOut[];
  /** Smallest practical validation test, pass signal, and explicit stop-loss criteria. */
  first_test: PlaybookFirstTest;
  /** Execution guide: optional prerequisites, ordered steps, concrete tear-out examples, and optional checks. */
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
  /** Linked official or private playbooks. */
  related: PlaybookRelatedLink[];
  /** Append-only evolution history. */
  history: PlaybookHistoryItem[];
  /** Optional brief free-form notes for quick draft captures or supplementary context. */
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
  primary_phase?: PlaybookPhase | null;
  secondary_phases?: PlaybookPhase[];
  categories?: PlaybookCategory[];
  set_thesis?: string | null;
  set_at_a_glance?: PlaybookAtAGlance | null;
  append_why_it_works?: string[];
  set_why_it_works?: string[];
  append_proof?: PlaybookProofItem[];
  set_proof?: PlaybookProofItem[];
  append_watch_outs?: PlaybookWatchOut[];
  set_watch_outs?: PlaybookWatchOut[];
  set_first_test?: PlaybookFirstTestPatch;
  set_prerequisites?: string | null;
  append_steps?: PlaybookStep[];
  set_steps?: PlaybookStep[];
  append_examples?: PlaybookExampleArtifact[];
  set_examples?: PlaybookExampleArtifact[];
  append_checks?: PlaybookCheckItem[];
  set_checks?: PlaybookCheckItem[];
  append_sources?: PlaybookSource[];
  append_my_runs?: PlaybookRunLog[];
  set_my_runs?: PlaybookRunLog[];
  set_claim_verdict?: PlaybookClaimVerdictRecord | null;
  add_conflicts?: PlaybookConflict[];
  append_related?: PlaybookRelatedLink[];
  set_superseded?: PlaybookSuperseded | null;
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
  issues: PlaybookAuditIssue[];
}

export interface PlaybookRelatedSummary {
  id: string;
  storage: "hosted" | "local";
  title: string;
  summary: string;
  primary_phase: PlaybookPhase | null;
  knowledge_status: PlaybookKnowledgeStatus | null;
  evidence_level: PlaybookEvidenceLevel | null;
  why: string;
}
