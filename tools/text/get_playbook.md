# get_playbook

## Title

Read a growth playbook

## Description

Read the full Quiet Winners growth playbook for a given `playbook_id`, including its structured editorial content (thesis, at-a-glance facts, why it works, proof, watch-outs, first test, how-to guide, and cited sources), monthly cohort statistics, and representative site examples. Read-only and spends no credits.

Use this tool after shortlisting one or two candidates with `search_playbooks`. Pass `project_id` or `context_override` so representative examples prioritize sites closest to the user's product, stage, and constraints.

Hosted live playbooks return structured `content`, rendered `body_markdown`, honest monthly adoption and tracking metrics (`stats` without causal win-rate claims), and representative `benchmark`, `crash`, and `recovery` examples with `evidence_urls`. Free sample playbooks (`is_sample` true) are readable on any tier; other hosted playbooks require a Pro or Max membership (`MEMBERSHIP_REQUIRED`). In offline local mode, this tool reads a matching Markdown or YAML file from your local playbooks directory when present, or returns `SERVICE_UNAVAILABLE` with guidance to connect a Quiet Winners account.

## Parameters

### playbook_id

Identifier of the playbook to read, returned by `search_playbooks`.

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

### fields

Optional list of top-level `content` section names (such as `thesis`, `why_it_works`, `proof`, `watch_outs`, `first_test`, `how_to`, or `sources`) to keep while trimming unselected sections to save tokens.
