# get_site_knowledge_base

## Title

Inspect a site's knowledge base

## Description

Read your private Quiet Winners knowledge base for a site you are tearing down (or have torn down before), including active plan state, question coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Each site you tear down keeps its own private knowledge base visible only to your account, updated on demand as you run initial or follow-up teardowns (leaderboard sites also include baseline official data such as traffic and registration history). Use this tool to resume an active teardown after switching conversations or context compaction, inspect automatic data collected after `confirm_teardown_plan`, verify remaining gaps before running judgments or saving, or fetch findings one chapter at a time before drafting. Do not use it to read an official published teardown report (use `get_teardown_report`). When drafting a report, filter with `views` or `units` instead of pulling the entire knowledge base at once.

By default (`detail` `gaps`), returns `plan` status and spend, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), and `auto_data` statuses. Pass `detail` `findings` to also retrieve paginated `findings` (controlled by `cursor` and `limit`). Hosted responses may also include an optional read-only `related_brief` of unverified leads (read and verify original URLs before citing); local mode omits it.

## Parameters

### plan_id

Optional plan id returned by `confirm_teardown_plan`. When provided, `plan` and `coverage` report remaining gaps and spend against that plan's scope.

### detail

Level of detail to return: `gaps` (default, returns plan state, `coverage` gaps, and `auto_data` status only) or `findings` (also includes recorded findings, paginated with `cursor` and `limit`).

### views

Optional list of report view ids (such as `one-pager`, `chapter-growth`, `scorecard`) to restrict `coverage` and `findings` to the questions needed for those views. Use this to fetch one chapter at a time while drafting.

### units

Optional list of registry unit ids (such as `traffic`, `pricing`, `rivals`) to restrict `coverage` and `findings` to specific units. Omit to include all units in scope.

### cursor

Opaque `next_cursor` token from the previous response to fetch the next page of `findings` when `detail` is `findings`. Omit on the first call.

### limit

Maximum number of `findings` entries to return per page when `detail` is `findings`. Omit to use the default.
