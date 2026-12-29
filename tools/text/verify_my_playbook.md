# verify_my_playbook

## Title

Verify a private playbook against its original sources

## Description

Check a saved private Quiet Winners playbook against its original source pages. A `proven` playbook gets its shareable `url` only here. Spends no credits. `action` says what to do, in this order:
- `inspect` with `private_playbook_id`, or `private_playbook_ids` for all entries of one article: fetches every public source and looks up each quote word for word on the page it cites. `reviews` has, for each, the draft, a `review_token`, page overviews with matched excerpts, and the quotes that did not match with the closest passage on the page. The 9 review questions, short project briefs, and a `submit_template` to fill in come once. While it answers `fetching`, call it again right away.
- `read_source` with `private_playbook_id`, `source_ref` and `page` (about 30,000 characters each) or `query`: reads a source page by page, or finds words in it. Do this for official platform, store, or card rules before answering `q5`, and for any source flagged `possible_unreadable_page`. Of a very long source the server reads only the beginning: `detail` says how much that was.
- `submit` with `private_playbook_id`, its `review_token` and the answers to all 9 questions (`checks`). Also takes `accept_closest` (unmatched quotes to replace with that passage), `unreadable_sources` (only pages with no match that you confirmed cannot be read), and fixes in place (`title`, `summary`, `applies_to`, `patch`, `my_notes`), which leave `base_version`, `version_label`, and `content.history` as they are.

Once every quote on a readable page matches word for word, the playbook is marked verified and its `url` comes back. If the playbook changed after `inspect`, `submit` fails with `PRIVATE_PLAYBOOK_VERSION_CONFLICT`: call `inspect` again.

## Local description

Check a saved private Quiet Winners playbook (`local_pb_<slug>`) on this self-hosted server against its original source pages. A `proven` playbook gets its viewer `url` only here. Spends no credits. `action` says what to do, in this order:
- `inspect` with `private_playbook_id`, or `private_playbook_ids` for all entries of one article: fetches every public source and looks up each quote word for word on the page it cites. `reviews` has, for each, the draft, a `review_token`, page overviews with matched excerpts, and the quotes that did not match with the closest passage on the page. The 9 review questions, short briefs of local projects, and a `submit_template` to fill in come once. While it answers `fetching`, call it again right away.
- `read_source` with `private_playbook_id`, `source_ref` and `page` (about 30,000 characters each) or `query`: reads a source page by page, or finds words in it. Do this for official platform, store, or card rules before answering `q5`, and for any source flagged `possible_unreadable_page`. Of a very long source the server reads only the beginning: `detail` says how much that was.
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

1-based page number for `action` `read_source`, up to the `total_pages` of that source (each page holds up to about 30,000 characters of sequential source text). Defaults to 1.

### query

Optional plain-text search phrase for `action` `read_source` to return matching paragraphs from what the server read of that source.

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

Verbatim source quotes backing a `fixed` verdict, inside the check they back, next to its `note` (required for `q1` through `q5` when `verdict` is `fixed` and at least one source page was fetched). The server checks every non-image quote verbatim against its cited source page.

### checks[].source_evidence[].ref

Source citation id in `content.sources` (such as R1).

### checks[].source_evidence[].text

Exact continuous passage copied from the cited source page in its original language. The sentence that shows the fix is right is enough.

### checks[].source_evidence[].from_image

Set true for words your task gives from a part of that page the server cannot read: an image or a chart, or a part that only shows up with scripts, such as a footnote that opens on a click.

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

The status the evidence bears out, higher or lower than the one saved. On a `tactic`, ask which number in the entry this move itself brought about. With one (a controlled test, published before-and-after numbers) it is `proven`, with none but a real site that does it `has_cases`, with neither `idea`. A `claim_check` is `proven` when a test or an official rule settles the belief.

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

Replacement `at_a_glance` object, or null to clear: which products the playbook suits and which it does not. On a tactic that is a judgment. It replaces both fields, so send `best_for` along with `skip_if`.

### patch.set_at_a_glance.best_for

One sentence naming the products and the situation it suits.

### patch.set_at_a_glance.skip_if

Only when there are products it does nothing for or works against: which they are, and what happens there. Null or left out clears it.

### patch.set_basis

The sentence readers see next to the status, on where the evidence comes from: who tried it, on what product, how it was measured and in which year, such as `Example Ski, a ski tracking app, ran a controlled test in 2021.`; or who does it, or who suggested it; with three or more cases, what they come to as a whole. Write it when the draft has none, and again when a fix changes what it tells. Nothing on how good the evidence is.

### patch.set_why_it_works

Replacement list of source-backed reasons (`[]` with `set_why_it_works_quotes` null to clear).

### patch.set_why_it_works_quotes

Replacement list of verbatim quotes backing `why_it_works`, or null to clear when `why_it_works` is empty. Same fields as `patch.set_proof[].quotes`.

### patch.set_flow

Optional replacement funnel or loop steps, or null to remove.

### patch.set_flow[].label

Short step name.

### patch.set_flow[].sub

Optional brief subtitle.

### patch.set_proof

Replacement list of proof rows (cannot combine with `update_proof`). To take a case out, such as an official rule listed on a `tactic`, send the others unchanged, or `[]`.

### patch.set_proof[].subject

The name alone, such as `Example Ski`: what it is goes in `product`, and the rest in `takeaway`. For a report, a survey, or a platform's own numbers, whoever published it: `Example Billing`, not `Example Billing app report`.

### patch.set_proof[].product

What the product is, in a few words the source supports, such as `ski tracking app, subscription`, or `billing service for subscription apps` for whoever published a report. Add it when the draft leaves it out and the source says.

### patch.set_proof[].outcome

Proof outcome.

### patch.set_proof[].metric

Short result of this tactic. Without one, leave it out; never write `Not measured`.

### patch.set_proof[].takeaway

Standalone factual summary.

### patch.set_proof[].site

The website of exactly what `subject` names (a product, a company or a platform), for the logo next to the name. Add one that is missing when the source gives the address (in the text, as the link on the name, or by being their own page) or your task does; otherwise leave it out. An app that has none goes without (`null`), even when the company that makes it has one. Right: example-ski.com, from `[Example Ski](https://example-ski.com)`. Wrong: example-focus.com, guessed from the name `Example Focus`, or example-studio.com for `Example Puzzle`, a game that studio makes.

### patch.set_proof[].when

When it happened, as the source tells it: `2021`, `2021-02`, or `2021-2022` when it ran across years. For a report, the time its numbers cover. Left out when the source does not say: the day the article came out is no stand-in.

### patch.set_proof[].caveat

One concrete fact that changes how a reader would use the tactic, such as another change the same week; `null` when there is none. Never a remark that the evidence is thin.

### patch.set_proof[].quotes

Source quotes.

### patch.set_proof[].quotes[].ref

Source ref.

### patch.set_proof[].quotes[].text

Exact continuous quote in source language (max 500 chars).

### patch.set_proof[].quotes[].from_image

True for words readers see on the page but the page text lacks: in an image or a chart, or in a part that only shows up with scripts, such as a footnote that opens on a click. Right: on a quote that is not in the page text, when your task gives those words as part of that page; do not take it out. Wrong: on a sentence the page has in slightly other words (use `accept_closest`), or on one neither the page nor your task has.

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

What nobody can start without, or null to clear. Written as a state, not a task: `Steady traffic from search every month`, not `Do SEO first`.

### patch.set_steps

Replacement ordered list of execution steps (keep each unchanged step's existing `id`).

### patch.set_steps[].id

Current step `id` (such as s1) to preserve note attachments, or omit for a new step.

### patch.set_steps[].title

Step title.

### patch.set_steps[].detail

Optional detail.

### patch.set_steps[].caution

Only an official rule this step has to follow, linked to its source as in `[the store's rules](R2)`, a source-named trap, or a costly mistake; numbers from platform rules or proof quotes.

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

Required: who signed the page or, when nobody did, as on a help page, a rule or a company report, the organization behind it, such as `Example Store`.

### patch.append_sources[].publisher

Required: publisher or platform. It may be the same as `author`.

### patch.append_sources[].url

http(s) URL, or null (with `locator`).

### patch.append_sources[].locator

Non-URL location.

### patch.append_sources[].origin

What kind of evidence this is: `official_doc` (a platform's own rules or docs), `controlled_test` (the page reports a test against a control group), `first_party_internal` (the user's own unpublished data, such as their analytics), `observed_external` (seen live or measured from outside), `author_claim` (what an author says), or `synthesis` (deduced from several sources). What stands on a public page is never `first_party_internal`. Right: `author_claim` for a founder's post on the numbers of their own app, or `controlled_test` when the post reports one. Wrong: `first_party_internal` for that post, since the numbers are the founder's, not the user's.

### patch.append_sources[].published_at

YYYY-MM-DD. When the page gives less, YYYY-MM or null, either one with a `date_note`.

### patch.append_sources[].date_note

Required unless `published_at` is a full date: what the page says about its date, such as `Dated September 2026, no day given` or `Undated help page, read in December 2026`.

### patch.append_sources[].verified_at

Required: YYYY-MM-DD read date.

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

### patch.set_objections

Replacement list of who argues against the playbook, or null to clear.

### patch.set_objections[].by

Who says it.

### patch.set_objections[].says

What they say against it and why.

### patch.set_objections[].quotes

Their own words. Same fields as `patch.set_proof[].quotes`.

### patch.append_related

What a playbook this one already links to is to it, when both come from the article you are reading. Also a new `why` where readers could not follow the one they see or, on an English playbook, where it has an em dash. Give the linked `id`; the other links stay as they are. Add no new links: an `id` this one does not link to is sent back.

### patch.append_related[].id

The linked playbook, as in `content.related`.

### patch.append_related[].why

Readers see it under the title once the link has a `relation`: write it for them, never as a note such as `Sibling tactic from the same article`. On an `either_or`: which products should pick that one. On an `alternative`: how that way differs, and when it is the better pick. On the others: what the one needs from the other. It replaces the reason given before.

### patch.append_related[].relation

`either_or` (the other side of the same decision: a product can do only one of the two), `alternative` (another way to do the same job, and one product can do both), `prerequisite` (this one cannot be done, or does not work, without it: say what it needs from there in `patch.set_prerequisites`), or `next_step` (it starts from what this one brings about). That one came earlier is no reason for `prerequisite`. Left out, the link keeps the `relation` it has, if any.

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
