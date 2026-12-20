# update_my_playbook

## Title

Update, fork, roll back, or archive a private playbook

## Description

Evolve, fork, roll back, or soft-archive an existing private Quiet Winners playbook. Spends no credits and never hard-deletes. To create a new playbook or attach standalone personal notes (`my_notes`), call `save_my_playbook`. Ask the user before applying changes, then give the saved playbook's `url` as a link on its title without repeating its content. Never call this from scheduled or automated runs.

Keep the playbook body general and shareable; put user-specific step notes, project-tailored examples, `first_test`, and `runs` inside `my_notes`. Stable step ids (`id`, such as s1, s2) are preserved across edits so existing `my_notes.step_notes` stay attached; notes on removed steps fall back to playbook level.

Use `evolve` with `private_playbook_id`, `base_version`, `evolution_action`, `change_reason`, a partial `patch`, and `change_type` (except for `CHECK`); `fork` with `source_playbook_id` and `change_type`; `rollback` with `private_playbook_id`, `base_version`, and `rollback_to_version`; or `archive` with `private_playbook_id`, `base_version`, `archived`, and `change_reason`.

## Local description

Evolve, fork, roll back, or soft-archive one of the user's own Quiet Winners playbooks on this self-hosted server (`local_pb_<slug>` files in the local playbooks directory). Spends no credits and never hard-deletes. To create a new playbook or attach standalone personal notes (`my_notes`), call `save_my_playbook`. Ask the user before applying changes, then give the saved playbook's `url` as a link on its title without repeating its content. Never call this from scheduled or automated runs.

Keep the playbook body general and shareable; put user-specific step notes, project-tailored examples, `first_test`, and `runs` inside `my_notes`. Stable step ids (`id`, such as s1, s2) are preserved across edits so existing `my_notes.step_notes` stay attached; notes on removed steps fall back to playbook level.

Use `evolve` with `private_playbook_id`, `base_version`, `evolution_action`, `change_reason`, a partial `patch`, and `change_type` (except for `CHECK`); `fork` with `source_playbook_id` (another local playbook; official playbooks live in the cloud version) and `change_type`; `rollback` with `private_playbook_id`, `base_version`, and `rollback_to_version`; or `archive` with `private_playbook_id`, `base_version`, `archived`, and `change_reason`.

## Parameters

### action

Operation: `evolve`, `fork`, `rollback`, or `archive`. Omit only when unambiguous from the other parameters.

### private_playbook_id

Existing private playbook identifier from `get_my_playbooks` (`local_pb_<slug>` locally or a hosted UUID). Required for `evolve`, `rollback`, and `archive`; optional on hosted `fork` to rebuild an existing copy on the latest official version while keeping its id.

### source_playbook_id

Official playbook to fork when `action` is `fork` (for example pb_programmatic_seo or a slug). Pass either `patch` (applied to the official text) or rebuilt `content`, not both.

### storage

Target storage (`hosted` or `local`). Must match the ID prefix when `private_playbook_id` is supplied; self-hosted servers reject `hosted`.

### base_version

Current `base_version` from `get_my_playbooks`. Required for `evolve`, `rollback`, `archive`, or a `fork` into an existing entry (`PRIVATE_PLAYBOOK_VERSION_CONFLICT` if stale).

### title

Optional updated display title, drafted freshly from the body. Write it in the language the user is using in this chat.

### custom_tags

Optional replacement list of up to 20 personal custom tags.

### summary

Optional updated plain-prose summary without raw source URLs. Write it in the language the user is using in this chat.

### applies_to

Optional updated geographic or language applicability (`markets` and `languages`).

### applies_to.markets

Optional list of two-letter ISO country codes (such as US or GB).

### applies_to.languages

Optional list of BCP 47 language tags (such as en or zh-Hans).

### content

Full rebuilt general playbook body for `fork` (alternative to `patch`). Never put private product details here; put those in `my_notes`. Write it in the language the user is using in this chat.

### content.entry_kind

Entry type: `tactic` or `claim_check`.

### content.knowledge_status

Maturity status: `draft`, `active`, `contested`, or `superseded`.

### content.evidence_level

Strength of the core conclusion: `L1` through `L5`.

### content.tags

Ordered list of 1 to 3 catalog tag slugs (0 to 3 on drafts; first is primary).

### content.conditions

Conditions for a `tactic`: `budget`, `cadence`, `team_size`, `time_to_results`. Disallowed on `claim_check`.

### content.conditions.budget

`zero_budget`, `low_budget`, or `high_budget`.

### content.conditions.cadence

`one_off`, `monthly`, `weekly`, or `daily`.

### content.conditions.team_size

`solo`, `small_team`, or `large_team`.

### content.conditions.time_to_results

`short_term`, `mid_term`, or `long_term`.

### content.at_a_glance

Audience fit (`best_for`, optional `skip_if`).

### content.at_a_glance.best_for

Short phrase naming who it fits best.

### content.at_a_glance.skip_if

Optional short phrase naming who should skip it.

### content.why_it_works

Only the reason the source itself gives. Omit when the source does not explain why. Requires `why_it_works_quotes` on active entries.

### content.why_it_works_quotes

Required on active entries whenever `why_it_works` is present.

### content.why_it_works_quotes[].ref

Source ref (R1).

### content.why_it_works_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### content.why_it_works_quotes[].from_image

True if transcribed from an image.

### content.flow

Only when the source lays out a real multi-stage funnel or loop.

### content.flow[].label

Short step name (up to 80 characters).

### content.flow[].sub

Optional brief subtitle (up to 120 characters).

### content.proof

Real-world proof rows with verbatim `quotes` from `sources`.

### content.proof[].subject

Site, product, or study.

### content.proof[].outcome

`positive`, `mixed`, `cautionary`, or `reference`.

### content.proof[].metric

Tactic metric.

### content.proof[].takeaway

Standalone factual summary.

### content.proof[].host

Optional host.

### content.proof[].when

Only when the event date differs from the source's `published_at`.

### content.proof[].caveat

Optional limitation or confounder affecting how readers weigh this case (up to 400 characters).

### content.proof[].quotes

Source quotes.

### content.proof[].quotes[].ref

Source ref (R1).

### content.proof[].quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### content.proof[].quotes[].from_image

True if transcribed from an image.

### content.proof[].verified_at

YYYY-MM-DD checked.

### content.proof[].data_sources

Optional Quiet Winners data sources (`live_traffic_lookup`, `graph_traffic`, `leaderboard`, `site_research`, `official_report`, `site_diffs`, or `public_playbook_stats`).

### content.comparison_table

Optional 2 to 6 row by 2 to 4 column comparison table.

### content.comparison_table.caption

Optional short heading for the table.

### content.comparison_table.columns

2 to 4 column header labels.

### content.comparison_table.rows

2 to 6 rows matching `columns`.

### content.comparison_table.rows[].cells

Ordered cell values matching `columns`.

### content.comparison_table.quotes

Verbatim original-language quotes backing table figures.

### content.comparison_table.quotes[].ref

Source ref (R1).

### content.comparison_table.quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### content.comparison_table.quotes[].from_image

True if transcribed from an image.

### content.how_to

Execution instructions (`prerequisites` and ordered `steps`). Disallowed on `claim_check`.

### content.how_to.prerequisites

Optional tools, accounts, or permissions needed before step 1.

### content.how_to.steps

Ordered execution steps with stable `id` values.

### content.how_to.steps[].id

Optional stable step identifier (keep existing ids so `my_notes.step_notes` stay attached).

### content.how_to.steps[].title

Clear action-oriented step title.

### content.how_to.steps[].detail

Optional detail.

### content.how_to.steps[].caution

Only a trap the source names or a mistake that causes real loss. Numbers must come from a platform rule or a proof quote.

### content.how_to.steps[].examples

Required when the step asks the reader to write copy, lay out a page, or paste code: one short example with a made-up product. Omit it for any other step. Examples tailored to the user's own product go in `my_notes.step_notes`.

### content.how_to.steps[].examples[].kind

`compare` or `snippet`.

### content.how_to.steps[].examples[].label

Short heading.

### content.how_to.steps[].examples[].bad

Bad version.

### content.how_to.steps[].examples[].good

Good version.

### content.how_to.steps[].examples[].text

Copy-ready text.

### content.how_to.steps[].examples[].style

`prose` or `code`.

### content.sources

Grounded source records read from the original pages.

### content.sources[].ref

Unique citation id (R1, R2, ...).

### content.sources[].title

Original title of the source.

### content.sources[].author

Author or handle.

### content.sources[].publisher

Publisher or platform name.

### content.sources[].url

http(s) URL, or null (with `locator`).

### content.sources[].locator

Location for non-URL source.

### content.sources[].evidence_level

Evidence grade (`L1` through `L5`).

### content.sources[].origin

`official_doc`, `controlled_test`, `first_party_internal`, `observed_external`, `author_claim`, or `synthesis`.

### content.sources[].published_at

YYYY-MM-DD, YYYY-MM, or null (with `date_note`).

### content.sources[].date_note

Timing note when undated/month-only.

### content.sources[].verified_at

YYYY-MM-DD read date.

### content.sources[].note

Optional AI-facing provenance note (never shown on the page), such as commercial interest, login wall, or retelling source. Put reader caveats in `proof[].caveat`.

### content.claim_verdict

Required on an active `claim_check`; disallowed on a `tactic`.

### content.claim_verdict.statement

The belief as people state it.

### content.claim_verdict.verdict

`supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### content.claim_verdict.reasoning

What is actually true and why.

### content.claim_verdict.exceptions

Only exceptions the source states.

### content.conflicts

Required when `knowledge_status` is `contested`.

### content.conflicts[].side_a

Position A.

### content.conflicts[].side_b

Position B.

### content.conflicts[].side_a_quotes

Quotes for `side_a`.

### content.conflicts[].side_a_quotes[].ref

Source ref (R1).

### content.conflicts[].side_a_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### content.conflicts[].side_a_quotes[].from_image

True if transcribed from an image.

### content.conflicts[].side_b_quotes

Quotes for `side_b`.

### content.conflicts[].side_b_quotes[].ref

Source ref (R1).

### content.conflicts[].side_b_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### content.conflicts[].side_b_quotes[].from_image

True if transcribed from an image.

### content.conflicts[].open_question

Specific question or test needed to resolve the conflict.

### content.superseded

Required when `knowledge_status` is `superseded`.

### content.superseded.at

YYYY-MM-DD date retired.

### content.superseded.by

Optional replacement playbook id, or null.

### content.superseded.reason

Why retired or replaced.

### content.upstream

Official playbook and version this private copy builds on.

### content.upstream.playbook_id

Official id.

### content.upstream.version

Official version.

### content.official_relations

Explicit judgments (`replaces`, `disproves`, or `duplicates`) about official playbooks.

### content.official_relations[].playbook_id

Official id.

### content.official_relations[].version

Official version reviewed.

### content.official_relations[].relation

`replaces`, `disproves`, or `duplicates`.

### content.official_relations[].reason

Evidence-backed explanation (3 to 1,000 characters).

### content.related

Optional links to related official or private playbooks.

### content.related[].id

Playbook id.

### content.related[].why

Relation note.

### content.history

Chronological evolution log (`at`, `action`, `summary`).

### content.history[].at

YYYY-MM-DD date of the event.

### content.history[].action

`NEW`, `REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`.

### content.history[].summary

Brief summary of what changed.

### content.notes

User's raw idea on a quick `draft`.

### evolution_action

Evolution classification when `action` is `evolve`: `REINFORCE`, `REFINE`, `CONFLICT`, `SUPERSEDE`, or `CHECK` (official check that changes no text and takes only `patch.mark_official_checked`, `patch.set_official_relations`, or `patch.set_upstream`).

### change_type

How the edit alters meaning, setting `version_label`: `wording` (keeps label), `addition` (bumps minor, e.g. 2.1 to 2.2), `correction` or `scope` (bumps major, e.g. 2.1 to 3.0). Required for `evolve` (except `CHECK`) and `fork`.

### change_reason

Concise explanation (3 to 500 characters) in the user's language of why the playbook changed, appended to `content.history` and naming playbooks by title rather than id. Required for `evolve`, `archive`, and `fork` into an existing entry.

### patch

Partial structured patch applied deterministically when `action` is `evolve` or `fork` (never combine a replacement key and an append key for the same field).

### patch.knowledge_status

Optional updated status (`draft`, `active`, `contested`, or `superseded`).

### patch.evidence_level

Optional updated evidence level (`L1` through `L5`).

### patch.set_tags

Optional replacement catalog tag slug list (1 to 3 active, 0 to 3 draft; first is primary).

### patch.set_conditions

Optional replacement conditions object (`budget`, `cadence`, `team_size`, `time_to_results`), or null to clear.

### patch.set_conditions.budget

`zero_budget`, `low_budget`, `high_budget`, or null.

### patch.set_conditions.cadence

`one_off`, `monthly`, `weekly`, `daily`, or null.

### patch.set_conditions.team_size

`solo`, `small_team`, `large_team`, or null.

### patch.set_conditions.time_to_results

`short_term`, `mid_term`, `long_term`, or null.

### patch.set_at_a_glance

Optional replacement `at_a_glance` object (`best_for`, optional `skip_if`), or null to clear.

### patch.set_at_a_glance.best_for

Replacement short phrase naming who it fits best.

### patch.set_at_a_glance.skip_if

Optional replacement short phrase naming who should skip it, or null.

### patch.append_why_it_works

Only reasons the source itself gives, appended to `why_it_works`. Active entries require new quotes in `append_why_it_works_quotes` or `set_why_it_works_quotes`.

### patch.set_why_it_works

Only reasons the source itself gives (replacement list; `[]` with `set_why_it_works_quotes` null to clear). Adding or rewriting points on active entries requires supporting quotes in `set_why_it_works_quotes` or `append_why_it_works_quotes`.

### patch.append_why_it_works_quotes

New verbatim quotes to append to `why_it_works_quotes` (required when appending to `why_it_works` on active entries; cannot combine with `set_why_it_works_quotes`).

### patch.append_why_it_works_quotes[].ref

Source ref (R1).

### patch.append_why_it_works_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.append_why_it_works_quotes[].from_image

True if transcribed from an image.

### patch.set_why_it_works_quotes

Required on active entries whenever `why_it_works` is present (replacement list, or null to clear when `why_it_works` is empty).

### patch.set_why_it_works_quotes[].ref

Source ref (R1).

### patch.set_why_it_works_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.set_why_it_works_quotes[].from_image

True if transcribed from an image.

### patch.set_flow

Only when the source lays out a real multi-stage funnel or loop (or null to remove).

### patch.set_flow[].label

Short step name.

### patch.set_flow[].sub

Optional brief subtitle.

### patch.append_proof

Additional proof rows to append to `proof`.

### patch.append_proof[].subject

Site, product, or study.

### patch.append_proof[].outcome

`positive`, `mixed`, `cautionary`, or `reference`.

### patch.append_proof[].metric

Tactic metric.

### patch.append_proof[].takeaway

Standalone factual summary.

### patch.append_proof[].host

Optional host.

### patch.append_proof[].when

Only when the event date differs from the source's `published_at`.

### patch.append_proof[].caveat

Reader caveat (max 400 chars).

### patch.append_proof[].quotes

Source quotes.

### patch.append_proof[].quotes[].ref

Source ref (R1).

### patch.append_proof[].quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.append_proof[].quotes[].from_image

True if transcribed from an image.

### patch.append_proof[].verified_at

YYYY-MM-DD checked.

### patch.append_proof[].data_sources

Data sources.

### patch.set_proof

Replacement list of proof rows (cannot combine with `append_proof`).

### patch.set_proof[].subject

Site, product, or study.

### patch.set_proof[].outcome

`positive`, `mixed`, `cautionary`, or `reference`.

### patch.set_proof[].metric

Tactic metric.

### patch.set_proof[].takeaway

Standalone factual summary.

### patch.set_proof[].host

Optional host.

### patch.set_proof[].when

Only when the event date differs from the source's `published_at`.

### patch.set_proof[].caveat

Reader caveat (max 400 chars).

### patch.set_proof[].quotes

Source quotes.

### patch.set_proof[].quotes[].ref

Source ref (R1).

### patch.set_proof[].quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.set_proof[].quotes[].from_image

True if transcribed from an image.

### patch.set_proof[].verified_at

YYYY-MM-DD checked.

### patch.set_proof[].data_sources

Data sources.

### patch.set_comparison_table

Optional replacement 2 to 6 row comparison table, or null to remove.

### patch.set_comparison_table.caption

Optional short heading.

### patch.set_comparison_table.columns

2 to 4 column header labels.

### patch.set_comparison_table.rows

2 to 6 rows matching `columns`.

### patch.set_comparison_table.rows[].cells

Ordered cell values matching `columns`.

### patch.set_comparison_table.quotes

Verbatim original-language quotes backing table figures.

### patch.set_comparison_table.quotes[].ref

Source ref (R1).

### patch.set_comparison_table.quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.set_comparison_table.quotes[].from_image

True if transcribed from an image.

### patch.set_prerequisites

Optional replacement `prerequisites` string for `how_to`, or null to clear.

### patch.append_steps

Execution steps to append to `content.how_to.steps`. New steps receive fresh stable ids.

### patch.append_steps[].id

Omit on `append_steps`; the server assigns the next unused id.

### patch.append_steps[].title

Step title.

### patch.append_steps[].detail

Optional detail.

### patch.append_steps[].caution

Only a trap the source names or a mistake that causes real loss. Numbers must come from a platform rule or a proof quote.

### patch.append_steps[].examples

Required when the step asks the reader to write copy, lay out a page, or paste code: one short example with a made-up product. Omit it for any other step. Examples tailored to the user's own product go in `my_notes.step_notes`.

### patch.append_steps[].examples[].kind

`compare` or `snippet`.

### patch.append_steps[].examples[].label

Short heading.

### patch.append_steps[].examples[].bad

Bad version.

### patch.append_steps[].examples[].good

Good version.

### patch.append_steps[].examples[].text

Copy-ready text.

### patch.append_steps[].examples[].style

`prose` or `code`.

### patch.set_steps

Replacement ordered list of execution steps (cannot combine with `append_steps`). Keep each unchanged step's existing `id` so `my_notes.step_notes` stay attached; removed step ids are never reused.

### patch.set_steps[].id

Current version step `id` (such as s1) to preserve note attachments, or omit for a new step. Unknown or deleted ids are rejected.

### patch.set_steps[].title

Step title.

### patch.set_steps[].detail

Optional detail.

### patch.set_steps[].caution

Only a trap the source names or a mistake that causes real loss. Numbers must come from a platform rule or a proof quote.

### patch.set_steps[].examples

Required when the step asks the reader to write copy, lay out a page, or paste code: one short example with a made-up product. Omit it for any other step. Examples tailored to the user's own product go in `my_notes.step_notes`.

### patch.set_steps[].examples[].kind

`compare` or `snippet`.

### patch.set_steps[].examples[].label

Short heading.

### patch.set_steps[].examples[].bad

Bad version.

### patch.set_steps[].examples[].good

Good version.

### patch.set_steps[].examples[].text

Copy-ready text.

### patch.set_steps[].examples[].style

`prose` or `code`.

### patch.append_sources

New source records to append using unused ref ids (R2, R3, ...).

### patch.append_sources[].ref

Unique unused citation id.

### patch.append_sources[].title

Original title of the appended source.

### patch.append_sources[].author

Author or handle.

### patch.append_sources[].publisher

Publisher or platform name.

### patch.append_sources[].url

http(s) URL, or null (with `locator`).

### patch.append_sources[].locator

Location for non-URL source.

### patch.append_sources[].evidence_level

Evidence grade (`L1` through `L5`).

### patch.append_sources[].origin

`official_doc`, `controlled_test`, `first_party_internal`, `observed_external`, `author_claim`, or `synthesis`.

### patch.append_sources[].published_at

YYYY-MM-DD, YYYY-MM, or null (with `date_note`).

### patch.append_sources[].date_note

Timing note when undated/month-only.

### patch.append_sources[].verified_at

YYYY-MM-DD read date.

### patch.append_sources[].note

Optional AI-facing provenance note (never shown on the page). Put reader caveats in `proof[].caveat`.

### patch.update_sources

Corrections to existing sources matched by `ref`; send only fields that change.

### patch.update_sources[].ref

Citation id of the source to correct.

### patch.update_sources[].title

Corrected title.

### patch.update_sources[].author

Corrected author or handle.

### patch.update_sources[].publisher

Corrected publisher or platform name.

### patch.update_sources[].locator

Corrected non-URL location, or null to clear.

### patch.update_sources[].evidence_level

Corrected evidence grade (`L1` through `L5`).

### patch.update_sources[].origin

Corrected evidence origin.

### patch.update_sources[].published_at

Corrected publication date, or null when undated.

### patch.update_sources[].date_note

Corrected timing explanation, or null to clear.

### patch.update_sources[].verified_at

YYYY-MM-DD date when this source was re-read.

### patch.update_sources[].note

Corrected AI-facing provenance note, or null to clear. Put reader caveats in `proof[].caveat`.

### patch.set_claim_verdict

Optional replacement `claim_verdict` object, or null to clear.

### patch.set_claim_verdict.statement

The belief as people state it.

### patch.set_claim_verdict.verdict

`supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### patch.set_claim_verdict.reasoning

What is actually true and why.

### patch.set_claim_verdict.exceptions

Only exceptions the source states.

### patch.add_conflicts

New conflict entries to append; required when `evolution_action` is `CONFLICT`.

### patch.add_conflicts[].side_a

Position A.

### patch.add_conflicts[].side_b

Position B.

### patch.add_conflicts[].side_a_quotes

Quotes for `side_a`.

### patch.add_conflicts[].side_a_quotes[].ref

Source ref (R1).

### patch.add_conflicts[].side_a_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.add_conflicts[].side_a_quotes[].from_image

True if transcribed from an image.

### patch.add_conflicts[].side_b_quotes

Quotes for `side_b`.

### patch.add_conflicts[].side_b_quotes[].ref

Source ref (R1).

### patch.add_conflicts[].side_b_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.add_conflicts[].side_b_quotes[].from_image

True if transcribed from an image.

### patch.add_conflicts[].open_question

Specific question or test needed to settle the conflict.

### patch.set_conflicts

Replacement list of conflict entries (or empty array once settled).

### patch.set_conflicts[].side_a

Position A.

### patch.set_conflicts[].side_b

Position B.

### patch.set_conflicts[].side_a_quotes

Quotes for `side_a`.

### patch.set_conflicts[].side_a_quotes[].ref

Source ref (R1).

### patch.set_conflicts[].side_a_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.set_conflicts[].side_a_quotes[].from_image

True if transcribed from an image.

### patch.set_conflicts[].side_b_quotes

Quotes for `side_b`.

### patch.set_conflicts[].side_b_quotes[].ref

Source ref (R1).

### patch.set_conflicts[].side_b_quotes[].text

One continuous passage copied exactly from the source, in its original language (up to 500 characters). No "..." joins; one list item per quote.

### patch.set_conflicts[].side_b_quotes[].from_image

True if transcribed from an image.

### patch.set_conflicts[].open_question

Specific question or test needed to settle the conflict.

### patch.append_related

New related playbook links (`id` and `why`) to append.

### patch.append_related[].id

Playbook id.

### patch.append_related[].why

Relation note.

### patch.set_related

Replacement list of related links (or empty array to clear).

### patch.set_related[].id

Playbook id.

### patch.set_related[].why

Relation note.

### patch.set_superseded

Optional tombstone (`at`, `by`, `reason`); auto-filled from `change_reason` when `evolution_action` is `SUPERSEDE`.

### patch.set_superseded.at

YYYY-MM-DD date retired.

### patch.set_superseded.by

Optional replacement playbook id, or null.

### patch.set_superseded.reason

Why retired or replaced.

### patch.set_upstream

Move the official base to `{ playbook_id, version }` after aligning or merging, or null to clear.

### patch.set_upstream.playbook_id

Official id.

### patch.set_upstream.version

Official version.

### patch.set_official_relations

Replace judgments about official playbooks, or null to clear.

### patch.set_official_relations[].playbook_id

Official id.

### patch.set_official_relations[].version

Official version reviewed.

### patch.set_official_relations[].relation

`replaces`, `disproves`, or `duplicates`.

### patch.set_official_relations[].reason

Evidence-backed explanation (3 to 1,000 characters).

### patch.mark_official_checked

Set true with `evolution_action` `CHECK` after reviewing this entry against newer official playbooks and keeping it as is.

### patch.set_notes

Optional replacement `notes` string, or null to clear.

### my_notes

Optional personal and project-specific notes updated alongside `evolve` or `fork` (stored separately from the general body).

### my_notes.project_id

Optional project id (or deleted project id with existing notes), or null for general notes.

### my_notes.step_notes

Merged per `step_id` (one note per step and one at `step_id` null). Writing `note` or `examples` replaces that field on the step; omitted steps/fields stay intact; pass `null` on a field to clear it, or `[]` to clear all.

### my_notes.step_notes[].step_id

Step `id` (s1, ...), or null for the single playbook-level note.

### my_notes.step_notes[].note

Personal note for this step (replaces existing `note`; omit to keep, `null` to clear).

### my_notes.step_notes[].examples

Project-specific `snippet` or `compare` examples (replaces existing `examples`; omit to keep, `null` or `[]` to clear).

### my_notes.step_notes[].examples[].kind

`compare` or `snippet`.

### my_notes.step_notes[].examples[].label

Short heading.

### my_notes.step_notes[].examples[].bad

Bad version.

### my_notes.step_notes[].examples[].good

Good version.

### my_notes.step_notes[].examples[].text

Copy-ready text.

### my_notes.step_notes[].examples[].style

`prose` or `code`.

### my_notes.first_test

Optional project-specific small trial (`experiment`, optional `pass_signal`, `kill_criteria`), or null to clear.

### my_notes.first_test.experiment

Single small piece to try first on your product.

### my_notes.first_test.pass_signal

Optional observable pass signal.

### my_notes.first_test.kill_criteria

Time, spend, or metric line at which to stop.

### my_notes.runs

Full replacement list of your own run logs (cannot combine with `append_runs`).

### my_notes.runs[].date

YYYY-MM-DD run date.

### my_notes.runs[].outcome

`positive`, `mixed`, or `negative`.

### my_notes.runs[].summary

What happened.

### my_notes.runs[].source_note

Optional internal context.

### my_notes.append_runs

Run logs to append to existing `runs` (cannot combine with `runs`).

### my_notes.append_runs[].date

YYYY-MM-DD run date.

### my_notes.append_runs[].outcome

`positive`, `mixed`, or `negative`.

### my_notes.append_runs[].summary

What happened.

### my_notes.append_runs[].source_note

Optional internal context.

### reconcile_markdown_sha256

Optional 64-character SHA-256 hex digest of the current local Markdown body to resolve a hand-edited Markdown conflict on `evolve`.

### allow_duplicate

Set true during `fork` only after `PLAYBOOK_DUPLICATE_DETECTED` confirmed the near-identical title is distinct. Defaults to false.

### validate_only

Set true with `evolve` or `fork` to run all checks without writing. Defaults to false.

### archived

Set true to soft-archive or false to restore when `action` is `archive` or `evolve`. Requires `change_reason`.

### merged_into_playbook_id

With `action` `archive` and `archived` true: official playbook that now covers this entry.

### rollback_to_version

Prior version number from recent revisions to restore when `action` is `rollback`.

### import_key

Optional stable key (such as `local_pb_<slug>`) for idempotent local-to-hosted import.

## Local parameters

### merged_into_playbook_id

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### content.official_relations

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.set_official_relations

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.mark_official_checked

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### content.tags

Ordered list of 1 to 3 lowercase underscore tag slugs (0 to 3 on drafts; first is primary).

### patch.set_tags

Optional replacement list of 1 to 3 lowercase underscore tag slugs (0 to 3 on drafts).

### source_playbook_id

Another local playbook (`local_pb_<slug>`) to fork when `action` is `fork`.

### import_key

Not used on a self-hosted server.

### private_playbook_id

Existing local playbook id (`local_pb_<slug>`). Required for `evolve`, `rollback`, or `archive`.

### content.proof[].data_sources

Optional Quiet Winners data sources (`site_research` or `site_diffs` on a self-hosted server).

### content.upstream

Not used on a self-hosted server.

### content.related

Optional links to your other local playbooks (`id` and `why`).

### patch.set_upstream

Not used on a self-hosted server.

### change_reason

Concise explanation (3 to 500 characters) of why the playbook is changing. Required for `evolve` and `archive`. An `evolve` appends it to `content.history`. Archiving and restoring keep it in the file header instead (`archive_note: <reason>` while archived and `restore_note: <reason>` after restore).
