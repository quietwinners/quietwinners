# search_leaderboard

## Title

Search the monthly leaderboard

## Description

Search the Quiet Winners monthly leaderboard of fast-growing websites, filter by category, growth engine, or market, or check one site's row. Read-only and spends no credits.

Use this when the user asks which sites are rising this month, wants growing sites in a category, engine, or market, or checks whether a site made the leaderboard. Use `lookup_site_traffic` for traffic history or domain age, `query_data_source` for paid sources inside a plan, and `get_teardown_report` for official reports.

Call once without filters first to inspect valid values in `facets`, then pass exact facet strings in `category`, `growth_engine`, or `market`. Returns `rows` (rank, hostname, summary, category, growth engine, market, monthly visits, `growth_pct` over the month before as a percentage (34 is 34%), `open`/`locked` flags, `rows[].report.exists`), optional `site_status` when `site` is passed (`found`, `not_on_leaderboard`, `filtered_out`, or `not_visible` on free accounts without exposing locked rows), `access`, `facets`, and `rows_today`.

Free accounts see only the `open` rows shown on the free web leaderboard (up to 20 rows) with `locked` rows hidden; filters and past `issue` months require a paid membership (`MEMBERSHIP_REQUIRED`). Returned rows count toward a daily cap (`DAILY_ROW_LIMIT_REACHED`, blocking all further `search_leaderboard` calls including single-site checks until 00:00 UTC); full bulk exports are not supported.

## Parameters

### issue

Leaderboard issue month in YYYY-MM format (data month, such as `2026-11` for November traffic). Omit for the latest issue; past issues require a paid membership (`MEMBERSHIP_REQUIRED`).

### site

Optional target hostname, such as example.com, to return only that site's row. Any scheme or path is stripped; omit to browse multiple rows.

### category

Optional category filter. Read exact values from `facets.category` first; requires a paid membership (`MEMBERSHIP_REQUIRED`).

### growth_engine

Optional growth-engine filter. Read exact values from `facets.growth_engine` first; requires a paid membership (`MEMBERSHIP_REQUIRED`).

### market

Optional market filter. Read exact values from `facets.market` first; requires a paid membership (`MEMBERSHIP_REQUIRED`).
