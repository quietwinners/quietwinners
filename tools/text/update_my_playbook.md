# update_my_playbook

## Title

Update, fork, roll back, or archive a private playbook

## Description

Change one of the user's private Quiet Winners playbooks: edit, fork, roll back, or archive it. Spends no credits and never deletes anything.

Before you edit or fork one, read how: `references/editing-playbooks.md` in the Quiet Winners playbook skill, or, without the skill, `get_tool_guide` with `tool` `update_my_playbook`.

`action` says what to do:
- `evolve` with `private_playbook_id`, `base_version`, `evolution_action`, `change_reason`, a partial `patch`, and `change_type` (not for `CHECK`): edits the content.
- `fork` with `source_playbook_id` and `change_type`: the user's own version of an official playbook, for something to add or correct, never just to have it in their list. Send additions as `patch`: every official step and caution stays. `official_comparison` in the reply says how the two compare.
- `rollback` with `private_playbook_id`, `base_version`, and `rollback_to_version`: brings back an earlier text.
- `archive` with `private_playbook_id`, `base_version`, `archived`, and `change_reason`: archives it, or restores it with `archived` false.
- `mark_official_checked` with `private_playbook_ids`: records that you compared these with the official library. It changes no text and needs no yes.

To create a playbook, or save notes on one, call `save_my_playbook`.

Ask the user before applying any other change; never call from scheduled or automated runs. Content edits to a `proven` playbook, raising one to that status, and forking one come back as `pending_verification`, without a `url`: run `verify_my_playbook` to check the text against its source and get the `url`. Tags, `my_notes`, `CHECK`, `archive`, `rollback`, and edits to any other playbook skip that and return `saved`.

## Local description

Change one of the user's own Quiet Winners playbooks on this self-hosted server (`local_pb_<slug>` files in the local playbooks folder): edit, fork, roll back, or archive it. Spends no credits and never deletes anything.

Before you edit or fork one, read how: `references/editing-playbooks.md` in the Quiet Winners playbook skill, or, without the skill, `get_tool_guide` with `tool` `update_my_playbook`.

`action` says what to do:
- `evolve` with `private_playbook_id`, `base_version`, `evolution_action`, `change_reason`, a partial `patch`, and `change_type` (not for `CHECK`): edits the content.
- `fork` with `source_playbook_id` and `change_type`: a copy of another local playbook (official ones live in the cloud version).
- `rollback` with `private_playbook_id`, `base_version`, and `rollback_to_version`: brings back an earlier text.
- `archive` with `private_playbook_id`, `base_version`, `archived`, and `change_reason`: archives it, or restores it with `archived` false.

To create a playbook, or save notes on one, call `save_my_playbook`.

Ask the user before applying changes; never call from scheduled or automated runs. Content edits to a `proven` playbook, raising one to that status, and forking one come back as `pending_verification`, without a `url`: run `verify_my_playbook` to check the text against its source and get the `url`. Tags, `my_notes`, `CHECK`, `archive`, `rollback`, and edits to any other playbook skip that and return `saved`.

## Parameters

### action

`evolve` edits the content, `fork` makes a copy, `rollback` brings back an earlier text, `archive` archives or restores, and `mark_official_checked` records a comparison with the official library. Each takes the fields listed for it in the description.

### private_playbook_id

Existing private playbook identifier from `get_my_playbooks` (`local_pb_<slug>` locally or a hosted UUID). Required for `evolve`, `rollback`, and `archive`; optional on hosted `fork` to rebuild an existing copy on the latest official version while keeping its id.

### private_playbook_ids

With `mark_official_checked` only: up to 50 entries you compared with the official library, matched or not. Mark them before you ask the user about a match, so that no pair comes up twice.

### source_playbook_id

Official playbook to fork when `action` is `fork` (for example pb_programmatic_seo or a slug). Pass either `patch` (applied to the official text) or rebuilt `content`, not both.

### base_version

Current `base_version` from `get_my_playbooks`. Required for `evolve`, `rollback`, `archive`, or a `fork` into an existing entry (`PRIVATE_PLAYBOOK_VERSION_CONFLICT` if stale).

### title

Optional updated display title, drafted freshly from the body. Write it in the language the playbook is already in; for a new fork, in the language the user is using in this chat.

### custom_tags

Optional replacement list of up to 20 personal custom tags.

### summary

Optional updated summary, what to do and what came of it, without the name of who did it and without raw source URLs. Write it in the language the playbook is already in; for a new fork, in the language the user is using in this chat.

### applies_to

Optional updated geographic or language applicability (`markets` and `languages`).

### applies_to.markets

Two-letter ISO country codes, such as US or GB.

### applies_to.languages

BCP 47 language tags, such as en or zh-Hans.

### content

Full rebuilt playbook body for `fork`, instead of `patch`; write a new fork in the language the user is using in this chat, and one into an existing entry in the language that entry is already in. Same fields as `content` on `save_my_playbook`.

### evolution_action

Evolution classification when `action` is `evolve`: `REINFORCE`, `REFINE`, `SUPERSEDE`, or `CHECK` (official check that changes no text and takes only `patch.mark_official_checked`, `patch.set_official_relations`, or `patch.set_upstream`).

### change_type

How the edit alters meaning, setting `version_label`: `wording` (keeps label), `addition` (new evidence, examples or steps, or a result from another product, good or bad; bumps minor, 2.1 to 2.2), `correction` (an earlier point does not hold where it was said to hold) or `scope` (who it fits changed; both bump major, 2.1 to 3.0). Required for `evolve` (except `CHECK`) and `fork`.

### change_reason

Concise explanation of why the playbook changed, in the language the playbook is already in, appended to `content.history` and naming playbooks by title rather than id. Required for `evolve`, `archive`, and `fork` into an existing entry.

### patch

Partial changes for `evolve` or `fork`, one key per operation. Never combine a replacement key and an append key for the same field.

### patch.knowledge_status

New status when the evidence has changed: `has_cases` once a real site is on record doing it, `proven` once this move has a result of its own (a test, published before-and-after numbers, or the user's own run).

### patch.set_tags

Replacement catalog tag slugs: 1 to 3, the main one first (0 to 3 on an `idea` or `has_cases`).

### patch.set_conditions

Replacement `conditions`, or null to clear.

### patch.set_at_a_glance

Replaces both fields, so send `best_for` along with `skip_if`. Null clears it.

### patch.set_basis

New `basis` sentence, or null to clear it. When the cases or sources behind it change, send it in the same call.

### patch.append_why_it_works

Reasons the source itself gives, added to `why_it_works`. On `proven`, send their quotes in `append_why_it_works_quotes` in the same call.

### patch.set_why_it_works

Replacement list; clear it with `[]` and `set_why_it_works_quotes` null. On `proven`, added or rewritten points need their quotes in the same call.

### patch.append_why_it_works_quotes

New verbatim quotes for `why_it_works` (not together with `set_why_it_works_quotes`).

### patch.set_why_it_works_quotes

Replacement list, required on `proven` while `why_it_works` is there, or null to clear.

### patch.set_flow

Replacement funnel or loop, only when the source lays out a real one, or null to remove.

### patch.append_proof

Cases to add to `proof`, whichever way they turned out.

### patch.set_proof

Replaces the whole list of cases (not together with `append_proof`).

### patch.update_proof

Changes to single cases, matched by `index` counting from 0: send only the fields that change, and null to clear an optional one. Prefer it over `set_proof` for a fix; `quotes` replaces the quotes of that case only.

### patch.set_comparison_table

Replacement comparison table, or null to remove.

### patch.set_prerequisites

Replacement `prerequisites`, or null to clear.

### patch.append_steps

Steps to add at the end.

### patch.set_steps

Replacement list of steps (not together with `append_steps`). Keep each unchanged step's `id` so that `my_notes.step_notes` stay attached; removed ids are never reused.

### patch.update_steps

Changes to single steps, matched by `id`: send only the fields that change, and null to clear an optional one. Prefer it over `set_steps` for a fix.

### patch.append_sources

New sources under unused ref ids (R2, R3, ...), each with its `author`; `publisher` defaults to the domain of the page, `verified_at` (the YYYY-MM-DD day you read it) to today. `published_at` needs a `date_note` on what the page says about its date, unless it is a full YYYY-MM-DD date.

### patch.update_sources

Corrections to existing sources, matched by `ref`: send only the fields that change, and null to clear an optional one.

### patch.set_claim_verdict

Replacement `claim_verdict`, or null to clear.

### patch.append_objections

Someone new who argues against the playbook; the status stays as it is. When a new source found something else, append its result to `proof` instead.

### patch.set_objections

Replacement list of objections, or null to clear.

### patch.append_related

Links to add. Naming a linked id again replaces its `why`, and its `relation` when you send one.

### patch.set_related

Replacement list of links, or an empty array to clear.

### patch.set_superseded

Optional record of the retirement; auto-filled from `change_reason` when `evolution_action` is `SUPERSEDE`.

### patch.set_upstream

Moves the official base after aligning or merging, or null to clear.

### patch.set_official_relations

Replaces the judgments about official playbooks, or null to clear.

### patch.mark_official_checked

Set true with `evolution_action` `CHECK` to mark this entry compared with the official library along with another `CHECK` change. To only mark entries, use `action` `mark_official_checked`.

### patch.set_notes

Optional replacement `notes` string, or null to clear.

### my_notes

Personal and project-specific layer updated alongside `evolve` or `fork`, stored separately from the general body.

### my_notes.project_id

Project these notes belong to, from `get_my_projects`, or null for general notes. Never create a project for this on your own: save with null and ask.

### my_notes.step_notes

Personal notes or examples per step, merged by `step_id` (null is the playbook as a whole). What you leave out stays, but a `note` or `examples` you send replaces the one on that step; null clears a field, and `[]` clears all.

### my_notes.first_test

Optional small trial for the user's product: the one thing to try first, the result that justifies more, and the time, spend or metric line at which to stop. Null clears it.

### my_notes.runs

Full replacement list of the user's own runs (not together with `append_runs`).

### my_notes.append_runs

The user's own runs to add, each with its YYYY-MM-DD date and what they tried and what happened (not together with `runs`).

### reconcile_markdown_sha256

Optional 64-character SHA-256 hex digest of the current local Markdown body to resolve a hand-edited Markdown conflict on `evolve`.

### allow_duplicate

Set true during `fork` only after `PLAYBOOK_DUPLICATE_DETECTED`, once you read the playbook with the same title and it is distinct. Defaults to false.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Titles and links of official playbooks come back in it when there is a translation, otherwise in English; a `fork` with `patch` starts from the official text in that language.

### validate_only

Set true with `evolve` or `fork` to run all checks without writing. Defaults to false.

### archived

Set true to soft-archive or false to restore when `action` is `archive` or `evolve`. Requires `change_reason`.

### merged_into_playbook_id

With `action` `archive` and `archived` true: official playbook that now covers this entry.

### rollback_to_version

Prior version number from recent revisions to restore when `action` is `rollback`.

### import_key

Optional stable key (such as `local_pb_<slug>`) for idempotent local-to-hosted import.

## Local parameters

### language

No effect on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### action

`evolve` edits the content, `fork` makes a copy, `rollback` brings back an earlier text, and `archive` archives or restores; each takes the fields listed for it in the description. `mark_official_checked` is not used on a self-hosted server.

### private_playbook_ids

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### merged_into_playbook_id

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.set_official_relations

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.mark_official_checked

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.set_tags

Replacement tag slugs: 1 to 3, lowercase with underscores (0 to 3 on an `idea` or `has_cases`).

### source_playbook_id

Another local playbook (`local_pb_<slug>`) to fork when `action` is `fork`.

### import_key

Not used on a self-hosted server.

### private_playbook_id

Existing local playbook id (`local_pb_<slug>`). Required for `evolve`, `rollback`, or `archive`.

### patch.set_upstream

Not used on a self-hosted server.

### change_reason

Concise explanation of why the playbook is changing, required for `evolve` and `archive`. An `evolve` appends it to `content.history`; archiving and restoring keep it in the file header instead (`archive_note: <reason>` while archived, `restore_note: <reason>` after a restore).

### content

Full rebuilt playbook body for `fork`, instead of `patch`; write it in the language the user is using in this chat. Same fields as `content` on `save_my_playbook`.
