# update_watchlist

## Title

Add, edit, link, or stop watched sites and items

## Description

For the main agent: add, update, link, unlink, pause, or stop watched sites and recurring watch items on Quiet Winners. Spends credits over time when paid watch items are active, so always preview costs with `get_watchlist` (`preview_cost`) and get explicit user agreement before passing `confirm_token`.

Use `link_project_ids` and `unlink_project_ids` to adjust project links incrementally without overwriting other projects linked to the same shared account-level watch. When unlinking the last project from a non-pinned watch or monitoring item, pass `on_last_unlink` (`stop` or `keep_account_level`); otherwise the server returns `WATCH_LAST_UNLINK_ACTION_REQUIRED`. Choosing `stop` stops only the unlinked monitoring items when other active items or an account-level pin remain on the watched site (keeping the site slot active without cooldown and returning `PARTIAL_ITEMS_STOPPED`), or stops the entire watched site slot (entering swap cooldown if applicable) when no active items or pin remain.

Never call this tool in unattended or scheduled runs, and never pass a local project id to hosted cloud watches (`WATCH_LOCAL_PROJECT_NOT_ALLOWED`). For non-destructive actions such as archiving diffs, managing mute rules, or sending feedback, use `record_watch_feedback` instead.

Examples:
```json
{"action":"upsert","target_type":"site","site":"example.com","link_project_ids":["01950000-0000-7000-8000-000000000001"],"items":[{"item_kind":"page_check","question":"pricing","frequency":"weekly"}],"confirm_token":"tok_example"}
{"action":"upsert","site":"example.com","unlink_project_ids":["01950000-0000-7000-8000-000000000001"],"on_last_unlink":"stop"}
{"action":"stop","site":"example.com"}
```

## Parameters

### action

Watch operation to perform: `upsert` (default; add or update the watch, its items, or project links), `stop` (stop watching the site, starting swap cooldown if applicable), or `resume` (reactivate a stopped or paused watch; reactivating paid watch items resumes recurring credit billing and requires `confirm_token`).

### target_type

Target kind to watch. Currently supports only `site`.

### watch_id

Optional existing watch id from `get_watchlist` to disambiguate the target watch.

### account_pinned

When true, explicitly pins the site watch at the account level so it keeps running even without linked active projects. Pinning a watch with paused or dormant paid items resumes recurring credit billing and requires `confirm_token`. Set false to unpin.

### link_project_ids

Project ids to incrementally link to this watch and any listed items. Existing links to other projects are preserved. Linking an active project to paused or dormant paid watch items resumes recurring credit billing and requires a `confirm_token` from `get_watchlist` (`preview_cost`).

### unlink_project_ids

Project ids to incrementally unlink from this watch or listed items. Existing links to other projects are preserved.

### on_last_unlink

Required when unlinking the last project from a non-pinned watch or monitoring item: choose `stop` or `keep_account_level`. With `stop`, if other active items or an account-level pin remain on the site, only the unlinked monitoring items stop while the watched site slot stays active without cooldown (`PARTIAL_ITEMS_STOPPED`); if no active items or pin remain, the entire watched site slot stops and enters swap cooldown if applicable. With `keep_account_level`, unlinked items convert to account-level pinning and keep running (requires `confirm_token` when reactivating dormant paid items).

### items

Recurring monitoring items to add, update, or stop under this site watch.

### items[].item_kind

Whether this item monitors a public page check (`page_check`, such as `pricing`) or a registry data question (`question`).

### items[].question

For `page_check`, pass `pricing`. For `question`, pass a watchable registry question id (such as `traffic.visits` or `ads.libraries`).

### items[].params_json

Optional query parameters required by parameterized on-demand questions (such as `traffic.rivals` or `social.mentions`).

### items[].params_json.host

Secondary or rival hostname parameter for the watched question.

### items[].params_json.keyword

Search keyword parameter for the watched question.

### items[].params_json.country

Two-letter ISO country code parameter for the watched question.

### items[].params_json.language

Language code parameter for the watched question.

### items[].params_json.name

Person, brand, or advertiser name parameter for the watched question.

### items[].params_json.url

Exact public page, store, or profile URL parameter for the watched question.

### items[].params_json.query

Search query text parameter for the watched question.

### items[].params_json.platform

Social platform parameter (`reddit` or `x`) for the watched question.

### items[].params_json.since

Earliest YYYY-MM-DD date to include in the watched question.

### items[].frequency

Recurring check schedule (`weekly`, `biweekly`, or `monthly`). Required when creating a new item; must not exceed the question's maximum allowed frequency.

### items[].account_pinned

When true, pins this specific watch item at the account level so it runs even when no active project links it. Pinning a dormant paid item resumes recurring credit billing and requires `confirm_token`.

### items[].monthly_credit_cap

Optional monthly credit ceiling for this watch item. The item pauses automatically if the next scheduled run would exceed the cap.

### items[].stop

When true, stops only this watch item while leaving other items on the same site active. Defaults to false.

### confirm_token

Short-lived confirmation token returned by `get_watchlist` (`preview_cost`). Required when adding, increasing, or reactivating paid recurring watch items (including via `resume`, `account_pinned`, `link_project_ids`, or `keep_account_level` on paused or dormant items); share the quoted monthly cost with the user before passing it.
