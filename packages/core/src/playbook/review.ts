// Pure, browser-safe playbook verification engine: checklist, quote checking, smart source
// pagination, privacy sanitization for the reviewer, URL withholding, and catch-up nudge timing.
import type { StoredPrivatePlaybookDetail } from "../privatePlaybooks.js";
import type { StoredProject } from "../projects.js";
import {
  type ClosestPassage,
  closestPassage,
  locateQuote,
  type QuotablePage,
  quotablePage,
} from "../quote/passage.js";
import { clip, storable } from "../text.js";
import type { EvolveAction } from "./patch.js";
import type {
  PlaybookAppliesTo,
  PlaybookContent,
  PlaybookEvolutionPatch,
  PlaybookKnowledgeStatus,
  PlaybookQuote,
  PlaybookSource,
  PlaybookValidationIssue,
} from "./types.js";
import { ensurePlaybookStepIds } from "./validate.js";

export const PLAYBOOK_REVIEW_QUESTION_IDS = [
  "q1",
  "q2",
  "q3",
  "q4",
  "q5",
  "q6",
  "q7",
  "q8",
  "q9",
] as const;

export type PlaybookReviewQuestionId = (typeof PLAYBOOK_REVIEW_QUESTION_IDS)[number];

const PLAYBOOK_REVIEW_QUESTION_ID_SET: ReadonlySet<string> = new Set(PLAYBOOK_REVIEW_QUESTION_IDS);
const SOURCE_EVIDENCE_REQUIRED_QUESTIONS: ReadonlySet<PlaybookReviewQuestionId> = new Set([
  "q1",
  "q2",
  "q3",
  "q4",
  "q5",
]);

/** Maximum unanswered catch-up nudges before stopping nudges and releasing the link. */
export const PLAYBOOK_VERIFICATION_MAX_NUDGES = 2;
/** Grace window before a sibling save nudges an earlier unverified playbook (protects batch saves). */
export const PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS = 10 * 60 * 1000;
/** Grace window after save/edit before a read call increments the catch-up nudge counter. */
export const PLAYBOOK_VERIFICATION_NEW_READ_GRACE_MS = 60 * 1000;
/** Cooldown between read-triggered nudge increments so repeated reads cannot burn nudges to unlock URLs. */
export const PLAYBOOK_VERIFICATION_READ_NUDGE_COOLDOWN_MS = 5 * 60 * 1000;
/** Default character budget per sequential `read_source` page (~30k chars keeps responses < 40k). */
export const DEFAULT_SOURCE_PAGE_CHARS = 30_000;
/** Hard JSON-serialized ceiling for any `verify_my_playbook` response so clients never spill to files. */
export const MAX_VERIFY_RESPONSE_CHARS = 39_500;
/** Maximum JSON-serialized characters for a single `read_source` content chunk. */
export const MAX_SOURCE_PAGE_JSON_CHARS = 34_000;
/** Maximum combined source excerpt characters embedded inside an `inspect` response. */
export const INSPECT_TOTAL_EXCERPT_BUDGET_CHARS = 12_000;
/** Maximum characters embedded per source inside an `inspect` response before requiring `read_source`. */
export const INSPECT_PER_SOURCE_CAP_CHARS = 4_000;
/** Opening preview length included in `inspect` when a page is flagged `possible_unreadable_page`. */
export const INSPECT_UNREADABLE_PREVIEW_CHARS = 800;

export type PlaybookReviewVerdict = "ok" | "fixed";

export interface PlaybookReviewCheckInput {
  question: PlaybookReviewQuestionId;
  verdict: PlaybookReviewVerdict;
  note: string;
  source_evidence?: PlaybookQuote[];
}

export type PlaybookVerificationStatus = "unverified" | "verified" | "not_required";
export type PlaybookSourceVerificationState =
  | "all_fetched"
  | "partial_unfetchable"
  | "no_fetchable_sources";

export interface PlaybookVerificationStateRecord {
  privatePlaybookId: string;
  status: PlaybookVerificationStatus;
  verifiedAt: string | null;
  nudgeCount: number;
  lastNudgedAt: string | null;
  sourceState: PlaybookSourceVerificationState | null;
  updatedAt: string;
  /** Opaque token returned by the latest `inspect` call and required on `submit`. */
  inspectToken?: string | null;
  /** Content+version fingerprint bound to `inspectToken` (rejects stale/concurrent submits). */
  inspectFingerprint?: string | null;
  /** Content-only fingerprint of the last verified version (allows clean rollback without re-review). */
  verifiedFingerprint?: string | null;
}

export type SourcePageFetchStatus =
  | "ok"
  | "blocked"
  | "login_wall"
  | "not_text"
  | "empty_shell"
  | "timeout"
  | "unreachable"
  | "bad_url"
  | "dns_failed"
  | "paid_limit_reached"
  | "known_unfetchable"
  | "offline";

export interface FetchedSourcePage {
  url: string;
  normalizedUrl: string;
  finalUrl: string | null;
  status: SourcePageFetchStatus;
  title: string | null;
  text: string | null;
  /**
   * Set when `text` is only the beginning of the page: how many characters follow, or null when that is
   * not known. Left out when `text` is all of it.
   */
  unreadChars?: number | null;
  detail: string | null;
  fetchedAt: string;
}

export type SourcePagesFetchOutcome =
  | {
      status: "ready";
      pages: ReadonlyMap<string, FetchedSourcePage>;
    }
  | {
      status: "fetching";
      retryAfterSeconds: number;
      fetchedUrls: string[];
      pendingUrls: string[];
      totalUrls: number;
    };

export type ReviewerUnreadableSourceReason =
  | "blocked"
  | "login_wall"
  | "empty_shell"
  | "not_text";

export interface PlaybookReviewUnreadableSourceInput {
  ref: string;
  reason: ReviewerUnreadableSourceReason;
  detail: string;
}

export interface PlaybookReviewSourcePage {
  ref: string;
  url: string | null;
  final_url: string | null;
  fetch_status: SourcePageFetchStatus;
  title: string | null;
  page: number;
  total_pages: number;
  total_chars: number;
  truncated: boolean;
  content: string | null;
  query_matches?: number;
  possible_unreadable_page?: boolean;
  detail: string | null;
}

export interface PlaybookReviewQuoteSummary {
  total: number;
  matched: number;
  not_found: number;
  from_image: number;
  source_unfetchable: number;
  bad_source_url: number;
}

export interface PlaybookReviewUnmatchedQuote {
  path: string;
  ref: string;
  url: string | null;
  text: string;
  reason: "not_found" | "bad_source_url";
  detail: string;
  closest?: ClosestPassage;
}

export interface PlaybookReviewUnverifiedQuote {
  path: string;
  ref: string;
  url: string | null;
  text: string;
  reason: "from_image" | "source_unfetchable";
  detail: string;
}

export interface PlaybookReviewUnmatchedEvidence {
  path: string;
  question: PlaybookReviewQuestionId;
  ref: string;
  url: string | null;
  text: string;
  reason: "not_found" | "bad_source_url" | "unknown_ref";
  detail: string;
  closest?: ClosestPassage;
}

export interface PlaybookReviewDraft {
  private_playbook_id: string;
  title: string;
  summary: string;
  applies_to?: PlaybookAppliesTo;
  base_version: number;
  version_label: string;
  content: Omit<PlaybookContent, "history" | "sources"> & {
    sources: Array<Omit<PlaybookSource, "note">>;
  };
}

export interface PlaybookReviewProjectBrief {
  project_id: string;
  name: string;
  my_domain: string | null;
  pitch: string | null;
}

export interface PlaybookReviewChecklist {
  method: string[];
  questions: Array<{
    question: PlaybookReviewQuestionId;
    prompt: string;
  }>;
}

/** The submit call with everything known already filled in, so reviewers answer in the right shape the first time. */
export interface PlaybookReviewSubmitTemplate {
  action: "submit";
  private_playbook_id: string;
  review_token: string;
  checks: Array<{ question: PlaybookReviewQuestionId; verdict: "ok | fixed"; note: "" }>;
}

export const PLAYBOOK_REVIEW_CHECKLIST: PlaybookReviewChecklist = {
  method: [
    "Before you open any source, read the draft once as q8 says. Then do q5 first: call read_source to read the full source page(s) whenever a source is truncated, and ALWAYS for official rules of platforms, card networks, or app stores. List every opposite result, caveat, eligibility requirement, time window, and exception from the source before comparing against the draft. Then cross-check each listed condition one by one against every actionable part of the draft, which means applicability (best_for, skip_if, conditions), every step, every example (emails, UI copy, code), and every formula or worked calculation: does that part actually satisfy the condition? Any place that violates a condition is a defect to fix, even if the rule is quoted elsewhere.",
    "Check every fact one-to-one against the verbatim quotes beside it, paying close attention to denominators, baselines, sample scope, who made the claim, and whether a claim is speculation. Whenever the draft states a formula or calculation, plug in concrete values for every case the draft covers (such as monthly vs. annual billing, or different plans and durations) and verify the result and units hold in every case.",
    "Fix only what would mislead a reader, cause wrong execution or leave a first-time reader stuck (q8); do not add optional polish or bloat, except that em dashes in English all come out (q8). Four things are to be filled in when the draft lacks them: a case's product, its site and when it happened, where the source says so, and basis. Edit in place: a fixed field ends up about as long as it was, so swap a weaker point for a more important one instead of adding to it. Only a condition missing from an official rule the playbook relies on, or a few words that explain a term, may make it longer. A condition counts as missing only when leaving it out would make a reader act wrongly. Put any other finding in that check's note in a few words: readers never see notes.",
    "Keep the writing rules while you edit. proof[].caveat holds one concrete fact that changes how a reader would use the tactic, such as another change the same week, and most cases have none. Never add a line that only says the evidence is thin (a few people's words, cause unproven, effect not published), and take out one you find: when a claim goes further than its source, reword the claim. Three or more pairs of numbers in one case go in comparison_table, and the case text names only the headline pair. A case without a result of this move goes without a metric, never Not measured. A step's caution is only an official rule the step has to follow, linked to its source, a trap the source names, or a mistake that causes real loss, and its numbers come from a platform rule or a quote in proof. Leave the origin of a source as it is unless it is plainly wrong: official_doc is a platform's own rules or docs, controlled_test a page that reports a test against a control group, observed_external something seen live or measured from outside, synthesis deduced from several sources, and a founder's post on their own app is an author_claim, never first_party_internal, which is the user's own unpublished data. Name sources in words, never by ref id (R1): readers never see those ids.",
    "To submit, copy submit_template, set each verdict to ok or fixed, and write one short sentence in each note; a fixed q1 to q5 also needs source_evidence [{ ref, text }] inside that same check, next to its note (for a basis or a skip_if you wrote, the passage it starts from). To change a case or a step, add patch.update_proof [{ index, only the changed fields }] (index counts from 0) or patch.update_steps [{ id, only the changed fields }]; never resend whole cases or steps for a small fix. Any other patch key is the field name with set_ in front, such as set_at_a_glance (it replaces best_for and skip_if, so send both) or set_comparison_table (knowledge_status has no prefix); send set_why_it_works together with set_why_it_works_quotes.",
    "For every item in unmatched_quotes: when closest.text is the passage the draft meant and it supports the claim, put that item's path in accept_closest and the server copies the exact page text; never type a mismatched quote again. Otherwise quote another passage, correct ref, or remove the claim.",
    "A case whose data_sources names site_research or official_report may state facts without a quote: they come from the report on that site, which readers can open. Check them against any excerpts provided alongside the task, leave alone what those do not cover, and never turn an excerpt into a quote.",
    "Quotes marked from_image are words readers see on the page but the page text lacks: in an image or a chart, or in a part that only shows up with scripts, such as a footnote that opens on a click. When an unmarked quote is not in the page text and your task gives those words as part of that page, keep it and set from_image to true on it (patch.update_proof, with every quote of that case in quotes).",
    "proof[].site is the website of exactly what subject names (a product, a company or a platform), and the page takes the logo next to the name from it. An app that has none goes without, even when the company that makes it has one: leave that out, or take it out (null). Right: example-billing.com for Example Billing, a company that is the case itself. Wrong: example-studio.com for Example Puzzle, a game that studio makes. The site hosting the article is not theirs unless they wrote it, such as a study on the site of the company that ran it. Add one that is missing when the source gives the address, in the text, as the link on the name or by being their own page, or when your task does. Otherwise leave it out: an address guessed from the name may be somebody else's.",
    "When a source is flagged possible_unreadable_page, inspect it with read_source: if the server only captured a bot check, login wall, or empty JS shell without article text, list it in unreadable_sources on submit as { ref, reason, detail }, with reason blocked, login_wall, empty_shell, or not_text, and check against any raw source excerpts provided alongside the task; never mark a page unreadable when it actually contains readable content or when any quote matched on it.",
    "When a source page could not be fetched, or its detail says the server read only the beginning, check what is missing against any raw source excerpts provided alongside the task; do not invent fixes without evidence, and say in the note what you could not read.",
  ],
  questions: [
    {
      question: "q1",
      prompt:
        "Does the source really say this without overstating it? Do steps add strategies or prerequisites the source never mentioned? Do the title or the summary reach further than the cases (without a case, than what the source argues for), such as a result from one kind of product told as if it held for every product? Does the summary name a company or a person? Leave that to basis and the cases. On a tactic, best_for and skip_if are a judgment, not evidence: which products the move suits, and which it does nothing for or works against. Write best_for when there is none. They may reach further than the cases, so never take a point out or weaken it because no source says it. Does either go against the source or a case, or tell a judgment as something a product did? Is there a kind of product for which the move plainly turns around, and skip_if does not say so? Add it, with what happens there. Take out a line that would fit any playbook or only turns best_for around, and add none where there is nobody to warn off (patch.set_at_a_glance). Do prerequisites tell a state readers can hold their own product against, such as Steady traffic from search every month? Turn a task, such as Do SEO first, into the state it is meant to bring about (patch.set_prerequisites).",
    },
    {
      question: "q2",
      prompt:
        "Who said it, and whose result is it (author, third party, specific site, or user segment)? Is each case's subject the name alone (for a report, a survey or a platform's own numbers, whoever published it), does its product match what the source says it is, in a few words such as ski tracking app, subscription, or billing service for subscription apps for whoever published a report, and is when the time it happened, not the day the article came out (for a report, the time its numbers cover), written as 2021, 2021-02 or, across years, 2021-2022? Add product, site and when where the draft leaves them out and the source says them. On a tactic, is an official rule listed as a case, such as a platform's policy, help page, review guideline or notice of a new feature, which tells others how? Nobody tried it there: move what it says into the step it governs (patch.update_steps), or into best_for or skip_if when it decides who can use the move, with a link on its name such as [the store's rules](R2), send the cases that are left in patch.set_proof, and set the status by those. Somebody who did the move stays a case, also when a company tells of its own product on its own pages, and so does what a platform counted on its own customers. On a claim_check a rule stays in proof. An idea has no cases and no time_to_results: where a case shows a real site doing it, it is more than an idea (q3 says how to set the status), and where it only tells what someone advises, say who in basis and send patch.set_proof []. Does each of objections name who says it, and say no more than their own words do? Does basis, the one short sentence readers see next to the status, tell who tried it, on what product, how it was measured and in which year, take three or more cases as a whole, call a platform's own numbers or a study what they are, and leave out how big the result was and how good the evidence is? Write it when the draft has none, and again when your fixes change what it tells (patch.set_basis).",
    },
    {
      question: "q3",
      prompt:
        "Did the source itself attribute cause and credit, or did the draft connect them? Were other changes made at the same time? On a tactic, which number in the entry did this move itself bring about? Set patch.knowledge_status by the answer, up as well as down: proven with such a number (a controlled test, published before-and-after numbers), has_cases with none but a real site doing it, idea with neither. Up: an entry saved as has_cases tells of a shop that split its traffic, and 14% of those who saw the yearly price first paid against 9% of the others, so it is proven, one shop or not. Down: an entry saved as proven rests on a game with 6,200 daily players, which is the whole game's number, so it is has_cases. A claim_check needs no number: it is proven when a test or an official rule settles the belief.",
    },
    {
      question: "q4",
      prompt:
        "For every percentage, number, or formula, what is it a percentage of, what is it compared against, and over what time window? Whenever the draft states a formula or calculation, substitute concrete values for every case the draft covers (such as monthly and annual billing, or different plans) and check whether the result and units still hold.",
    },
    {
      question: "q5",
      prompt:
        "Does the same source page contain opposite results or essential conditions left out of the draft? When covering official rules of platforms, card networks, or app stores, are all conditions and exceptions stated completely (such as price increases vs. decreases, all duration options, or monthly vs. annual billing)? Cross-check every condition listed from the source against every actionable part of the draft, which means applicability, every step, every example (emails, copy, code), and every formula or calculation, and confirm that none violates a condition. Can a builder still do this today, however old the source? When the platform, channel, tool, price or rule it rests on is gone, say what is gone in the note, with the verdict ok, and do not rewrite the move for it: what becomes of the entry is up to the user.",
    },
    {
      question: "q6",
      prompt:
        "Does the draft contradict itself across sections (or between earlier and newly updated parts)? Where it links to another entry from this article that you have read, does the link say what that one is to it: either_or (the other side of the same decision: a product can do only one of the two), alternative (another way to do the same job, and a product can do both), prerequisite (this one cannot be done, or does not work, without it, and its own prerequisites say what it needs from there), or next_step (the other side of that)? Add it where one fits, and not because one came earlier (patch.append_related with the linked id, its relation and why; add no new links). Readers see that why: write it for them, never as a note such as Sibling tactic from the same article. On an either_or it says which products should pick that one, on an alternative how that way differs and when it is the better pick, on the others what the one needs from the other.",
    },
    {
      question: "q7",
      prompt:
        "Do step examples invent anything for a real website or the user's product? An example in a step uses a made-up product. Do code examples match what the step describes?",
    },
    {
      question: "q8",
      prompt:
        "Where would someone who never saw the source, and may not work in this field, have to stop or take the draft the wrong way? Read it that way before you open a source, from the title to the why of a link that has a relation, and read your own fixes that way before you submit: once you know the source, you no longer notice. Look for a word the entry depends on that nothing explains (an abbreviation, an in-house name, a figure of speech, a little-known product or person), a line with two readings (above all one that tells a result), one thing under two names, a step that leaves open what to do, a note between editors. Each is an error to fix: say it in plain words, in as few as it takes, from the source or common knowledge. Wrong: Start dunning within a day. Sign-ups rose 3% to 5%. Right: Start dunning (reminders to customers whose card payment failed) within a day. Sign-ups rose from 3% to 5% of visitors. Numbers, conditions, qualifiers (about, some, in one test) and who said it stay as they are. Bring in no action, time or reason that the source does not give, explain no word that every builder knows (SEO, API), and leave alone what reads clearly, even where you would put it better. Are there mistranslations or inverted meanings? In an entry written in English, take every em dash (—) out of its own words: put a comma, a colon, parentheses, or two sentences instead, whichever keeps the meaning. A hyphen or a short dash there is no better. Words that are not the entry's own stay as they are: quotes, the title and author of a source, names, copy a case really used. So do ranges such as 2025–2026 or $4.99–$7.99, and a lone dash in a table cell that has nothing to show. The why of a link goes in patch.append_related, with the linked id. When the reply to submit still names a dash you missed (EM_DASHES), inspect again and take it out.",
    },
    {
      question: "q9",
      prompt:
        "Did the user's own product, numbers, domain, or plans leak into the general playbook body? If so, move them into my_notes.",
    },
  ],
};

/** Normalizes an HTTP(S) URL for fetch deduplication and page map lookup (strips `#fragment`). */
export function normalizeSourceFetchUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return trimmed;
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/** Collects unique normalized HTTP(S) URLs referenced by `sources`. */
export function collectFetchableSourceUrls(sources: readonly PlaybookSource[] | undefined): string[] {
  if (!Array.isArray(sources)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const src of sources) {
    if (typeof src.url !== "string" || !src.url.trim()) continue;
    const trimmed = src.url.trim();
    const norm = normalizeSourceFetchUrl(trimmed);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(trimmed);
  }
  return out;
}

/**
 * A playbook that says its result is proven is checked against its sources as soon as it is saved. The others
 * stay as saved: whoever publishes one has it checked first.
 */
export function saveRequiresPlaybookVerification(knowledgeStatus: PlaybookKnowledgeStatus): boolean {
  return knowledgeStatus === "proven";
}

const METADATA_ONLY_PATCH_KEYS: ReadonlySet<string> = new Set([
  "knowledge_status",
  "set_tags",
  "set_conditions",
  "set_superseded",
  "set_related",
  "append_related",
  "set_upstream",
  "set_official_relations",
  "mark_official_checked",
]);

export interface PlaybookVerificationTriggerInput {
  action: "evolve" | "fork" | "rollback" | "archive";
  evolutionAction?: EvolveAction;
  previousStatus?: PlaybookKnowledgeStatus;
  resultingStatus: PlaybookKnowledgeStatus;
  resultingArchived?: boolean;
  titleChanged?: boolean;
  summaryChanged?: boolean;
  patch?: PlaybookEvolutionPatch;
}

/** Whether an edit changed text that a check reads against the sources, and not only tags, status or links. */
export function evolveChangesCheckedText(
  input: Pick<PlaybookVerificationTriggerInput, "evolutionAction" | "titleChanged" | "summaryChanged" | "patch">,
): boolean {
  if (input.evolutionAction === "CHECK") return false;
  if (input.titleChanged || input.summaryChanged) return true;
  return Object.entries(input.patch ?? {}).some(
    ([key, value]) => value !== undefined && !METADATA_ONLY_PATCH_KEYS.has(key),
  );
}

/**
 * Decides whether an `update_my_playbook` call requires post-save verification:
 * - Archive, rollback, CHECK, and edits that change no checked text skip it, and so does any entry whose
 *   status needs no check.
 * - Forks, changed text, and an entry that moves up to a status that needs a check require it.
 */
export function evolveRequiresPlaybookVerification(input: PlaybookVerificationTriggerInput): boolean {
  if (input.action === "archive" || input.action === "rollback") return false;
  if (input.resultingArchived || !saveRequiresPlaybookVerification(input.resultingStatus)) return false;
  if (input.action === "fork") return true;
  if (input.evolutionAction === "CHECK") return false;
  if (input.previousStatus && !saveRequiresPlaybookVerification(input.previousStatus)) return true;
  return evolveChangesCheckedText(input);
}

/**
 * True when a private playbook's `url` must be withheld until verified or nudge cap is reached.
 * An entry whose status needs a check and that has no verification record yet counts as unverified.
 */
export function shouldWithholdPrivatePlaybookUrl(
  state: PlaybookVerificationStateRecord | null | undefined,
  knowledgeStatus: PlaybookKnowledgeStatus,
  archived: boolean,
): boolean {
  if (archived || !saveRequiresPlaybookVerification(knowledgeStatus)) return false;
  if (!state) return true;
  return state.status === "unverified" && state.nudgeCount < PLAYBOOK_VERIFICATION_MAX_NUDGES;
}

/**
 * True when reading an unverified playbook should consume one catch-up nudge.
 * Enforces both a post-save grace period and an inter-nudge cooldown so repeated reads in a tight
 * loop cannot burn through nudges to unlock the link.
 */
export function shouldIncrementReadNudge(
  state: PlaybookVerificationStateRecord,
  nowMs: number,
): boolean {
  if (state.status !== "unverified" || state.nudgeCount >= PLAYBOOK_VERIFICATION_MAX_NUDGES) {
    return false;
  }
  const updatedMs = Date.parse(state.updatedAt);
  if (Number.isFinite(updatedMs) && nowMs - updatedMs < PLAYBOOK_VERIFICATION_NEW_READ_GRACE_MS) {
    return false;
  }
  if (state.lastNudgedAt) {
    const lastMs = Date.parse(state.lastNudgedAt);
    if (Number.isFinite(lastMs) && nowMs - lastMs < PLAYBOOK_VERIFICATION_READ_NUDGE_COOLDOWN_MS) {
      return false;
    }
  }
  return true;
}

/**
 * True when an unverified playbook is stale enough to be surfaced during a later save/update of
 * another playbook (10-minute grace protects sibling entries saved together from one article).
 */
export function isEligibleForSaveCatchupNudge(
  state: PlaybookVerificationStateRecord,
  nowMs: number,
  excludePrivatePlaybookId?: string,
): boolean {
  if (excludePrivatePlaybookId && state.privatePlaybookId === excludePrivatePlaybookId) {
    return false;
  }
  if (state.status !== "unverified" || state.nudgeCount >= PLAYBOOK_VERIFICATION_MAX_NUDGES) {
    return false;
  }
  const updatedMs = Date.parse(state.updatedAt);
  if (Number.isFinite(updatedMs) && nowMs - updatedMs < PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS) {
    return false;
  }
  if (state.lastNudgedAt) {
    const lastMs = Date.parse(state.lastNudgedAt);
    if (Number.isFinite(lastMs) && nowMs - lastMs < PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS) {
      return false;
    }
  }
  return true;
}

/**
 * Strips private-only metadata (`sources[].note`, `history`, `revisions`, `custom_tags`,
 * `my_notes`, `url`, `archive_note`, `merged_into_playbook_id`, `import_key`, `location`) before
 * passing a draft to the reviewer.
 */
export function sanitizePlaybookForReview(detail: StoredPrivatePlaybookDetail): PlaybookReviewDraft {
  const cloned = JSON.parse(
    JSON.stringify(ensurePlaybookStepIds(detail.content)),
  ) as PlaybookContent;
  const { history: _droppedHistory, sources, ...restContent } = cloned;
  const sanitizedSources = (sources ?? []).map((src) => {
    const { note: _droppedNote, ...restSource } = src;
    return restSource;
  });
  const hasAppliesTo =
    detail.appliesTo &&
    ((Array.isArray(detail.appliesTo.markets) && detail.appliesTo.markets.length > 0) ||
      (Array.isArray(detail.appliesTo.languages) && detail.appliesTo.languages.length > 0));
  return {
    private_playbook_id: detail.privatePlaybookId,
    title: detail.title,
    summary: detail.summary,
    ...(hasAppliesTo ? { applies_to: detail.appliesTo } : {}),
    base_version: detail.baseVersion,
    version_label: detail.versionLabel,
    content: {
      ...restContent,
      sources: sanitizedSources,
    },
  };
}

/** Exposes only minimal non-archived project briefs (`project_id`, `name`, `my_domain`, `pitch`) for q9. */
export function sanitizeProjectsForReview(
  projects: readonly StoredProject[],
): PlaybookReviewProjectBrief[] {
  return projects
    .filter((project) => project.status !== "archived")
    .map((project) => ({
      project_id: project.id,
      name: project.name,
      my_domain: project.myDomain ?? null,
      pitch: project.pitch ?? null,
    }));
}

export interface CollectedPlaybookQuote {
  path: string;
  quote: PlaybookQuote;
}

/** Collects every verbatim quote in a playbook together with its exact JSON path. */
export function collectPlaybookQuotes(content: PlaybookContent): CollectedPlaybookQuote[] {
  const out: CollectedPlaybookQuote[] = [];
  if (Array.isArray(content.why_it_works_quotes)) {
    content.why_it_works_quotes.forEach((quote, idx) => {
      out.push({ path: `content.why_it_works_quotes[${idx}]`, quote });
    });
  }
  if (Array.isArray(content.proof)) {
    content.proof.forEach((item, i) => {
      if (!Array.isArray(item.quotes)) return;
      item.quotes.forEach((quote, j) => {
        out.push({ path: `content.proof[${i}].quotes[${j}]`, quote });
      });
    });
  }
  if (content.comparison_table && Array.isArray(content.comparison_table.quotes)) {
    content.comparison_table.quotes.forEach((quote, idx) => {
      out.push({ path: `content.comparison_table.quotes[${idx}]`, quote });
    });
  }
  if (Array.isArray(content.objections)) {
    content.objections.forEach((objection, i) => {
      if (!Array.isArray(objection.quotes)) return;
      objection.quotes.forEach((quote, j) => {
        out.push({ path: `content.objections[${i}].quotes[${j}]`, quote });
      });
    });
  }
  return out;
}

function getPreparedPage(cache: Map<string, QuotablePage>, normUrl: string, text: string): QuotablePage {
  const existing = cache.get(normUrl);
  if (existing) return existing;
  const page = quotablePage(text);
  cache.set(normUrl, page);
  return page;
}

/** How much of a source the server read, when that is only its beginning; null when it read all of it. */
function partRead(page: FetchedSourcePage): string | null {
  if (page.unreadChars === undefined || !page.text) return null;
  const read = page.text.length;
  const all = page.unreadChars === null ? "" : ` of the ${read + page.unreadChars}`;
  return `the first ${read}${all} characters of this source`;
}

/** What a reviewer is told about a source of which the server read only the beginning; null for any other. */
function unreadNote(page: FetchedSourcePage): string | null {
  const part = partRead(page);
  return part && `The server read only ${part}: no page or query here reaches the rest.`;
}

/** The sentences there are, one after the other; null when there are none. */
const sentences = (...parts: Array<string | null>): string | null => parts.filter(Boolean).join(" ") || null;

/** What to tell the reviewer about a quote whose words are not on the page it cites. */
function notFound(
  prepared: QuotablePage,
  page: FetchedSourcePage,
  ref: string,
  text: string,
): { detail: string; closest?: ClosestPassage } {
  const closest = closestPassage(prepared, text);
  const part = partRead(page);
  if (!closest) {
    const searched = part ? `in what the server read for ${ref}: ${part}` : `on the page the server read for ${ref}`;
    const elsewhere = part ? "the rest, or from a part the server cannot read" : "a part of that page the server cannot read";
    return {
      detail: `Nothing like this is ${searched}. If your task gives these words from ${elsewhere} (an image, or a part that only shows up with scripts, such as a footnote), keep them and set from_image to true. Otherwise quote a passage that is on that page, point ref to the source that has it, or remove the claim. If the page read is only a login wall, bot check, or empty shell, list ${ref} in unreadable_sources.`,
    };
  }
  const unread = part ? ` The server read only ${part}, so the words you sent may stand in the rest.` : "";
  return {
    detail: `Not word for word on the page: ${closest.differences.join("; ")}.${unread} If closest.text is the passage you meant and it supports the claim, add this path to accept_closest and the server copies the exact text; do not type it again. If the words you sent stand in a part of that page the server cannot read and your task gives them from there, keep them and set from_image to true. Otherwise quote another passage or remove the claim.`,
    closest,
  };
}

export interface QuoteVerificationReport {
  quote_summary: PlaybookReviewQuoteSummary;
  unmatched_quotes: PlaybookReviewUnmatchedQuote[];
  unverified_quotes: PlaybookReviewUnverifiedQuote[];
  matchedOffsetsByUrl: Map<string, number[]>;
  /** Quotes with the page's words but other punctuation or spacing, and the page's own wording. */
  wordings: ReadonlyMap<string, string>;
  /** Normalized URLs of fetched `ok` pages where at least one non-image quote matched verbatim. */
  matchedUrls: Set<string>;
  /** Normalized URLs of fetched `ok` pages that had >= 1 non-image quote and 0 matched verbatim. */
  zeroMatchUrls: Set<string>;
  sourceState: PlaybookSourceVerificationState;
  hasFetchedSourcePage: boolean;
}

/** Verifies every quote in `content` against the fetched source pages keyed by normalized URL. */
export function verifyPlaybookQuotesAgainstPages(
  content: PlaybookContent,
  pagesByNormalizedUrl: ReadonlyMap<string, FetchedSourcePage>,
): QuoteVerificationReport {
  const sourceByRef = new Map<string, PlaybookSource>();
  for (const src of content.sources ?? []) {
    if (typeof src.ref === "string" && src.ref.trim()) {
      sourceByRef.set(src.ref.trim(), src);
    }
  }

  let sourcesWithUrl = 0;
  let fetchedOkCount = 0;
  for (const src of content.sources ?? []) {
    if (typeof src.url !== "string" || !src.url.trim()) continue;
    sourcesWithUrl += 1;
    const normUrl = normalizeSourceFetchUrl(src.url);
    const page = pagesByNormalizedUrl.get(normUrl);
    if (page && page.status === "ok" && typeof page.text === "string" && page.text.length > 0) {
      fetchedOkCount += 1;
    }
  }
  const hasFetchedSourcePage = fetchedOkCount > 0;
  const sourceState: PlaybookSourceVerificationState =
    sourcesWithUrl === 0 || fetchedOkCount === 0
      ? "no_fetchable_sources"
      : fetchedOkCount === sourcesWithUrl
        ? "all_fetched"
        : "partial_unfetchable";

  const collected = collectPlaybookQuotes(content);
  const summary: PlaybookReviewQuoteSummary = {
    total: collected.length,
    matched: 0,
    not_found: 0,
    from_image: 0,
    source_unfetchable: 0,
    bad_source_url: 0,
  };
  const unmatched_quotes: PlaybookReviewUnmatchedQuote[] = [];
  const unverified_quotes: PlaybookReviewUnverifiedQuote[] = [];
  const wordings = new Map<string, string>();
  const matchedOffsetsByUrl = new Map<string, number[]>();
  const matchedCountByUrl = new Map<string, number>();
  const unmatchedCountByUrl = new Map<string, number>();
  const preparedCache = new Map<string, QuotablePage>();

  for (const { path, quote } of collected) {
    const ref = String(quote.ref ?? "").trim();
    const text = String(quote.text ?? "");
    const src = sourceByRef.get(ref);
    const url = typeof src?.url === "string" && src.url.trim() ? src.url.trim() : null;

    if (quote.from_image === true) {
      summary.from_image += 1;
      unverified_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "from_image",
        detail: "Quote is marked from_image and is not checked against plain page text.",
      });
      continue;
    }

    if (!src) {
      summary.not_found += 1;
      unmatched_quotes.push({
        path,
        ref,
        url: null,
        text,
        reason: "not_found",
        detail: `Source ref "${ref}" is not listed in content.sources.`,
      });
      continue;
    }

    if (!url) {
      summary.source_unfetchable += 1;
      unverified_quotes.push({
        path,
        ref,
        url: null,
        text,
        reason: "source_unfetchable",
        detail: "Source has no public URL (offline or user-pasted text).",
      });
      continue;
    }

    const normUrl = normalizeSourceFetchUrl(url);
    const page = pagesByNormalizedUrl.get(normUrl);
    if (!page) {
      summary.source_unfetchable += 1;
      unverified_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "source_unfetchable",
        detail: "Source page was not fetched.",
      });
      continue;
    }

    if (page.status === "bad_url") {
      summary.bad_source_url += 1;
      unmatched_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "bad_source_url",
        detail: page.detail ?? "Source URL is invalid or points to a private/local address.",
      });
      continue;
    }

    if (page.status !== "ok" || !page.text) {
      summary.source_unfetchable += 1;
      unverified_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "source_unfetchable",
        detail: page.detail ?? `Source page could not be read (${page.status}).`,
      });
      continue;
    }

    const prepared = getPreparedPage(preparedCache, normUrl, page.text);
    const matched = locateQuote(prepared, text);
    if (matched) {
      if (matched.kind === "same_words") wordings.set(path, matched.text);
      summary.matched += 1;
      matchedCountByUrl.set(normUrl, (matchedCountByUrl.get(normUrl) ?? 0) + 1);
      const list = matchedOffsetsByUrl.get(normUrl) ?? [];
      list.push(matched.start);
      matchedOffsetsByUrl.set(normUrl, list);
    } else {
      summary.not_found += 1;
      unmatchedCountByUrl.set(normUrl, (unmatchedCountByUrl.get(normUrl) ?? 0) + 1);
      unmatched_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "not_found",
        ...notFound(prepared, page, ref, text),
      });
    }
  }

  const matchedUrls = new Set<string>();
  const zeroMatchUrls = new Set<string>();
  for (const [normUrl, count] of matchedCountByUrl) {
    if (count > 0) matchedUrls.add(normUrl);
  }
  for (const [normUrl, unmatchedCount] of unmatchedCountByUrl) {
    if (unmatchedCount > 0 && !matchedUrls.has(normUrl)) {
      zeroMatchUrls.add(normUrl);
    }
  }

  return {
    quote_summary: summary,
    unmatched_quotes,
    unverified_quotes,
    wordings,
    matchedOffsetsByUrl,
    matchedUrls,
    zeroMatchUrls,
    sourceState,
    hasFetchedSourcePage,
  };
}

export interface SettledPlaybookQuotes {
  content: PlaybookContent;
  quoteReport: QuoteVerificationReport;
  /** Quote paths whose closest passage the reviewer accepted. */
  accepted: string[];
  /** Whether any quote text in `content` was replaced with the page's wording. */
  changed: boolean;
}

/**
 * Copies the page's own wording into quotes that differ from it only in punctuation or spacing,
 * and into quotes whose closest passage the reviewer accepted.
 */
export function settlePlaybookQuotes(
  content: PlaybookContent,
  pagesByNormalizedUrl: ReadonlyMap<string, FetchedSourcePage>,
  report: QuoteVerificationReport,
  acceptClosest: ReadonlySet<string>,
): SettledPlaybookQuotes {
  const wordings = new Map(report.wordings);
  const accepted: string[] = [];
  for (const miss of report.unmatched_quotes) {
    if (!miss.closest || !acceptClosest.has(miss.path)) continue;
    wordings.set(miss.path, miss.closest.text);
    accepted.push(miss.path);
  }
  if (wordings.size === 0) return { content, quoteReport: report, accepted, changed: false };
  const next = structuredClone(content);
  for (const { path, quote } of collectPlaybookQuotes(next)) {
    const text = wordings.get(path);
    if (text !== undefined) quote.text = text;
  }
  return {
    content: next,
    quoteReport: verifyPlaybookQuotesAgainstPages(next, pagesByNormalizedUrl),
    accepted,
    changed: true,
  };
}

/** Reads the `accept_closest` argument: paths copied from unmatched quotes or evidence. */
export function parseAcceptClosest(raw: unknown): ReadonlySet<string> {
  if (!Array.isArray(raw)) return new Set();
  return new Set(raw.filter((path) => typeof path === "string").map((path) => path.trim()));
}

const ALLOWED_REVIEWER_UNREADABLE_REASONS: ReadonlySet<string> = new Set([
  "blocked",
  "login_wall",
  "empty_shell",
  "not_text",
]);

export interface ApplyReviewerUnreadableSourcesResult {
  issues: PlaybookValidationIssue[];
  effectivePages: ReadonlyMap<string, FetchedSourcePage>;
  quoteReport: QuoteVerificationReport;
}

/**
 * Validates reviewer-declared `unreadable_sources` on `submit`.
 * Allowed ONLY when the cited fetched page had ZERO verbatim quote matches (`!matchedUrls.has(normUrl)`).
 * When accepted, reclassifies that page as unfetchable for this verification pass so its quotes
 * are recorded as unverified (`source_unfetchable`) instead of blocking link release.
 */
export function applyReviewerUnreadableSources(
  content: PlaybookContent,
  pagesByNormalizedUrl: ReadonlyMap<string, FetchedSourcePage>,
  baseReport: QuoteVerificationReport,
  rawUnreadableSources: unknown,
): ApplyReviewerUnreadableSourcesResult {
  if (rawUnreadableSources === undefined) {
    return { issues: [], effectivePages: pagesByNormalizedUrl, quoteReport: baseReport };
  }
  const issues: PlaybookValidationIssue[] = [];
  if (!Array.isArray(rawUnreadableSources)) {
    issues.push({
      severity: "error",
      code: "INVALID_UNREADABLE_SOURCES",
      path: "unreadable_sources",
      message: "unreadable_sources must be an array of { ref, reason, detail }.",
    });
    return { issues, effectivePages: pagesByNormalizedUrl, quoteReport: baseReport };
  }
  if (rawUnreadableSources.length === 0) {
    return { issues: [], effectivePages: pagesByNormalizedUrl, quoteReport: baseReport };
  }

  const sourceByRef = new Map<string, PlaybookSource>();
  for (const src of content.sources ?? []) {
    if (typeof src.ref === "string" && src.ref.trim()) {
      sourceByRef.set(src.ref.trim(), src);
    }
  }

  const effectivePages = new Map<string, FetchedSourcePage>(pagesByNormalizedUrl);
  const seenRefs = new Set<string>();

  for (let i = 0; i < rawUnreadableSources.length; i += 1) {
    const raw = rawUnreadableSources[i];
    const path = `unreadable_sources[${i}]`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path,
        message: "Each unreadable_sources entry must be an object with ref, reason, and detail.",
      });
      continue;
    }
    const obj = raw as Record<string, unknown>;
    const ref = typeof obj.ref === "string" ? obj.ref.trim() : "";
    const reason = typeof obj.reason === "string" ? obj.reason.trim() : "";
    const detail = typeof obj.detail === "string" ? obj.detail.trim() : "";

    if (!ref) {
      issues.push({
        severity: "error",
        code: "INVALID_UNREADABLE_SOURCES",
        path: `${path}.ref`,
        message: "ref is required.",
      });
      continue;
    }
    if (seenRefs.has(ref)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_UNREADABLE_SOURCE",
        path: `${path}.ref`,
        message: `Duplicate unreadable_sources entry for "${ref}".`,
      });
      continue;
    }
    seenRefs.add(ref);

    if (!ALLOWED_REVIEWER_UNREADABLE_REASONS.has(reason)) {
      issues.push({
        severity: "error",
        code: "INVALID_UNREADABLE_SOURCES",
        path: `${path}.reason`,
        message: 'reason must be one of "blocked", "login_wall", "empty_shell", or "not_text".',
      });
      continue;
    }
    if (!detail) {
      issues.push({
        severity: "error",
        code: "INVALID_UNREADABLE_SOURCES",
        path: `${path}.detail`,
        message: "detail must say what the fetched text actually contained.",
      });
      continue;
    }

    const src = sourceByRef.get(ref);
    if (!src) {
      issues.push({
        severity: "error",
        code: "UNKNOWN_SOURCE_REF",
        path: `${path}.ref`,
        message: `Source ref "${ref}" is not listed in content.sources.`,
      });
      continue;
    }
    const url = typeof src.url === "string" && src.url.trim() ? src.url.trim() : null;
    if (!url) continue;
    const normUrl = normalizeSourceFetchUrl(url);
    const page = effectivePages.get(normUrl);
    if (!page || page.status !== "ok") continue;

    if (baseReport.matchedUrls.has(normUrl)) {
      issues.push({
        severity: "error",
        code: "SOURCE_HAS_MATCHED_QUOTES",
        path: `${path}.ref`,
        message: `Cannot mark source "${ref}" as unreadable because at least one quote matched verbatim on this page; fix the unmatched quotes instead.`,
      });
      continue;
    }

    effectivePages.set(normUrl, {
      ...page,
      status: reason as ReviewerUnreadableSourceReason,
      detail,
    });
  }

  if (issues.length > 0) {
    return { issues, effectivePages: pagesByNormalizedUrl, quoteReport: baseReport };
  }

  return {
    issues: [],
    effectivePages,
    quoteReport: verifyPlaybookQuotesAgainstPages(content, effectivePages),
  };
}

interface TextParagraph {
  index: number;
  start: number;
  end: number;
  text: string;
}

function splitParagraphsWithOffsets(text: string): TextParagraph[] {
  const out: TextParagraph[] = [];
  const len = text.length;
  let pos = 0;
  let index = 0;
  while (pos < len) {
    while (pos < len && (text[pos] === "\n" || text[pos] === "\r")) pos += 1;
    if (pos >= len) break;
    const start = pos;
    let sep = text.indexOf("\n\n", start);
    if (sep < 0) sep = len;
    const slice = text.slice(start, sep).trim();
    if (slice) {
      out.push({ index, start, end: sep, text: slice });
      index += 1;
    }
    pos = sep + 2;
  }
  return out;
}

function splitIntoSequentialChunks(
  text: string,
  pageSize: number,
  maxJsonChars = MAX_SOURCE_PAGE_JSON_CHARS,
): string[] {
  const size = Math.max(1000, pageSize);
  const jsonCap = Math.max(1200, maxJsonChars);
  if (text.length <= size && JSON.stringify(text).length <= jsonCap) return [text];

  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    let end = Math.min(text.length, cursor + size);
    const shrinkToJsonCap = (hi: number): number => {
      let curEnd = hi;
      while (curEnd > cursor + 200 && JSON.stringify(text.slice(cursor, curEnd)).length > jsonCap) {
        const overflow = JSON.stringify(text.slice(cursor, curEnd)).length - jsonCap;
        curEnd = Math.max(cursor + 200, curEnd - Math.max(200, Math.ceil(overflow * 0.85)));
      }
      return curEnd;
    };
    end = shrinkToJsonCap(end);

    if (end < text.length) {
      // Prefer paragraph break, then newline, then whitespace, inside the second half of the chunk.
      const minBreak = cursor + Math.floor((end - cursor) * 0.5);
      const paraBreak = text.lastIndexOf("\n\n", end);
      if (paraBreak >= minBreak) {
        end = paraBreak;
      } else {
        const lineBreak = text.lastIndexOf("\n", end);
        if (lineBreak >= minBreak) {
          end = lineBreak;
        } else {
          const spaceBreak = text.lastIndexOf(" ", end);
          if (spaceBreak >= minBreak) {
            end = spaceBreak;
          }
        }
      }
      // Never split a UTF-16 surrogate pair.
      if (end > cursor && end < text.length) {
        const prev = text.charCodeAt(end - 1);
        if (prev >= 0xd800 && prev <= 0xdbff) end -= 1;
      }
    }
    const piece = text.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    cursor = end;
    while (cursor < text.length && (text[cursor] === "\n" || text[cursor] === "\r" || text[cursor] === " ")) {
      cursor += 1;
    }
  }
  return chunks.length ? chunks : [text];
}

/** Language-agnostic check for paragraphs containing numbers/figures (no keyword wordlist). */
const NUMERIC_PARAGRAPH_RE = /\d/;

function clipCenteredExcerpt(paragraph: TextParagraph, focusOffset: number | null, maxChars: number): string {
  if (maxChars <= 40) return "";
  if (paragraph.text.length <= maxChars) return paragraph.text;
  if (focusOffset === null) {
    return `${clip(paragraph.text, Math.max(10, maxChars - 16)).trimEnd()} [... clipped]`;
  }
  const rel = Math.max(0, Math.min(paragraph.text.length, focusOffset - paragraph.start));
  const half = Math.floor((maxChars - 32) / 2);
  const start = Math.max(0, rel - half);
  const end = Math.min(paragraph.text.length, start + (maxChars - 32));
  const prefix = start > 0 ? "[...] " : "";
  const suffix = end < paragraph.text.length ? " [...]" : "";
  return `${prefix}${storable(paragraph.text.slice(start, end)).trim()}${suffix}`;
}

function buildSmartDigest(
  ref: string,
  fullText: string,
  budgetChars: number,
  totalPages: number,
  matchedOffsets: readonly number[],
  matchedOnly = false,
): string | null {
  if (budgetChars < 180) return null;
  const paragraphs = splitParagraphsWithOffsets(fullText);
  if (paragraphs.length === 0) return clip(fullText, budgetChars);

  const selected = new Map<number, string>();
  let usedChars = 0;
  const maxSingleParagraph = Math.min(2000, Math.max(240, Math.floor(budgetChars * 0.45)));

  const tryAdd = (idx: number, focusOffset: number | null = null): boolean => {
    if (idx < 0 || idx >= paragraphs.length) return false;
    if (selected.has(idx)) return true;
    const p = paragraphs[idx]!;
    const excerpt = clipCenteredExcerpt(p, focusOffset, maxSingleParagraph);
    if (!excerpt) return false;
    const needed = excerpt.length + 12;
    if (usedChars + needed > budgetChars - 140 && selected.size > 0) return false;
    if (usedChars + needed > budgetChars) return false;
    selected.set(idx, excerpt);
    usedChars += needed;
    return true;
  };

  // Priority 1: +/- 2 paragraphs around every matched quote offset.
  for (const offset of matchedOffsets) {
    const hit = paragraphs.find((p) => offset >= p.start && offset <= p.end);
    if (!hit) continue;
    tryAdd(hit.index, offset);
    for (const delta of [-1, 1, -2, 2]) {
      tryAdd(hit.index + delta);
    }
  }

  if (!matchedOnly) {
    // Priority 2: opening and closing paragraphs.
    tryAdd(0);
    tryAdd(1);
    tryAdd(paragraphs.length - 1);
    tryAdd(paragraphs.length - 2);

    // Priority 3: language-agnostic numeric paragraphs (no keyword wordlist).
    for (const p of paragraphs) {
      if (selected.has(p.index)) continue;
      if (NUMERIC_PARAGRAPH_RE.test(p.text)) {
        if (!tryAdd(p.index)) break;
      }
    }

    // Priority 4: remaining early paragraphs if budget remains.
    for (const p of paragraphs) {
      if (selected.has(p.index)) continue;
      if (!tryAdd(p.index)) break;
    }
  }

  if (selected.size === 0) return null;

  const ordered = [...selected.keys()].sort((a, b) => a - b);
  const parts: string[] = [];
  let prevIdx = -1;
  for (const idx of ordered) {
    if (prevIdx >= 0 && idx > prevIdx + 1) {
      parts.push(`[... ${idx - prevIdx - 1} paragraph(s) omitted ...]`);
    }
    parts.push(selected.get(idx)!);
    prevIdx = idx;
  }
  const joined = parts.join("\n\n");
  if (joined.length <= budgetChars) return joined;
  return `${clip(joined, Math.max(60, budgetChars - 16)).trimEnd()} [... clipped]`;
}

export interface PaginateSourcePageOptions {
  page?: number;
  query?: string;
  pageSize?: number;
  matchedOffsets?: readonly number[];
  /** `"sequential"` (default for `read_source`) walks full text in ~30k chunks; `"digest"` builds a summary. */
  mode?: "sequential" | "digest";
  possibleUnreadablePage?: boolean;
}

/**
 * Formats a source page for `verify_my_playbook` (`read_source`):
 * - Pages `<= pageSize` (default ~30,000 chars) return full text on page 1 (`total_pages: 1`, `truncated: false`).
 * - Longer pages walk full text sequentially across `page 1..total_pages` (~30,000 chars/page),
 *   strictly bounded so every response stays well under 40,000 characters. A page past the last one has
 *   no content, and `detail` says so.
 * - Optional `query` returns matching paragraphs with +/-1 neighboring paragraph.
 * - When the server read only the beginning of a source, every reply says how much that was.
 */
export function paginateSourcePage(
  source: PlaybookSource,
  fetchedPage: FetchedSourcePage | undefined,
  options: PaginateSourcePageOptions = {},
): PlaybookReviewSourcePage {
  const url = typeof source.url === "string" && source.url.trim() ? source.url.trim() : null;
  if (!url) {
    return {
      ref: source.ref,
      url: null,
      final_url: null,
      fetch_status: "offline",
      title: source.title || null,
      page: 1,
      total_pages: 0,
      total_chars: 0,
      truncated: false,
      content: null,
      detail: "Source has no public URL (offline or user-provided text).",
    };
  }
  if (!fetchedPage || fetchedPage.status !== "ok" || !fetchedPage.text) {
    return {
      ref: source.ref,
      url,
      final_url: fetchedPage?.finalUrl ?? null,
      fetch_status: fetchedPage?.status ?? "unreachable",
      title: fetchedPage?.title ?? null,
      page: 1,
      total_pages: 0,
      total_chars: 0,
      truncated: false,
      content: null,
      detail: fetchedPage?.detail ?? "Source page could not be fetched.",
    };
  }

  const fullText = fetchedPage.text;
  const totalChars = fullText.length;
  const pageSize = Math.max(1000, options.pageSize ?? DEFAULT_SOURCE_PAGE_CHARS);
  const requestedPage = Math.max(1, options.page ?? 1);
  const rawQuery = typeof options.query === "string" ? options.query.trim() : "";
  const possibleUnreadable = options.possibleUnreadablePage === true;
  const note = unreadNote(fetchedPage);

  /** The answer to a page number past the last page there is. */
  const noSuchPage = (totalPages: number, why: string): PlaybookReviewSourcePage => ({
    ref: source.ref,
    url,
    final_url: fetchedPage.finalUrl,
    fetch_status: "ok",
    title: fetchedPage.title,
    page: requestedPage,
    total_pages: totalPages,
    total_chars: totalChars,
    truncated: true,
    content: null,
    ...(possibleUnreadable ? { possible_unreadable_page: true } : {}),
    detail: sentences(`There is no page ${requestedPage}: ${why}.`, note),
  });

  if (rawQuery) {
    const part = partRead(fetchedPage);
    const searched = (left: string): string | null =>
      part && `Only ${part} were searched: ${left} in the rest, which the server did not read.`;
    const paragraphs = splitParagraphsWithOffsets(fullText);
    const lowerQuery = rawQuery.toLowerCase();
    const tokens = lowerQuery
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    const hitIndices: number[] = [];
    for (const p of paragraphs) {
      const lower = p.text.toLowerCase();
      if (lower.includes(lowerQuery) || (tokens.length > 1 && tokens.every((tok) => lower.includes(tok)))) {
        hitIndices.push(p.index);
      }
    }
    if (hitIndices.length === 0) {
      return {
        ref: source.ref,
        url,
        final_url: fetchedPage.finalUrl,
        fetch_status: "ok",
        title: fetchedPage.title,
        page: 1,
        total_pages: 0,
        total_chars: totalChars,
        truncated: part !== null,
        content: "",
        query_matches: 0,
        ...(possibleUnreadable ? { possible_unreadable_page: true } : {}),
        detail: sentences(`No paragraphs matched query "${rawQuery}".`, searched("the words may stand")),
      };
    }
    const expanded = new Set<number>();
    for (const idx of hitIndices) {
      for (const delta of [-1, 0, 1]) {
        const next = idx + delta;
        if (next >= 0 && next < paragraphs.length) expanded.add(next);
      }
    }
    const ordered = [...expanded].sort((a, b) => a - b);
    const joinedParts: string[] = [];
    let prev = -1;
    for (const idx of ordered) {
      if (prev >= 0 && idx > prev + 1) joinedParts.push("[... omitted ...]");
      joinedParts.push(paragraphs[idx]!.text);
      prev = idx;
    }
    const queryChunks = splitIntoSequentialChunks(joinedParts.join("\n\n"), pageSize);
    if (requestedPage > queryChunks.length) {
      return noSuchPage(queryChunks.length, `what matched query "${rawQuery}" takes ${queryChunks.length} page(s)`);
    }
    return {
      ref: source.ref,
      url,
      final_url: fetchedPage.finalUrl,
      fetch_status: "ok",
      title: fetchedPage.title,
      page: requestedPage,
      total_pages: queryChunks.length,
      total_chars: totalChars,
      truncated: queryChunks.length > 1 || expanded.size < paragraphs.length || part !== null,
      content: queryChunks[requestedPage - 1] ?? "",
      query_matches: hitIndices.length,
      ...(possibleUnreadable ? { possible_unreadable_page: true } : {}),
      detail: searched("there may be more"),
    };
  }

  const fullChunks = splitIntoSequentialChunks(fullText, pageSize, MAX_SOURCE_PAGE_JSON_CHARS);
  if (requestedPage > fullChunks.length && options.mode !== "digest") {
    return noSuchPage(fullChunks.length, `this source has ${fullChunks.length} page(s)`);
  }
  if (fullChunks.length === 1 && options.mode !== "digest") {
    return {
      ref: source.ref,
      url,
      final_url: fetchedPage.finalUrl,
      fetch_status: "ok",
      title: fetchedPage.title,
      page: 1,
      total_pages: 1,
      total_chars: totalChars,
      truncated: note !== null,
      content: fullChunks[0]!,
      ...(possibleUnreadable ? { possible_unreadable_page: true } : {}),
      detail: note,
    };
  }

  if (options.mode === "digest") {
    const digest = buildSmartDigest(
      source.ref,
      fullText,
      pageSize,
      fullChunks.length,
      options.matchedOffsets ?? [],
      false,
    );
    return {
      ref: source.ref,
      url,
      final_url: fetchedPage.finalUrl,
      fetch_status: "ok",
      title: fetchedPage.title,
      page: 1,
      total_pages: fullChunks.length,
      total_chars: totalChars,
      truncated: true,
      content: digest,
      ...(possibleUnreadable ? { possible_unreadable_page: true } : {}),
      detail: sentences(
        `Showing digest (total ${totalChars} chars across ${fullChunks.length} page(s)); call read_source with source_ref="${source.ref}" page=1..${fullChunks.length} for full text.`,
        note,
      ),
    };
  }

  return {
    ref: source.ref,
    url,
    final_url: fetchedPage.finalUrl,
    fetch_status: "ok",
    title: fetchedPage.title,
    page: requestedPage,
    total_pages: fullChunks.length,
    total_chars: totalChars,
    truncated: true,
    content: fullChunks[requestedPage - 1] ?? "",
    ...(possibleUnreadable ? { possible_unreadable_page: true } : {}),
    detail: sentences(`Page ${requestedPage} of ${fullChunks.length} (${totalChars} total chars).`, note),
  };
}

export interface BuildBoundedInspectPayloadInput {
  storage: "hosted" | "local";
  privatePlaybookId: string;
  reviewToken: string;
  playbook: PlaybookReviewDraft;
  projects: PlaybookReviewProjectBrief[];
  sources: readonly PlaybookSource[];
  pagesByNormalizedUrl: ReadonlyMap<string, FetchedSourcePage>;
  quoteReport: QuoteVerificationReport;
  maxResponseChars?: number;
}

export interface BoundedInspectPayload {
  status: "ready";
  storage: "hosted" | "local";
  private_playbook_id: string;
  review_token: string;
  playbook: PlaybookReviewDraft;
  projects: PlaybookReviewProjectBrief[];
  sources: PlaybookReviewSourcePage[];
  quote_summary: PlaybookReviewQuoteSummary;
  unmatched_quotes: PlaybookReviewUnmatchedQuote[];
  unverified_quotes: PlaybookReviewUnverifiedQuote[];
  checklist: PlaybookReviewChecklist;
  submit_template: PlaybookReviewSubmitTemplate;
}

/** What `inspect` answers for one or several playbooks: a packet each, and once what they share. */
export interface PlaybookReviewBatch {
  status: "ready";
  storage: "hosted" | "local";
  reviews: Omit<BoundedInspectPayload, "status" | "storage" | "projects" | "checklist" | "submit_template">[];
  projects: PlaybookReviewProjectBrief[];
  checklist: PlaybookReviewChecklist;
  submit_template: PlaybookReviewSubmitTemplate;
}

export function joinReviewPackets(packets: readonly [BoundedInspectPayload, ...BoundedInspectPayload[]]): PlaybookReviewBatch {
  const [first] = packets;
  return {
    status: "ready",
    storage: first.storage,
    reviews: packets.map(({ status: _s, storage: _w, projects: _p, checklist: _c, submit_template: _t, ...packet }) => packet),
    projects: first.projects,
    checklist: first.checklist,
    submit_template:
      packets.length === 1
        ? first.submit_template
        : {
            ...first.submit_template,
            private_playbook_id: "the private_playbook_id of one review",
            review_token: "the review_token of the same review",
          },
  };
}

/**
 * The playbooks a call of `verify_my_playbook` is about: one id for every action, or a list to inspect
 * several at once, such as all entries saved from one article.
 */
export function reviewedPlaybookIds(args: Readonly<Record<string, unknown>>): {
  ids: string[];
  problems: { path: string; problem: string }[];
} {
  const one = typeof args.private_playbook_id === "string" ? args.private_playbook_id.trim() : "";
  const several = Array.isArray(args.private_playbook_ids) ? args.private_playbook_ids.map((id) => String(id).trim()) : null;
  if (several && args.action !== "inspect") {
    return { ids: [], problems: [{ path: "private_playbook_ids", problem: 'only used when action is "inspect"; send private_playbook_id' }] };
  }
  if (several && one) {
    return { ids: [], problems: [{ path: "private_playbook_ids", problem: "send either private_playbook_id or private_playbook_ids, not both" }] };
  }
  const ids = [...new Set(several ?? [one])].filter(Boolean);
  return ids.length ? { ids, problems: [] } : { ids, problems: [{ path: "private_playbook_id", problem: "required" }] };
}

/** The characters each of `count` packets may take, so that together they stay near one full reply. */
export function reviewPacketChars(count: number): number {
  // The checklist is part of every packet as it is built, and is sent once
  return Math.floor(MAX_VERIFY_RESPONSE_CHARS / count) + (count > 1 ? JSON.stringify(PLAYBOOK_REVIEW_CHECKLIST).length : 0);
}

/**
 * Builds the `verify_my_playbook` (`action: "inspect"`) payload strictly bounded under 40,000
 * serialized JSON characters: includes draft, quote checks, checklist, per-source status/size/pages,
 * and bounded matched-quote surrounding excerpts (full pages are read one source at a time via `read_source`).
 */
export function buildBoundedInspectPayload(
  input: BuildBoundedInspectPayloadInput,
): BoundedInspectPayload {
  const maxChars = Math.min(MAX_VERIFY_RESPONSE_CHARS, Math.max(8_000, input.maxResponseChars ?? MAX_VERIFY_RESPONSE_CHARS));

  // Prepare per-source metadata and page counts (at 30k read_source page size) first with content: null.
  interface SourceMetaEntry {
    source: PlaybookSource;
    url: string | null;
    normUrl: string;
    page: FetchedSourcePage | undefined;
    totalPages: number;
    possibleUnreadable: boolean;
    matchedOffsets: readonly number[];
  }

  const metas: SourceMetaEntry[] = input.sources.map((src) => {
    const url = typeof src.url === "string" && src.url.trim() ? src.url.trim() : null;
    const normUrl = url ? normalizeSourceFetchUrl(url) : "";
    const page = normUrl ? input.pagesByNormalizedUrl.get(normUrl) : undefined;
    const okText = page?.status === "ok" && typeof page.text === "string" && page.text.length > 0 ? page.text : null;
    const totalPages = okText
      ? splitIntoSequentialChunks(okText, DEFAULT_SOURCE_PAGE_CHARS, MAX_SOURCE_PAGE_JSON_CHARS).length
      : 0;
    const possibleUnreadable = Boolean(okText && normUrl && input.quoteReport.zeroMatchUrls.has(normUrl));
    const matchedOffsets = normUrl ? (input.quoteReport.matchedOffsetsByUrl.get(normUrl) ?? []) : [];
    return { source: src, url, normUrl, page, totalPages, possibleUnreadable, matchedOffsets };
  });

  const buildSourceRow = (meta: SourceMetaEntry, excerptBudget: number): PlaybookReviewSourcePage => {
    if (!meta.url) {
      return {
        ref: meta.source.ref,
        url: null,
        final_url: null,
        fetch_status: "offline",
        title: meta.source.title || null,
        page: 1,
        total_pages: 0,
        total_chars: 0,
        truncated: false,
        content: null,
        detail: "Source has no public URL (offline or user-provided text).",
      };
    }
    if (!meta.page || meta.page.status !== "ok" || !meta.page.text) {
      return {
        ref: meta.source.ref,
        url: meta.url,
        final_url: meta.page?.finalUrl ?? null,
        fetch_status: meta.page?.status ?? "unreachable",
        title: meta.page?.title ?? null,
        page: 1,
        total_pages: 0,
        total_chars: 0,
        truncated: false,
        content: null,
        detail: meta.page?.detail ?? "Source page could not be fetched.",
      };
    }

    const fullText = meta.page.text;
    const totalChars = fullText.length;
    const note = unreadNote(meta.page);

    if (meta.possibleUnreadable) {
      const previewCap = Math.min(excerptBudget, INSPECT_UNREADABLE_PREVIEW_CHARS);
      const fitsFull = previewCap > 0 && totalChars <= previewCap;
      const content =
        previewCap <= 0
          ? null
          : fitsFull
            ? fullText
            : `${clip(fullText, Math.max(60, previewCap - 16)).trimEnd()} [... clipped]`;
      return {
        ref: meta.source.ref,
        url: meta.url,
        final_url: meta.page.finalUrl,
        fetch_status: "ok",
        title: meta.page.title,
        page: 1,
        total_pages: meta.totalPages,
        total_chars: totalChars,
        truncated: !fitsFull || note !== null,
        content,
        possible_unreadable_page: true,
        detail: sentences(
          `No cited quotes matched this page (${totalChars} chars, ${meta.totalPages} page(s)). Inspect via read_source: if it is only a bot check, login wall, or JS shell without article text, list ref "${meta.source.ref}" in unreadable_sources on submit.`,
          note,
        ),
      };
    }

    const perCap = Math.min(excerptBudget, INSPECT_PER_SOURCE_CAP_CHARS);
    if (perCap > 0 && totalChars <= perCap) {
      return {
        ref: meta.source.ref,
        url: meta.url,
        final_url: meta.page.finalUrl,
        fetch_status: "ok",
        title: meta.page.title,
        page: 1,
        total_pages: meta.totalPages,
        total_chars: totalChars,
        truncated: note !== null,
        content: fullText,
        detail: note,
      };
    }

    const excerpt =
      perCap >= 240 && meta.matchedOffsets.length > 0
        ? buildSmartDigest(meta.source.ref, fullText, perCap, meta.totalPages, meta.matchedOffsets, true)
        : null;
    return {
      ref: meta.source.ref,
      url: meta.url,
      final_url: meta.page.finalUrl,
      fetch_status: "ok",
      title: meta.page.title,
      page: 1,
      total_pages: meta.totalPages,
      total_chars: totalChars,
      truncated: true,
      content: excerpt,
      detail: sentences(
        excerpt
          ? `Showing matched-quote excerpts only (${totalChars} chars, ${meta.totalPages} page(s)); call read_source with source_ref="${meta.source.ref}" page=1..${meta.totalPages} to read ${note ? "more of it" : "the full page"}.`
          : `Call read_source with source_ref="${meta.source.ref}" page=1..${meta.totalPages} (${totalChars} chars) to read this source page.`,
        note,
      ),
    };
  };

  const makePayload = (
    sources: PlaybookReviewSourcePage[],
    unmatched = input.quoteReport.unmatched_quotes,
    unverified = input.quoteReport.unverified_quotes,
    projects = input.projects,
  ): BoundedInspectPayload => ({
    status: "ready",
    storage: input.storage,
    private_playbook_id: input.privatePlaybookId,
    review_token: input.reviewToken,
    playbook: input.playbook,
    projects,
    sources,
    quote_summary: input.quoteReport.quote_summary,
    unmatched_quotes: unmatched,
    unverified_quotes: unverified,
    checklist: PLAYBOOK_REVIEW_CHECKLIST,
    submit_template: {
      action: "submit",
      private_playbook_id: input.privatePlaybookId,
      review_token: input.reviewToken,
      checks: PLAYBOOK_REVIEW_QUESTION_IDS.map((question) => ({ question, verdict: "ok | fixed", note: "" })),
    },
  });

  // Measure base payload size with zero embedded source text first.
  const emptySources = metas.map((m) => buildSourceRow(m, 0));
  const baseSize = JSON.stringify(makePayload(emptySources)).length;
  const okWithContentCandidates = metas.filter(
    (m) => m.page?.status === "ok" && m.page.text && (m.possibleUnreadable || m.matchedOffsets.length > 0 || m.page.text.length <= INSPECT_PER_SOURCE_CAP_CHARS),
  ).length;

  let totalExcerptBudget = Math.min(
    INSPECT_TOTAL_EXCERPT_BUDGET_CHARS,
    Math.max(0, Math.floor((maxChars - baseSize - 1_200) * 0.8)),
  );
  let perSourceBudget =
    okWithContentCandidates > 0
      ? Math.min(INSPECT_PER_SOURCE_CAP_CHARS, Math.floor(totalExcerptBudget / okWithContentCandidates))
      : 0;

  let payload = makePayload(metas.map((m) => buildSourceRow(m, perSourceBudget)));

  // Adaptive shrink guarantee: never exceed `maxChars` even with dense JSON escaping.
  let attempts = 0;
  while (JSON.stringify(payload).length > maxChars && perSourceBudget > 0 && attempts < 6) {
    attempts += 1;
    perSourceBudget = perSourceBudget < 400 ? 0 : Math.floor(perSourceBudget * 0.5);
    payload = makePayload(metas.map((m) => buildSourceRow(m, perSourceBudget)));
  }

  if (JSON.stringify(payload).length > maxChars) {
    const compactUnmatched = input.quoteReport.unmatched_quotes.map((q) => ({
      ...q,
      detail:
        q.reason === "bad_source_url" ? "Invalid source URL." : "Quote not found in what the server read of this source.",
    }));
    const compactUnverified = input.quoteReport.unverified_quotes.map((q) => ({
      ...q,
      detail: q.reason === "from_image" ? "Marked from_image." : "Source unfetchable.",
    }));
    const compactProjects = input.projects.map((p) => ({
      ...p,
      pitch: p.pitch && p.pitch.length > 100 ? `${clip(p.pitch, 97)}...` : p.pitch,
    }));
    const compactSources = metas.map((m) => ({
      ...buildSourceRow(m, 0),
      detail: sentences(
        m.possibleUnreadable ? "Zero quote matches; inspect via read_source." : null,
        m.page ? unreadNote(m.page) : null,
      ),
    }));
    payload = makePayload(compactSources, compactUnmatched, compactUnverified, compactProjects);
  }

  return payload;
}

export interface ValidateReviewChecksOptions {
  hasAnyMutation: boolean;
  hasFetchedSourcePage: boolean;
  content: PlaybookContent;
  pagesByNormalizedUrl: ReadonlyMap<string, FetchedSourcePage>;
  /** Paths whose closest passage stands in for the text the reviewer typed. */
  acceptClosest?: ReadonlySet<string>;
  /** The only changes are quotes copied from the page, which are their own evidence. */
  quoteFixesOnly?: boolean;
}

export interface ValidateReviewChecksResult {
  issues: PlaybookValidationIssue[];
  unmatched_evidence: PlaybookReviewUnmatchedEvidence[];
  checks: PlaybookReviewCheckInput[];
}

/**
 * Validates the 9 review checklist answers submitted to `verify_my_playbook` and verifies every
 * cited `source_evidence` sentence verbatim against the fetched source pages.
 */
export function validatePlaybookReviewChecks(
  rawChecks: unknown,
  options: ValidateReviewChecksOptions,
): ValidateReviewChecksResult {
  const issues: PlaybookValidationIssue[] = [];
  const unmatched_evidence: PlaybookReviewUnmatchedEvidence[] = [];
  const parsed: PlaybookReviewCheckInput[] = [];

  if (!Array.isArray(rawChecks) || rawChecks.length !== PLAYBOOK_REVIEW_QUESTION_IDS.length) {
    issues.push({
      severity: "error",
      code: "REVIEW_CHECKS_INCOMPLETE",
      path: "checks",
      message: `checks must contain all ${PLAYBOOK_REVIEW_QUESTION_IDS.length} review questions (q1 through q9).`,
    });
    return { issues, unmatched_evidence, checks: parsed };
  }

  const seenQuestions = new Set<string>();
  let anyFixed = false;

  const sourceByRef = new Map<string, PlaybookSource>();
  for (const src of options.content.sources ?? []) {
    if (typeof src.ref === "string" && src.ref.trim()) {
      sourceByRef.set(src.ref.trim(), src);
    }
  }
  const preparedCache = new Map<string, QuotablePage>();

  for (let i = 0; i < rawChecks.length; i += 1) {
    const raw = rawChecks[i];
    const path = `checks[${i}]`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path,
        message: "Each check entry must be an object with question, verdict, and note.",
      });
      continue;
    }
    const obj = raw as Record<string, unknown>;
    const q = typeof obj.question === "string" ? obj.question.trim() : "";
    if (!PLAYBOOK_REVIEW_QUESTION_ID_SET.has(q)) {
      issues.push({
        severity: "error",
        code: "INVALID_REVIEW_QUESTION",
        path: `${path}.question`,
        message: `question must be one of ${PLAYBOOK_REVIEW_QUESTION_IDS.join(", ")}.`,
      });
      continue;
    }
    if (seenQuestions.has(q)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_REVIEW_QUESTION",
        path: `${path}.question`,
        message: `Duplicate answer for review question "${q}".`,
      });
      continue;
    }
    seenQuestions.add(q);
    const questionId = q as PlaybookReviewQuestionId;

    const verdict = obj.verdict;
    if (verdict !== "ok" && verdict !== "fixed") {
      issues.push({
        severity: "error",
        code: "INVALID_REVIEW_VERDICT",
        path: `${path}.verdict`,
        message: 'verdict must be "ok" or "fixed".',
      });
      continue;
    }
    if (verdict === "fixed") anyFixed = true;

    const note = typeof obj.note === "string" ? obj.note.trim() : "";
    if (!note) {
      issues.push({
        severity: "error",
        code: "INVALID_REVIEW_NOTE",
        path: `${path}.note`,
        message: "note must say in one short sentence what you checked or changed.",
      });
      continue;
    }

    let sourceEvidence: PlaybookQuote[] | undefined;
    if (obj.source_evidence !== undefined) {
      if (!Array.isArray(obj.source_evidence)) {
        issues.push({
          severity: "error",
          code: "INVALID_SOURCE_EVIDENCE",
          path: `${path}.source_evidence`,
          message: "source_evidence must be an array of { ref, text } quotes.",
        });
        continue;
      }
      sourceEvidence = [];
      for (let j = 0; j < obj.source_evidence.length; j += 1) {
        const ev = obj.source_evidence[j];
        const evPath = `${path}.source_evidence[${j}]`;
        if (!ev || typeof ev !== "object" || Array.isArray(ev)) {
          issues.push({
            severity: "error",
            code: "INVALID_SOURCE_EVIDENCE",
            path: evPath,
            message: "Each source_evidence item must be an object with ref and text.",
          });
          continue;
        }
        const evObj = ev as Record<string, unknown>;
        const evRef = typeof evObj.ref === "string" ? evObj.ref.trim() : "";
        const evText = typeof evObj.text === "string" ? evObj.text.trim() : "";
        const fromImage = evObj.from_image === true;
        if (!evRef || !evText) {
          issues.push({
            severity: "error",
            code: "INVALID_SOURCE_EVIDENCE",
            path: evPath,
            message: "Each source_evidence item needs ref (such as R1) and text (a passage copied from that source).",
          });
          continue;
        }
        sourceEvidence.push({ ref: evRef, text: evText, ...(fromImage ? { from_image: true } : {}) });

        if (fromImage) continue;

        const src = sourceByRef.get(evRef);
        if (!src) {
          unmatched_evidence.push({
            path: evPath,
            question: questionId,
            ref: evRef,
            url: null,
            text: evText,
            reason: "unknown_ref",
            detail: `Source ref "${evRef}" is not listed in content.sources.`,
          });
          continue;
        }
        const url = typeof src.url === "string" && src.url.trim() ? src.url.trim() : null;
        if (!url) continue; // Offline source cannot be text-checked on the server.
        const normUrl = normalizeSourceFetchUrl(url);
        const page = options.pagesByNormalizedUrl.get(normUrl);
        if (!page) continue;
        if (page.status === "bad_url") {
          unmatched_evidence.push({
            path: evPath,
            question: questionId,
            ref: evRef,
            url,
            text: evText,
            reason: "bad_source_url",
            detail: page.detail ?? "Source URL is invalid or points to a private/local address.",
          });
          continue;
        }
        if (page.status !== "ok" || !page.text) continue;
        const prepared = getPreparedPage(preparedCache, normUrl, page.text);
        if (!locateQuote(prepared, evText)) {
          const missing = notFound(prepared, page, evRef, evText);
          if (missing.closest && options.acceptClosest?.has(evPath)) continue;
          unmatched_evidence.push({
            path: evPath,
            question: questionId,
            ref: evRef,
            url,
            text: evText,
            reason: "not_found",
            ...missing,
          });
        }
      }
    }

    if (
      verdict === "fixed" &&
      SOURCE_EVIDENCE_REQUIRED_QUESTIONS.has(questionId) &&
      options.hasFetchedSourcePage &&
      !options.quoteFixesOnly &&
      (!sourceEvidence || sourceEvidence.length === 0)
    ) {
      issues.push({
        severity: "error",
        code: "MISSING_SOURCE_EVIDENCE",
        path: `${path}.source_evidence`,
        message: `${questionId} is marked "fixed", so this check needs source_evidence: [{ ref, text }] next to its note, with the passage from the source page that shows the fix is right.`,
      });
    }

    parsed.push({
      question: questionId,
      verdict,
      note,
      ...(sourceEvidence ? { source_evidence: sourceEvidence } : {}),
    });
  }

  for (const requiredQ of PLAYBOOK_REVIEW_QUESTION_IDS) {
    if (!seenQuestions.has(requiredQ)) {
      issues.push({
        severity: "error",
        code: "MISSING_REVIEW_QUESTION",
        path: "checks",
        message: `Missing answer for review question "${requiredQ}".`,
      });
    }
  }

  if (anyFixed && !options.hasAnyMutation) {
    issues.push({
      severity: "error",
      code: "FIX_WITHOUT_CHANGES",
      path: "checks",
      message:
        'At least one check has verdict "fixed", but nothing was changed. Send the change (title, summary, applies_to, patch, my_notes, or accept_closest), or answer "ok" and put the finding in note.',
    });
  }

  return { issues, unmatched_evidence, checks: parsed };
}
