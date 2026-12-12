# save_my_playbook

## Title

Create, update, roll back, or archive a private playbook

## Description

Create, update, roll back, or soft-archive a private Quiet Winners growth playbook in hosted storage or the local playbooks directory. Spends no credits and never hard-deletes data.

Always ask the user to confirm the exact action and content before calling this tool to create, overwrite, roll back, or archive a private playbook, and never call it from scheduled or automated runs. Omit `private_playbook_id` (and provide `title` and `body_markdown`, up to 16 KB) to create a new playbook; pass `private_playbook_id` and its current `base_version` to update, soft-archive (`archived` true), restore (`archived` false), or revert to one of the five most recent revisions (`rollback_to_version`).

Updates use optimistic locking via `base_version` and return `PRIVATE_PLAYBOOK_VERSION_CONFLICT` when stale so you can re-read with `get_my_playbooks` and reconcile with the user. Local playbooks (`local_pb_<slug>`) and hosted playbooks (UUIDs) are routed strictly by identifier prefix and never cross-written; pass `import_key` when importing a local playbook to hosted storage so repeated imports update in place without creating duplicates.

## Parameters

### private_playbook_id

Optional existing private playbook identifier from `get_my_playbooks` (`local_pb_<slug>` for local files or a hosted UUID). Omit to create a new private playbook; required for updates, rollbacks, or archiving.

### storage

Optional target storage (`hosted` or `local`) when creating a new private playbook in hybrid mode. Defaults to `hosted` when connected to a Quiet Winners account and `local` offline; must match the identifier prefix when `private_playbook_id` is supplied.

### base_version

Current `base_version` from `get_my_playbooks`. Required when updating, rolling back, archiving, or restoring an existing private playbook (`PRIVATE_PLAYBOOK_VERSION_CONFLICT` if stale); omit when creating a new playbook.

### title

Short display title for the private playbook (up to 160 characters). Required when creating a new playbook; optional when updating an existing one.

### tags

Optional list of short tag labels (up to 20 unique tags) used to organize and filter the private playbook.

### summary

Optional concise summary of the private playbook (up to 400 characters) returned in metadata listings and `search_playbooks` (`include_private` true).

### body_markdown

Full Markdown body of the private playbook (up to 16,384 bytes / 16 KB). Required when creating a new playbook; optional when updating metadata or archiving.

### rollback_to_version

Optional prior version number from the five most recent stored revisions to restore onto this playbook. Requires `private_playbook_id` and `base_version`, and cannot be combined with direct field edits in the same call.

### import_key

Optional stable source key (such as a `local_pb_<slug>` identifier) for idempotent local-to-hosted import. Re-importing with the same `import_key` updates the matching hosted playbook in place instead of creating a duplicate.
