# confirm_teardown_plan

## Title

Confirm, complete, cancel, or raise a plan

## Description

For the main agent: confirm a Quiet Winners teardown quote with `plan_token` to create the plan, reserve credits, and start automatic data collection; complete a focused plan; cancel an active plan; or raise its credit cap. Research subagents must never call this tool.

Use `action` `confirm` only after the user approves the quote from `plan_teardown` (or right away if `quote.credits` is 0). Use `complete` to close a `focus`-only plan once research finishes without saving a report (settling open reservations and keeping all findings; repeating returns `completed` with `CACHED_RESULT`). Use `cancel` to stop an active plan (unstarted sources are not charged; collected data is non-refundable), or `raise_cap` with `confirm_code` after user approval on `PLAN_CAP_REACHED`.

Confirming returns `status` `collecting` with `plan_id`, `task_id`, `cards`, `agent_triggered_sources`, `reserved_credits`, and `max_credits`. A card is one short job: the questions of one unit, with the method files to follow. `waits_for` names the cards whose answers it builds on; `step` is the resulting order. Read the homepage and pricing page while data collects, call `get_task_result`, then hand out every card that waits for nothing at once, one subagent each when `runner` is `subagent`. Small cards may be merged. Failed admission checks close the plan (`SITE_NOT_ACCEPTED`) and release all reserved credits. Failed automatic sources return `PARTIAL_FAILURE` at zero charge; continue normally.

Repeating the same `plan_token` returns the first result while open (`PLAN_CLOSED` once closed). Price increases charge nothing and return `QUOTE_CHANGED` with a fresh `plan_token`; an active plan for the same site returns `PLAN_ALREADY_ACTIVE`.

Examples:
```json
{"action":"confirm","plan_token":"pt_example_token"}
{"action":"complete","plan_id":"plan_123"}
{"action":"raise_cap","plan_id":"plan_123","confirm_code":"cc_example"}
{"action":"cancel","plan_id":"plan_123"}
```

## Local description

For the main agent: confirm a Quiet Winners teardown with `plan_token` on this self-hosted server to create the plan and start automatic data collection; complete a focused plan; or cancel an active plan. Spends no Quiet Winners credits; research subagents must never call this tool.

Use `action` `confirm` right after `plan_teardown`. Use `complete` to close a `focus`-only plan once research finishes without saving a report (all findings stay saved; repeating returns `completed` with `CACHED_RESULT`). Use `cancel` to stop an active plan.

Confirming returns `status` `collecting` with `plan_id`, `task_id`, `cards`, and `agent_triggered_sources`. A card is one short job: the questions of one unit, with the method files to follow. `waits_for` names the cards whose answers it builds on; `step` is the resulting order. Read the homepage and pricing page while data collects, call `get_task_result`, then hand out every card that waits for nothing at once, one subagent each when `runner` is `subagent`. Failed admission checks close the plan (`SITE_NOT_ACCEPTED`). The finished task lists each automatic source in `collected`; failed ones include a `note` (such as which keys supply it). Failed sources are gaps, not blockers: keep going.

Repeating the same `plan_token` returns the first result while open, or `PLAN_CLOSED` once closed; an active plan for the same site returns `PLAN_ALREADY_ACTIVE`.

Examples:
```json
{"action":"confirm","plan_token":"pt_example_token"}
{"action":"complete","plan_id":"plan_123"}
{"action":"cancel","plan_id":"plan_123"}
```

## Parameters

### action

Operation to run: `confirm` (default; creates the plan and starts collection with `plan_token`), `complete` (closes an active `plan_id` without saving a report and settles reservations), `cancel` (stops an active `plan_id` so unstarted sources are not charged), or `raise_cap` (raises the cap on `plan_id` with `confirm_code` from `PLAN_CAP_REACHED` after user approval).

### plan_token

Signed quote token from `plan_teardown`. Required when `action` is `confirm`; pass unchanged and omit for other actions.

### plan_id

Plan id from an earlier `confirm` call. Required for `complete`, `cancel`, and `raise_cap`; omit for `confirm`.

### confirm_code

One-time code from `PLAN_CAP_REACHED`. Required for `raise_cap` after the user approves the new cap; omit otherwise.

## Local parameters

### action

Operation to run: `confirm` (default; creates the plan and starts collection with `plan_token`), `complete` (closes an active `plan_id` without saving a report), or `cancel` (stops an active `plan_id`). `raise_cap` does not apply on a self-hosted server.

### confirm_code

Not used on a self-hosted server, where `raise_cap` does not apply.
