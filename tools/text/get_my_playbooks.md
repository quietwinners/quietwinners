# get_my_playbooks

## Title

Read, list, or audit private playbooks

## Description

List, read, or audit the user's private Quiet Winners playbooks. Read-only and spends no credits.

In `list` mode (default when `private_playbook_id` is omitted), returns compact metadata (`entry_kind`, `knowledge_status`, `evidence_level`, `tags`, `custom_tags`, `conditions`, `best_for`, `source_urls`, `related_ids`, and `first_test_kill_criteria`) without returning full bodies. Filter by `query`, `tags` (catalog tags), `custom_tags` (personal labels), `budget`, `cadence`, `team_size`, `time_to_results`, `include_archived`, or `include_superseded`.

Pass `private_playbook_id` (or `mode` `detail`) to read one private playbook's structured `content` and derived `body_markdown`, with optional `fields` trimming, `include_related` one-hop summaries, and `include_revisions` (up to five recent revisions). Pass `mode` `audit` to run deterministic validation and freshness checks across all private playbooks (reporting contested entries, entries whose latest verification date across sources or proof, or `updated_at` when none, is over 180 days old, and entries with > 50% inference-only statements).

Name versions to people by `version_label` (such as 2.1); saves take the integer `base_version`. An entry built on an official playbook carries `upstream`: the user's own version based on official `version`. `behind` true means the official playbook has changed since (`current_version`), and `withdrawn` says the official playbook was withdrawn, why, and which official playbook took over. `official_relations` lists the official playbooks an entry replaces or disproves (both invalid for this user) or duplicates. An archived entry carries its `archive_note` and, after a merge, `merged_into`. The audit lists copies behind their official playbook (`upstream_behind_ids`) or whose official playbook was withdrawn (`upstream_withdrawn_ids`), entries without an official base that may overlap official playbooks published since they were last checked (`align_candidate_ids`), and entries whose judgment about an official playbook predates its latest change (`relation_recheck_ids`).

## Local description

List, read, or audit the user's own Quiet Winners playbooks on this self-hosted server: the YAML or Markdown files in the local playbooks directory, with ids of the form `local_pb_<slug>`. Read-only and spends no credits.

In `list` mode (default when `private_playbook_id` is omitted), returns compact metadata (`entry_kind`, `knowledge_status`, `evidence_level`, `tags`, `custom_tags`, `conditions`, `best_for`, `source_urls`, `related_ids`, and `first_test_kill_criteria`) without returning full bodies. Filter by `query`, `tags`, `custom_tags`, `budget`, `cadence`, `team_size`, `time_to_results`, `include_archived`, or `include_superseded`.

Pass `private_playbook_id` (or `mode` `detail`) to read one playbook's structured `content` and derived `body_markdown`, with optional `fields` trimming, `include_related` one-hop summaries, and `include_revisions` (up to five recent revisions). Pass `mode` `audit` to run deterministic validation and freshness checks across all of them (reporting contested entries, entries whose latest verification date across sources or proof, or `updated_at` when none, is over 180 days old, and entries with > 50% inference-only statements). Official playbooks, and copies forked from them, are part of the Quiet Winners cloud version. Name versions to people by `version_label` (such as 2.1); saves take the integer `base_version`.

## Parameters

### mode

Operation mode: `list` (compact metadata listing), `detail` (single playbook full content; inferred automatically when `private_playbook_id` is provided), or `audit` (deterministic health report across all private playbooks). Defaults to `list`.

### private_playbook_id

Optional private playbook identifier (`local_pb_<slug>` for local files or a hosted UUID). When provided, returns that playbook's structured `content`, derived `body_markdown`, and optional `revisions`.

### query

Optional plain-language search phrase used in `list` mode to filter private playbooks by metadata (`title`, `tags`, `custom_tags`, `summary`, and `best_for`) without scanning full bodies.

### tags

Optional list of catalog tag slugs used in `list` mode to filter private playbooks by their classified tags.

### custom_tags

Optional list of personal custom tag labels used in `list` mode to return only private playbooks matching all specified custom tags (case-insensitive).

### budget

Optional execution budget filter: `zero_budget`, `low_budget`, or `high_budget`.

### cadence

Optional execution cadence filter: `one_off`, `monthly`, `weekly`, or `daily`.

### team_size

Optional minimum team size filter: `solo`, `small_team`, or `large_team`.

### time_to_results

Optional expected horizon to meaningful results: `short_term`, `mid_term`, or `long_term`.

### include_superseded

When true, include playbooks with `knowledge_status` `superseded` in `list` mode. Defaults to false.

### include_revisions

When true together with `private_playbook_id`, includes up to five recent stored revisions (`revisions`) so the user can review changes or choose a version for `rollback_to_version`. Each revision carries its `version_label` and the `change_type` that produced it (null when it changed no content or no type was recorded). Defaults to false.

### include_related

When true together with `private_playbook_id`, returns compact summaries (`related_playbooks`) for one-hop linked playbooks listed in `content.related`. Defaults to false.

### fields

Optional list of `content` section names (such as `at_a_glance`, `claim_verdict`, `why_it_works`, `flow`, `proof`, `comparison_table`, `first_test`, `how_to`, or `sources`) to return in detail mode while omitting unselected sections to save tokens.

## Local parameters

### tags

Optional list of tag slugs used in `list` mode to filter the user's playbooks by their tags.

### private_playbook_id

Optional playbook id (`local_pb_<slug>`). When provided, returns that playbook's structured `content`, derived `body_markdown`, and optional `revisions`.

### include_revisions

When true together with `private_playbook_id`, includes the five most recent content versions (`revisions`) so the user can review changes or choose a version for `rollback_to_version`. Archiving, restoring and checks change no text, so they renumber the current version's revision instead of adding one. Each revision carries its `version_label` and the `change_type` that produced it (null when none was recorded). Defaults to false.
