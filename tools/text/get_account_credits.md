# get_account_credits

## Title

Check account credits and active plans

## Description

Check your Quiet Winners credit balance, membership tier, usage level, daily free traffic lookup allowance, active teardown plans, and purchased official reports. Read-only and spends no credits.

Use this tool before any credit-spending action when you need the current balance, when the user asks how many credits or free lookups they have left, or after switching conversations to recover `active_plans` and their `plan_id` values. If the balance cannot cover an upcoming purchase or teardown, tell the user before asking to proceed.

Returns `balance` (total credits plus `batches` by kind—`signup`, `subscription`, `top_up`, `bonus`, `grant`—with expiration dates), `membership`, `usage_level` (`level`, `data_calls_per_minute`, `hosted_concurrency`), `this_month` spend, `traffic_lookups` (`used_today`, `daily_limit`, `months_of_history`), `active_plans`, and paginated `purchased_reports`. Pagination parameters (`cursor`, `limit`) apply only to `purchased_reports`.

## Parameters

### cursor

Opaque `next_cursor` token from the previous response to fetch the next page of `purchased_reports`. Omit on the first call.

### limit

Maximum number of `purchased_reports` entries to return per page. Omit to use the default.
