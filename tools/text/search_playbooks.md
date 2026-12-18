# search_playbooks

## Title

Search founder playbooks

## Description

Search Quiet Winners founder playbooks using a three-step progressive workflow: browse the live tag catalog (`mode` `catalog`), filter paginated playbook lists (`mode` `list`), or read a one-page topic summary (`mode` `summary`). Read-only and spends no credits.

Call `mode` `catalog` first when you need to discover the current official two-level tags, group structure, playbook counts, and disambiguation notes (never guess tag slugs). Then call `mode` `list` with `tags`, `group`, condition filters (`budget`, `cadence`, `team_size`, `time_to_results`), `site_only`, `sort`, `query`, `page`, and `limit` (or pass `project_id` / `context_override` for project-matched recommendations). Call `mode` `summary` with `tag` to read the one-page summary for a topic before opening individual playbooks.

In `list` mode, returns `catalog_size`, `total`, `page`, `limit`, `has_more`, and compact summaries (`playbook_id`, `title`, `summary`, `tags`, `conditions`, `best_for`, `skip_if`, `rising_sites_count`, `is_sample`, `fit_reason`, `version_label`, `updated_at`, and `requires_membership`) so you can shortlist 1 to 5 playbooks before calling `get_playbook`. Free samples (`is_sample` true) work on any tier; other hosted bodies require Pro or Max (`MEMBERSHIP_REQUIRED`). When `include_private` is true, also returns `private_playbooks` metadata only (`private_playbook_id`, `storage`, `title`, `tags`, `custom_tags`, `summary`, `entry_kind`, `knowledge_status`, `evidence_level`, `conditions`, `best_for`, `source_urls`, `related_ids`, `version_label`, `updated_at`) for local selection and never sends private playbook body content to external models; call `get_my_playbooks` with `private_playbook_id` to read the full body. For a signed-in user each row also carries `my_version` (their own version of that official playbook) and `invalidated_for_me` (one of their playbooks replaces or disproves it): open their version instead, and do not recommend one that is invalid for them.

## Local description

Search the user's own Quiet Winners playbooks on this self-hosted server: the YAML or Markdown files in the local playbooks directory. Read-only and spends no credits.

Call `mode` `list` with `tags`, condition filters (`budget`, `cadence`, `team_size`, `time_to_results`), `query`, `page`, and `limit` (or pass `project_id` / `context_override` for project-matched results). The official tag catalog (`mode` `catalog`), topic summaries (`mode` `summary`), and the official playbook library are part of the Quiet Winners cloud version; here those modes return no entries, with `local_guidance`.

In `list` mode, returns `total`, `page`, `limit`, `has_more`, compact summaries of the matching files (`playbook_id`, `title`, `summary`, `tags`, `conditions`, `best_for`, `skip_if`, `version_label`, and `updated_at`), and `local_guidance` naming the directory it reads; call `get_playbook` with a returned `playbook_id` to read one. When `include_private` is true, also returns `private_playbooks` metadata only (`private_playbook_id`, `storage`, `title`, `tags`, `custom_tags`, `summary`, `entry_kind`, `knowledge_status`, `evidence_level`, `conditions`, `best_for`, `source_urls`, `related_ids`, `version_label`, `updated_at`); call `get_my_playbooks` with `private_playbook_id` to read the full body.

## Parameters

### mode

Progressive lookup mode: `catalog` (live two-level tag directory with counts and notes), `list` (paginated playbook search, default), or `summary` (one-page topic overview for a single `tag`).

### tag

Tag slug or alias: required when `mode` is `summary` to read a one-page topic overview, or accepted as a single-tag filter shorthand when `mode` is `list`.

### query

Optional plain-language search phrase or description of the product, audience, or growth goal to match playbooks against.

### context_override

Optional live product context that temporarily overrides the saved project snapshot for this call without modifying saved project memory.

### context_override.pitch

Optional one- or two-sentence summary of the product and target users.

### context_override.stage

Optional product lifecycle stage: `exploring`, `pre_launch`, `launched`, or `scaling`.

### context_override.markets

Optional list of two-letter ISO country codes (such as US or GB) for target markets.

### context_override.languages

Optional list of BCP 47 language tags (such as en or es) for target languages.

### context_override.budget_tier

Optional marketing budget tier: `bootstrapped`, `low`, `medium`, or `high`.

### context_override.channels

Optional list of acquisition channels already active or available (such as seo, newsletter, or reddit).

### context_override.exclusions

Optional structured constraints describing models, channels, or site types to exclude from recommendations.

### context_override.exclusions.business_models

Optional list of business models to rule out (such as enterprise sales or hardware).

### context_override.exclusions.channels

Optional list of marketing channels to rule out (such as paid ads or cold email).

### context_override.exclusions.site_types

Optional list of site or product categories to exclude (such as mobile apps or marketplaces).

### context_override.exclusions.notes

Optional short plain-language exclusion notes for constraints not covered by the lists above.

### tags

Optional list of up to 10 tag slugs or aliases (discover live slugs via `mode` `catalog`); selecting a parent tag automatically includes playbooks tagged with its child tags.

### group

Optional top-level tag group filter: `research`, `product`, `qa_infra`, `acquisition`, `conversion`, `retention`, `analytics`, or `ops`.

### budget

Optional execution budget filter: `zero_budget`, `low_budget`, or `high_budget`.

### cadence

Optional execution cadence filter: `one_off`, `monthly`, `weekly`, or `daily`.

### team_size

Optional minimum team size filter: `solo`, `small_team`, or `large_team`.

### time_to_results

Optional expected horizon to meaningful results: `short_term`, `mid_term`, or `long_term`.

### site_only

When true, return only playbooks that have at least one verified rising site example attached (`rising_sites_count` > 0). Defaults to false.

### sort

Result ordering in `list` mode: `updated` (recently updated first, default) or `sites` (most verified rising sites first).

### include_private

When true, includes matching user private playbooks in `private_playbooks` using metadata only (`private_playbook_id`, `storage`, `title`, `tags`, `custom_tags`, `summary`, `entry_kind`, `knowledge_status`, `evidence_level`, `conditions`, `best_for`, `source_urls`, `related_ids`, and `updated_at`) for local selection, never sending private playbook body content to external models. Call `get_my_playbooks` with `private_playbook_id` to read the full body. Defaults to false.

### include_superseded

When true, include playbooks marked `superseded` in the returned results. Defaults to false so retired playbooks are hidden unless requested.

### page

1-based page number for paginated results in `list` mode. Defaults to 1.

## Local parameters

### mode

Lookup mode: `list` (default) searches the user's own playbook files. `catalog` (the official tag directory) and `summary` (official topic overviews) are part of the Quiet Winners cloud version; on a self-hosted server they return no entries.

### tags

Optional list of up to 10 tag slugs to filter the user's own playbooks by; use tags those playbooks already carry (see `get_my_playbooks`).

### site_only

Rising site examples are part of the Quiet Winners cloud version, so on a self-hosted server `true` returns no playbooks. Defaults to false.

### sort

Result ordering in `list` mode: `updated` (recently updated first, default). `sites` orders by rising site examples, which only the cloud version has.
