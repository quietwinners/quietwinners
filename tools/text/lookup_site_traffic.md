# lookup_site_traffic

## Title

Look up site traffic and age

## Description

Look up monthly visit history and domain registration date for any website on Quiet Winners without starting a teardown or spending credits. Read-only; contacts external sources and counts against your daily free lookup allowance.

Use this when the user only wants a site's traffic trend or domain age. Do not call it inside an active teardown plan (confirmed plans fetch traffic automatically without using this allowance; read it via `get_site_research`), for competitor traffic inside a plan (`query_data_source` with `traffic.rivals`), for other data such as ads or search terms (`query_site_data`, which spends credits), for leaderboards (`search_leaderboard`), or for teardowns (`plan_teardown`).

Returns `registered_on`, monthly `months` visits, `months_of_history` (depth varies by tier; custom date ranges are unsupported), optional `redirect_target` (with `DOMAIN_REDIRECTS` when `months` is empty because the domain redirects, without spending another lookup), and `lookups` (`counted` is false for same-day repeats or cache hits). Returns `SITE_RESTRICTED` if Quiet Winners does not analyze the site, `DAILY_FREE_LIMIT_REACHED` once the daily cap is hit, or `FREE_POOL_PAUSED` for unpaid accounts when the shared pool pauses. Slow calls return `pending` with `task_id` and `retry_after_seconds` for `get_task_result`.

## Parameters
