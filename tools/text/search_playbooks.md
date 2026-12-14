# search_playbooks

## Title

Search growth playbooks

## Description

Search Quiet Winners growth playbooks matching a product pitch, stage, budget tier, growth engine, or saved project context. Read-only and spends no credits.

Use this tool when the user asks which growth tactics fit their product, wants alternatives to a channel they ruled out, or needs compact candidate playbooks before reading one in full with `get_playbook`. Pass `project_id` to match against a saved project, or pass `context_override` when live workspace context or what the user said in this turn is fresher than the saved snapshot.

Returns `catalog_size` (total searchable playbooks available before filtering, so `0` distinguishes an empty catalog from zero filter matches) and compact summaries (`playbook_id`, `title`, `summary`, `entry_kind`, `knowledge_status`, `evidence_level`, `primary_phase`, `secondary_phases`, `categories`, `is_sample`, `fit_reason`, `stats_period`, `adopted_count`, and `requires_membership`) so your AI can shortlist one or two playbooks before calling `get_playbook`. Free sample playbooks (`is_sample` true) are readable on any tier; other hosted playbook bodies and benchmark examples require a Pro or Max membership (`MEMBERSHIP_REQUIRED` on `get_playbook`). When `include_private` is true, also returns `private_playbooks` containing private playbook metadata only (`private_playbook_id`, `storage`, `title`, `tags`, `summary`, `entry_kind`, `knowledge_status`, `evidence_level`, `primary_phase`, `secondary_phases`, `categories`, `source_urls`, `related_ids`, and `updated_at`) for local selection and never sends private playbook body content to external models; call `get_my_playbooks` with `private_playbook_id` to read the full body. In offline local mode, this tool searches only your local playbooks directory when configured and returns `local_guidance` explaining how to connect a Quiet Winners account for live playbooks.

## Parameters

### query

Optional plain-language description of the product, audience, or growth goal to match playbooks against.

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

### phase

Optional product lifecycle phase filter (`idea_validation`, `product_design`, `build_ship`, `acquisition`, `activation_revenue`, or `retention_growth`) matching each playbook's primary or secondary phase.

### category

Optional category filter (such as `demand_validation`, `programmatic_seo`, `pricing_paywalls`, or `ops_compliance`) or site category filter to narrow matching playbooks.

### growth_engine

Optional growth-engine filter (such as seo, paid, or social) to narrow matching playbooks.

### stage

Optional product stage filter: `exploring`, `pre_launch`, `launched`, or `scaling`.

### budget_tier

Optional budget tier filter: `bootstrapped`, `low`, `medium`, or `high`.

### include_private

When true, includes matching user private playbooks in `private_playbooks` using metadata only (`private_playbook_id`, `storage`, `title`, `tags`, `summary`, `entry_kind`, `knowledge_status`, `evidence_level`, `primary_phase`, `secondary_phases`, `categories`, `source_urls`, `related_ids`, and `updated_at`) for local selection, never sending private playbook body content to external models. Call `get_my_playbooks` with `private_playbook_id` to read the full body. Defaults to false.

### include_superseded

When true, include playbooks marked `superseded` in the returned results. Defaults to false so retired playbooks are hidden unless requested.
