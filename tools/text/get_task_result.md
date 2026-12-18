# get_task_result

## Title

Fetch a background task result

## Description

Fetch the status or finished output of a slow Quiet Winners tool call using its `task_id`. Read-only and spends no credits.

Use this tool when a slow tool (`lookup_site_traffic`, `query_data_source`, `query_site_data`, `record_findings`, `run_site_judgment`, `save_teardown_report`, or `run_operator_xray`) returns `status` `pending` with a `task_id`, or when `confirm_teardown_plan` returns `status` `collecting` with a `task_id`, and your client does not handle MCP tasks natively. Do not confuse `task_id` with `plan_id` or `assignment_id`; a finished task stays readable for a while before expiring (an expired `task_id` returns `TASK_NOT_FOUND`).

Returns `status` `pending` (with `retry_after_seconds`, optional `eta_seconds`, and `progress`), `done` (with `tool` and `result`), or `failed` (with `tool` and `error`). Wait at least `retry_after_seconds` before checking again; never poll continuously. If a `pending` result carries the `TASK_NOT_STARTED` notice, stop polling and tell the user. While waiting on `confirm_teardown_plan` data collection, inspect the target site's homepage and pricing page first.

## Local description

Fetch the status or finished output of a slow Quiet Winners tool call on this self-hosted server using its `task_id`. Read-only and spends no credits.

Use this tool when a slow tool (`query_data_source`, `query_site_data`, `record_findings`, `run_site_judgment`, or `save_teardown_report`) returns `status` `pending` with a `task_id`, or when `confirm_teardown_plan` returns `status` `collecting` with a `task_id`, and your client does not handle MCP tasks natively. Do not confuse `task_id` with `plan_id` or `assignment_id`; a finished task stays readable for a while before expiring (an expired `task_id` returns `TASK_NOT_FOUND`).

Returns `status` `pending` (with `retry_after_seconds`, optional `eta_seconds`, and `progress`), `done` (with `tool` and `result`), or `failed` (with `tool` and `error`). Wait at least `retry_after_seconds` before checking again; never poll continuously. If a `pending` result carries the `TASK_NOT_STARTED` notice, stop polling and tell the user. While waiting on `confirm_teardown_plan` data collection, inspect the target site's homepage and pricing page first; its finished `result` lists each automatic source in `collected`, and a failed one carries a `note` with the reason.

## Parameters

### task_id

Background task identifier returned by a slow tool call or `confirm_teardown_plan`. Not a `plan_id` or `assignment_id`.
