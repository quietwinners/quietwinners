# record_findings

## Title

Record evidence and findings

## Description

Save evidence and findings in your private Quiet Winners site research. For whoever works a card: a research subagent, or the main agent when it works alone. Charges only new screenshots (`usage_charges`) and skips them past the cap.

Before your first record, read how: `references/worker-brief.md` in the Quiet Winners teardown skill, or, without the skill, `get_tool_guide` with `tool` `record_findings`.

Quotes stay word for word. Register evidence first or inline via `ref`, up to 40 evidence items and 25 findings per call. What does not fit comes back with a `reason_code`, broken parts are in `warnings`, and the rest is saved: resend only those. Your own judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) go here too. Each research item holds one answer: a second one comes back `ALREADY_ANSWERED` unless it names the version it replaces in `base_version`. A card ends with `wrap_up`; the main agent settles leads with `settle_leads`.

Returns the `evidence_id` of each evidence item, each finding as `accepted` or `rejected` (with `problems`, and a `method_ref` when the research itself falls short), `progress` (`missing` lists what your `card` still owes), `suggested_queries` and `charged_credits`.

Examples:
```json
{"plan_id":"plan_123","card":"pricing","evidence":[{"ref":"q1","kind":"quote","url":"https://example.com/pricing","quote":"Pro plan: $19/month"}],"findings":[{"finding_id":"f1","question":"pricing.plans","level":"quick","status":"supported","claim_type":"verified","value":[{"plan":"Pro","price":19,"currency":"USD","period":"month"}],"statement":"Pro plans start at $19/month.","evidence":["q1"]}]}
{"plan_id":"plan_123","card":"usage","findings":[{"finding_id":"f2","question":"usage.retention_outcome","level":"deep","status":"not_found","statement":"No public retention data found.","sub_items":[{"id":"outcomes","status":"not_found","answer":"None is public."}],"search_scope":{"source_types":["community","review_sites","our_data"],"queries":["churn"]}}]}
```

## Local description

Save evidence and findings in this self-hosted server's Quiet Winners site research. For whoever works a card: a research subagent, or the main agent when it works alone.

Before your first record, read how: `references/worker-brief.md` in the Quiet Winners teardown skill, or, without the skill, `get_tool_guide` with `tool` `record_findings`.

Quotes stay word for word. Register evidence first or inline via `ref`, up to 40 evidence items and 25 findings per call. What does not fit comes back with a `reason_code`, broken parts are in `warnings`, and the rest is saved: resend only those. Your own judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) go here too. Each research item holds one answer: a second one comes back `ALREADY_ANSWERED` unless it names the version it replaces in `base_version`. A card ends with `wrap_up`; the main agent settles leads with `settle_leads`.

Returns the `evidence_id` of each evidence item, each finding as `accepted` or `rejected` (with `problems`, and a `method_ref` when the research itself falls short), `progress` (`missing` lists what your `card` still owes) and `suggested_queries`.

Examples:
```json
{"plan_id":"plan_123","card":"pricing","evidence":[{"ref":"q1","kind":"quote","url":"https://example.com/pricing","quote":"Pro plan: $19/month"}],"findings":[{"finding_id":"f1","question":"pricing.plans","level":"quick","status":"supported","claim_type":"verified","value":[{"plan":"Pro","price":19,"currency":"USD","period":"month"}],"statement":"Pro plans start at $19/month.","evidence":["q1"]}]}
{"plan_id":"plan_123","card":"usage","findings":[{"finding_id":"f2","question":"usage.retention_outcome","level":"deep","status":"not_found","statement":"No public retention data found.","sub_items":[{"id":"outcomes","status":"not_found","answer":"None is public."}],"search_scope":{"source_types":["community","review_sites","our_data"],"queries":["churn"]}}]}
```

## Parameters

### plan_id

From `confirm_teardown_plan`, on every call for that plan.

### card

Name of the card you work on, from `confirm_teardown_plan` or the main agent.

### evidence

Quotes and observations, up to 40.

### evidence[].ref

Your own id in this call (q1), never starting with e; for words of a post, its number (s3-7).

### evidence[].quote

One short passage copied word for word from the page at `url`: never translated, joined with an ellipsis or taken from a search snippet.

### evidence[].steps

For an `observation`: what you did and saw, one step per item, in the report's language, without tool names or status codes.

### evidence[].screenshot

Each new page costs credits: only for one the report should show.

### evidence[].logged_in

For an `observation`: whether any step shows only after signing in.

### evidence[].title

As it stands on the page, never made up.

### findings

Answers, up to 25. Send each as soon as it is settled.

### findings[].finding_id

Your own id; keep it when you send the finding again.

### findings[].base_version

Version of the answer this one replaces.

### findings[].question

Research item id, such as `pricing.plans`.

### findings[].status

`not_found` only when every required source was read; `uncertain` when one could not be and nothing else settles it.

### findings[].value

In the format of the research item. A list can go as JSON text.

### findings[].statement

The conclusion in one or two sentences, in English unless site and report are Chinese.

### findings[].evidence

Ids (e12), `ref`s of this call, or numbers of posts (s3-7).

### findings[].sub_items

Every one the item requires, when `level` is `deep`. If the list arrives empty, send it as JSON text in one string.

### findings[].derivation

How you worked it out, for `uncertain`, `estimated` and `inferred`.

### findings[].search_scope

Where you looked, for `not_found`.

### findings[].reason

Why it is `not_applicable`.

### wrap_up

What the card leaves behind, sent once at its end; {} when nothing.

### settle_leads

For the main agent: what becomes of each of `open_leads`; for `parked`, `note` says what it waits for.

## Local parameters

### evidence[].screenshot

Ignored: a self-hosted server takes no screenshots.
