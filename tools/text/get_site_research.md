# get_site_research

## Title

Inspect a site's research

## Description

Read your private Quiet Winners site research for a site you are tearing down (or have torn down before), including active plan state, question coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Each site you tear down keeps its own private site research visible only to your account, updated on demand as you run initial or follow-up teardowns (leaderboard sites also include baseline official data such as traffic and registration history). Use this tool to resume an active teardown after switching conversations or context compaction, inspect automatic data collected after `confirm_teardown_plan`, verify remaining gaps before running judgments or saving, or fetch findings one chapter at a time before drafting. Do not use it to read an official published teardown report (use `get_teardown_report`). When drafting a report, filter with `views` or `units` instead of pulling all site research at once.

By default (`detail` `gaps`), returns `plan` status and spend, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), and `auto_data` statuses; a failed source can carry a `note` with the reason. Pass `detail` `findings` to also retrieve paginated `findings` (controlled by `cursor` and `limit`). Hosted responses may also include an optional read-only `related_brief` of unverified leads, which can carry `related_brief.operator_clue` (`operator_slug`, `display_name`, `identity_tier`, `visible_site_count`, `link_tier`; `related_brief.operators` is reserved and deprecated, so read `related_brief.operator_clue` instead). Call `get_operator_profile` for full operator profile details, and verify original URLs before citing.

## Local description

Read the Quiet Winners site research this self-hosted server keeps for a site you are tearing down (or have torn down before), including active plan state, question coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Each site you tear down keeps its own site research on this server, updated as you run initial or follow-up teardowns. Use this tool to resume an active teardown after switching conversations or context compaction, inspect automatic data collected after `confirm_teardown_plan`, verify remaining gaps before running judgments or saving, or fetch findings one chapter at a time before drafting. When drafting a report, filter with `views` or `units` instead of pulling all site research at once.

By default (`detail` `gaps`), returns `plan` status, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), and `auto_data` statuses; a failed source carries a `note` with the reason, such as which keys would supply it. Automatic data cannot be recorded by hand: a failed source stays a gap until a key is added and the site is planned again. Pass `detail` `findings` to also retrieve paginated `findings` (controlled by `cursor` and `limit`).

## Parameters

### plan_id

Optional plan id returned by `confirm_teardown_plan`. When provided, `plan` and `coverage` report remaining gaps and spend against that plan's scope.

### detail

Level of detail to return: `gaps` (default, returns plan state, `coverage` gaps, and `auto_data` status only) or `findings` (also includes recorded findings, paginated with `cursor` and `limit`).

### views

Optional list of report view ids (such as `one-pager`, `chapter-growth`, `scorecard`) to restrict `coverage` and `findings` to the questions needed for those views; `findings` also lists recorded data those questions can draw on, such as backlinks fetched separately. Use this to fetch one chapter at a time while drafting.

### units

Optional list of registry unit ids (such as `traffic`, `pricing`, `rivals`) to restrict `coverage` and `findings` to specific units; `findings` also lists recorded data their questions can draw on. Omit to include all units in scope.

### cursor

Opaque `next_cursor` token from the previous response to fetch the next page of `findings` when `detail` is `findings`. Omit on the first call.

### limit

Maximum number of `findings` entries to return per page when `detail` is `findings`. Omit to use the default.
