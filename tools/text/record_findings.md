# record_findings

## Title

Record evidence and findings

## Description

For research subagents (or main agent working directly or recording host-run judgments): batch-record evidence and findings in your private Quiet Winners site research. Fetches public URLs to verify quotes; charges only new screenshots and paid quote-check fetches (`usage_charges`) within the cap, and past the cap skips the screenshot or stores the quote as `host_quoted_unverified`; slow calls return `pending` with `task_id` for `get_task_result`.

**Keep every `quote` verbatim in the source page's original language; never translate it.** Register evidence before citing (or inline via `ref`). Per call: up to 40 evidence items and 25 findings (split bigger batches); every finding needs a `statement` (300 characters max); sub-item answers run to 500 characters. Record host-run judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) here. Never use for drafts (`save_teardown_report`), ungrounded claims, or questions outside `assignment_id` (`ASSIGNMENT_MISMATCH`).

Evidence returns `verified`, `host_quoted_unverified` (unfetchable; flagged in the saved report), `observation`, or `rejected`; findings return `accepted` or `rejected`. Rejected evidence and findings carry `reason_code` (`INVALID_ARGUMENTS`, `QUESTION_NOT_IN_PLAN`, `QUESTION_REJECTION_LIMIT`, `QUOTE_NOT_FOUND`, or `SITE_UNREACHABLE`); see `problems` and `method_ref` for what to fix and read that section before revising. After `QUESTION_REJECTION_LIMIT`, only `uncertain` or `not_found` with search scope is accepted. Also returns `progress`, `suggested_queries` for `query_data_source`, and `charged_credits` for this call.

Examples:
```json
{"plan_id":"plan_123","assignment_id":"asgn_1","evidence":[{"ref":"q1","kind":"quote","url":"https://example.com/pricing","quote":"Pro starts at $19/mo"}],"findings":[{"finding_id":"f1","question":"pricing.plans","level":"quick","status":"supported","claim_type":"verified","value":[{"plan":"Pro","price":19,"currency":"USD","period":"month"}],"statement":"Paid plans start at $19/month.","evidence":["q1"]}]}
{"plan_id":"plan_123","assignment_id":"asgn_1","findings":[{"finding_id":"f2","question":"usage.retention_outcome","level":"deep","status":"not_found","statement":"No public retention data found.","search_scope":{"source_types":["community","review_sites","our_data"],"queries":["example.com churn"]}}]}
```

## Local description

For research subagents (or main agent working directly or recording host-run judgments): batch-record evidence and findings in this self-hosted server's Quiet Winners site research. Fetches public URLs to verify quotes and never spends credits; slow calls return `pending` with `task_id` for `get_task_result`.

**Keep every `quote` verbatim in the source page's original language; never translate it.** Register evidence before citing (or inline via `ref`). Per call: up to 40 evidence items and 25 findings (split bigger batches); every finding needs a `statement` (300 characters max); sub-item answers run to 500 characters. Record host-run judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) here. Never use for drafts (`save_teardown_report`), ungrounded claims, automatic data, or questions outside `assignment_id` (`ASSIGNMENT_MISMATCH`).

Evidence returns `verified`, `host_quoted_unverified` (unfetchable; flagged in the saved report), `observation`, or `rejected`; findings return `accepted` or `rejected`. Rejected evidence and findings carry `reason_code` (`INVALID_ARGUMENTS`, `QUESTION_NOT_IN_PLAN`, `QUESTION_REJECTION_LIMIT`, `QUOTE_NOT_FOUND`, or `SITE_UNREACHABLE`); see `problems` and `method_ref` for what to fix and read that section before revising. After `QUESTION_REJECTION_LIMIT`, only `uncertain` or `not_found` with search scope is accepted. Also returns `progress` and `suggested_queries` for `query_data_source`.

Examples:
```json
{"plan_id":"plan_123","assignment_id":"asgn_1","evidence":[{"ref":"q1","kind":"quote","url":"https://example.com/pricing","quote":"Pro starts at $19/mo"}],"findings":[{"finding_id":"f1","question":"pricing.plans","level":"quick","status":"supported","claim_type":"verified","value":[{"plan":"Pro","price":19,"currency":"USD","period":"month"}],"statement":"Paid plans start at $19/month.","evidence":["q1"]}]}
{"plan_id":"plan_123","assignment_id":"asgn_1","findings":[{"finding_id":"f2","question":"usage.retention_outcome","level":"deep","status":"not_found","statement":"No public retention data found.","search_scope":{"source_types":["community","review_sites","our_data"],"queries":["example.com churn"]}}]}
```

## Parameters

### assignment_id

Assignment id from the finalized `assignments` list returned by `confirm_teardown_plan`. You may only submit questions assigned to this `assignment_id` (`ASSIGNMENT_MISMATCH`).

### evidence

Batch of verbatim page quotes or hands-on observations to verify and store before or alongside `findings`, up to 40 per call (send the rest in another call). Omit when findings only reference existing `evidence_id` values.

### evidence[].ref

Caller-chosen temporary id unique within this call (such as q1); must not start with a lowercase "e" so it cannot collide with permanent `evidence_id` values. Reference it from `findings[].evidence` or `findings[].sub_items[].evidence` in the same call; the server assigns permanent `evidence_id` values.

### evidence[].kind

Evidence type: `quote` (verbatim excerpt from a web page, verified by server fetch) or `observation` (hands-on browser test steps, stored without server re-fetch when behind sign-in).

### evidence[].url

Full URL of the web page where the `quote` appears or the `observation` was made.

### evidence[].quote

**Keep the verbatim text in the source page's original language; never translate it.** Required when `kind` is `quote`; must match text on `url` verbatim or it is rejected (`QUOTE_NOT_FOUND`). Keep each quote to a short, contiguous excerpt (up to 125 characters, or your fetch tool's verbatim excerpt limit if lower) without joining separate passages with ellipses. Omit for `observation`.

### evidence[].steps

Ordered steps taken and outcomes observed during a hands-on browser test. Required when `kind` is `observation`; omit for `quote`.

### evidence[].screenshot

Set to true only when the report should show this public page as an image; the server stores the capture as evidence and charges for each new capture. Most quotes need no screenshot, and repeated requests for the same page reuse the earlier capture at no charge. Do not upload local images.

### findings

Batch of question answers to record for this assignment, up to 25 per call. Omit when registering `evidence` first to obtain permanent `evidence_id` values.

### findings[].finding_id

Caller-generated stable id for this finding. Reuse the exact same `finding_id` when retrying after a timeout or rejection so updates remain idempotent. Do not start an id with board- or d-; those prefixes are reserved for server-written findings (official-layer and server-fetched data findings) and will be rejected.

### findings[].base_version

Current `version` of an existing finding when revising it. Omit when creating a new finding.

### findings[].question

Registry question id in unit.name format (such as `usage.voices` or `pricing.plans`). Must belong to this `assignment_id` and active plan.

### findings[].param

Parameter value for parameterized questions, such as a rival hostname or candidate direction id. Omit for non-parameterized questions.

### findings[].level

Depth answered: `quick` (main question answered) or `deep` (all required `sub_items` answered with evidence).

### findings[].status

Outcome for this question: `supported` (backed by evidence), `uncertain` (inconclusive; requires `derivation`), `refuted` (disproved by evidence), `not_found` (not found after required checks; requires `search_scope`), or `not_applicable` (does not apply to this site; requires `reason`).

### findings[].claim_type

Source provenance: `verified` (independently corroborated), `self_reported` (claimed by the site or founder without outside proof), or `estimated` (derived estimate; requires `derivation`). Omit when `status` is `not_found` or `not_applicable`.

### findings[].value

Structured answer matching the question's registry answer format (for example a date, enum, list, or range). Omit when `status` is `not_found` or `not_applicable`.

### findings[].statement

One- or two-sentence factual conclusion summarizing the finding (required, up to 300 characters). Write in English by default; Chinese is allowed only when both the target site and report language are Chinese.

### findings[].evidence

List of supporting `evidence_id` values from earlier calls or temporary `ref` ids from `evidence` in this call. Required whenever making a supported, refuted, or evidence-backed claim.

### findings[].sub_items

Required when `level` is `deep` on questions with registry sub-items; provide one entry per required sub-item. Omit for `quick` answers.

### findings[].sub_items[].id

Registry sub-item id (snake_case) defined for this question.

### findings[].sub_items[].status

Sub-item outcome: `found` (default; directly backed by evidence), `inferred` (derived from cited evidence; requires `derivation` on the finding), or `not_found` (not found after checking required sources; requires `search_scope` on the finding and may omit `evidence`).

### findings[].sub_items[].answer

Concise factual answer for this sub-item, up to 500 characters.

### findings[].sub_items[].evidence

List of `evidence_id` or same-call `ref` ids supporting this sub-item's answer.

### findings[].derivation

Reasoning or calculation showing how an estimate, uncertain conclusion, or inferred sub-item was reached. Required when `status` is `uncertain`, `claim_type` is `estimated`, or any sub-item has `status` `inferred`; optional otherwise.

### findings[].search_scope

Record of sources and queries checked. Required when `status` is `not_found`, when any sub-item has `status` `not_found`, or after `QUESTION_REJECTION_LIMIT`; omit otherwise.

### findings[].search_scope.source_types

Registry source type ids listed in the question's sources (such as community, review_sites, our_data) that were checked during the search.

### findings[].search_scope.queries

Exact search queries or page URLs checked while searching for evidence.

### findings[].reason

Brief explanation of why this question does not apply to the target site. Required when `status` is `not_applicable`; omit otherwise.

### findings[].event_date

Optional date in YYYY-MM-DD format when the underlying event, claim, or metric occurred. Omit if unknown or not applicable.

## Local parameters

### evidence[].screenshot

Ignored on a self-hosted server, which takes no screenshots: register the quote or observation as text.
