# save_my_playbook

## Title

Save a private playbook or personal notes

## Description

Save a growth tactic or a checked claim as a private Quiet Winners playbook, or the user's own notes on one. Spends no credits and never deletes anything. `action` says what to do:
- `create` with `title`, `summary`, `content`, and optional `my_notes`: a new private playbook.
- `note` with `my_notes` and either `private_playbook_id` or `playbook_id`: notes on one of the user's playbooks or an official one.

To edit, fork, roll back, or archive one, call `update_my_playbook`.

Ask the user once before saving, with one plain line for each playbook. Never call from scheduled runs. A `proven` playbook comes back as `pending_verification`, without a `url`: run `verify_my_playbook` to check it against its source and get the `url`. The others and `note` return theirs directly.

Pick `entry_kind` first: `tactic` when the reader carries something out, `claim_check` when they stop believing or measuring something. The body says what to do and, in `proof`, who tried it on what product; the user's details, examples, `first_test`, and `runs` go in `my_notes`.

Write in the user's language, like a builder sharing notes with a peer:
- Draft every field natively, and write `title` from the finished body (never translate the source's title). No em dashes in English.
- Ground `proof`, `comparison_table`, `why_it_works`, and `objections` with verbatim `quotes` whose `ref` points to the exact source page containing each quote. Quote public pages only: what Site Research or a report says is named in `data_sources`.
- State who did what and what happened. No line that only says the evidence is thin.
- A `proven` `tactic` needs `proof` with either of those, or `my_notes.runs`; a `proven` `claim_check` resting on author claims alone needs 2. `why_it_works`, `skip_if`, and `examples` are optional.

Saves check fields, secrets, quotes, tags, and repeated titles (`PLAYBOOK_VALIDATION_FAILED`, `PLAYBOOK_DUPLICATE_DETECTED`). Several tactics from one URL return `same_source_playbooks`.

## Local description

Save a growth tactic or a checked claim as a private Quiet Winners playbook in a local file (`local_pb_<slug>`), or the user's notes on one. Spends no credits and never deletes anything. `action` says what to do:
- `create` with `title`, `summary`, `content`, and optional `my_notes`: a new private playbook.
- `note` with `my_notes` and either `private_playbook_id` or `playbook_id`: notes kept alongside a playbook.

To edit, fork, roll back, or archive one, call `update_my_playbook`.

Ask the user once before saving, with one plain line for each playbook. Never call from scheduled runs. A `proven` playbook comes back as `pending_verification`, without a `url`: run `verify_my_playbook` to check it against its source and get the `url`. The others and `note` return theirs directly.

Pick `entry_kind` first: `tactic` when the reader carries something out, `claim_check` when they stop believing or measuring something. The body says what to do and, in `proof`, who tried it on what product; the user's details, examples, `first_test`, and `runs` go in `my_notes`.

Write in the user's language, like a builder sharing notes with a peer:
- Draft every field natively, and write `title` from the finished body (never translate the source's title). No em dashes in English.
- Ground `proof`, `comparison_table`, `why_it_works`, and `objections` with verbatim `quotes` whose `ref` points to the exact source page containing each quote. Quote public pages only: what Site Research or a report says is named in `data_sources`.
- State who did what and what happened. No line that only says the evidence is thin.
- A `proven` `tactic` needs `proof` with either of those, or `my_notes.runs`; a `proven` `claim_check` resting on author claims alone needs 2. `why_it_works`, `skip_if`, and `examples` are optional.

Saves check fields, secrets, quotes, tags, and repeated titles (`PLAYBOOK_VALIDATION_FAILED`, `PLAYBOOK_DUPLICATE_DETECTED`). Several tactics from one URL return `same_source_playbooks`.

## Parameters

### action

`create` saves a new private playbook; `note` attaches or updates `my_notes` on an existing one without changing its body.

### playbook_id

Target private or official playbook identifier when `action` is `note`. If an active private fork exists for an official playbook, notes attach to the fork and `redirected_from_playbook_id` records the official id.

### private_playbook_id

Target private playbook identifier when `action` is `note` (`local_pb_<slug>` locally or a hosted UUID). Omit for `create`.

### title

Display title naming one move (the targeted truth on a `claim_check`), drafted freshly from the body. Write it in the language the user is using in this chat. Required for `create`.

### custom_tags

Optional list of up to 20 personal custom tags for organizing your own private playbooks.

### summary

What to do and what came of it, in plain prose, without the name of who did it: `content.basis` and the cases say that. When no result is known, only what to do, and do not remark that one is missing. Credit only effects the source credits: where only the timing fits, give the dates and numbers without a remark on the cause. On a `claim_check`, state what is true or what to do instead. Write it in the language the user is using in this chat. Required for `create`.

### applies_to

Optional geographic or language scope (`markets` and `languages`).

### applies_to.markets

Optional list of two-letter ISO country codes (such as US or GB).

### applies_to.languages

Optional list of BCP 47 language tags (such as en or zh-Hans).

### content

Shareable playbook body (never put the user's private product details here; put those in `my_notes`). Write it in the language the user is using in this chat. In English, nothing you write here, in `title` or in `summary` has an em dash (—): use a comma, a colon, parentheses or two sentences, as in `Example Puzzle dropped its sign-up wall. Plays rose from 1.2 to 2.1, but only 3–4% of players signed up.` Quotes, source titles and names keep theirs, and ranges their short dash. Required for `create`.

### content.entry_kind

Entry type: `tactic` (an action a builder can try) or `claim_check` (market or platform belief that needs checking, with no conditions or steps).

### content.knowledge_status

How far it is proven. `idea`: reasoned out, no site known to do it. `has_cases`: a real site does it (its case is in `proof`), and no number says what this move did on its own. `proven`: this move has its own result: a controlled test, published before-and-after numbers, or the user's own run (on a `claim_check`: a test or official rule). Ask which number in `proof` this move brought about; a site's total traffic or revenue is not one, nor is a comparison of different products. Results that disagree all go in `proof` and do not lower it. `superseded` (requires `superseded`): replaced or retired.

### content.tags

Ordered list of 1 to 3 catalog tag slugs (0 to 3 on an `idea` or `has_cases`; first is primary). Call `search_playbooks` with `mode` `catalog` first instead of guessing slugs.

### content.conditions

What running this tactic takes: `budget`, `cadence`, `team_size`, and `time_to_results`. Set null when unknown. Not allowed on a `claim_check`.

### content.conditions.budget

Extra cash needed beyond existing subscriptions: `zero_budget`, `low_budget` (up to 1,000 USD), or `high_budget` (over 1,000 USD).

### content.conditions.cadence

Ongoing frequency once set up: `one_off`, `monthly`, `weekly`, or `daily`.

### content.conditions.team_size

People needed on your side: `solo` (1), `small_team` (2 to 5), or `large_team` (6 or more).

### content.conditions.time_to_results

Time until meaningful results appear: `short_term` (under 2 weeks), `mid_term` (2 weeks to 3 months), or `long_term` (over 3 months). Null on an `idea`: nobody has seen results yet.

### content.at_a_glance

Which products the playbook suits and which it does not. On a `tactic` this is your own judgment: think through what makes the move work and for which products that is missing or turned around, then write down where that led you. It may reach further than the cases in `proof`, but never tells a judgment as something a product did. `best_for` is required on `proven` entries and worth writing on the others; `skip_if` is optional on `tactic` and omitted on `claim_check`.

### content.at_a_glance.best_for

One sentence naming the products and the situation it suits, with a few words on why where readers would not see it themselves and `content.why_it_works` does not say it (or who tends to hold the belief on a `claim_check`).

### content.at_a_glance.skip_if

Only when there are products the tactic does nothing for or works against: which they are, and what happens there, such as `Products in season, such as Christmas gifts: everyone bids for the same buyers, so ads only cost more`. Leave out a line that would fit any playbook. What nobody can start without goes in `content.how_to.prerequisites`, and what goes wrong along the way in the step's `caution`.

### content.basis

Where the evidence comes from, in one short sentence that readers see next to the status, with a verb: who tried it, on what product, how it was measured and in which year, such as `Example Ski, a ski tracking app, ran a controlled test in 2021.` With no number of its own: who does it, or did. On an `idea`: who suggested it, or whose rules or help pages it comes from. With three or more cases, tell of them as a whole, such as `Five apps tried it, and it went both ways.` Call a platform's own numbers or a study what they are, not a product that does this. The year an article came out is when something was published, not when it was done. Write it from `proof` and `sources` once they are done, leave out what they do not say, keep the result itself in `summary`, and never remark on how good the evidence is. Aim for under 300 characters, and far fewer in most entries.

### content.why_it_works

Only the reason the source itself gives, and only when readers would not see it themselves and `best_for` does not already say it. Goes with `why_it_works_quotes`.

### content.why_it_works_quotes

Required on `proven` entries whenever `why_it_works` is present. Same fields as `content.proof[].quotes`.

### content.flow

Only when the source lays out a real multi-stage funnel or loop.

### content.flow[].label

Short step name, a few words.

### content.flow[].sub

Optional brief subtitle.

### content.proof

What someone tried or counted, whichever way it turned out: real sites, studies, a platform's own numbers. What someone only advises is no case: say who in `basis`. Nor is an official rule on a `tactic`, such as a platform's policy, help page or review guideline that tells others how: put it in the step it governs, linked to its source. On a `claim_check` it is evidence and belongs here. Each row should stand alone. Quote every public page it draws on (`quotes`, from `sources`), and name the research behind the rest in `data_sources`. A `proven` `tactic` needs at least one row with either, unless `my_notes.runs` supplies own-run evidence; without any row, the entry is an `idea`, and an `idea` has none.

### content.proof[].subject

The name alone, such as `Example Ski`. What it is goes in `product`; what it did, and who reported it, in `takeaway`. For a report, a survey, or a platform's own numbers, the name of whoever published it: `Example Billing`, not `Example Billing app report`. When the source names nobody, say what it was, such as `A furniture shop`.

### content.proof[].product

What the product is, in a few words the source supports, such as `ski tracking app, subscription`: what it does and, when the source says so, how it charges or how big it is. For whoever published a report or its own numbers, what they are, such as `billing service for subscription apps`. Leave it out when the source does not say.

### content.proof[].outcome

How it came out: `positive`, `mixed`, `cautionary` (it went wrong, with the move or without it: `takeaway` says which), or `reference` (live example without reported results). On a `claim_check`, `positive` speaks for the belief and `cautionary` against it.

### content.proof[].metric

Optional short result of this tactic, such as `Sign-ups +34% in six weeks`, never overall site traffic. Without one, leave it out; never write `Not measured`.

### content.proof[].takeaway

Standalone factual summary of who they are, what they did, and observed before/after numbers. For what people say, name who said it and how many. Report what happened, not what a site has not published. With three or more pairs of numbers, give only the headline pair here and put the rest in `comparison_table`.

### content.proof[].site

The website of exactly what `subject` names (a product, a company or a platform), for the logo next to the name: the address the source gives (in the text, as the link on the name, or as their own page), or one you have opened and seen to be the one the source means. Leave it out when you cannot tell, for a person or an unnamed case, and for an app that has none, even when the company that makes it has one. Right: example-ski.com, the link on `Example Ski`. Wrong: example-focus.com, guessed from the name `Example Focus`, or example-studio.com for `Example Puzzle`, a game that studio makes.

### content.proof[].when

When it happened, as the source tells it: `2021`, `2021-02` when it tells the month, or `2021-2022` when it ran across years, such as a winter season or a two-year study, with both years in full. For a report, the time its numbers cover. Leave it out when the source does not say: the page then shows no year, since the day an article came out is not when the thing was done.

### content.proof[].caveat

One concrete fact that changes how a reader would use the tactic, such as another change that went live the same week or a number counted in an unusual way. Most cases have none: leave it out. Never a remark that the evidence is thin (a few people's words, cause unproven, effect not published).

### content.proof[].quotes

Verbatim original-language quotes from `sources` supporting this proof row, copied from public pages only. What Site Research or a report says goes in `takeaway`, with `data_sources`.

### content.proof[].quotes[].ref

Source citation id in `content.sources` (such as R1).

### content.proof[].quotes[].text

One continuous passage copied exactly from the source, in its original language, no longer than it takes to prove the point. No "..." joins; one list item per quote.

### content.proof[].quotes[].from_image

Set true for words readers see on the page but the page text lacks: in an image or a chart, or in a part that only shows up with scripts, such as a footnote that opens on a click. Copy them exactly as the page shows them. Leave it out for every other quote: a check looks those up word for word.

### content.proof[].verified_at

Optional YYYY-MM-DD date when this observation was checked.

### content.proof[].data_sources

Name the Quiet Winners data this row draws on, if any: `site_research` (a teardown or Site Research of the site), `official_report` (`get_teardown_report`), `live_traffic_lookup` (visits from `lookup_site_traffic`), `traffic_history` (monthly visits from `query_site_data`), `leaderboard` (`search_leaderboard`), or `public_playbook_stats` (`stats` of `get_playbook`). With `site_research` or `official_report` and a `site`, the page links the row to the report on that site, so our research needs no entry in `sources`.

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

Verbatim original-language quotes from `sources` backing figures in the table. Same fields as `content.proof[].quotes`.

### content.how_to

Execution instructions (`prerequisites` and ordered `steps`). Not allowed on a `claim_check`.

### content.how_to.prerequisites

Optional. What nobody can start without, such as an account, a permission, or an audience, as a state readers can hold their own product against: `Steady traffic from search every month`, not a task such as `Do SEO first`.

### content.how_to.steps

Ordered execution steps. Server assigns stable step ids (`id`, such as s1, s2) so `my_notes.step_notes` can attach cleanly.

### content.how_to.steps[].id

Optional stable step identifier (server assigns s1, s2, ... when omitted).

### content.how_to.steps[].title

Clear action-oriented title for this step.

### content.how_to.steps[].detail

Optional implementation detail; omit when the title already says enough.

### content.how_to.steps[].caution

Only an official rule this step has to follow, a trap the source names, or a mistake that causes real loss. Link a rule to its source on its name, such as `[the store's subscription rules](R2)`, and give every condition. Numbers must come from a platform rule or a proof quote.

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

Title of the article, post, doc, or note, as it stands there. Leave it out when there is none or you could not open the page, and never make one up from the URL: the page then shows the publisher and the address.

### content.sources[].author

Required, but auto-filled for private first-party or synthesis notes: who signed the page or, when nobody did, as on a help page, a rule or a company report, the organization behind it, such as `Example Store`.

### content.sources[].publisher

Required, but auto-filled for private first-party or synthesis notes: publisher or platform name. It may be the same as `author`.

### content.sources[].url

Public http(s) URL, or null when offline or internal (requires `locator`).

### content.sources[].locator

Human-readable location for a non-URL source.

### content.sources[].origin

What kind of evidence this is: `official_doc` (a platform's own rules or docs), `controlled_test` (the page reports a test against a control group), `first_party_internal` (the user's own unpublished data, such as their analytics), `observed_external` (seen live or measured from outside), `author_claim` (what an author says), or `synthesis` (deduced from several sources). What stands on a public page is never `first_party_internal`. Right: `author_claim` for a founder's post on the numbers of their own app, or `controlled_test` when the post reports one. Wrong: `first_party_internal` for that post, since the numbers are the founder's, not the user's.

### content.sources[].published_at

Publication date in YYYY-MM-DD format. When the page gives less, YYYY-MM or null, either one with a `date_note`.

### content.sources[].date_note

Required unless `published_at` is a full date: what the page says about its date, such as `Dated September 2026, no day given` or `Undated help page, read in December 2026`.

### content.sources[].verified_at

Required: exact YYYY-MM-DD date when this source was read.

### content.sources[].note

Optional AI-facing provenance note (never shown on the page), such as commercial interest, login wall, or which original a retelling summarizes.

### content.claim_verdict

Required on a `proven` `claim_check` and disallowed on a `tactic`.

### content.claim_verdict.statement

The belief as people commonly state it.

### content.claim_verdict.verdict

`supported`, `partially_supported`, `contradicted`, or `insufficient_evidence`.

### content.claim_verdict.reasoning

What is actually true and why the belief holds or fails.

### content.claim_verdict.exceptions

Only exceptions the source states.

### content.objections

Who argues against the playbook, and what they say, each with a quote. Only when a source holds someone who does. A result that points the other way is a case in `proof`, and for which products they are right goes in `content.at_a_glance`. `knowledge_status` stays as it is.

### content.objections[].by

Who says it: a person or a publication, with a few words on who they are where readers would not know.

### content.objections[].says

What they say against it and why, in a sentence or two.

### content.objections[].quotes

Their own words. Required on `proven` entries. Same fields as `content.proof[].quotes`.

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

Private playbooks only: explicit judgments (`replaces`, `disproves`, `duplicates`, or `kept_separate`) against official playbooks.

### content.official_relations[].playbook_id

Official playbook identifier.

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

Optional chronological evolution log (`at`, `action`, `summary`); auto-filled on private creates.

### content.history[].at

YYYY-MM-DD date of the event.

### content.history[].action

`NEW`, `REINFORCE`, `REFINE`, or `SUPERSEDE`.

### content.history[].summary

Brief summary of the change.

### content.notes

The user's raw idea, on a quick save. Never put process remarks or missing-data placeholders here.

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

Ordered list of 1 to 3 lowercase underscore tag slugs (0 to 3 on an `idea` or `has_cases`; first is primary). Reuse tags from `get_my_playbooks` where they fit.

### content.proof[].data_sources

Name `site_research` when this row draws on a teardown or Site Research of the site. With it and a `site`, the page links the row to the report saved on that site, so your research needs no entry in `sources`.

### content.related

Optional links to your other local playbooks (`id`, `why`, and a `relation` when one fits).

### playbook_id

Target local playbook id (`local_pb_<slug>`) when `action` is `note`.

### private_playbook_id

Target local playbook id (`local_pb_<slug>`) when `action` is `note`. Omit for `create`.

### import_key

Not used on a self-hosted server.
