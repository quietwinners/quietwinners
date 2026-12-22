# record_findings

## Title

Record evidence and findings

## Description

For research subagents (or the main agent, also for host judgments): save evidence and findings in the private Quiet Winners site research. Checking quotes on their pages costs zero credits; only new screenshots are charged (`usage_charges`). Past the plan's cap, screenshots are skipped and quotes saved as `host_quoted_unverified`. Slow calls return `pending` with `task_id` for `get_task_result`.

Quotes stay word for word, as `quote` explains. Register evidence first or inline via `ref`, up to 40 evidence items and 25 findings per call. An item that does not fit comes back `rejected` with what to fix; the rest is saved: resend only that one. Save host judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) here. Never use for reports, unbacked claims, or questions outside `assignment_id` (`ASSIGNMENT_MISMATCH`).

Returns evidence as `verified`, `host_quoted_unverified`, `observation`, or `rejected`, findings as `accepted` or `rejected` (with `reason_code`, `problems`, and a `method_ref` when the research itself falls short), `progress`, `suggested_queries`, and `charged_credits`. After `QUESTION_REJECTION_LIMIT`, only `uncertain` or `not_found` with `search_scope` is accepted.

Examples:
```json
{"plan_id":"plan_123","assignment_id":"asgn_1","evidence":[{"ref":"q1","kind":"quote","url":"https://example.com/pricing","quote":"Pro plan: $19/month"}],"findings":[{"finding_id":"f1","question":"pricing.plans","level":"quick","status":"supported","claim_type":"verified","value":[{"plan":"Pro","price":19,"currency":"USD","period":"month"}],"statement":"Pro plans start at $19/month.","evidence":["q1"]}]}
{"plan_id":"plan_123","assignment_id":"asgn_1","findings":[{"finding_id":"f2","question":"usage.retention_outcome","level":"deep","status":"not_found","statement":"No public retention data found.","sub_items":[{"id":"outcomes","status":"not_found","answer":"None is public."}],"search_scope":{"source_types":["community","review_sites","our_data"]}}]}
```

## Local description

For research subagents (or main agent working directly or recording host judgments): batch-save evidence and findings in this self-hosted server's Quiet Winners site research. Fetches public URLs to verify quotes at zero cost; slow calls return `pending` with `task_id` for `get_task_result`.

Quotes stay word for word, as `quote` explains. Register evidence first or inline via `ref`, up to 40 evidence items and 25 findings per call. An item that does not fit comes back `rejected` with what to fix; the rest is saved: resend only that one. Save host judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) here. Never use for reports, automatic data, unbacked claims, or questions outside `assignment_id` (`ASSIGNMENT_MISMATCH`).

Returns evidence as `verified`, `host_quoted_unverified`, `observation`, or `rejected`, findings as `accepted` or `rejected` (with `reason_code`, `problems`, and a `method_ref` when the research itself falls short), `progress`, and `suggested_queries`. After `QUESTION_REJECTION_LIMIT`, only `uncertain` or `not_found` with `search_scope` is accepted.

Examples:
```json
{"plan_id":"plan_123","assignment_id":"asgn_1","evidence":[{"ref":"q1","kind":"quote","url":"https://example.com/pricing","quote":"Pro plan: $19/month"}],"findings":[{"finding_id":"f1","question":"pricing.plans","level":"quick","status":"supported","claim_type":"verified","value":[{"plan":"Pro","price":19,"currency":"USD","period":"month"}],"statement":"Pro plans start at $19/month.","evidence":["q1"]}]}
{"plan_id":"plan_123","assignment_id":"asgn_1","findings":[{"finding_id":"f2","question":"usage.retention_outcome","level":"deep","status":"not_found","statement":"No public retention data found.","sub_items":[{"id":"outcomes","status":"not_found","answer":"None is public."}],"search_scope":{"source_types":["community","review_sites","our_data"]}}]}
```

## Parameters

### assignment_id

Assignment id from the finalized `assignments` list returned by `confirm_teardown_plan`. Submit only questions owned by this `assignment_id` (`ASSIGNMENT_MISMATCH`).

### evidence

Batch of verbatim page quotes or hands-on observations to verify and save before or alongside `findings` (up to 40 per call). Omit when citing existing `evidence_id` values only.

### evidence[].ref

Temporary id unique within this call (such as q1); must not start with lowercase "e" so it never collides with permanent `evidence_id` values. Cite it inside this call; the server returns permanent `evidence_id` values.

### evidence[].kind

Evidence type: `quote` (verbatim web excerpt verified by server fetch) or `observation` (hands-on browser test steps, saved without server re-fetch when behind sign-in).

### evidence[].url

Full URL of the page where the `quote` appears or the `observation` took place.

### evidence[].quote

**Copy the text word for word in the source page's original language; never translate or paraphrase it.** Required for `quote`; must match text on `url` exactly, so open the page instead of copying a search snippet. A `QUOTE_NOT_FOUND` reply gives the page's `closest` passage when one is similar: if it is the one you meant, send its text. Keep to one short contiguous excerpt (up to 125 chars, or your fetch tool's verbatim limit if lower) without joining separate passages with ellipses. Omit for `observation`.

### evidence[].steps

Ordered steps taken and screen outcomes seen during a browser test. Required for `observation`; omit for `quote`.

### evidence[].screenshot

Set true only when the report should display this public page as an image; each new capture costs credits (repeated requests for the same page reuse it free). Most quotes need none. Never upload local images. When the reply says `failed` or `skipped`, the evidence is still saved and `screenshot_note` gives the reason.

### findings

Batch of question answers to save for this assignment (up to 25 per call). Omit when registering `evidence` alone first.

### findings[].finding_id

Caller-chosen stable id for this finding. Reuse the exact same `finding_id` on timeout or rejection retries. Never start with board- or d- (reserved for server-written findings).

### findings[].base_version

Current `version` of an accepted finding when revising it. Omit for new findings.

### findings[].question

Registry question id in unit.name format (such as `usage.voices` or `pricing.plans`). Must belong to this `assignment_id` and active plan.

### findings[].param

Parameter value for parameterized questions, such as a rival hostname or candidate angle id. Omit for non-parameterized questions.

### findings[].level

Depth answered: `quick` (main question answered) or `deep` (all required `sub_items` answered with evidence).

### findings[].status

Question outcome: `supported` (backed by evidence), `uncertain` (inconclusive; requires `derivation`), `refuted` (disproved by evidence), `not_found` (absent after required checks; requires `search_scope`), or `not_applicable` (does not apply; requires `reason`).

### findings[].claim_type

Source basis: `verified` (independent or verifiable record), `self_reported` (operator or founder claim without outside proof), or `estimated` (estimate or synthesis; requires `derivation`). Omit for `not_found` or `not_applicable`.

### findings[].value

Structured answer matching the question's registry format (date, enum, list, range, or text). Omit for `not_found` or `not_applicable`.

### findings[].statement

One- or two-sentence factual conclusion summarizing the finding (required; aim for under 300 characters). Write in English by default; Chinese is allowed only when both the site and report language are Chinese.

### findings[].evidence

Supporting permanent `evidence_id` values from earlier calls, same-call temporary `ref` ids, or the `ref` of a post from `query_data_source` (such as s3-7), which is saved as evidence here. Required for supported, refuted, or evidence-backed claims.

### findings[].sub_items

Required when `level` is `deep` on questions with registry sub-items; include every required sub-item. Omit for `quick`.

### findings[].sub_items[].id

Registry sub-item id (snake_case) defined for this question.

### findings[].sub_items[].status

Sub-item outcome: `found` (default; directly backed by evidence), `inferred` (reasoned from cited evidence; requires finding `derivation`), or `not_found` (absent after required checks; requires finding `search_scope` and may omit `evidence`).

### findings[].sub_items[].answer

Short factual answer for this sub-item (aim for under 500 characters).

### findings[].sub_items[].evidence

Permanent `evidence_id` values, same-call `ref` ids, or post `ref`s from `query_data_source` backing this sub-item.

### findings[].derivation

How an estimate, uncertain conclusion, or inferred sub-item was worked out, or what it rests on. Required when `status` is `uncertain`, `claim_type` is `estimated`, or any sub-item is `inferred`; optional otherwise.

### findings[].search_scope

Sources and queries checked. Required when `status` is `not_found`, when any sub-item is `not_found`, or after `QUESTION_REJECTION_LIMIT`; omit otherwise.

### findings[].search_scope.source_types

Registry source type ids from the question's sources (such as community, review_sites, our_data) that were checked.

### findings[].search_scope.queries

Exact search queries or page URLs checked while searching.

### findings[].reason

Brief explanation of why this question does not apply. Required when `status` is `not_applicable`; omit otherwise.

### findings[].event_date

Optional YYYY-MM-DD date when the event, claim, or metric occurred. Omit if unknown or not applicable.

## Local parameters

### evidence[].screenshot

Ignored on a self-hosted server, which takes no screenshots: save the quote or observation as text.
