# Errors

## INVALID_ARGUMENTS

One or more arguments are invalid or conflict; check `fields` in the error data, fix them, and try again.

## INSUFFICIENT_CREDITS

Your balance is below `required_credits` for this step. Add credits at `top_up_url`, compare memberships at `plans_url`, or narrow the scope, then try again.

## MEMBERSHIP_REQUIRED

This requires a higher Quiet Winners tier (`required_tier`); upgrade your membership or continue without member-only options.

## RATE_LIMITED

Too many requests in a short window, or five slow background tasks are already running on your account (including `confirm_teardown_plan` collection and on-demand fetches). Wait `retry_after_seconds` and try again.

## DAILY_FREE_LIMIT_REACHED

You have used today's free traffic lookup allowance; wait until `resets_at` or run a teardown via `plan_teardown` for full site data.

## DAILY_ROW_LIMIT_REACHED

You hit the daily leaderboard row cap; all further `search_leaderboard` calls (including single-site lookups) are blocked until `resets_at` (00:00 UTC). Wait until then to try again.

## FREE_POOL_PAUSED

The shared free allowance is paused until `resets_at`; wait for the reset or upgrade to a paid membership to keep going now.

## NEW_SITE_HOURLY_LIMIT

Accounts without a paid membership or credit purchase have an hourly cap on starting teardowns for new sites. Wait `retry_after_seconds`, or subscribe or buy credits to lift it.

## CLIENT_OUTDATED

Your Quiet Winners skill or registry version is below the minimum supported release; update the skill and try again.

## SITE_UNREACHABLE

The target site could not be reached right now; check the hostname and try again in a moment.

## SITE_RESTRICTED

Quiet Winners does not analyze this site (outside covered categories or owner opt-out). Tell the user why and stop; never write a teardown from memory or web search, or try to identify who runs it.

## SITE_NOT_ACCEPTED

The site did not pass admission checks after confirmation, so the plan closed and all reserved credits were returned.

## REPORT_NOT_FOUND

No official Quiet Winners teardown report exists for this site; run your own with `plan_teardown` or request one via `request_hosted_teardown`.

## CONFIRM_CODE_INVALID

This confirmation code is invalid, expired, or for a different action; get a fresh code from the previous tool and reconfirm with the user.

## PLAN_TOKEN_INVALID

This `plan_token` is invalid or belongs to another account; call `plan_teardown` for a fresh quote and token.

## PLAN_TOKEN_EXPIRED

This confirmation token expired; call `plan_teardown` or `get_watchlist` (with `preview_cost`) for a new quote and confirm it with the user.

## QUOTE_CHANGED

The estimated cost went up before confirmation, so nothing was charged; share the new quote with the user and confirm with the updated `plan_token` or `confirm_token`, or re-quote via `quote_operator_xray`.

## MAX_CREDITS_OUT_OF_RANGE

`max_credits` is outside the allowed range (`min_credits` to `max_credits`); call `plan_teardown` again with a cap inside that range.

## PLAN_ALREADY_ACTIVE

You already have an active teardown plan for this site; resume it via `get_site_research` with the returned `plan_id`, or cancel it first.

## PLAN_NOT_FOUND

No teardown plan with this `plan_id` exists on your account; call `get_account_credits` to list active plans or start one with `plan_teardown`.

## PLAN_CLOSED

This teardown plan is closed (`plan_status`) and cannot accept this call. When `plan_status` is `not_accepted`, no report can be saved; otherwise call `plan_teardown` to start a new plan reusing fresh findings.

## PLAN_CAP_REACHED

This plan hit its credit cap; ask the user whether to raise it using `confirm_teardown_plan` with `action` `raise_cap` and the returned `confirm_code`.

## QUESTION_NOT_IN_PLAN

That question or judgment is outside this plan's scope; check `get_site_research` for the active scope or plan a wider teardown via `plan_teardown`.

## ASSIGNMENT_MISMATCH

`assignment_id` does not match this plan or does not own one of the submitted questions; check the finalized `assignments` from `confirm_teardown_plan`.

## QUESTION_REJECTION_LIMIT

This question hit the rejection limit for this plan; record it as `uncertain` (with `derivation`) or `not_found` (with `search_scope`).

## QUOTE_NOT_FOUND

The server fetched `url` but could not find the exact `quote`; check the verbatim original-language text on the page and resubmit.

## SOURCE_UNAVAILABLE

This data source is unavailable right now and nothing was charged; try again shortly or continue with the other sources.

## SOURCE_ITEM_LIMIT_REACHED

This data source hit its per-plan item limit (`items_limit`); continue with the results already collected.

## JUDGMENT_INPUTS_MISSING

Required prerequisite findings are still missing, so nothing was charged; record the questions in `missing` and call `run_site_judgment` again.

## JUDGMENT_RUN_LIMIT_REACHED

This judgment hit its run limit (`runs_limit`) for this plan; use the latest judgment findings already in site research.

## INTERNAL_ERROR

Quiet Winners hit an internal error and nothing was charged; wait a moment and retry once, and if it still fails, tell the user and stop.

## SERVICE_UNAVAILABLE

The verification or judgment service is unavailable right now and nothing was charged; wait a moment and try again.

## DRAFT_HARD_LIMIT_EXCEEDED

The draft breaks one or more hard length limits in `violations`; trim those fields and call `save_teardown_report` again.

## HOSTED_UNAVAILABLE

Hosted teardowns are not open right now; run one with your own AI using `plan_teardown` or check back later.

## HOSTED_QUEUE_FULL

You hit the limit (`max_pending`) of pending hosted teardown orders; wait for an open order to finish before placing another.

## TASK_NOT_FOUND

No background task with this `task_id` was found or its result expired; check `get_site_research` for current state or rerun the tool.

## PLAYBOOK_NOT_FOUND

No playbook with this `playbook_id` was found; call `search_playbooks` to see available playbooks.

## PLAYBOOK_READ_LIMIT_REACHED

This account hit its rolling 30-day allowance for opening new playbooks. Previously opened playbooks stay readable, and slots free up as earlier reads roll off after `resets_at`.

## PROJECT_NOT_FOUND

No project with this `project_id` was found; call `get_my_projects` to list your projects or omit `project_id` to create one.

## PROJECT_FROZEN

This project is read-only because your account exceeds the active project limit for its tier; switch active projects or upgrade before editing.

## PROJECT_VERSION_CONFLICT

This project changed since `base_version` (now at `current_version` via `updated_via`); call `get_my_projects`, check the differences with the user, and try again.

## PROJECT_LIMIT_REACHED

You hit the active project cap (`max_projects`) for your tier; archive an existing project or upgrade to create another.

## INSUFFICIENT_SCOPE

This access token lacks `required_scope` for write or credit-spending tools. Use an OAuth session or create a read-and-write personal access token on the Quiet Winners Connect AI page.

## WATCHES_NOT_AVAILABLE

Watchlist monitoring is not enabled on this server right now. Check back later or run an on-demand teardown with `plan_teardown`.

## WATCH_LIMIT_REACHED

Your account hit its watched site limit (`active_sites` active plus `cooldown_sites` in cooldown out of `max_sites`). Stop a watch, wait until `next_slot_available_at`, or upgrade at `plans_url`.

## WATCH_SWAP_COOLDOWN

All watched site slots are taken by active watches or recently stopped sites still in the `cooldown_days`-day swap cooldown. Add a new site after `next_slot_available_at` or resume a recently stopped site.

## WATCH_LAST_UNLINK_ACTION_REQUIRED

Unlinking the last project on a non-pinned watch needs an explicit choice. Ask the user to pick `on_last_unlink` `stop` or `keep_account_level`, then retry `update_watchlist`.

## WATCH_QUESTION_FREQUENCY_NOT_ALLOWED

This question cannot run on the requested watch schedule. Check `watch_detect` and `max_frequency` in the error data; `host_ai_only` questions are checked by your own AI instead of recurring cloud schedules.

## WATCH_LOCAL_PROJECT_NOT_ALLOWED

Local project `project_id` cannot link to hosted cloud watches or feedback. Pick or create a hosted project via `get_my_projects`, or use an account-level watch without a local project id.

## PAT_DAILY_LIMIT_REACHED

This personal access token hit its daily credit cap (`spent_today_credits` of `daily_limit_credits` used). Wait until `resets_at` (00:00 UTC) or adjust the cap on the Quiet Winners Connect AI page.

## PAT_CANNOT_CREATE_PAID_WATCH

Personal access tokens with a daily credit cap cannot create recurring paid watches. Confirm recurring paid monitoring on the web Watchlist page or use an uncapped authorization.

## PRIVATE_PLAYBOOK_NOT_FOUND

No private playbook with this `private_playbook_id` was found; call `get_my_playbooks` to list yours or omit `private_playbook_id` to create one.

## PRIVATE_PLAYBOOK_VERSION_CONFLICT

This private playbook changed since `base_version` (now `current_version`, updated at `updated_at`); call `get_my_playbooks`, check the differences with the user, and try again.

## PRIVATE_PLAYBOOK_LIMIT_REACHED

You hit the private playbook cap (`active_playbooks` of `max_playbooks`) for your tier; archive or update an existing one, store playbooks locally, or upgrade at `plans_url`.

## PRIVATE_PLAYBOOK_REVISION_NOT_FOUND

Revision `requested_version` is no longer available for this private playbook; check `available_versions` or call `get_my_playbooks` with `include_revisions` true to see kept versions.

## PLAYBOOK_VALIDATION_FAILED

The playbook content or local file failed the checks in `issues` (refs, required fields, terms, secrets, YAML syntax, or hand-edited Markdown conflicts). Fix each reported `path` and retry `save_my_playbook`.

## PLAYBOOK_DUPLICATE_DETECTED

A playbook with a matching source URL or near-identical title already exists (`existing_playbook_id`). Read it via `get_my_playbooks` and call `save_my_playbook` with `action` `evolve`, or pass `allow_duplicate` true for a distinct tactic.

## OPERATOR_NOT_FOUND

No operator profile exists for this site yet, or too few linked sites are visible to your account. Paid members can call `quote_operator_xray` with `host` to search for related sites.

## OPERATOR_SLOT_LIMIT_REACHED

You hit the watched operator cap (`active_operators` active plus `cooldown_operators` in cooldown out of `max_operators`). Stop an operator watch, wait until `next_slot_available_at`, or upgrade at `plans_url`.

## XRAY_NO_SIGNALS_FOUND

No reusable lookup identifiers turned up for `host`, so nothing ran and nothing was charged. Check `get_operator_profile` or try another site run by the same operator.

## XRAY_NO_SOURCES_AVAILABLE

Deep reverse lookup is unavailable right now for `host`, and nothing was charged. Try again later.

## XRAY_TOKEN_EXPIRED

This `quote_token` expired or is no longer valid, and nothing was charged. Call `quote_operator_xray` for a fresh quote and confirm it with the user.
