# Errors

## INVALID_ARGUMENTS

One or more arguments are invalid or conflict. Fix what `fields` lists and send a new call: the same one fails again.

## INSUFFICIENT_CREDITS

The balance is below `required_credits`, so nothing ran. Add credits at `top_up_url`, compare memberships at `plans_url`, or narrow the scope: the same call fails until the balance covers it.

## MEMBERSHIP_REQUIRED

This requires a higher Quiet Winners tier (`required_tier`); upgrade your membership or continue without member-only options.

## RATE_LIMITED

Too many calls in a short window, or ten slow requests already running on this account: `running` lists those, take their results with `get_task_result` first. Wait `retry_after_seconds`, then send the same call again.

## DAILY_FREE_LIMIT_REACHED

Today's free traffic lookups are used up. The same call works after `resets_at`; for full site data now, run a teardown with `plan_teardown`.

## DAILY_ROW_LIMIT_REACHED

The daily leaderboard row cap is reached, and every `search_leaderboard` call is blocked, single-site lookups included. The same call works after `resets_at` (00:00 UTC).

## FREE_POOL_PAUSED

The shared free allowance is paused. The same call works after `resets_at`; a paid membership keeps going now.

## NEW_SITE_HOURLY_LIMIT

Accounts without a paid membership or credit purchase have an hourly cap on starting teardowns for new sites. Wait `retry_after_seconds`, then send the same call again; a membership or a credit purchase lifts the cap.

## CLIENT_OUTDATED

The installed Quiet Winners skill is too old for this server. Stop and tell the user to update it: the same call fails until they do.

## SITE_UNREACHABLE

The target site could not be reached just now. Check the hostname; if it is right, wait a minute and send the same call again.

## SITE_RESTRICTED

Quiet Winners does not analyze this site (outside covered categories or owner opt-out). Tell the user why and stop; never write a teardown from memory or web search, or try to identify who runs it.

## SITE_NOT_ACCEPTED

The site did not pass admission checks after confirmation, so the plan closed and all reserved credits were returned.

## REPORT_NOT_FOUND

No official Quiet Winners teardown report on this site is available to this account; run your own with `plan_teardown`.

## CONFIRM_CODE_INVALID

This confirmation code is invalid, expired, or for a different action; get a fresh code from the previous tool and reconfirm with the user.

## PLAN_TOKEN_INVALID

This `plan_token` is invalid or belongs to another account; call `plan_teardown` for a fresh quote and token.

## PLAN_TOKEN_EXPIRED

This quote expired. Get a new one from the tool that gave it, such as `plan_teardown`, and confirm it with the user.

## QUOTE_CHANGED

The price went up before confirmation, so nothing was charged. For a teardown, call `plan_teardown` again and ask the user with the new quote. Otherwise ask with the new price in the question, then send `max_credits` set to it.

## MAX_CREDITS_OUT_OF_RANGE

`max_credits` is outside the allowed range (`min_credits` to `max_credits`). Send the call with a cap inside that range.

## TEARDOWN_ELSEWHERE

Since this quote, another conversation started or finished a teardown of this site (`state`), so nothing was confirmed or charged. `running`: call `plan_teardown` again and ask the user. `finished`: tell the user, with `url` if given.

## PLAN_NOT_FOUND

No teardown plan with this `plan_id` exists on your account; call `get_account_credits` to list active plans or start one with `plan_teardown`.

## PLAN_CLOSED

This teardown plan is closed (`plan_status`) and cannot accept this call. When `plan_status` is `not_accepted`, no report can be saved; otherwise call `plan_teardown` to start a new plan reusing fresh findings.

## PLAN_REPLACED

The user went on with this site in another conversation, which ended this plan. What it recorded is kept; this call did nothing and cost nothing. Stop here: do not send it again or plan the site again. Tell the user in one plain sentence.

## PLAN_CAP_REACHED

This plan hit its credit cap; ask the user whether to raise it using `confirm_teardown_plan` with `action` `raise_cap` and the returned `confirm_code`.

## QUESTION_NOT_IN_PLAN

That question or judgment is outside this plan's scope; check `get_site_research` for the active scope or plan a wider teardown via `plan_teardown`.

## ALREADY_ANSWERED

This question already has an answer, shown in `current`. If yours is better, resend it with the `version` given there as `base_version` to replace that answer; otherwise drop yours.

## QUESTION_REJECTION_LIMIT

This question hit the rejection limit for this plan; record it as `uncertain` (with `derivation`) or `not_found` (with `search_scope`).

## SOURCE_UNAVAILABLE

This data source is unavailable just now, and nothing was charged. Wait a minute and send the same call again, or go on with the other sources.

## SOURCE_ITEM_LIMIT_REACHED

This automatic source was already retried as often as one plan allows (`items_limit`); continue with the results already collected.

## JUDGMENT_INPUTS_MISSING

Findings this judgment needs are still missing, so nothing was charged. Record the questions in `missing` first, then call `run_site_judgment` again.

## JUDGMENT_RUN_LIMIT_REACHED

This judgment hit its run limit (`runs_limit`) for this plan; use the latest judgment findings already in site research.

## INTERNAL_ERROR

Quiet Winners hit an internal error, and nothing was charged. Wait a minute and send the same call once more; if it fails again, tell the user and stop.

## SERVICE_UNAVAILABLE

The verification or judgment service is unavailable just now, and nothing was charged. Wait a minute and send the same call again.

## HOSTED_UNAVAILABLE

Hosted teardowns are not open right now; run one with your own AI using `plan_teardown` or check back later.

## HOSTED_QUEUE_FULL

You hit the limit (`max_pending`) of pending hosted teardown orders; wait for an open order to finish before placing another.

## TASK_NOT_FOUND

No task with this `task_id` was found, or it started more than 24 hours ago. Check `get_site_research` for what it found, or run the tool again; paid data is charged again.

## PLAYBOOK_NOT_FOUND

No playbook with this `playbook_id` was found; call `search_playbooks` to see available playbooks.

## PLAYBOOK_READ_LIMIT_REACHED

This account hit its rolling 30-day allowance for opening new playbooks. Previously opened playbooks stay readable, and slots free up as earlier reads roll off after `resets_at`.

## PROJECT_NOT_FOUND

No project with this `project_id` was found; call `get_my_projects` to list your projects or omit `project_id` to create one.

## PROJECT_FROZEN

This project is read-only because your account exceeds the active project limit for its tier; switch active projects or upgrade before editing.

## PROJECT_VERSION_CONFLICT

This project changed since `base_version` (now at `current_version` via `updated_via`). Call `get_my_projects`, check the differences with the user, and send the change with the new `base_version`.

## PROJECT_LIMIT_REACHED

You hit the active project cap (`max_projects`) for your tier; archive an existing project or upgrade to create another.

## INSUFFICIENT_SCOPE

This access token lacks `required_scope` for write or credit-spending tools. Use an OAuth session or create a read-and-write personal access token on the Quiet Winners API tokens page.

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

This personal access token hit its daily credit cap (`spent_today_credits` of `daily_limit_credits` used). Wait until `resets_at` (00:00 UTC) or adjust the cap on the Quiet Winners API tokens page.

## PAT_CANNOT_CREATE_PAID_WATCH

Personal access tokens with a daily credit cap cannot create recurring paid watches. Confirm recurring paid monitoring on the web Watchlist page or use an uncapped authorization.

## PRIVATE_PLAYBOOK_NOT_FOUND

No private playbook with this `private_playbook_id` was found; call `get_my_playbooks` to list yours or omit `private_playbook_id` to create one.

## PRIVATE_PLAYBOOK_VERSION_CONFLICT

This private playbook changed since `base_version` (now `current_version`, updated at `updated_at`). Call `get_my_playbooks`, check the differences with the user, and send the change with the new `base_version`.

## PRIVATE_PLAYBOOK_LIMIT_REACHED

You hit the private playbook cap (`active_playbooks` of `max_playbooks`) for your tier; archive or update an existing one, store playbooks locally, or upgrade at `plans_url`.

## PRIVATE_PLAYBOOK_REVISION_NOT_FOUND

Revision `requested_version` is no longer available for this private playbook; check `available_versions` or call `get_my_playbooks` with `include_revisions` true to see kept versions.

## PLAYBOOK_VALIDATION_FAILED

Playbook content, notes, review checks, or the local file failed the checks in `issues`. Fix each reported `path` and send the call with the fixes.

## PLAYBOOK_DUPLICATE_DETECTED

A playbook with the same title already exists (`existing_playbook_id`). Read it via `get_my_playbooks` and call `update_my_playbook` with `action` `evolve`, or pass `allow_duplicate` true for a distinct tactic.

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
