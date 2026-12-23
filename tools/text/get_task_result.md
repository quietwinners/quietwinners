# get_task_result

## Title

Fetch a background task result

## Description

Check the status or final result of a slow Quiet Winners tool call using its `task_id`. Read-only and spends no credits.

Use this to pick up a result that was not ready yet: a slow tool (`lookup_site_traffic`, `query_data_source`, `query_site_data`, `record_findings`, `run_site_judgment`, or `save_teardown_report`) returned `status` `pending`, or `confirm_teardown_plan` returned `status` `collecting`. Use it too to reread a finished `query_data_source` or `query_site_data` reply: calling the tool again would charge again. With the `draft_id` of a report draft it lists all figures and chapters the draft holds. Do not mix up `task_id` with `plan_id`. A task can be read for 24 hours after it starts, then answers `TASK_NOT_FOUND`.

The call waits for the result for up to about 20 seconds, so call it as soon as you have nothing else to do, without waiting first. Returns `status` `done` (`tool`, `result`) or, when the task needs longer still, `pending` (`progress`): then call again. A task that failed comes back as an error with the code and reason of the tool that started it, and `task_id` and `tool` in `data`: reading it again gives the same answer. On `TASK_NOT_STARTED`, stop and tell the user. While `confirm_teardown_plan` collects data, inspect the homepage and pricing page first.

## Local description

Check the status or final result of a slow Quiet Winners tool call on this self-hosted server using its `task_id`. Read-only and spends no credits.

Use this to pick up a result that was not ready yet: a slow tool (`query_data_source`, `query_site_data`, `record_findings`, `run_site_judgment`, or `save_teardown_report`) returned `status` `pending`, or `confirm_teardown_plan` returned `status` `collecting`. With the `draft_id` of a report draft it lists all figures and chapters the draft holds. Do not mix up `task_id` with `plan_id`. A request sent to Quiet Winners with a data key can be read for 24 hours, then answers `TASK_NOT_FOUND`.

The call waits for the result for up to about 20 seconds, so call it without waiting first. Returns `status` `done` (`tool`, `result`) or, when the task needs longer still, `pending` (`progress`): then call again. A task that failed comes back as an error with the code and reason of the tool that started it, and `task_id` and `tool` in `data`: reading it again gives the same answer. On `TASK_NOT_STARTED`, stop and tell the user. The finished `result` of `confirm_teardown_plan` lists each source in `collected`, with failure reasons in `note`.

## Parameters

### task_id

Background task id from a slow tool call or `confirm_teardown_plan`, or the `draft_id` of a report draft. Not a `plan_id`.
