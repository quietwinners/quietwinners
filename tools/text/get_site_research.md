# get_site_research

## Title

Inspect a site's research

## Description

Read your private Quiet Winners site research for a site you are tearing down (or tore down earlier), including plan status, coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Each site keeps private research visible only to your account and reused across follow-up teardowns (leaderboard sites also include baseline traffic and registration data). Use this to resume an active plan after switching chats or compaction, inspect automatic data after `confirm_teardown_plan`, verify gaps before judging or saving, or load findings one chapter at a time while drafting. Use `get_teardown_report` for official published reports. Filter with `views` or `units` while drafting instead of pulling everything at once.

Default `detail` `gaps` returns `plan` status/spend, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), and `auto_data` statuses (failed sources say why in `note`). Pass `detail` `findings` for paginated `findings` (`cursor`, `limit`); a `social.mentions` finding gives only how many posts it found. Hosted calls may also return read-only unverified leads in `related_brief`, including `related_brief.operator_clue` (`operator_slug`, `display_name`, `identity_tier`, `visible_site_count`, `link_tier`; ignore deprecated `related_brief.operators`); operator profile lookups (`get_operator_profile`) are coming soon, so do not offer them unprompted and verify original URLs before citing.

## Local description

Read the Quiet Winners site research this self-hosted server stores for a site, including plan status, coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Use this to resume an active plan after switching chats or compaction, inspect automatic data after `confirm_teardown_plan`, check gaps before judging or saving, or load findings one chapter at a time while drafting. Filter with `views` or `units` instead of pulling everything at once.

Default `detail` `gaps` returns `plan` status, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), and `auto_data` statuses; failed sources say why in `note`: a key is missing (it names which), or a source could not be reached. Automatic data cannot be recorded by hand: add the key, or give the source a few minutes, then plan the site again to collect it. Pass `detail` `findings` for paginated `findings` (`cursor`, `limit`); a `social.mentions` finding gives only how many posts it found.

## Parameters

### plan_id

Optional plan id from `confirm_teardown_plan`. Scopes `plan` and `coverage` gaps and spend to that plan.

### detail

Detail level: `gaps` (default; plan status, `coverage` gaps, and `auto_data` only) or `findings` (adds paginated `findings` via `cursor` and `limit`).

### views

Optional report view ids (such as `one-pager`, `chapter-growth`, `scorecard`) limiting `coverage` and `findings` to those views. Useful for drafting one chapter at a time: `findings` lists a view's own questions and the recorded data behind them, and on plans with chapters leaves other research to the chapter that covers it; `scorecard` lists scores only.

### units

Optional registry unit ids (such as `traffic`, `pricing`, `rivals`) limiting `coverage` and `findings` to those units (plus usable recorded data). Omit for all units in scope.

### cursor

Opaque `next_cursor` token for the next page of `findings` when `detail` is `findings`. Omit on the first call.

### limit

Maximum `findings` per page when `detail` is `findings`. Omit for the default.
