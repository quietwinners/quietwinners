# save_my_playbook

## Title

Save a private playbook or personal notes

## Description

Save a growth tactic or a checked claim as a private Quiet Winners playbook, or the user's own notes on one. Spends no credits and never deletes anything.

Before you write a playbook, read how: `references/playbook-rubric.md` in the Quiet Winners playbook skill, or, without the skill, `get_tool_guide` with `tool` `save_my_playbook`.

`action` says what to do:
- `create` with `title`, `summary`, `content`, and optional `my_notes`: a new private playbook.
- `note` with `my_notes` and either `private_playbook_id` or `playbook_id`: notes on one of the user's playbooks or an official one. How notes merge is in `references/editing-playbooks.md`, or `get_tool_guide` with `tool` `update_my_playbook`.

To edit, fork, roll back, or archive one, call `update_my_playbook`.

Save only moves the official library lacks. One it already has needs no copy: the user can open it as it is, while a copy would take its place for them and miss its updates. So when they ask you to save an article, give the titles of the moves the library has, each with the `url` a tool returned for it (none yet: `get_playbook` with `detail` `card` has it; never write one yourself), and neither suggest nor offer to copy those, not even for their notes (`note` works on an official playbook). `fork` one with `update_my_playbook` only when they come back and ask for a version of their own.

Ask the user once before saving, with one plain line for each playbook. Never call from scheduled runs. The body holds what any reader can use; the user's own details go in `my_notes`.

A `proven` playbook comes back as `pending_verification`, without a `url`: run `verify_my_playbook` to check it against its source and get the `url`. The others and `note` return theirs directly.

## Local description

Save a growth tactic or a checked claim as a private Quiet Winners playbook in a local file (`local_pb_<slug>`), or the user's notes on one. Spends no credits and never deletes anything.

Before you write a playbook, read how: `references/playbook-rubric.md` in the Quiet Winners playbook skill, or, without the skill, `get_tool_guide` with `tool` `save_my_playbook`.

`action` says what to do:
- `create` with `title`, `summary`, `content`, and optional `my_notes`: a new private playbook.
- `note` with `my_notes` and either `private_playbook_id` or `playbook_id`: notes kept alongside a playbook. How notes merge is in `references/editing-playbooks.md`, or `get_tool_guide` with `tool` `update_my_playbook`.

To edit, fork, roll back, or archive one, call `update_my_playbook`.

Ask the user once before saving, with one plain line for each playbook. Never call from scheduled runs. The body holds what any reader can use; the user's own details go in `my_notes`.

A `proven` playbook comes back as `pending_verification`, without a `url`: run `verify_my_playbook` to check it against its source and get the `url`. The others and `note` return theirs directly.

## Parameters

### action

`create` saves a new private playbook; `note` attaches or updates `my_notes` on an existing one without changing its body.

### playbook_id

Target playbook for `note`: one of the user's own or an official one.

### private_playbook_id

Target private playbook identifier when `action` is `note` (`local_pb_<slug>` locally or a hosted UUID). Omit for `create`.

### title

Display title naming one move (the targeted truth on a `claim_check`), drafted freshly from the body in the language the user is using in this chat. Required for `create`.

### custom_tags

Optional list of up to 20 personal custom tags for organizing your own private playbooks.

### summary

What to do and what came of it, in plain prose in the language the user is using in this chat, without naming who did it. Required for `create`.

### applies_to

Optional geographic or language scope (`markets` and `languages`).

### applies_to.markets

Two-letter ISO country codes, such as US or GB.

### applies_to.languages

BCP 47 language tags, such as en or zh-Hans.

### content

Shareable playbook body in the language the user is using in this chat (in English, without em dashes), required for `create`. The user's private product details go in `my_notes` instead.

### content.entry_kind

`tactic` (an action a builder can try) or `claim_check` (a market or platform belief that needs checking, with no conditions or steps).

### content.knowledge_status

How far it is proven: `idea` (reasoned out, no site known to do it), `has_cases` (a real site does it, with no result for this move alone), `proven` (this move has its own measured result), or `superseded` (replaced or retired; requires `superseded`).

### content.tags

1 to 3 catalog tag slugs, the main one first (0 to 3 on an `idea` or `has_cases`). Call `search_playbooks` with `mode` `catalog` first instead of guessing slugs.

### content.conditions

What running this tactic takes: extra cash (`low_budget` is up to 1,000 USD), how often the work comes back, your own people (`small_team` is 2 to 5), and time to results (`mid_term` is 2 weeks to 3 months; null on an `idea`). Null when it cannot be judged; not allowed on a `claim_check`.

### content.at_a_glance

Which products the playbook suits and which it does not: on a `tactic`, your own judgment. `best_for` is required on `proven` and worth writing on the others; omit `skip_if` on a `claim_check`.

### content.basis

One short sentence on where the evidence comes from: who tried it, on what product, how it was measured and in which year, such as `Example Ski, a ski tracking app, ran a controlled test in 2021.` On an `idea`: who suggested it.

### content.why_it_works

Only the reason the source itself gives, and only when readers would not see it themselves and `best_for` does not already say it. Goes with `why_it_works_quotes`.

### content.why_it_works_quotes

Verbatim quotes behind `why_it_works`, required with it on `proven`.

### content.flow

Only when the source lays out a real multi-stage funnel or loop.

### content.proof

What someone tried or counted, whichever way it turned out, one row per case; what someone only advises is none, and neither is an official rule on a `tactic`. An `idea` has none; a `proven` `tactic` needs a row with `quotes` or `data_sources`, unless `my_notes.runs` holds the user's own run.

### content.comparison_table

Table for one case with three or more pairs of numbers, or three or more options compared on two or more metrics. About 4 columns fit on a phone.

### content.how_to

Ordered `steps`, and `prerequisites` that nobody can start without. Not allowed on a `claim_check`.

### content.sources

The exact pages the quotes come from, each with its `author`; `publisher` defaults to the domain of the page, `verified_at` (the YYYY-MM-DD day you read it) to today. `published_at` needs a `date_note` on what the page says about its date, unless it is a full YYYY-MM-DD date.

### content.claim_verdict

Required on a `proven` `claim_check` and disallowed on a `tactic`.

### content.objections

Who argues against the playbook and what they say, each with a quote. Only when a source holds someone who does.

### content.superseded

Required when `knowledge_status` is `superseded`.

### content.upstream

Private copies only: official playbook id and version this copy builds on.

### content.official_relations

Private playbooks only: explicit judgments about official playbooks, each with the official version you read. What each `relation` means is in the guide of `update_my_playbook`; a different result on another product is none of them.

### content.related

Optional links to related official or private playbooks, by the `id` the tools returned. With a `relation`, readers see `why` under the title, so write it for them.

### content.history

Optional chronological evolution log; auto-filled on private creates.

### content.notes

The user's raw idea, on a quick save. Never put process remarks or missing-data placeholders here.

### my_notes

Personal and project-specific layer stored separately from the general playbook body. Attach it during `create` or via `action` `note`.

### my_notes.project_id

Project these notes belong to, from `get_my_projects`, or null for general notes. Never create a project for this on your own: save with null and ask.

### my_notes.step_notes

Personal notes or examples per step, merged by `step_id` (on `create`, steps are s1, s2 and so on, in order; null is the playbook as a whole). What you leave out stays, but a `note` or `examples` you send replaces the one on that step; null clears a field, and `[]` clears all.

### my_notes.first_test

Optional small trial for the user's product: the one thing to try first, the result that justifies more, and the time, spend or metric line at which to stop. Null clears it.

### my_notes.runs

Full replacement list of the user's own runs (not together with `append_runs`).

### my_notes.append_runs

The user's own runs to add, each with its YYYY-MM-DD date and what they tried and what happened (not together with `runs`).

### language

The user's language as a BCP 47 tag (such as zh-Hans). Titles and links of official playbooks come back in it when there is a translation, otherwise in English.

### allow_duplicate

Set true during `create` only after `PLAYBOOK_DUPLICATE_DETECTED`, once you read the playbook with the same title and it is a distinct tactic. Defaults to false.

### validate_only

Set true to run every check without writing. Defaults to false.

### import_key

Optional stable key (such as `local_pb_<slug>`) for idempotent local-to-hosted import.

## Local parameters

### language

No effect on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### content.official_relations

Not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version.

### content.upstream

Not used on a self-hosted server: official bases live in the Quiet Winners cloud version.

### content.tags

1 to 3 lowercase underscore tag slugs, the main one first (0 to 3 on an `idea` or `has_cases`). Reuse tags from `get_my_playbooks` where they fit.

### content.related

Optional links to your other local playbooks, by the `id` the tools returned. With a `relation`, readers see `why` under the title, so write it for them.

### playbook_id

Target local playbook id (`local_pb_<slug>`) when `action` is `note`.

### private_playbook_id

Target local playbook id (`local_pb_<slug>`) when `action` is `note`. Omit for `create`.

### import_key

Not used on a self-hosted server.
