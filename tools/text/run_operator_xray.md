# run_operator_xray

## Title

Run a confirmed deep operator reverse lookup

## Description

Coming soon: until operator lookups open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. For the main agent: execute a quoted deep reverse lookup on Quiet Winners for other live sites that share the operator's identifiers using a `quote_token` from `quote_operator_xray`. Cloud-only, requires a Pro or Max membership (`MEMBERSHIP_REQUIRED`), and spends credits, so always obtain a quote first, share `estimated_credits` and `balance_credits` with the user, and call this tool only after explicit user confirmation with `confirm` set to true.

This is a slow tool. It returns `status` `done` with `run_id`, `charged_credits`, `refunded_credits` (credits for any part of the lookup that could not run are returned automatically), `coverage` (`full` or `partial`; `partial` accompanies `PARTIAL_FAILURE`), and verified `candidate_sites` (`tier` `confirmed`, `likely`, or `possible`, `matched_signals`, `verified_reachable`, and `rationale`), or `status` `pending` with `task_id` and `retry_after_seconds`. When `pending`, wait at least `retry_after_seconds` and call `get_task_result` with `task_id` instead of calling again. Replaying the same `quote_token` returns the completed result with `CACHED_RESULT` (or the in-progress `pending` task status) without charging credits again.

Candidate discoveries are stored in your account's private overlay and can be reviewed later through `get_operator_profile`. Always present non-confirmed `candidate_sites` tiers transparently as Quiet Winners' assessment with their supporting signals and rationale. Never call this tool in unattended or scheduled runs. If `quote_token` has expired, the server returns `XRAY_TOKEN_EXPIRED` without charging credits so you can re-quote with `quote_operator_xray`.

Examples:
```json
{"quote_token":"xray_tok_example","confirm":true}
```

## Parameters

### quote_token

Short-lived quote token returned by `quote_operator_xray`. Required to bind the run to the quoted signals and credit estimate.

### confirm

Explicit confirmation flag; must be true. Pass true only after sharing the quote from `quote_operator_xray` with the user and receiving their agreement to spend credits.
