# save_my_project

## Title

Save project profile, dispositions, or logs

## Description

Create or update a Quiet Winners project (name, website domain, short pitch, and comparison columns), site dispositions (`core_rival`, `reference`, `dismissed`, `due_diligence`), or append-only project logs and playbook status entries. Never hard-deletes data (soft-archive with `archived` `true`). Profile updates, dispositions, and logs spend no credits directly, but restoring an archived project (`archived` `false`) reactivates any linked dormant paid watch items and resumes their recurring credit billing.

Always ask the user for confirmation before calling this tool, and never call it from scheduled or automated runs. Omit `project_id` (and provide `name`) to create a new project; pass `project_id` to update an existing one. Updating profile fields or `archived` requires `base_version` for optimistic locking (`PROJECT_VERSION_CONFLICT` if stale), whereas appending `append_logs` or recording `dispositions` alone does not require `base_version`.

Writing to a frozen project returns `PROJECT_FROZEN`.

## Local description

Create or update a Quiet Winners project on this self-hosted server (name, website domain, short pitch, and comparison columns), site dispositions (`core_rival`, `reference`, `dismissed`, `due_diligence`), or append-only project logs and playbook status entries. Never hard-deletes data (soft-archive with `archived` `true`) and spends no credits.

Always ask the user for confirmation before calling this tool, and never call it from scheduled or automated runs. Omit `project_id` (and provide `name`) to create a new project; pass `project_id` to update an existing one. Updating profile fields or `archived` requires `base_version` for optimistic locking (`PROJECT_VERSION_CONFLICT` if stale), whereas appending `append_logs` or recording `dispositions` alone does not require `base_version`.

Writing to a frozen project returns `PROJECT_FROZEN`. All project data stays in this server's local database (`storage` `local`) and is never uploaded.

## Parameters

### project_id

Optional existing project id returned by `get_my_projects`. Omit to create a new project (requires `name`).

### base_version

Current `base_version` from `get_my_projects`. Required when updating profile fields or `archived` on an existing project; omitted when creating a project or only appending `append_logs` or `dispositions`.

### name

Short display name for the project. Required when creating a new project; optional when updating an existing one.

### my_domain

Optional hostname for the user's own website (such as app.example.com). Any scheme or path is stripped.

### pitch

Optional one- or two-sentence summary of what the project does and who it serves.

### matrix_columns

Optional list of registry question ids (such as `traffic.visits` or `pricing.plans`) shown as columns in the project comparison matrix.

### archived

Set `true` to soft-archive an existing project (requires `base_version`), or `false` to restore an archived project. In the cloud version, restoring a project also reactivates any linked paused or dormant paid watch items and resumes their recurring credit billing; check linked watches with `get_watchlist` and confirm with the user first.

### updated_via

Optional short label identifying the client surface making this update (for example, local_mcp or web_ui). Hosted servers may override this from the authenticated client identity.

### dispositions

Optional list of site dispositions to upsert for this project, keyed by normalized hostname (`core_rival`, `reference`, `dismissed`, or `due_diligence`). Does not require `base_version` when sent without profile changes.

### dispositions[].site

Target website hostname to classify for this project. Any scheme or path is stripped.

### dispositions[].status

Project relationship for the site: `core_rival`, `reference`, `dismissed`, or `due_diligence`.

### dispositions[].reason

Optional brief reason for this disposition (especially useful when marking a site `dismissed`).

### append_logs

Optional append-only list of project log entries to add (does not require `base_version` when sent without profile changes).

### append_logs[].log_type

Kind of log entry: `playbook_status`, `launch_change`, or `decision_note`.

### append_logs[].playbook_id

Playbook identifier associated with this log entry; required when `log_type` is `playbook_status`.

### append_logs[].playbook_status

Execution state of the playbook (`considering`, `testing`, `working`, or `dropped`); required when `log_type` is `playbook_status`.

### append_logs[].site

Optional related website hostname referenced by this log entry.

### append_logs[].note

Concise plain-language note describing the decision, launch change, or playbook update (up to 500 characters).

## Local parameters

### archived

Set `true` to soft-archive an existing project (requires `base_version`), or `false` to restore an archived project.

### updated_via

Optional short label identifying the client surface making this update (for example, local_mcp or web_ui).
