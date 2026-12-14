# lookup_site_traffic

## Title

Look up site traffic and age

## Description

Look up monthly visit history and domain registration date for any website on Quiet Winners without starting a teardown plan or spending credits. Read-only, contacts external sources, and counts against your daily free lookup allowance.

Use this tool when the user only asks for a site's traffic trend or when its domain was registered. Do not use it inside an active teardown plan (confirmed plans fetch full traffic data automatically without using this daily allowance; read it with `get_site_research`), to check competitor traffic inside a plan (use `query_data_source` with `traffic.rivals`), to browse the leaderboard (use `search_leaderboard`), or to run a teardown (use `plan_teardown`).

Returns `registered_on`, monthly `months` visit counts, `months_of_history` (history depth depends on your membership tier; arbitrary date windows are not supported), optional `redirect_target` (returned with the `DOMAIN_REDIRECTS` notice when `months` is empty and the queried domain redirects to another domain, without automatically spending another lookup), and `lookups` (`counted` is false when looking up the same site again on the same day or on a cache hit). Fails with `SITE_RESTRICTED` if Quiet Winners does not analyze the site, `DAILY_FREE_LIMIT_REACHED` once the daily allowance is used, or `FREE_POOL_PAUSED` for unpaid accounts when the shared free pool pauses. If a lookup cannot finish right away, it returns `status` `pending` with a `task_id` and `retry_after_seconds`; retrieve the finished result with `get_task_result`.

## Parameters
