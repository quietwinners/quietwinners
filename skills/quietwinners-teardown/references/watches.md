# Watchlists, updates, and scheduled checks

Use `get_watch_updates`, `get_watchlist`, `update_watchlist`, `record_watch_feedback`, and `query_site_data` to monitor watched sites, triage changes, and fetch targeted site data outside a full teardown plan.

## Polling updates with a stateless cursor

- Call `get_watch_updates` (read-only, no credits) with an optional `project_id` to view updates for one project, or omit `project_id` for the cross-project summary feed.
- Delivery cursors are stateless on the server: store the returned `next_cursor` in the client or task state and pass it unchanged on the next poll so you only read newer entries. Polling via MCP never marks web items read or suppresses weekly email digests.
- Each item identifies its `diff_source` (`site_diffs`, `user_watch_diffs`, or `project_radar_items`), `diff_type`, `host`, `project_ids`, `account_level`, `data_month`, `summary`, and `created_at`.
- Handle known `diff_type` values (`pricing_changed`, `pricing_variants_detected`, `pricing_promo_detected`, `traffic_surge`, `traffic_drop`, `new_entrant`, `rank_jump`, `crash_watch_entered`, `site_down`, `sitemap_surge`, `blindspot`, `playbook_alert`) and treat any unknown future `diff_type` gracefully as a neutral update.
- On `pricing_variants_detected`, check `variant_kind`: report `suspected_ab_test` only when same-egress repeated direct checks saw different prices, and report `regional_or_variant_pricing` plainly as at least two price sets without claiming a specific region unless proven.

## Managing watches and monthly cost approval

1. Always start with `get_watchlist` (read-only, no credits) to inspect active watched sites, shared `watch_items`, site slot limits, swap cooldown dates, and active mute rules.
2. To add or change paid recurring monitoring items, call `get_watchlist` with `preview_cost` first (`item_kind` `page_check` with `question` `pricing`, or `item_kind` `question` with a watchable registry question id). Recurring items follow fixed schedules (`weekly`: 4 runs per month, `biweekly`: 2 runs per month, `monthly`: 1 run per month).
3. Share `preview_cost.estimated_monthly_credits`, the schedule, and `balance_credits` with the user and wait for explicit agreement before calling `update_watchlist` with `confirm_token`.
4. Always adjust project associations incrementally with `link_project_ids` and `unlink_project_ids` so other linked projects stay intact. On `WATCH_LAST_UNLINK_ACTION_REQUIRED`, ask the user whether to pass `on_last_unlink` `stop` (stops only the unlinked monitoring items while keeping the watched site slot active without cooldown when other active items or an account-level pin remain, returning `PARTIAL_ITEMS_STOPPED`; otherwise stops the entire watched site slot and starts swap cooldown) or `keep_account_level` (pin at the account level) before retrying.
5. Never pass a local `proj_` project id to hosted cloud watch or feedback calls (`WATCH_LOCAL_PROJECT_NOT_ALLOWED`). Use a hosted project UUID from `get_my_projects`, or manage an account-level watch explicitly.

## Non-destructive triage and feedback

Use `record_watch_feedback` (non-destructive, zero credits) instead of `update_watchlist` for:

- **Account-level archive** (`action` `archive`): hides a `site_diffs` or `user_watch_diffs` entry across all projects and digests, or dismisses a `project_radar_items` entry for one project.
- **Explicit mute rules** (`action` `mute` / `unmute`): always pass `scope` as `account` (omit `project_id`; vetoes matching updates everywhere) or `project` (pass `project_id`; silences updates only for that project) with `scope_json` (`host`, `diff_type`, `question`, or `min_impact_score`).
- **Item feedback** (`action` `feedback`): pass `verdict` (`wrong_fact`, `useful`, or `irrelevant`), `target_type` (`site_diff`, `user_watch_diff`, `radar_item`, `playbook`, or `matrix_cell`), and `target_id`. Omit `project_id` for `wrong_fact`; require `project_id` for `useful` and `irrelevant`.

## Targeted single-site data fetches

- Use `query_site_data` when the user only wants specific registry data questions for one `host` without opening a full teardown plan.
- Always confirm expected cost with the user before spending credits on hosted sources and pass `max_credits`. If the response returns `status` `pending`, wait `retry_after_seconds` and poll `get_task_result`.

## Scheduled and automated task rules

1. **Default to `get_watch_updates` only**: scheduled checks should call only `get_watch_updates` (plus local files if summarizing project impact). Do not default to `lookup_site_traffic` or `search_playbooks` in scheduled prompts, because read-only tokens still draw from daily free allowances.
2. **Use a read-only personal access token**: configure scheduled tasks with a read-only personal access token so unattended runs are blocked from writing memory or spending credits (`INSUFFICIENT_SCOPE`).
3. **Never write in unattended runs**: scheduled jobs must never call `save_my_project`, `update_watchlist`, or `query_site_data`.
4. **Handle token expiry cleanly**: personal access tokens expire after up to 1 year. If a scheduled check receives HTTP 401, stop and tell the user the token may have expired and needs to be regenerated in API Access settings.
