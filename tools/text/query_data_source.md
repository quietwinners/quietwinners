# query_data_source

## Title

Query a paid data source

## Description

For research subagents: query Quiet Winners paid data sources inside a confirmed teardown plan (requires an active `plan_id`; contacts external sources and spends credits).

Use for `agent_triggered_sources` once inputs are researched (e.g., `rivals.list` before `traffic.rivals`), prefilled `suggested_queries` from `record_findings`, or retrying an automatic source when `get_site_research` shows it failed or matched the wrong page or account (pass the exact URL or advertiser name). Batch multiple `items` per call. Only supported `question` values work; do not re-fetch automatic sources that already succeeded for the right entity, or use this for standalone traffic (`lookup_site_traffic`) or leaderboards (`search_leaderboard`).

Charges per item without re-asking the user, capped by `max_credits` (`PLAN_CAP_REACHED`) and per-source limits (`SOURCE_ITEM_LIMIT_REACHED`); identical retries return `cached` at zero charge. Returns per-item `status` (`ok`, `cached`, `failed`, `rejected`), `summary`, `records`, `evidence_id`, and `plan` spend; slow calls return `pending` with `task_id` for `get_task_result`. Items with `status` `failed` or `rejected` charge no credits, leave other items unaffected, and set `error_code`: `SOURCE_UNAVAILABLE` or `INTERNAL_ERROR` (source did not respond; retry later), `INVALID_ARGUMENTS` (parameters do not fit the source), or `SITE_RESTRICTED` (Quiet Winners does not analyze that site).

Examples:
```json
{"plan_id":"plan_123","question":"traffic.rivals","items":[{"host":"rival-one.com"},{"host":"rival-two.com"}]}
{"plan_id":"plan_123","question":"demand_terms.volume","items":[{"keyword":"invoice generator","country":"US","language":"en"}]}
{"plan_id":"plan_123","question":"social.mentions","items":[{"query":"example.com","platform":"reddit","since":"2026-01-01"}]}
{"plan_id":"plan_123","question":"social.mentions","items":[{"query":"example.com","platform":"x","since":"2026-01-01"}]}
```

## Local description

For research subagents: query on-demand data sources inside a confirmed Quiet Winners teardown plan on this self-hosted server (requires an active `plan_id`). Items go to free public sources and the data providers the user added keys for, and never spend Quiet Winners credits.

Use for `agent_triggered_sources` once inputs are researched (e.g., `rivals.list` before `traffic.rivals`), prefilled `suggested_queries` from `record_findings`, or retrying an automatic source when `get_site_research` shows it failed or matched the wrong page or account (pass the exact URL or advertiser name). Batch multiple `items` per call. Only supported `question` values work; do not re-fetch automatic sources that already succeeded for the right entity.

Returns per-item `status` (`ok`, `cached`, `failed`, `rejected`), `summary`, `records`, and `evidence_id`; slow calls return `pending` with `task_id` for `get_task_result`. Items with `status` `failed` or `rejected` leave other items unaffected and set `error_code`: `SOURCE_UNAVAILABLE` or `INTERNAL_ERROR` (source did not respond; retry later), `INVALID_ARGUMENTS` (parameters do not fit the source), or `SITE_RESTRICTED` (Quiet Winners does not analyze that site). An item no key covers fails with a `summary` that names the keys that would answer it. An item a Quiet Winners data key would charge for fails with the credits it needs: report that number to the main agent instead of spending.

Examples:
```json
{"plan_id":"plan_123","question":"traffic.rivals","items":[{"host":"rival-one.com"},{"host":"rival-two.com"}]}
{"plan_id":"plan_123","question":"social.mentions","items":[{"query":"example.com","platform":"hacker_news","since":"2026-01-01"}]}
```

## Parameters

### question

Source to query. On-demand: `traffic.rivals` (rival visits), `social.founder_accounts` (founder profiles), `social.mentions` (Reddit/X mentions), `demand_terms.volume` (search volume). Automatic-source corrections when auto-fetch failed or matched the wrong entity: `ads.libraries` (`name` or `url`), `store.metrics`, `store.pricing`, `store.versions` (store `url`), `social.company_accounts` (account `url`), `team_data.headcount`, `team_data.distribution` (company `url`), `reviews_data.ratings` (review `url`).

### items

Batch of lookup entries for the chosen `question`. Fill only the fields required by that source: `host` for `traffic.rivals`; `keyword`, `country`, and `language` for `demand_terms.volume`; `name` and `url` for `social.founder_accounts`; `query`, `platform`, and `since` for `social.mentions`. Correcting an automatic source takes `url` (`ads.libraries` also accepts `name`).

### items[].host

Competitor website hostname (such as rival-one.com). Used only with `traffic.rivals`.

### items[].keyword

Search keyword or phrase to evaluate. Used with `demand_terms.volume`.

### items[].country

Two-letter uppercase ISO country code (such as US or GB). Used with `demand_terms.volume`.

### items[].language

BCP 47 language tag (such as en or ja). Used with `demand_terms.volume`.

### items[].name

Founder's name (with `social.founder_accounts` alongside `url`), or advertiser name when correcting `ads.libraries`.

### items[].url

Founder's homepage or social profile URL (with `social.founder_accounts` alongside `name`), or the exact page or account URL when correcting an automatic source.

### items[].query

Search query string for community mentions. Used with `social.mentions`.

### items[].platform

Social platform to search: `reddit` or `x`. Used with `social.mentions`.

### items[].since

Earliest date in YYYY-MM-DD format to bound the mentions search. Required with `social.mentions`.

### cursor

Opaque `next_cursor` token to paginate a single item's `records`. Use only when `items` has one entry; paginating existing records charges no extra credits.

### limit

Maximum number of `records` to return per page when `items` has one entry. Omit to use the default.

## Local parameters

### cursor

Opaque `next_cursor` token to paginate a single item's `records`. Use only when `items` has one entry.
