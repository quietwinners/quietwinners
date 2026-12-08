# save_teardown_report

## Title

Validate or save a teardown report

## Description

For the main agent (or writing subagent; research subagents must not call it): validate or save a teardown draft to the user's private Quiet Winners My Teardowns library. Spends no credits, never publishes or creates a share link, and does not require a complete teardown; slow calls return `pending` with `task_id` for `get_task_result`.

Run three passes: (1) submit only `figures` with `dry_run` true to verify refs and read resolved numbers in `shows`, (2) draft `one_pager` and `chapters` citing `[e12]` and `[fig:id]` and run a full `dry_run` true check to fix `errors` and `warnings`, then (3) save with `dry_run` false and share the returned `url`. Use `record_findings`, not this tool, for research findings.

Never put raw numbers in figure cells—use `ref` with evidence (e12), finding (`f:finding_id`), or a data question (`b:<question id>` or `b:<question id>.<field>`; list questions go in figure `refs` to expand); `text` is for labels only. `one_pager`, subtitles, and headings have hard limits (`DRAFT_HARD_LIMIT_EXCEEDED`); chapter overages warn (`SOFT_LIMIT_EXCEEDED`) and fail far past them. `dry_run` returns `checked` (`ok`, `errors`, `warnings`, `figures`, and `lengths` with part limits); saving returns `saved` (`teardown_id`, `url`). Reuse `idempotency_key` on retries.

Examples:
```json
{"plan_id":"plan_123","idempotency_key":"save-example-v1","dry_run":true,"figures":[{"id":"traffic","chapter":"growth","kind":"data_block","block":"traffic-block","title":"Search drives most visits"}]}
{"plan_id":"plan_123","idempotency_key":"save-example-v1","dry_run":false,"language":"en","one_pager":{"headline":"Template SEO drives self-serve growth.","why_it_grew":"Landing pages capture search demand [e4, e7].","channels":"Organic search leads; paid ads are minor [e5, e8].","revenue":"Estimated from traffic and pricing [e3, e9].","time_to_build":"A few weeks for a paid MVP [e10].","main_risk":"Reliance on search rankings [e5, e11]."}}
```

## Parameters

### idempotency_key

Caller-generated stable key (8-64 characters) for this report save. Reuse the exact same key when retrying after a timeout so the report is saved only once.

### dry_run

Set to true to validate without saving (returns `checked` with resolved `figures`, `errors`, `warnings`, and `lengths` showing each part's soft and hard limits). Pass only `figures` with `dry_run` true for the initial figure precheck; set to false for the final save.

### language

Report language as a BCP 47 tag (such as en or zh-Hans). Write the report in the user's language; omit to use the default.

### one_pager

One-page executive summary, required when saving (`dry_run` false). Keep each of the five fields to one or two sentences with at least one evidence id (`[e12]`) per factual sentence; do not cite evidence in `headline`, and never place `[fig:...]` tags in `one_pager`. Bracketed evidence ids do not count toward the combined length limit checked in `dry_run`.

### one_pager.headline

Single-sentence headline stating what the site is and the main takeaway (hard length limit enforced). Do not include evidence ids here; back its facts with evidence ids in the five fields below.

### one_pager.why_it_grew

One or two sentences explaining why the site gained traction.

### one_pager.channels

One or two sentences summarizing the primary acquisition channels.

### one_pager.revenue

One or two sentences summarizing revenue and its basis (verified, self-reported, or estimated).

### one_pager.time_to_build

One or two sentences estimating the effort required to build a first version.

### one_pager.main_risk

One or two sentences identifying the biggest dependency or risk.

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

Figure type matching the report layout: `table`, `kpis` (metric cards), `bars` (horizontal comparison), `line` (trend), `share` (2-7 parts as a ring chart), `change` (before/after), `calc` (left-to-right arithmetic using `rows` and `ops`), `quotes` (quote cards via `refs`), `bull_bear` (two-column contrast via `relation`), `probe_log` (hands-on log with `result`), `build_plan` (build roadmap with `step`), `screenshot` or `media` (server assets via `refs`), or `data_block` (server block via `block`).

### figures[].block

Server-rendered data block to embed when `kind` is `data_block`: `traffic-block`, `seo-panel`, `cluster-panel`, `ads-panel`, or `product-panel`. Omit for all other figure kinds.

### figures[].title

Short figure title stating the figure's conclusion, not just its topic (hard length limit enforced).

### figures[].takeaway

Optional single-sentence takeaway stating the figure's main point.

### figures[].columns

Column headers for tabular or multi-column figures (`table`, `bull_bear`, `probe_log`, `build_plan`). Omit for kinds without columns.

### figures[].rows

Data rows for row-based figures (`table`, `kpis`, `bars`, `line`, `share`, `change`, `calc`, `bull_bear`, `probe_log`, `build_plan`). Omit for `quotes`, `screenshot`, `media`, and `data_block`.

### figures[].rows[].label

Short label for the row (such as a metric, channel, step, or rival).

### figures[].rows[].cells

Ordered cells for this row; each cell must set either `ref` (for numeric or server-backed values) or `text` (for non-numeric labels), never both.

### figures[].rows[].cells[].ref

Dossier reference for numeric or server-backed values: evidence id (such as e12), finding id (`f:finding_id`), or a data question's latest dossier value (`b:<question id>` or `b:<question id>.<field>`, with field names matching the registry answer format; list-valued data questions cannot go in a cell `ref` and must be placed in figure-level `refs` for the server to expand into rows). The server resolves numbers; never put raw numbers in `text`.

### figures[].rows[].cells[].text

Non-numeric text label for a cell (never write numbers here—use `ref` for all numeric values). Omit when `ref` is set.

### figures[].rows[].cells[].value

Constant number for a `calc` row only (such as 12 for the months in a year), greater than 0; say what it is in the row `label`. Every other number comes through `ref`, and at least one `calc` row must use `ref`. Omit when `ref` or `text` is set.

### figures[].rows[].verdict

Optional outcome badge for a `table` row: `strong` (effective), `partial` (partially effective), `weak`, `none` (ineffective), `stopped` (discontinued), or `not_tried`.

### figures[].rows[].result

Hands-on verification outcome for each `probe_log` row: `match` (matches page claim), `mismatch` (contradicts page claim), or `untested`. Omit for other kinds.

### figures[].rows[].step

Step type for each `build_plan` row: `work` (active implementation), `wait` (waiting period), or `gate` (approval or prerequisite gate). Omit for other kinds.

### figures[].relation

Two-column contrast framing for `bull_bear` figures: `claim_vs_record`, `promise_vs_terms`, `for_vs_against`, `can_vs_cannot`, or `option_vs_option`. Omit for other kinds.

### figures[].ops

Arithmetic operators between consecutive `rows` in a `calc` figure (`+`, `-`, `*`, `/`), evaluated left to right. Omit for other kinds.

### figures[].result

Required for `calc` figures and omitted for every other kind: names the number the calculation produces and its unit. The server computes the value from `rows` and `ops`.

### figures[].result.label

What the computed number is, written for the reader in the report language (such as "Visits a year").

### figures[].result.unit

Unit of the computed number: `number` for plain counts, `percent` for a share, `currency_amount` for money (the currency comes from the inputs), or the time, size or traffic unit that fits.

### figures[].refs

Evidence ids (such as e12) for `quotes`, `screenshot`, or `media` figures—referencing quotes, screenshots queued via `record_findings`, or media collected with automatic data. List-valued data questions can only be placed on figure-level `refs` (as `b:<question id>`), where the server expands them into rows. Omit when not needed.

### include_scorecard

Set to true to render the five-dimension scorecard from the `scores` findings stored in the dossier. Omit or leave false if no scorecard was evaluated.
