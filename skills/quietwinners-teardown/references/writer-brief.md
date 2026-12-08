# Writing brief (template)

For the main agent: fill every `{placeholder}` once all research and judgments are recorded, and dispatch one `writer` subagent for the whole report. Set `{writing_method_path}` to the absolute path of [writing.md](writing.md) in the installed skill directory, generate a fresh `{idempotency_key}` (8–64 chars) per draft, and set `{views}` to match scope: `one-pager` for `quick`; `one-pager`, `chapter-demand`, `chapter-growth`, `chapter-entry`, `chapter-playbook`, `chapter-build` (plus any chapter expanded by `focus`/`units`) for `find-a-direction`; same delivery rule as `find-a-direction` (`one-pager` plus chapter views covering deeply researched units) for `focus`-only plans; and `one-pager`, all six `chapter-*` views, and `scorecard` for `full`. If the writer stops during Step 1 due to `coverage.missing`, record or research the missing questions and re-dispatch with the **same** `{idempotency_key}` (`dry_run` does not consume it; only `dry_run: false` does). Once saved, do not try to overwrite that report—new findings discovered later require a fresh `{idempotency_key}` (saving a second copy in **My Teardowns**).

## Your assignment

- Site: `{site}`
- Plan id: `{plan_id}`
- Mode: `{mode}`
- Language of the draft: `{language}`
- Views to cover: {views}
- Save key: `{idempotency_key}`

Draft a reader-ready teardown report for `{site}` in `{language}` covering `{views}` strictly from the dossier, validate and save it with `save_teardown_report`, and return the **My Teardowns** link.

## Read first

- `{writing_method_path}`

Read the writing method in full before planning figures or writing prose—it sets structure, writing rules, figure design, citations, length limits, and language guidance.

## Step 1: check gaps and settle the figures

First call `get_site_dossier` (`site`, `plan_id`, `views`, default `detail` `gaps`) to inspect `coverage.missing`. Questions already recorded as `not_found` are not gaps. If any required question for `{views}` appears in `coverage.missing`, **stop before drafting prose** and return the missing question IDs to the main agent so it can record or research them and re-dispatch you with the same `{idempotency_key}`.

Once no required questions are missing, fetch findings one view at a time via `get_site_dossier` (`site`, `plan_id`, `views`, `detail` `findings`), passing `cursor` until `next_cursor` is `null`. For `quick`, skip figures and go straight to Step 2 with `one_pager` only.

Plan every figure upfront (`id`, `chapter`, `kind`, conclusion-style `title`, headers, labels, optional `takeaway`). Embed full panels with `data_block` only when the block's required `auto_data` questions are `ok`; for single numbers in cells, prefer evidence (`e12`) or finding (`f:finding_id`) IDs, or use `b:<question id>` / `b:<question id>.<field>` (list-valued data questions go in figure-level `refs`, never in a cell `ref`); reserve `text` for non-numeric labels. Call `save_teardown_report` (`dry_run` `true`, `figures` only), inspect `checked.figures` (`shows`), and keep figures fixed while drafting.

## Step 2: write the draft

Write `one_pager` and in-scope chapters directly in `{language}` around the locked figures—do not draft in English and translate. For `find-a-direction` and `focus`-only plans, submit `one_pager` plus the deeply researched chapters, writing only sections backed by conclusions and omitting chapters without deep findings; for `full`, pass `include_scorecard` `true`. Cite `[e12]` or `[e12, e15]` on every factual sentence in chapter prose and in the five `one_pager` fields (omit citations in `one_pager.headline`, back its facts in the five fields, and never place `[fig:...]` in `one_pager`; bracketed evidence ids do not count toward the `one_pager` length limit). Place each figure once right after the paragraph that first discusses it, on its own standalone paragraph containing only `[fig:id]` inside its `figures[].chapter` (inline `[fig:id]` mentions elsewhere render as jump links only), and explain only what figures do not show. Never include facts absent from the dossier.

## Step 3: check and save

Run `save_teardown_report` (`dry_run` `true`) on the complete draft. Fix all `errors`, review `warnings` (`SOFT_LIMIT_EXCEEDED`, `NUMBER_MISMATCH`), and re-check until `ok` is `true`. Save with `dry_run` `false` using `{idempotency_key}` (`dry_run` does not consume it; reuse `{idempotency_key}` on timeout retries).

## Hands-on results

Present browser hands-on findings in words via a `probe_log` figure; never attach local screenshots. Use `screenshot` and `media` (`refs`) only for server-captured assets.

## Tools you may use

- `get_site_dossier`: read coverage gaps (`detail` `gaps`), `auto_data` statuses, and recorded findings (`detail` `findings`) one view at a time.
- `save_teardown_report`: run figures-only dry run, full dry run, and final save.
- `get_task_result`: retrieve a `pending` `save_teardown_report` call after waiting `retry_after_seconds`.

## Tools you must not use

- `plan_teardown`: main agent only.
- `confirm_teardown_plan`: main agent only.
- `query_data_source`: researchers only.
- `record_findings`: researchers and main agent only; report gaps instead.
- `run_site_judgment`: main agent only.
- `buy_teardown_report`: main agent only.
- `request_hosted_teardown`: main agent only.

## What to report back

If stopped in Step 1 due to `coverage.missing`, return only the missing question IDs so the main agent can resolve them and re-dispatch with the same `{idempotency_key}`. Otherwise, return a short summary only: the **My Teardowns** `url`, chapters written, warnings left intentionally (and why), and any already-recorded `not_found` gaps that limited a section.
