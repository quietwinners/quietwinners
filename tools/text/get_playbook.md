# get_playbook

## Title

Read one or more founder playbooks

## Description

Read the full Quiet Winners founder playbook for a single `playbook_id`, or read a focused batch of up to 10 shortlisted playbooks using `playbook_ids`, including structured editorial content (tags, who it fits, conditions, why it works, real examples, steps with their cautions, an optional small test or, for a `claim_check`, the corrected belief and its evidence, and cited sources), monthly cohort statistics, and representative site examples. Read-only and spends no credits.

Use this tool only for the 1 to 5 playbooks you shortlisted with `search_playbooks` for the user's current question so context stays focused and relevant; do not bulk-export or systematically dump the catalog. Pass `project_id` or `context_override` so representative examples prioritize sites closest to the user's product, stage, and constraints.

Hosted live playbooks return structured `content`, rendered `body_markdown`, honest monthly adoption and tracking metrics (`stats` without causal win-rate claims), and representative `benchmark`, `crash`, and `recovery` examples with `evidence_urls`. Free sample playbooks (`is_sample` true) are readable on any tier; other hosted playbooks require a Pro or Max membership (`MEMBERSHIP_REQUIRED`). For a signed-in user each playbook also carries `my_version` (their own version of it, and whether it is behind) and `invalidated_for_me` (one of their playbooks replaces or disproves it): advise from their version, and do not recommend one that is invalid for them. Each playbook carries `version_label` (such as 2.1) for the version read, and a single read adds `latest_version_label` for the newest: name versions to people by these labels.

## Local description

Read one Quiet Winners playbook from the user's own files on this self-hosted server by `playbook_id`, or a focused batch of up to 10 shortlisted ones using `playbook_ids`, including its structured content (tags, who it fits, conditions, why it works, real examples, steps with their cautions, an optional small test or, for a `claim_check`, the corrected belief and its evidence, and cited sources). Read-only and spends no credits.

Use this tool only for the playbooks you shortlisted with `search_playbooks` for the user's current question, so context stays focused.

It reads matching Markdown or YAML files from the local playbooks directory and returns `PLAYBOOK_NOT_FOUND` for any other id. Each playbook carries its `version_label` (such as 2.1): name versions to people by it. Official playbooks, with their monthly cohort statistics and representative site examples, are part of the Quiet Winners cloud version.

## Parameters

### playbook_id

Identifier of a single playbook to read, returned by `search_playbooks`. Provide either `playbook_id` or `playbook_ids`, not both.

### playbook_ids

Batch list of 1 to 10 shortlisted playbook identifiers to read together when comparing candidate tactics. Provide either `playbook_id` or `playbook_ids`, not both.

### context_override

Optional live product context used to select representative examples closest to the user's current product without editing saved project memory.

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

Optional list of acquisition channels already active or available.

### context_override.exclusions

Optional structured constraints describing models, channels, or site types to exclude when selecting examples.

### context_override.exclusions.business_models

Optional list of business models to rule out.

### context_override.exclusions.channels

Optional list of marketing channels to rule out.

### context_override.exclusions.site_types

Optional list of site or product categories to exclude.

### context_override.exclusions.notes

Optional short plain-language exclusion notes.

### include_examples

Whether to include representative `examples` alongside the playbook content (`true` by default). Set to `false` to fetch only the playbook guide and cohort statistics.

### include_related

When true, also returns compact summaries (`related_playbooks`) for one-hop linked playbooks listed in `content.related`. Defaults to false.

### version

Optional earlier version of the official playbook to read, such as the version a private copy was forked from (its `upstream` in `get_my_playbooks`). Works with `playbook_id` only; the answer carries `latest_version` and `latest_version_label`. The same access rules apply as for the current version.

### changes_since

Optional version to list changes from, such as a copy's `upstream.version` or a judged `official_relations[].version`. Works with `playbook_id` only; the answer then carries `changes`: each later official version with its `version_label`, `change_type` (`new`, `wording`, `addition`, `correction`, `scope`, or `withdrawal`), and `note`, which say how to bring the user's version up to date.

### fields

Optional list of top-level `content` section names (such as `at_a_glance`, `claim_verdict`, `why_it_works`, `flow`, `proof`, `comparison_table`, `first_test`, `how_to`, or `sources`) to keep while trimming unselected sections to save tokens.

## Local parameters

### include_examples

Ignored on a self-hosted server: representative site examples and cohort statistics are part of the Quiet Winners cloud version, and a local playbook returns its own content only.

### version

Not used on a self-hosted server: earlier versions of official playbooks are part of the Quiet Winners cloud version.
