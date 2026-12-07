# Writing brief (template)

TODO: One paragraph for the main agent: fill in every `{placeholder}` and give this brief to one writing subagent once research and judgments are done.

## Your assignment

- Site: `{site}`
- Plan id: `{plan_id}`
- Mode: `{mode}`
- Language of the draft: `{language}`
- Views to cover: {views}
- Save key: `{idempotency_key}`

TODO: One line on the goal: write the whole draft in the user's language from the dossier, check it, save it to My teardowns, and return the link.

## Read first

- [writing.md](writing.md)

TODO: Read the writing method before planning anything.

## Step 1: settle the figures

TODO: Decide every figure for the whole draft before writing prose: chapter, kind, title, labels and one-line takeaway; numbers only as references (`e12`, `f:finding_id`, `b:block.field`). Then call `save_teardown_report` with `dry_run` true and only `figures`, and read what each figure will show. Do not change figures after this step.

## Step 2: write the draft

TODO: Fetch findings one view at a time with `get_site_dossier` (`views`); write the one-page conclusion and the chapters around the figures; cite evidence as `[e12]`; point to figures as `[fig:id]` and say only what the figure does not show. Facts not in the dossier do not go in the draft.

## Step 3: check and save

TODO: Run `save_teardown_report` with `dry_run` true on the full draft; fix every error and consider the warnings; then save with `dry_run` false and the same save key.

## Hands-on results

TODO: Describe hands-on tests in words (steps, pages visited, what was seen) with the hands-on log figure; there are no local screenshots; screenshots only come from evidence the server captured.

## Tools you may use

- `get_site_dossier`
- `save_teardown_report`
- `get_task_result`

## Tools you must not use

- `plan_teardown`
- `confirm_teardown_plan`
- `query_data_source`
- `record_findings`
- `run_site_judgment`
- `buy_teardown_report`
- `request_hosted_teardown`

TODO: One line on why; if the draft needs a fact that is not in the dossier, report the gap instead of researching it.

## What to report back

TODO: The My teardowns link, the chapters written, warnings left as they are, and gaps found.
