# run_site_judgment

## Title

Run revenue or engine judgment

## Description

For the main agent: run a Quiet Winners server-side `revenue` estimate or `engine` (growth engine) judgment inside a confirmed teardown plan at `quick` (initial) or `deep` (final) depth. Spends credits and requires an active `plan_id`.

This tool runs ONLY `revenue` and `engine`. Do not call it for other judgments; evaluate `top_dependency`, `build_time`, `direction_verdict`, and `scores` yourself following the judgment methods and record them with `record_findings`.

Use this tool when the plan's `judgments` list includes the judgment and all required prerequisite findings are recorded. Do not call before prerequisites are recorded (`JUDGMENT_INPUTS_MISSING` returns missing questions at zero charge) or outside a confirmed plan.

Prices appear in `plan_teardown`'s `judgments` quote; a fresh leaderboard `engine` `quick` judgment is reused at zero charge (`reused` true), while `revenue` is not reused from the leaderboard. Repeating a call with unchanged inputs returns the cached result without charging again. If every question in the judgment is `not_applicable` (for example, a site confirmed not monetized), the call charges no credits and does not count against the per-plan run limit (`JUDGMENT_RUN_LIMIT_REACHED`). Slow calls return `status` `pending` with `task_id` for `get_task_result`.

## Local description

For the main agent: record the Quiet Winners `revenue` estimate and `engine` (growth engine) judgment of a confirmed teardown plan on this self-hosted server. A self-hosted server does not run these judgments: each call records the judgment's questions as unjudged, spends nothing, and needs no prerequisite findings.

This tool covers ONLY `revenue` and `engine`. Evaluate `top_dependency`, `build_time`, `direction_verdict`, and `scores` yourself following the judgment methods and record them with `record_findings`.

Call it once for each judgment in the plan's `judgments` list, at the listed `level` and inside the confirmed plan (requires an active `plan_id`), so the report shows the judgment as unjudged rather than missing. Repeating a call returns the recorded result.

## Parameters

### judgment

Server-side judgment to run: `revenue` (revenue estimate and headline revenue fact) or `engine` (primary growth engine and site type). All other judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) are evaluated by the host and recorded via `record_findings`.

### level

Judgment depth: `quick` (coarse initial assessment) or `deep` (final assessment after deep research inputs are recorded).

## Local parameters

### judgment

Which judgment to record: `revenue` (revenue estimate and headline revenue fact) or `engine` (primary growth engine and site type). A self-hosted server records it as not judged. All other judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) are evaluated by the host and recorded via `record_findings`.
