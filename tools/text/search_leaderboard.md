# search_leaderboard

## Title

Search the monthly leaderboard

## Description

Search the Quiet Winners monthly leaderboard of fast-growing websites, filter by category, growth engine, or market, or look up a single site's row. Read-only and spends no credits.

Use this tool when the user asks which websites are rising this month, wants fast-growing sites in a specific category, growth engine, or market, or asks whether a site appears on the leaderboard. Do not use it to fetch a site's monthly traffic history or domain age (use `lookup_site_traffic`), query paid sources inside a teardown plan (use `query_data_source`), or read an official teardown report (use `get_teardown_report`).

Call once without filters first to inspect the valid filter values returned in `facets`, then pass exact facet strings in `category`, `growth_engine`, or `market`. Returns `rows` (rank, hostname, summary, category, growth engine, market, monthly visits, `open` and `locked` flags, and whether an official report exists in `rows[].report.exists`), optional `site_status` when `site` is queried (`found`, `not_on_leaderboard`, `filtered_out`, or `not_visible` on free accounts without disclosing locked rows), `access` capabilities for the signed-in tier, `facets`, and `rows_today`.

Free accounts see only the `open` rows shown on the free web leaderboard page (up to 20 rows), with `locked` rows redacted; filtering or browsing past `issue` months requires a paid membership (`MEMBERSHIP_REQUIRED`). Returned rows count toward a daily account limit (`DAILY_ROW_LIMIT_REACHED`, after which all further `search_leaderboard` calls, including single-site lookups, are blocked until 00:00 UTC), and full bulk exports are not available through this tool.

## Parameters

### issue

Leaderboard issue month in YYYY-MM format (data month, such as `2026-11` for November traffic data). Omit to query the latest issue; past issues require a paid membership (`MEMBERSHIP_REQUIRED`).

### site

Optional target website hostname, such as example.com, to return only that site's row on the leaderboard. The server strips any scheme or path; omit to browse multiple rows.

### category

Optional category filter. Call once without filters and pass an exact value from `facets.category`; requires a paid membership (`MEMBERSHIP_REQUIRED`).

### growth_engine

Optional growth-engine filter. Call once without filters and pass an exact value from `facets.growth_engine`; requires a paid membership (`MEMBERSHIP_REQUIRED`).

### market

Optional market filter. Call once without filters and pass an exact value from `facets.market`; requires a paid membership (`MEMBERSHIP_REQUIRED`).
