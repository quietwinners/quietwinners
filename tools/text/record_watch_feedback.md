# record_watch_feedback

## Title

Archive watch updates, manage mutes, or record feedback

## Description

Coming soon: until watchlists open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. For the main agent: archive updates, manage mutes, or send item feedback on Quiet Winners without spending credits. Supports `archive` (hide a change across all projects, or dismiss a radar item for one project), `mute` (add an `account` or `project` mute rule), `unmute` (remove a rule by `rule_id`), and `feedback` (report a wrong fact or rate relevance).

For `mute`, set `scope` explicitly to `account` (omit `project_id`; blocks matching updates everywhere) or `project` (pass `project_id`; silences that project only) alongside `scope_json`.

For `feedback`, pass `verdict`, `target_type`, and `target_id`. Use `wrong_fact` without `project_id` to flag a factual error, or `useful` / `irrelevant` with `project_id` to tune project relevance.

Examples:
```json
{"action":"archive","diff_source":"site_diffs","diff_id":"01950000-0000-7000-8000-000000000010","archived":true}
{"action":"mute","scope":"project","project_id":"01950000-0000-7000-8000-000000000001","scope_json":{"host":"example.com","diff_type":"pricing_promo_detected"}}
{"action":"feedback","verdict":"wrong_fact","target_type":"site_diff","target_id":"01950000-0000-7000-8000-000000000010","note":"The reported price was annual billing, not monthly."}
```

## Parameters

### action

Operation: `archive`, `mute`, `unmute`, or `feedback`.

### diff_source

Source table of the update to archive (`site_diffs`, `user_watch_diffs`, or `project_radar_items`). Required for `archive`.

### diff_id

Item id from `get_watch_updates` to archive or restore. Required for `archive`.

### archived

Set true (default) to archive the update, or false to restore it. Used with `archive`.

### scope

Mute rule scope: `account` (every project and summary view; omit `project_id`) or `project` (one project only; requires `project_id`). Required for `mute`.

### scope_json

Match fields for a mute rule (`mute`). Supply at least one field; all supplied fields must match to mute an update.

### scope_json.host

Optional hostname to match.

### scope_json.diff_type

Optional `diff_type` string (such as `pricing_promo_detected` or `sitemap_surge`) to match.

### scope_json.question

Optional registry question id or `pricing` key to match.

### scope_json.min_impact_score

Optional minimum impact score (0 to 100); mutes updates strictly below this score.

### rule_id

Mute rule id from `get_watchlist` or a prior `mute` call. Required for `unmute`.

### verdict

Feedback verdict: `wrong_fact` (factual error; omit `project_id`), `useful` (helpful for this project; requires `project_id`), or `irrelevant` (not relevant to this project; requires `project_id`).

### target_type

Item kind being rated: `site_diff`, `user_watch_diff`, `radar_item`, `playbook`, or `matrix_cell`.

### target_id

Identifier of the diff, radar item, playbook, or matrix cell being rated.

### note

Optional short note explaining the feedback (up to 500 characters).
