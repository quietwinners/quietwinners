# query_data_source

## Title

Query an on-demand paid source

## Description

For research subagents: query Quiet Winners on-demand paid data sources inside a confirmed teardown plan after discovering the required lookup parameters. Spends credits against the plan cap and contacts external sources; requires an active `plan_id`.

Use this tool only for sources listed in the plan's `agent_triggered_sources` after researching their inputs (for example, recording `rivals.list` before `traffic.rivals`), or pass prefilled `suggested_queries` returned by `record_findings`. Batch multiple `items` in one call. Do not query arbitrary sources (only the five listed `question` values are supported), do not re-fetch automatic sources already collected on confirm (read `get_site_dossier`), and do not use it for standalone traffic lookups (`lookup_site_traffic`) or leaderboard browsing (`search_leaderboard`).

Charges per item inside the plan without asking the user per call, subject to `max_credits` (`PLAN_CAP_REACHED`) and per-source item limits (`SOURCE_ITEM_LIMIT_REACHED`). Retrying identical parameters returns `cached` at zero charge; `failed` items charge nothing. Returns per-item `status` (`ok`, `cached`, `failed`, `rejected`), `summary`, `records`, `evidence_id`, and `plan` spend; slow calls return `pending` with `task_id` for `get_task_result`.

Examples:
```json
{"plan_id":"plan_123","question":"traffic.rivals","items":[{"host":"rival-one.com"},{"host":"rival-two.com"}]}
{"plan_id":"plan_123","question":"search.rankings","items":[{"keyword":"invoice generator","country":"US","language":"en"}]}
{"plan_id":"plan_123","question":"social.mentions","items":[{"query":"example.com","platform":"reddit"}]}
{"plan_id":"plan_123","question":"social.mentions","items":[{"query":"example.com","platform":"x","since":"2026-01-01"}]}
```

## Parameters

### question

On-demand paid source to query: `traffic.rivals` (competitor monthly visits), `search.rankings` (exact keyword rankings), `social.founder_accounts` (founder profiles and followers), `social.mentions` (Reddit or X mentions), or `demand_terms.volume` (category keyword search volume).

### items

Batch of lookup entries for the chosen `question`. Fill only the fields required by that source: `host` for `traffic.rivals`; `keyword`, `country`, and `language` for `search.rankings` and `demand_terms.volume`; `name` and `url` for `social.founder_accounts`; `query`, `platform`, and optional `since` for `social.mentions`.

### items[].host

Competitor website hostname (such as rival-one.com). Used only with `traffic.rivals`.

### items[].keyword

Search keyword or phrase to evaluate. Used with `search.rankings` and `demand_terms.volume`.

### items[].country

Two-letter uppercase ISO country code (such as US or GB). Used with `search.rankings` and `demand_terms.volume`.

### items[].language

BCP 47 language tag (such as en or ja). Used with `search.rankings` and `demand_terms.volume`.

### items[].name

Founder's name. Used with `social.founder_accounts` alongside `url`.

### items[].url

Founder's homepage or social profile URL. Used with `social.founder_accounts` alongside `name`.

### items[].query

Search query string for community mentions. Used with `social.mentions`.

### items[].platform

Social platform to search: `reddit` or `x`. Used with `social.mentions`.

### items[].since

Optional earliest date in YYYY-MM-DD format to bound the mentions search. Used with `social.mentions`; omit for the default window.

### cursor

Opaque `next_cursor` token to paginate a single item's `records`. Use only when `items` has one entry; paginating existing records charges no extra credits.

### limit

Maximum number of `records` to return per page when `items` has one entry. Omit to use the default.
