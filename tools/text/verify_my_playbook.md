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

### accept_closest

Optional list for `action` `submit`: the `path` of each unmatched quote or evidence whose `closest` passage is the one you meant and still supports the claim. The server copies the exact page text for you, so never type a mismatched quote again.

### unreadable_sources[].ref

Source citation id (such as R1) flagged `possible_unreadable_page` on `inspect`.

### unreadable_sources[].reason

Why the fetched text is not readable source content.

### unreadable_sources[].detail

What the fetched text actually contained, in a few words.

### checks

Required for `action` `submit`: exactly 9 review answers covering `q1` through `q9`, each once.

### checks[].question

Checklist question id.

### checks[].verdict

`ok` when no error was found for this question, or `fixed` when one was found and fixed in this submission.

### checks[].note

One short sentence on what you checked, or what you changed when `fixed`, plus any other finding that readers should not see.

### checks[].source_evidence

Verbatim passages from the cited pages, required on a `fixed` `q1` to `q5` when a source page was fetched; the sentence that shows the fix is right is enough. The server looks each one up word for word.

### title

Optional corrected display title applied in place during `submit` (no version bump). Write it in the playbook's language.

### summary

Optional corrected plain-prose summary applied in place during `submit` (no version bump).

### applies_to

Optional corrected geographic or language applicability (`markets` and `languages`) applied in place during `submit`.

### applies_to.markets

Two-letter ISO country codes, such as US or GB.

### applies_to.languages

BCP 47 language tags, such as en or zh-Hans.

### patch

Optional fixes to the text, applied in place during `submit`: for a small one use `update_proof`, `update_steps`, or `update_sources`, since keys such as `set_steps` replace the whole field. New links between playbooks and the official base are changed with `update_my_playbook`.

### patch.knowledge_status

The status the evidence bears out, higher or lower than the one saved. A `claim_check` is `proven` when a test or an official rule settles the belief; for a `tactic`, `q3` of the checklist says how to tell.

### patch.set_tags

Replacement catalog tag slugs: 1 to 3, the main one first (0 to 3 on an `idea` or `has_cases`).

### patch.set_conditions

Replacement `conditions`, or null to clear.

### patch.set_at_a_glance

Replaces both fields, so send `best_for` along with `skip_if`. Null clears it.

### patch.set_basis

The sentence readers see next to the status, on where the evidence comes from, such as `Example Ski, a ski tracking app, ran a controlled test in 2021.` Write it when the draft has none, and again when a fix changes what it tells.

### patch.set_why_it_works

Replacement list of source-backed reasons (`[]` with `set_why_it_works_quotes` null to clear).

### patch.set_why_it_works_quotes

Replacement list of verbatim quotes backing `why_it_works`, or null to clear when `why_it_works` is empty.

### patch.set_flow

Replacement funnel or loop, or null to remove.

### patch.set_proof

Replacement list of cases (not together with `update_proof`). To take one out, such as an official rule on a `tactic`, send the others unchanged, or `[]`.

### patch.update_proof

Changes to single cases, matched by `index` counting from 0: send only the fields that change, and null to clear an optional one. Prefer it over `set_proof` for a fix; `quotes` replaces the quotes of that case only.

### patch.set_comparison_table

Replacement comparison table, or null to remove.

### patch.set_prerequisites

What nobody can start without, told as a state and not as a task, or null to clear.

### patch.set_steps

Replacement list of steps. Keep each unchanged step's `id` to preserve its notes, and omit it for a new step.

### patch.update_steps

Changes to single steps, matched by `id`: send only the fields that change, and null to clear an optional one. Prefer it over `set_steps` for a fix.

### patch.append_sources

New sources under unused ref ids (R2, R3, ...); `author` (whoever signed the page or, when nobody did, the organization behind it) is required, `publisher` defaults to the domain of the page and `verified_at` (the YYYY-MM-DD day you read it) to today, and `title` only as the page has it. `published_at` needs a `date_note` on what the page says about its date, unless it is a full YYYY-MM-DD date.

### patch.update_sources

Corrections to existing sources, matched by `ref`: send only the fields that change, and null to clear an optional one.

### patch.set_claim_verdict

Replacement `claim_verdict`, or null to clear: the belief as people state it, what is actually true and why, and only exceptions the source states.

### patch.set_objections

Replacement list of objections, or null to clear.

### patch.append_related

Says what a playbook this one already links to is to it (a `relation` you leave out stays as it is), or gives a new `why`, which readers see under its title. Add no new links: an `id` this one does not link to is sent back.

### patch.set_notes

Optional replacement `notes` string, or null to clear.

### my_notes

Optional personal notes written during `submit` (for example moving user-product details out of the general body into `my_notes` for `q9`).

### my_notes.project_id

Matching `project_id` from the returned `projects` list, or null for general personal notes.

### my_notes.step_notes

Step-level or playbook-level product adaptations moved out of the general body (`step_id` or null).

### my_notes.first_test

Optional project-specific small trial, or null to clear.

### my_notes.runs

Full replacement list of the user's own runs (not together with `append_runs`).

### my_notes.append_runs

The user's own runs to add, each with its YYYY-MM-DD date and what they tried and what happened (not together with `runs`).

## Local parameters

### private_playbook_id

Local playbook id (`local_pb_<slug>`) returned by `save_my_playbook`, `update_my_playbook`, or `get_my_playbooks`.

### patch.set_tags

Replacement tag slugs: 1 to 3, lowercase with underscores (0 to 3 on an `idea` or `has_cases`).
