# get_watch_updates

## Title

Read recent watchlist changes and radar updates

## Description

Read recent changes for sites and operators you watch on Quiet Winners, along with project radar alerts and private watch diffs. Read-only and spends no credits; delivery cursors stay completely stateless on the client, so polling here never marks items read on the web or suppresses weekly digests.

Pass `project_id` to filter updates for one project, pass `host` to filter updates for a single hostname, or omit both for an all-projects summary feed. Each returned item includes `diff_source` (`site_diffs`, `user_watch_diffs`, or `project_radar_items`), `diff_type` (such as `pricing_changed`, `pricing_variants_detected`, `pricing_promo_detected`, `traffic_surge`, `traffic_drop`, `new_entrant`, `rank_jump`, `crash_watch_entered`, `site_down`, `sitemap_surge`, `blindspot`, `playbook_alert`, `operator_new_site_discovered`, `operator_site_traffic_event`, or `operator_site_status_changed`, forward-extensible for future event kinds), `host`, `project_ids`, `account_level`, `data_month`, `summary`, and `created_at`.

Operator events may also include `operator_slug` and `seed_host`, with `question` set to null. When `pricing_variants_detected` appears, inspect `variant_kind` (`suspected_ab_test` vs. `regional_or_variant_pricing`) and treat unknown `diff_type` strings gracefully as neutral updates. Store `next_cursor` locally and pass it on the next call to fetch only newer entries.

Examples:
```json
{"limit":20}
{"host":"example.com","limit":10}
{"project_id":"proj_or_uuid","cursor":"eyJsYXN0SWQiOiIwMTk1Li4uIn0"}
```

## Parameters

### host

Optional website hostname filter (such as example.com) to return only updates matching that single host. Any scheme or path is stripped by the server.

### include_archived

When true, include changes that have already been archived at the account level. Defaults to false.
