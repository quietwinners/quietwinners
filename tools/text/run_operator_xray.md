# run_operator_xray

## Title

Run a confirmed deep operator reverse lookup

## Description

Coming soon: until operator lookups open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. For the main agent: run a quoted deep reverse lookup on Quiet Winners for other live sites sharing an operator's identifiers using `quote_token` from `quote_operator_xray`. Cloud-only, requires Pro or Max (`MEMBERSHIP_REQUIRED`), and spends credits — share the quote and balance in plain words and get explicit approval before calling with `confirm` true.

Slow tool: returns `status` `done` (`run_id`, `charged_credits`, `refunded_credits` for any part that could not run, `coverage` `full` or `partial` with `PARTIAL_FAILURE`, and verified `candidate_sites` with `tier`, `matched_signals`, `verified_reachable`, and `rationale`) or `status` `pending` (`task_id`, `retry_after_seconds` for `get_task_result`). Replaying the same `quote_token` returns the saved result (`CACHED_RESULT`) or active task without charging twice.

Discoveries save to your account's private overlay (`get_operator_profile`). Present non-confirmed `candidate_sites` as Quiet Winners' assessment with their evidence. Never call in scheduled or unattended runs. Expired tokens return `XRAY_TOKEN_EXPIRED` at zero charge; re-quote with `quote_operator_xray`.

Examples:
```json
{"quote_token":"xray_tok_example","confirm":true}
```

## Parameters

### quote_token

Short-lived token from `quote_operator_xray` binding this run to the quoted signals and credits.

### confirm

Explicit confirmation flag; must be true. Pass true only after sharing the quote and getting user approval.
