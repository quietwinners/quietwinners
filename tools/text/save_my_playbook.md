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

Structured editorial playbook body (up to 32 KB serialized JSON) with lifecycle phase and category classification, thesis, at-a-glance facts, why it works, proof, watch-outs, first test, execution guide, and cited sources. Required for `create`; optional customization override for `fork`.

### content.entry_kind

Required entry type: `tactic` (default for atomic, product-agnostic levers) or `claim_check` (strictly for reusable market- or platform-wide myths, never single-product audits).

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

### content.thesis

Candid 1 to 2 sentence editorial thesis explaining the real lever and who should skip it; required for `active` and `contested` playbooks.

### content.at_a_glance

Four ultra-short scan phrases (`cost`, `time_to_signal`, `best_for`, `skip_if`) rendered directly under the thesis; required for active tactics.

### content.at_a_glance.cost

Short cash and time cost phrase (for example 0 USD + 1 afternoon).

### content.at_a_glance.time_to_signal

Short calendar horizon to first meaningful signal (for example 2 to 4 weeks).

### content.at_a_glance.best_for

Short phrase naming the product or founder profile this tactic fits best.

### content.at_a_glance.skip_if

Short phrase naming the main condition where a founder should skip this tactic.

### content.why_it_works

1 to 3 concise editorial paragraphs explaining why the tactic works, with inline [R#] citations or [Inference] tags.

### content.proof

Optional real-world site or empirical evidence entries surfaced directly beneath `why_it_works`.

### content.proof[].subject

Site hostname, product name, or study label observed.

### content.proof[].outcome

Result polarity: `positive`, `mixed`, or `cautionary`.

### content.proof[].metric

Optional compact metric callout (for example +38% activation or 120k/mo organic).

### content.proof[].takeaway

One-sentence factual takeaway explaining what happened and why it matters.

### content.proof[].host

Optional normalized website hostname to link to its site intelligence view.

### content.proof[].verified_at

Optional YYYY-MM-DD date when this observation was verified.

### content.proof[].data_sources

Optional Quiet Winners data sources used for verification (`live_traffic_lookup`, `graph_traffic`, `leaderboard`, `site_research`, `official_report`, `site_diffs`, or `public_playbook_stats`).

### content.watch_outs

Honest caveats, hidden prerequisites, source bias, and real-world risks read before execution; at least 1 required for active tactics.

### content.watch_outs[].title

Short scannable lead-in naming the caveat or failure mode.

### content.watch_outs[].detail

Concise explanation of the caveat, bias, or real-world risk, with inline [R#] or [Inference] attribution.

### content.first_test

Smallest practical validation test block holding crisp single strings for `experiment`, `pass_signal`, and `kill_criteria`.

### content.first_test.experiment

Smallest concrete test runnable in days or weeks to validate the lever.

### content.first_test.pass_signal

Observable metric threshold justifying scaling up the tactic.

### content.first_test.kill_criteria

Explicit stop-loss condition (time cap, spend cap, or metric floor) to drop the tactic early.

### content.how_to

Execution block holding optional `prerequisites`, ordered `steps`, optional concrete tear-out `examples`, and optional collapsible `checks`.

### content.how_to.prerequisites

Optional single-line summary of assets, tools, or permissions needed before step 1.

### content.how_to.steps

Ordered execution steps specific enough for a builder or coding agent to run.

### content.how_to.steps[].title

Short imperative title for this execution step.

### content.how_to.steps[].detail

Concrete instruction for this step, with inline [R#] or [Inference] attribution and HTML or code tokens wrapped in backticks.

### content.how_to.examples

Optional tear-out examples (`compare` bad-vs-good contrasts or copyable `snippet` templates) that make execution concrete.

### content.how_to.examples[].kind

Example format: `compare` (requires `bad` and `good`) or `snippet` (requires `text`).

### content.how_to.examples[].label

Short heading describing what the example shows.

### content.how_to.examples[].bad

Weak or common-mistake version to contrast against (for `compare` examples).

### content.how_to.examples[].good

Strong version showing the tactic done well (for `compare` examples).

### content.how_to.examples[].why

Optional one-line note explaining why the strong version outperforms the weak one (for `compare` examples).

### content.how_to.examples[].text

Copyable template, prompt, script, or copy snippet (for `snippet` examples).

### content.how_to.examples[].style

Optional rendering style for `snippet` examples: `prose` or `code`.

### content.how_to.checks

Optional compact pre-launch verification checks (collapsed by default on page, exported cleanly to coding agents).

### content.how_to.checks[].what

Behavior, output, or invariant to verify before shipping.

### content.how_to.checks[].verify

Concrete command, observation, or pass criterion confirming the check passed.

### content.sources

Grounded source records (`ref`, `title`, `author`, `publisher`, `url` or null with `locator`, `evidence_level`, `origin`, `published_at` with `date_note` when null or month-only, `verified_at`, optional `excerpt`, optional `note`). Every [R#] cited must exist; private drafts may omit sources, and private first-party or synthesis sources auto-fill omitted metadata defaults.

### content.sources[].ref

Unique citation identifier for this source in R1, R2, R3 format.

### content.sources[].title

Title of the source article, document, post, or internal note.

### content.sources[].author

Author or handle of the source (auto-filled for private first-party or synthesis notes when omitted).

### content.sources[].publisher

Publisher, platform, or publication name (auto-filled for private first-party or synthesis notes when omitted).

### content.sources[].url

Public http(s) URL of the source, or null when offline or internal (requires `locator`).

### content.sources[].locator

Human-readable location for a non-URL source (such as project name and test window or transcript section); required when `url` is null on external or public sources.

### content.sources[].evidence_level

Evidence grade (`L1` through `L5`) of this specific source.

### content.sources[].origin

Origin of the evidence: `official_doc`, `controlled_test`, `first_party_internal`, `observed_external`, `author_claim`, or `synthesis`. Must match `evidence_level` for `L1` and `L3`.

### content.sources[].published_at

Publication date in YYYY-MM-DD or YYYY-MM format, or null when undated (requires `date_note`).

### content.sources[].date_note

Explanation of publication timing when `published_at` is null or month-only (YYYY-MM).

### content.sources[].verified_at

Exact YYYY-MM-DD date when this source was read and verified (auto-filled for private first-party or synthesis notes).

### content.sources[].excerpt

Optional verbatim excerpt (up to 400 characters) preserved in the source's exact original language without translation.

### content.sources[].note

Optional short caveat or bias note specific to this source.

### content.my_runs

Optional chronological log of your own real-world runs on this private playbook.

### content.my_runs[].date

Exact YYYY-MM-DD date when the run outcome was logged.

### content.my_runs[].project

Optional project name or domain where the tactic was tested.

### content.my_runs[].outcome

Run result polarity: `positive`, `mixed`, or `negative`.

### content.my_runs[].summary

Concise factual note of what was tried and what happened.

### content.claim_verdict

Verdict record required for active `claim_check` playbooks holding `statement`, `verdict`, and `reasoning`.

### content.claim_verdict.statement

Specific reusable market or platform claim being evaluated.

### content.claim_verdict.verdict

Evaluation verdict: `supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### content.claim_verdict.reasoning

Concise explanation of why the evidence supports or contradicts the claim, with inline [R#] citations.

### content.conflicts

Required when `knowledge_status` is `contested`; list of entries juxtaposing `side_a`, `side_b`, and `open_question`.

### content.conflicts[].side_a

First conflicting observation or source position, with inline [R#] citations.

### content.conflicts[].side_b

Opposing observation or source position, with inline [R#] citations.

### content.conflicts[].open_question

Specific question or test needed to resolve the conflict.

### content.superseded

Required when `knowledge_status` is `superseded`; retirement record holding `at`, `by`, and `reason` explaining why the tactic was retired.

### content.superseded.at

Exact YYYY-MM-DD date when the playbook was superseded.

### content.superseded.by

Optional identifier of a replacement playbook, or null if retired without a replacement.

### content.superseded.reason

Concise explanation of why the tactic was retired or replaced.

### content.related

Optional links to related official or private playbooks (`id` and `why`).

### content.related[].id

Related official playbook ID or private playbook ID.

### content.related[].why

Brief explanation of how the linked playbook relates to this one.

### content.history

Chronological evolution log (`at`, `action`, `summary`). Required for public publication; auto-filled with a NEW entry when omitted on private saves.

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

Partial structured patch applied deterministically when `action` is `evolve`, either appending (for example `append_steps` or `append_why_it_works`) or replacing individual blocks in place (for example `set_steps` or `set_why_it_works`) without overwriting `sources` or `history` (never pass both a replacement key and an append key for the same field).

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

### patch.set_thesis

Optional replacement editorial thesis string, or null to clear it.

### patch.set_at_a_glance

Optional replacement `at_a_glance` object (`cost`, `time_to_signal`, `best_for`, `skip_if`), or null to clear it.

### patch.set_at_a_glance.cost

Replacement short cash and time cost phrase.

### patch.set_at_a_glance.time_to_signal

Replacement short calendar horizon to first signal.

### patch.set_at_a_glance.best_for

Replacement short phrase naming who fits best.

### patch.set_at_a_glance.skip_if

Replacement short phrase naming who should skip.

### patch.append_why_it_works

Additional editorial paragraphs to append to `why_it_works`.

### patch.set_why_it_works

Replacement list of `why_it_works` paragraphs (cannot combine with `append_why_it_works`).

### patch.append_proof

Additional real-world proof entries to append to `proof`.

### patch.append_proof[].subject

Site hostname, product name, or study label observed.

### patch.append_proof[].outcome

Result polarity: `positive`, `mixed`, or `cautionary`.

### patch.append_proof[].metric

Optional compact metric callout.

### patch.append_proof[].takeaway

One-sentence factual takeaway explaining what happened.

### patch.append_proof[].host

Optional normalized website hostname to link to its site view.

### patch.append_proof[].verified_at

Optional YYYY-MM-DD date when this observation was verified.

### patch.append_proof[].data_sources

Optional Quiet Winners data sources used for verification.

### patch.set_proof

Replacement list of proof entries (cannot combine with `append_proof`).

### patch.set_proof[].subject

Site hostname, product name, or study label observed.

### patch.set_proof[].outcome

Result polarity: `positive`, `mixed`, or `cautionary`.

### patch.set_proof[].metric

Optional compact metric callout.

### patch.set_proof[].takeaway

One-sentence factual takeaway explaining what happened.

### patch.set_proof[].host

Optional normalized website hostname to link to its site view.

### patch.set_proof[].verified_at

Optional YYYY-MM-DD date when this observation was verified.

### patch.set_proof[].data_sources

Optional Quiet Winners data sources used for verification.

### patch.append_watch_outs

Additional watch-out items (`title` and `detail`) to append.

### patch.append_watch_outs[].title

Short scannable lead-in naming the caveat or failure mode.

### patch.append_watch_outs[].detail

Concise explanation of the caveat, bias, or real-world risk.

### patch.set_watch_outs

Replacement list of watch-out items (cannot combine with `append_watch_outs`).

### patch.set_watch_outs[].title

Short scannable lead-in naming the caveat or failure mode.

### patch.set_watch_outs[].detail

Concise explanation of the caveat, bias, or real-world risk.

### patch.set_first_test

Partial or full replacement fields for `first_test` (`experiment`, `pass_signal`, `kill_criteria`).

### patch.set_first_test.experiment

Updated cheapest first experiment string.

### patch.set_first_test.pass_signal

Updated pass signal string.

### patch.set_first_test.kill_criteria

Updated stop-loss kill criteria string.

### patch.set_prerequisites

Optional replacement one-line `prerequisites` string for `how_to`, or null to clear it.

### patch.append_steps

Additional execution steps (`title` and `detail`) to append to `content.how_to.steps`.

### patch.append_steps[].title

Short imperative title for the appended execution step.

### patch.append_steps[].detail

Concrete instruction for the appended step, with inline [R#] or [Inference] attribution.

### patch.set_steps

Replacement ordered list of execution steps (cannot combine with `append_steps`).

### patch.set_steps[].title

Short imperative title for the replacement execution step.

### patch.set_steps[].detail

Concrete instruction for the replacement step, with inline [R#] or [Inference] attribution.

### patch.append_examples

Additional tear-out `compare` or `snippet` examples to append to `content.how_to.examples`.

### patch.append_examples[].kind

Example format: `compare` or `snippet`.

### patch.append_examples[].label

Short heading describing what the example shows.

### patch.append_examples[].bad

Weak version for `compare` examples.

### patch.append_examples[].good

Strong version for `compare` examples.

### patch.append_examples[].why

Optional one-line rationale for `compare` examples.

### patch.append_examples[].text

Copyable template or snippet text for `snippet` examples.

### patch.append_examples[].style

Optional style for `snippet` examples: `prose` or `code`.

### patch.set_examples

Replacement list of tear-out examples (cannot combine with `append_examples`).

### patch.set_examples[].kind

Example format: `compare` or `snippet`.

### patch.set_examples[].label

Short heading describing what the example shows.

### patch.set_examples[].bad

Weak version for `compare` examples.

### patch.set_examples[].good

Strong version for `compare` examples.

### patch.set_examples[].why

Optional one-line rationale for `compare` examples.

### patch.set_examples[].text

Copyable template or snippet text for `snippet` examples.

### patch.set_examples[].style

Optional style for `snippet` examples: `prose` or `code`.

### patch.append_checks

Additional compact pre-launch checks (`what` and `verify`) to append to `content.how_to.checks`.

### patch.append_checks[].what

Behavior, output, or invariant to verify.

### patch.append_checks[].verify

Concrete command, observation, or pass criterion confirming the check passed.

### patch.set_checks

Replacement list of compact pre-launch checks (cannot combine with `append_checks`).

### patch.set_checks[].what

Behavior, output, or invariant to verify.

### patch.set_checks[].verify

Concrete command, observation, or pass criterion confirming the check passed.

### patch.append_sources

New source records to append to `content.sources` using unused ref identifiers (such as R2, R3).

### patch.append_sources[].ref

Unique unused citation identifier (such as R2, R3).

### patch.append_sources[].title

Title of the appended source article, document, post, or internal note.

### patch.append_sources[].author

Author or handle of the source (auto-filled for private first-party or synthesis notes when omitted).

### patch.append_sources[].publisher

Publisher, platform, or publication name (auto-filled for private first-party or synthesis notes when omitted).

### patch.append_sources[].url

Public http(s) URL of the source, or null when offline or internal (requires `locator`).

### patch.append_sources[].locator

Human-readable location for a non-URL source (required when `url` is null on external or public sources).

### patch.append_sources[].evidence_level

Evidence grade (`L1` through `L5`) of the appended source.

### patch.append_sources[].origin

Origin of the evidence: `official_doc`, `controlled_test`, `first_party_internal`, `observed_external`, `author_claim`, or `synthesis`.

### patch.append_sources[].published_at

Publication date in YYYY-MM-DD or YYYY-MM format, or null when undated (requires `date_note`).

### patch.append_sources[].date_note

Explanation of publication timing when `published_at` is null or month-only.

### patch.append_sources[].verified_at

Exact YYYY-MM-DD date when this source was read and verified.

### patch.append_sources[].excerpt

Optional verbatim excerpt (up to 400 characters) in the source's exact original language.

### patch.append_sources[].note

Optional short caveat or bias note specific to this source.

### patch.append_my_runs

Additional first-party run log entries to append to `my_runs`.

### patch.append_my_runs[].date

Exact YYYY-MM-DD date of the run.

### patch.append_my_runs[].project

Optional project name or domain where the tactic was tested.

### patch.append_my_runs[].outcome

Run outcome polarity: `positive`, `mixed`, or `negative`.

### patch.append_my_runs[].summary

Concise factual note of what happened.

### patch.set_my_runs

Replacement list of first-party run log entries (cannot combine with `append_my_runs`).

### patch.set_my_runs[].date

Exact YYYY-MM-DD date of the run.

### patch.set_my_runs[].project

Optional project name or domain where the tactic was tested.

### patch.set_my_runs[].outcome

Run outcome polarity: `positive`, `mixed`, or `negative`.

### patch.set_my_runs[].summary

Concise factual note of what happened.

### patch.set_claim_verdict

Optional replacement `claim_verdict` object (`statement`, `verdict`, `reasoning`), or null to clear it.

### patch.set_claim_verdict.statement

Specific reusable market or platform claim being evaluated.

### patch.set_claim_verdict.verdict

Evaluation verdict: `supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### patch.set_claim_verdict.reasoning

Concise explanation of why the evidence supports or contradicts the claim.

### patch.add_conflicts

New conflict entries (`side_a`, `side_b`, `open_question`) to append; required when `evolution_action` is `CONFLICT`.

### patch.add_conflicts[].side_a

First conflicting observation or source position, with inline [R#] citations.

### patch.add_conflicts[].side_b

Opposing observation or source position, with inline [R#] citations.

### patch.add_conflicts[].open_question

Specific question or test needed to resolve the conflict.

### patch.append_related

New related playbook links (`id` and `why`) to append.

### patch.append_related[].id

Related official playbook ID or private playbook ID.

### patch.append_related[].why

Brief explanation of how the linked playbook relates to this one.

### patch.set_superseded

Optional tombstone object (`at`, `by`, `reason`); auto-filled from `change_reason` when `evolution_action` is `SUPERSEDE`.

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
