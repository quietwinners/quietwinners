# verify_my_playbook

## Title

Verify a private playbook against its original sources

## Description

Check a saved private Quiet Winners playbook against its original source pages. A `proven` playbook gets its shareable `url` only here. Spends no credits. `action` says what to do, in this order:
- `inspect` with `private_playbook_id`, or `private_playbook_ids` for all entries of one article: fetches every public source and looks up each quote word for word on the page it cites. `reviews` has, for each, the draft, a `review_token`, page overviews with matched excerpts, and the quotes that did not match with the closest passage on the page. The 9 review questions, short project briefs, and a `submit_template` to fill in come once. While it answers `fetching`, call it again right away.
- `read_source` with `private_playbook_id`, `source_ref` and `page` (about 30,000 characters each) or `query`: reads a source in full. Do this for official platform, store, or card rules before answering `q5`, and for any source flagged `possible_unreadable_page`.
- `submit` with `private_playbook_id`, its `review_token` and the answers to all 9 questions (`checks`). Also takes `accept_closest` (unmatched quotes to replace with that passage), `unreadable_sources` (only pages with no match that you confirmed cannot be read), and fixes in place (`title`, `summary`, `applies_to`, `patch`, `my_notes`), which leave `base_version`, `version_label`, and `content.history` as they are.

Once every quote on a readable page matches word for word, the playbook is marked verified and its `url` comes back. If the playbook changed after `inspect`, `submit` fails with `PRIVATE_PLAYBOOK_VERSION_CONFLICT`: call `inspect` again.

## Local description

Check a saved private Quiet Winners playbook (`local_pb_<slug>`) on this self-hosted server against its original source pages. A `proven` playbook gets its viewer `url` only here. Spends no credits. `action` says what to do, in this order:
- `inspect` with `private_playbook_id`, or `private_playbook_ids` for all entries of one article: fetches every public source and looks up each quote word for word on the page it cites. `reviews` has, for each, the draft, a `review_token`, page overviews with matched excerpts, and the quotes that did not match with the closest passage on the page. The 9 review questions, short briefs of local projects, and a `submit_template` to fill in come once. While it answers `fetching`, call it again right away.
- `read_source` with `private_playbook_id`, `source_ref` and `page` (about 30,000 characters each) or `query`: reads a source in full. Do this for official platform, store, or card rules before answering `q5`, and for any source flagged `possible_unreadable_page`.
- `submit` with `private_playbook_id`, its `review_token` and the answers to all 9 questions (`checks`). Also takes `accept_closest` (unmatched quotes to replace with that passage), `unreadable_sources` (only pages with no match that you confirmed cannot be read), and fixes in place (`title`, `summary`, `applies_to`, `patch`, `my_notes`), which leave `base_version`, `version_label`, and `content.history` as they are.

Once every quote on a readable page matches word for word, the playbook is marked verified and its `url` comes back. If the playbook changed after `inspect`, `submit` fails with `PRIVATE_PLAYBOOK_VERSION_CONFLICT`: call `inspect` again.

## Parameters

### action

`inspect` fetches the sources and returns the review packet, `read_source` reads a page of a long source or searches it, and `submit` sends the 9 answers and any fixes.

### private_playbook_id

Private playbook identifier returned by `save_my_playbook`, `update_my_playbook`, or `get_my_playbooks` (`local_pb_<slug>` locally or a hosted UUID).

### private_playbook_ids

Up to 5 private playbooks to `inspect` in one call, such as every entry saved from one article. Read sources and submit one at a time, with `private_playbook_id`.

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

Optional fixes to the text, applied in place during `submit` without changing `base_version`, `version_label`, or `content.history`. For a small fix use `update_proof`, `update_steps`, or `update_sources`; keys such as `set_steps` replace the whole field. Links between playbooks and the official base are changed with `update_my_playbook`.

### patch.knowledge_status

Corrected status, when the source does not bear out the one saved: `proven` drops to `has_cases` when no number on the page is this move's own result.

### patch.set_tags

Optional replacement catalog tag slug list (1 to 3; 0 to 3 on an `idea` or `has_cases`; first is primary).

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

### patch.set_basis

The sentence readers see next to the status, on where the evidence comes from: who tried it, on what product, how it was measured and in which year, such as `Example Ski, a ski tracking app, ran a controlled test in 2021.`; or who does it, or who suggested it and who disagrees; and, when products went different ways, how many went which. Write it when the draft has none, and again when a fix changes what it tells. Nothing on how good the evidence is.

### patch.set_why_it_works

Replacement list of source-backed reasons (`[]` with `set_why_it_works_quotes` null to clear).

### patch.set_why_it_works_quotes

Replacement list of verbatim quotes backing `why_it_works`, or null to clear when `why_it_works` is empty. Same fields as `patch.set_proof[].quotes`.

### patch.set_analysis

The writer's own reading of a tactic, which the page marks as analysis: what makes the move work, and what has to be true of a product for it to. Write it when a tactic has none. Otherwise change only what goes against the source or a case, and any number or fact about a product that the sources do not give. It replaces the whole of it, so send `mechanism` and every one of the `assumptions`; null clears it.

### patch.set_analysis.mechanism

The chain of cause and effect, link by link, in two to four sentences: what you do, who reacts and why, and how that moves the number. Omit when `why_it_works` already tells it in the source's own words.

### patch.set_analysis.assumptions

Three to six conditions a reader can check against their own product. Ask of each link in that chain what has to be true for it to hold, such as `The companies that bid for your buyers cut their budgets in those weeks.` Where it turns around for some kind of product, say so in that line. On a playbook with `options`, each line says which option it speaks for.

### patch.set_flow

Optional replacement funnel or loop steps, or null to remove.

### patch.set_flow[].label

Short step name.

### patch.set_flow[].sub

Optional brief subtitle.

### patch.set_options

Corrected list of options, on a playbook about one choice, or null to remove them along with every case's `option`.

### patch.set_options[].id

Short key that cases name in `option`. Keep the ids the draft has.

### patch.set_options[].label

The option in a few words, as readers see it.

### patch.set_proof

Replacement list of proof rows (cannot combine with `update_proof`).

### patch.set_proof[].subject

Site, product, or study.

### patch.set_proof[].product

What the product is, in a few words the source supports, such as `ski tracking app, subscription`. Add it when the draft leaves it out and the source says.

### patch.set_proof[].outcome

Proof outcome.

### patch.set_proof[].option

Only on a playbook with `options`: the `id` of the one this case went with, which is the one that came out ahead where it compared them and otherwise the one it used or tried. Leave it out when it compared them and none did better, or when it is about none of them, such as a platform's rule.

### patch.set_proof[].metric

Short result of this tactic. Without one, leave it out; never write `Not measured`.

### patch.set_proof[].takeaway

Standalone factual summary.

### patch.set_proof[].site

Website the case is about, such as example.com. Leave it out when the source names none.

### patch.set_proof[].when

If event date differs from source `published_at`.

### patch.set_proof[].caveat

One concrete fact that changes how a reader would use the tactic, such as another change the same week; `null` when there is none. Never a remark that the evidence is thin.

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

Changes to single cases, matched by `index`; send only the fields that change, and null to clear an optional one. Prefer it over `set_proof` for a fix; `quotes` replaces the quotes of that case only. Same fields as `patch.set_proof`.

### patch.update_proof[].index

Position of the case in `proof`, counting from 0.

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

Verbatim original-language quotes backing table figures. Same fields as `patch.set_proof[].quotes`.

### patch.set_prerequisites

Optional replacement `prerequisites` string for `how_to`, or null to clear.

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

Changes to single steps, matched by `id`; send only the fields that change, and null to clear an optional one. Prefer it over `set_steps` for a fix. Same fields as `patch.set_steps`.

### patch.append_sources

New source records to append using unused ref ids (R2, R3, ...).

### patch.append_sources[].ref

Unique unused citation id.

### patch.append_sources[].title

Source title, copied from the page. Leave it out when there is none.

### patch.append_sources[].author

Author or handle.

### patch.append_sources[].publisher

Publisher or platform.

### patch.append_sources[].url

http(s) URL, or null.

### patch.append_sources[].locator

Non-URL location.

### patch.append_sources[].origin

What kind of evidence this is: `official_doc`, `controlled_test`, `first_party_internal`, `observed_external`, `author_claim`, or `synthesis`.

### patch.append_sources[].published_at

YYYY-MM-DD, YYYY-MM, or null (with `date_note`).

### patch.append_sources[].date_note

Timing note when undated/month-only.

### patch.append_sources[].verified_at

YYYY-MM-DD read date.

### patch.append_sources[].note

Optional AI-facing provenance note (never shown on the page).

### patch.update_sources

Corrections to existing sources, matched by `ref`; send only the fields that change, and null to clear an optional one. Same fields as `patch.append_sources`.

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

### patch.set_conflicts

Replacement list of conflict entries (or empty array once settled).

### patch.set_conflicts[].side_a

Position A.

### patch.set_conflicts[].side_b

Position B.

### patch.set_conflicts[].side_a_quotes

Quotes for `side_a`. Same fields as `patch.set_proof[].quotes`.

### patch.set_conflicts[].side_b_quotes

Quotes for `side_b`. Same fields as `patch.set_proof[].quotes`.

### patch.set_conflicts[].open_question

Specific question or test needed to settle the conflict.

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

Optional replacement list of 1 to 3 lowercase underscore tag slugs (0 to 3 on an `idea` or `has_cases`).
