# update_my_playbook

## Title

Update, fork, roll back, or archive a private playbook

## Description

Change one of the user's private Quiet Winners playbooks: edit, fork, roll back, or archive it. Spends no credits and never deletes anything. `action` says what to do:
- `evolve` with `private_playbook_id`, `base_version`, `evolution_action`, `change_reason`, a partial `patch`, and `change_type` (not for `CHECK`): edits the content.
- `fork` with `source_playbook_id` and `change_type`: the user's own copy of an official playbook.
- `rollback` with `private_playbook_id`, `base_version`, and `rollback_to_version`: brings back an earlier text.
- `archive` with `private_playbook_id`, `base_version`, `archived`, and `change_reason`: archives it, or restores it with `archived` false.
- `mark_official_checked` with `private_playbook_ids`: records that you compared these with the official library. It changes no text and needs no yes.

To create a playbook, or save notes on one, call `save_my_playbook`.

Ask the user before applying any other change; never call from scheduled or automated runs. Content edits to a `proven` playbook, raising one to that status, and forking one come back as `pending_verification`, without a `url`: run `verify_my_playbook` to check the text against its source and get the `url`. Tags, `my_notes`, `CHECK`, `archive`, `rollback`, and edits to any other playbook skip that and return `saved`.

The body says what to do and, in `proof`, who tried it on what product; user-specific step notes, project-tailored examples, `first_test`, and `runs` go in `my_notes`. In an English playbook nothing you write has an em dash (—): use a comma, a colon, parentheses or two sentences. Quotes, source titles and names keep theirs, and ranges such as 2025–2026 their short dash. Step ids (`id`, such as s1, s2) stay the same across edits, so existing `my_notes.step_notes` stay attached; notes on removed steps fall back to playbook level.

## Local description

Change one of the user's own Quiet Winners playbooks on this self-hosted server (`local_pb_<slug>` files in the local playbooks folder): edit, fork, roll back, or archive it. Spends no credits and never deletes anything. `action` says what to do:
- `evolve` with `private_playbook_id`, `base_version`, `evolution_action`, `change_reason`, a partial `patch`, and `change_type` (not for `CHECK`): edits the content.
- `fork` with `source_playbook_id` and `change_type`: a copy of another local playbook (official ones live in the cloud version).
- `rollback` with `private_playbook_id`, `base_version`, and `rollback_to_version`: brings back an earlier text.
- `archive` with `private_playbook_id`, `base_version`, `archived`, and `change_reason`: archives it, or restores it with `archived` false.

To create a playbook, or save notes on one, call `save_my_playbook`.

Ask the user before applying changes; never call from scheduled or automated runs. Content edits to a `proven` playbook, raising one to that status, and forking one come back as `pending_verification`, without a `url`: run `verify_my_playbook` to check the text against its source and get the `url`. Tags, `my_notes`, `CHECK`, `archive`, `rollback`, and edits to any other playbook skip that and return `saved`.

The body says what to do and, in `proof`, who tried it on what product; user-specific step notes, project-tailored examples, `first_test`, and `runs` go in `my_notes`. In an English playbook nothing you write has an em dash (—): use a comma, a colon, parentheses or two sentences. Quotes, source titles and names keep theirs, and ranges such as 2025–2026 their short dash. Step ids (`id`, such as s1, s2) stay the same across edits, so existing `my_notes.step_notes` stay attached; notes on removed steps fall back to playbook level.

## Parameters

### action

`evolve` edits the content, `fork` makes a copy, `rollback` brings back an earlier text, `archive` archives or restores, and `mark_official_checked` records a comparison with the official library. Each takes the fields listed for it in the description.

### private_playbook_id

Existing private playbook identifier from `get_my_playbooks` (`local_pb_<slug>` locally or a hosted UUID). Required for `evolve`, `rollback`, and `archive`; optional on hosted `fork` to rebuild an existing copy on the latest official version while keeping its id.

### private_playbook_ids

With `mark_official_checked` only: up to 50 entries you compared with the official library, matched or not. Mark them before you ask the user about a match, so that no pair comes up twice.

### source_playbook_id

Official playbook to fork when `action` is `fork` (for example pb_programmatic_seo or a slug). Pass either `patch` (applied to the official text) or rebuilt `content`, not both.

### base_version

Current `base_version` from `get_my_playbooks`. Required for `evolve`, `rollback`, `archive`, or a `fork` into an existing entry (`PRIVATE_PLAYBOOK_VERSION_CONFLICT` if stale).

### title

Optional updated display title, drafted freshly from the body. Write it in the language the playbook is already in; for a new fork, in the language the user is using in this chat.

### custom_tags

Optional replacement list of up to 20 personal custom tags.

### summary

Optional updated plain-prose summary: what to do and what came of it, without the name of who did it and without raw source URLs. Write it in the language the playbook is already in; for a new fork, in the language the user is using in this chat.

### applies_to

Optional updated geographic or language applicability (`markets` and `languages`).

### applies_to.markets

Optional list of two-letter ISO country codes (such as US or GB).

### applies_to.languages

Optional list of BCP 47 language tags (such as en or zh-Hans).

### content

Full rebuilt playbook body for `fork` (alternative to `patch`). Never put private product details here; put those in `my_notes`. Write a new fork in the language the user is using in this chat, and a `fork` into an existing entry in the language that entry is already in.

### content.entry_kind

Entry type: `tactic` or `claim_check`.

### content.knowledge_status

How far the playbook is proven: `idea`, `has_cases`, or `proven`; or `superseded`. See `content.knowledge_status` on `save_my_playbook`.

### content.tags

Ordered list of 1 to 3 catalog tag slugs (0 to 3 on an `idea` or `has_cases`; first is primary).

### content.conditions

Conditions for a `tactic`: `budget`, `cadence`, `team_size`, `time_to_results`. Disallowed on `claim_check`.

### content.conditions.budget

Budget tier.

### content.conditions.cadence

Cadence.

### content.conditions.team_size

Team size.

### content.conditions.time_to_results

Time to results.

### content.at_a_glance

Which products it suits (`best_for`) and which it does not (optional `skip_if`): on a `tactic` your own judgment. See `content.at_a_glance` on `save_my_playbook`.

### content.at_a_glance.best_for

One sentence naming the products and the situation it suits.

### content.at_a_glance.skip_if

Only when there are products it does nothing for or works against: which they are, and what happens there.

### content.basis

Where the evidence comes from, in one sentence that readers see next to the status: who tried it, on what product, how it was measured and in which year, or who suggested it. See `content.basis` on `save_my_playbook`.

### content.why_it_works

Only the reason the source itself gives, when `best_for` does not already say it. Goes with `why_it_works_quotes`.

### content.why_it_works_quotes

Required on `proven` entries whenever `why_it_works` is present. Same fields as `content.proof[].quotes`.

### content.flow

Only when the source lays out a real multi-stage funnel or loop.

### content.flow[].label

Short step name, a few words.

### content.flow[].sub

Optional brief subtitle.

### content.proof

What someone tried or counted. On a `tactic`, an official rule is no case: it goes in the step it governs, linked to its source. Quote every public page a row draws on (`quotes`, from `sources`), and name the research behind the rest in `data_sources`.

### content.proof[].subject

The name alone, such as `Example Ski`: what it is goes in `product`, and the rest in `takeaway`. For a report, a survey, or a platform's own numbers, whoever published it: `Example Billing`, not `Example Billing app report`.

### content.proof[].product

What the product is, in a few words the source supports, such as `ski tracking app, subscription`, or `billing service for subscription apps` for whoever published a report. Leave it out when the source does not say.

### content.proof[].outcome

How it came out: `positive`, `mixed`, `cautionary` (it went wrong, with the move or without it: `takeaway` says which), or `reference` (live example without reported results). On a `claim_check`, `positive` speaks for the belief and `cautionary` against it.

### content.proof[].metric

Short result of this tactic. Without one, leave it out; never write `Not measured`.

### content.proof[].takeaway

Standalone factual summary.

### content.proof[].site

The website of exactly what `subject` names (a product, a company or a platform), for the logo next to the name: the address the source gives (in the text, as the link on the name, or as their own page), or one you have opened and seen to be the one the source means. Leave it out when you cannot tell, for a person or an unnamed case, and for an app that has none, even when the company that makes it has one. Right: example-ski.com, the link on `Example Ski`. Wrong: example-focus.com, guessed from the name `Example Focus`, or example-studio.com for `Example Puzzle`, a game that studio makes.

### content.proof[].when

When it happened, as the source tells it: `2021`, `2021-02`, or `2021-2022` when it ran across years. For a report, the time its numbers cover. Left out when the source does not say.

### content.proof[].caveat

One concrete fact that changes how a reader would use the tactic, such as another change that went live the same week or a number counted in an unusual way. Most cases have none: leave it out. Never a remark that the evidence is thin (a few people's words, cause unproven, effect not published).

### content.proof[].quotes

Source quotes, copied from public pages only.

### content.proof[].quotes[].ref

Source ref.

### content.proof[].quotes[].text

Exact continuous quote in source language (no "..." joins; one list item per quote).

### content.proof[].quotes[].from_image

True for words readers see on the page but the page text lacks: in an image or a chart, or in a part that only shows up with scripts, such as a footnote that opens on a click.

### content.proof[].verified_at

YYYY-MM-DD checked.

### content.proof[].data_sources

Quiet Winners data this row draws on, if any. With `site_research` or `official_report` and a `site`, the page links the row to the report on that site, so our research needs no entry in `sources`.

### content.comparison_table

Optional comparison table. A phone fits about 4 columns; leave out rows that do not help the reader decide. Use it whenever one case, main or supporting, holds three or more pairs of numbers or compares three or more options on two or more metrics; `summary` and `proof` then name only the headline pair.

### content.comparison_table.caption

Optional short heading for the table.

### content.comparison_table.columns

Column header labels, at least 2.

### content.comparison_table.rows

At least 2 rows, each with one cell per column.

### content.comparison_table.rows[].cells

Ordered cell values matching `columns`.

### content.comparison_table.quotes

Verbatim original-language quotes backing table figures. Same fields as `content.proof[].quotes`.

### content.how_to

Execution instructions (`prerequisites` and ordered `steps`). Disallowed on `claim_check`.

### content.how_to.prerequisites

Optional. What nobody can start without, as a state, not a task: `Steady traffic from search every month`.

### content.how_to.steps

Ordered execution steps with stable `id` values.

### content.how_to.steps[].id

Optional stable step identifier (keep existing ids so `my_notes.step_notes` stay attached).

### content.how_to.steps[].title

Clear action-oriented step title.

### content.how_to.steps[].detail

Optional detail.

### content.how_to.steps[].caution

Only an official rule this step has to follow, linked to its source as in `[the store's rules](R2)`, a source-named trap, or a costly mistake; numbers from platform rules or proof quotes.

### content.how_to.steps[].examples

Required when the step asks the reader to write copy, lay out a page, or paste code: one short example with a made-up product. Omit it for any other step. Examples tailored to the user's own product go in `my_notes.step_notes`.

### content.how_to.steps[].examples[].kind

Example kind.

### content.how_to.steps[].examples[].label

Short heading.

### content.how_to.steps[].examples[].bad

Bad version.

### content.how_to.steps[].examples[].good

Good version.

### content.how_to.steps[].examples[].text

Copy-ready text.

### content.how_to.steps[].examples[].style

Snippet style.

### content.sources

Grounded source records read from the original pages.

### content.sources[].ref

Unique citation id (R1, R2, ...).

### content.sources[].title

Title of the source as it stands there. Leave it out when there is none, and never make one up from the URL.

### content.sources[].author

Required: who signed the page or, when nobody did, as on a help page, a rule or a company report, the organization behind it, such as `Example Store`.

### content.sources[].publisher

Required: publisher or platform name. It may be the same as `author`.

### content.sources[].url

http(s) URL, or null (with `locator`).

### content.sources[].locator

Location for non-URL source.

### content.sources[].origin

What kind of evidence this is: `official_doc` (a platform's own rules or docs), `controlled_test` (the page reports a test against a control group), `first_party_internal` (the user's own unpublished data, such as their analytics), `observed_external` (seen live or measured from outside), `author_claim` (what an author says), or `synthesis` (deduced from several sources). What stands on a public page is never `first_party_internal`. Right: `author_claim` for a founder's post on the numbers of their own app, or `controlled_test` when the post reports one. Wrong: `first_party_internal` for that post, since the numbers are the founder's, not the user's.

### content.sources[].published_at

YYYY-MM-DD. When the page gives less, YYYY-MM or null, either one with a `date_note`.

### content.sources[].date_note

Required unless `published_at` is a full date: what the page says about its date, such as `Dated September 2026, no day given` or `Undated help page, read in December 2026`.

### content.sources[].verified_at

Required: YYYY-MM-DD read date.

### content.sources[].note

Optional AI-facing provenance note (never shown on the page), such as commercial interest, login wall, or retelling source.

### content.claim_verdict

Required on a `proven` `claim_check`; disallowed on a `tactic`.

### content.claim_verdict.statement

The belief as people state it.

### content.claim_verdict.verdict

Claim verdict.

### content.claim_verdict.reasoning

What is actually true and why.

### content.claim_verdict.exceptions

Only exceptions the source states.

### content.objections

Who argues against the playbook, and what they say, each with a quote. A result that points the other way is a case in `proof`. See `content.objections` on `save_my_playbook`.

### content.objections[].by

Who says it.

### content.objections[].says

What they say against it and why.

### content.objections[].quotes

Their own words. Same fields as `content.proof[].quotes`.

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

Explicit judgments (`replaces`, `disproves`, `duplicates`, or `kept_separate`) about official playbooks.

### content.official_relations[].playbook_id

Official id.

### content.official_relations[].version

Official version reviewed.

### content.official_relations[].relation

`disproves` (it does not hold where it says it holds), `replaces` (yours does the same thing better, shown in the same situation), `duplicates`, or `kept_separate` (the same tactic, but the user chose to keep both: never raise the pair again). A different result on another product, or another way of making the same decision, is none of these: fork the official playbook and add it there.

### content.official_relations[].reason

Evidence-backed explanation.

### content.related

Optional links to related official or private playbooks (`id`, `why`, and a `relation` when one fits).

### content.related[].id

The linked playbook's id, copied from what the tools returned. An id no playbook has is sent back.

### content.related[].why

How the linked playbook relates to this one. With a `relation`, readers see it under the title: on an `either_or`, which products should pick that one; on an `alternative`, how that way differs and when it is the better pick; on the others, what the one needs from the other. Write it for them, such as `Reaches players who no longer open the game, if you have their email address`, never as a note such as `Sibling tactic from the same article`. Without a `relation`, only AI reads it: say in a few words what the two have to do with each other.

### content.related[].relation

What the linked playbook is to this one, when one of these fits: `either_or` (the other side of the same decision: a product can do only one of the two), `alternative` (another way to do the same job, and one product can do both), `prerequisite` (this one cannot be done, or does not work, without it), or `next_step` (it starts from what this one brings about). With a `prerequisite`, say in `content.how_to.prerequisites` what this one needs from it. That one came earlier somewhere is no reason for `prerequisite`. Leave it out of any other link. The linked playbook gets the matching link back: the same on both for `either_or` and `alternative`, `next_step` opposite `prerequisite`.

### content.history

Chronological evolution log (`at`, `action`, `summary`).

### content.history[].at

YYYY-MM-DD date of the event.

### content.history[].action

History action.

### content.history[].summary

Brief summary of what changed.

### content.notes

The user's raw idea, on a quick save.

### evolution_action

Evolution classification when `action` is `evolve`: `REINFORCE`, `REFINE`, `SUPERSEDE`, or `CHECK` (official check that changes no text and takes only `patch.mark_official_checked`, `patch.set_official_relations`, or `patch.set_upstream`).

### change_type

How the edit alters meaning, setting `version_label`: `wording` (keeps label), `addition` (new evidence, examples or steps, or a result from another product, good or bad; bumps minor, e.g. 2.1 to 2.2), `correction` (an earlier point does not hold where it was said to hold) or `scope` (who it fits changed; both bump major, e.g. 2.1 to 3.0). Required for `evolve` (except `CHECK`) and `fork`.

### change_reason

Concise explanation of why the playbook changed, in the language the playbook is already in, appended to `content.history` and naming playbooks by title rather than id. Required for `evolve`, `archive`, and `fork` into an existing entry.

### patch

Partial structured patch applied deterministically when `action` is `evolve` or `fork` (never combine a replacement key and an append key for the same field).

### patch.knowledge_status

New status, when the evidence has changed: `has_cases` once a real site is on record doing it, `proven` once this move has a result of its own (a test, published before-and-after numbers, or the user's own run). Also `idea` or `superseded`.

### patch.set_tags

Optional replacement catalog tag slug list (1 to 3; 0 to 3 on an `idea` or `has_cases`; first is primary).

### patch.set_conditions

Optional replacement conditions object (`budget`, `cadence`, `team_size`, `time_to_results`), or null to clear. Same fields as `content.conditions`.

### patch.set_at_a_glance

Replacement `at_a_glance` object, or null to clear. It replaces both fields, so send `best_for` along with `skip_if`. Same fields as `content.at_a_glance`.

### patch.set_basis

New `basis` sentence, or null to clear it. When the cases or sources behind it change, send it in the same call. Written like `content.basis`.

### patch.append_why_it_works

Only reasons the source itself gives, appended to `why_it_works`. `proven` entries require new quotes in `append_why_it_works_quotes` or `set_why_it_works_quotes`.

### patch.set_why_it_works

Only reasons the source itself gives (replacement list; `[]` with `set_why_it_works_quotes` null to clear). Adding or rewriting points on `proven` entries requires supporting quotes in `set_why_it_works_quotes` or `append_why_it_works_quotes`.

### patch.append_why_it_works_quotes

New verbatim quotes to append to `why_it_works_quotes` (required when appending to `why_it_works` on `proven` entries; cannot combine with `set_why_it_works_quotes`). Same fields as `content.why_it_works_quotes`.

### patch.set_why_it_works_quotes

Required on `proven` entries whenever `why_it_works` is present (replacement list, or null to clear when `why_it_works` is empty). Same fields as `content.why_it_works_quotes`.

### patch.set_flow

Only when the source lays out a real multi-stage funnel or loop (or null to remove). Same fields as `content.flow`.

### patch.append_proof

Cases to add to `proof`. Same fields as `content.proof`.

### patch.set_proof

Replaces the whole list of cases (not together with `append_proof`). Same fields as `content.proof`.

### patch.update_proof

Changes to single cases, matched by `index`; send only the fields that change, and null to clear an optional one. Prefer it over `set_proof` for a fix; `quotes` replaces the quotes of that case only. Same fields as `content.proof`.

### patch.update_proof[].index

Position of the case in `proof`, counting from 0.

### patch.set_comparison_table

Optional replacement comparison table, or null to remove. Same fields as `content.comparison_table`.

### patch.set_prerequisites

Optional replacement `prerequisites` for `how_to`, or null to clear. Same as `content.how_to.prerequisites`.

### patch.append_steps

Steps to add at the end. Same fields as `content.how_to.steps`.

### patch.set_steps

Replacement ordered list of execution steps (cannot combine with `append_steps`). Keep each unchanged step's existing `id` so `my_notes.step_notes` stay attached; removed step ids are never reused. Same fields as `content.how_to.steps`.

### patch.update_steps

Changes to single steps, matched by `id`; send only the fields that change, and null to clear an optional one. Prefer it over `set_steps` for a fix. Same fields as `content.how_to.steps`.

### patch.append_sources

New source records to append using unused ref ids (R2, R3, ...). Same fields as `content.sources`.

### patch.update_sources

Corrections to existing sources, matched by `ref`; send only the fields that change, and null to clear an optional one. Same fields as `content.sources`.

### patch.set_claim_verdict

Optional replacement `claim_verdict` object, or null to clear. Same fields as `content.claim_verdict`.

### patch.append_objections

Someone new who argues against the playbook (`evolution_action` `REFINE`; the status stays as it is). When a new source found something else, append its result to `proof` instead. Same fields as `content.objections`.

### patch.set_objections

Replacement list of objections, or null to clear. Same fields as `content.objections`.

### patch.append_related

New related playbook links to append. Same fields as `content.related`. Naming a linked id again replaces its `why`, and its `relation` when you send one.

### patch.set_related

Replacement list of related links (or empty array to clear). Same fields as `content.related`.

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

Replace judgments about official playbooks, or null to clear. Same fields as `content.official_relations`.

### patch.mark_official_checked

Set true with `evolution_action` `CHECK` to mark this entry compared with the official library along with another `CHECK` change. To only mark entries, use `action` `mark_official_checked`.

### patch.set_notes

Optional replacement `notes` string, or null to clear.

### my_notes

Optional personal and project-specific notes updated alongside `evolve` or `fork` (stored separately from the general body).

### my_notes.project_id

Optional project id (or a deleted project's id with existing notes), or null for general notes. On hosted storage, non-empty notes with an existing `project_id` attach the playbook as `considering` if unlinked, keeping any existing status (clearing never attaches). Never auto-create missing projects: save with null and ask; once created, save again with the new id and clear only the entries you just wrote under null, leaving earlier notes intact.

### my_notes.step_notes

Merged per `step_id` (one note per step and one at `step_id` null). Writing `note` or `examples` replaces that field on the step; omitted steps/fields stay intact; pass `null` on a field to clear it, or `[]` to clear all.

### my_notes.step_notes[].step_id

Step `id` (s1, ...), or null for the single playbook-level note.

### my_notes.step_notes[].note

Personal note for this step (replaces existing `note`; omit to keep, `null` to clear).

### my_notes.step_notes[].examples

Project-specific `snippet` or `compare` examples (replaces existing `examples`; omit to keep, `null` or `[]` to clear).

### my_notes.step_notes[].examples[].kind

Example kind.

### my_notes.step_notes[].examples[].label

Short heading.

### my_notes.step_notes[].examples[].bad

Bad version.

### my_notes.step_notes[].examples[].good

Good version.

### my_notes.step_notes[].examples[].text

Copy-ready text.

### my_notes.step_notes[].examples[].style

Snippet style.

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

YYYY-MM-DD date.

### my_notes.runs[].outcome

Run outcome.

### my_notes.runs[].summary

What happened.

### my_notes.runs[].source_note

Optional internal context.

### my_notes.append_runs

Run logs to append to existing `runs` (cannot combine with `runs`).

### my_notes.append_runs[].date

YYYY-MM-DD date.

### my_notes.append_runs[].outcome

Run outcome.

### my_notes.append_runs[].summary

What happened.

### my_notes.append_runs[].source_note

Optional internal context.

### reconcile_markdown_sha256

Optional 64-character SHA-256 hex digest of the current local Markdown body to resolve a hand-edited Markdown conflict on `evolve`.

### allow_duplicate

Set true during `fork` only after `PLAYBOOK_DUPLICATE_DETECTED`, once you read the playbook with the same title and it is distinct. Defaults to false.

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

### action

`evolve` edits the content, `fork` makes a copy, `rollback` brings back an earlier text, and `archive` archives or restores. Each takes the fields listed for it in the description. `mark_official_checked` is not used on a self-hosted server.

### private_playbook_ids

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### merged_into_playbook_id

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### content.official_relations

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.set_official_relations

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.mark_official_checked

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### content.tags

Ordered list of 1 to 3 lowercase underscore tag slugs (0 to 3 on an `idea` or `has_cases`; first is primary).

### patch.set_tags

Optional replacement list of 1 to 3 lowercase underscore tag slugs (0 to 3 on an `idea` or `has_cases`).

### source_playbook_id

Another local playbook (`local_pb_<slug>`) to fork when `action` is `fork`.

### import_key

Not used on a self-hosted server.

### private_playbook_id

Existing local playbook id (`local_pb_<slug>`). Required for `evolve`, `rollback`, or `archive`.

### content.proof[].data_sources

Name `site_research` when this row draws on a teardown or Site Research of the site. With it and a `site`, the page links the row to the report saved on that site.

### content.upstream

Not used on a self-hosted server.

### content.related

Optional links to your other local playbooks (`id`, `why`, and a `relation` when one fits).

### patch.set_upstream

Not used on a self-hosted server.

### change_reason

Concise explanation of why the playbook is changing. Required for `evolve` and `archive`. An `evolve` appends it to `content.history`. Archiving and restoring keep it in the file header instead (`archive_note: <reason>` while archived and `restore_note: <reason>` after restore).
