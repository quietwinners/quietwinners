# get_my_playbooks

## Title

Read, list, or audit private growth playbooks

## Description

List, read, or audit the user's private Quiet Winners growth playbooks across hosted cloud storage and the local playbooks directory. Read-only and spends no credits.

In `list` mode (default when `private_playbook_id` is omitted), returns compact metadata (`entry_kind`, `knowledge_status`, `evidence_level`, `primary_phase`, `categories`, `source_urls`, `related_ids`, and `first_test_kill_criteria`) without returning full bodies. Filter by `query`, `phase`, `category`, `tags`, `include_archived`, or `include_superseded`.

Pass `private_playbook_id` (or `mode` `detail`) to read one private playbook's structured `content` and derived `body_markdown`, with optional `fields` trimming, `include_related` one-hop summaries, and `include_revisions` (up to five recent revisions). Pass `mode` `audit` to run deterministic validation and freshness checks across all private playbooks (reporting contested entries, entries whose latest verification date across sources or proof — or `updated_at` when none — is over 180 days old, and entries with > 50% inference-only statements). Local playbooks use the `local_pb_<slug>` prefix; hosted playbooks use UUIDs.

## Parameters

### mode

Operation mode: `list` (compact metadata listing), `detail` (single playbook full content; inferred automatically when `private_playbook_id` is provided), or `audit` (deterministic health report across all private playbooks). Defaults to `list`.

### private_playbook_id

Optional private playbook identifier (`local_pb_<slug>` for local files or a hosted UUID). When provided, returns that playbook's structured `content`, derived `body_markdown`, and optional `revisions`.

### query

Optional plain-language search phrase used in `list` mode to filter private playbooks by metadata (`title`, `tags`, `summary`, lifecycle phase, and categories) without scanning full bodies.

### phase

Optional product lifecycle phase filter (`idea_validation`, `product_design`, `build_ship`, `acquisition`, `activation_revenue`, or `retention_growth`) matching a playbook's primary or secondary phase.

### category

Optional category filter (such as `demand_validation`, `programmatic_seo`, `pricing_paywalls`, or `ops_compliance`) used in `list` mode.

### tags

Optional list of tag names used in `list` mode to return only private playbooks matching all specified tags (case-insensitive).

### include_superseded

When true, include playbooks with `knowledge_status` `superseded` in `list` mode. Defaults to false.

### include_revisions

When true together with `private_playbook_id`, includes up to five recent stored revisions (`revisions`) so the user can review changes or choose a version for `rollback_to_version`. Defaults to false.

### include_related

When true together with `private_playbook_id`, returns compact summaries (`related_playbooks`) for one-hop linked playbooks listed in `content.related`. Defaults to false.

### fields

Optional list of `content` section names (such as `thesis`, `why_it_works`, `proof`, `watch_outs`, `first_test`, `how_to`, or `sources`) to return in detail mode while omitting unselected sections to save tokens.
