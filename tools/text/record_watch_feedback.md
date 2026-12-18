# record_watch_feedback

## Title

Archive watch updates, manage mutes, or record feedback

## Description

Coming soon: until watchlists open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. For the main agent: record non-destructive watch triage actions on Quiet Winners without spending credits. Supports four actions: `archive` (hide a change across all projects at the account level, or dismiss a radar item for one project), `mute` (add an explicit `account` or `project` mute rule), `unmute` (remove a mute rule by `rule_id`), and `feedback` (flag a factual error or rate relevance).

When creating a mute rule (`action` `mute`), always specify `scope` explicitly as `account` (omit `project_id`) or `project` (provide `project_id`) together with `scope_json`. Account-level mutes veto matching updates across all views; project-level mutes only silence updates for that project.

When sending item feedback (`action` `feedback`), pass `verdict`, `target_type`, and `target_id`. Use `wrong_fact` without `project_id` to report an objective data error, or `useful` / `irrelevant` with `project_id` to guide project-specific ranking.

Examples:
```json
{"action":"archive","diff_source":"site_diffs","diff_id":"01950000-0000-7000-8000-000000000010","archived":true}
{"action":"mute","scope":"project","project_id":"01950000-0000-7000-8000-000000000001","scope_json":{"host":"example.com","diff_type":"pricing_promo_detected"}}
{"action":"feedback","verdict":"wrong_fact","target_type":"site_diff","target_id":"01950000-0000-7000-8000-000000000010","note":"The reported price was annual billing, not monthly."}
```

## Parameters

### action

Feedback operation to perform: `archive`, `mute`, `unmute`, or `feedback`.

### diff_source

Source table of the change to archive (`site_diffs`, `user_watch_diffs`, or `project_radar_items`). Required for `action` `archive`.

### diff_id

Item id from `get_watch_updates` to archive or unarchive. Required for `action` `archive`.

### archived

Set true (default) to archive the update, or false to restore an archived update. Used with `action` `archive`.

### scope

Explicit scope for a mute rule: `account` (applies across all projects and summary views; omit `project_id`) or `project` (applies only to one project; requires `project_id`). Required for `action` `mute`.

### scope_json

Match criteria for a mute rule (`action` `mute`). At least one field must be provided; all provided fields must match for the rule to suppress an update.

### scope_json.host

Optional website hostname to match in the mute rule.

### scope_json.diff_type

Optional `diff_type` string (such as `pricing_promo_detected` or `sitemap_surge`) to match in the mute rule.

### scope_json.question

Optional registry question id or `pricing` check key to match in the mute rule.

### scope_json.min_impact_score

Optional minimum impact score (0 to 100); suppresses updates whose impact score is strictly below this threshold.

### rule_id

Mute rule id returned by `get_watchlist` or a prior `mute` call. Required for `action` `unmute`.

### verdict

Feedback verdict for `action` `feedback`: `wrong_fact` (objective error; omit `project_id`), `useful` (helpful for this project; requires `project_id`), or `irrelevant` (not relevant to this project; requires `project_id`).

### target_type

Kind of entity being rated for `action` `feedback`: `site_diff`, `user_watch_diff`, `radar_item`, `playbook`, or `matrix_cell`.

### target_id

Identifier of the diff, radar item, playbook, or matrix cell being rated for `action` `feedback`.

### note

Optional short explanation giving context for the feedback verdict (up to 500 characters).
