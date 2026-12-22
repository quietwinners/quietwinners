# get_task_result

## Title

Fetch a background task result

## Description

Check the status or final result of a slow Quiet Winners tool call using its `task_id`. Read-only and spends no credits.

Use this when a slow tool (`lookup_site_traffic`, `query_data_source`, `query_site_data`, `record_findings`, `run_site_judgment`, `save_teardown_report`, or `run_operator_xray`) returns `status` `pending`, or `confirm_teardown_plan` returns `status` `collecting`, and your client does not handle MCP tasks natively. Do not mix up `task_id` with `plan_id`; finished tasks expire eventually (`TASK_NOT_FOUND`).

The call waits for the result for up to about 20 seconds, so call it as soon as you have nothing else to do, without waiting first. Returns `status` `done` (`tool`, `result`), `failed` (`tool`, `error`), or, when the task needs longer still, `pending` (`progress`): then call again. On `TASK_NOT_STARTED`, stop and tell the user. While `confirm_teardown_plan` collects data, inspect the homepage and pricing page first.

## Local description

Check the status or final result of a slow Quiet Winners tool call on this self-hosted server using its `task_id`. Read-only and spends no credits.

Use this when a slow tool (`query_data_source`, `query_site_data`, `record_findings`, `run_site_judgment`, or `save_teardown_report`) returns `status` `pending`, or `confirm_teardown_plan` returns `status` `collecting`, and your client does not handle MCP tasks natively. Do not mix up `task_id` with `plan_id`; finished tasks expire eventually (`TASK_NOT_FOUND`).

The call waits for the result for up to about 20 seconds, so call it without waiting first. Returns `status` `done` (`tool`, `result`), `failed` (`tool`, `error`), or, when the task needs longer still, `pending` (`progress`): then call again. On `TASK_NOT_STARTED`, stop and tell the user. The finished `result` of `confirm_teardown_plan` lists each source in `collected`, with failure reasons in `note`.

## Parameters

### task_id

Background task id from a slow tool call or `confirm_teardown_plan`. Not a `plan_id`.
