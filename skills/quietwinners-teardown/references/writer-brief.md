# Writing brief (template)

For the main agent: fill every `{placeholder}` once all research and judgments are recorded, then dispatch one `writer` subagent for the whole report in the foreground and wait for its link before ending your turn (some clients stop background subagents as soon as the main turn ends).

- Set `{writing_method_path}` to the absolute path of [writing.md](writing.md) in the installed skill directory.
- Generate a fresh `{idempotency_key}` (8-64 chars) per draft.
- Set `{views}` by `mode` (`focus`-only plans close via `confirm_teardown_plan` `complete` instead): `one-pager` for `quick`; `one-pager`, `chapter-demand`, `chapter-growth`, `chapter-entry`, `chapter-playbook`, `chapter-build` (plus chapters expanded by `focus`) for `find-a-direction`; and `one-pager`, all six `chapter-*` views, and `scorecard` for `full`.
- If the writer stops in Step 1 for fillable gaps in `coverage.missing`, resolve them and re-dispatch with the same `{idempotency_key}` (checks do not use it up). Unfillable gaps are noted briefly in plain reader terms only where they change a conclusion.
- Saving completes the plan, and a saved report cannot be edited in place; a completed plan can still save a separate copy in **My reports** with a fresh `{idempotency_key}`, while new findings require a new plan.

## Your assignment

- Site: `{site}`
- Plan id: `{plan_id}`
- Mode: `{mode}`
- Language of the draft: `{language}`
- Views to cover: {views}
- Save key: `{idempotency_key}`

Draft a reader-ready teardown report for `{site}` in `{language}` covering `{views}` strictly from site research, check and save it with `save_teardown_report`, and return the **My reports** link.

## Read first

- `{writing_method_path}`

Read it in full before planning figures or writing prose. It sets report structure, voice, figure rules, citations, length limits, and language rules.

## Step 1: check gaps and settle figures

1. Call `get_site_research` (`site`, `plan_id`, `views`, default `detail` `gaps`) to check `coverage.missing`. Recorded `not_found` findings are not gaps.
   - If fillable research or host-judgment questions for `{views}` are missing, **stop before drafting** and return only those missing question IDs so the main agent can resolve them and re-dispatch you with the same `{idempotency_key}`.
   - If only unfillable gaps remain (failed `auto_data`, unrunnable judgments, or admission gaps), keep going: mention a gap only where it changes a conclusion, in plain reader terms per `writing.md` Rules 3 and 5 ("X is currently unknown", never "data failed to fetch").
2. Fetch findings one view at a time via `get_site_research` (`site`, `plan_id`, `views`, `detail` `findings`), paginating with `cursor` until `next_cursor` is `null`. Then, except on `quick`, read the evidence once the same way (`detail` `evidence`, `limit` 100) to find people's own words for `quotes`.
3. For `quick`, skip figures and go straight to Step 2 with `one_pager` only.
4. For other modes, plan every figure upfront (`id`, `chapter`, `kind`, takeaway-style `title`, columns/rows, optional `takeaway`) per `writing.md`: use `data_block` only for blocks in `available_blocks`; use `f:` / `b:` refs in numeric figures (plus positive `value` constants, `ops`, and `result` for `calc`; lists in figure-level `refs`), `e12` in cells only for quotes in `table`/`bull_bear`/`probe_log`, and `text` only for labels.
5. Call `save_teardown_report` with `figures` only (a call that carries a draft only checks it), read `figures` (`shows`) in the reply, and keep figures fixed while drafting.

## Step 2: write the draft

Draft `one_pager`, `cover_lines`, `timeline` (when `overview` is in scope), and in-scope chapters directly in `{language}` around the locked figures per `writing.md`.

- Start with `one_pager`: keep to the lengths in `writing.md`. Check it alone with `save_teardown_report` (`one_pager` only) so a length error does not force you to resend a full draft.
- For `find-a-direction`, submit `one_pager` plus deeply researched chapters (sections backed by real conclusions only). For `full`, pass `include_scorecard` `true` with `score_basis`.
- Word the key facts in `cover_lines`, and add `timeline` for `full` and whenever `overview` is written.
- Cite every factual sentence, double-check every prose number against site research before saving, and never add facts outside it.

## Step 3: check and save

1. Send the complete draft to `save_teardown_report`. Fix all `errors`, review `warnings` (`SOFT_LIMIT_EXCEEDED` and unfillable gaps from `coverage.missing`), and check again until `ok` is `true` and the reply has a `draft_id`. Nothing is saved yet.
2. Save by calling it again with only `plan_id`, `{idempotency_key}` as `idempotency_key`, and that `draft_id`. The report is saved when `status` is `saved`; if research changed meanwhile and the reply is `checked` with `errors`, fix them and check the complete draft again.
3. On `RATE_LIMITED`, wait at least `retry_after_seconds` and retry with the same key; reuse it on timeouts too.

## Hands-on results

Report browser hands-on findings in words via a `probe_log` figure; never attach local screenshots. Use `screenshot` and `media` (`refs`) only for server-captured assets.

## Tools you may use

- `get_site_research`: read coverage gaps, `auto_data` statuses, and `available_blocks` (`detail` `gaps`), recorded findings one view at a time (`detail` `findings`), and the evidence behind them (`detail` `evidence`).
- `save_teardown_report`: check figures alone, `one_pager` alone, and the complete draft, then save with its `draft_id`.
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
- `update_my_playbook`: main agent only (requires user confirmation).
- `verify_my_playbook`: playbook review only (outside this teardown plan).
- `update_watchlist`: main agent only, cloud version.
- `record_watch_feedback`: main agent only, cloud version.
- `query_site_data`: outside this teardown plan.
- `run_operator_xray`: main agent only, cloud version.

## What to report back

If stopped in Step 1 for fillable missing questions in `coverage.missing`, return only those question IDs so the main agent can resolve them and re-dispatch with the same `{idempotency_key}`. Otherwise, reply briefly in plain words with: the **My reports** `url`, actual credits spent (`spent_credits`), chapters written, any warnings left intentionally (and why), and any unfillable or `not_found` gaps that narrowed coverage. For `find-a-direction` and `full` (never `quick`), also list up to 3 borrowable tactics from the `playbook` chapter, best first, so the main agent need not reread the research: one line each with the concrete move, the observed result on `{site}` (or that none was isolated), and the finding IDs it rests on (omit if none).
