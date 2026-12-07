# get_task_result

## Title

Fetch a background task result

## Description

Fetch the status or finished output of a slow Quiet Winners tool call using its `task_id`. Read-only and spends no credits.

Use this tool when a slow tool (`lookup_site_traffic`, `confirm_teardown_plan`, `query_data_source`, `record_findings`, `run_site_judgment`, or `save_teardown_report`) returns `status` `pending` with a `task_id` and your client does not handle MCP tasks natively. Do not confuse `task_id` with `plan_id` or `assignment_id`; a `task_id` identifies one background operation and expires after completion.

Returns `status` `pending` (with `retry_after_seconds`, optional `eta_seconds`, and `progress`), `done` (with `tool` and `result`), or `failed` (with `tool` and `error`). Wait at least `retry_after_seconds` before checking again—never poll continuously. While waiting on `confirm_teardown_plan` data collection, inspect the target site's homepage and pricing page first.

## Parameters

### task_id

Background task identifier returned by a slow tool call or `confirm_teardown_plan`. Not a `plan_id` or `assignment_id`.
