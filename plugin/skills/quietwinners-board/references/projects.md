# Playbooks and the user's own projects

## Growth playbooks

When the user asks what to do about their own product, which playbooks to try, or whether one suits them, switch to `quietwinners-advisor`. To save or change one, switch to `quietwinners-playbook`.

To look something up in the Quiet Winners library (read-only, no credits):

1. `search_playbooks` with `query`: a few English terms of the trade, not a sentence. Narrow it with `tags`, `group`, `budget`, `cadence`, `team_size`, `time_to_results` or `site_only`.
2. Or by tag: `mode` `catalog` with `depth` `guide` says when to look under each one, and `mode` `index` gives every title under 1 to 4 `tags`. Never guess a tag.
3. `get_playbook` with `detail` `card` puts up to 20 side by side. In full, open the 1 to 5 the question needs. On a free account only samples open; on `PLAYBOOK_READ_LIMIT_REACHED`, share `resets_at`.

A self-hosted server reads the user's own playbook files instead, and says so in `local_guidance`.

**The user's own playbooks**: `include_private` `true` on `search_playbooks` lists them next to the official ones, metadata only; `get_my_playbooks` gives the full text.

## Saved projects

`get_my_projects` (read-only, no credits) returns each project's name, domain and pitch, the playbooks on it and how each is going (`playbooks`), how other sites relate to it, recent logs, a short `context_packet`, and with `include_matrix` `true` the comparison table.

- **Local projects stay local**: a project with `storage` `local` is never uploaded, and its `project_id` is never sent with a hosted playbook call. `context_override` is sent as you write it, so ask before putting anything from a local project into it.
- **Saving**: `save_my_project` spends no credits and never deletes. Show the user the exact change and wait for a yes; never call it in a scheduled run. Profile fields and `archived` need `base_version`; on `PROJECT_VERSION_CONFLICT`, read the project again and check the difference with the user. On `PROJECT_FROZEN`, stop writing and say the project is read-only.

**When the saved project and local notes disagree**:

1. What the user says now wins. Pass it as `context_override` to a list of playbooks or a whole one.
2. If only one side has anything, use that side.
3. Otherwise follow the fresher one: compare `updated_at` and `updated_via` with recent commits or notes.
4. If that does not settle it, sum up both sides in one sentence and ask once.
