# get_account_credits

## Title

Check account credits and active plans

## Description

Check your Quiet Winners credit balance, membership tier, usage level, daily free traffic lookup count, active teardown plans, and purchased official reports. Read-only and spends no credits.

Call this before spending credits when you need the current balance, when the user asks how many credits or free lookups remain, or in a new chat to recover `active_plans` and their `plan_id` values. Tell the user up front if their balance falls short of a planned purchase or teardown.

Returns `balance` (total plus `batches` by kind: `signup`, `subscription`, `top_up`, `grant`, with expiry dates), `membership`, `usage_level` (`level`, `data_calls_per_minute`, `hosted_concurrency`), `this_month` spend, `traffic_lookups` (`used_today`, `daily_limit`, `months_of_history`), `active_plans`, and paginated `purchased_reports` (`cursor`, `limit` apply only to `purchased_reports`).

## Parameters

### cursor

Opaque `next_cursor` token from the previous response for the next page of `purchased_reports`. Omit on the first call.

### limit

Maximum `purchased_reports` entries per page. Omit for the default.
