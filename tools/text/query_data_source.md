# query_data_source

## Title

Query a paid data source

## Description

For research subagents: query Quiet Winners paid data sources inside a confirmed teardown plan (requires an active `plan_id`; contacts external sources and spends credits).

Use for `agent_triggered_sources` once inputs are ready (e.g., `rivals.list` before `traffic.rivals`), prefilled `suggested_queries` from `record_findings`, or retrying an automatic source that failed or matched the wrong page or account (pass the exact URL or advertiser name). Batch `items` per call. Do not re-fetch automatic sources that already matched the right entity, and use `lookup_site_traffic` or `search_leaderboard` outside a plan.

`social.mentions` returns posts in full. `index` lists every post in one line each; `records` holds as many whole posts as fit one page, each followed by the comments read with it. Get the rest with `cursor`, or pass `refs` (free) for only the posts you want, with every comment read so far. Each post says how many of its comments nobody fetched: a Reddit post's `url` alone reads that thread. Cite a post or comment by its `ref` (such as s3-7) in `record_findings`. `not_covered` says what a search left out; counts are what the query fetched, never totals for a platform.

Bills per item — or per matching `country`/`language` batch for `demand_terms.volume` (batch same-country, same-language keywords in one call) — within `max_credits` (`PLAN_CAP_REACHED`); identical retries return `cached` free. Returns per-item `status` (`ok`, `cached`, `failed`, `rejected`), `summary`, `records`, `evidence_id`, and `plan` spend; slow calls return `pending` with `task_id` for `get_task_result`. Failed or rejected items charge nothing, say why in `summary`, and set `error_code`: `SOURCE_UNAVAILABLE`, `INTERNAL_ERROR`, `INVALID_ARGUMENTS`, or `SITE_RESTRICTED`.

Examples:
```json
{"plan_id":"plan_123","question":"traffic.rivals","items":[{"host":"rival-a.example"},{"host":"rival-b.example"}]}
{"plan_id":"plan_123","question":"demand_terms.volume","items":[{"keyword":"nutrition label maker","country":"US","language":"en"}]}
{"plan_id":"plan_123","question":"social.mentions","items":[{"query":"example.com","platform":"reddit","since":"2026-01-01"}]}
{"plan_id":"plan_123","question":"social.mentions","refs":["s1-4","s1-9"]}
```

## Local description

For research subagents: query on-demand data sources inside a confirmed Quiet Winners teardown plan on this self-hosted server (requires an active `plan_id`). Uses free public sources and configured user keys; never spends Quiet Winners credits.

Use for `agent_triggered_sources` once inputs are ready (e.g., `rivals.list` before `traffic.rivals`), prefilled `suggested_queries` from `record_findings`, or retrying a failed or mismatched automatic source (pass the exact URL or advertiser name). Batch multiple `items` per call, and skip automatic sources that already matched the right entity.

`social.mentions` returns posts in full. `index` lists every post in one line each; `records` holds as many whole posts as fit one page. Get the rest with `cursor`, or pass `refs` for only the posts you want. Cite a post by its `ref` (such as s3-7) in `record_findings`. `not_covered` says what a search left out; counts are what the query fetched, never totals for a platform.

Returns per-item `status` (`ok`, `cached`, `failed`, `rejected`), `summary`, `records`, and `evidence_id`; slow calls return `pending` with `task_id` for `get_task_result`. Failed or rejected items leave other items intact and set `error_code` (`SOURCE_UNAVAILABLE`, `INTERNAL_ERROR`, `INVALID_ARGUMENTS`, `SITE_RESTRICTED`). Uncovered items name the keys that would answer them in `summary`; items that would charge Quiet Winners credits fail with the quote so you can relay it to the main agent instead of spending.

Examples:
```json
{"plan_id":"plan_123","question":"traffic.rivals","items":[{"host":"rival-a.example"},{"host":"rival-b.example"}]}
{"plan_id":"plan_123","question":"social.mentions","items":[{"query":"example.com","platform":"hacker_news","since":"2026-01-01"}]}
```

## Parameters

### question

Source to query. On-demand: `traffic.rivals`, `social.founder_accounts`, `social.mentions` (posts and comments), `demand_terms.volume`. Retrying failed or mismatched automatic sources: `ads.libraries` (`name` or `url`), `store.metrics`, `store.pricing`, `store.versions` (store `url`), `social.company_accounts` (`url`), `team_data.headcount`, `team_data.distribution` (company `url`), `reviews_data.ratings` (review `url`).

### items

Batch of lookups for `question`. Pass only fields that source needs: `host` (`traffic.rivals`); `keyword`, `country`, `language` (`demand_terms.volume`); `name`, `url` (`social.founder_accounts`); `query`, `platform`, `since`, or a post's `url` alone (`social.mentions`); `url` (or `name` for `ads.libraries`) when fixing an automatic source.

### items[].host

Competitor hostname (such as rival-a.example). Used with `traffic.rivals` only.

### items[].keyword

Search keyword or phrase. Used with `demand_terms.volume`.

### items[].country

Two-letter uppercase ISO country code (such as US or GB). Used with `demand_terms.volume`.

### items[].language

BCP 47 language tag (such as en or ja). Used with `demand_terms.volume`.

### items[].name

Founder name (with `social.founder_accounts` alongside `url`), or advertiser name when fixing `ads.libraries`.

### items[].url

Founder homepage or social URL (with `social.founder_accounts` alongside `name`), a Reddit post to read with its comments (alone, with `social.mentions`), or exact page/account URL when fixing an automatic source.

### items[].query

Search string for community mentions: the product name without its domain suffix, the name plus refund or cancel, a rival, or how people describe the need. Used with `social.mentions`.

### items[].platform

Platform to search with `social.mentions`: `reddit` or `x`. `hacker_news` works on a self-hosted server only.

### items[].since

Earliest YYYY-MM-DD date for the mentions search. Used with `social.mentions`.

### refs

Posts `social.mentions` already returned for this site, by their short numbers (such as s1-4), instead of `items`. Returns each in full with every comment read so far; never charged.

### cursor

Opaque `next_cursor` token to paginate one item's `records`. Use with a single entry in `items`, or with the same `refs`; paginating existing records costs zero extra credits.

### limit

Maximum `records` per page when `items` has one entry. Omit for the default.

## Local parameters

### items[].platform

Platform to search with `social.mentions`: `hacker_news` is free; `reddit` and `x` need a provider key.

### cursor

Opaque `next_cursor` token to paginate one item's `records`. Use only when `items` has one entry.
