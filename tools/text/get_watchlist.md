# get_watchlist

## Title

Inspect watched sites, operators, limits, and cost previews

## Description

Coming soon: until watchlists open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. List your watched sites and operators, monitoring items, active mute rules, slot limits, and monthly credit usage on Quiet Winners. Read-only and spends no credits.

Use this tool before changing watches so you can see which sites and operators are already tracked across projects (shared account-level items never double-charge), how many site slots (`limits`) and operator slots (`operator_slots`, tracked in a separate slot pool; Free accounts have no operator slots) are active or in swap cooldown, and what schedules are running. Operator watches use `target_type` `operator` and return `seed:<host>` in `target_key`, `watch_items[].site`, and `preview_cost.site` so operator merges never break active watches (inputs accept either a plain seed hostname or `seed:<host>`). Pass `project_id` to focus on watches linked to one project, or omit it to inspect the full account watchlist.

Pass `preview_cost` with `target_type` (`site` or `operator`), a target or seed `site`, and candidate `items` to calculate the monthly credit estimate (`weekly` runs 4 times per month, `biweekly` 2 times, `monthly` 1 time, and `event_driven` 0 scheduled runs per month) and obtain a short-lived `confirm_token`. Share `preview_cost.estimated_monthly_credits` and `balance_credits` with the user before calling `update_watchlist`.

Examples:
```json
{}
{"project_id":"01950000-0000-7000-8000-000000000001"}
{"preview_cost":{"target_type":"site","site":"example.com","items":[{"item_kind":"page_check","question":"pricing","frequency":"weekly"}]}}
{"preview_cost":{"target_type":"operator","site":"example.com","items":[{"item_kind":"operator_free_monitor","question":"operator_free_monitor","frequency":"event_driven"}]}}
```

## Parameters

### include_stopped

When true, include stopped site watches (including those still within swap cooldown). Defaults to false.

### preview_cost

Optional cost preview request for adding or changing watch items on one site. Returns an itemized monthly credit estimate and a short-lived `confirm_token` for `update_watchlist`.

### preview_cost.target_type

Target kind to watch: `site` (default) for a single website, or `operator` to monitor an operator via a seed site hostname (or existing `seed:<host>` key) in `site`, returned as `seed:<host>` in `preview_cost.site`.

### preview_cost.site

Target website hostname to preview watch costs for (or seed site hostname / `seed:<host>` key when `target_type` is `operator`). Any scheme or path is stripped by the server.

### preview_cost.items

List of watch items to estimate, each naming an `item_kind`, `question`, and `frequency`.

### preview_cost.items[].item_kind

Kind of monitoring item: `page_check` (such as `pricing`) or `question` for `site` watches, or `operator_free_monitor` / `operator_reverse_lookup` for `operator` watches.

### preview_cost.items[].question

For `page_check`, pass `pricing`. For `question`, pass a watchable registry question id (such as `traffic.visits` or `ads.libraries`). For `operator_free_monitor` or `operator_reverse_lookup`, pass `operator_free_monitor` or `operator_reverse_lookup` (the server also accepts and may return the operator check key form "__operator_free_monitor__" or "__operator_reverse_lookup__").

### preview_cost.items[].params_json

Optional query parameters required by parameterized on-demand questions (such as `traffic.rivals` or `social.mentions`).

### preview_cost.items[].params_json.host

Secondary or rival hostname parameter for the watched question.

### preview_cost.items[].params_json.keyword

Search keyword parameter for the watched question.

### preview_cost.items[].params_json.country

Two-letter ISO country code parameter for the watched question.

### preview_cost.items[].params_json.language

Language code parameter for the watched question.

### preview_cost.items[].params_json.name

Person, brand, or advertiser name parameter for the watched question.

### preview_cost.items[].params_json.url

Exact public page, store, or profile URL parameter for the watched question.

### preview_cost.items[].params_json.query

Search query text parameter for the watched question.

### preview_cost.items[].params_json.platform

Social platform parameter (`reddit` or `x`) for the watched question.

### preview_cost.items[].params_json.since

Earliest YYYY-MM-DD date to include in the watched question.

### preview_cost.items[].frequency

Desired check schedule: `weekly`, `biweekly`, `monthly`, or `event_driven` (for `operator_free_monitor`). Must not exceed the item or question's maximum allowed frequency.

### preview_cost.items[].monthly_credit_cap

Optional monthly credit spending ceiling for this watch item.
