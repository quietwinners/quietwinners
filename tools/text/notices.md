# Notices

## SKILL_NOT_INSTALLED

No `skill_version` was sent, so the Quiet Winners skill looks uninstalled. `get_tool_guide` with `tool` `plan_teardown` has the short version of its steps. Adding the skill, which has the full research methods, is up to the user.

## SKILL_OUTDATED

The Quiet Winners skill you use is behind the latest release, which has newer research methods and checks. Finish the teardown first, then tell the user; updating it is up to them.

## LOCKED_ROWS_HIDDEN

A free account sees part of this issue: locked rows, filters, and past issues need a membership. Say so, so that the user does not take these rows for the whole list.

## OFFICIAL_REPORT_AVAILABLE

An official teardown report exists for this site. In the question you ask, compare its price and data date (`data_as_of`, however old) with a self-run teardown; call `get_teardown_report` only if the user wants to preview or unlock it.

## OFFICIAL_REPORT_PURCHASED

You already own the official Quiet Winners teardown report for this site; read it first with `get_teardown_report` (this quote is unchanged).

## UNFINISHED_TEARDOWN

An earlier teardown of this site is not finished (`unfinished`): it stopped partway, or another conversation is running it now. What it found is kept and used unless the user starts over. Confirming here ends it.

## HANDS_ON_SKIPPED

Because `host_capabilities.browser` is false, the `hands_on` research items were dropped from this plan and marked untested.

## BACKGROUND_QUESTIONS_ADDED

Extra background research items were added for this preset; you may record them, though they are not needed to finish the plan.

## LONG_RUN_WITHOUT_SUBAGENTS

This scope takes well over a hundred turns, and without subagents all of them share one context. Suggest `quick` or a single `focus` question instead, unless the user wants the full run anyway.

## CACHED_RESULT

Returned the saved result from an earlier identical call without charging credits again.

## PARTIAL_FAILURE

Part of this request failed or was unavailable at no charge; the rest returned normally.

## PARTS_LEFT_OUT

Parts that arrived empty or misshapen were left out; the rest was taken. Send again what `warnings` lists first, or name a figure in `remove_figures` to drop it. Write a list that arrived empty as JSON text, now and in every later call.

## POSTS_NOT_RECORDED

Posts from several earlier searches are still uncited. Record what they show with `record_findings` before searching further.

## SOFT_LIMIT_EXCEEDED

At least one chapter runs past the length target; you can still save, or trim it first.

## NUMBER_MISMATCH

A number in the draft prose may not match its cited evidence; check the flagged line before saving.

## PARTIAL_ITEMS_STOPPED

Only the unlinked monitoring items stopped; the watched site slot stays active through its remaining items or account-level pin and did not enter swap cooldown.

## DOMAIN_REDIRECTS

This domain redirects elsewhere (see `redirect_target`); empty traffic history here usually means traffic sits under the destination domain.

## TASK_NOT_STARTED

Nothing is working on this task yet, so polling again now will not help. Stop polling and tell the user. The task stays queued: do not repeat the original call or reconfirm; call `get_task_result` again when the user asks to continue.

## NO_CLOSE_MATCH

No playbook matched at least half of those terms. Retry with standard English terms for the topic, or check `mode` `catalog` to see if a tag covers it: only the catalog confirms the library has nothing on a topic.

## PLAYBOOK_TITLE_LIMIT_REACHED

Free title browsing for new locked playbooks has reached its limit. Previously seen titles, open playbooks, counts, and up to 3 preview titles for unvisited tags or searches still return. Pro and Max open all titles and playbooks.

## COPY_THINNER_THAN_OFFICIAL

A reminder, not a refusal: this copy has fewer steps or cautions than the official playbook (`official_comparison`), and the user is shown their copy first from now on. Unless they asked to drop those, put them back.

## COPY_ADDS_NOTHING

A reminder, not a refusal: by count, this copy has nothing the official playbook lacks. All is well if the user asked for a copy of this very playbook, or it corrects something. Otherwise give them the link in `official_comparison` instead.
