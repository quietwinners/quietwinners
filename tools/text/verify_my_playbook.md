# verify_my_playbook

## Title

Verify a private playbook against its original sources

## Description

Verify a saved or updated Quiet Winners private playbook against its original source pages before releasing its shareable `url`. Spends no credits. Call `inspect` first so the server fetches every public source URL, checks every quote verbatim against its cited source page, and returns a version-bound `review_token`, a sanitized draft (without private source notes, revision history, or project logs), project briefs (`project_id`, `name`, `my_domain`, `pitch`), source overviews and bounded matched-quote excerpts (under 40,000 characters), unmatched quotes with the closest passage on the page, the 9-question review checklist, and a `submit_template` to fill in and send back. If fetching is still in progress (`fetching`), call `inspect` again right away. Use `read_source` with `source_ref` and `page` (about 30,000 characters per page) or `query` to read full source pages — always read full pages for official platform/store/card rules before `q5`, and inspect any source flagged `possible_unreadable_page`. Then call `submit` with the `review_token` from `inspect`, answers to all 9 questions (`checks`), optional `accept_closest` (unmatched quotes to replace with that passage), optional `unreadable_sources` (only for zero-match pages confirmed unreadable), and any in-place fixes (`title`, `summary`, `applies_to`, `patch`, or `my_notes`); fixes do not bump `base_version`, `version_label`, or `content.history`. If the playbook changed after `inspect`, `submit` fails with `PRIVATE_PLAYBOOK_VERSION_CONFLICT` so you re-run `inspect`. Once every quote on readable pages matches verbatim, the server marks the playbook verified and returns its `url`. Checking against the source is part of saving: in your reply, give the result (the linked title), not the process; if the user asks, say plainly that finished playbooks are checked against their original source, while early ideas saved as drafts are not.

## Local description

Verify a saved or updated Quiet Winners private playbook (`local_pb_<slug>`) on this self-hosted server against its original source pages before releasing its local viewer `url`. Spends no credits. Call `inspect` first so the server fetches public source URLs, checks every quote verbatim against its cited source page, and returns a version-bound `review_token`, a sanitized draft (without private source notes, revision history, or project logs), local project briefs (`project_id`, `name`, `my_domain`, `pitch`), source overviews and bounded matched-quote excerpts (under 40,000 characters), unmatched quotes with the closest passage on the page, the 9-question review checklist, and a `submit_template` to fill in and send back. If fetching is still in progress (`fetching`), call `inspect` again right away. Use `read_source` with `source_ref` and `page` (about 30,000 characters per page) or `query` to read full source pages — always read full pages for official platform/store/card rules before `q5`, and inspect any source flagged `possible_unreadable_page`. Then call `submit` with the `review_token` from `inspect`, answers to all 9 questions (`checks`), optional `accept_closest` (unmatched quotes to replace with that passage), optional `unreadable_sources` (only for zero-match pages confirmed unreadable), and any in-place fixes (`title`, `summary`, `applies_to`, `patch`, or `my_notes`); fixes do not bump `base_version`, `version_label`, or `content.history`. If the playbook changed after `inspect`, `submit` fails with `PRIVATE_PLAYBOOK_VERSION_CONFLICT` so you re-run `inspect`. Once every quote on readable pages matches verbatim, the server marks the playbook verified and returns its `url`. Checking against the source is part of saving: in your reply, give the result (the linked title), not the process; if the user asks, say plainly that finished playbooks are checked against their original source, while early ideas saved as drafts are not.

## Parameters

### action

Operation: `inspect` (fetch sources, verify quotes, and return the review packet), `read_source` (read another page or search within a long fetched source), or `submit` (submit the 9 answers and optional in-place fixes to release `url`). Defaults to `submit` when `checks` is provided, `read_source` when `source_ref` is provided without `checks`, otherwise `inspect`.

### private_playbook_id

Private playbook identifier returned by `save_my_playbook`, `update_my_playbook`, or `get_my_playbooks` (`local_pb_<slug>` locally or a hosted UUID).

### source_ref

Source citation id (such as R1) to read when `action` is `read_source`.

### page

1-based page number for `action` `read_source` (each page holds up to about 30,000 characters of sequential source text). Defaults to 1.

### query

Optional plain-text search phrase for `action` `read_source` to return matching paragraphs from that fetched source.

### review_token

Required for `action` `submit`: exact version-bound token returned by `inspect`. Fails with `PRIVATE_PLAYBOOK_VERSION_CONFLICT` if missing, invalid, or if the playbook changed after `inspect`.

### unreadable_sources

Optional list for `action` `submit` declaring source pages that returned HTTP 200 but contained only a bot check, login wall, or empty JS shell instead of article text. Allowed only for sources where zero cited quotes matched verbatim on the fetched page.

### unreadable_sources[].ref

Source citation id (such as R1) flagged `possible_unreadable_page` on `inspect`.

### unreadable_sources[].reason

Why the fetched text is not readable source content (`blocked`, `login_wall`, `empty_shell`, or `not_text`).

### unreadable_sources[].detail

Short explanation of what the fetched text actually contained.

### accept_closest

Optional list for `action` `submit`: the `path` of each unmatched quote or evidence whose `closest` passage is the one you meant and still supports the claim. The server copies the exact page text for you, so never type a mismatched quote again.

### checks

Required for `action` `submit`: exactly 9 review answers covering `q1` through `q9`, each once.

### checks[].question

Checklist question id (`q1` through `q9`).

### checks[].verdict

`ok` when no error was found for this question, or `fixed` when an error was found and fixed in this submission.

### checks[].note

One short sentence on what you checked, or what you changed when `fixed`, plus any other finding that does not belong in reader-facing text in a few words.

### checks[].source_evidence

Verbatim source quotes backing a `fixed` verdict (required for `q1` through `q5` when `verdict` is `fixed` and at least one source page was fetched). The server checks every non-image quote verbatim against its cited source page.

### checks[].source_evidence[].ref

Source citation id in `content.sources` (such as R1).

### checks[].source_evidence[].text

Exact continuous passage copied from the cited source page in its original language. The sentence that shows the fix is right is enough.

### checks[].source_evidence[].from_image

Set true when transcribed from text inside an image or chart rather than page text.

### title

Optional corrected display title applied in place during `submit` (no version bump). Write it in the playbook's language.

### summary

Optional corrected plain-prose summary applied in place during `submit` (no version bump).

### applies_to

Optional corrected geographic or language applicability (`markets` and `languages`) applied in place during `submit`.

### applies_to.markets

Optional list of two-letter ISO country codes (such as US or GB).

### applies_to.languages

Optional list of BCP 47 language tags (such as en or zh-Hans).

### patch

Optional partial structured patch applied in place during `submit` without changing `base_version`, `version_label`, or `content.history`. Never combine a replacement key and an append key for the same field.

### patch.knowledge_status

Optional updated status (`draft`, `active`, `contested`, or `superseded`).

### patch.evidence_level

Optional updated evidence level (`L1` through `L5`).

### patch.set_tags

Optional replacement catalog tag slug list (1 to 3 active, 0 to 3 draft; first is primary).

### patch.set_conditions

Optional replacement conditions object (`budget`, `cadence`, `team_size`, `time_to_results`), or null to clear.

### patch.set_conditions.budget

Budget tier, or null.

### patch.set_conditions.cadence

Cadence, or null.

### patch.set_conditions.team_size

Team size, or null.

### patch.set_conditions.time_to_results

Time to results, or null.

### patch.set_at_a_glance

Optional replacement `at_a_glance` object (`best_for`, optional `skip_if`), or null to clear.

### patch.set_at_a_glance.best_for

Replacement short phrase naming who it fits best.

### patch.set_at_a_glance.skip_if

Optional replacement short phrase naming who should skip it, or null.

### patch.append_why_it_works

Source-backed reasons to append to `why_it_works`. Active entries require supporting quotes.

### patch.set_why_it_works

Replacement list of source-backed reasons (`[]` with `set_why_it_works_quotes` null to clear).

### patch.append_why_it_works_quotes

New verbatim quotes to append to `why_it_works_quotes`.

### patch.append_why_it_works_quotes[].ref

Source ref.

### patch.append_why_it_works_quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.append_why_it_works_quotes[].from_image

True if from an image.

### patch.set_why_it_works_quotes

Replacement list of verbatim quotes backing `why_it_works`, or null to clear when `why_it_works` is empty.

### patch.set_why_it_works_quotes[].ref

Source ref.

### patch.set_why_it_works_quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.set_why_it_works_quotes[].from_image

True if from an image.

### patch.set_flow

Optional replacement funnel or loop steps, or null to remove.

### patch.set_flow[].label

Short step name.

### patch.set_flow[].sub

Optional brief subtitle.

### patch.append_proof

Additional proof rows to append to `proof`.

### patch.append_proof[].subject

Site, product, or study.

### patch.append_proof[].outcome

Proof outcome.

### patch.append_proof[].metric

Tactic metric.

### patch.append_proof[].takeaway

Standalone factual summary.

### patch.append_proof[].host

Optional host.

### patch.append_proof[].when

If event date differs from source `published_at`.

### patch.append_proof[].caveat

Reader caveat: one or two short sentences. Swap a weaker point for a more important one instead of adding to it.

### patch.append_proof[].quotes

Source quotes.

### patch.append_proof[].quotes[].ref

Source ref.

### patch.append_proof[].quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.append_proof[].quotes[].from_image

True if from an image.

### patch.append_proof[].verified_at

YYYY-MM-DD checked.

### patch.append_proof[].data_sources

Data sources.

### patch.set_proof

Replacement list of proof rows (cannot combine with `append_proof`).

### patch.set_proof[].subject

Site, product, or study.

### patch.set_proof[].outcome

Proof outcome.

### patch.set_proof[].metric

Tactic metric.

### patch.set_proof[].takeaway

Standalone factual summary.

### patch.set_proof[].host

Optional host.

### patch.set_proof[].when

If event date differs from source `published_at`.

### patch.set_proof[].caveat

Reader caveat: one or two short sentences. Swap a weaker point for a more important one instead of adding to it.

### patch.set_proof[].quotes

Source quotes.

### patch.set_proof[].quotes[].ref

Source ref.

### patch.set_proof[].quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.set_proof[].quotes[].from_image

True if from an image.

### patch.set_proof[].verified_at

YYYY-MM-DD checked.

### patch.set_proof[].data_sources

Data sources.

### patch.update_proof

Changes to listed cases matched by `index`; send only the fields that change. Prefer it over `set_proof` for a fix.

### patch.update_proof[].index

Position of the case in `proof`, counting from 0.

### patch.update_proof[].subject

Site, product, or study.

### patch.update_proof[].host

Corrected host, or null to clear.

### patch.update_proof[].outcome

Proof outcome.

### patch.update_proof[].metric

Corrected tactic metric, or null to clear.

### patch.update_proof[].takeaway

Standalone factual summary.

### patch.update_proof[].when

Corrected event date, or null to clear.

### patch.update_proof[].caveat

Reader caveat: one or two short sentences. Swap a weaker point for a more important one instead of adding to it. Null clears it.

### patch.update_proof[].quotes

Replaces the quotes of this case only.

### patch.update_proof[].quotes[].ref

Source ref.

### patch.update_proof[].quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.update_proof[].quotes[].from_image

True if from an image.

### patch.set_comparison_table

Optional replacement comparison table, or null to remove.

### patch.set_comparison_table.caption

Optional short heading.

### patch.set_comparison_table.columns

Column header labels, at least 2.

### patch.set_comparison_table.rows

At least 2 rows, each with one cell per column.

### patch.set_comparison_table.rows[].cells

Ordered cell values matching `columns`.

### patch.set_comparison_table.quotes

Verbatim original-language quotes backing table figures.

### patch.set_comparison_table.quotes[].ref

Source ref.

### patch.set_comparison_table.quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.set_comparison_table.quotes[].from_image

True if from an image.

### patch.set_prerequisites

Optional replacement `prerequisites` string for `how_to`, or null to clear.

### patch.append_steps

Execution steps to append to `content.how_to.steps`.

### patch.append_steps[].id

Omit on `append_steps`; the server assigns fresh step ids.

### patch.append_steps[].title

Step title.

### patch.append_steps[].detail

Optional detail.

### patch.append_steps[].caution

Only a source-named trap or costly mistake; numbers from platform rules or proof quotes.

### patch.append_steps[].examples

Optional copyable example with a made-up product when the step needs one.

### patch.append_steps[].examples[].kind

Example kind.

### patch.append_steps[].examples[].label

Short heading.

### patch.append_steps[].examples[].bad

Bad version.

### patch.append_steps[].examples[].good

Good version.

### patch.append_steps[].examples[].text

Copy-ready text.

### patch.append_steps[].examples[].style

Snippet style.

### patch.set_steps

Replacement ordered list of execution steps (keep each unchanged step's existing `id`).

### patch.set_steps[].id

Current step `id` (such as s1) to preserve note attachments, or omit for a new step.

### patch.set_steps[].title

Step title.

### patch.set_steps[].detail

Optional detail.

### patch.set_steps[].caution

Only a source-named trap or costly mistake; numbers from platform rules or proof quotes.

### patch.set_steps[].examples

Optional copyable example with a made-up product when the step needs one.

### patch.set_steps[].examples[].kind

Example kind.

### patch.set_steps[].examples[].label

Short heading.

### patch.set_steps[].examples[].bad

Bad version.

### patch.set_steps[].examples[].good

Good version.

### patch.set_steps[].examples[].text

Copy-ready text.

### patch.set_steps[].examples[].style

Snippet style.

### patch.update_steps

Changes to listed steps matched by `id`; send only the fields that change. Prefer it over `set_steps` for a fix.

### patch.update_steps[].id

Current step `id` (such as s1).

### patch.update_steps[].title

Step title.

### patch.update_steps[].detail

Corrected detail, or null to clear.

### patch.update_steps[].caution

Corrected caution, or null to clear.

### patch.update_steps[].examples

Replaces the examples of this step only; null clears them.

### patch.update_steps[].examples[].kind

Example kind.

### patch.update_steps[].examples[].label

Short heading.

### patch.update_steps[].examples[].bad

Bad version.

### patch.update_steps[].examples[].good

Good version.

### patch.update_steps[].examples[].text

Copy-ready text.

### patch.update_steps[].examples[].style

Snippet style.

### patch.append_sources

New source records to append using unused ref ids (R2, R3, ...).

### patch.append_sources[].ref

Unique unused citation id.

### patch.append_sources[].title

Source title.

### patch.append_sources[].author

Author or handle.

### patch.append_sources[].publisher

Publisher or platform.

### patch.append_sources[].url

http(s) URL, or null.

### patch.append_sources[].locator

Non-URL location.

### patch.append_sources[].evidence_level

Evidence grade.

### patch.append_sources[].origin

Source origin.

### patch.append_sources[].published_at

YYYY-MM-DD, YYYY-MM, or null (with `date_note`).

### patch.append_sources[].date_note

Timing note when undated/month-only.

### patch.append_sources[].verified_at

YYYY-MM-DD read date.

### patch.append_sources[].note

Optional AI-facing provenance note (never shown on the page).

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

Corrected AI-facing provenance note, or null to clear.

### patch.set_claim_verdict

Optional replacement `claim_verdict` object, or null to clear.

### patch.set_claim_verdict.statement

The belief as people state it.

### patch.set_claim_verdict.verdict

Claim verdict.

### patch.set_claim_verdict.reasoning

What is actually true and why.

### patch.set_claim_verdict.exceptions

Only exceptions the source states.

### patch.add_conflicts

New conflict entries to append.

### patch.add_conflicts[].side_a

Position A.

### patch.add_conflicts[].side_b

Position B.

### patch.add_conflicts[].side_a_quotes

Quotes for `side_a`.

### patch.add_conflicts[].side_a_quotes[].ref

Source ref.

### patch.add_conflicts[].side_a_quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.add_conflicts[].side_a_quotes[].from_image

True if from an image.

### patch.add_conflicts[].side_b_quotes

Quotes for `side_b`.

### patch.add_conflicts[].side_b_quotes[].ref

Source ref.

### patch.add_conflicts[].side_b_quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.add_conflicts[].side_b_quotes[].from_image

True if from an image.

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

Source ref.

### patch.set_conflicts[].side_a_quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.set_conflicts[].side_a_quotes[].from_image

True if from an image.

### patch.set_conflicts[].side_b_quotes

Quotes for `side_b`.

### patch.set_conflicts[].side_b_quotes[].ref

Source ref.

### patch.set_conflicts[].side_b_quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.set_conflicts[].side_b_quotes[].from_image

True if from an image.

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

Optional tombstone (`at`, `by`, `reason`), or null to clear.

### patch.set_superseded.at

YYYY-MM-DD date retired.

### patch.set_superseded.by

Optional replacement playbook id, or null.

### patch.set_superseded.reason

Why retired or replaced.

### patch.set_upstream

Optional official base `{ playbook_id, version }`, or null to clear.

### patch.set_upstream.playbook_id

Official id.

### patch.set_upstream.version

Official version.

### patch.set_official_relations

Optional replacement judgments about official playbooks, or null to clear.

### patch.set_official_relations[].playbook_id

Official id.

### patch.set_official_relations[].version

Official version reviewed.

### patch.set_official_relations[].relation

Official relation kind.

### patch.set_official_relations[].reason

Evidence-backed explanation.

### patch.mark_official_checked

Set true to mark official playbooks checked.

### patch.set_notes

Optional replacement `notes` string, or null to clear.

### my_notes

Optional personal notes written during `submit` (for example moving user-product details out of the general body into `my_notes` for `q9`).

### my_notes.project_id

Matching `project_id` from the returned `projects` list, or null for general personal notes.

### my_notes.step_notes

Step-level or playbook-level product adaptations moved out of the general body (`step_id` or null).

### my_notes.step_notes[].step_id

Step `id` (s1, ...), or null for playbook-level note.

### my_notes.step_notes[].note

Personal note tailored to the user's product.

### my_notes.step_notes[].examples

Project-specific `snippet` or `compare` examples moved out of the general body.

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

Optional project-specific small trial, or null to clear.

### my_notes.first_test.experiment

Single small piece to try first on your product.

### my_notes.first_test.pass_signal

Optional observable pass signal.

### my_notes.first_test.kill_criteria

Time, spend, or metric line at which to stop.

### my_notes.runs

Full replacement list of own run logs (cannot combine with `append_runs`).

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

## Local parameters

### private_playbook_id

Local playbook id (`local_pb_<slug>`) returned by `save_my_playbook`, `update_my_playbook`, or `get_my_playbooks`.

### patch.set_tags

Optional replacement list of 1 to 3 lowercase underscore tag slugs (0 to 3 on drafts).

### patch.set_upstream

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.set_official_relations

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### patch.mark_official_checked

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.
