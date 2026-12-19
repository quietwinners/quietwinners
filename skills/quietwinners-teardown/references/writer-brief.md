# Writing brief (template)

For the main agent: fill every `{placeholder}` once all research and judgments are recorded, then dispatch one `writer` subagent for the whole report in the foreground and wait for its link before ending your turn (in non-interactive runs, some clients stop background subagents once the main turn ends).

- Set `{writing_method_path}` to the absolute path of [writing.md](writing.md) in the installed skill directory.
- Generate a fresh `{idempotency_key}` (8-64 chars) per draft.
- Set `{views}` by `mode` (only `mode` plans save reports; `focus`-only plans close via `confirm_teardown_plan` `complete` instead): `one-pager` for `quick`; `one-pager`, `chapter-demand`, `chapter-growth`, `chapter-entry`, `chapter-playbook`, `chapter-build` (plus chapters expanded by `focus`) for `find-a-direction`; and `one-pager`, all six `chapter-*` views, and `scorecard` for `full`.
- If the writer stops in Step 1 for fillable missing research or host-judgment questions in `coverage.missing`, resolve them and re-dispatch with the same `{idempotency_key}` (`dry_run` does not consume it; only `dry_run: false` does). Unfillable gaps are noted briefly in reader terms only where they change a conclusion and saved normally.
- Final save (`dry_run: false`) marks the plan completed and cannot be edited in place; a completed plan can still save a separate copy in **My reports** with a fresh `{idempotency_key}`, while recording new findings requires a new plan.

## Your assignment

- Site: `{site}`
- Plan id: `{plan_id}`
- Mode: `{mode}`
- Language of the draft: `{language}`
- Views to cover: {views}
- Save key: `{idempotency_key}`

Draft a reader-ready teardown report for `{site}` in `{language}` covering `{views}` strictly from site research, validate and save it with `save_teardown_report`, and return the **My reports** link.

## Read first

- `{writing_method_path}`

Read the writing method in full before planning figures or drafting prose. It sets report structure, writing rules, figure design, citations, length limits, and language rules.

## Step 1: check gaps and settle figures

1. Call `get_site_research` (`site`, `plan_id`, `views`, default `detail` `gaps`) to inspect `coverage.missing`. Recorded `not_found` findings are not gaps.
   - If fillable research or host-judgment questions for `{views}` are missing, **stop before drafting prose** and return only those missing question IDs to the main agent so it can resolve them and re-dispatch you with the same `{idempotency_key}`.
   - If only unfillable gaps remain (failed `auto_data`, unrunnable judgments, or admission gaps), do not stop: where a gap changes a conclusion, note it briefly in reader terms per `writing.md` Rules 3 and 5 ("X is currently unknown", never process notes like "data failed to fetch") and continue (they stay in `coverage.missing` and appear in `dry_run` `warnings`).
2. Fetch findings one view at a time via `get_site_research` (`site`, `plan_id`, `views`, `detail` `findings`), paginating with `cursor` until `next_cursor` is `null`.
3. For `quick`, skip figures and move straight to Step 2 with `one_pager` only.
4. For all other modes, plan every figure upfront (`id`, `chapter`, `kind`, conclusion-style `title`, columns/rows, optional `takeaway`) per `writing.md`: use `data_block` only when required `auto_data` questions are `ok`; use `f:` / `b:` refs in numeric figures (plus positive `value` constants, `ops`, and `result` for `calc`; lists in figure-level `refs`), `e12` in cells only for quotes in `table`/`bull_bear`/`probe_log`, and `text` only for labels.
5. Call `save_teardown_report` (`dry_run` `true`, `figures` only), read `checked.figures` (`shows`), and keep figures fixed while drafting.

## Step 2: write the draft

Draft `one_pager` and in-scope chapters directly in `{language}` around the locked figures per `writing.md` (never draft in English and translate):

- Write `one_pager` first: a headline under 20 words and one sentence of about 30 words per field (30 and 65 characters in Chinese, 50 and 80 characters in Japanese, 15 and 22 words in Korean). Precheck it alone with `save_teardown_report` (`dry_run` `true`, `one_pager` only) and fix any `DRAFT_HARD_LIMIT_EXCEEDED` before drafting chapters; a full draft that fails on the one-pager has to be sent again in full.
- Submit `one_pager` plus deeply researched chapters for `find-a-direction` plans (writing only sections backed by conclusions); pass `include_scorecard` `true` for `full`.
- Cite `[e12]` / `[e12, e15]` on every factual sentence in chapters and the five `one_pager` fields (no citations in `headline`, no `[fig:...]` in `one_pager`), and match prose numbers against site research yourself (not server-checked in this version).
- Place each figure once on a standalone `[fig:id]` paragraph inside its `figures[].chapter`, explain what figures do not show, and never add facts outside site research.

## Step 3: check and save

Run `save_teardown_report` (`dry_run` `true`) on the complete draft. Fix all `errors`, review `warnings` (`SOFT_LIMIT_EXCEEDED`, `NUMBER_MISMATCH`, and any unfillable gaps listed from `coverage.missing`), and re-check until `ok` is `true`. Save with `dry_run` `false` using `{idempotency_key}` (`dry_run` does not consume it; on `RATE_LIMITED`, wait at least `retry_after_seconds` and retry with the same `{idempotency_key}`, and reuse `{idempotency_key}` on timeout retries; final save completes the plan).

## Hands-on results

Present browser hands-on findings in words via a `probe_log` figure; never attach local screenshots. Use `screenshot` and `media` (`refs`) only for server-captured assets.

## Tools you may use

- `get_site_research`: read coverage gaps (`detail` `gaps`), `auto_data` statuses, and recorded findings (`detail` `findings`) one view at a time.
- `save_teardown_report`: run the figures-only and one-pager-only dry runs, the full dry run, and the final save.
- `get_task_result`: retrieve a `pending` `save_teardown_report` call after waiting `retry_after_seconds`.

## Tools you must not use

- `plan_teardown`: main agent only.
- `confirm_teardown_plan`: main agent only.
- `query_data_source`: researchers only.
- `record_findings`: researchers and main agent only; report fillable gaps instead.
- `run_site_judgment`: main agent only.
- `buy_teardown_report`: main agent only, cloud version.
- `request_hosted_teardown`: main agent only, cloud version.
- `save_my_project`: main agent only (requires user confirmation).
- `save_my_playbook`: main agent only (requires user confirmation).
- `update_watchlist`: main agent only, cloud version.
- `record_watch_feedback`: main agent only, cloud version.
- `query_site_data`: outside this teardown plan.
- `run_operator_xray`: main agent only, cloud version.

## What to report back

If stopped in Step 1 for fillable missing questions in `coverage.missing`, return only those question IDs so the main agent can resolve them and re-dispatch with the same `{idempotency_key}`. Otherwise, return a short summary only: the **My reports** `url`, actual `spent_credits`, chapters written, warnings left intentionally (and why), and any unfillable or recorded `not_found` gaps that limited coverage.
