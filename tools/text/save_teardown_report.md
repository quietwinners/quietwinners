# save_teardown_report

## Title

Validate or save a teardown report

## Description

For the main agent or writing subagent (not research subagents): validate or save a draft to the user's private My reports on Quiet Winners. Applies to plans created with a `mode` (`quick`, `find-a-direction`, or `full`); `focus`-only plans without a `mode` cannot be saved as a teardown report (`INVALID_ARGUMENTS`) and should close via `confirm_teardown_plan` with `action` `complete` (or replan with a `mode` to save a full report reusing existing findings). Spends no credits and never publishes; slow calls return `pending` with `task_id` for `get_task_result`. Final save (`dry_run` false) completes the plan; record findings and judgments first. Unaccepted plans cannot save (`PLAN_CLOSED`); other `mode` plan states (including completed) can.

Four passes: (1) `dry_run` true with `figures` only to check refs and read `shows`; (2) `one_pager`-only `dry_run` to check its length; (3) full `dry_run` true to fix `errors` and review `warnings`; (4) `dry_run` false to save and get `url` and `spent_credits`. Note unfillable gaps (failed auto-data, unrunnable judgments, admission gaps) in reader terms where needed and save; they stay in `coverage.missing` and `warnings`. Use `record_findings` for research.

No raw numbers in cells: numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`) take `f:` or `b:` `ref` (plus positive `value` constants on `calc` rows; lists go in `refs`). Evidence ids (e12) in cells quote in `table`, `bull_bear`, or `probe_log`; `text` is for labels. Verify prose numbers yourself (not server-checked). Hard limits (`DRAFT_HARD_LIMIT_EXCEEDED`) cap `one_pager`, subtitles, and headings; chapters warn (`SOFT_LIMIT_EXCEEDED`) and fail past 5x the soft limit. Reuse `idempotency_key` on retries.

Examples:
```json
{"plan_id":"plan_123","idempotency_key":"save-example-v1","dry_run":true,"figures":[{"id":"traffic","chapter":"growth","kind":"data_block","block":"traffic-block","title":"Search drives most visits"}]}
{"plan_id":"plan_123","idempotency_key":"save-example-v1","dry_run":false,"language":"en","one_pager":{"headline":"Template SEO drives self-serve growth.","why_it_grew":"Landing pages capture search demand [e4, e7].","channels":"Organic search leads; paid ads are minor [e5, e8].","revenue":"Estimated from traffic and pricing [e3, e9].","time_to_build":"A few weeks for a paid MVP [e10].","main_risk":"Reliance on search rankings [e5, e11]."}}
```

## Parameters

### idempotency_key

Caller-generated stable key (8-64 characters) for this report save. Reuse the exact same key when retrying after a timeout so the report is saved only once.

### dry_run

Set to true to validate without saving (returns `checked` with resolved `figures`, `errors`, `warnings` including any remaining gaps, and `lengths` showing each part's soft and hard limits). Pass only `figures` with `dry_run` true for the initial figure precheck, or only `one_pager` to check its length; set to false for the final save, which marks the plan completed.

### language

Report language as a BCP 47 tag (such as en or zh-Hans). Write the report in the user's language; omit to use the default.

### one_pager

One-page executive summary, required when saving (`dry_run` false). Keep the headline under 20 words and each of the five fields to one sentence of about 30 words (30 and 65 characters in Chinese, 50 and 80 characters in Japanese, 15 and 22 words in Korean) so the whole summary fits the combined limit of 200 words (440 characters in Chinese, 570 characters in Japanese, 150 words in Korean, 230 words in Spanish, 230 words in Portuguese), with at least one evidence id (`[e12]`) per factual sentence; do not cite evidence in `headline`, and never place `[fig:...]` tags in `one_pager`. Bracketed evidence ids do not count toward the combined length limit checked in `dry_run`.

### one_pager.headline

Single-sentence headline stating what the site is and the main takeaway (hard length limit enforced). Do not include evidence ids here; back its facts with evidence ids in the five fields below.

### one_pager.why_it_grew

One sentence explaining why the site gained traction.

### one_pager.channels

One sentence summarizing the primary acquisition channels.

### one_pager.revenue

One sentence summarizing revenue and its basis (verified, self-reported, or estimated).

### one_pager.time_to_build

One sentence estimating the effort required to build a first version.

### one_pager.main_risk

One sentence identifying the biggest dependency or risk.

### chapters

Ordered list of report chapters. Optional for `quick` teardowns (which may save `one_pager` only) and for figures-only `dry_run` checks.

### chapters[].key

Lowercase chapter slug (use standard keys `overview`, `demand`, `growth`, `entry`, `playbook`, `build`, or another short slug). Referenced by `figures[].chapter`.

### chapters[].title

Concise chapter title (hard length limit enforced).

### chapters[].subtitle

Optional short subtitle clarifying the chapter's focus (hard length limit enforced; see `lengths` in `dry_run`).

### chapters[].sections

Ordered list of sections within the chapter; at least one section is required per chapter.

### chapters[].sections[].heading

Short section heading (hard length limit enforced).

### chapters[].sections[].body

Section prose using only paragraphs, bullet lists, and bold emphasis. Cite evidence as `[e12]` or `[e12, e15]`. Place each figure once right after the paragraph that first discusses it as a standalone paragraph containing only `[fig:figure-id]` inside its `figures[].chapter` (inline `[fig:figure-id]` mentions render as links); explain what the figures do not show directly.

### chapters[].sections[].takeaway

Optional single-sentence takeaway summarizing the section.

### figures

Structured charts, tables, quote cards, media, and data blocks placed in chapters. Validate `figures` alone with `dry_run` true first so the server resolves all numbers before you draft prose.

### figures[].id

Lowercase slug uniquely identifying this figure within the report; placed once on its own standalone `[fig:figure-id]` paragraph in its chapter and linkable inline as `[fig:figure-id]`.

### figures[].chapter

Chapter `key` where this figure belongs; must match one of `chapters[].key` when chapters are supplied.

### figures[].kind

Figure type matching the report layout: `table`, `kpis` (metric cards), `bars` (horizontal bars), `line` (trend), `share` (2-7 parts ring chart), `change` (two-column before/after), `calc` (left-to-right arithmetic with 2-4 single-number `rows`, 1-3 `ops`, and figure-level `result`), `quotes` (quote cards via `refs`), `bull_bear` (two-column contrast via `relation`, optional row `result`), `probe_log` (hands-on log with row `result`), `build_plan` (roadmap with row `step`), `screenshot` or `media` (server assets via `refs`), or `data_block` (server block via `block`).

### figures[].block

Server-rendered data block to embed when `kind` is `data_block`: `traffic-block`, `seo-panel`, `cluster-panel`, `ads-panel`, or `product-panel`. Omit for all other figure kinds.

### figures[].title

Short figure title stating the figure's conclusion, not just its topic (hard length limit enforced).

### figures[].takeaway

Optional single-sentence takeaway stating the figure's main point.

### figures[].columns

Column headers for multi-column figures (`table`, `change`, `bull_bear`, `probe_log`, `build_plan`). `change` and `bull_bear` take exactly two columns: `change` puts "before" first and "after" second; `bull_bear` puts the left column first and right column second, with the left matching the first side of `relation`. Omit for other kinds.

### figures[].rows

Data rows for row-based figures (`table`, `kpis`, `bars`, `line`, `share`, `change`, `calc`, `bull_bear`, `probe_log`, `build_plan`). Omit for `quotes`, `screenshot`, `media`, and `data_block`.

### figures[].rows[].label

Short label for the row (such as a metric, channel, step, or rival).

### figures[].rows[].cells

Ordered cells for this row; each cell sets exactly one of `ref` (finding, data question, or quote evidence), `text` (non-numeric label; not allowed in numeric figures `kpis`, `bars`, `line`, `share`, `change`, or `calc`), or `value` (positive constant, allowed only in `calc` rows).

### figures[].rows[].cells[].ref

Site research reference for a cell. Numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`) accept only finding ids (`f:finding_id`) or data questions (`b:<question id>` or `b:<question id>.<field>`, using registry field names); list-valued data questions cannot go in a cell `ref` and must go in figure-level `refs` to expand into rows. Evidence ids (such as e12) go in cells only to cite verbatim quotes in `table`, `bull_bear`, or `probe_log` figures.

### figures[].rows[].cells[].text

Non-numeric text label for a cell; not allowed in numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`). Never write numbers here: use `ref` for numeric values, or `value` for a positive constant in a `calc` row. Omit when `ref` or `value` is set.

### figures[].rows[].cells[].value

Positive constant number (> 0) for a `calc` row only (such as 12 for months in a year); explain what it represents in the row `label`. Every other number comes through `ref`, and at least one `calc` row must use `ref`. Omit for other figure kinds or when `ref` or `text` is set.

### figures[].rows[].verdict

Optional outcome badge for a `table` row: `strong` (effective), `partial` (partially effective), `weak`, `none` (ineffective), `stopped` (discontinued), or `not_tried`.

### figures[].rows[].result

Verification outcome for each `probe_log` or `bull_bear` row (`match`, `mismatch`, or `untested`): whether the hands-on step matched the page claim in `probe_log`, or the verification result for that pair in `bull_bear`. Omit for other kinds.

### figures[].rows[].step

Step type for each `build_plan` row: `work` (active implementation), `wait` (waiting period), or `gate` (approval or prerequisite gate). Omit for other kinds.

### figures[].relation

Two-column contrast framing for `bull_bear` figures: `claim_vs_record`, `promise_vs_terms`, `for_vs_against`, `can_vs_cannot`, or `option_vs_option`. Omit for other kinds.

### figures[].ops

One to three arithmetic operators (`+`, `-`, `*`, `/`) between consecutive `rows` in a `calc` figure, evaluated left to right. Always one fewer than `rows` (2-4 rows, each with one `ref` or positive constant `value` cell, and at least one `ref` row). Omit for other kinds.

### figures[].result

Required for `calc` figures and omitted for all other kinds: sets the reader-facing `label` and `unit` for the number the server computes from `rows` and `ops`.

### figures[].result.label

Reader-facing name for the computed number in the report's `language` (such as "Annual visits" or "Visits per team member").

### figures[].result.unit

Display unit for the computed number: `number` for plain counts, `people` or `visits_per_month` for headcount and traffic, `percent`, `percentage_points`, or `multiple` for shares and ratios, `currency_amount` for money (currency comes from the inputs), or the matching time (`milliseconds`, `seconds`, `minutes`, `hours`, `days`, `months`, `years`, `age`) or size (`megabytes`, `gigabytes`) unit.

### figures[].refs

Evidence ids (such as e12) for `quotes`, `screenshot`, or `media` figures: verbatim quotes, screenshots queued via `record_findings`, or media collected with automatic data. List-valued data questions can only be placed on figure-level `refs` (as `b:<question id>`), where the server expands them into rows. Omit when not needed.

### include_scorecard

Set to true to render the five-dimension scorecard from the `scores` findings stored in site research. Omit or leave false if no scorecard was evaluated.

## Local parameters

### figures[].refs

Evidence ids (such as e12) for `quotes` or `media` figures: verbatim quotes, or media collected with automatic data (a self-hosted server takes no screenshots). List-valued data questions can only be placed on figure-level `refs` (as `b:<question id>`), where the server expands them into rows. Omit when not needed.
