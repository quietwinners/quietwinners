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

Required entry type: `tactic` (default for atomic, product-agnostic levers), `claim_check` (strictly for reusable market- or platform-wide myths, never single-product audits), or `case_study` (legacy; prefer folding site findings into a `tactic` via `site_verifications` and `claims_checked`).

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

### content.execution.inputs

Concrete assets, data, tools, or permissions needed before step 1.

### content.execution.steps

Ordered execution steps specific enough for a builder or coding agent to run.

### content.execution.steps[].title

Short imperative title for this execution step.

### content.execution.steps[].detail

Concrete instruction for this step, with inline [R#] or [Inference] attribution and HTML or code tokens wrapped in backticks.

### content.execution.checks

Objective verification checks confirming the tactic was implemented as intended.

### content.execution.checks[].what

Behavior, output, or invariant being verified.

### content.execution.checks[].how_to_check

Ordered steps or commands to run the verification check.

### content.execution.checks[].pass_criteria

Observable pass conditions proving the check succeeded.

### content.execution.checks[].on_fail

Optional remediation steps to take when the check fails.

### content.reality_check

Reality check block holding cost_and_effort, prerequisites_and_tailwinds, and pitfalls_and_bias (all three required for active tactics).

### content.reality_check.cost_and_effort

Expected cash spend, calendar time to signal, and ongoing maintenance effort.

### content.reality_check.prerequisites_and_tailwinds

Hard prerequisites plus unstated starting assets or tailwinds from the source.

### content.reality_check.pitfalls_and_bias

Failure modes, policy risks, attribution pollution, source bias, and product-specific evidence boundaries.

### content.first_test

Smallest practical validation block holding experiment, pass_signal, and explicit kill_criteria.

### content.first_test.experiment

Smallest concrete test runnable in days or weeks to validate the lever.

### content.first_test.pass_signal

Observable metric threshold justifying scaling up the tactic.

### content.first_test.kill_criteria

Explicit stop-loss conditions (time cap, spend cap, or metric floor) to drop the tactic early.

### content.sources

Grounded source records (ref like R1, title, author, url or null with locator, publisher, evidence_level, published_at with date_note when null or month-only, verified_at, data_support, caveats, source_skepticism, and original-language excerpt). Every [R#] cited must exist; private drafts may omit sources, and private first-party or synthesis sources auto-fill omitted metadata defaults.

### content.sources[].ref

Unique citation identifier for this source in R1, R2, R3 format.

### content.sources[].title

Title of the source article, document, post, or internal note.

### content.sources[].author

Author or handle of the source (auto-filled for private first-party or synthesis notes when omitted).

### content.sources[].url

Public http(s) URL of the source, or null when offline or internal (requires `locator`).

### content.sources[].locator

Human-readable location for a non-URL source (such as project name and test window or transcript section); required when `url` is null on external or public sources.

### content.sources[].publisher

Publisher, platform, or publication name (auto-filled for private first-party or synthesis notes when omitted).

### content.sources[].evidence_level

Evidence grade (`L1` through `L5`) of this specific source.

### content.sources[].published_at

Publication date in YYYY-MM-DD or YYYY-MM format, or null when undated (requires `date_note`).

### content.sources[].date_note

Explanation of publication timing when `published_at` is null or month-only (YYYY-MM).

### content.sources[].verified_at

Exact YYYY-MM-DD date when this source was read and verified (auto-filled for private first-party or synthesis notes).

### content.sources[].data_support

Structured classification of what evidence backs this source (`type`, `origin`, and `summary`).

### content.sources[].data_support.type

Kind of evidence provided: `quantitative`, `qualitative_only`, or `official_policy`.

### content.sources[].data_support.origin

Origin of the evidence: `official_doc`, `controlled_test`, `first_party_internal`, `observed_external`, `author_claim`, or `synthesis`. Must match `evidence_level` for `L1` and `L3`.

### content.sources[].data_support.summary

Concise description (at least 4 characters) of the supporting data or qualitative basis.

### content.sources[].observed

Optional snapshot of observed metrics captured from this source (`captured_at` plus scalar metric key-value pairs).

### content.sources[].observed.captured_at

Exact YYYY-MM-DD date when the observed metrics were recorded.

### content.sources[].caveats

Optional list of methodological limits, missing denominators, or temporal drift notes for this source.

### content.sources[].source_skepticism

Optional list of bias checks (survivorship bias, hidden tailwinds, attribution conflicts, or commercial interest).

### content.sources[].excerpt

Optional verbatim excerpt (up to 400 characters) preserved in the source's exact original language without translation.

### content.site_verifications

Optional list of cross-checks against real website traffic, leaderboard, site research, or diff observations (host, verified_at, data_sources, observed_summary, alignment, note).

### content.site_verifications[].host

Normalized website hostname checked (for example example.com).

### content.site_verifications[].verified_at

Exact YYYY-MM-DD date when the site observation was verified.

### content.site_verifications[].data_sources

One or more Quiet Winners data sources used: `live_traffic_lookup`, `graph_traffic`, `leaderboard`, `site_research`, `official_report`, `site_diffs`, or `public_playbook_stats`.

### content.site_verifications[].observed_summary

Factual summary of what was observed for this site.

### content.site_verifications[].alignment

How the site observation aligns with the claimed tactic outcome: `supports`, `mixed`, `contradicts`, or `insufficient_data`.

### content.site_verifications[].note

Optional nuance, estimation caveat, or additional context for this site check.

### content.claims_checked

Optional list of author claims evaluated inline (statement, verdict, evidence_summary, counter_evidence).

### content.claims_checked[].statement

Specific claim being evaluated against evidence.

### content.claims_checked[].verdict

Evaluation verdict: `supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### content.claims_checked[].evidence_summary

List of strings summarizing supporting evidence, with inline [R#] citations.

### content.claims_checked[].counter_evidence

List of strings summarizing contradicting evidence, caveats, or missing proof, with inline [R#] citations.

### content.detection

Optional external detectability specification (observability, observability_reason, signals, false_positives, false_negatives).

### content.detection.observability

External detectability rating: `high`, `medium`, or `low`.

### content.detection.observability_reason

Short explanation of why external signals are or are not observable.

### content.detection.signals

Observable external signals indicating a site uses this tactic.

### content.detection.false_positives

Conditions that mimic the signal without the tactic being present.

### content.detection.false_negatives

Cases where a site uses the tactic without emitting the signal.

### content.conflicts

Required when `knowledge_status` is `contested`; list of entries juxtaposing side_a, side_b, and open_question.

### content.conflicts[].side_a

First conflicting observation or source position, with inline [R#] citations.

### content.conflicts[].side_b

Opposing observation or source position, with inline [R#] citations.

### content.conflicts[].open_question

Specific question or test needed to resolve the conflict.

### content.superseded

Required when `knowledge_status` is `superseded`; retirement record holding at, by, and reason explaining why the tactic was retired.

### content.superseded.at

Exact YYYY-MM-DD date when the playbook was superseded.

### content.superseded.by

Optional identifier of a replacement playbook, or null if retired without a replacement.

### content.superseded.reason

Concise explanation of why the tactic was retired or replaced.

### content.related

Optional links to related official or private playbooks (id and why).

### content.related[].id

Related official playbook ID or private playbook ID.

### content.related[].why

Brief explanation of how the linked playbook relates to this one.

### content.history

Chronological evolution log (at, action, summary). Required for public publication; auto-filled with a NEW entry when omitted on private saves.

### content.history[].at

Exact YYYY-MM-DD date of the evolution event.

### content.history[].action

Evolution event type: `NEW`, `REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`.

### content.history[].summary

Brief summary of what changed in this revision.

### content.notes

Optional brief free-form notes for quick `draft` captures or supplementary context.

### evolution_action

Evolution classification when `action` is `evolve`: `REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`.

### change_reason

Concise explanation (3 to 500 characters) of why the playbook is evolving; appended to `content.history`. Required when `action` is `evolve`.

### patch

Partial structured patch applied deterministically when `action` is `evolve`, either appending (for example `append_steps` or `append_mechanism`) or replacing individual blocks in place (for example `set_steps` or `set_mechanism`) without overwriting `sources` or `history` (never pass both a replacement key and an append key for the same field).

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

### patch.set_mechanism

Replacement list of mechanism statements (replaces `content.mechanism` in place; cannot combine with `append_mechanism`).

### patch.append_inputs

Additional required inputs to append to the execution inputs list.

### patch.set_inputs

Replacement list of required execution inputs (replaces `content.execution.inputs` in place; cannot combine with `append_inputs`).

### patch.append_steps

Additional execution steps (title and detail) to append.

### patch.append_steps[].title

Short imperative title for the appended execution step.

### patch.append_steps[].detail

Concrete instruction for the appended step, with inline [R#] or [Inference] attribution.

### patch.set_steps

Replacement ordered list of execution steps (replaces `content.execution.steps` in place; cannot combine with `append_steps`).

### patch.set_steps[].title

Short imperative title for the replacement execution step.

### patch.set_steps[].detail

Concrete instruction for the replacement step, with inline [R#] or [Inference] attribution.

### patch.append_checks

Additional objective verification checks to append to the execution checks list.

### patch.append_checks[].what

Behavior, output, or invariant being verified.

### patch.append_checks[].how_to_check

Ordered steps or commands to run the verification check.

### patch.append_checks[].pass_criteria

Observable pass conditions proving the check succeeded.

### patch.append_checks[].on_fail

Optional remediation steps to take when the check fails.

### patch.set_checks

Replacement list of objective verification checks (replaces `content.execution.checks` in place; cannot combine with `append_checks`).

### patch.set_checks[].what

Behavior, output, or invariant being verified.

### patch.set_checks[].how_to_check

Ordered steps or commands to run the verification check.

### patch.set_checks[].pass_criteria

Observable pass conditions proving the check succeeded.

### patch.set_checks[].on_fail

Optional remediation steps to take when the check fails.

### patch.append_cost_and_effort

Additional cost, timing, or maintenance findings to append to the reality check cost_and_effort list.

### patch.set_cost_and_effort

Replacement list of cost, timing, and maintenance notes (replaces `content.reality_check.cost_and_effort` in place; cannot combine with `append_cost_and_effort`).

### patch.append_prerequisites_and_tailwinds

Additional prerequisites or hidden tailwinds to append to the reality check prerequisites_and_tailwinds list.

### patch.set_prerequisites_and_tailwinds

Replacement list of prerequisites and hidden tailwinds (replaces `content.reality_check.prerequisites_and_tailwinds` in place; cannot combine with `append_prerequisites_and_tailwinds`).

### patch.append_pitfalls_and_bias

Additional failure modes, policy risks, or source bias notes to append to the reality check pitfalls_and_bias list.

### patch.set_pitfalls_and_bias

Replacement list of failure modes, policy risks, and bias notes (replaces `content.reality_check.pitfalls_and_bias` in place; cannot combine with `append_pitfalls_and_bias`).

### patch.append_experiment

Additional experiment steps to append to the first test experiment list.

### patch.set_experiment

Replacement list of first-test experiment steps (replaces `content.first_test.experiment` in place; cannot combine with `append_experiment`).

### patch.append_pass_signal

Additional pass signals to append to the first test pass_signal list.

### patch.set_pass_signal

Replacement list of first-test pass signals (replaces `content.first_test.pass_signal` in place; cannot combine with `append_pass_signal`).

### patch.append_kill_criteria

Additional stop-loss signals to append to the first test kill_criteria list.

### patch.set_kill_criteria

Replacement list of first-test stop-loss signals (replaces `content.first_test.kill_criteria` in place; cannot combine with `append_kill_criteria`).

### patch.append_sources

New source records to append to `content.sources` using unused ref identifiers (such as R2, R3).

### patch.append_sources[].ref

Unique unused citation identifier (such as R2, R3).

### patch.append_sources[].title

Title of the appended source article, document, post, or internal note.

### patch.append_sources[].author

Author or handle of the source (auto-filled for private first-party or synthesis notes when omitted).

### patch.append_sources[].url

Public http(s) URL of the source, or null when offline or internal (requires `locator`).

### patch.append_sources[].locator

Human-readable location for a non-URL source (required when `url` is null on external or public sources).

### patch.append_sources[].publisher

Publisher, platform, or publication name (auto-filled for private first-party or synthesis notes when omitted).

### patch.append_sources[].evidence_level

Evidence grade (`L1` through `L5`) of the appended source.

### patch.append_sources[].published_at

Publication date in YYYY-MM-DD or YYYY-MM format, or null when undated (requires `date_note`).

### patch.append_sources[].date_note

Explanation of publication timing when `published_at` is null or month-only.

### patch.append_sources[].verified_at

Exact YYYY-MM-DD date when this source was read and verified.

### patch.append_sources[].data_support

Structured classification of what evidence backs this source (`type`, `origin`, and `summary`).

### patch.append_sources[].data_support.type

Kind of evidence provided: `quantitative`, `qualitative_only`, or `official_policy`.

### patch.append_sources[].data_support.origin

Origin of the evidence: `official_doc`, `controlled_test`, `first_party_internal`, `observed_external`, `author_claim`, or `synthesis`.

### patch.append_sources[].data_support.summary

Concise description (at least 4 characters) of the supporting data or qualitative basis.

### patch.append_sources[].observed

Optional snapshot of observed metrics captured from this source (`captured_at` plus scalar metric key-value pairs).

### patch.append_sources[].observed.captured_at

Exact YYYY-MM-DD date when the observed metrics were recorded.

### patch.append_sources[].caveats

Optional list of methodological limits, missing denominators, or temporal drift notes.

### patch.append_sources[].source_skepticism

Optional list of bias checks for the appended source.

### patch.append_sources[].excerpt

Optional verbatim excerpt (up to 400 characters) in the source's exact original language.

### patch.append_site_verifications

New website cross-verification records to append to `content.site_verifications`.

### patch.append_site_verifications[].host

Normalized website hostname checked.

### patch.append_site_verifications[].verified_at

Exact YYYY-MM-DD date when the site observation was verified.

### patch.append_site_verifications[].data_sources

One or more Quiet Winners data sources used for the verification.

### patch.append_site_verifications[].observed_summary

Factual summary of what was observed for this site.

### patch.append_site_verifications[].alignment

How the site observation aligns with the tactic: `supports`, `mixed`, `contradicts`, or `insufficient_data`.

### patch.append_site_verifications[].note

Optional nuance, estimation caveat, or additional context for this site check.

### patch.set_site_verifications

Replacement list of website cross-verification records (replaces `content.site_verifications` in place; cannot combine with `append_site_verifications`).

### patch.set_site_verifications[].host

Normalized website hostname checked.

### patch.set_site_verifications[].verified_at

Exact YYYY-MM-DD date when the site observation was verified.

### patch.set_site_verifications[].data_sources

One or more Quiet Winners data sources used for the verification.

### patch.set_site_verifications[].observed_summary

Factual summary of what was observed for this site.

### patch.set_site_verifications[].alignment

How the site observation aligns with the tactic: `supports`, `mixed`, `contradicts`, or `insufficient_data`.

### patch.set_site_verifications[].note

Optional nuance, estimation caveat, or additional context for this site check.

### patch.append_claims_checked

New evaluated claim entries to append to `content.claims_checked`.

### patch.append_claims_checked[].statement

Specific claim being evaluated against evidence.

### patch.append_claims_checked[].verdict

Evaluation verdict: `supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### patch.append_claims_checked[].evidence_summary

List of strings summarizing supporting evidence, with inline [R#] citations.

### patch.append_claims_checked[].counter_evidence

List of strings summarizing contradicting evidence or caveats, with inline [R#] citations.

### patch.set_claims_checked

Replacement list of evaluated claim entries (replaces `content.claims_checked` in place; cannot combine with `append_claims_checked`).

### patch.set_claims_checked[].statement

Specific claim being evaluated against evidence.

### patch.set_claims_checked[].verdict

Evaluation verdict: `supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### patch.set_claims_checked[].evidence_summary

List of strings summarizing supporting evidence, with inline [R#] citations.

### patch.set_claims_checked[].counter_evidence

List of strings summarizing contradicting evidence or caveats, with inline [R#] citations.

### patch.add_conflicts

New conflict entries (side_a, side_b, open_question) to append; required when `evolution_action` is `CONFLICT`.

### patch.add_conflicts[].side_a

First conflicting observation or source position, with inline [R#] citations.

### patch.add_conflicts[].side_b

Opposing observation or source position, with inline [R#] citations.

### patch.add_conflicts[].open_question

Specific question or test needed to resolve the conflict.

### patch.append_related

New related playbook links (id and why) to append.

### patch.append_related[].id

Related official playbook ID or private playbook ID.

### patch.append_related[].why

Brief explanation of how the linked playbook relates to this one.

### patch.set_detection

Optional replacement `detection` object, or null to clear it.

### patch.set_detection.observability

External detectability rating: `high`, `medium`, or `low`.

### patch.set_detection.observability_reason

Short explanation of why external signals are or are not observable.

### patch.set_detection.signals

Observable external signals indicating a site uses this tactic.

### patch.set_detection.false_positives

Conditions that mimic the signal without the tactic being present.

### patch.set_detection.false_negatives

Cases where a site uses the tactic without emitting the signal.

### patch.set_superseded

Optional tombstone object (at, by, reason); auto-filled from `change_reason` when `evolution_action` is `SUPERSEDE`.

### patch.set_superseded.at

Exact YYYY-MM-DD date when the playbook was superseded.

### patch.set_superseded.by

Optional identifier of a replacement playbook, or null if retired without a replacement.

### patch.set_superseded.reason

Concise explanation of why the tactic was retired or replaced.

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
