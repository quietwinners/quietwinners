# save_my_playbook

## Title

Save, evolve, fork, or archive a private playbook

## Description

Create, evolve, fork, roll back, or soft-archive a structured private Quiet Winners growth playbook. Spends no credits and never hard-deletes. Ask the user once before saving: list what you would save in plain words, one line each, without field names, types, tags, evidence levels, or ids. Their answer approves every entry it covers: save those right away, without showing them again or asking where to store them. Then give each saved playbook's `url` as a link on its title, and do not repeat its content. Never call this from scheduled or automated runs.

Pick the type first: `tactic` when the reader carries something out, `claim_check` when they only stop believing or measuring something. A `claim_check` has no conditions, steps, or test.

Write directly in the user's language as an experienced builder sharing notes with a peer:
- Draft every reader-facing field natively from the substance, and write each language's `title` freshly from that language's body (never translate another language's title).
- Match depth to complexity: brief when simple, thorough when complex, without cramped shorthand or padded filler (omit a step's `detail` when its `title` suffices).
- Keep facts honest and self-contained: actions belong in `content.how_to.steps`, each `proof` row stands alone with merged before/after and no internal versions, effects are credited only when the source credits them, and source doubts stay in `content.sources[].note`.
- Give every active `tactic` at least one concrete `snippet` or `compare` example (tailored via `get_my_projects` when fitting), put real traps in `caution`, cite facts with [R1] / [label](R2) / [Inference], and keep citation tags out of `title`, `summary`, `subject`, and `examples`.

Saves are checked (secrets, citations, tags, completeness, fields of the other type, duplicates) and return `PLAYBOOK_VALIDATION_FAILED` or `PLAYBOOK_DUPLICATE_DETECTED` with fix paths. `quality_report.warnings` lists citation or missing-condition issues.

Use `create` with `title`, `summary`, and `content`; `evolve` with `private_playbook_id`, `base_version`, a partial `patch`, and `change_type` (except for a `CHECK`); `fork` with `source_playbook_id` and `change_type`; `rollback` with `rollback_to_version`; or `archive` with `archived`.

## Local description

Create, evolve, fork, roll back, or soft-archive one of the user's own structured Quiet Winners growth playbooks on this self-hosted server, stored as a file in the local playbooks directory (ids of the form `local_pb_<slug>`). Spends no credits and never hard-deletes. Ask the user once before saving: list what you would save in plain words, one line each, without field names, types, tags, evidence levels, or ids. Their answer approves every entry it covers: save those right away, without showing them again or asking where to store them. Then give each saved playbook's `url` as a link on its title, and do not repeat its content. Never call this from scheduled or automated runs.

Pick the type first: `tactic` when the reader carries something out, `claim_check` when they only stop believing or measuring something. A `claim_check` has no conditions, steps, or test.

Write directly in the user's language as an experienced builder sharing notes with a peer:
- Draft every reader-facing field natively from the substance, and write each language's `title` freshly from that language's body (never translate another language's title).
- Match depth to complexity: brief when simple, thorough when complex, without cramped shorthand or padded filler (omit a step's `detail` when its `title` suffices).
- Keep facts honest and self-contained: actions belong in `content.how_to.steps`, each `proof` row stands alone with merged before/after and no internal versions, effects are credited only when the source credits them, and source doubts stay in `content.sources[].note`.
- Give every active `tactic` at least one concrete `snippet` or `compare` example (tailored via `get_my_projects` when fitting), put real traps in `caution`, cite facts with [R1] / [label](R2) / [Inference], and keep citation tags out of `title`, `summary`, `subject`, and `examples`.

Saves are checked (secrets, citations, tags, completeness, fields of the other type, duplicates) and return `PLAYBOOK_VALIDATION_FAILED` or `PLAYBOOK_DUPLICATE_DETECTED` with fix paths. `quality_report.warnings` lists citation or missing-condition issues.

Use `create` with `title`, `summary`, and `content`; `evolve` with `private_playbook_id`, `base_version`, a partial `patch`, and `change_type` (except for a `CHECK`); `fork` with `source_playbook_id` (another of the user's playbooks; forking official playbooks is part of the cloud version) and `change_type`; `rollback` with `rollback_to_version`; or `archive` with `archived`.

## Parameters

### action

Mutation to perform: `create`, `evolve`, `fork`, `rollback`, or `archive`. Omit only when unambiguous from the other parameters.

### private_playbook_id

Existing private playbook identifier from `get_my_playbooks` (`local_pb_<slug>` for local files or a hosted UUID). Omit for `create`; required for `evolve`, `rollback`, or `archive`. With `fork` in the hosted library, it names an entry to rebuild on the latest version of `source_playbook_id` while keeping its id: send the entry's own additions as `patch` or the whole rebuilt text as `content`. This is how merges and alignment keep the user's additions. Its earlier text stays in its revisions.

### source_playbook_id

Official playbook to fork when `action` is `fork` (for example pb_programmatic_seo or a slug). A fork is the user's own version of the latest official text, so it must carry their changes: `patch` (applied to the official text) or the whole rebuilt `content`, not both. The server records the official version it used in `content.upstream`. To use an official playbook as it is, read it with `get_playbook` or record it in a project with `save_my_project`; nothing needs saving here.

### storage

Target storage (`hosted` or `local`) when creating or forking a new private playbook. The cloud version stores playbooks as `hosted`; a self-hosted server stores them as `local` files and rejects `hosted`. Must match the ID prefix when `private_playbook_id` is supplied.

### base_version

Current `base_version` from `get_my_playbooks`. Required for `evolve`, `rollback`, `archive`, or a `fork` into an existing entry (`PRIVATE_PLAYBOOK_VERSION_CONFLICT` if stale); omit for `create` or a new `fork`.

### title

Display title, drafted freshly from the target-language body — never translate another language's title. Name one reusable mechanism (or targeted truth on `claim_check`) in calm handbook prose with intact domain terms. Required for `create`; optional override for `fork` or `evolve`.

### custom_tags

Optional list of up to 20 personal custom tag labels used only to organize and filter your own private playbooks (never shared with the public tag catalog).

### summary

Overall approach and observed result in plain prose without citation tags. Credit only effects the source credits; on a `claim_check`, say what to look at or do instead. Shown at the top of the page and in lists.

### applies_to

Optional geographic or language applicability metadata (`markets` and `languages`) used for filtering.

### applies_to.markets

Optional list of two-letter ISO country codes (such as US or GB).

### applies_to.languages

Optional list of BCP 47 language tags (such as en or zh-Hans).

### content

Structured playbook body. Both types use `tags`, `at_a_glance`, `proof`, and `sources`; a `tactic` adds `conditions`, `why_it_works`, `how_to`, and an optional `first_test`; a `claim_check` adds `claim_verdict`. Required for `create`; optional customization override for `fork`.

### content.entry_kind

Required entry type: `tactic` (one standalone move any builder can run on their own product) or `claim_check` (a belief held across a market or platform that needs correcting, never a single-product audit). Never invent steps for a `claim_check`; save a real procedure as its own `tactic` and link the two in `related`. When two candidates would give the reader the same advice, such as one belief told from two sides, save one entry. A saved entry keeps its type: to change it, create a new entry and archive the old one.

### content.knowledge_status

Maturity status: `draft` (quick capture, relaxed fields), `active` (full validation), `contested` (sources disagree about the tactic as you wrote it; requires `conflicts`), or `superseded` (requires `superseded` reason).

### content.evidence_level

Strength of the core conclusion: `L1` (official policy or spec), `L2` (controlled study), `L3` (first-party or observed external data), `L4` (author claim or post), or `L5` (synthesis or inference).

### content.tags

Ordered list of 1 to 3 catalog tag slugs (first is primary; 0 to 3 allowed on private drafts). Use a parent tag only when none of its children fits, and never pair the two. Call `search_playbooks` with `mode` `catalog` first to pick live official tags rather than guessing slugs.

### content.conditions

What running this tactic takes, as four fields: `budget`, `cadence`, `team_size`, and `time_to_results`. Pick one option for every field: follow the source when it says, otherwise judge by common practice for a small team that uses AI coding and writing tools. Set a field to null only when it cannot be judged at all. Not allowed on a `claim_check`.

### content.conditions.budget

Extra cash needed beyond existing hosting and tool subscriptions: `zero_budget` (none), `low_budget` (a first test costs up to 1,000 USD), or `high_budget` (more than 1,000 USD). Commissions paid after a sale do not count.

### content.conditions.cadence

How often the work comes back once it is set up: `one_off` (keeps working, with occasional tweaks or issue-triggered checks), `monthly` (a refresh every month or every few months), `weekly`, or `daily`.

### content.conditions.team_size

People needed on your own side to run it, not counting outside creators or affiliates: `solo` (1), `small_team` (2 to 5), or `large_team` (6 or more).

### content.conditions.time_to_results

Time until meaningful results show: `short_term` (within 2 weeks), `mid_term` (2 weeks to 3 months), or `long_term` (more than 3 months).

### content.at_a_glance

Who it is for. Single pages show only `best_for` and `time_to_results` up top, while `skip_if` and `conditions` still drive AI matching and list filters; put any failure trap from `skip_if` into that step's `caution`. An active `tactic` needs `best_for` and `skip_if`; a `claim_check` uses only `best_for`.

### content.at_a_glance.best_for

Short phrase naming the product or team it fits best. On a `claim_check`, who tends to make this mistake.

### content.at_a_glance.skip_if

Short phrase naming who should not use this tactic.

### content.at_a_glance.cost_note

Optional short note on the work or money it takes (for example one afternoon, or 20 USD a month). It continues the line of conditions, so start it in lowercase.

### content.why_it_works

Why users or the platform react this way, written so the reader can apply it to their own product (brief when obvious, fuller when subtle). Results of a named site go in `proof`. Not allowed on a `claim_check`.

### content.flow

Optional 2 to 6 step funnel or loop, only when the tactic has real stages and the diagram says more than `why_it_works` does.

### content.flow[].label

Short step name for this flow node (up to 80 characters).

### content.flow[].sub

Optional few words under the step name (up to 120 characters).

### content.proof

What happened on real sites or in studies, good or bad: sites that used this `tactic`, or the evidence of a `claim_check` (at least 1 there unless `comparison_table` holds the evidence). Make every row stand alone (who they are, what they did, before and after merged per site, no internal version numbers). Report what the site actually did, even where your steps differ, and only credit results the source credits. Put result rows before `reference` rows. Leave it empty when the sources name none, without saying so anywhere.

### content.proof[].subject

Site hostname, product name, or study label observed.

### content.proof[].outcome

`positive`, `mixed`, or `cautionary` for a reported result, or `reference` for a live example, rule, or page worth opening that reports no result. On a `claim_check`, `cautionary` speaks against the belief and `positive` for it.

### content.proof[].metric

Optional short result of this tactic (for example +38% activation). Never put a site's overall traffic here, and state only before-and-after numbers when the source did not credit this tactic for the change.

### content.proof[].takeaway

Standalone factual summary of who they are, what they did, and how numbers moved before and after. Avoid internal version numbers, merge before-and-after phases for one site into one row, and do not repeat `metric`.

### content.proof[].host

Optional website hostname, used for the logo beside the row. The name opens the source the row cites.

### content.proof[].verified_at

Optional YYYY-MM-DD date when this observation was verified.

### content.proof[].data_sources

Optional Quiet Winners data sources that back the figure in this row (`live_traffic_lookup`, `graph_traffic`, `leaderboard`, `site_research`, `official_report`, `site_diffs`, or `public_playbook_stats`).

### content.comparison_table

Optional 2 to 6 row by 2 to 4 column table, only for real benchmarks, pricing tiers, or trade-offs found in the sources: options to choose between on a `tactic`, or evidence on a `claim_check`. Numbers shown here are not repeated in `proof`.

### content.comparison_table.caption

Short heading for the table. On a `tactic` it is the section heading on the page.

### content.comparison_table.columns

2 to 4 column header labels for the comparison table.

### content.comparison_table.rows

2 to 6 data rows matching the column count in `columns`.

### content.comparison_table.rows[].cells

Ordered cell values matching `columns` one-to-one.

### content.first_test

Optional small trial to run before scaling up: `experiment`, optional `pass_signal`, and `kill_criteria`. Leave it out for compliance, architecture, or one-time setup where a trial makes no sense. Not allowed on a `claim_check`.

### content.first_test.experiment

Which single piece to try first in days or weeks. Do not re-list every step.

### content.first_test.pass_signal

Observable threshold that justifies scaling up. Tag a threshold you set yourself with [Inference]; pages hide the tag.

### content.first_test.kill_criteria

Time, spend, or metric line at which to stop. Tag a threshold you set yourself with [Inference]; pages hide the tag.

### content.how_to

What to do: optional `prerequisites`, ordered `steps`, and optional `checks`. Not allowed on a `claim_check`.

### content.how_to.prerequisites

Optional note naming the tools, accounts, or permissions needed before step 1. Do not repeat the audience from `best_for`.

### content.how_to.steps

Ordered execution steps — the only place actions unfold. Include at least one concrete example across an active tactic's steps (check `get_my_projects` first on private saves and tailor it to a fitting project when available). Merge a step that only measures results into `first_test`, or into the last step when there is no `first_test`.

### content.how_to.steps[].title

Clear action-oriented title for this step.

### content.how_to.steps[].detail

How to carry out the step, with HTML or code in backticks. Omit or leave empty when the step title already says everything needed, and never repeat the title. What a named site did goes in `proof`, and copy-ready material goes in `examples`.

### content.how_to.steps[].caution

Optional trap that breaks or backfires on this step and how to avoid it, including any risk from `skip_if` a builder must see while acting. Use it for a real failure, not a general disclaimer.

### content.how_to.steps[].examples

Copy-ready material for this step: a `snippet` to copy and adapt, or a `compare` that sets a common mistake beside the better version. Every active `tactic` needs at least one concrete example across its steps; check `get_my_projects` first and tailor it to a fitting project when available.

### content.how_to.steps[].examples[].kind

Example format: `compare` (requires `bad` and `good`) or `snippet` (requires `text`).

### content.how_to.steps[].examples[].label

Short heading naming what the example is.

### content.how_to.steps[].examples[].bad

Common-mistake version to contrast against (for `compare` examples).

### content.how_to.steps[].examples[].good

Better version of the same thing (for `compare` examples).

### content.how_to.steps[].examples[].text

Template, prompt, script, or wording to copy (for `snippet` examples).

### content.how_to.steps[].examples[].style

Optional rendering style for `snippet` examples: `code` for code, commands, and routes, or `prose` for wording and lists. Line breaks are kept in both.

### content.how_to.checks

Optional checks a coding assistant can run after the steps. Not shown on the page.

### content.how_to.checks[].what

Behavior, output, or invariant to verify before shipping.

### content.how_to.checks[].verify

Concrete command, observation, or pass criterion confirming the check passed.

### content.sources

Grounded source records, taken from the original page, not from a summary or retelling of it. The page lists each `title`, `author`, and date, so copy the real title (or the first line of a post that has none). Every [R#] cited must exist here and every source must be cited at least once; private drafts may omit sources, and private first-party or synthesis sources auto-fill omitted metadata defaults.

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

Verbatim excerpt (up to 400 characters) copied from the original page, in its exact original language without translation. Required on public playbooks for every outside source with a url.

### content.sources[].note

Optional doubts about this source: commercial interest, missing baseline, other channels running in the same period, conflicting accounts, or changes since publication. Kept for later edits and never shown on the page.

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

Required for an active `claim_check` and not allowed on a `tactic`: the belief, the verdict, what is true, and where the belief still applies.

### content.claim_verdict.statement

The belief in the words people use.

### content.claim_verdict.verdict

Evaluation verdict: `supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`. The page shows `statement` beside `reasoning` instead of this word.

### content.claim_verdict.reasoning

What is actually true and why the belief fails, shown beside the belief. Say more than the title does; the numbers behind it go in `proof`.

### content.claim_verdict.exceptions

Optional: where the belief or the metric is still useful.

### content.conflicts

Required when `knowledge_status` is `contested`; entries juxtaposing `side_a`, `side_b`, and `open_question`. If you rewrote the tactic to avoid the disputed part, leave this out and use `active`.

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

### content.upstream

Private copies only: the official playbook and version this copy is based on (`playbook_id` and `version`). The server fills it in on a fork; move it with `patch.set_upstream`. Public playbooks never carry it.

### content.upstream.playbook_id

Official playbook identifier the copy started from.

### content.upstream.version

Official version the copy started from or was last aligned to.

### content.official_relations

Private playbooks only: judgments about official playbooks, one per official playbook, each made against the official `version` you read. `replaces`: this entry replaces it. `disproves`: the evidence here shows it does not hold as a whole. Either makes that official playbook invalid for this user only. `duplicates`: this entry says what the official one says and adds nothing. A partial disagreement is not a relation: fork the official playbook and remove or contest the parts that do not hold. Public playbooks never carry it.

### content.official_relations[].playbook_id

Official playbook the judgment is about.

### content.official_relations[].version

Official version the judgment was made against (`latest_version` from `get_playbook`). When the official playbook changes later, the audit asks for a recheck.

### content.official_relations[].relation

`replaces`, `disproves`, or `duplicates`.

### content.official_relations[].reason

Why, with its evidence (3 to 1,000 characters). Cite this entry's sources as [R1].

### content.related

Optional links to related official or private playbooks (`id` and `why`), shown as cards on the page. For entries saved in one batch, save them first, then link them with `patch.append_related` and the returned ids.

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

The user's own raw idea on a quick `draft`, shown on the page until `why_it_works` or `claim_verdict` is written. Never put to-do items, missing-data notes, or remarks about your process here.

### evolution_action

Evolution classification when `action` is `evolve`: `REINFORCE`, `REFINE`, `CONFLICT`, `SUPERSEDE`, or `CHECK` (a check against official playbooks that changes no text and keeps the version label: it takes only `patch.mark_official_checked`, `patch.set_official_relations`, or `patch.set_upstream`). The other four change content and need `change_type`.

### change_type

How the change alters the meaning, which sets the version label (`version_label`): `wording` (same meaning) keeps it; `addition` (new evidence, examples, steps, or runs) raises the minor number, 2.1 to 2.2; `correction` (an earlier point no longer holds) and `scope` (who it fits changed) raise the major number, 2.1 to 3.0. Pick the largest change in the save. Required for an `evolve` other than `CHECK` and for a `fork` (a new copy starts at 1.0). Not used with `create`, `CHECK`, `archive`, or `rollback`, which set the label themselves.

### change_reason

Concise explanation (3 to 500 characters) of why the playbook is changing; appended to `content.history`. Required when `action` is `evolve` or `archive`, and when `fork` rebuilds a saved entry: archiving and restoring record their reason too, and a merge names the official playbook that now covers the entry. The user reads it on the page, so write it in their language and name playbooks by title, never by id.

### patch

Partial structured patch applied deterministically when `action` is `evolve`, either appending (for example `append_steps` or `append_proof`) or replacing individual blocks in place (for example `set_steps` or `set_why_it_works`) without overwriting `sources` or `history` (never pass both a replacement key and an append key for the same field). The writing rules of `content` apply to every patched field.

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

### patch.set_at_a_glance

Optional replacement `at_a_glance` object (`best_for`, `skip_if`, optional `cost_note`), or null to clear it.

### patch.set_at_a_glance.best_for

Replacement short phrase naming who it fits best.

### patch.set_at_a_glance.skip_if

Replacement short phrase naming who should not use it; omit it on a `claim_check`.

### patch.set_at_a_glance.cost_note

Optional replacement few words on the work or money it takes, or null to clear it.

### patch.append_why_it_works

Additional paragraph to append to `why_it_works`; prefer `set_why_it_works` so the section stays one short paragraph.

### patch.set_why_it_works

Replacement list of `why_it_works` paragraphs (cannot combine with `append_why_it_works`). Explain only the cause without repeating steps or `summary`.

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

`positive`, `mixed`, `cautionary`, or `reference` (a live example that reports no result).

### patch.append_proof[].metric

Optional result of this tactic in a few words, never overall site traffic.

### patch.append_proof[].takeaway

Standalone summary of who they are, what they did, and before-and-after numbers in 1 to 2 factual sentences, with no internal version numbers.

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

`positive`, `mixed`, `cautionary`, or `reference` (a live example that reports no result).

### patch.set_proof[].metric

Optional result of this tactic in a few words, never overall site traffic.

### patch.set_proof[].takeaway

Standalone summary of who they are, what they did, and before-and-after numbers in 1 to 2 factual sentences, with no internal version numbers.

### patch.set_proof[].host

Optional normalized website hostname to link to its site view.

### patch.set_proof[].verified_at

Optional YYYY-MM-DD date when this observation was verified.

### patch.set_proof[].data_sources

Optional Quiet Winners data sources used for verification.

### patch.set_comparison_table

Optional replacement 2 to 6 row comparison table object, or null to remove it.

### patch.set_comparison_table.caption

Short heading for the table.

### patch.set_comparison_table.columns

2 to 4 column header labels.

### patch.set_comparison_table.rows

2 to 6 comparison rows matching `columns`.

### patch.set_comparison_table.rows[].cells

Ordered cell values matching `columns`.

### patch.set_first_test

Partial or full replacement fields for `first_test` (`experiment`, `pass_signal`, `kill_criteria`), or null to remove `first_test`.

### patch.set_first_test.experiment

Updated single piece to try first in days or weeks, without re-listing every step.

### patch.set_first_test.pass_signal

Updated pass signal string.

### patch.set_first_test.kill_criteria

Updated stop-loss kill criteria string.

### patch.set_prerequisites

Optional replacement one-line `prerequisites` string for `how_to`, or null to clear it.

### patch.append_steps

Additional execution steps to append to `content.how_to.steps`.

### patch.append_steps[].title

Short imperative title for the appended step.

### patch.append_steps[].detail

How to carry out the step in 1 to 3 sentences; omit or leave empty when the step title says enough.

### patch.append_steps[].caution

Optional trap that breaks or backfires on this step and how to avoid it, including any risk from `skip_if` a builder must see while acting.

### patch.append_steps[].examples

Copy-ready material for this step: a `snippet` to copy and adapt, or a `compare` of a common mistake and the better version (check `get_my_projects` first and tailor to a fitting project when available).

### patch.append_steps[].examples[].kind

Example format: `compare` or `snippet`.

### patch.append_steps[].examples[].label

Short heading naming what the example is.

### patch.append_steps[].examples[].bad

Common-mistake version (for `compare` examples).

### patch.append_steps[].examples[].good

Better version (for `compare` examples).

### patch.append_steps[].examples[].text

Text or code to copy (for `snippet` examples).

### patch.append_steps[].examples[].style

Optional style for `snippet` examples: `prose` or `code`.

### patch.set_steps

Replacement ordered list of execution steps (cannot combine with `append_steps`).

### patch.set_steps[].title

Short imperative title for the replacement step.

### patch.set_steps[].detail

How to carry out the step in 1 to 3 sentences; omit or leave empty when the step title says enough.

### patch.set_steps[].caution

Optional trap that breaks or backfires on this step and how to avoid it, including any risk from `skip_if` a builder must see while acting.

### patch.set_steps[].examples

Copy-ready material for this step: a `snippet` to copy and adapt, or a `compare` of a common mistake and the better version (check `get_my_projects` first and tailor to a fitting project when available).

### patch.set_steps[].examples[].kind

Example format: `compare` or `snippet`.

### patch.set_steps[].examples[].label

Short heading naming what the example is.

### patch.set_steps[].examples[].bad

Common-mistake version (for `compare` examples).

### patch.set_steps[].examples[].good

Better version (for `compare` examples).

### patch.set_steps[].examples[].text

Text or code to copy (for `snippet` examples).

### patch.set_steps[].examples[].style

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

### patch.update_sources

Corrections to sources already listed, each found by its `ref`; send only the fields that change. The `url` stays: another page is a new source in `append_sources`.

### patch.update_sources[].ref

Citation identifier of the listed source to correct (such as R1).

### patch.update_sources[].title

Corrected title.

### patch.update_sources[].author

Corrected author or handle.

### patch.update_sources[].publisher

Corrected publisher, platform, or publication name.

### patch.update_sources[].locator

Corrected location of a source without a URL, or null to remove it.

### patch.update_sources[].evidence_level

Corrected evidence grade (`L1` through `L5`).

### patch.update_sources[].origin

Corrected origin of the evidence.

### patch.update_sources[].published_at

Corrected publication date in YYYY-MM-DD or YYYY-MM format, or null when undated (requires `date_note`).

### patch.update_sources[].date_note

Corrected explanation of the publication timing, or null to remove it.

### patch.update_sources[].verified_at

Exact YYYY-MM-DD date when this source was read again.

### patch.update_sources[].excerpt

Corrected verbatim excerpt (up to 400 characters) in the source's original language, or null to remove it.

### patch.update_sources[].note

Corrected caveat about this source, or null to remove it.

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

Optional replacement `claim_verdict` object (`statement`, `verdict`, `reasoning`, optional `exceptions`), or null to clear it.

### patch.set_claim_verdict.statement

The belief in the words people use.

### patch.set_claim_verdict.verdict

Evaluation verdict: `supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### patch.set_claim_verdict.reasoning

What is actually true, in one plain sentence.

### patch.set_claim_verdict.exceptions

Optional: where the belief or the metric is still useful.

### patch.add_conflicts

New conflict entries (`side_a`, `side_b`, `open_question`) to append; required when `evolution_action` is `CONFLICT`.

### patch.add_conflicts[].side_a

First conflicting observation or source position, with inline [R#] citations.

### patch.add_conflicts[].side_b

Opposing observation or source position, with inline [R#] citations.

### patch.add_conflicts[].open_question

Specific question or test needed to resolve the conflict.

### patch.set_conflicts

Replaces every conflict entry; send the ones to keep too, or an empty array once the question is settled. Use it to correct an entry whose wording no longer matches the body.

### patch.set_conflicts[].side_a

First conflicting observation or source position, with inline [R#] citations.

### patch.set_conflicts[].side_b

Opposing observation or source position, with inline [R#] citations.

### patch.set_conflicts[].open_question

Specific question or test needed to resolve the conflict.

### patch.set_related

Replaces every related link (`id` and `why`); send the ones to keep too, or an empty array to remove them all.

### patch.set_related[].id

Related official playbook ID or private playbook ID.

### patch.set_related[].why

Brief explanation of how the linked playbook relates to this one.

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

### patch.set_upstream

Move the official base to `{ playbook_id, version }` after aligning the copy with an official playbook or merging an official update, or after the user declines that update; null clears it.

### patch.set_upstream.playbook_id

Official playbook identifier to align the copy with.

### patch.set_upstream.version

Official version the copy now matches.

### patch.set_official_relations

Replace all judgments about official playbooks (see `content.official_relations`); null clears them.

### patch.set_official_relations[].playbook_id

Official playbook the judgment is about.

### patch.set_official_relations[].version

Official version the judgment was made against (`latest_version` from `get_playbook`).

### patch.set_official_relations[].relation

`replaces`, `disproves`, or `duplicates`.

### patch.set_official_relations[].reason

Why, with its evidence (3 to 1,000 characters). Cite this entry's sources as [R1].

### patch.mark_official_checked

Set true after checking this entry against the official playbooks published since its last check and keeping it as it is; the audit then compares it only with newer official playbooks. Send it with `evolution_action` `CHECK` and say what was checked in `change_reason`.

### patch.set_notes

Optional replacement `notes` string, or null to clear it once the idea is written into the other sections. Does not bypass hand-edited Markdown body conflict checks on local files.

### reconcile_markdown_sha256

Optional 64-character SHA-256 hex digest of the current local Markdown body, passed on `evolve` only after reading `body_markdown` and confirming with the user to resolve a hand-edited Markdown body conflict.

### allow_duplicate

Set true during `create` or `fork` only after a save returned `PLAYBOOK_DUPLICATE_DETECTED` and the matching entry turned out to be a different tactic, for example a second entry from the same source. The duplicate check compares titles and the sources a playbook was distilled from (articles, tests, studies, and sources at its own evidence level); official docs and live pages cited as references do not count. Defaults to false.

### validate_only

Set true with `create`, `evolve`, or `fork` to run every check a save runs (validation, tags, duplicates, version, and limits) without writing anything. A pass returns `status` `validated` with the would-be fields and `quality_report`; a failure returns the same error the save would. A normal save runs the same checks and writes nothing when one fails, so an entry the user approved needs no check first. Defaults to false.

### archived

Set true to soft-archive or false to restore a private playbook when `action` is `archive` or `evolve`. Both need `change_reason`. Soft-archived playbooks never hard-delete and remain restorable.

### merged_into_playbook_id

With `action` `archive` and `archived` true: the official playbook that now covers this entry. The entry is archived with its reason, the projects it was in move to the official playbook, and it shows again on its own if that official playbook is withdrawn or the user can no longer read it.

### rollback_to_version

Prior version number from the five most recent stored revisions to restore when `action` is `rollback`. Requires `private_playbook_id` and `base_version`. The rollback is a new version and its label only moves forward: a minor step when the restored version has the same major number (2.4 back to 2.1 gives 2.5), a major step otherwise (3.2 back to 2.1 gives 4.0).

### import_key

Optional stable source key (such as `local_pb_<slug>`) for idempotent local-to-hosted import. Re-importing with the same `import_key` updates in place without creating duplicates.

## Local parameters

### merged_into_playbook_id

Not used on a self-hosted server: official playbooks are part of the Quiet Winners cloud version.

### content.official_relations

Not used on a self-hosted server: official playbooks are part of the Quiet Winners cloud version.

### patch.set_official_relations

Not used on a self-hosted server: official playbooks are part of the Quiet Winners cloud version.

### patch.mark_official_checked

Not used on a self-hosted server: official playbooks are part of the Quiet Winners cloud version.

### content.tags

Ordered list of 1 to 3 tag slugs (first is primary; 0 to 3 allowed on private drafts), written as lowercase words joined by underscores. A self-hosted server has no official tag catalog: reuse tags the user's other playbooks already use (`get_my_playbooks`) where they fit.

### patch.set_tags

Optional replacement tag slug list (1 to 3 items for active playbooks; 0 to 3 for private drafts; first is primary), written as lowercase words joined by underscores.

### source_playbook_id

Another of the user's own playbooks to fork when `action` is `fork` (`local_pb_<slug>`); the server copies its file. Forking official playbooks is part of the Quiet Winners cloud version.

### import_key

Not used on a self-hosted server: it keys imports into the cloud version's hosted library.

### private_playbook_id

Existing playbook id from `get_my_playbooks` (`local_pb_<slug>`). Omit for `create`; required for `evolve`, `rollback`, or `archive`.

### content.proof[].data_sources

Optional Quiet Winners data sources that back the figure in this row. On a self-hosted server use `site_research` or `site_diffs`; the other sources come from the Quiet Winners cloud version.

### content.upstream

Not used on a self-hosted server: the official base of a copy is part of the Quiet Winners cloud version.

### content.related

Optional links to the user's other playbooks (`id` and `why`), shown as cards on the page. For entries saved in one batch, save them first, then link them with `patch.append_related` and the returned ids.

### patch.set_upstream

Not used on a self-hosted server: official bases are part of the Quiet Winners cloud version.

### change_reason

Concise explanation (3 to 500 characters) of why the playbook is changing. Required when `action` is `evolve` or `archive`. An `evolve` appends it to `content.history`. Archiving and restoring keep it in the file header instead, so the file's body stays as it is: `archive_note: <reason>` while the entry is archived (returned as `archive_note`) and `restore_note: <reason>` after it is restored. Only the latest of the two is kept.
