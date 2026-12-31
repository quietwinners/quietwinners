# save_teardown_report

## Title

Validate or save a teardown report

## Description

Check a draft Quiet Winners teardown report, then save it to the user's private My reports. For the main agent or writing subagent. Spends no credits and never publishes.

Before you write, read how: `references/writing.md` in the Quiet Winners teardown skill, or, without the skill, `get_tool_guide` with `tool` `save_teardown_report`.

A call with a draft only checks it and keeps it 24 hours under the reply's `draft_id`. To add or correct, send that `draft_id` with only what changed (chapters, figures, `edits` of sentences); it is merged, checked again, and gets a new `draft_id`. Parts that arrive broken are left out and come first in `warnings`. To save, once `ok` and `complete` are true, send only `plan_id`, `idempotency_key`, and `draft_id`: the server checks once more against current research, saves, and completes the plan, so record what you still can first; the report lists what stays open. `focus`-only plans have no report; close them via `confirm_teardown_plan` (`complete`). Slow calls return `pending` with `task_id` for `get_task_result`.

Build it up on one draft: (1) `figures`, for refs and `shows`; (2) `one_pager`, for length; (3) the chapters; then clear `errors` with small changes and review `warnings`. Verify numbers in prose and `text` yourself. `one_pager`, subtitles, and headings have hard length caps; chapters warn and fail past 5x. Reminders (open research items, short chapters) never stop a save.

Examples:
```json
{"plan_id":"plan_123","idempotency_key":"labels-v1","figures":[{"id":"traffic","chapter":"growth","kind":"data_block","block":"traffic-block","title":"Search brings most visits"}]}
{"plan_id":"plan_123","idempotency_key":"labels-v1","draft_id":"task_5c6d","edits":[{"find":"about 40% of visits","replace":"about 34% of visits"}]}
{"plan_id":"plan_123","idempotency_key":"labels-v1","draft_id":"task_7q2m"}
```

## Parameters

### idempotency_key

Stable key (8-64 characters) for this report; checks do not use it up. Reuse the exact same key when retrying a save after a timeout, so the report is saved only once.

### draft_id

Id of a draft from an earlier reply: with changes it is corrected and checked again, with only `plan_id` and `idempotency_key` it is saved. Leave it out for a first draft; to go on with one another agent began, read it first with `get_task_result`, its id as `task_id`.

### edits

Corrections to single passages of the draft named by `draft_id`, made in order after everything else in the call. Any text readers see can be edited; ids, references and dates cannot.

### edits[].find

Words of the draft, copied exactly, that occur once in the whole draft. Add words around them if they do not.

### edits[].replace

What to put there instead; empty to delete.

### remove_figures

Ids of figures to take out of the draft named by `draft_id`. Also edit out their `[fig:...]` lines.

### language

Report language as a BCP 47 tag (such as en or zh-Hans). Write directly in the user's language; omit to use the default.

### one_pager

One-page summary that opens the report; a draft without it can be checked but not saved, and together its texts take, without evidence ids, at most 260 words (300 words in Spanish, 300 words in Portuguese, 190 words in Korean, 740 characters in Japanese, 570 characters in Chinese). Cite an evidence id (`[e12]`) in every factual sentence, and never put `[fig:...]` tags here.

### one_pager.headline

What the site does and the main takeaway, in one sentence under 20 words. No evidence ids.

### one_pager.intro

What the site is, for someone who has never heard of it: what it does, who it is for, what it charges, who runs it, and when it launched.

### one_pager.how_it_grew

Why the site took off, and which channels bring its visitors.

### one_pager.what_it_earns

What the site earns, how that has moved, and whether the figure is verified, self-reported, or estimated.

### one_pager.build_your_own

The effort to ship a paid first version, as two times (a coding assistant's and the person's), then the biggest dependency or risk.

### chapters

Report chapters in order; `quick` teardowns can do without. With `draft_id`, send only the chapters to add or replace, together or one at a time.

### chapters[].key

`overview`, `demand`, `growth`, `entry`, `playbook`, `build`, or another short lowercase slug.

### chapters[].title

Short chapter title. For the six standard keys the page prints its own name instead, so never send readers to a chapter by it.

### chapters[].subtitle

The chapter's main point in a few words, in the report language.

### chapters[].sections

At least one section, its `body` in paragraphs, bullet lists and bold only. If a reply says that the list arrived without its content, send it as JSON text, all of it in one string, at once and in every later call.

### figures

Charts, tables, quote cards, media and data blocks placed in chapters; with `draft_id`, only the ones to add or replace. Check them alone first, so the server looks up the numbers (`shows`) before you write prose.

### figures[].id

Lowercase slug, unique within the report. Place the figure once in its chapter, as a paragraph holding only `[fig:figure-id]`.

### figures[].chapter

`key` of the chapter the figure belongs to, which can come in a later call.

### figures[].kind

What to draw. `calc` takes 2-4 `rows` with one number each, `ops` and a `result`; `build_plan` 3-8 `rows` with `step` and `time`; `data_block` a `block`; `quotes`, `screenshot` and `media` `refs`.

### figures[].block

For `data_block`: one that `get_site_research` lists in `available_blocks`.

### figures[].title

What the data shows, in a few words in the report language, not just the topic.

### figures[].takeaway

One sentence, only when `title` cannot carry the full point.

### figures[].columns

For `table`, `change`, `bull_bear` and `probe_log`: one header for each cell of a row, none for the row label. `change` (before, after) and `bull_bear` take exactly two.

### figures[].rows

Rows of every kind but `quotes`, `screenshot`, `media` and `data_block`. If a reply says that the list arrived without its content, send it as JSON text, all of it in one string, at once and in every later call.

### figures[].relation

For `bull_bear`: what its two sides are to each other.

### figures[].ops

For `calc`: the operators between its rows, one fewer than rows, worked out from left to right.

### figures[].result

For `calc`: the name and unit readers see on the computed number.

### figures[].refs

Evidence ids of the quotes, or of the one image or file, to show. A list-valued data item goes here too (`b:<question id>`), and the server turns it into rows.

### figures[].passages

Words of a long post to show, copied from it exactly, one string for each passage.

### figures[].not_in_first

For `build_plan`: features of the site the first version leaves for later, a few words each.

### include_scorecard

Set to true to show the five-dimension scorecard from the recorded `scores` findings, each with its `score_basis`. Omit when none were recorded.

### cover_lines

Four key facts for the top of the report, a few plain words each in the report language, with no evidence ids or figures. A fact without its line is left out or shown only in general terms.

### cover_lines.growth_engine

What brings most of the growth, from `engine.primary` (such as "Free converter pages that rank on Google").

### cover_lines.top_dependency

What the site depends on most, from `top_dependency.fact` (such as "Google search").

### cover_lines.team_size

How big the team is, from `team.shape` (such as "One founder"). Omit it when no finding says so.

### cover_lines.funding

How the site is funded, from `team.funding` (such as "Self-funded"). Omit it when no finding says so.

### score_basis

Why each dimension got its score: the facts behind it in one or two sentences for readers, with evidence ids. With `include_scorecard`, every dimension that has a score needs one.

### score_basis.demand

Who uses or pays for the site, and how well that is proven.

### score_basis.growth

Which moves brought users, and how well that is proven.

### score_basis.entry

What current options leave open for a newcomer, or what blocks the way.

### score_basis.playbook

What a newcomer could copy, and what they could not get.

### score_basis.build

What one person with an AI coding assistant can put together quickly, and what slows them down.

### timeline

Key moments in order, shown at the top of `overview`. Give 3-12 in `full` teardowns and whenever `overview` is written.

### timeline[].date

YYYY, YYYY-MM, or YYYY-MM-DD. Omit it only when the exact date is unknown, and set `timing_note` instead.

### timeline[].timing_note

Short label when `date` is unknown (such as "Early 2024"), or a few words of context beside it.

### timeline[].kind

What kind of event it is.

### timeline[].event

One concise sentence on what happened, in the report language.

### timeline[].refs

Evidence ids (such as e12) backing this event.
