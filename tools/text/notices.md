# Notices

## SKILL_NOT_INSTALLED

No `skill_version` was sent, so the Quiet Winners skill appears not to be installed; install it for full research methods or follow the included quick guide.

## SKILL_OUTDATED

Your Quiet Winners skill version is older than the latest recommended release; update it to get current research methods and checks.

## LOCKED_ROWS_HIDDEN

Locked leaderboard rows are redacted on the free tier; upgrade your Quiet Winners membership to view all rows, filters, and past issues.

## OFFICIAL_REPORT_AVAILABLE

An official Quiet Winners teardown report is already available for this site; check its price with `get_teardown_report` before deciding whether to run a teardown.

## OFFICIAL_REPORT_PURCHASED

You already own the official Quiet Winners teardown report for this site; read it first with `get_teardown_report` (this teardown quote is unchanged).

## ACTIVE_PLAN_EXISTS

You already have an active teardown plan for this site; resume it with `get_site_research` instead of confirming a new plan.

## HANDS_ON_SKIPPED

Because `host.browser` is false, `hands_on` questions were removed from this plan and marked as not tested.

## BACKGROUND_QUESTIONS_ADDED

Additional background context questions were included for this preset; you may record them, though they are not required to complete the plan.

## CACHED_RESULT

This repeated call returned the saved result from an earlier call without charging credits again.

## PARTIAL_FAILURE

Part of this request failed or was unavailable without charging credits, and the remaining results were returned normally.

## QUOTE_UNVERIFIED

One or more quotes could not be fetched from the source page and were accepted as `host_quoted_unverified`; they will be labeled accordingly in the saved report.

## SOFT_LIMIT_EXCEEDED

One or more chapter lengths exceed the soft guideline; you can still save, or tighten them before saving.

## NUMBER_MISMATCH

A number in the draft prose may not match its cited evidence; double-check the flagged passage before saving.

## PARTIAL_ITEMS_STOPPED

Only the unlinked monitoring items were stopped; the watched site slot remains active with its other linked items or account-level pin and did not enter swap cooldown.

## DOMAIN_REDIRECTS

This domain redirects to another domain (see `redirect_target`); empty traffic history here usually means traffic is recorded under the destination domain instead.

## TASK_NOT_STARTED

Nothing is working on this task right now and it has been waiting for a while, so polling in this turn is unlikely to help. Stop polling and tell the user. The task is kept: do not repeat the original call or confirm the plan again; call `get_task_result` once more when the user asks to continue.
