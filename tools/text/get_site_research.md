# get_site_research

## Title

Inspect a site's research

## Description

Read your private Quiet Winners site research for a site you are tearing down (or tore down earlier), including plan status, coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Each site keeps private research visible only to your account and reused across follow-up teardowns (leaderboard sites also include baseline traffic and registration data). Use this to resume an active plan after switching chats or compaction, inspect automatic data after `confirm_teardown_plan`, verify gaps before judging or saving, or load findings one chapter at a time while drafting. Use `get_teardown_report` for official published reports. Filter with `views` or `units` while drafting instead of pulling everything at once.

Default `detail` `gaps` returns `plan` status/spend, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), and `auto_data` statuses (`empty` was looked up and has nothing; failed sources may include a `note`). Pass `detail` `findings` for paginated `findings` (`cursor`, `limit`). Hosted calls may also return read-only unverified leads in `related_brief`, including `related_brief.operator_clue` (`operator_slug`, `display_name`, `identity_tier`, `visible_site_count`, `link_tier`; ignore deprecated `related_brief.operators`); operator profile lookups (`get_operator_profile`) are coming soon, so do not offer them unprompted and verify original URLs before citing.

## Local description

Read the Quiet Winners site research this self-hosted server stores for a site, including plan status, coverage, missing or expired items, automatic data status, and optionally recorded findings. Read-only and spends no credits.

Use this to resume an active plan after switching chats or compaction, inspect automatic data after `confirm_teardown_plan`, check gaps before judging or saving, or load findings one chapter at a time while drafting. Filter with `views` or `units` instead of pulling everything at once.

Default `detail` `gaps` returns `plan` status, `coverage` (`required`, `answered`, `missing`, `expired`, `not_tested`), and `auto_data` statuses (`empty` was looked up and has nothing); failed sources include a `note` naming which keys supply them. Automatic data cannot be recorded by hand: failed sources stay gaps until a key is added and the site is planned again. Pass `detail` `findings` for paginated `findings` (`cursor`, `limit`).

## Parameters

### plan_id

Optional plan id from `confirm_teardown_plan`. Scopes `plan` and `coverage` gaps and spend to that plan.

### detail

Detail level: `gaps` (default; plan status, `coverage` gaps, and `auto_data` only) or `findings` (adds paginated `findings` via `cursor` and `limit`).

### views

Optional report view ids (such as `one-pager`, `chapter-growth`, `scorecard`) limiting `coverage` and `findings` to those views (plus recorded data those questions can use, such as separately fetched backlinks). Useful for drafting one chapter at a time.

### units

Optional registry unit ids (such as `traffic`, `pricing`, `rivals`) limiting `coverage` and `findings` to those units (plus usable recorded data). Omit for all units in scope.

### cursor

Opaque `next_cursor` token for the next page of `findings` when `detail` is `findings`. Omit on the first call.

### limit

Maximum `findings` per page when `detail` is `findings`. Omit for the default.
