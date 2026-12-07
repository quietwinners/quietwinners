# Writing brief (template)

For the main agent: fill every `{placeholder}` once all research assignments and judgments are recorded, and dispatch one `writer` subagent for the entire report so voice and structure stay consistent. Set `{views}` to match the mode: `one-pager` for `quick`; `one-pager` plus the chapters deeply researched in this plan for `find-a-direction`; and `one-pager`, all six chapters, and `scorecard` for `full`.

## Your assignment

- Site: `{site}`
- Plan id: `{plan_id}`
- Mode: `{mode}`
- Language of the draft: `{language}`
- Views to cover: {views}
- Save key: `{idempotency_key}`

Draft a reader-ready teardown report for `{site}` in `{language}` covering `{views}` strictly from the dossier, validate it with `save_teardown_report`, save it to **My teardowns**, and return the link.

## Read first

- [writing.md](writing.md)

Read the full writing method before selecting figures or drafting prose—it sets report structure, prose rules, figure design, citation format, length guidelines, and language conventions.

## Step 1: settle the figures

Fetch findings one view at a time with `get_site_dossier` (`site`, `plan_id`, `views`, `detail` `findings`) rather than pulling the whole dossier at once. Decide every figure for the whole report before writing any prose: `id`, `chapter`, `kind`, a conclusion-style `title` stating the takeaway the figure makes (not merely what it depicts), column headers, row labels, and optional one-line `takeaway`. Never put raw numbers in figure cells—reference numeric and server-backed values only via `ref` (`e12`, `f:finding_id`, or `b:block.field`) and reserve `text` for non-numeric labels. Call `save_teardown_report` with `dry_run` `true` and `figures` only, inspect `checked.figures` (`shows`) to see what the server renders for each figure, and keep the figure set fixed while drafting.

## Step 2: write the draft

Write `one_pager` and the chapters in `{views}` directly in `{language}` around the locked figures—do not draft in English first and translate. For `find-a-direction`, write only sections supported by recorded findings and omit any chapter without deep findings; for `full`, pass `include_scorecard` `true` so the server renders recorded scores instead of writing scores manually. Cite evidence as `[e12]` or `[e12, e15]`, place `[fig:id]` where the reader should see each figure, and explain only what the figure does not show directly. Never include facts absent from the dossier; report missing facts to the main agent so it can research and record them.

## Step 3: check and save

Run `save_teardown_report` with `dry_run` `true` on the complete draft (`one_pager`, `chapters`, `figures`, `language`, and `include_scorecard` when in scope). Fix every item in `errors`, review `warnings` (such as `SOFT_LIMIT_EXCEEDED` or `NUMBER_MISMATCH`), and re-run `dry_run` `true` until `ok` is `true`. Then save with `dry_run` `false` using `{idempotency_key}`—reuse that exact key on any timeout retry so only one report is stored.

## Hands-on results

Present browser hands-on findings in words (steps taken, pages visited, outputs, and paywall triggers) using a `probe_log` figure; do not attach local screenshots. Use `screenshot` and `media` figures (`refs`) only for assets captured by the server (automatic captures, public page captures queued with `screenshot` `true`, ad creatives, or app store media).

## Tools you may use

- `get_site_dossier`: read recorded findings and `auto_data` statuses one view at a time.
- `save_teardown_report`: run the figures-only dry run, full-draft dry run, and final save to **My teardowns**.
- `get_task_result`: retrieve a `pending` `save_teardown_report` result after waiting `retry_after_seconds`.

## Tools you must not use

- `plan_teardown`: owned by the main agent; the writer works only from an existing plan.
- `confirm_teardown_plan`: owned by the main agent; confirming, cancelling, or raising caps requires user approval.
- `query_data_source`: owned by research subagents; the writer does not run new paid queries.
- `record_findings`: owned by researchers and the main agent; report any dossier gap instead of adding findings here.
- `run_site_judgment`: owned by the main agent; all judgments are already recorded before drafting starts.
- `buy_teardown_report`: owned by the main agent; purchasing reports requires user approval.
- `request_hosted_teardown`: owned by the main agent; hosted orders are initiated separately with the user.

## What to report back

Return a short summary only: the **My teardowns** `url`, the chapters written, any remaining `warnings` left intentionally (and why), and any dossier gaps that prevented covering a section.
