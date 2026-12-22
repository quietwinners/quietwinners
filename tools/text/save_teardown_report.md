# save_teardown_report

## Title

Validate or save a teardown report

## Description

For the main agent or writing subagent: validate or save a draft to the user's private My reports on Quiet Winners. Works on plans with a `mode` (`quick`, `find-a-direction`, or `full`); `focus`-only plans cannot save a report (`INVALID_ARGUMENTS`) and close via `confirm_teardown_plan` with `action` `complete`. Spends no credits and never publishes; slow calls return `pending` with `task_id` for `get_task_result`. Final save (`dry_run` false) completes the plan, so record findings and judgments first; unaccepted plans return `PLAN_CLOSED`.

Four passes: (1) `dry_run` true, `figures` only to check refs and read `shows`; (2) `one_pager` only for length; (3) full `dry_run` true to clear `errors` and review `warnings`; (4) `dry_run` false to save and get `url` and `spent_credits`. Note unfillable gaps briefly in reader terms; they stay in `coverage.missing` and `warnings`.

Numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`) accept `f:` or `b:` `ref` only (plus positive `value` on `calc`; lists go in `refs`). Use e12 in cells only for quotes in `table`, `bull_bear`, or `probe_log`, and `text` for labels. Verify prose numbers yourself. Hard caps (`DRAFT_HARD_LIMIT_EXCEEDED`) block `one_pager`, subtitles, and headings; chapters warn (`SOFT_LIMIT_EXCEEDED`) and fail past 5x. Reuse `idempotency_key` on retries.

Examples:
```json
{"plan_id":"plan_123","idempotency_key":"labels-v1","dry_run":true,"figures":[{"id":"traffic","chapter":"growth","kind":"data_block","block":"traffic-block","title":"Search brings most visits"}]}
{"plan_id":"plan_123","idempotency_key":"labels-v1","dry_run":false,"language":"en","one_pager":{"headline":"Label maker earns $16K/month on 22K visits.","why_it_grew":"Allergen pages rank for bakery queries [e4].","channels":"Search leads; ads are minor [e5].","revenue":"Estimated from visits and pricing [e9].","time_to_build":"Weeks for a paid MVP [e10].","main_risk":"Search ranking dependency [e5]."}}
```

## Parameters

### idempotency_key

Stable key (8-64 characters) for this save. Reuse the exact same key when retrying after a timeout so the report is saved only once.

### dry_run

Set to true to validate without saving (returns `checked` with resolved `figures`, `errors`, `warnings` including remaining gaps, and `lengths` with soft and hard limits). Pass only `figures` first, then only `one_pager`, then the full draft; set to false for the final save, which completes the plan.

### language

Report language as a BCP 47 tag (such as en or zh-Hans). Write directly in the user's language; omit to use the default.

### one_pager

One-page summary, required on final save (`dry_run` false). Keep `headline` under 20 words and each of the five fields to one sentence of ~30 words (30/65 chars in Chinese, 50/80 in Japanese, 15/22 words in Korean). Combined cap, excluding bracketed evidence ids: 200 words (230 words in Spanish, 230 words in Portuguese, 150 words in Korean, 570 characters in Japanese, 440 characters in Chinese). Cite at least one evidence id (`[e12]`) per factual sentence in the five fields; leave ids out of `headline`, and never put `[fig:...]` tags in `one_pager`.

### one_pager.headline

One sentence saying what the site does and the main takeaway (hard length limit enforced). Leave evidence ids out here and back the facts in the five fields below.

### one_pager.why_it_grew

One sentence on why the site gained traction.

### one_pager.channels

One sentence on the main acquisition channels.

### one_pager.revenue

One sentence on revenue and whether it is verified, self-reported, or estimated.

### one_pager.time_to_build

One sentence on the effort to ship a paid first version.

### one_pager.main_risk

One sentence on the biggest dependency or risk.

### chapters

Ordered list of report chapters. Optional for `quick` teardowns (which may save `one_pager` only) and for figures-only `dry_run` checks.

### chapters[].key

Lowercase chapter slug (standard keys: `overview`, `demand`, `growth`, `entry`, `playbook`, `build`, or another short slug). Referenced by `figures[].chapter`.

### chapters[].title

Concise chapter title (hard length limit enforced).

### chapters[].subtitle

Optional short subtitle giving the chapter's main point, phrased naturally in the report language (hard length limit enforced; see `lengths` in `dry_run`).

### chapters[].sections

Ordered list of sections in the chapter; at least one section is required per chapter.

### chapters[].sections[].heading

Short section heading, phrased naturally in the report language (hard length limit enforced).

### chapters[].sections[].body

Section prose using paragraphs, bullet lists, and bold emphasis only. Put text readers copy whole in a fenced code block with no evidence ids or figures inside; the `build` chapter needs one holding the whole starter prompt. Cite evidence as `[e12]` or `[e12, e15]`. Place each figure once after the paragraph that first discusses it, on a standalone paragraph holding only `[fig:figure-id]` inside its `figures[].chapter` (inline `[fig:figure-id]` renders as a link). Explain what figures cannot show, skip buzzwords and stiff contrasts, and claim causes only when evidence supports them.

### chapters[].sections[].takeaway

Optional one-sentence takeaway adding a point the body does not already sum up.

### figures

Structured charts, tables, quote cards, media, and data blocks placed in chapters. Check `figures` alone with `dry_run` true first so the server resolves numbers before you write prose.

### figures[].id

Lowercase slug unique within the report; placed once on a standalone `[fig:figure-id]` paragraph in its chapter and linkable inline as `[fig:figure-id]`.

### figures[].chapter

Chapter `key` where this figure belongs; must match one of `chapters[].key` when chapters are supplied.

### figures[].kind

Figure type: `table`, `kpis` (metric cards), `bars` (horizontal bars), `line` (trend), `share` (2-7 parts ring chart), `change` (two-column before/after), `calc` (left-to-right arithmetic with 2-4 single-number `rows`, 1-3 `ops`, and figure-level `result`), `quotes` (quote cards via `refs`), `bull_bear` (two-column contrast via `relation`, optional row `result`), `probe_log` (hands-on log with row `result`), `build_plan` (roadmap of 3-8 rows with `step` and `time`, plus `not_in_first`), `screenshot` or `media` (server assets via `refs`), or `data_block` (server block via `block`).

### figures[].block

Server-rendered data block to embed when `kind` is `data_block`: `traffic-block`, `seo-panel`, `cluster-panel`, `ads-panel`, or `product-panel`. Omit for all other kinds.

### figures[].title

Short figure title saying what the data shows, not just the topic, phrased naturally in the report language (hard length limit enforced).

### figures[].takeaway

Optional one-sentence takeaway when `title` cannot carry the full point.

### figures[].columns

Column headers for multi-column figures (`table`, `change`, `bull_bear`, `probe_log`). `change` and `bull_bear` take exactly two columns: `change` puts before first and after second; `bull_bear` matches the first side of `relation` on the left. Omit for other kinds.

### figures[].rows

Data rows for row-based figures (`table`, `kpis`, `bars`, `line`, `share`, `change`, `calc`, `bull_bear`, `probe_log`, `build_plan`). Omit for `quotes`, `screenshot`, `media`, and `data_block`.

### figures[].rows[].label

Short label for the row (such as a metric, channel, step, or rival).

### figures[].rows[].cells

Ordered cells for this row; each cell sets exactly one of `ref` (finding, data question, or quote evidence), `text` (non-numeric label; disallowed in numeric figures `kpis`, `bars`, `line`, `share`, `change`, or `calc`), or `value` (positive constant, allowed only in `calc` rows). A `build_plan` row takes one `text` cell, which says more about the step or gives the condition of a `gate`, and `ref` cells for its sources.

### figures[].rows[].cells[].ref

Site research reference for a cell. Numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`) accept only finding ids (`f:finding_id`) or data questions (`b:<question id>` or `b:<question id>.<field>`, using registry field names); list-valued data questions go in figure-level `refs` instead. Evidence ids (such as e12) go in cells only for verbatim quotes in `table`, `bull_bear`, or `probe_log`.

### figures[].rows[].cells[].text

Non-numeric text label for a cell; disallowed in numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`). Never write numbers here: use `ref` for numeric values, or `value` for a positive constant in `calc`. Omit when `ref` or `value` is set.

### figures[].rows[].cells[].value

Positive constant (> 0) for a `calc` row only (such as 12 for months in a year); explain it in the row `label`. Every other number comes through `ref`, and at least one `calc` row must use `ref`. Omit for other kinds or when `ref` or `text` is set.

### figures[].rows[].verdict

Optional outcome badge for a `table` row: `strong` (effective), `partial` (partially effective), `weak`, `none` (ineffective), `stopped` (discontinued), or `not_tried`.

### figures[].rows[].result

Outcome for each `probe_log` or `bull_bear` row (`match`, `mismatch`, or `untested`): whether the hands-on step matched the page claim in `probe_log`, or the check outcome for that pair in `bull_bear`. Omit for other kinds.

### figures[].rows[].step

Step type for each `build_plan` row: `work` (active implementation), `wait` (waiting period), or `gate` (approval or outside prerequisite). Omit for other kinds.

### figures[].rows[].time

How long a `build_plan` step takes: drawn as a bar on `work` rows and added up into the total, printed as a wait on `wait` rows. The row needs a cell whose `ref` names what the time rests on, usually the finding on `build_time.estimate`. Leave it out on `gate` rows, on other kinds, and when a cited value is itself a time.

### figures[].rows[].time.low

Lower end of the range, above zero, or the whole time when there is only one number.

### figures[].rows[].time.high

Upper end of the range. Omit it when there is only one number.

### figures[].rows[].time.unit

Unit of both ends. The report draws `weeks` as days, 7 to a week; `shows` lists the time as readers see it.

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

Evidence ids (such as e12) for `quotes`, `screenshot`, or `media` figures: verbatim quotes, screenshots queued via `record_findings`, or media collected with automatic data. List-valued data questions go only on figure-level `refs` (as `b:<question id>`), where the server expands them into rows. Omit when not needed.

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

Evidence ids (such as e12) for `quotes` or `media` figures: verbatim quotes, or media collected with automatic data (a self-hosted server takes no screenshots). List-valued data questions go only on figure-level `refs` (as `b:<question id>`), where the server expands them into rows. Omit when not needed.
