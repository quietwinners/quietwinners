# get_my_projects

## Title

Read saved projects and context

## Description

Read your saved Quiet Winners projects, each with its name, website domain, short pitch, site dispositions, recent logs, compact context packet (~800 tokens with `updated_at` and `updated_via`), and optional live comparison matrix snapshot. Read-only and spends no credits.

Use this tool at the start of a session to load the user's project context, compare `updated_at` and `updated_via` against local workspace files before reconciling conflicts, or inspect the user's tracked competitors and comparison matrix. Omit `project_id` to list all active (and frozen) projects, or pass `project_id` to fetch one project.

When `include_matrix` is `true`, `matrix_snapshot` returns findings already available to the user without spending credits or fetching new data.

## Local description

Read the user's saved Quiet Winners projects on this self-hosted server, each with its name, website domain, short pitch, site dispositions, recent logs, compact context packet (~800 tokens with `updated_at` and `updated_via`), and optional live comparison matrix snapshot. Read-only and spends no credits.

Use this tool at the start of a session to load the user's project context, compare `updated_at` and `updated_via` against local workspace files before reconciling conflicts, or inspect the user's tracked competitors and comparison matrix. Omit `project_id` to list all active (and frozen) projects, or pass `project_id` to fetch one project.

Projects are read from this server's local database (`storage` `local`) and never uploaded. When `include_matrix` is `true`, `matrix_snapshot` returns findings already in this server's site research without fetching new data.

## Parameters

### include_archived

Whether to include archived projects when listing all projects (`false` by default). Ignored when `project_id` is given.

### include_matrix

Whether to assemble a `matrix_snapshot` comparing `my_domain` and `core_rival` sites across `matrix_columns` using findings already available (`false` by default).

### logs_limit

Maximum number of recent `recent_logs` entries to return per project (1 to 50, default 15).
