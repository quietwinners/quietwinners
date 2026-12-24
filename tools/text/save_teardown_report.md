# save_teardown_report

## Title

Validate or save a teardown report

## Description

Check a draft Quiet Winners teardown report, then save it to the user's private My reports. For the main agent or writing subagent. A call with a draft only checks it and keeps it 24 hours under the reply's `draft_id`. To add or correct, send that `draft_id` with only what changed (chapters, figures, `edits` of sentences); it is merged, checked again, and gets a new `draft_id`. Parts that arrive broken are left out and come first in `warnings`. To save, once `ok` and `complete` are true, send only `plan_id`, `idempotency_key`, and `draft_id`: the server checks once more against current research, saves, and completes the plan, so record what you still can first; the report lists what stays open. `focus`-only plans have no report; close them via `confirm_teardown_plan` (`complete`). Spends no credits and never publishes; slow calls return `pending` with `task_id` for `get_task_result`.

Build it up on one draft: (1) `figures`, for refs and `shows`; (2) `one_pager`, for length; (3) the chapters; then clear `errors` with small changes and review `warnings`.

Numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`) accept `f:` or `b:` `ref` only (plus positive `value` on `calc`; lists go in `refs`). In `table`, `bull_bear` and `probe_log`, write `text` in the report's language, or e12 to print a quote as it stands. Verify numbers in prose and `text` yourself. `one_pager`, subtitles, and headings have hard length caps; chapters warn (`SOFT_LIMIT_EXCEEDED`) and fail past 5x. Reminders (open questions, short chapters) never stop a save.

Examples:
```json
{"plan_id":"plan_123","idempotency_key":"labels-v1","figures":[{"id":"traffic","chapter":"growth","kind":"data_block","block":"traffic-block","title":"Search brings most visits"}]}
{"plan_id":"plan_123","idempotency_key":"labels-v1","draft_id":"task_5c6d","edits":[{"find":"about 40% of visits","replace":"about 34% of visits"}]}
{"plan_id":"plan_123","idempotency_key":"labels-v1","draft_id":"task_7q2m"}
```

## Parameters

### idempotency_key

Stable key (8-64 characters) for this report. Checks do not use it up. Reuse the exact same key when retrying a save after a timeout so the report is saved only once.

### draft_id

Id of a draft from an earlier reply. With changes it is corrected and checked again; with only `plan_id` and `idempotency_key` it is saved. Leave it out for a first draft. To go on with a draft another agent began, read it first: `get_task_result` with this id as `task_id` lists all its figures and chapters.

### edits

Corrections to single passages of the draft named by `draft_id`, made in order after everything else in the call. Any text readers see can be edited; ids, references and dates cannot.

### edits[].find

Words of the draft, copied exactly. They must occur once in the whole draft; add words around them if they do not.

### edits[].replace

What to put there instead; empty to delete.

### remove_figures

Ids of figures to take out of the draft named by `draft_id`. Also edit out their `[fig:...]` lines.

### language

Report language as a BCP 47 tag (such as en or zh-Hans). Write directly in the user's language; omit to use the default.

### one_pager

One-page summary that opens the report; a draft without it can be checked but not saved. Keep `headline` under 20 words and each text below it to two or three sentences, about 50 words (30 and 110 characters in Chinese, 50 and 140 in Japanese, 15 and 37 words in Korean). Combined cap, excluding bracketed evidence ids: 260 words (300 words in Spanish, 300 words in Portuguese, 190 words in Korean, 740 characters in Japanese, 570 characters in Chinese). Cite at least one evidence id (`[e12]`) per factual sentence; leave ids out of `headline`, and never put `[fig:...]` tags here.

### one_pager.headline

One sentence saying what the site does and the main takeaway (hard length limit enforced). Leave evidence ids out here and back the facts in the texts below it.

### one_pager.intro

What the site is, for someone who has never heard of it: what it does, who it is for, what it charges, who runs it, and when it launched. Write it from what site research already has and leave out what it does not say. Growth, revenue and risks come in the next three.

### one_pager.how_it_grew

Why the site took off, and which channels bring its visitors.

### one_pager.what_it_earns

What the site earns, how that has moved, and whether the figure is verified, self-reported, or estimated. When no figure is known, say so and give what is, such as its prices.

### one_pager.build_your_own

What it takes to do the same: the effort to ship a paid first version (how long a coding assistant works and how long the person does, as two times), then the biggest dependency or risk.

### chapters

Ordered list of report chapters. Optional for `quick` teardowns (which may save `one_pager` only). With `draft_id`, send only the chapters to add or replace, together or one at a time.

### chapters[].key

Lowercase chapter slug (standard keys: `overview`, `demand`, `growth`, `entry`, `playbook`, `build`, or another short slug). Referenced by `figures[].chapter`.

### chapters[].title

Concise chapter title (hard length limit enforced). For the six standard keys the page prints its own chapter name, and this title only when `subtitle` is missing, so never send readers to a chapter by it.

### chapters[].subtitle

Optional short subtitle giving the chapter's main point, phrased naturally in the report language (hard length limit enforced; see `lengths` in the reply).

### chapters[].sections

Ordered list of sections in the chapter; at least one section is required per chapter. The list can also be sent as JSON text, all of it in one string: `"sections": "[{\"heading\":\"...\",\"body\":\"...\"}]"`. If a reply says that a list arrived without its content, send it this way at once and in every later call.

### chapters[].sections[].heading

Short section heading, phrased naturally in the report language (hard length limit enforced).

### chapters[].sections[].body

Section prose using paragraphs, bullet lists, and bold emphasis only. Put text readers copy whole in a fenced code block with no evidence ids or figures inside; the `build` chapter needs one holding the whole starter prompt. Cite evidence as `[e12]` or `[e12, e15]`. In the paragraph before a figure, say what it shows and link it inline with `[fig:figure-id]`; then place it once, on a standalone paragraph holding only `[fig:figure-id]`, inside its `figures[].chapter`; then say why it is so and what it means. Skip buzzwords and stiff contrasts, and claim causes only when evidence supports them.

### chapters[].sections[].takeaway

Optional one-sentence takeaway adding a point the body does not already sum up.

### figures

Structured charts, tables, quote cards, media, and data blocks placed in chapters. Check `figures` alone first so the server resolves numbers before you write prose. With `draft_id`, send only the figures to add or replace. The reply lists the figures of this call, and any other whose values changed since the last check, with the values the server looked up (`shows`). What you wrote or quoted is not sent back: a figure of words alone comes back as its `id`, and so does a `data_block`, which is filled in when the report is saved.

### figures[].id

Lowercase slug unique within the report; placed once on a standalone `[fig:figure-id]` paragraph in its chapter and linkable inline as `[fig:figure-id]`.

### figures[].chapter

Chapter `key` where this figure belongs. That chapter can come in a later call; until it does, a reminder names it.

### figures[].kind

Figure type: `table`, `kpis` (metric cards), `bars` (horizontal bars), `line` (trend), `share` (2-7 parts ring chart), `change` (two-column before/after), `calc` (left-to-right arithmetic with 2-4 single-number `rows`, 1-3 `ops`, and figure-level `result`), `quotes` (quote cards via `refs`), `bull_bear` (two-column contrast via `relation`, optional row `result`), `probe_log` (hands-on log with row `result`), `build_plan` (roadmap of 3-8 rows with `step` and `time`, plus `not_in_first`), `screenshot` or `media` (saved images and files via `refs`), or `data_block` (server block via `block`).

### figures[].block

Server-rendered data block to embed when `kind` is `data_block`: one that `get_site_research` lists in `available_blocks`. Omit for all other kinds.

### figures[].title

Short figure title saying what the data shows, not just the topic, phrased naturally in the report language (hard length limit enforced).

### figures[].takeaway

Optional one-sentence takeaway when `title` cannot carry the full point.

### figures[].columns

Column headers for multi-column figures (`table`, `change`, `bull_bear`, `probe_log`), in the report's language: one for each cell of a row, none for the row label. Rows labelled by rival with a price cell and a platform cell take `["Price", "Platform"]`, not `["Rival", "Price", "Platform"]`. `change` and `bull_bear` take exactly two columns: `change` puts before first and after second; `bull_bear` matches the first side of `relation` on the left. Omit for other kinds.

### figures[].rows

Data rows for row-based figures (`table`, `kpis`, `bars`, `line`, `share`, `change`, `calc`, `bull_bear`, `probe_log`, `build_plan`). Omit for `quotes`, `screenshot`, `media`, and `data_block`. The list can also be sent as JSON text, all of it in one string: `"rows": "[{\"label\":\"Pro\",\"cells\":[{\"text\":\"$12 a month\"}]}]"`. If a reply says that a list arrived without its content, send it this way at once and in every later call.

### figures[].rows[].label

Short label for the row (such as a metric, channel, step, or rival), in the report's language; search terms and product names stay as they are. Only where the page words dates itself, write them in digits: in a `line`, `2026-03` or `2026-03-14`; in a `table` with a date on every row, also `2026` when that is all the source gives. A `bull_bear` does not print the label, so its two cells have to say what they are about.

### figures[].rows[].cells

Ordered cells for this row; each cell sets exactly one of `ref` (finding, data question, or quote evidence), `text` (words in the report's language; disallowed in numeric figures `kpis`, `bars`, `line`, `share`, `change`, or `calc`), or `value` (positive constant, allowed only in `calc` rows). A `build_plan` row takes one `text` cell, which says more about the step or gives the condition of a `gate`, and `ref` cells for its sources, which may be lists.

### figures[].rows[].cells[].ref

Site research reference for a cell. Numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`) accept only finding ids (`f:finding_id`) or data questions (`b:<question id>` or `b:<question id>.<field>`, using registry field names); list-valued data questions go in figure-level `refs` instead. In a `table`, `bull_bear`, or `probe_log`, an evidence id (such as e12) prints its quote and a finding prints as it was recorded, each in the language it is in: use one where that wording is the point, and `text` for prices, counts and plain facts.

### figures[].rows[].cells[].text

What the cell says, in the report's language: one point, clear to someone who sees only this figure. Prices and counts go here too in a `table`, `bull_bear`, or `probe_log`: keep the value exactly as site research has it, with its unit and thousands separators, and name its evidence in the row's `refs`, not in the cell. Disallowed in numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`), which take numbers by `ref`. Omit when `ref` or `value` is set. Good: "No team accounts and no Android app". Bad: "no team/Android".

### figures[].rows[].cells[].value

Positive constant (> 0) for a `calc` row only (such as 12 for months in a year); explain it in the row `label`. Every other number comes through `ref`, and at least one `calc` row must use `ref`. Omit for other kinds or when `ref` or `text` is set.

### figures[].rows[].refs

Evidence ids (such as e12) behind the `text` cells of this row. Give them on every row that types a price, count, date or other fact to check; a cell with a `ref` brings its own. The ones readers can open become numbers at the end of the row. A finding (`f:finding_id`) or data question (`b:<question id>`) works too, even one that found nothing, but only its first evidence shows. Good: `{"label":"Pro","cells":[{"text":"$12 a month, paid yearly"}],"refs":["e12"]}`. Only for `table`, `probe_log`, `build_plan` and `bull_bear`; a `bull_bear` shows them on the side without a `ref`, or else on both.

### figures[].rows[].verdict

Optional badge for how something the site did turned out: `strong` (worked), `partial` (partly worked), `weak`, `none` (did not work), `stopped` (the site gave it up), or `not_tried` (the site never used it). For `table` rows, on every row or none. The page draws it above the text of the last column, moves that column next to the row labels and sorts the rows from best to worst, so put the result there and anything still unproven in an earlier column. Leave it out for ideas a newcomer could try: `stopped` beside one says that someone tried it and gave up.

### figures[].rows[].result

Outcome for each `probe_log` or `bull_bear` row (`match`, `mismatch`, or `untested`): whether the hands-on step matched the page claim in `probe_log`, or the check outcome for that pair in `bull_bear`. Omit for other kinds.

### figures[].rows[].step

Step type for each `build_plan` row: `work` (active implementation), `wait` (waiting period), or `gate` (approval or outside prerequisite). Omit for other kinds.

### figures[].rows[].time

How long a `build_plan` step takes: drawn as a bar on `work` rows and added up into the total, printed as a wait on `wait` rows. On `work` rows give only the person's own time: a coding assistant's hours go in the prose, because the two are never added up. The row names what the time rests on, in its `refs` or in the `ref` of a cell, usually the finding on `build_time.estimate`. Leave it out on `gate` rows, on other kinds, and when the value of a cell's `ref` is itself a time: `refs` give the row its sources, never a time.

### figures[].rows[].time.low

Lower end of the range, above zero, or the whole time when there is only one number.

### figures[].rows[].time.high

Upper end of the range. Omit it when there is only one number.

### figures[].rows[].time.unit

Unit of both ends. The report draws `weeks` as days: 5 to a week on `work` rows, which count working days, and 7 on `wait` rows. `shows` lists the time as readers see it.

### figures[].relation

Two-column contrast framing for `bull_bear` figures: `claim_vs_record`, `promise_vs_terms`, `for_vs_against`, `can_vs_cannot`, or `option_vs_option`. Omit for other kinds.

### figures[].ops

One to three arithmetic operators (`+`, `-`, `*`, `/`) between consecutive `rows` in a `calc` figure, evaluated left to right. Always one fewer than `rows` (2-4 rows, each with one `ref` or positive constant `value`, and at least one `ref` row). Omit for other kinds.

### figures[].result

Required for `calc` figures and omitted for all other kinds: sets the reader-facing `label` and `unit` for the number computed from `rows` and `ops`.

### figures[].result.label

Reader-facing name for the computed number in the report's `language` (such as Annual visits or Visits per team member).

### figures[].result.unit

Display unit for the computed number: `number` for plain counts, `people` or `visits_per_month` for headcount and traffic, `percent`, `percentage_points`, or `multiple` for shares and ratios, `currency_amount` for money (currency comes from inputs), or the matching time (`milliseconds`, `seconds`, `minutes`, `hours`, `days`, `months`, `years`, `age`) or size (`megabytes`, `gigabytes`) unit.

### figures[].refs

Evidence ids (such as e12) for `quotes`, `screenshot`, or `media` figures: verbatim quotes, screenshots captured via `record_findings` or sent with `prepare_evidence_upload`, or media collected with automatic data. List-valued data questions go only on figure-level `refs` (as `b:<question id>`), where the server expands them into rows. In a `table` or `probe_log` such rows print the data's own field names, so write them yourself as `text`. Omit when not needed.

### figures[].passages

Which words of a long post to show, copied from it exactly, one string for each passage. Without it a card shows a quote as `get_site_research` lists it, and of a long post that is mostly the opening. The server looks the words up in the whole of every quote in this figure, shows them there with an ellipsis for what is left out, and says so when no quote has them. Read a post whole with `evidence_ids` of `get_site_research`. For `quotes`, and for cells that print an evidence id. Good: `["most people make one label and never come back"]`. Bad: a summary, or a translation.

### figures[].not_in_first

Features the site has that the first version in a `build_plan` leaves for later, a few words each, printed in one line below the figure. Omit for other kinds.

### include_scorecard

Set to true to render the five-dimension scorecard from the `scores` findings stored in site research, each with its `score_basis`. Omit or leave false if no scorecard was evaluated.

### cover_lines

Short lines that word four key facts for readers at the top of the report, in the report language. Findings are written in research shorthand, so without its line a fact is left out or shown only in general terms. Write a few plain words each, not a sentence, with no evidence ids or figures: the report lists the sources of the finding next to the line.

### cover_lines.growth_engine

What brings most of the growth, from `engine.primary` (such as "Free converter pages that rank on Google"). Say how it works instead of naming the pattern.

### cover_lines.top_dependency

What the site depends on most, from `top_dependency.fact` (such as "Google search").

### cover_lines.team_size

How big the team is, from `team.shape` (such as "One founder" or "About 12 people"). Without it the report falls back on the headcount of the company page. Omit it when no finding says so.

### cover_lines.funding

How the site is funded, from `team.funding` (such as "Self-funded"). Omit it when no finding says so.

### score_basis

Why each dimension got its score, in one or two sentences for readers, shown with the scorecard. When `include_scorecard` is true, every dimension that has a score needs one. Give the facts behind the score with evidence ids (`[e12]`); leave out the score itself, rubric wording, question ids, and figures.

### score_basis.demand

Why `scores.demand` came out as it did: who uses or pays for the site, and how well that is proven.

### score_basis.growth

Why `scores.growth` came out as it did: which moves brought users, and how well that is proven.

### score_basis.entry

Why `scores.entry` came out as it did: what current options leave open for a newcomer, or what blocks the way.

### score_basis.playbook

Why `scores.playbook` came out as it did: what a newcomer could copy, and what they could not get.

### score_basis.build

Why `scores.build` came out as it did: what one person with an AI coding assistant can put together quickly, and what slows them down.

### timeline

Chronological key moments shown at the top of the `overview` chapter (or the first chapter when `overview` is absent). Supply 3-12 dated milestones in `full` teardowns and whenever `overview` is written; leave out `[fig:...]` tags.

### timeline[].date

Event date as YYYY, YYYY-MM, or YYYY-MM-DD. Omit only when the exact date is unknown and set `timing_note` instead.

### timeline[].timing_note

Short timing label when `date` is unknown (such as "Early 2024"), or brief timing context shown beneath `date`. Carries no evidence ids or figures.

### timeline[].kind

Event category: `identity` (domain, founding, ownership, or rebrand), `product` (launch, major release, pivot, or pricing change), `deal` (funding, acquisition, or partnership), `growth` (traffic inflection, viral wave, or channel launch), or `public` (press, lawsuit, outage, or policy incident).

### timeline[].event

One concise sentence describing what happened, written directly in the report `language`. Cite evidence via `refs` (or inline `[e12]`).

### timeline[].refs

Evidence ids (such as e12) backing this event.

## Local parameters

### figures[].refs

Evidence ids (such as e12) for `quotes`, `screenshot`, or `media` figures: verbatim quotes, images sent with `prepare_evidence_upload`, or media collected with automatic data. List-valued data questions go only on figure-level `refs` (as `b:<question id>`), where the server expands them into rows. In a `table` or `probe_log` such rows print the data's own field names, so write them yourself as `text`. Omit when not needed.
