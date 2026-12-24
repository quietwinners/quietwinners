# confirm_teardown_plan

## Title

Confirm, complete, cancel, or raise a plan

## Description

Act on a Quiet Winners teardown plan. `action` says what to do:
- `confirm` with `plan_token`: creates the plan, reserves its credits and starts collecting data. Only after the user agrees to the quote of `plan_teardown`; at 0 credits with nothing `unfinished`, right away.
- `complete` with `plan_id`: closes a `focus`-only plan once its research is done, without a report. Every finding stays.
- `raise_cap` with `plan_id` and `confirm_code`: raises the credit cap after the user agrees (`PLAN_CAP_REACHED`).
- `cancel` with `plan_id`: stops the plan. Sources not started are not charged; collected data is not refunded.

For the main agent: research subagents never call this.

Confirming returns `status` `collecting` with `plan_id`, `task_id`, `cards`, `agent_triggered_sources`, `reserved_credits`, and `max_credits`. A card is one short job: the research items of one unit, with the method files to follow. `waits_for` names the cards whose answers it builds on; `step` is the resulting order. Read the homepage and pricing page while data collects, call `get_task_result`, then hand out every card that waits for nothing at once, one subagent each when `runner` is `subagent`. A site that fails the admission check closes the plan at no charge (`SITE_NOT_ACCEPTED`). Failed automatic sources are free.

It also ends the `unfinished` teardown the quote named: what that one had not collected is not charged, and its findings stay. If another conversation started or finished one since, you get `TEARDOWN_ELSEWHERE`.

Repeating a `plan_token` returns the first result while the plan is open, then `PLAN_CLOSED`; repeating a `complete` returns the first result with `CACHED_RESULT`. A price increase charges nothing and returns `QUOTE_CHANGED`.

Examples:
```json
{"action":"confirm","plan_token":"pt_example_token"}
{"action":"complete","plan_id":"plan_123"}
{"action":"raise_cap","plan_id":"plan_123","confirm_code":"cc_example"}
{"action":"cancel","plan_id":"plan_123"}
```

## Local description

Act on a Quiet Winners teardown plan on this self-hosted server. Spends no Quiet Winners credits. `action` says what to do:
- `confirm` with `plan_token`: creates the plan and starts collecting data. Call it right after `plan_teardown`, unless something is `unfinished`: then the user chooses first.
- `complete` with `plan_id`: closes a `focus`-only plan once its research is done, without a report. Every finding stays saved.
- `cancel` with `plan_id`: stops the plan.

For the main agent: research subagents never call this.

Confirming returns `status` `collecting` with `plan_id`, `task_id`, `cards`, and `agent_triggered_sources`. A card is one short job: the research items of one unit, with the method files to follow. `waits_for` names the cards whose answers it builds on; `step` is the resulting order. Read the homepage and pricing page while data collects, call `get_task_result`, then hand out every card that waits for nothing at once, one subagent each when `runner` is `subagent`. A site that fails the admission check closes the plan (`SITE_NOT_ACCEPTED`). The finished task lists each automatic source in `collected`; failed ones include a `note` (such as which keys supply it). Failed sources are gaps, not blockers: keep going.

Confirming ends the `unfinished` teardown of the site that the quote named; its findings stay. When another conversation started or finished one after the quote, nothing happens and you get `TEARDOWN_ELSEWHERE`.

Repeating a `plan_token` returns the first result while the plan is open, then `PLAN_CLOSED`; repeating a `complete` returns the first result with `CACHED_RESULT`.

Examples:
```json
{"action":"confirm","plan_token":"pt_example_token"}
{"action":"complete","plan_id":"plan_123"}
{"action":"cancel","plan_id":"plan_123"}
```

## Parameters

### action

Operation to run: `confirm` creates the plan and starts collection, `complete` closes a finished plan without a report, `cancel` stops one, and `raise_cap` raises its credit cap. Each takes the fields listed for it in the description.

### plan_token

Signed quote token from `plan_teardown`. Required when `action` is `confirm`; pass unchanged and omit for other actions.

### plan_id

Plan id from an earlier `confirm` call. Required for `complete`, `cancel`, and `raise_cap`; omit for `confirm`.

### confirm_code

One-time code from `PLAN_CAP_REACHED`, valid for 10 minutes. Required for `raise_cap` after the user approves the new cap; omit otherwise.

## Local parameters

### action

Operation to run: `confirm` creates the plan and starts collection, `complete` closes a finished plan without a report, and `cancel` stops one. `raise_cap` does not apply on a self-hosted server.

### confirm_code

Not used on a self-hosted server, where `raise_cap` does not apply.
