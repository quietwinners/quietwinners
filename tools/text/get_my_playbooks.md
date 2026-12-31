# get_my_playbooks

## Title

Read, list, or audit private playbooks

## Description

List, read, or audit the user's private Quiet Winners playbooks. Read-only and spends no credits.

In `list` mode (default without `private_playbook_id`), returns compact metadata (`entry_kind`, `knowledge_status`, `tags`, `custom_tags`, `conditions`, `best_for`, `skip_if`, `basis`, `source_urls`, `related_ids`, and up to 3 linked titles in `see_also`). `basis` says who tried it, on what product, how it was measured and when, or who suggested it. Pass `mode` `dedup` for a minimal 6-field list (`private_playbook_id`, `title`, `summary`, `entry_kind`, `tags`, `source_urls`) when checking for duplicates before intake. Filter by `query`, `tags`, `custom_tags`, `budget`, `cadence`, `team_size`, `time_to_results`, `needs_official_check`, `include_archived`, or `include_superseded`.

Pass `private_playbook_id` (or `mode` `detail`) for full structured `content` and attached personal notes (`my_notes`, filtered by `project_id` or all entries with `project_name`), plus `related_playbooks` (the title, summary, `relation` and link reason of every playbook it links to), with optional `fields` and `include_revisions` (up to five recent versions). An official playbook listed without a `url` links to `url_format` with its id filled in. Pass `mode` `audit` for health and freshness checks (entries that fail validation and entries unverified for > 180 days).

A `proven` entry that was never checked against its source comes with `VERIFY_PLAYBOOK` and no `url`: run `verify_my_playbook` to get one, and link the title to it when you name the entry. Name versions by `version_label` (such as 2.1); saves take integer `base_version`. Copies on an official playbook carry `upstream` (`version`, `behind`, `current_version`, `withdrawn`). `official_relations` lists official playbooks an entry replaces, disproves, or duplicates, and those the user keeps beside it (`kept_separate`). Archived entries carry `archive_note` and, after a merge, `merged_into_playbook_id` (plus `merged_into_withdrawn`). `audit` also returns `upstream_behind_ids`, `upstream_withdrawn_ids`, `align_candidate_ids`, and `relation_recheck_ids`.

## Local description

List, read, or audit the user's own Quiet Winners playbooks on this self-hosted server (YAML or Markdown files in the local playbooks folder, with `local_pb_<slug>` ids). Read-only and spends no credits.

In `list` mode (default without `private_playbook_id`), returns compact metadata (`entry_kind`, `knowledge_status`, `tags`, `custom_tags`, `conditions`, `best_for`, `skip_if`, `basis`, `source_urls`, `related_ids`, and up to 3 linked titles in `see_also`) without full bodies. `basis` says who tried it, on what product, how it was measured and when, or who suggested it. Pass `mode` `dedup` for a minimal 6-field list (`private_playbook_id`, `title`, `summary`, `entry_kind`, `tags`, `source_urls`) when checking for duplicates before intake. Filter by `query`, `tags`, `custom_tags`, `budget`, `cadence`, `team_size`, `time_to_results`, `include_archived`, or `include_superseded`.

Pass `private_playbook_id` (or `mode` `detail`) for full structured `content` and attached personal notes (`my_notes`, filtered by `project_id` or all entries with `project_name`), plus `related_playbooks` (the title, summary, `relation` and link reason of every playbook it links to), with optional `fields` and `include_revisions` (up to five recent versions). Pass `mode` `audit` for health and freshness checks (entries that fail validation and entries unverified for > 180 days). Official playbooks and forks live in the Quiet Winners cloud version. A `proven` entry that was never checked against its source comes with `VERIFY_PLAYBOOK` and no `url`: run `verify_my_playbook` to get one, and link the title to it when you name the entry. Name versions to people by `version_label` (such as 2.1); updates take integer `base_version`.

## Parameters

### mode

Mode: `list` (compact metadata, default), `dedup` (minimal 6-field list for intake deduplication), `detail` (one full entry with `my_notes`; automatic when `private_playbook_id` is passed), or `audit` (health report across all private playbooks).

### private_playbook_id

Optional private playbook id (`local_pb_<slug>` locally, or a hosted UUID). Returns structured `content`, `my_notes`, and optional `revisions`.

### project_id

Optional project id from `get_my_projects` to filter returned `my_notes` in `detail` mode to that project (general personal notes with null `project_id` stay included). Omit to return all personal notes attached to the playbook with each entry's `project_name`.

### query

Optional keywords to search in `list` or `dedup` mode, ranked by closest match. Matches each word independently across `title`, `tags`, `custom_tags`, `summary`, `best_for`, and `basis`; hyphens and plurals are normalized. Use terms the entries would contain, in the language they are written in.

### tags

Optional list of catalog tag slugs to filter private playbooks in `list` or `dedup` mode.

### custom_tags

Optional list of personal custom tag labels in `list` or `dedup` mode (returns entries matching all given labels, case-insensitive).

### budget

Optional budget filter: `zero_budget`, `low_budget`, or `high_budget`.

### cadence

Optional cadence filter: `one_off`, `monthly`, `weekly`, or `daily`.

### team_size

Optional minimum team size filter: `solo`, `small_team`, or `large_team`.

### time_to_results

Optional time-to-results filter: `short_term`, `mid_term`, or `long_term`.

### include_superseded

Include entries with `knowledge_status` `superseded` in `list` or `dedup` mode. Defaults to false.

### needs_official_check

When true with `list` or `dedup`, returns only entries never compared with the official library, saved while the user had no membership to read it. Read the official titles under their tags (`search_playbooks`, `mode` `index`), open those that could be the same move, then mark every entry you went through (`update_my_playbook`, `action` `mark_official_checked`). Defaults to false.

### include_revisions

When true with `private_playbook_id`, returns up to five recent revisions (`revisions`) so the user can review history or pick a `rollback_to_version`. Each revision carries its `version_label` and the `change_type` that produced it, when one was recorded. Defaults to false.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Titles and links of official playbooks come back in it when there is a translation, otherwise in English.

### include_related

With `private_playbook_id`, include `related_playbooks`: the title, summary and link reason (`why`) of every playbook this one links to, except archived and replaced ones (`true` by default), the other side of the same decision (`relation` `either_or`) at the top, then other ways to do the same job (`alternative`). Read them before you advise: weigh an `either_or` against this one for the user's product, and let the user hear of the other ways even when this one suits them. Set `false` for this playbook alone.

### fields

Optional list of `content` sections (`at_a_glance`, `claim_verdict`, `why_it_works`, `flow`, `proof`, `comparison_table`, `how_to`, `sources`) to keep in detail mode to save tokens.

## Local parameters

### language

No effect on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### needs_official_check

Official playbooks live in the Quiet Winners cloud version, so `true` returns no playbooks on a self-hosted server. Defaults to false.

### tags

Optional list of tag slugs to filter the user's playbooks in `list` or `dedup` mode.

### private_playbook_id

Optional playbook id (`local_pb_<slug>`). Returns structured `content`, `my_notes`, and optional `revisions`; `body_markdown` too when the file was written or edited by hand and its text differs from `content`.

### include_revisions

When true with `private_playbook_id`, returns the five most recent content versions (`revisions`) for review or `rollback_to_version`. Archiving, restoring, and checks change no text, so they renumber the current version's revision instead of adding one. Each revision carries its `version_label` and the `change_type` that produced it, when one was recorded. Defaults to false.
