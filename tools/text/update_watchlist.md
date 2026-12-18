# update_watchlist

## Title

Add, edit, link, or stop watched sites, operators, and items

## Description

Coming soon: until watchlists open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. For the main agent: add, update, link, unlink, pause, or stop watched sites, operators, and monitoring items on Quiet Winners. Spends credits over time when paid items are active, so preview costs with `get_watchlist` (`preview_cost`) and get user agreement before passing `confirm_token`.

Set `target_type` to `site` (default) or `operator`. For `operator`, pass a seed site hostname or existing `seed:<host>` key in `site` (returned as `seed:<host>` in `site` so operator merges never break active watches) and use `operator_free_monitor` (`event_driven`) or `operator_reverse_lookup`. Operator watches use a separate slot pool (`OPERATOR_SLOT_LIMIT_REACHED`); Free accounts have no operator slots.

Adjust project links incrementally with `link_project_ids` and `unlink_project_ids`. Unlinking the last project from a non-pinned watch or item requires `on_last_unlink` (`stop` or `keep_account_level`, else `WATCH_LAST_UNLINK_ACTION_REQUIRED`). With `stop`, if other linked projects or account-level items/pins keep the watch active, only orphaned project-specific items stop (`PARTIAL_ITEMS_STOPPED`, no cooldown); otherwise the slot stops. Never call in unattended runs or pass local project ids (`WATCH_LOCAL_PROJECT_NOT_ALLOWED`). Use `record_watch_feedback` for archiving, mutes, or feedback.

Examples:
```json
{"action":"upsert","target_type":"site","site":"example.com","link_project_ids":["01950000-0000-7000-8000-000000000001"],"items":[{"item_kind":"page_check","question":"pricing","frequency":"weekly"}],"confirm_token":"tok_example"}
{"action":"upsert","target_type":"operator","site":"example.com","account_pinned":true,"items":[{"item_kind":"operator_free_monitor","question":"operator_free_monitor","frequency":"event_driven"}]}
{"action":"upsert","site":"example.com","unlink_project_ids":["01950000-0000-7000-8000-000000000001"],"on_last_unlink":"stop"}
{"action":"stop","site":"example.com"}
{"action":"stop","target_type":"operator","site":"example.com"}
```

## Parameters

### action

Watch operation to perform: `upsert` (default; add or update the watch, its items, or project links), `stop` (stop watching the site, starting swap cooldown if applicable), or `resume` (reactivate a stopped or paused watch; reactivating paid watch items resumes recurring credit billing and requires `confirm_token`).

### target_type

Target kind to watch: `site` (default) for a single website, or `operator` to monitor an operator's site portfolio via a seed site hostname (or `seed:<host>` key) in `site`; operator watches are returned with `site` set to `seed:<host>` so operator merges never break active watches.

### site

Target website hostname (such as example.com). When `target_type` is `operator`, pass a seed site hostname belonging to the operator (or an existing `seed:<host>` key); the server returns `seed:<host>` in `site`. Any scheme or path is stripped by the server.

### watch_id

Optional existing watch id from `get_watchlist` to disambiguate the target watch.

### account_pinned

When true, explicitly pins the site watch at the account level so it keeps running even without linked active projects. Pinning a watch with paused or dormant paid items resumes recurring credit billing and requires `confirm_token`. Set false to unpin.

### link_project_ids

Project ids to incrementally link to this watch and any listed items. Existing links to other projects are preserved. Linking an active project to paused or dormant paid watch items resumes recurring credit billing and requires a `confirm_token` from `get_watchlist` (`preview_cost`).

### unlink_project_ids

Project ids to incrementally unlink from this watch or listed items. Existing links to other projects are preserved.

### on_last_unlink

Required when unlinking the last project from a non-pinned watch or item: `stop` or `keep_account_level`. With `stop`, when other linked projects or account-level items or pins keep the watch active, only the unlinked monitoring items stop (`PARTIAL_ITEMS_STOPPED`, no slot cooldown); otherwise the entire watched site slot stops (or operator slot stops) and enters swap cooldown if applicable. With `keep_account_level`, unlinked items convert to account-level pinning (needs `confirm_token` to reactivate dormant paid items).

### items

Monitoring items to add, update, or stop under this site or operator watch.

### items[].item_kind

Kind of monitoring item: for `site` watches, `page_check` (such as `pricing`) or `question` (a watchable registry data question); for `operator` watches, `operator_free_monitor` (free event-driven portfolio monitoring) or `operator_reverse_lookup` (scheduled deep reverse-lookup refreshes).

### items[].question

For `page_check`, pass `pricing`. For `question`, pass a watchable registry question id (such as `traffic.visits` or `ads.libraries`). For `operator_free_monitor` or `operator_reverse_lookup`, pass `operator_free_monitor` or `operator_reverse_lookup` (the server also accepts and may return the operator check key form "__operator_free_monitor__" or "__operator_reverse_lookup__").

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

Check schedule: `weekly`, `biweekly`, `monthly`, or `event_driven` (for `operator_free_monitor`). Required when creating a new item; must not exceed the item or question's maximum allowed frequency.

### items[].account_pinned

When true, pins this specific watch item at the account level so it runs even when no active project links it. Pinning a dormant paid item resumes recurring credit billing and requires `confirm_token`.

### items[].monthly_credit_cap

Optional monthly credit ceiling for this watch item. The item pauses automatically if the next scheduled run would exceed the cap.

### items[].stop

When true, stops only this watch item while leaving other items on the same site active. Defaults to false.

### confirm_token

Short-lived confirmation token returned by `get_watchlist` (`preview_cost`). Required when adding, increasing, or reactivating paid recurring watch items (including via `resume`, `account_pinned`, `link_project_ids`, or `keep_account_level` on paused or dormant items); share the quoted monthly cost with the user before passing it.
