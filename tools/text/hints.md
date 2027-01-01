# Next steps

## TEARDOWN_THIS_SITE

Call `plan_teardown` if the user wants a deeper look at how this site grew, makes money, or can be built.

## BUY_AFTER_USER_AGREES

In the question you ask the user, not in the text before it, give the exact `price_credits` and `balance_credits` in plain words. Call `buy_teardown_report` with `confirm_code` only after they agree.

## READ_CHAPTER

Call `get_teardown_report` with `chapter` to read the official report one chapter at a time; when a chapter continues, pass the `cursor` from `args` for the next part.

## READ_OFFICIAL_REPORT

Call `get_teardown_report` when the user wants to read, preview, or unlock this site's official teardown report.

## INSTALL_SKILL

When the teardown is done, tell the user that the Quiet Winners skill has the full research methods and that `npx skills add quietwinners/quietwinners` adds it. Run that only if they ask you to.

## READ_TOOL_GUIDE

How to do this well is in the files of the Quiet Winners skill. Without the skill, read this guide once before you go on.

## OFFER_FEEDBACK

If the user still ends up without what they asked for, close your answer by offering to tell the Quiet Winners team: show the sentence, and call `send_feedback` only after a yes. Skip it if it works out, or if you asked before.

## ASK_ABOUT_UNFINISHED

Unless the user just chose, ask before you confirm, even at 0 credits, with where it stands, price and balance in the question itself: finish it here, start over (`start_over`), or leave it to the other conversation if active minutes ago.

### Local

Unless the user just chose, ask before you confirm, with where it stands in the question itself: finish it here, start over (`start_over`), or leave it to the other conversation if active minutes ago. There is no price or balance to give.

## CONFIRM_AFTER_USER_AGREES

In the question you ask the user, not in the text before it, give the exact `quote.credits`, `quote.max_credits`, `quote.balance_credits` and minutes in plain words. Call `confirm_teardown_plan` with `plan_token` only after they agree.

## CONFIRM_FREE_PLAN

Call `confirm_teardown_plan` with `plan_token` right away (0-credit quote, cap 0). Later paid calls return `PLAN_CAP_REACHED`; when that happens, ask the user before raising the cap with `confirm_code`.

### Local

Call `confirm_teardown_plan` with `plan_token` right away: a self-hosted server spends no credits, so nothing needs approval.

## READ_SITE_WHILE_COLLECTING

Read the target site's homepage and pricing page while automatic data collects, then call `get_task_result` with `task_id`.

## DISPATCH_CARDS

Hand out every card nothing holds back at the same time: one research subagent per card with `runner` `subagent`, the rest yourself. Each card starts from `get_site_research` with `detail` `card` and its card name.

## READ_WHAT_CHANGED

When the next card returns, read the overview with these `args`: it lists only the answers recorded since this one. Leave `since` out to read all of it again, as after compaction.

## READ_CARD_EVIDENCE

Read this once before you research: the quotes behind the answers in `inputs`, to cite by number. With these `args` it leaves out what the card has no use for; follow `next_cursor` if there is one.

## CHECK_TASK

Work on something that does not need this result first; with nothing else to do, call `get_task_result` with `task_id`, which waits until the result is there.

## QUERY_SUGGESTED_SOURCE

Call `query_data_source` with the suggested parameters to fetch the next on-demand paid source.

### Local

Call `query_data_source` with the suggested parameters to fetch the next on-demand source.

## UPLOAD_IMAGES

Send only the screenshots you listed, each with `curl -sS -X PUT -H "Content-Type: <content_type>" --data-binary @<file> "<upload_url>"`, and cite the `evidence_id` it prints. If that is blocked or declined, go on with the written steps.

## RECORD_MISSING_QUESTIONS

Call `record_findings` to answer and save the research items still listed as `missing`.

## READ_METHOD_SECTION

Read the `method_ref` section in the unit method file, fix the rejected finding, and resubmit it with `record_findings`.

## RUN_JUDGMENT

Call `run_site_judgment` now that every prerequisite finding for this judgment is recorded.

### Local

Call `run_site_judgment` for this judgment now that the plan's research is recorded; a self-hosted server marks it unjudged.

## RAISE_CAP_AFTER_USER_AGREES

The plan hit its credit cap. In the question you ask the user, not in the text before it, say what it spent, its cap and the proposed one. Call `confirm_teardown_plan` with `action` `raise_cap` and `confirm_code` only after they agree.

## COMPLETE_PLAN

Call `confirm_teardown_plan` with `action` `complete` and `plan_id` to close this focused plan, then share the findings directly in chat (recorded findings stay saved in site research).

## CHECK_SITE_RESEARCH

Call `get_site_research` to check remaining gaps and plan status before moving on.

## WRITE_FIGURES_FIRST

Write the report: for `full`, check `figures` alone with `save_teardown_report` before drafting prose, then add the rest to that `draft_id`; for `quick`, check `one_pager`. A call that carries a draft only checks it.

## FIX_AND_RECHECK

Fix every item in `errors` and review `warnings`: call `save_teardown_report` with this `draft_id` and only what changes (the chapter, the figure, or `edits` of single passages).

## SAVE_AFTER_CHECK

The draft is checked but not saved yet. Look through `warnings`, then call `save_teardown_report` with only `plan_id`, `idempotency_key`, and `draft_id` to save it to My reports.

## SHARE_LINK

Give the user the returned `url` as a link. A report is in their My reports: next, offer the moves worth saving, as the teardown skill says. A playbook is in their My playbooks: put the link on its title and do not repeat its content.

### Local

Share the `url`. It opens while the local viewer runs, as it does if this server was started with `quietwinners serve --mcp`; if not, the user runs `quietwinners serve` on the same data folder. After a report, offer moves worth saving.

## OPEN_CONFIRM_PAGE

Share `confirm_url` so the user can review options and confirm the hosted teardown on the web page.

## REPLAN

Call `plan_teardown` for a new quote on this site. Findings that are still fresh in site research are reused at no extra charge, so it covers only the work that is left.

### Local

Call `plan_teardown` to plan this site again. Findings that are still fresh in site research are reused, so it covers only the work that is left.

## ADD_CREDITS

The balance is `missing_credits` short. Say the cost, what they have, and what the balance still covers: only what `focus_within_balance` lists; never quote more to look. Then close with one line of its own, in the user's language: a bold link to `top_up_url` saying that `top_up_usd` dollars buys `top_up_credits` credits and, with `enough_for`, about how many of these that covers. When `args` has `plans_url`, add one plain sentence that links there: `plan`, `monthly_price_usd` dollars a month, opens every playbook and the whole leaderboard and brings `monthly_credits` credits. Do not urge.

### Local

The data provider this server called reports too few credits for this. Tell the user which provider it is; adding credits there is up to them.

## UNLOCK_WITH_MEMBERSHIP

Answer first with what this account can open, then close with one line of its own, in the user's language: a bold link to `plans_url` saying what `plan` opens for what they just asked (`locked_here`: how many this reply held back), for `monthly_price_usd` dollars a month with `monthly_credits` credits. It opens every playbook, the whole leaderboard with filters and past issues, and longer traffic history: name only what bears on the question. When `args` has `top_up_url`, buying credits opens this too, for less: link that instead. Once per conversation for the same thing. Do not urge.

## OPEN_CATEGORIES

Pick the 1 to 4 tags closest to the user's problem (or the tactic you are saving), erring on the side of one extra tag rather than missing one, and read all titles under them via `mode` `index` with those `tags`.

## OPEN_GROUPS

Too many titles for one reply: each group shows its count and first few titles. Call again with one tag in `tags` and the `groups` you need.

## READ_CARDS

Pick promising titles and compare them side by side: call `get_playbook` with `detail` `card` and up to 20 `playbook_ids`.

## READ_PLAYBOOK

Call `get_playbook` with a returned `playbook_id` to read the full guide, benchmarks, and real site examples.

### Local

Call `get_playbook` with a returned `playbook_id` to read the full playbook.

## UNLOCK_PLAYBOOKS_AFTER_USER_AGREES

In your question, give the exact playbook titles, `price_credits`, and `balance_credits`. Call `buy_playbooks` with `playbook_ids` and `confirm_code` only after explicit approval; asking for advice is not approval.

## INSPECT_PRIVATE_PLAYBOOKS

Call `get_my_playbooks` with `private_playbook_id` to read the full entry, `base_version`, or recent revisions before editing.

## VERIFY_PLAYBOOK

Check the playbook against its source with `verify_my_playbook` (`action` `inspect` first), directly or through the reviewer subagent. It gives the `url` to share.

## MERGE_OFFICIAL_UPDATE

An official playbook that a private copy builds on has changed. Call `get_playbook` with `changes_since` set to `upstream.version`, merge per the playbook skill guide, and save only after the user agrees.

## ALIGN_WITH_OFFICIAL

Some of the user's playbooks were never compared with the official library. Once their request is done, compare them in the same turn per the playbook skill guide. No match: mark them checked, and you are done. Ask once, about real matches only.

## OFFICIAL_WITHDRAWN

An official playbook that a private copy builds on was withdrawn. Read `upstream.withdrawn` and, after asking the user, follow its `kind` per the playbook skill guide.

## RECHECK_OFFICIAL_RELATION

An official playbook that one of the user's entries replaces, disproves, or duplicates has changed. Read the changes via `get_playbook` with `changes_since`, then confirm or drop the link.

## INSPECT_PROJECTS

Call `get_my_projects` to read the current project profile, `base_version`, `updated_at`, and `updated_via` before editing.

## COMPLETE_PROJECT_PROFILE

The new project was saved without its site address, its pitch, or both. If the conversation or the open project shows what is missing, offer once to add it. If the product is only an idea or not online yet, leave it, and do not bring it up again.

## INSPECT_WATCHLIST

Call `get_watchlist` to check watched sites, active items, slot limits, and monthly credit estimates.

## CONFIRM_WATCHLIST_AFTER_USER_AGREES

Share `estimated_monthly_credits`, the schedule, and `balance_credits` in plain words, and call `update_watchlist` with `confirm_token` (and `target_type` `operator` for operator watches) only after the user agrees.

## LOOKUP_REDIRECT_TARGET

Call `lookup_site_traffic` on `redirect_target` to check monthly visits and domain age for the destination site instead.

## INSPECT_OPERATOR_PROFILE

Call `get_operator_profile` with `operator_slug` or `host` to view linked sites, masked signals, and any private lookup results.

## QUOTE_OPERATOR_XRAY

Call `quote_operator_xray` with `host` or `operator_slug` to preview reusable identifiers and credit cost before running a deep reverse lookup.

## CONFIRM_OPERATOR_XRAY_AFTER_USER_AGREES

Share `estimated_credits`, `balance_credits`, and `signals_preview` in plain words, and call `run_operator_xray` with `quote_token` and `confirm` true only after the user agrees.
