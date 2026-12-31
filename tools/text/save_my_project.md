# save_my_project

## Title

Save project profile, dispositions, or logs

## Description

Save what the user decides about their own Quiet Winners project: its profile, how other sites relate to it (`core_rival`, `reference`, `dismissed`, `due_diligence`), and a log of launches, decisions, and playbooks tried. Spends no credits and never deletes anything, but edits and archiving change what is there. What to pass:
- Create one: `name`, without `project_id`, plus `my_domain` and a short `pitch` when the conversation or the open project shows them. Show the user all of it in one question. An idea, or a product that is not online yet, has less: save what there is, and neither ask for the rest nor make it up.
- Edit the profile (`name`, `my_domain`, `pitch`, `matrix_columns`): `project_id`, `base_version`, and the fields to change.
- Archive or restore: `project_id`, `base_version`, and `archived` true or false.
- Record sites or notes only: `project_id` with `dispositions` or `append_logs`. No `base_version` needed.

Confirm the exact changes with the user first, and never call this in scheduled or automated runs. A stale `base_version` returns `PROJECT_VERSION_CONFLICT`; a frozen project returns `PROJECT_FROZEN`.

## Local description

Save what the user decides about their own project on this self-hosted Quiet Winners server: its profile, how other sites relate to it (`core_rival`, `reference`, `dismissed`, `due_diligence`), and a log of launches, decisions, and playbooks tried. Spends no credits and never deletes anything, but edits and archiving change what is there. All of it stays in this server's local database (`storage` `local`) and is never uploaded. What to pass:
- Create one: `name`, without `project_id`, plus `my_domain` and a short `pitch` when the conversation or the open project shows them. Show the user all of it in one question. An idea, or a product that is not online yet, has less: save what there is, and neither ask for the rest nor make it up.
- Edit the profile (`name`, `my_domain`, `pitch`, `matrix_columns`): `project_id`, `base_version`, and the fields to change.
- Archive or restore: `project_id`, `base_version`, and `archived` true or false.
- Record sites or notes only: `project_id` with `dispositions` or `append_logs`. No `base_version` needed.

Confirm the exact changes with the user first, and never call this in scheduled or automated runs. A stale `base_version` returns `PROJECT_VERSION_CONFLICT`; a frozen project returns `PROJECT_FROZEN`.

## Parameters

### project_id

Optional existing project id from `get_my_projects`. Omit to create a new project (requires `name`).

### base_version

Current `base_version` from `get_my_projects`. Required when editing profile fields or `archived` on an existing project; omit when creating a project or only adding `append_logs` or `dispositions`.

### name

Short project name. Required when creating a project; optional on updates.

### my_domain

Hostname of the user's own site (such as app.example.com); any scheme or path is stripped. Send it when you create a project whose site you know; leave it out when there is none yet.

### pitch

One or two sentences on what the project does and who it serves. Send it when you create a project, from what the user said or the open project shows.

### matrix_columns

Optional list of research item ids (such as `traffic.visits` or `pricing.plans`) shown as columns in the comparison matrix.

### archived

`true` archives the project, `false` restores it. Requires `project_id` and `base_version`.

### language

The user's language as a BCP 47 tag (such as zh-Hans). The titles and links of the official playbooks you log (`playbooks`) come back in it when there is a translation, otherwise in English.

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

### language

No effect on a self-hosted server: official playbooks live in the Quiet Winners cloud version.
