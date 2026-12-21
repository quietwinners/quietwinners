# Watchlists, updates, and scheduled checks

Use `get_watch_updates`, `get_watchlist`, `update_watchlist`, `record_watch_feedback`, and `query_site_data` to watch sites and operators, manage updates, and fetch targeted single-site data outside a full teardown.

## Polling updates with a stateless cursor

- Call `get_watch_updates` (read-only, zero credits) with an optional `project_id` for one project, an optional `host` to filter updates whose affected `host` matches that hostname (does not match `seed_host`), or omit both for the all-projects feed.
- Cursors are stateless on the server and tied to the filter set: store `next_cursor` per filter set and pass it unchanged on the next poll with the same filters; never reuse a `cursor` across different `project_id`, `host`, or `include_archived` values. Polling via MCP never marks web items read or suppresses weekly email digests.
- Each item carries `diff_source` (`site_diffs`, `user_watch_diffs`, or `project_radar_items`), `diff_type`, `host`, `project_ids`, `account_level`, `data_month`, `summary`, and `created_at`. Operator events may also include `operator_slug` and `seed_host`, with `question` set to `null`.
- Handle known `diff_type` values (`pricing_changed`, `pricing_variants_detected`, `pricing_promo_detected`, `traffic_surge`, `traffic_drop`, `new_entrant`, `rank_jump`, `crash_watch_entered`, `site_down`, `sitemap_surge`, `blindspot`, `playbook_alert`, `operator_new_site_discovered`, `operator_site_traffic_event`, `operator_site_status_changed`) and treat unknown future `diff_type` strings cleanly as neutral updates.
- On `operator_site_status_changed` (and any inferred operator event), present inferred status changes (such as suspected ownership transfer) as Quiet Winners' assessment with supporting evidence, never as confirmed fact.
- On `pricing_variants_detected`, check `variant_kind`: report `suspected_ab_test` only when repeated same-egress direct checks saw different prices, and report `regional_or_variant_pricing` plainly as at least two price sets without claiming a specific region unless proven.

## Managing watches and monthly cost approval

1. Start with `get_watchlist` (read-only, zero credits) to check watched sites and operators, shared `watch_items`, site slot limits (`limits`), operator slot limits (`operator_slots`), swap cooldown dates, and mute rules.
2. Before adding or changing paid recurring items, call `get_watchlist` with `preview_cost` (`target_type` `site` with `item_kind` `page_check` and `question` `pricing`, or `item_kind` `question` with a watchable registry question id; or `target_type` `operator` with `operator_reverse_lookup`). Recurring schedules run at fixed cadences (`weekly`: 4 runs/month, `biweekly`: 2 runs/month, `monthly`: 1 run/month; `event_driven`: 0 scheduled runs/month).
3. Share `preview_cost.estimated_monthly_credits`, the schedule, and `balance_credits` in plain words and wait for explicit approval before calling `update_watchlist` with `confirm_token` (keeping `target_type` `operator` for operator watches).
4. Adjust project links incrementally with `link_project_ids` and `unlink_project_ids` so other linked projects stay intact. On `WATCH_LAST_UNLINK_ACTION_REQUIRED`, ask the user to choose `on_last_unlink` `stop` (stops only the unlinked items while keeping the slot active without cooldown when other active items or an account-level pin remain, returning `PARTIAL_ITEMS_STOPPED`; otherwise stops the full slot and starts swap cooldown) or `keep_account_level` (pin at the account level) before retrying.
5. Never pass a local `proj_` project id to hosted cloud watch or feedback calls (`WATCH_LOCAL_PROJECT_NOT_ALLOWED`). Use a hosted project UUID from `get_my_projects`, or manage an account-level watch explicitly.

## Operator monitoring

- **Separate slot pool and account requirement**: operator watches need a connected hosted account (`WATCHES_NOT_AVAILABLE` offline) and use a separate pool in `get_watchlist` under `operator_slots` (`max_operators`, `active_operators`, `cooldown_operators`, `cooldown_days`, `next_slot_available_at`). Free accounts have 0 operator slots; exceeding the cap returns `OPERATOR_SLOT_LIMIT_REACHED`.
- **Stable `seed:<host>` keys**: pass `target_type` `operator` with a seed hostname (or existing `seed:<host>` key) in `site`. The server returns `seed:<host>` in `target_key`, `site`, `watch_items[].site`, and `preview_cost.site` so operator merges never break active watches.
- **Monitoring item kinds**:
  - `operator_free_monitor`: pass `question` `operator_free_monitor` and `frequency` `event_driven` (0 scheduled runs/month, 0 credits; no `confirm_token` needed).
  - `operator_reverse_lookup`: pass `question` `operator_reverse_lookup` with an allowed recurring schedule; preview monthly credits via `get_watchlist` (`preview_cost`), share the monthly cost and balance verbatim, and pass `confirm_token` to `update_watchlist` with `target_type` `operator` only after the user agrees.
  - Outputs may return the check-key form (`"__operator_free_monitor__"` or `"__operator_reverse_lookup__"`), which inputs also accept.
- **Stopping an operator watch**: call `update_watchlist` with `{"action":"stop","target_type":"operator","site":"example.com"}` (or `seed:example.com`).
- For inspecting an operator profile or running a one-off Deep X-Ray lookup, see [operators.md](operators.md).

## Archiving, mutes, and feedback

Use `record_watch_feedback` (non-destructive, zero credits) instead of `update_watchlist` for:

- **Account-level archive** (`action` `archive`): hides a `site_diffs` or `user_watch_diffs` item across all projects and digests, or dismisses a `project_radar_items` item for one project.
- **Explicit mute rules** (`action` `mute` / `unmute`): always pass `scope` as `account` (omit `project_id`; blocks matching updates everywhere) or `project` (pass `project_id`; silences updates for that project only) with `scope_json` (`host`, `diff_type`, `question`, or `min_impact_score`).
- **Item feedback** (`action` `feedback`): pass `verdict` (`wrong_fact`, `useful`, or `irrelevant`), `target_type` (`site_diff`, `user_watch_diff`, `radar_item`, `playbook`, or `matrix_cell`), and `target_id`. Omit `project_id` for `wrong_fact`; require `project_id` for `useful` and `irrelevant`.

## Targeted single-site data fetches

- Use `query_site_data` when the user only wants specific registry data questions for one `host` without opening a full teardown plan.
- Always confirm expected cost with the user before spending credits on hosted sources and pass `max_credits`. If `status` is `pending`, wait `retry_after_seconds` and call `get_task_result`.

## Scheduled and automated task rules

1. **Default to `get_watch_updates` only**: scheduled checks should call only `get_watch_updates` (plus local files if summarizing project impact). Skip `lookup_site_traffic` and `search_playbooks` in scheduled prompts, because read-only tokens still draw from daily free allowances.
2. **Use a read-only personal access token**: run scheduled tasks with a read-only token so unattended jobs cannot write memory or spend credits (`INSUFFICIENT_SCOPE`).
3. **Keep unattended runs read-only**: scheduled jobs must never call `save_my_project`, `save_my_playbook`, `update_my_playbook`, `update_watchlist`, `query_site_data`, or `run_operator_xray`.
4. **Handle token expiry cleanly**: personal access tokens last up to 1 year. On HTTP 401 in a scheduled check, stop and tell the user the token may have expired and needs to be re-issued on the Quiet Winners API tokens page.
