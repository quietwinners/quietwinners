# update_watchlist

## Title

Add, edit, link, or stop watched sites, operators, and items

## Description

Coming soon: until watchlists open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. For the main agent: add, edit, link, unlink, pause, or stop watched sites, operators, and items on Quiet Winners. Active paid items spend credits over time, so preview costs via `get_watchlist` (`preview_cost`) and get user approval before passing `confirm_token`.

Set `target_type` to `site` (default) or `operator`. For `operator`, pass a seed hostname or `seed:<host>` in `site` (returned as `seed:<host>`) and use `operator_free_monitor` (`event_driven`) or `operator_reverse_lookup`; operator slots are pooled separately (`OPERATOR_SLOT_LIMIT_REACHED`, none on Free).

Edit project links incrementally via `link_project_ids` and `unlink_project_ids`. Unlinking the last project on a non-pinned watch needs `on_last_unlink` (`stop` or `keep_account_level`, else `WATCH_LAST_UNLINK_ACTION_REQUIRED`): `stop` halts only unlinked items when other links or pins keep the watch active (`PARTIAL_ITEMS_STOPPED`, no cooldown), else stops the slot. Never call in unattended runs or pass local project ids (`WATCH_LOCAL_PROJECT_NOT_ALLOWED`). Use `record_watch_feedback` for archive, mutes, or feedback.

Examples:
```json
{"action":"upsert","target_type":"site","site":"example.com","link_project_ids":["01950000-0000-7000-8000-000000000001"],"items":[{"item_kind":"page_check","question":"pricing","frequency":"weekly"}],"confirm_token":"tok_example"}
{"action":"upsert","target_type":"operator","site":"example.com","account_pinned":true,"items":[{"item_kind":"operator_free_monitor","question":"operator_free_monitor","frequency":"event_driven"}]}
{"action":"stop","site":"example.com"}
```

## Parameters

### action

Operation: `upsert` (default; add or edit watch, items, or project links), `stop` (stop watching and start cooldown if applicable), or `resume` (restart a stopped or paused watch; reactivating paid items resumes billing and needs `confirm_token`).

### target_type

Target kind: `site` (default) for one website, or `operator` via a seed hostname (or `seed:<host>`) in `site`, returned as `seed:<host>` so operator merges never break watches.

### site

Target hostname (such as example.com). For `operator`, pass a seed hostname or `seed:<host>`; the server returns `seed:<host>`. Any scheme or path is stripped.

### watch_id

Optional existing watch id from `get_watchlist` to pinpoint the watch.

### account_pinned

When true, pins the watch at the account level so it keeps running without linked active projects (pinning paused paid items resumes billing and needs `confirm_token`). Set false to unpin.

### link_project_ids

Project ids to link to this watch and listed items without disturbing other projects. Linking to paused paid items resumes billing and needs a `confirm_token` from `get_watchlist` (`preview_cost`).

### unlink_project_ids

Project ids to unlink from this watch or listed items without disturbing other projects.

### on_last_unlink

Required when unlinking the last project from a non-pinned watch or item: `stop` or `keep_account_level`. With `stop`, when other linked projects or account-level items or pins keep the watch active, only the unlinked monitoring items stop (`PARTIAL_ITEMS_STOPPED`, no slot cooldown); otherwise the entire watched site slot stops (or operator slot stops) and enters swap cooldown if applicable. With `keep_account_level`, unlinked items stay pinned at the account level (needs `confirm_token` to restart dormant paid items).

### items

Monitoring items to add, edit, or stop under this watch.

### items[].item_kind

Item kind: `page_check` (such as `pricing`) or `question` (watchable registry question) for `site` watches; `operator_free_monitor` (free event-driven) or `operator_reverse_lookup` (scheduled deep refresh) for `operator` watches.

### items[].question

Pass `pricing` for `page_check`, a watchable registry question id (such as `traffic.visits` or `ads.libraries`) for `question`, or `operator_free_monitor` / `operator_reverse_lookup` (also accepts `"__operator_free_monitor__"` / `"__operator_reverse_lookup__"`).

### items[].params_json

Optional parameters for parameterized on-demand questions (such as `traffic.rivals` or `social.mentions`).

### items[].params_json.host

Secondary or rival hostname for the watched question.

### items[].params_json.keyword

Search keyword for the watched question.

### items[].params_json.country

Two-letter ISO country code for the watched question.

### items[].params_json.language

Language code for the watched question.

### items[].params_json.name

Person, brand, or advertiser name for the watched question.

### items[].params_json.url

Exact public page, store, or profile URL for the watched question.

### items[].params_json.query

Search query text for the watched question.

### items[].params_json.platform

Platform to search for the watched question: `reddit`, `x`, `youtube`, `tiktok` or `hacker_news`.

### items[].params_json.since

Earliest YYYY-MM-DD date to include.

### items[].frequency

Check schedule: `weekly`, `biweekly`, `monthly`, or `event_driven` (for `operator_free_monitor`). Required for new items; must stay within the question's max frequency.

### items[].account_pinned

Pins this watch item at the account level so it runs without linked projects. Pinning a dormant paid item resumes billing and needs `confirm_token`.

### items[].monthly_credit_cap

Optional monthly credit cap for this item; pauses automatically if the next run would exceed it.

### items[].stop

When true, stops only this item while leaving other items on the same target active. Defaults to false.

### confirm_token

Short-lived token from `get_watchlist` (`preview_cost`). Required when adding, increasing, or reactivating paid watch items (including via `resume`, `account_pinned`, `link_project_ids`, or `keep_account_level`); share the monthly cost with the user first.
