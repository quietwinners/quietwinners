# run_operator_xray

## Title

Run a confirmed deep operator reverse lookup

## Description

For the main agent: execute a quoted deep operator reverse lookup on Quiet Winners across configured external reverse-lookup providers using a `quote_token` from `quote_operator_xray`. Cloud-only and spends credits, so always obtain a quote first, share `estimated_credits` and `balance_credits` with the user, and call this tool only after explicit user confirmation with `confirm` set to true.

Returns `run_id`, `charged_credits`, `refunded_credits` (any unused or failed-source credits returned automatically), `sources_used_count`, and verified `candidate_sites` with `tier` (`confirmed`, `likely`, or `possible`), `matched_signals`, `verified_reachable`, and `rationale`. Candidate discoveries are stored in your account's private overlay and can be reviewed later through `get_operator_profile`.

Never call this tool in unattended or scheduled runs. If `quote_token` has expired, the server returns `XRAY_TOKEN_EXPIRED` without charging credits so you can re-quote with `quote_operator_xray`.

Examples:
```json
{"quote_token":"xray_tok_example","confirm":true}
```

## Parameters

### quote_token

Short-lived quote token returned by `quote_operator_xray`. Required to bind the run to the quoted signals and credit estimate.

### confirm

Explicit confirmation flag; must be true. Pass true only after sharing the quote from `quote_operator_xray` with the user and receiving their agreement to spend credits.
