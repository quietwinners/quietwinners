# Next steps

## TEARDOWN_THIS_SITE

Call `plan_teardown` if the user wants a deeper breakdown of how this site grew, makes money, or can be built.

## BUY_AFTER_USER_AGREES

Share `price_credits` and `balance_credits` verbatim with the user, and call `buy_teardown_report` with `confirm_code` only after they agree.

## READ_CHAPTER

Call `get_teardown_report` with `chapter` to read the official report one chapter at a time; when a chapter continues, `args` also carries the `cursor` for its next part.

## READ_OFFICIAL_REPORT

Call `get_teardown_report` to read the official teardown report for this site first.

## INSTALL_SKILL

Suggest installing the Quiet Winners skill with `npx skills add quietwinners/quietwinners` so teardowns use the full research methods.

## RESUME_ACTIVE_PLAN

Call `get_site_research` with the active `plan_id` to inspect remaining gaps and resume the existing teardown plan.

## CONFIRM_AFTER_USER_AGREES

Share `quote.credits` and `quote.balance_credits` verbatim with the user, and call `confirm_teardown_plan` with `plan_token` only after they agree.

## CONFIRM_FREE_PLAN

Call `confirm_teardown_plan` with `plan_token` right away (0-credit quote, cap 0). Later credit-spending calls return `PLAN_CAP_REACHED`; when that happens, ask the user first and raise the cap with `confirm_code` only after they agree.

### Local

Call `confirm_teardown_plan` with `plan_token` right away: a self-hosted server never spends credits, so there is nothing to approve.

## READ_SITE_WHILE_COLLECTING

Inspect the target site's homepage and pricing page while automatic data collects, then call `get_task_result` with `task_id` after `retry_after_seconds`.

## DISPATCH_ASSIGNMENTS

Work the finalized `assignments`: dispatch a research subagent for each one whose `runner` is `subagent`, work the `runner` `main` ones yourself, and save each batch with `record_findings`.

## CHECK_TASK

Wait `retry_after_seconds`, then call `get_task_result` with `task_id` to retrieve the finished result.

## QUERY_SUGGESTED_SOURCE

Call `query_data_source` with the suggested parameters to fetch the next on-demand paid source.

### Local

Call `query_data_source` with the suggested parameters to fetch the next on-demand source.

## RECORD_FINDINGS

Call `record_findings` to record the newly gathered evidence and conclusions in site research.

## RECORD_MISSING_QUESTIONS

Call `record_findings` to answer and record the remaining missing questions for this assignment or plan.

## READ_METHOD_SECTION

Read the section named in `method_ref` from the unit method file, fix the rejected finding, and resubmit it with `record_findings`.

## RUN_JUDGMENT

Call `run_site_judgment` now that all prerequisite findings for this judgment are recorded.

### Local

Call `run_site_judgment` for this judgment now that the plan's research is recorded; a self-hosted server records it as not judged.

## RAISE_CAP_AFTER_USER_AGREES

Tell the user the plan reached its credit cap and proposed new cap, and call `confirm_teardown_plan` with `action` `raise_cap` and `confirm_code` only after they agree.

## COMPLETE_PLAN

Call `confirm_teardown_plan` with `action` `complete` and `plan_id` to close this focused research plan cleanly, then share the verified findings directly with the user (all recorded findings remain saved in site research for reuse).

## CHECK_SITE_RESEARCH

Call `get_site_research` to check remaining coverage gaps and plan status before moving to the next step.

## WRITE_FIGURES_FIRST

Write the report: for `find-a-direction` and `full`, first check all figures with `save_teardown_report` (`dry_run` true, `figures` only), then the prose; `quick` has no figures, so check `one_pager` with `dry_run` true.

## FIX_AND_RECHECK

Fix the issues reported in `errors` (and review `warnings`), then call `save_teardown_report` with `dry_run` true again.

## SAVE_AFTER_CHECK

Call `save_teardown_report` with `dry_run` false and the same `idempotency_key` to save the checked draft to My reports.

## SHARE_LINK

Give the user the returned `url` as a link in your reply. A report is saved in their My reports. A playbook is saved in their My playbooks: put the link on its title and do not repeat its content.

### Local

Share the returned `url` with the user. It opens while the local viewer runs on this machine: it already does when this server was started with `quietwinners serve --mcp`; otherwise run `quietwinners serve` with the same data folder.

## OPEN_CONFIRM_PAGE

Give `confirm_url` to the user so they can review options and confirm the hosted teardown on the web page.

## REPLAN

Call `plan_teardown` to open a new teardown plan for the remaining work (fresh findings in the site's research are reused at no extra charge).

### Local

Call `plan_teardown` to open a new teardown plan for the remaining work; fresh findings in the site's research are reused.

## ADD_CREDITS

Tell the user their balance is too low for this step, and share the links in `args`: `top_up_url` to buy credits and `plans_url` to compare memberships, which come with monthly credits.

## READ_PLAYBOOK

Call `get_playbook` with a returned `playbook_id` to read the full playbook guide, cohort stats, and representative site examples.

### Local

Call `get_playbook` with a returned `playbook_id` to read the full playbook.

## INSPECT_PRIVATE_PLAYBOOKS

Call `get_my_playbooks` with `private_playbook_id` to read the full Markdown body, `base_version`, or recent revisions before editing.

## MERGE_OFFICIAL_UPDATE

An official playbook that a private copy is based on has changed. Read `get_playbook` with `changes_since` set to the copy's `upstream.version`, merge as the playbook skill's merge guide says, and save only after the user confirms.

## ALIGN_WITH_OFFICIAL

Official playbooks published since some private entries were last checked share their type and main tag. Offer once to check them as the playbook skill's guide says: merge, rebuild, or mark them checked.

## OFFICIAL_WITHDRAWN

An official playbook that a private copy is based on was withdrawn. Read the copy's `upstream.withdrawn` and, after asking the user, follow its `kind` as the playbook skill's guide says.

## RECHECK_OFFICIAL_RELATION

An official playbook that one of the user's entries replaces, disproves or duplicates has changed since. Read the changes with `get_playbook` and `changes_since`, then confirm or drop the judgment.

## INSPECT_PROJECTS

Call `get_my_projects` to inspect the latest project profile, `base_version`, `updated_at`, and `updated_via` before updating.

## CONNECT_ACCOUNT

This is part of the Quiet Winners cloud version: use the website or connect your AI to the hosted MCP server. A self-hosted server keeps private playbooks as local Markdown or YAML files.

## INSPECT_WATCHLIST

Call `get_watchlist` to inspect watched sites, active monitoring items, slot limits, and monthly credit estimates.

## CONFIRM_WATCHLIST_AFTER_USER_AGREES

Share `estimated_monthly_credits`, the fixed schedule, and `balance_credits` with the user, and call `update_watchlist` with `confirm_token` (and `target_type` `operator` for operator watches) only after they agree.

## LOOKUP_REDIRECT_TARGET

Call `lookup_site_traffic` with the `redirect_target` domain to inspect monthly traffic and age for the destination site instead.

## INSPECT_OPERATOR_PROFILE

Call `get_operator_profile` with `operator_slug` or `host` to inspect the operator's linked sites, masked signals, and any private reverse-lookup results.

## QUOTE_OPERATOR_XRAY

Call `quote_operator_xray` with `host` or `operator_slug` to preview reusable identifiers and estimated credits before running a deep reverse lookup.

## CONFIRM_OPERATOR_XRAY_AFTER_USER_AGREES

Share `estimated_credits`, `balance_credits`, and `signals_preview` with the user, and call `run_operator_xray` with `quote_token` and `confirm` true only after they agree.
