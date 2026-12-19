# save_my_project

## Title

Save project profile, dispositions, or logs

## Description

Create or update a Quiet Winners project (name, domain, pitch, comparison columns), site dispositions (`core_rival`, `reference`, `dismissed`, `due_diligence`), or append-only logs and playbook statuses. Never hard-deletes data (archive with `archived` `true`). Edits, dispositions, and logs spend no credits, though restoring an archived project (`archived` `false`) reactivates any paused paid watches linked to it and resumes their recurring credit billing.

Always confirm exact changes with the user first, and never call this in scheduled or automated runs. Omit `project_id` (and pass `name`) to create a project; pass `project_id` to update one. Changing profile fields or `archived` requires `base_version` (`PROJECT_VERSION_CONFLICT` if stale); appending `append_logs` or `dispositions` alone needs no `base_version`.

Writing to a frozen project returns `PROJECT_FROZEN`.

## Local description

Create or update a Quiet Winners project on this self-hosted server (name, domain, pitch, comparison columns), site dispositions (`core_rival`, `reference`, `dismissed`, `due_diligence`), or append-only logs and playbook statuses. Never hard-deletes data (archive with `archived` `true`) and spends no credits.

Always confirm exact changes with the user first, and never call this in scheduled or automated runs. Omit `project_id` (and pass `name`) to create a project; pass `project_id` to update one. Changing profile fields or `archived` requires `base_version` (`PROJECT_VERSION_CONFLICT` if stale); appending `append_logs` or `dispositions` alone needs no `base_version`.

Writing to a frozen project returns `PROJECT_FROZEN`. All project data stays in this server's local database (`storage` `local`) and is never uploaded.

## Parameters

### project_id

Optional existing project id from `get_my_projects`. Omit to create a new project (requires `name`).

### base_version

Current `base_version` from `get_my_projects`. Required when editing profile fields or `archived` on an existing project; omit when creating a project or only adding `append_logs` or `dispositions`.

### name

Short project name. Required when creating a project; optional on updates.

### my_domain

Optional hostname for the user's own site (such as app.example.com). Any scheme or path is stripped.

### pitch

Optional one- or two-sentence summary of what the project does and who it serves.

### matrix_columns

Optional list of registry question ids (such as `traffic.visits` or `pricing.plans`) shown as columns in the comparison matrix.

### archived

Set `true` to archive an existing project (requires `base_version`), or `false` to restore it. On the cloud version, restoring also reactivates any linked paused paid watches and resumes their recurring credit billing; check `get_watchlist` and confirm with the user first.

### updated_via

Optional short label naming the client surface making this edit (such as local_mcp or web_ui). Hosted servers may override this from the signed-in client.

### dispositions

Optional list of site dispositions to save for this project, keyed by hostname (`core_rival`, `reference`, `dismissed`, or `due_diligence`). Needs no `base_version` without profile edits.

### dispositions[].site

Target website hostname to classify for this project. Any scheme or path is stripped.

### dispositions[].status

Project role for the site: `core_rival`, `reference`, `dismissed`, or `due_diligence`.

### dispositions[].reason

Optional short note explaining this disposition (handy when marking a site `dismissed`).

### append_logs

Optional append-only list of project log entries (needs no `base_version` without profile edits).

### append_logs[].log_type

Log entry kind: `playbook_status`, `launch_change`, or `decision_note`.

### append_logs[].playbook_id

Playbook id tied to this log entry; required when `log_type` is `playbook_status`.

### append_logs[].playbook_status

Playbook state (`considering`, `testing`, `working`, or `dropped`); required when `log_type` is `playbook_status`.

### append_logs[].site

Optional website hostname tied to this log entry.

### append_logs[].note

Short plain-language note describing the decision, launch change, or playbook update (up to 500 characters).

## Local parameters

### archived

Set `true` to archive an existing project (requires `base_version`), or `false` to restore it.

### updated_via

Optional short label naming the client surface making this edit (such as local_mcp or web_ui).
