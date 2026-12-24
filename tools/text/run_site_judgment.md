# run_site_judgment

## Title

Run revenue or engine judgment

## Description

Have the Quiet Winners server estimate a site's revenue (`revenue`) or judge its growth engine (`engine`) inside a confirmed teardown plan, at `quick` (initial) or `deep` (final) depth. Spends credits and requires an active `plan_id`. For the main agent.

Runs ONLY `revenue` and `engine`. Judge `top_dependency`, `build_time`, `direction_verdict`, and `scores` yourself following the judgment methods and save them with `record_findings`.

Call once the plan's `judgments` list includes the judgment and every answer it needs from you is saved (`JUDGMENT_INPUTS_MISSING` lists the open ones at zero charge). An automatic source it reads that failed is fetched again first, at its quoted price; if it fails again, the judgment is made without it and its `statement` says what that leaves open. `revenue` also reads `usage.evidence` for how many people use the site, so save that first when the plan asks for it.

Prices appear in `plan_teardown`'s `judgments` quote; a fresh leaderboard `engine` `quick` judgment reuses free (`reused` true), while `revenue` is never reused from the leaderboard. Identical retries return cached results at zero charge. Slow calls return `pending` with `task_id` for `get_task_result`.

Two outcomes cost nothing (`charged_credits` `0`) and leave the per-plan run cap (`JUDGMENT_RUN_LIMIT_REACHED`) untouched:
- everything in the judgment is `not_applicable`, such as a confirmed free site;
- `revenue` gives no figure at all, neither an estimated line nor a revenue amount. Tell the user that revenue could not be estimated and that this step was not charged.

## Local description

Record the Quiet Winners `revenue` estimate and `engine` (growth engine) judgment for a confirmed teardown plan on this self-hosted server. For the main agent. A self-hosted server does not run these judgments: each call marks its research items unjudged, spends nothing, and needs no prerequisite findings.

Covers ONLY `revenue` and `engine`. Judge `top_dependency`, `build_time`, `direction_verdict`, and `scores` yourself and save them with `record_findings`.

Call once per judgment listed in the plan (at its listed `level`, with `plan_id`) so the report marks it unjudged instead of missing. Repeating a call returns the saved result.

## Parameters

### judgment

Server judgment to run: `revenue` (revenue estimate and headline revenue fact) or `engine` (primary growth engine and site type). All other judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) are evaluated by the host and saved via `record_findings`.

### level

Judgment depth: `quick` (initial pass) or `deep` (final pass after deep research is recorded).

## Local parameters

### judgment

Which judgment to mark: `revenue` (revenue estimate and headline revenue fact) or `engine` (primary growth engine and site type). A self-hosted server records it as unjudged. All other judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) are evaluated by the host and saved via `record_findings`.
