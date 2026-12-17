# save_my_playbook

## Title

Save, evolve, fork, or archive a private playbook

## Description

Create, evolve with partial patches, fork from an official playbook, roll back, or soft-archive a structured private Quiet Winners growth playbook in hosted storage or the local playbooks directory. Spends no credits and never hard-deletes data.

Always ask the user to confirm the exact action and content before calling this tool, and never call it from scheduled or automated runs. Create, evolve, and fork writes run deterministic tiered validation gates (secret detection, dangling [R#] citation checks, open-set tag slugs, structured execution conditions, active completeness, and duplicate source or title checks, with relaxed inbox defaults for private drafts and first-party notes) and return `PLAYBOOK_VALIDATION_FAILED` or `PLAYBOOK_DUPLICATE_DETECTED` with actionable fix paths; archive and rollback preserve existing snapshots without rewriting content.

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

### custom_tags

Optional list of up to 20 personal custom tag labels used only to organize and filter your own private playbooks (never shared with the public tag catalog).

### summary

Concise summary of the private playbook (up to 400 characters) returned in metadata listings and `search_playbooks` (`include_private` true).

### applies_to

Optional geographic or language applicability metadata (`markets` and `languages`) used for filtering.

### applies_to.markets

Optional list of two-letter ISO country codes (such as US or GB).

### applies_to.languages

Optional list of BCP 47 language tags (such as en or zh-Hans).

### content

Structured editorial playbook body (up to 32 KB serialized JSON) with catalog tags, execution conditions, thesis, at-a-glance fit, why it works, optional flow and comparison table, proof, watch-outs, optional first test, execution guide, and cited sources. Required for `create`; optional customization override for `fork`.

### content.entry_kind

Required entry type: `tactic` (default for atomic, product-agnostic levers) or `claim_check` (strictly for reusable market- or platform-wide myths, never single-product audits).

### content.knowledge_status

Maturity status: `draft` (quick capture, relaxed deep fields), `active` (full validation), `contested` (requires `conflicts`), or `superseded` (requires `superseded` reason).

### content.evidence_level

Strength of the core conclusion: `L1` (official policy or spec), `L2` (controlled study), `L3` (first-party or observed external data), `L4` (author claim or post), or `L5` (synthesis or inference).

### content.tags

Ordered list of 1 to 3 catalog tag slugs (first is primary; 0 to 3 allowed on private drafts). Call `search_playbooks` with `mode` `catalog` first to pick live official tags rather than guessing slugs.

### content.conditions

What running this tactic takes, as four fields: `budget`, `cadence`, `team_size`, and `time_to_results`. Pick one option for every field: follow the source when it says, otherwise judge by common practice for a small team that uses AI coding and writing tools. Set a field to null only when it cannot be judged at all.

### content.conditions.budget

Extra cash needed beyond existing hosting and tool subscriptions: `zero_budget` (none), `low_budget` (a first test costs up to 1,000 USD), or `high_budget` (more than 1,000 USD). Commissions paid after a sale do not count.

### content.conditions.cadence

How often the work comes back once it is set up: `one_off` (keeps working, with occasional tweaks or issue-triggered checks), `monthly` (a refresh every month or every few months), `weekly`, or `daily`.

### content.conditions.team_size

People needed on your own side to run it, not counting outside creators or affiliates: `solo` (1), `small_team` (2 to 5), or `large_team` (6 or more).

### content.conditions.time_to_results

Time until meaningful results show: `short_term` (within 2 weeks), `mid_term` (2 weeks to 3 months), or `long_term` (more than 3 months).

### content.thesis

Candid 1 to 2 sentence editorial thesis explaining the real lever and who should skip it; required for `active` and `contested` playbooks.

### content.at_a_glance

Scannable fit guidance (`best_for` and `skip_if`, plus optional `cost_note` and `time_note`) rendered near the top of the card; `best_for` and `skip_if` are required for active tactics.

### content.at_a_glance.best_for

Short phrase naming the product or founder profile this tactic fits best.

### content.at_a_glance.skip_if

Short phrase naming the main condition where a founder should skip this tactic.

### content.at_a_glance.cost_note

Optional concise free-text cost nuance supplementing `conditions.budget` (for example 20 USD/mo tool + 1 afternoon).

### content.at_a_glance.time_note

Optional concise free-text timing nuance supplementing `conditions.time_to_results` (for example 2 to 4 weeks for first indexed pages).

### content.why_it_works

1 to 2 concise editorial paragraphs explaining why the tactic works, with inline [R#] citations or [Inference] tags.

### content.flow

Optional 2 to 6 step process or funnel flow diagram (3 to 5 steps recommended) rendered only when the tactic has a clear multi-stage sequence.

### content.flow[].label

Short step name for this flow node (up to 80 characters).

### content.flow[].sub

Optional brief descriptor or metric under the flow node label (up to 120 characters).

### content.proof

Optional real-world site or empirical evidence entries surfaced directly beneath `why_it_works`. Leave empty when the source is community advice with no verified sites.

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

### content.comparison_table

Optional 2 to 6 row by 2 to 4 column structured comparison table rendered when real benchmarks, pricing tiers, or channel tradeoffs exist.

### content.comparison_table.caption

Optional concise heading above the comparison table.

### content.comparison_table.columns

2 to 4 column header labels for the comparison table.

### content.comparison_table.rows

2 to 6 data rows matching the column count in `columns`.

### content.comparison_table.rows[].cells

Ordered cell values matching `columns` one-to-one.

### content.comparison_table.rows[].bar

Optional 0 to 100 numeric emphasis ratio rendered as a subtle inline comparison bar on the row.

### content.watch_outs

Honest caveats, hidden prerequisites, source bias, and real-world risks read before execution; at least 1 required for active tactics.

### content.watch_outs[].title

Short scannable lead-in naming the caveat or failure mode.

### content.watch_outs[].detail

Concise explanation of the caveat, bias, or real-world risk, with inline [R#] or [Inference] attribution.

### content.first_test

Optional smallest practical validation test holding crisp single strings for `experiment`, optional `pass_signal`, and `kill_criteria`. Recommended for growth experiments; omit for compliance, legal, or architecture rules.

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

### patch.set_tags

Optional replacement catalog tag slug list (1 to 3 items for active playbooks; 0 to 3 for private drafts; first is primary).

### patch.set_conditions

Optional replacement structured conditions object (`budget`, `cadence`, `team_size`, `time_to_results`), or null to clear conditions.

### patch.set_conditions.budget

Replacement budget condition (`zero_budget`, `low_budget`, `high_budget`, or null).

### patch.set_conditions.cadence

Replacement cadence condition (`one_off`, `monthly`, `weekly`, `daily`, or null).

### patch.set_conditions.team_size

Replacement team size condition (`solo`, `small_team`, `large_team`, or null).

### patch.set_conditions.time_to_results

Replacement time-to-results horizon (`short_term`, `mid_term`, `long_term`, or null).

### patch.set_thesis

Optional replacement editorial thesis string, or null to clear it.

### patch.set_at_a_glance

Optional replacement `at_a_glance` object (`best_for`, `skip_if`, optional `cost_note`, optional `time_note`), or null to clear it.

### patch.set_at_a_glance.best_for

Replacement short phrase naming who fits best.

### patch.set_at_a_glance.skip_if

Replacement short phrase naming who should skip.

### patch.set_at_a_glance.cost_note

Optional replacement free-text cost nuance, or null to clear it.

### patch.set_at_a_glance.time_note

Optional replacement free-text timing nuance, or null to clear it.

### patch.append_why_it_works

Additional editorial paragraphs to append to `why_it_works`.

### patch.set_why_it_works

Replacement list of `why_it_works` paragraphs (cannot combine with `append_why_it_works`).

### patch.set_flow

Optional replacement 2 to 6 step flow diagram, or null to remove it.

### patch.set_flow[].label

Short step name for this flow node.

### patch.set_flow[].sub

Optional brief descriptor under the flow node label.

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

### patch.set_comparison_table

Optional replacement 2 to 6 row comparison table object, or null to remove it.

### patch.set_comparison_table.caption

Optional concise heading above the comparison table.

### patch.set_comparison_table.columns

2 to 4 column header labels.

### patch.set_comparison_table.rows

2 to 6 comparison rows matching `columns`.

### patch.set_comparison_table.rows[].cells

Ordered cell values matching `columns`.

### patch.set_comparison_table.rows[].bar

Optional 0 to 100 numeric emphasis ratio for an inline comparison bar.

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

Partial or full replacement fields for `first_test` (`experiment`, `pass_signal`, `kill_criteria`), or null to remove `first_test`.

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
