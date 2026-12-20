# request_hosted_teardown

## Title

Request a hosted teardown

## Description

Coming soon: until hosted teardowns open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. Create a hosted teardown draft on Quiet Winners so our servers run a full teardown when the user would rather not run it with their own AI. Writes a draft only and spends no credits. Each call creates a new draft that expires after 30 minutes (`expires_at`), so call it only when asked.

Share `confirm_url` with the user so they can review the credit range, pick public or private visibility where offered, set a cap, and confirm on the web page; never confirm for them. Use `plan_teardown` for a self-run teardown or `get_teardown_report` for an existing official report.

Calling this does not start the run or reserve credits; credits reserve only when the user confirms on the web page and settle to actual spend up to their cap. Returns `confirm_url`, `expires_at`, `public_allowed` (true only for leaderboard sites without an official report; public runs cost less because the report joins the public library), `price_range` (private order range in the current `off_peak` or `peak` window), `public_price_range` (returned only when `public_allowed` is true), and `queue` (`pending_orders`, `max_pending`). Only `full` mode is supported. Returns `HOSTED_UNAVAILABLE` when ordering is closed or `HOSTED_QUEUE_FULL` at the pending limit.

## Parameters

### mode

Teardown mode for the hosted order. Only `full` is supported; omit to use `full`.
