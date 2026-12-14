// Pure, browser-safe unified playbook data model (6 lifecycle phases x 18 categories dual-axis + 5-block structure).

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

export type PlaybookEntryKind = "tactic" | "case_study" | "claim_check";
export type PlaybookKnowledgeStatus = "draft" | "active" | "contested" | "superseded";
export type PlaybookEvidenceLevel = "L1" | "L2" | "L3" | "L4" | "L5";
export type PlaybookEvolutionAction = "NEW" | "REINFORCE" | "REFINE" | "CONFLICT" | "SUPERSEDE";

export type PlaybookDataSupportType = "quantitative" | "qualitative_only" | "official_policy";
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

export type PlaybookVerificationAlignment =
  | "supports"
  | "mixed"
  | "contradicts"
  | "insufficient_data";

export type PlaybookClaimVerdict =
  | "supported"
  | "partially_supported"
  | "contradicted"
  | "insufficient_evidence";

export type PlaybookObservability = "high" | "medium" | "low";

export interface PlaybookDataSupport {
  type: PlaybookDataSupportType;
  origin: PlaybookDataOrigin;
  summary: string;
}

export interface PlaybookObservedMetrics {
  captured_at: string;
  [metric: string]: string | number | boolean | null;
}

export interface PlaybookSource {
  ref: string;
  title: string;
  author: string;
  url: string | null;
  locator?: string;
  publisher: string;
  evidence_level: PlaybookEvidenceLevel;
  published_at: string | null;
  date_note?: string;
  verified_at: string;
  data_support: PlaybookDataSupport;
  observed?: PlaybookObservedMetrics;
  caveats: string[];
  source_skepticism: string[];
  /** Short original-language excerpt preserved without translation to guard against link rot. */
  excerpt?: string;
}

export interface PlaybookSiteVerification {
  host: string;
  verified_at: string;
  data_sources: PlaybookVerificationSource[];
  observed_summary: string;
  alignment: PlaybookVerificationAlignment;
  note?: string;
}

export interface PlaybookStep {
  title: string;
  detail: string;
}

export interface PlaybookCheckItem {
  what: string;
  how_to_check: string[];
  pass_criteria: string[];
  on_fail?: string[];
}

export interface PlaybookClaimCheck {
  statement: string;
  verdict: PlaybookClaimVerdict;
  evidence_summary: string[];
  counter_evidence: string[];
}

export interface PlaybookDetection {
  observability: PlaybookObservability;
  observability_reason: string;
  signals: string[];
  false_positives: string[];
  false_negatives: string[];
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
  /** Block 1: Core mechanism explaining why the tactic works. */
  mechanism: string[];
  /** Block 2: Execution steps and objective verification checks. */
  execution: {
    inputs: string[];
    steps: PlaybookStep[];
    checks: PlaybookCheckItem[];
  };
  /** Block 3: Concrete costs, hidden prerequisites/tailwinds, and failure modes or source bias. */
  reality_check: {
    cost_and_effort: string[];
    prerequisites_and_tailwinds: string[];
    pitfalls_and_bias: string[];
  };
  /** Block 4: Cheapest first test, pass signal, and explicit kill criteria. */
  first_test: {
    experiment: string[];
    pass_signal: string[];
    kill_criteria: string[];
  };
  /** Block 5: Sources, site verifications, claim checks, conflicts, relations, and evolution history. */
  sources: PlaybookSource[];
  site_verifications: PlaybookSiteVerification[];
  claims_checked: PlaybookClaimCheck[];
  detection?: PlaybookDetection;
  conflicts: PlaybookConflict[];
  superseded?: PlaybookSuperseded;
  related: PlaybookRelatedLink[];
  history: PlaybookHistoryItem[];
  notes?: string;
}

export interface PlaybookEvolutionPatch {
  knowledge_status?: PlaybookKnowledgeStatus;
  evidence_level?: PlaybookEvidenceLevel;
  primary_phase?: PlaybookPhase | null;
  secondary_phases?: PlaybookPhase[];
  categories?: PlaybookCategory[];
  append_mechanism?: string[];
  set_mechanism?: string[];
  append_inputs?: string[];
  set_inputs?: string[];
  append_steps?: PlaybookStep[];
  set_steps?: PlaybookStep[];
  append_checks?: PlaybookCheckItem[];
  set_checks?: PlaybookCheckItem[];
  append_cost_and_effort?: string[];
  set_cost_and_effort?: string[];
  append_prerequisites_and_tailwinds?: string[];
  set_prerequisites_and_tailwinds?: string[];
  append_pitfalls_and_bias?: string[];
  set_pitfalls_and_bias?: string[];
  append_experiment?: string[];
  set_experiment?: string[];
  append_pass_signal?: string[];
  set_pass_signal?: string[];
  append_kill_criteria?: string[];
  set_kill_criteria?: string[];
  append_sources?: PlaybookSource[];
  append_site_verifications?: PlaybookSiteVerification[];
  set_site_verifications?: PlaybookSiteVerification[];
  append_claims_checked?: PlaybookClaimCheck[];
  set_claims_checked?: PlaybookClaimCheck[];
  add_conflicts?: PlaybookConflict[];
  append_related?: PlaybookRelatedLink[];
  set_detection?: PlaybookDetection | null;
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
