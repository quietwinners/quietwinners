# get_site_research

## Title

Inspect a site's research

## Description

Read your private Quiet Winners site research for a site you are tearing down (or tore down earlier), including plan status, coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Each site keeps private research visible only to your account and reused across follow-up teardowns (leaderboard sites also include baseline traffic and registration data). Use this to resume an active plan after switching chats or compaction, inspect automatic data after `confirm_teardown_plan`, verify gaps before judging or saving, or load findings one chapter at a time while drafting. Use `get_teardown_report` for official published reports. Filter with `views` or `units` while drafting instead of pulling everything at once.

Default `detail` `gaps` returns `plan` status/spend, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), `auto_data` statuses (`empty` was looked up and has nothing; failed sources say why in `note`), and `available_blocks`, the only data blocks this site has enough data to draw. Pass `detail` `findings` for paginated `findings` (a `social.mentions` finding gives only how many posts it found), or `evidence` for the evidence you can quote and cite (`cursor`, `limit`). Hosted calls may also return read-only unverified leads in `related_brief`, including `related_brief.operator_clue` (`operator_slug`, `display_name`, `identity_tier`, `visible_site_count`, `link_tier`; ignore deprecated `related_brief.operators`); operator profile lookups (`get_operator_profile`) are coming soon, so do not offer them unprompted and verify original URLs before citing.

## Local description

Read the Quiet Winners site research this self-hosted server stores for a site, including plan status, coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Use this to resume an active plan after switching chats or compaction, inspect automatic data after `confirm_teardown_plan`, check gaps before judging or saving, or load findings one chapter at a time while drafting. Filter with `views` or `units` instead of pulling everything at once.

Default `detail` `gaps` returns `plan` status, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), `auto_data` statuses (`empty` was looked up and has nothing), and `available_blocks`, the only data blocks this site has enough data to draw. Failed sources say why in `note`: a key is missing (it names which), or a source could not be reached. Automatic data cannot be recorded by hand: add the key, or give the source a few minutes, then plan the site again to collect it. Pass `detail` `findings` for paginated `findings` (a `social.mentions` finding gives only how many posts it found), or `evidence` for the evidence you can quote and cite (`cursor`, `limit`).

## Parameters

### plan_id

Optional plan id from `confirm_teardown_plan`. Scopes `plan` and `coverage` gaps and spend to that plan.

### detail

Detail level: `gaps` (default; plan status, `coverage` gaps, `auto_data`, and `available_blocks`), `findings` (adds paginated `findings`), or `evidence` (your evidence for this site by number: who said it, where and when, up to 300 characters of the words, `has_media` when the server saved an image, and `check` `host_quoted_unverified` when the words were not found on their page).

### views

Optional report view ids (such as `one-pager`, `chapter-growth`, `scorecard`) limiting `coverage`, `findings`, and the `evidence` behind them to those views. Useful for drafting one chapter at a time: `findings` lists a view's own questions and the recorded data behind them, and on plans with chapters leaves other research to the chapter that covers it; `scorecard` lists scores only.

### units

Optional registry unit ids (such as `traffic`, `pricing`, `rivals`) limiting `coverage`, `findings`, and the `evidence` behind them to those units (plus usable recorded data). Omit for all units in scope.

### cursor

Opaque `next_cursor` token for the next page of `findings` or `evidence`. Omit on the first call.

### limit

Items per page, 20 by default: at most 50 `findings` or 100 pieces of `evidence`.
