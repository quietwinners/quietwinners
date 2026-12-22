# save_my_playbook

## Title

Save a private playbook or personal notes

## Description

Create a private Quiet Winners playbook or attach `my_notes` to a private or official playbook. Spends no credits; never hard-deletes. To edit, fork, roll back, or archive, call `update_my_playbook`. Ask the user once before saving: list what you would save in plain words, one line each, in the user's language, without field names, types, tags, evidence levels, or ids; save on approval. Non-draft creates return `pending_verification` with `private_playbook_id` and no `url`: run `verify_my_playbook` (reviewer subagent if available), then reply in the user's language linking each `url` on its title, not the process or body; if the user asks, say plainly that finished playbooks are checked against their original source, while early ideas saved as drafts are not. Drafts and `note` saves return `url` directly. Never call from scheduled runs.

Pick `entry_kind` first: `tactic` when the reader carries something out, `claim_check` when they stop believing or measuring something. Keep the body general and shareable; put user product details, project examples, `first_test`, and `runs` inside `my_notes`.

Write directly in the user's language like a builder sharing notes with a peer:
- Draft every field natively, and write `title` freshly from the body (never translate titles).
- Ground `proof`, `comparison_table`, `why_it_works`, and `conflicts` with verbatim `quotes` whose `ref` points to the exact source page containing each quote.
- Active `tactic` needs quoted `proof` or `my_notes.runs`; `why_it_works`, `skip_if`, and `examples` are optional. Active `L4` or `L5` `claim_check` needs >= 2 sources.

Saves check fields, secrets, quotes, tags, and repeated titles (`PLAYBOOK_VALIDATION_FAILED`, `PLAYBOOK_DUPLICATE_DETECTED`). Multiple tactics from one URL return `same_source_playbooks`. Use `create` with `title`, `summary`, `content`, and optional `my_notes`; or `note` with `playbook_id` / `private_playbook_id` and `my_notes`.

## Local description

Create a private Quiet Winners playbook locally (`local_pb_<slug>`) or attach `my_notes` stored alongside it. Spends no credits; never hard-deletes. To edit, fork, roll back, or archive, call `update_my_playbook`. Ask the user once before saving: list what you would save in plain words, one line each, in the user's language, without field names, types, tags, evidence levels, or ids; save on approval. Non-draft creates return `pending_verification` with `private_playbook_id` and no `url`: run `verify_my_playbook` (reviewer subagent if available), then reply in the user's language linking each `url` on its title, not the process or body; if the user asks, say plainly that finished playbooks are checked against their original source, while early ideas saved as drafts are not. Drafts and `note` saves return `url` directly. Never call from scheduled runs.

Pick `entry_kind` first: `tactic` when the reader carries something out, `claim_check` when they stop believing or measuring something. Keep the body general and shareable; put user product details, project examples, `first_test`, and `runs` inside `my_notes`.

Write directly in the user's language like a builder sharing notes with a peer:
- Draft every field natively, and write `title` freshly from the body (never translate titles).
- Ground `proof`, `comparison_table`, `why_it_works`, and `conflicts` with verbatim `quotes` whose `ref` points to the exact source page containing each quote.
- Active `tactic` needs quoted `proof` or `my_notes.runs`; `why_it_works`, `skip_if`, and `examples` are optional. Active `L4` or `L5` `claim_check` needs >= 2 sources.

Saves check fields, secrets, quotes, tags, and repeated titles (`PLAYBOOK_VALIDATION_FAILED`, `PLAYBOOK_DUPLICATE_DETECTED`). Multiple tactics from one URL return `same_source_playbooks`. Use `create` with `title`, `summary`, `content`, and optional `my_notes`; or `note` with `playbook_id` / `private_playbook_id` and `my_notes`.

## Parameters

### action

Operation: `create` (new private playbook, with optional `my_notes`) or `note` (attach or update `my_notes` on an existing private or official playbook without changing its body). Defaults to `note` when `playbook_id` or `private_playbook_id` is passed without `content`, otherwise `create`.

### playbook_id

Target private or official playbook identifier when `action` is `note`. If an active private fork exists for an official playbook, notes attach to the fork and `redirected_from_playbook_id` records the official id.

### private_playbook_id

Target private playbook identifier when `action` is `note` (`local_pb_<slug>` locally or a hosted UUID). Omit for `create`.

### storage

Target storage (`hosted` or `local`) for `create` or `note`. Cloud servers store `hosted`; self-hosted servers store `local` and reject `hosted`.

### title

Display title naming one reusable mechanism (or targeted truth on `claim_check`), drafted freshly from the body. Write it in the language the user is using in this chat. Required for `create`.

### custom_tags

Optional list of up to 20 personal custom tags for organizing your own private playbooks.

### summary

Overall approach and observed result in plain prose. Credit only effects the source credits; on a `claim_check`, state what is true or what to do instead. Write it in the language the user is using in this chat. Required for `create`.

### applies_to

Optional geographic or language scope (`markets` and `languages`).

### applies_to.markets

Optional list of two-letter ISO country codes (such as US or GB).

### applies_to.languages

Optional list of BCP 47 language tags (such as en or zh-Hans).

### content

General, shareable playbook body (never put the user's private product details here; put those in `my_notes`). Write it in the language the user is using in this chat. Required for `create`.

### content.entry_kind

Entry type: `tactic` (reusable action a builder can run) or `claim_check` (market or platform belief that needs checking, with no conditions or steps).

### content.knowledge_status

Maturity status: `draft` (quick capture or uncorroborated claim), `active` (ready to use), `contested` (requires `conflicts`), or `superseded` (requires `superseded`).

### content.evidence_level

Strength of the core conclusion: `L1` (official spec), `L2` (controlled study), `L3` (observed or first-party data), `L4` (author claim or post), or `L5` (synthesis).

### content.tags

Ordered list of 1 to 3 catalog tag slugs (0 to 3 on private drafts; first is primary). Call `search_playbooks` with `mode` `catalog` first instead of guessing slugs.

### content.conditions

What running this tactic takes: `budget`, `cadence`, `team_size`, and `time_to_results`. Set null when unknown. Not allowed on a `claim_check`.

### content.conditions.budget

Extra cash needed beyond existing subscriptions: `zero_budget`, `low_budget` (up to 1,000 USD), or `high_budget` (over 1,000 USD).

### content.conditions.cadence

Ongoing frequency once set up: `one_off`, `monthly`, `weekly`, or `daily`.

### content.conditions.team_size

People needed on your side: `solo` (1), `small_team` (2 to 5), or `large_team` (6 or more).

### content.conditions.time_to_results

Time until meaningful results appear: `short_term` (under 2 weeks), `mid_term` (2 weeks to 3 months), or `long_term` (over 3 months).

### content.at_a_glance

Who the playbook fits. Active entries require `best_for`; `skip_if` is optional on `tactic` and omitted on `claim_check`.

### content.at_a_glance.best_for

Short phrase naming the product or team it fits best (or who tends to hold the belief on a `claim_check`).

### content.at_a_glance.skip_if

Optional short phrase naming who should skip this tactic.

### content.why_it_works

Only the reason the source itself gives. Omit when the source does not explain why. Requires `why_it_works_quotes` on active entries.

### content.why_it_works_quotes

Required on active entries whenever `why_it_works` is present.

### content.why_it_works_quotes[].ref

Source citation id in `content.sources` (such as R1).

### content.why_it_works_quotes[].text

One continuous passage copied exactly from the source, in its original language, no longer than it takes to prove the point. No "..." joins; one list item per quote.

### content.why_it_works_quotes[].from_image

Set true when the quote was transcribed from an image or chart rather than page text.

### content.flow

Only when the source lays out a real multi-stage funnel or loop.

### content.flow[].label

Short step name, a few words.

### content.flow[].sub

Optional brief subtitle.

### content.proof

Real-world sites, cases, or studies observed. Each row should stand alone and carry verbatim `quotes` from `sources`. Active `tactic` needs at least one quoted `proof` row unless `my_notes.runs` supplies own-run evidence.

### content.proof[].subject

Observed site, product, or study name.

### content.proof[].outcome

`positive`, `mixed`, `cautionary`, or `reference` (live example without reported results).

### content.proof[].metric

Optional short metric specific to this tactic, never overall unrelated site traffic.

### content.proof[].takeaway

Standalone factual summary of who they are, what they did, and observed before/after numbers. With three or more pairs of numbers, give only the headline pair here and put the rest in `comparison_table`.

### content.proof[].host

Optional normalized website hostname for display.

### content.proof[].when

Only when the event date differs from the source's `published_at`.

### content.proof[].caveat

Optional. One or two short sentences with the fact that most changes how far readers can trust this result, never an inventory of what the source left out.

### content.proof[].quotes

Verbatim original-language quotes from `sources` supporting this proof row.

### content.proof[].quotes[].ref

Source citation id in `content.sources` (such as R1).

### content.proof[].quotes[].text

One continuous passage copied exactly from the source, in its original language, no longer than it takes to prove the point. No "..." joins; one list item per quote.

### content.proof[].quotes[].from_image

Set true when transcribed from an image or chart rather than page text.

### content.proof[].verified_at

Optional YYYY-MM-DD date when this observation was checked.

### content.proof[].data_sources

Optional Quiet Winners data sources backing the metric (`live_traffic_lookup`, `graph_traffic`, `leaderboard`, `site_research`, `official_report`, `site_diffs`, or `public_playbook_stats`).

### content.comparison_table

Optional table for benchmarks, tiers, or trade-offs from sources. A phone fits about 4 columns; leave out rows that do not help the reader decide. Use it whenever one case, main or supporting, holds three or more pairs of numbers (before and after, version A and B, a site and its industry average; prices and terms count) or compares three or more options on two or more metrics; `summary` and `proof` then name only the headline pair. Skip it for one or two pairs, or for lifts with no baseline.

### content.comparison_table.caption

Optional short heading for the table.

### content.comparison_table.columns

Column header labels, at least 2.

### content.comparison_table.rows

At least 2 rows, each with one cell per column.

### content.comparison_table.rows[].cells

Ordered cell values matching `columns`.

### content.comparison_table.quotes

Verbatim original-language quotes from `sources` backing figures in the table.

### content.comparison_table.quotes[].ref

Source citation id in `content.sources`.

### content.comparison_table.quotes[].text

One continuous passage copied exactly from the source, in its original language, no longer than it takes to prove the point. No "..." joins; one list item per quote.

### content.comparison_table.quotes[].from_image

Set true when transcribed from an image or chart.

### content.how_to

Execution instructions (`prerequisites` and ordered `steps`). Not allowed on a `claim_check`.

### content.how_to.prerequisites

Optional tools, accounts, or permissions needed before step 1.

### content.how_to.steps

Ordered execution steps. Server assigns stable step ids (`id`, such as s1, s2) so `my_notes.step_notes` can attach cleanly.

### content.how_to.steps[].id

Optional stable step identifier (server assigns s1, s2, ... when omitted).

### content.how_to.steps[].title

Clear action-oriented title for this step.

### content.how_to.steps[].detail

Optional implementation detail; omit when the title already says enough.

### content.how_to.steps[].caution

Only a trap the source names or a mistake that causes real loss. Numbers must come from a platform rule or a proof quote.

### content.how_to.steps[].examples

Required when the step asks the reader to write copy, lay out a page, or paste code: one short example with a made-up product. Omit it for any other step. Examples tailored to the user's own product go in `my_notes.step_notes`.

### content.how_to.steps[].examples[].kind

Example format: `compare` (requires `bad` and `good`) or `snippet` (requires `text`).

### content.how_to.steps[].examples[].label

Short heading naming what the example shows.

### content.how_to.steps[].examples[].bad

Common-mistake version (for `compare`).

### content.how_to.steps[].examples[].good

Better version (for `compare`).

### content.how_to.steps[].examples[].text

Template, script, or wording to copy (for `snippet`).

### content.how_to.steps[].examples[].style

Optional rendering style for `snippet`: `prose` or `code`.

### content.sources

Source records for the exact pages where each quoted sentence appears. Every `ref` cited in `quotes` must point to the page that actually contains that quote (never attribute a quote taken from a retelling to a different site's URL).

### content.sources[].ref

Unique citation identifier (R1, R2, R3, ...).

### content.sources[].title

Original title of the article, post, doc, or note.

### content.sources[].author

Author or handle (auto-filled for private first-party or synthesis notes when omitted).

### content.sources[].publisher

Publisher or platform name (auto-filled for private first-party or synthesis notes when omitted).

### content.sources[].url

Public http(s) URL, or null when offline or internal (requires `locator`).

### content.sources[].locator

Human-readable location for a non-URL source.

### content.sources[].evidence_level

Evidence grade (`L1` through `L5`) of this source.

### content.sources[].origin

Origin: `official_doc`, `controlled_test`, `first_party_internal`, `observed_external`, `author_claim`, or `synthesis`.

### content.sources[].published_at

Publication date in YYYY-MM-DD or YYYY-MM format, or null when undated (requires `date_note`).

### content.sources[].date_note

Timing explanation when `published_at` is null or month-only.

### content.sources[].verified_at

Exact YYYY-MM-DD date when this source was read.

### content.sources[].note

Optional AI-facing provenance note (never shown on the page), such as commercial interest, login wall, or which original a retelling summarizes. Put facts that affect how readers weigh a result in `proof[].caveat`.

### content.claim_verdict

Required on an active `claim_check` and disallowed on a `tactic`.

### content.claim_verdict.statement

The belief as people commonly state it.

### content.claim_verdict.verdict

`supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### content.claim_verdict.reasoning

What is actually true and why the belief holds or fails.

### content.claim_verdict.exceptions

Only exceptions the source states.

### content.conflicts

Required when `knowledge_status` is `contested`.

### content.conflicts[].side_a

First conflicting observation or source position.

### content.conflicts[].side_b

Opposing observation or source position.

### content.conflicts[].side_a_quotes

Verbatim source quotes supporting `side_a`.

### content.conflicts[].side_a_quotes[].ref

Source citation id in `content.sources`.

### content.conflicts[].side_a_quotes[].text

One continuous passage copied exactly from the source, in its original language, no longer than it takes to prove the point. No "..." joins; one list item per quote.

### content.conflicts[].side_a_quotes[].from_image

Set true when transcribed from an image or chart.

### content.conflicts[].side_b_quotes

Verbatim source quotes supporting `side_b`.

### content.conflicts[].side_b_quotes[].ref

Source citation id in `content.sources`.

### content.conflicts[].side_b_quotes[].text

One continuous passage copied exactly from the source, in its original language, no longer than it takes to prove the point. No "..." joins; one list item per quote.

### content.conflicts[].side_b_quotes[].from_image

Set true when transcribed from an image or chart.

### content.conflicts[].open_question

Specific question or test needed to settle the conflict.

### content.superseded

Required when `knowledge_status` is `superseded`.

### content.superseded.at

YYYY-MM-DD date when retired.

### content.superseded.by

Optional replacement playbook id, or null.

### content.superseded.reason

Why the playbook was retired or replaced.

### content.upstream

Private copies only: official playbook id and version this copy builds on.

### content.upstream.playbook_id

Official playbook identifier.

### content.upstream.version

Official version number.

### content.official_relations

Private playbooks only: explicit judgments (`replaces`, `disproves`, or `duplicates`) against official playbooks.

### content.official_relations[].playbook_id

Official playbook identifier.

### content.official_relations[].version

Official version reviewed.

### content.official_relations[].relation

`replaces`, `disproves`, or `duplicates`.

### content.official_relations[].reason

Evidence-backed explanation.

### content.related

Optional links to related official or private playbooks (`id` and `why`).

### content.related[].id

Related playbook id.

### content.related[].why

How the linked playbook relates to this one.

### content.history

Optional chronological evolution log (`at`, `action`, `summary`); auto-filled on private creates.

### content.history[].at

YYYY-MM-DD date of the event.

### content.history[].action

`NEW`, `REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`.

### content.history[].summary

Brief summary of the change.

### content.notes

User's raw idea on a quick `draft`. Never put process remarks or missing-data placeholders here.

### my_notes

Personal and project-specific layer stored separately from the general playbook body so your private product info never leaks into the body. Attach during `create` or via `action` `note`.

### my_notes.project_id

Optional project id from `get_my_projects` (or a deleted project's id to edit or clear its notes), or null for general notes. On hosted storage, non-empty notes with an existing `project_id` attach the playbook (or active fork) as `considering` if unlinked, keeping any existing status (clearing never attaches). Never auto-create missing projects: save with null and ask; once created, save again with the new id and clear only the entries you just wrote under null, leaving earlier notes intact.

### my_notes.step_notes

Optional personal notes or project-specific examples merged per `step_id`. One note per step and one playbook-level note (`step_id` null); writing `note` or `examples` replaces that field on the same step, so include existing text you want to keep. Unmentioned steps and omitted fields inside a step stay intact; pass `null` on a field to clear only that field, `null` on both to remove the step entry, or `[]` to clear all step notes. On create, steps without an id are numbered s1, s2, ... in order, so use those.

### my_notes.step_notes[].step_id

Step `id` to attach to (such as s1), or null for the single playbook-level note. On create, steps without an id are numbered s1, s2, ... in order, so use those.

### my_notes.step_notes[].note

Optional personal note tailored to your product or workflow (replaces this step's `note`; omit to keep existing `note`, pass `null` or empty to clear `note`).

### my_notes.step_notes[].examples

Optional project-specific `snippet` or `compare` examples for this step (replaces this step's `examples`; omit to keep existing `examples`, pass `null` or `[]` to clear `examples`).

### my_notes.step_notes[].examples[].kind

Example format: `compare` or `snippet`.

### my_notes.step_notes[].examples[].label

Short heading for the example.

### my_notes.step_notes[].examples[].bad

Common-mistake version (for `compare`).

### my_notes.step_notes[].examples[].good

Better version (for `compare`).

### my_notes.step_notes[].examples[].text

Copy-ready text or code (for `snippet`).

### my_notes.step_notes[].examples[].style

Optional style for `snippet`: `prose` or `code`.

### my_notes.first_test

Optional small trial tailored to the user's product (`experiment`, optional `pass_signal`, and `kill_criteria`), or null to clear it.

### my_notes.first_test.experiment

Single small piece to try first on your product.

### my_notes.first_test.pass_signal

Optional observable result that justifies scaling up.

### my_notes.first_test.kill_criteria

Time, spend, or metric line at which to stop.

### my_notes.runs

Full replacement list of your own execution run logs on this playbook (cannot combine with `append_runs`).

### my_notes.runs[].date

YYYY-MM-DD date of the run.

### my_notes.runs[].outcome

Run outcome: `positive`, `mixed`, or `negative`.

### my_notes.runs[].summary

Concise factual note of what you tried and what happened.

### my_notes.runs[].source_note

Optional note pointing to internal analytics, ticket, or context for this run.

### my_notes.append_runs

Additional first-party run logs to append to existing `runs` (cannot combine with `runs`).

### my_notes.append_runs[].date

YYYY-MM-DD date of the run.

### my_notes.append_runs[].outcome

Run outcome: `positive`, `mixed`, or `negative`.

### my_notes.append_runs[].summary

Concise factual note of what you tried and what happened.

### my_notes.append_runs[].source_note

Optional note pointing to internal analytics, ticket, or context for this run.

### allow_duplicate

Set true during `create` only after `PLAYBOOK_DUPLICATE_DETECTED`, once you read the playbook with the same title and it is a distinct tactic. Defaults to false.

### validate_only

Set true to run every check without writing. Defaults to false.

### import_key

Optional stable key (such as `local_pb_<slug>`) for idempotent local-to-hosted import.

## Local parameters

### content.official_relations

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### content.upstream

Not used on a self-hosted server: official bases live in the Quiet Winners cloud version.

### content.tags

Ordered list of 1 to 3 lowercase underscore tag slugs (0 to 3 on drafts; first is primary). Reuse tags from `get_my_playbooks` where they fit.

### content.proof[].data_sources

Optional Quiet Winners data sources (`site_research` or `site_diffs` on a self-hosted server).

### content.related

Optional links to your other local playbooks (`id` and `why`).

### playbook_id

Target local playbook id (`local_pb_<slug>`) when `action` is `note`.

### private_playbook_id

Target local playbook id (`local_pb_<slug>`) when `action` is `note`. Omit for `create`.

### import_key

Not used on a self-hosted server.
