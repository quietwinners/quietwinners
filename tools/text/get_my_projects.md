# get_my_projects

## Title

Read saved projects and context

## Description

Read your saved Quiet Winners projects, including each project's name, domain, pitch, attached playbooks and their status (`playbooks`), site dispositions, recent logs, compact context packet (~800 tokens with `updated_at` and `updated_via`), and optional comparison matrix snapshot. Read-only and spends no credits.

Call this at session start to load project context, before recommending playbooks (check in on any in `testing`, and do not re-suggest a `dropped` one without explaining what changed), compare `updated_at` and `updated_via` against local workspace notes before resolving differences, or review tracked rivals and the comparison matrix. Omit `project_id` to list all active and frozen projects, or pass `project_id` for one project.

When `include_matrix` is `true`, `matrix_snapshot` assembles findings already available to the user without spending credits or fetching new data.

## Local description

Read the user's saved Quiet Winners projects on this self-hosted server, including each project's name, domain, pitch, attached playbooks and their status (`playbooks`), site dispositions, recent logs, compact context packet (~800 tokens with `updated_at` and `updated_via`), and optional comparison matrix snapshot. Read-only and spends no credits.

Call this at session start to load project context, before recommending playbooks (check in on any in `testing`, and do not re-suggest a `dropped` one without explaining what changed), compare `updated_at` and `updated_via` against local workspace notes before resolving differences, or review tracked rivals and the comparison matrix. Omit `project_id` to list all active and frozen projects, or pass `project_id` for one project.

Projects live in this server's local database (`storage` `local`) and are never uploaded. When `include_matrix` is `true`, `matrix_snapshot` uses findings already in local site research without fetching new data.

## Parameters

### include_archived

Include archived projects when listing all projects (`false` by default). Ignored when `project_id` is passed.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Titles and links of official playbooks come back in it when there is a translation, otherwise in English.

### include_matrix

Assemble `matrix_snapshot` comparing `my_domain` and `core_rival` sites across `matrix_columns` from existing findings (`false` by default).

### logs_limit

Maximum recent `recent_logs` entries per project (1 to 50, default 15).

## Local parameters

### language

No effect on a self-hosted server: official playbooks live in the Quiet Winners cloud version.
