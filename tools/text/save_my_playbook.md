# save_my_playbook

## Title

Save, evolve, fork, or archive a private playbook

## Description

Create, evolve with partial patches, fork from an official playbook, roll back, or soft-archive a structured private Quiet Winners growth playbook in hosted storage or the local playbooks directory. Spends no credits and never hard-deletes data.

Always ask the user to confirm the exact action and content before calling this tool, and never call it from scheduled or automated runs. Create, evolve, and fork writes run deterministic tiered validation gates (secret detection, dangling [R#] citation checks, controlled lifecycle phase and category vocabularies, active completeness, and duplicate source or title checks, with relaxed inbox defaults for private drafts and first-party notes) and return `PLAYBOOK_VALIDATION_FAILED` or `PLAYBOOK_DUPLICATE_DETECTED` with actionable fix paths; archive and rollback preserve existing snapshots without rewriting content.

Use `action` `create` with `title` and structured `content` (either quick `draft` or complete `active`, up to 32 KB); `action` `evolve` with `private_playbook_id`, `base_version`, `evolution_action`, `change_reason`, and partial `patch` to merge updates without losing prior history; `action` `fork` with `source_playbook_id` to copy an official playbook into your private library with back-link; `action` `rollback` with `rollback_to_version`; or `action` `archive` with `archived`. Local (`local_pb_<slug>`) and hosted (UUID) IDs are strictly routed by prefix.

## Parameters

### action

Mutation to perform: `create`, `evolve`, `fork`, `rollback`, or `archive`. Omit only when unambiguous from the other parameters.

### private_playbook_id

Existing private playbook identifier from `get_my_playbooks` (`local_pb_<slug>` for local files or a hosted UUID). Omit for `create` or `fork`; required for `evolve`, `rollback`, or `archive`.

### source_playbook_id

Official public playbook identifier (for example pb_programmatic_seo or a slug) to copy into your private library when `action` is `fork`.

### storage

Target storage (`hosted` or `local`) when creating or forking a new private playbook in hybrid mode. Defaults to `hosted` when connected and `local` offline; must match the ID prefix when `private_playbook_id` is supplied.

### base_version

Current `base_version` from `get_my_playbooks`. Required for `evolve`, `rollback`, or `archive` (`PRIVATE_PLAYBOOK_VERSION_CONFLICT` if stale); omit for `create` or `fork`.

### title

Display title for the private playbook (up to 160 characters). Required for `create`; optional override for `fork` or `evolve`.

### tags

Optional list of short tag labels (up to 20 unique tags) used to organize and filter the private playbook.

### summary

Concise summary of the private playbook (up to 400 characters) returned in metadata listings and `search_playbooks` (`include_private` true).

### applies_to

Optional controlled applicability metadata (`site_types`, `stages`, `budget_tiers`, `markets`, `languages`, and `channels`) used for filtering.

### applies_to.site_types

Optional list of controlled site type identifiers (such as saas, ai_tool, or tool_utility).

### applies_to.stages

Optional list of project lifecycle stages (`exploring`, `pre_launch`, `launched`, `scaling`).

### applies_to.budget_tiers

Optional list of marketing budget tiers (`bootstrapped`, `low`, `medium`, `high`).

### applies_to.markets

Optional list of two-letter ISO country codes (such as US or GB).

### applies_to.languages

Optional list of BCP 47 language tags (such as en or zh-Hans).

### applies_to.channels

Optional list of acquisition or lifecycle channel identifiers (such as `programmatic_seo`, `x`, or email_marketing).

### content

Structured 5-block playbook body (up to 32 KB serialized JSON) with lifecycle phase and category classification, execution steps, reality check, first test, and cited sources. Required for `create`; optional customization override for `fork`.

### content.entry_kind

Required entry type: `tactic`, `case_study`, or `claim_check`.

### content.knowledge_status

Maturity status: `draft` (quick capture, relaxed deep fields), `active` (full validation), `contested` (requires `conflicts`), or `superseded` (requires `superseded` reason).

### content.evidence_level

Strength of the core conclusion: `L1` (official policy or spec), `L2` (controlled study), `L3` (first-party or observed external data), `L4` (author claim or post), or `L5` (synthesis or inference).

### content.primary_phase

Primary product lifecycle phase (`idea_validation`, `product_design`, `build_ship`, `acquisition`, `activation_revenue`, or `retention_growth`) used for primary grouping. Required for `active` and `contested` playbooks; optional (`null` or omitted) for private `draft` captures.

### content.secondary_phases

Optional secondary lifecycle phase (at most 1, distinct from `primary_phase`) for cross-phase filtering.

### content.categories

Controlled categories (1 to 2 items for `active` and `contested` playbooks; 0 to 2 items for private `draft` captures), such as `demand_validation`, `programmatic_seo`, `pricing_paywalls`, or `ops_compliance`.

### content.mechanism

Core statements explaining why the tactic works, with inline [R#] source citations or [Inference] tags.

### content.execution

Execution block holding required inputs (string list), ordered steps (title and detail), and objective verification checks (what, how_to_check, pass_criteria, on_fail).

### content.reality_check

Reality check block holding cost_and_effort, prerequisites_and_tailwinds, and pitfalls_and_bias (all three required for active tactics).

### content.first_test

Smallest practical validation block holding experiment, pass_signal, and explicit kill_criteria.

### content.sources

Grounded source records (ref like R1, title, author, url or null with locator, publisher, evidence_level, published_at with date_note when null or month-only, verified_at, data_support, caveats, source_skepticism, and original-language excerpt). Every [R#] cited must exist; private drafts may omit sources, and private first-party or synthesis sources auto-fill omitted metadata defaults.

### content.site_verifications

Optional list of cross-checks against real website traffic, leaderboard, site research, or diff observations (host, verified_at, data_sources, observed_summary, alignment, note).

### content.claims_checked

Optional list of author claims evaluated inline (statement, verdict, evidence_summary, counter_evidence).

### content.detection

Optional external detectability specification (observability, observability_reason, signals, false_positives, false_negatives).

### content.conflicts

Required when `knowledge_status` is `contested`; list of entries juxtaposing side_a, side_b, and open_question.

### content.superseded

Required when `knowledge_status` is `superseded`; retirement record holding at, by, and reason explaining why the tactic was retired.

### content.related

Optional links to related official or private playbooks (id and why).

### content.history

Chronological evolution log (at, action, summary). Required for public publication; auto-filled with a NEW entry when omitted on private saves.

### content.notes

Optional brief free-form notes for quick `draft` captures or supplementary context.

### evolution_action

Evolution classification when `action` is `evolve`: `REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`.

### change_reason

Concise explanation (3 to 500 characters) of why the playbook is evolving; appended to `content.history`. Required when `action` is `evolve`.

### patch

Partial structured patch applied deterministically when `action` is `evolve`, appending new evidence or updating fields without overwriting prior history.

### patch.knowledge_status

Optional updated lifecycle status (`draft`, `active`, `contested`, or `superseded`).

### patch.evidence_level

Optional updated evidence level (`L1` through `L5`) when stronger evidence reinforces the playbook.

### patch.primary_phase

Optional updated primary lifecycle phase (or null on private drafts).

### patch.secondary_phases

Optional replacement secondary lifecycle phase list (at most 1 item).

### patch.categories

Optional replacement category list (1 to 2 items for active playbooks; 0 to 2 for private drafts).

### patch.append_mechanism

Additional mechanism statements to append without removing existing ones.

### patch.append_inputs

Additional required inputs to append to the execution inputs list.

### patch.append_steps

Additional execution steps (title and detail) to append.

### patch.append_checks

Additional objective verification checks to append to the execution checks list.

### patch.append_cost_and_effort

Additional cost, timing, or maintenance findings to append to the reality check cost_and_effort list.

### patch.append_prerequisites_and_tailwinds

Additional prerequisites or hidden tailwinds to append to the reality check prerequisites_and_tailwinds list.

### patch.append_pitfalls_and_bias

Additional failure modes, policy risks, or source bias notes to append to the reality check pitfalls_and_bias list.

### patch.append_experiment

Additional experiment steps to append to the first test experiment list.

### patch.append_pass_signal

Additional pass signals to append to the first test pass_signal list.

### patch.append_kill_criteria

Additional stop-loss signals to append to the first test kill_criteria list.

### patch.append_sources

New source records to append to `content.sources` using unused ref identifiers (such as R2, R3).

### patch.append_site_verifications

New website cross-verification records to append to `content.site_verifications`.

### patch.append_claims_checked

New evaluated claim entries to append to `content.claims_checked`.

### patch.add_conflicts

New conflict entries (side_a, side_b, open_question) to append; required when `evolution_action` is `CONFLICT`.

### patch.append_related

New related playbook links (id and why) to append.

### patch.set_detection

Optional replacement `detection` object, or null to clear it.

### patch.set_superseded

Optional tombstone object (at, by, reason); auto-filled from `change_reason` when `evolution_action` is `SUPERSEDE`.

### patch.set_notes

Optional replacement `notes` string, or null to clear notes. Does not bypass hand-edited Markdown body conflict checks on local files.

### reconcile_markdown_sha256

Optional 64-character SHA-256 hex digest of the current local Markdown body, passed on `evolve` only after reading `body_markdown` and confirming with the user to resolve a hand-edited Markdown body conflict.

### allow_duplicate

Set true during `create` or `fork` to intentionally save a distinct tactic that shares a source URL or similar title with an existing playbook. Defaults to false.

### archived

Set true to soft-archive or false to restore a private playbook when `action` is `archive` or `evolve`. Soft-archived playbooks never hard-delete and remain restorable.

### rollback_to_version

Prior version number from the five most recent stored revisions to restore when `action` is `rollback`. Requires `private_playbook_id` and `base_version`.

### import_key

Optional stable source key (such as `local_pb_<slug>`) for idempotent local-to-hosted import. Re-importing with the same `import_key` updates in place without creating duplicates.
