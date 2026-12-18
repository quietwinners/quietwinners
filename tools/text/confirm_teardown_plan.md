# confirm_teardown_plan

## Title

Confirm, complete, cancel, or raise a plan

## Description

For the main agent: confirm a Quiet Winners teardown quote with `plan_token` to create the plan, reserve credits, and start automatic background data collection; complete an active plan after focused research finishes; cancel an active plan; or raise its credit cap. Spends credits on `confirm` and inside active plans; research subagents must never call this tool.

Call with `action` `confirm` only after the user approves the quote from `plan_teardown` (or directly if `quote.credits` is 0). Use `action` `complete` to close an active plan cleanly once automatic collection and focused research finish without saving a report (settling any open reservation while keeping all recorded findings in site research; retrying on an already-completed plan returns `completed` with `CACHED_RESULT`). Use `action` `cancel` to stop an active plan (unstarted sources are neither fetched nor charged; already-collected data is not refunded), or `action` `raise_cap` with `confirm_code` after user approval when `PLAN_CAP_REACHED` occurs. Never use `plan_token` to raise a cap.

Confirming returns `status` `collecting` with `plan_id`, `task_id`, `retry_after_seconds`, finalized `assignments`, `agent_triggered_sources`, `reserved_credits`, and `max_credits`. While automatic sources collect, inspect the target site's homepage and pricing page, then call `get_task_result` or `get_site_research` and dispatch `assignments`. Admission checks run first in the background; if the site is rejected, the task ends with `SITE_NOT_ACCEPTED`, closes the plan, and releases all reserved credits. If any automatic source fails, the finished task carries `PARTIAL_FAILURE` without charging for failed items; continue normally and retry overrideable sources via `query_data_source`.

Confirming the same `plan_token` again returns the first result without double charging while open, or `PLAN_CLOSED` once closed. If the quote rose, no credits are charged and `QUOTE_CHANGED` returns a fresh `plan_token` to reconfirm; an active plan for the same site returns `PLAN_ALREADY_ACTIVE` with its `plan_id` to resume. Once confirmed, calls inside the plan charge against `max_credits` without asking per call.

Examples:
```json
{"action":"confirm","plan_token":"pt_example_token"}
{"action":"complete","plan_id":"plan_123"}
{"action":"raise_cap","plan_id":"plan_123","confirm_code":"cc_example"}
{"action":"cancel","plan_id":"plan_123"}
```

## Local description

For the main agent: confirm a Quiet Winners teardown with `plan_token` on this self-hosted server to create the plan and start automatic background data collection; complete an active plan after focused research finishes; or cancel an active plan. Nothing here spends Quiet Winners credits; research subagents must never call this tool.

Call with `action` `confirm` right after `plan_teardown`. Use `action` `complete` to close an active plan cleanly once automatic collection and focused research finish without saving a report (all recorded findings stay in site research; retrying on an already-completed plan returns `completed` with `CACHED_RESULT`). Use `action` `cancel` to stop an active plan.

Confirming returns `status` `collecting` with `plan_id`, `task_id`, `retry_after_seconds`, finalized `assignments`, and `agent_triggered_sources`. While automatic sources collect, inspect the target site's homepage and pricing page, then call `get_task_result` and dispatch `assignments`. Admission checks run first; if the site is rejected, the task ends with `SITE_NOT_ACCEPTED` and closes the plan. The finished task lists each automatic source in `collected`, and a failed one carries a `note` with the reason, such as which keys would supply it. A failed source is a gap, not a blocker: continue normally.

Confirming the same `plan_token` again returns the first result while the plan is open, or `PLAN_CLOSED` once closed; an active plan for the same site returns `PLAN_ALREADY_ACTIVE` with its `plan_id` to resume.

Examples:
```json
{"action":"confirm","plan_token":"pt_example_token"}
{"action":"complete","plan_id":"plan_123"}
{"action":"cancel","plan_id":"plan_123"}
```

## Parameters

### action

Operation to perform: `confirm` (default; creates the plan and starts data collection using `plan_token`), `complete` (closes an active `plan_id` after automatic collection finishes, settling any open reservation without saving a report), `cancel` (stops an active `plan_id` so unstarted sources are not charged), or `raise_cap` (raises the cap on `plan_id` using `confirm_code` from `PLAN_CAP_REACHED` after user approval).

### plan_token

Signed quote token returned by `plan_teardown`. Required when `action` is `confirm`; pass unchanged and omit for `complete`, `cancel`, or `raise_cap`.

### plan_id

Plan id returned by an earlier `confirm` call. Required when `action` is `complete`, `cancel`, or `raise_cap`; omit when `action` is `confirm`.

### confirm_code

One-time confirmation code returned by `PLAN_CAP_REACHED`. Required when `action` is `raise_cap` after the user agrees to the proposed cap; omit otherwise.

## Local parameters

### action

Operation to perform: `confirm` (default; creates the plan and starts data collection using `plan_token`), `complete` (closes an active `plan_id` after automatic collection finishes, without saving a report), or `cancel` (stops an active `plan_id`). `raise_cap` does not apply on a self-hosted server, whose plans never spend credits.

### confirm_code

Not used on a self-hosted server, where `raise_cap` does not apply.
