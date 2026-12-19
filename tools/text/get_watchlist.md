# get_watchlist

## Title

Inspect watched sites, operators, limits, and cost previews

## Description

Coming soon: until watchlists open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. List watched sites and operators, monitoring items, mute rules, slot limits, and monthly credit usage on Quiet Winners. Read-only and spends no credits.

Call this before editing watches to check what is already tracked across projects (shared account-level items never double-charge), how many site slots (`limits`) and operator slots (`operator_slots`, separate pool; Free accounts have none) are active or in cooldown, and what schedules run. Operator watches use `target_type` `operator` and return `seed:<host>` in `target_key`, `watch_items[].site`, and `preview_cost.site` so merges never break watches (inputs accept a plain hostname or `seed:<host>`). Pass `project_id` for one project, or omit it for the full account.

Pass `preview_cost` with `target_type`, target or seed `site`, and candidate `items` to estimate monthly credits (`weekly` = 4 runs/month, `biweekly` = 2, `monthly` = 1, `event_driven` = 0) and get a short-lived `confirm_token`. Share `preview_cost.estimated_monthly_credits` and `balance_credits` in plain words before calling `update_watchlist`.

Examples:
```json
{}
{"project_id":"01950000-0000-7000-8000-000000000001"}
{"preview_cost":{"target_type":"site","site":"example.com","items":[{"item_kind":"page_check","question":"pricing","frequency":"weekly"}]}}
{"preview_cost":{"target_type":"operator","site":"example.com","items":[{"item_kind":"operator_free_monitor","question":"operator_free_monitor","frequency":"event_driven"}]}}
```

## Parameters

### include_stopped

Include stopped watches (including those in swap cooldown). Defaults to false.

### preview_cost

Optional cost preview for adding or editing watch items on one target. Returns an itemized monthly estimate and short-lived `confirm_token` for `update_watchlist`.

### preview_cost.target_type

Target kind: `site` (default) for one website, or `operator` using a seed hostname (or `seed:<host>`) in `site`, returned as `seed:<host>` in `preview_cost.site`.

### preview_cost.site

Target hostname to preview (or seed hostname / `seed:<host>` when `target_type` is `operator`). Any scheme or path is stripped.

### preview_cost.items

Watch items to estimate, each with `item_kind`, `question`, and `frequency`.

### preview_cost.items[].item_kind

Item kind: `page_check` (such as `pricing`) or `question` for `site` watches, or `operator_free_monitor` / `operator_reverse_lookup` for `operator` watches.

### preview_cost.items[].question

Pass `pricing` for `page_check`, a watchable registry question id (such as `traffic.visits` or `ads.libraries`) for `question`, or `operator_free_monitor` / `operator_reverse_lookup` (also accepts `"__operator_free_monitor__"` / `"__operator_reverse_lookup__"`).

### preview_cost.items[].params_json

Optional parameters for parameterized on-demand questions (such as `traffic.rivals` or `social.mentions`).

### preview_cost.items[].params_json.host

Secondary or rival hostname for the watched question.

### preview_cost.items[].params_json.keyword

Search keyword for the watched question.

### preview_cost.items[].params_json.country

Two-letter ISO country code for the watched question.

### preview_cost.items[].params_json.language

Language code for the watched question.

### preview_cost.items[].params_json.name

Person, brand, or advertiser name for the watched question.

### preview_cost.items[].params_json.url

Exact public page, store, or profile URL for the watched question.

### preview_cost.items[].params_json.query

Search query text for the watched question.

### preview_cost.items[].params_json.platform

Social platform (`reddit` or `x`) for the watched question.

### preview_cost.items[].params_json.since

Earliest YYYY-MM-DD date to include.

### preview_cost.items[].frequency

Desired schedule: `weekly`, `biweekly`, `monthly`, or `event_driven` (for `operator_free_monitor`), within the question's max frequency.

### preview_cost.items[].monthly_credit_cap

Optional monthly credit cap for this watch item.
