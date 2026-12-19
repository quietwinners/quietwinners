# get_task_result

## Title

Fetch a background task result

## Description

Check the status or final result of a slow Quiet Winners tool call using its `task_id`. Read-only and spends no credits.

Use this when a slow tool (`lookup_site_traffic`, `query_data_source`, `query_site_data`, `record_findings`, `run_site_judgment`, `save_teardown_report`, or `run_operator_xray`) returns `status` `pending`, or `confirm_teardown_plan` returns `status` `collecting`, and your client does not handle MCP tasks natively. Do not mix up `task_id` with `plan_id` or `assignment_id`; finished tasks expire eventually (`TASK_NOT_FOUND`).

Returns `status` `pending` (`retry_after_seconds`, optional `eta_seconds`, `progress`), `done` (`tool`, `result`), or `failed` (`tool`, `error`). Wait at least `retry_after_seconds` before checking again; never tight-loop. On `TASK_NOT_STARTED`, stop polling and tell the user. While waiting on `confirm_teardown_plan` collection, inspect the homepage and pricing page first.

## Local description

Check the status or final result of a slow Quiet Winners tool call on this self-hosted server using its `task_id`. Read-only and spends no credits.

Use this when a slow tool (`query_data_source`, `query_site_data`, `record_findings`, `run_site_judgment`, or `save_teardown_report`) returns `status` `pending`, or `confirm_teardown_plan` returns `status` `collecting`, and your client does not handle MCP tasks natively. Do not mix up `task_id` with `plan_id` or `assignment_id`; finished tasks expire eventually (`TASK_NOT_FOUND`).

Returns `status` `pending` (`retry_after_seconds`, optional `eta_seconds`, `progress`), `done` (`tool`, `result`), or `failed` (`tool`, `error`). Wait at least `retry_after_seconds` before checking again. On `TASK_NOT_STARTED`, stop polling and tell the user. While waiting on `confirm_teardown_plan` collection, check the homepage and pricing page first; its finished `result` lists each source in `collected`, with failure reasons in `note`.

## Parameters

### task_id

Background task id from a slow tool call or `confirm_teardown_plan`. Not a `plan_id` or `assignment_id`.
