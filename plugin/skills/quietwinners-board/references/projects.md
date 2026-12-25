# Playbooks and the user's own projects

## Growth playbooks

`search_playbooks` and `get_playbook` read the Quiet Winners library (read-only, no credits):

1. `mode` `catalog` shows the live tags. Never guess a tag.
2. `mode` `list` filters by `tags`, `group`, `budget`, `cadence`, `team_size`, `time_to_results`, `site_only` or `query`; add `project_id` or `context_override` for picks that fit the user's product. `mode` `summary` gives one tag's overview.
3. `get_playbook` opens the 1 to 5 that fit (`playbook_id`, or `playbook_ids` for several). Full guides need Pro or Max; on `PLAYBOOK_READ_LIMIT_REACHED`, share `resets_at`.
4. A playbook records what others tried. With every one you recommend, say where its evidence comes from (`line` in `evidence`), which condition it relied on that the user's product may not meet (or that it meets them all), and what to try first. To work out whether one fits, switch to `quietwinners-playbook`.

A self-hosted server reads the user's own playbook files instead, and says so in `local_guidance`.

**The user's own playbooks**: `include_private` `true` on `search_playbooks` lists their titles, tags and summaries; `get_my_playbooks` gives the full text. To save or change one, switch to `quietwinners-playbook`.

## Saved projects

`get_my_projects` (read-only, no credits) returns each project's name, domain and pitch, how other sites relate to it, recent logs, a short `context_packet`, and with `include_matrix` `true` the comparison table.

- **Local projects stay local**: a project with `storage` `local` is never uploaded, and its `project_id` is never sent with a hosted playbook call. `context_override` is sent as you write it, so ask before putting anything from a local project into it.
- **Saving**: `save_my_project` spends no credits and never deletes. Show the user the exact change and wait for a yes; never call it in a scheduled run. Profile fields and `archived` need `base_version`; on `PROJECT_VERSION_CONFLICT`, read the project again and check the difference with the user. On `PROJECT_FROZEN`, stop writing and say the project is read-only.

**When the saved project and local notes disagree**:

1. What the user says now wins. Pass it as `context_override`.
2. If only one side has anything, use that side.
3. Otherwise follow the fresher one: compare `updated_at` and `updated_via` with recent commits or notes.
4. If that does not settle it, sum up both sides in one sentence and ask once.
