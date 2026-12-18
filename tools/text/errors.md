# Errors

## INVALID_ARGUMENTS

One or more arguments are invalid or incompatible; inspect `fields` in the error data, fix the parameters, and retry.

## INSUFFICIENT_CREDITS

Your credit balance is lower than `required_credits` for this action. Add credits at `top_up_url`, pick a membership with monthly credits at `plans_url`, or reduce the scope, then try again.

## MEMBERSHIP_REQUIRED

This action requires a higher Quiet Winners membership tier (`required_tier`); upgrade your membership or continue without member-only options.

## RATE_LIMITED

Too many requests in a short window, or five slow background tasks are already running on your account (including `confirm_teardown_plan` collection and on-demand fetches). Wait `retry_after_seconds` and try again.

## DAILY_FREE_LIMIT_REACHED

You have used your daily free traffic lookup allowance; wait until `resets_at` or start a teardown with `plan_teardown` for full site data.

## DAILY_ROW_LIMIT_REACHED

You have reached your daily leaderboard row limit; further `search_leaderboard` calls, including single-site lookups, are blocked until `resets_at` (00:00 UTC). Wait until `resets_at` to try again.

## FREE_POOL_PAUSED

The shared free allowance is temporarily paused until `resets_at`; wait for it to reset or upgrade to a paid membership to continue now.

## NEW_SITE_HOURLY_LIMIT

Accounts without a paid membership or a credit purchase have an hourly cap on starting teardowns for new sites. Wait `retry_after_seconds`, or subscribe or buy credits to lift it.

## CLIENT_OUTDATED

Your Quiet Winners skill or registry version is older than the minimum supported version; update the skill and try again.

## SITE_UNREACHABLE

The target site could not be reached right now; check the hostname and try again shortly.

## SITE_RESTRICTED

Quiet Winners does not analyze this site (outside covered categories or owner opt-out). Tell the user why and stop; never write a teardown from memory or web search, or identify who runs it by other means.

## SITE_NOT_ACCEPTED

The site did not pass admission checks after confirmation, so the plan was closed and all reserved credits were returned to your balance.

## REPORT_NOT_FOUND

No official Quiet Winners teardown report exists for this site; run your own with `plan_teardown` or request one with `request_hosted_teardown`.

## CONFIRM_CODE_INVALID

This confirmation code is invalid, expired, or meant for a different action; request a fresh code from the preceding tool and reconfirm with the user.

## PLAN_TOKEN_INVALID

This `plan_token` is invalid or belongs to another account; call `plan_teardown` to get a new quote and token.

## PLAN_TOKEN_EXPIRED

This confirmation token has expired; call `plan_teardown` or `get_watchlist` (with `preview_cost`) to get a fresh quote and confirm it with the user.

## QUOTE_CHANGED

The estimated cost increased before confirmation, so no credits were charged; share the updated quote with the user and confirm with the new `plan_token` or `confirm_token`, or re-quote with `quote_operator_xray`.

## MAX_CREDITS_OUT_OF_RANGE

The requested `max_credits` is outside the allowed range (`min_credits` to `max_credits`); call `plan_teardown` again with a cap inside that range.

## PLAN_ALREADY_ACTIVE

You already have an active teardown plan for this site; resume it with `get_site_research` using the returned `plan_id`, or cancel it first.

## PLAN_NOT_FOUND

No teardown plan with this `plan_id` was found on your account; call `get_account_credits` to list active plans or start a new one with `plan_teardown`.

## PLAN_CLOSED

This teardown plan is closed (`plan_status`) and cannot accept this action. If `plan_status` is `not_accepted`, no report can be saved; otherwise call `plan_teardown` to open a new plan reusing fresh site research findings.

## PLAN_CAP_REACHED

This plan reached its credit cap; ask the user whether to raise it using `confirm_teardown_plan` with `action` `raise_cap` and the returned `confirm_code`.

## QUESTION_NOT_IN_PLAN

That question or judgment is not part of this plan's scope; check `get_site_research` for the active scope or plan a wider teardown with `plan_teardown`.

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

This judgment reached its run limit (`runs_limit`) for this plan; use the latest judgment findings already stored in site research.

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

No background task with this `task_id` was found or its result has expired; check `get_site_research` for current state or rerun the tool.

## PLAYBOOK_NOT_FOUND

No playbook with this `playbook_id` was found; call `search_playbooks` to list available playbooks.

## PLAYBOOK_READ_LIMIT_REACHED

This account has reached its rolling 30-day reading allowance for opening new playbooks. Previously opened playbooks remain readable, and new reading slots open again as earlier reads roll off after `resets_at`.

## PROJECT_NOT_FOUND

No project with this `project_id` was found; call `get_my_projects` to list your projects or omit `project_id` to create a new one.

## PROJECT_FROZEN

This project is frozen in read-only mode because your account exceeds the active project limit for its current tier; switch active projects or upgrade before writing.

## PROJECT_VERSION_CONFLICT

This project changed since `base_version` (now at `current_version` via `updated_via`); call `get_my_projects`, reconcile differences with the user, and retry.

## PROJECT_LIMIT_REACHED

You reached the active project limit (`max_projects`) for your current tier; archive an existing project or upgrade your membership to create another.

## INSUFFICIENT_SCOPE

This access token lacks the required scope (`required_scope`) for write or credit-spending tools. Use an OAuth session or create a read-and-write personal access token on the Quiet Winners Connect AI page.

## WATCHES_NOT_AVAILABLE

Watchlist monitoring is not enabled on this server right now. Check back later or run an on-demand teardown with `plan_teardown`.

## WATCH_LIMIT_REACHED

Your account reached its watched site limit (`active_sites` active plus `cooldown_sites` in cooldown out of `max_sites`). Stop an existing watch, wait until `next_slot_available_at`, or upgrade your plan at `plans_url`.

## WATCH_SWAP_COOLDOWN

All watched site slots are occupied by active watches or recently stopped sites still inside the `cooldown_days`-day swap cooldown. Add a new site after `next_slot_available_at` or resume a recently stopped site.

## WATCH_LAST_UNLINK_ACTION_REQUIRED

Unlinking the last project on a non-pinned watch needs an explicit choice. Ask the user to pick `on_last_unlink` `stop` or `keep_account_level`, then retry `update_watchlist`.

## WATCH_QUESTION_FREQUENCY_NOT_ALLOWED

This question cannot run on the requested watch schedule. Inspect `watch_detect` and `max_frequency` in the error data; `host_ai_only` questions are followed up by your own AI rather than recurring cloud schedules.

## WATCH_LOCAL_PROJECT_NOT_ALLOWED

Local project `project_id` cannot be linked to hosted cloud watches or feedback. Select or create a hosted project via `get_my_projects`, or manage an account-level watch without a local project id.

## PAT_DAILY_LIMIT_REACHED

This personal access token reached its daily credit cap (`spent_today_credits` of `daily_limit_credits` credits used). Wait until `resets_at` (00:00 UTC) or adjust the daily cap on the Quiet Winners Connect AI page.

## PAT_CANNOT_CREATE_PAID_WATCH

Personal access tokens with a daily credit cap cannot create recurring paid watches. Confirm recurring paid monitoring on the web Watchlist page or with an uncapped authorization.

## PRIVATE_PLAYBOOK_NOT_FOUND

No private playbook with this `private_playbook_id` was found; call `get_my_playbooks` to list available private playbooks or omit `private_playbook_id` to create a new one.

## PRIVATE_PLAYBOOK_VERSION_CONFLICT

This private playbook changed since `base_version` (now at `current_version`, updated at `updated_at`); call `get_my_playbooks`, reconcile the differences with the user, and retry.

## PRIVATE_PLAYBOOK_LIMIT_REACHED

You reached the private playbook limit (`active_playbooks` of `max_playbooks`) for your current tier; archive or reuse an existing private playbook, store playbooks locally, or upgrade your membership at `plans_url`.

## PRIVATE_PLAYBOOK_REVISION_NOT_FOUND

Revision `requested_version` is no longer available for this private playbook; inspect `available_versions` or call `get_my_playbooks` with `include_revisions` true to view retained versions.

## PLAYBOOK_VALIDATION_FAILED

The playbook content or local file failed validation checks listed in `issues` (refs, required fields, terms, secrets, YAML syntax, or hand-edited Markdown conflicts). Fix each reported `path` and retry `save_my_playbook`.

## PLAYBOOK_DUPLICATE_DETECTED

A playbook with a matching source URL or near-identical title already exists (`existing_playbook_id`). Read it via `get_my_playbooks` and call `save_my_playbook` with `action` `evolve`, or set `allow_duplicate` true for a distinct tactic.

## OPERATOR_NOT_FOUND

No operator profile is available for this site yet, or not enough of its linked sites are visible to your account. Paid members can call `quote_operator_xray` with `host` to look for related sites.

## OPERATOR_SLOT_LIMIT_REACHED

Reached the watched operator limit (`active_operators` active plus `cooldown_operators` in cooldown out of `max_operators`). Stop an operator watch, wait until `next_slot_available_at`, or upgrade at `plans_url`.

## XRAY_NO_SIGNALS_FOUND

No reusable lookup identifiers were found for `host`, so no lookup ran and no credits were charged. Inspect `get_operator_profile` or try another site linked to the same operator.

## XRAY_NO_SOURCES_AVAILABLE

Deep reverse lookup is temporarily unavailable for `host`, and no credits were charged. Try again later.

## XRAY_TOKEN_EXPIRED

This `quote_token` has expired or is no longer valid, and no credits were charged. Call `quote_operator_xray` to get a fresh quote and confirm it with the user.
