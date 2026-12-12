# get_my_playbooks

## Title

Read or list private growth playbooks

## Description

List or read the user's private Quiet Winners growth playbooks across hosted cloud storage and the local playbooks directory. Read-only and spends no credits.

Omit `private_playbook_id` to list compact metadata (`private_playbook_id`, `storage`, `title`, `tags`, `summary`, `base_version`, `archived`, `location`, and `updated_at`) without returning full bodies. Pass optional `query`, `tags`, `include_archived`, `limit`, and `cursor` to filter and paginate the list.

Pass `private_playbook_id` to read one private playbook's full `body_markdown` along with optional recent version history (`include_revisions` true returns up to five recent revisions for review or rollback). Local playbooks use the `local_pb_<slug>` prefix and are read directly from the local playbooks directory without uploading; hosted playbooks use UUID identifiers and require a connected Quiet Winners account.

## Parameters

### private_playbook_id

Optional private playbook identifier (`local_pb_<slug>` for local files or a hosted UUID). When provided, returns that playbook's full `body_markdown` and optional `revisions`; when omitted, lists compact metadata only.

### query

Optional plain-language search phrase used in list mode to filter private playbooks by `title`, `tags`, and `summary` metadata.

### tags

Optional list of tag names used in list mode to return only private playbooks matching all specified tags (case-insensitive).

### include_revisions

When true together with `private_playbook_id`, includes up to five recent stored revisions (`revisions`) so the user can review changes or choose a version for `rollback_to_version`. Defaults to false.
