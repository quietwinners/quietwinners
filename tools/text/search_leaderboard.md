# search_leaderboard

## Title

Search the monthly leaderboard

## Description

Search the Quiet Winners monthly leaderboard of fast-growing websites, filter by category, growth engine, or market, sort it, or check one site's row. Read-only and spends no credits.

Use this when the user asks which sites are rising this month, wants growing sites in a category, engine, or market, or checks whether a site made the leaderboard. Use `lookup_site_traffic` for traffic history or domain age, `query_data_source` for paid sources inside a plan, and `get_teardown_report` for official reports.

Call once without filters first to inspect valid values in `facets`, then pass exact facet strings in `category`, `growth_engine`, or `market`. Returns `rows` (rank, hostname, summary, category, growth engine, market, monthly visits, `visits_gained` and `growth_pct` over the month before (34 is 34%), registration date, revenue for sites with an official report, `open`/`locked` flags, `rows[].report.exists`), optional `site_status` when `site` is passed (`found`, `not_on_leaderboard`, `filtered_out`, or `not_visible` on free accounts without exposing locked rows), `access`, `facets`, and `rows_today`.

`rank` is an overall pick, not a ranking by growth or by traffic: before you say which sites grew the most or are the largest, set `sort`.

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

### sort

Field to sort by, highest or newest first; rows without that value come last. The default `rank` is the leaderboard's own order. Use `visits_gained` for the most visits gained in the month, the usual answer to which sites are growing fastest; `growth_pct` for the steepest growth, which favors sites that had almost no visits the month before; `monthly_visits` for the largest sites; `monthly_revenue_usd` for the top earners (only sites with an official report have it); or `registered_on` for the newest domains. Free accounts sort only the rows they can see.
