# get_watchlist

## Title

Inspect watched sites, items, limits, and cost previews

## Description

List your watched sites, recurring watch items, active mute rules, slot limits, and monthly credit usage on Quiet Winners. Read-only and spends no credits.

Use this tool before changing watches so you can see which sites are already tracked across projects (shared account-level items never double-charge), how many site slots are active or in swap cooldown, and what schedules are running. Pass `project_id` to focus on watches linked to one project, or omit it to inspect the full account watchlist.

Pass `preview_cost` with a target `site` and candidate `items` to calculate the fixed-schedule monthly credit estimate (`weekly` runs 4 times per month, `biweekly` 2 times, `monthly` 1 time) and obtain a short-lived `confirm_token`. Share `preview_cost.estimated_monthly_credits` and `balance_credits` with the user before calling `update_watchlist`.

Examples:
```json
{}
{"project_id":"01950000-0000-7000-8000-000000000001"}
{"preview_cost":{"target_type":"site","site":"example.com","items":[{"item_kind":"page_check","question":"pricing","frequency":"weekly"}]}}
```

## Parameters

### include_stopped

When true, include stopped site watches (including those still within swap cooldown). Defaults to false.

### preview_cost

Optional cost preview request for adding or changing watch items on one site. Returns an itemized monthly credit estimate and a short-lived `confirm_token` for `update_watchlist`.

### preview_cost.target_type

Target kind to watch. Currently supports only `site`.

### preview_cost.site

Target website hostname to preview watch costs for. Any scheme or path is stripped by the server.

### preview_cost.items

List of watch items to estimate, each naming an `item_kind`, `question`, and `frequency`.

### preview_cost.items[].item_kind

Whether this item monitors a public page check (`page_check`, such as `pricing`) or a registry data question (`question`).

### preview_cost.items[].question

For `page_check`, pass `pricing`. For `question`, pass a watchable registry question id (such as `traffic.visits` or `ads.libraries`).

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

Desired recurring check schedule (`weekly`, `biweekly`, or `monthly`). Must not exceed the question's maximum allowed frequency.

### preview_cost.items[].monthly_credit_cap

Optional monthly credit spending ceiling for this watch item.
