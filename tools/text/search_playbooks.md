# search_playbooks

## Title

Search founder playbooks

## Description

Search Quiet Winners founder playbooks in three steps: browse live tags (`mode` `catalog`), filter paginated lists (`mode` `list`), or read a one-page topic overview (`mode` `summary` with `tag`). Read-only and spends no credits.

Pass the user's `language` on every call. Call `mode` `catalog` first to see live two-level tags, groups, counts, and notes (never guess tag slugs). Then call `mode` `list` with `tags`, `group`, condition filters (`budget`, `cadence`, `team_size`, `time_to_results`), `site_only`, `sort`, and `query` (or `project_id` / `context_override` for project-matched picks); page with `cursor` and `limit`.

In `list` mode, returns `catalog_size`, `total`, `next_cursor` while there is more, and compact summaries (`playbook_id`, `url`, `title`, `summary`, `knowledge_status`, `tags`, `conditions`, `best_for`, `skip_if`, `basis`, `evidence`, `rising_sites_count`, `is_sample`, `fit_reason`, `version_label`, `updated_at`, `see_also`, `requires_membership`) so you can pick 1 to 5 for `get_playbook`. `see_also` names up to 3 linked playbooks that may change the pick. `knowledge_status` says how far one is proven: `idea` (reasoned out), `has_cases` (real sites do it), or `proven` (it has a result of its own). `basis` says who tried it, on what product, how it was measured and when, or who suggested it (else see `evidence`). To recommend one, read it with `get_playbook`, link its title to its `url`, and give its `basis`, which `assumptions` in its `analysis` the user's product may not meet (or that it meets them all), and what to try first. Free samples (`is_sample` true) open on any tier; other hosted bodies need Pro or Max (`MEMBERSHIP_REQUIRED`). With `include_private` true, also returns `private_playbooks` metadata only for local selection and never sends private playbook body content to external models; call `get_my_playbooks` for full bodies. Signed-in rows also include `my_version` and `invalidated_for_me`: open their version instead and skip invalidated ones.

## Local description

Search the user's own Quiet Winners playbooks on this self-hosted server (YAML or Markdown files in the local playbooks folder). Read-only and spends no credits.

Call `mode` `list` with `tags`, condition filters (`budget`, `cadence`, `team_size`, `time_to_results`), and `query` (or `project_id` / `context_override`); page with `cursor` and `limit`. The official tag catalog (`catalog`), topic overviews (`summary`), and official library live in the Quiet Winners cloud version; here those modes return no entries plus `local_guidance`.

In `list` mode, returns `total`, `next_cursor` while there is more, compact summaries (`playbook_id`, `title`, `summary`, `knowledge_status`, `tags`, `conditions`, `best_for`, `skip_if`, `basis`, `evidence`, `version_label`, `updated_at`, `see_also`), and `local_guidance`; call `get_playbook` with a returned `playbook_id` to read one. `see_also` names up to 3 linked playbooks that may change the pick. `basis` says who tried it, on what product, how it was measured and when, or who suggested it (else see `evidence`). To recommend one, read it with `get_playbook`, then give its `basis`, which `assumptions` in its `analysis` the user's product may not meet (or that it meets them all), and what to try first. With `include_private` true, also returns `private_playbooks` metadata only; call `get_my_playbooks` with `private_playbook_id` for the full body.

## Parameters

### mode

Lookup mode: `catalog` (live two-level tag directory), `list` (paginated playbook search, default), or `summary` (one-page overview for one `tag`).

### tag

Tag slug or alias: required for `mode` `summary`, or accepted as single-tag shorthand in `mode` `list`.

### query

Optional plain-language search phrase describing the product, audience, or goal.

### context_override

Optional live product context that overrides the saved project snapshot for this call without editing project memory.

### context_override.pitch

Optional one- or two-sentence summary of the product and target users.

### context_override.stage

Optional product stage: `exploring`, `pre_launch`, `launched`, or `scaling`.

### context_override.markets

Optional two-letter ISO country codes (such as US or GB).

### context_override.languages

Optional BCP 47 language tags (such as en or es).

### context_override.budget_tier

Optional marketing budget of the user's own project: `bootstrapped`, `low`, `medium`, or `high`. To filter playbooks by what they cost, use `budget`.

### context_override.channels

Optional active or available acquisition channels (such as seo, newsletter, or reddit).

### context_override.exclusions

Optional models, channels, or site types to exclude from recommendations.

### context_override.exclusions.business_models

Optional business models to rule out (such as enterprise sales or hardware).

### context_override.exclusions.channels

Optional marketing channels to rule out (such as paid ads or cold email).

### context_override.exclusions.site_types

Optional site or product categories to exclude (such as mobile apps or marketplaces).

### context_override.exclusions.notes

Optional short plain-language exclusion notes.

### tags

Optional list of up to 10 tag slugs or aliases (read live slugs from `mode` `catalog`); a parent tag automatically includes its child tags.

### group

Optional top-level tag group filter: `research`, `product`, `qa_infra`, `acquisition`, `conversion`, `retention`, `analytics`, or `ops`.

### budget

Optional filter on what a tactic costs to run: `zero_budget`, `low_budget`, or `high_budget`. The user's own marketing budget goes in `context_override.budget_tier`.

### cadence

Optional cadence filter: `one_off`, `monthly`, `weekly`, or `daily`.

### team_size

Optional minimum team size filter: `solo`, `small_team`, or `large_team`.

### time_to_results

Optional time-to-results filter: `short_term`, `mid_term`, or `long_term`.

### site_only

Return only playbooks with at least one verified rising site example (`rising_sites_count` > 0). Defaults to false.

### sort

Ordering in `list` mode: `updated` (newest first, default) or `sites` (most rising site examples first).

### include_private

When true, include matching user private playbooks in `private_playbooks` using metadata only for local selection, never sending private playbook body content to external models. Call `get_my_playbooks` for full bodies. Defaults to false.

### include_superseded

Include playbooks marked `superseded`. Defaults to false.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Tag names and notes in `catalog`, titles and summaries in `list`, and the overview in `summary` come back in it, or in English when omitted or not available. Use those names and titles when you write to the user.

### cursor

`next_cursor` from the last page of the same search, for `list` mode. Omit it for the first page.

## Local parameters

### mode

Lookup mode: `list` (default) searches the user's own playbook files. `catalog` and `summary` live in the Quiet Winners cloud version and return no entries on a self-hosted server.

### tags

Optional list of up to 10 tag slugs matching tags already carried by the user's own playbooks (see `get_my_playbooks`).

### site_only

Rising site examples live in the Quiet Winners cloud version, so `true` returns no playbooks on a self-hosted server. Defaults to false.

### language

No effect on a self-hosted server: the named tag catalog lives in the Quiet Winners cloud version.

### sort

Ordering in `list` mode: `updated` (newest first, default). `sites` sorts by rising site examples, which exist only in the cloud version.
