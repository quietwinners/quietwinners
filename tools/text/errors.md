# Errors

## INVALID_ARGUMENTS

One or more arguments are invalid or incompatible; inspect `fields` in the error data, fix the parameters, and retry.

## INSUFFICIENT_CREDITS

Your credit balance is lower than `required_credits` for this action; add credits or reduce the scope before trying again.

## MEMBERSHIP_REQUIRED

This action requires a higher Quiet Winners membership tier (`required_tier`); upgrade your membership or continue without member-only options.

## RATE_LIMITED

Too many requests were sent in a short window, or two slow tasks are already running for your account (the background data collection that `confirm_teardown_plan` starts counts as one); wait `retry_after_seconds` and try again.

## DAILY_FREE_LIMIT_REACHED

You have used your daily free traffic lookup allowance; wait until `resets_at` or start a teardown with `plan_teardown` for full site data.

## DAILY_ROW_LIMIT_REACHED

You have reached your daily leaderboard row limit (calls made after hitting the limit are blocked until 00:00 UTC, shown in `resets_at`); wait until `resets_at` or narrow requests with filters or a single `site`.

## FREE_POOL_PAUSED

The shared free allowance is temporarily paused until `resets_at`; wait for it to reset or upgrade to a paid membership to continue now.

## NEW_SITE_HOURLY_LIMIT

Accounts without a paid membership or a credit purchase have an hourly limit for starting teardowns on new sites; wait `retry_after_seconds`, or subscribe or buy credits to lift it.

## CLIENT_OUTDATED

Your Quiet Winners skill or registry version is older than the minimum supported version; update the skill and try again.

## SITE_UNREACHABLE

The target site could not be reached right now; check the hostname and try again shortly.

## SITE_RESTRICTED

This site falls outside the categories Quiet Winners covers, or the site owner asked not to be analyzed; traffic lookups and teardowns are not available for it.

## SITE_NOT_ACCEPTED

The site did not pass admission checks after confirmation, so the plan was closed and all reserved credits were returned to your balance.

## REPORT_NOT_FOUND

No official Quiet Winners teardown report exists for this site; run your own with `plan_teardown` or request one with `request_hosted_teardown`.

## CONFIRM_CODE_INVALID

This confirmation code is invalid, expired, or meant for a different action; request a fresh code from the preceding tool and reconfirm with the user.

## PLAN_TOKEN_INVALID

This `plan_token` is invalid or belongs to another account; call `plan_teardown` to get a new quote and token.

## PLAN_TOKEN_EXPIRED

This `plan_token` has expired; call `plan_teardown` again to get a fresh quote and confirm it with the user.

## QUOTE_CHANGED

The estimated cost increased before confirmation, so no credits were charged; share the updated quote with the user and confirm with the new `plan_token`.

## MAX_CREDITS_OUT_OF_RANGE

The requested `max_credits` is outside the allowed range (`min_credits` to `max_credits`); call `plan_teardown` again with a cap inside that range.

## PLAN_ALREADY_ACTIVE

You already have an active teardown plan for this site; resume it with `get_site_knowledge_base` using the returned `plan_id`, or cancel it first.

## PLAN_NOT_FOUND

No teardown plan with this `plan_id` was found on your account; call `get_account_credits` to list active plans or start a new one with `plan_teardown`.

## PLAN_CLOSED

This teardown plan is closed (`plan_status`) and cannot accept this action. If `plan_status` is `not_accepted`, no report can be saved for this plan; otherwise call `plan_teardown` to start a new plan reusing fresh knowledge base data.

## PLAN_CAP_REACHED

This plan reached its credit cap; ask the user whether to raise it using `confirm_teardown_plan` with `action` `raise_cap` and the returned `confirm_code`.

## QUESTION_NOT_IN_PLAN

That question or judgment is not part of this plan's scope; check `get_site_knowledge_base` for the active scope or plan a wider teardown with `plan_teardown`.

## ASSIGNMENT_MISMATCH

The `assignment_id` does not match this plan or does not own one of the submitted questions; check the finalized `assignments` from `confirm_teardown_plan`.

## QUESTION_REJECTION_LIMIT

This question reached the rejection limit for this plan; record it as `uncertain` (with `derivation`) or `not_found` (with `search_scope`).

## QUOTE_NOT_FOUND

The server fetched the page at `url` but could not find the submitted verbatim `quote`; verify the exact original-language text on the page and resubmit.

## SOURCE_UNAVAILABLE

This data source is temporarily unavailable and no credits were charged; try again shortly or continue with the remaining sources.

## SOURCE_ITEM_LIMIT_REACHED

This data source reached its per-plan item limit (`items_limit`); continue using the results already collected for this plan.

## JUDGMENT_INPUTS_MISSING

Required prerequisite findings are still missing, so no credits were charged; record the questions in `missing` and call `run_site_judgment` again.

## JUDGMENT_RUN_LIMIT_REACHED

This judgment reached its run limit (`runs_limit`) for this plan; use the latest judgment findings already stored in the knowledge base.

## INTERNAL_ERROR

Quiet Winners encountered an internal error and no credits were charged; wait a moment and retry once, and if it still fails, inform the user and stop.

## SERVICE_UNAVAILABLE

The verification or judgment service is temporarily unavailable and no credits were charged; wait a moment and try again.

## DRAFT_HARD_LIMIT_EXCEEDED

The draft exceeds one or more hard length limits listed in `violations`; shorten those fields and run `save_teardown_report` again.

## HOSTED_UNAVAILABLE

Hosted teardowns are not open right now; run a teardown with your own AI using `plan_teardown` or try again later.

## HOSTED_QUEUE_FULL

You reached your limit (`max_pending`) of pending hosted teardown orders; wait for an existing order to complete before submitting another.

## TASK_NOT_FOUND

No background task with this `task_id` was found or its result has expired; check `get_site_knowledge_base` for current state or rerun the tool.
