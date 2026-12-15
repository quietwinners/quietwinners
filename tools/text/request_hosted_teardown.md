# request_hosted_teardown

## Title

Request a hosted teardown

## Description

Create a hosted teardown draft on Quiet Winners so our servers run a full teardown for a website when the user prefers not to run it with their own AI or lacks model quota. Writes a draft only and spends no credits. Each call creates a new draft that expires after 30 minutes (`expires_at`), so call it only when the user asks for a hosted teardown.

Use this tool when the user wants Quiet Winners to execute the teardown end-to-end. Share the returned `confirm_url` with the user so they can review the credit range, choose public or private visibility where offered, set a cap, and confirm on the web page; never try to confirm on their behalf. Do not use it to run a teardown with your own AI (use `plan_teardown`) or to read an existing official report (use `get_teardown_report`).

Calling this tool does not start the teardown or reserve credits; credits are reserved only when the user confirms on the web page and settled to actual usage up to their cap. Returns `confirm_url`, `expires_at`, `public_allowed` (true only for leaderboard sites without an official report; choosing public gives a lower credit range than private because the result joins the public Quiet Winners library), `price_range` (the credit range for a private standard order in the current `off_peak` or `peak` ordering period), `public_price_range` (the credit range for a public order, returned only when `public_allowed` is true), and `queue` (`pending_orders` and `max_pending`). Only `full` mode is supported (`quick` is not available). Fails with `HOSTED_UNAVAILABLE` when hosted ordering is closed or `HOSTED_QUEUE_FULL` at the pending order limit.

## Parameters

### mode

Teardown mode for the hosted order. Only `full` is supported; omit to use the default `full`.
