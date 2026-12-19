# get_watch_updates

## Title

Read recent watchlist changes and radar updates

## Description

Coming soon: until watchlists open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. Read recent changes for watched sites and operators on Quiet Winners, along with project radar alerts and private watch diffs. Read-only and spends no credits; cursors stay stateless on the client, so polling here never marks web items read or suppresses weekly digests.

Pass `project_id` for one project, `host` to match updates whose affected `host` equals that hostname (not `seed_host`), or omit both for the all-projects feed. Items carry `diff_source` (`site_diffs`, `user_watch_diffs`, or `project_radar_items`), `diff_type` (`pricing_changed`, `pricing_variants_detected`, `pricing_promo_detected`, `traffic_surge`, `traffic_drop`, `new_entrant`, `rank_jump`, `crash_watch_entered`, `site_down`, `sitemap_surge`, `blindspot`, `playbook_alert`, `operator_new_site_discovered`, `operator_site_traffic_event`, `operator_site_status_changed`, or future strings), `host`, `project_ids`, `account_level`, `data_month`, `summary`, and `created_at`.

Operator events may also include `operator_slug` and `seed_host` (`question` null). Present inferred changes in `operator_site_status_changed` as Quiet Winners' assessment with evidence, never as confirmed fact. On `pricing_variants_detected`, check `variant_kind` (`suspected_ab_test` vs. `regional_or_variant_pricing`) and treat unknown `diff_type` values as neutral updates. Keep `next_cursor` per filter set; never reuse a `cursor` across different filters.

Examples:
```json
{"limit":20}
{"host":"example.com","limit":10}
{"project_id":"proj_or_uuid","cursor":"eyJsYXN0SWQiOiIwMTk1Li4uIn0"}
```

## Parameters

### host

Optional hostname filter (such as example.com) matching updates whose affected `host` equals that hostname (does not match `seed_host`). Any scheme or path is stripped.

### include_archived

Include changes already archived at the account level. Defaults to false.
