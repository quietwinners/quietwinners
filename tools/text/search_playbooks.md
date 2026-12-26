# search_playbooks

## Title

Search founder playbooks

## Description

Search Quiet Winners founder playbooks: `mode` `catalog` lists the live tags, `mode` `list` searches and filters the library. Read-only and spends no credits.

Pass the user's `language` on every call. Call `catalog` first (never guess tag slugs), then `list` with `tags`, `group`, `budget`, `cadence`, `team_size`, `time_to_results`, `site_only`, `sort` and `query`; page with `cursor` and `limit`.

`query` looks up words, not meaning: pass a few English terms of the trade, never the user's sentence, then read the rows and judge for yourself. One word in common is enough to be listed; more of them, rarer ones, and ones in a title or tag name come first. `total` counts the playbooks with at least half of the words, `matched_tags` the tags of the first 50. Without `query`, every tag puts one forward before any puts a second. `project_id` alone leaves out what the project cannot afford or has ruled out, and adds `tag_counts` to choose tags from.

Each row has `playbook_id`, `url`, `title`, `summary`, `tags`, `conditions`, `rising_sites_count`, `see_also` (up to 3 linked ones that may change the pick), `knowledge_status` (`idea`: reasoned out; `has_cases`: real sites do it; `proven`: it has a result of its own), `basis` (who tried it, on what product, how it was measured and when, or who suggested it), and `best_for` and `skip_if` (a judgment of whom it suits). Pick 1 to 5 for `get_playbook`. To recommend one, link its title to its `url` and give its `basis`, whether it suits this user and why, and what to try first. Free samples (`is_sample` true) open on any tier; other bodies need Pro or Max (`MEMBERSHIP_REQUIRED`). `my_version` is the user's own copy: open that instead; skip rows with `invalidated_for_me`. `include_private` adds `private_playbooks`, metadata only; `get_my_playbooks` has the full bodies.

## Local description

Search the user's own Quiet Winners playbooks on this self-hosted server (YAML or Markdown files in the local playbooks folder). Read-only and spends no credits.

Call `mode` `list` with `tags`, condition filters (`budget`, `cadence`, `team_size`, `time_to_results`), and `query`; page with `cursor` and `limit`. The official tag catalog (`catalog`) and official library live in the Quiet Winners cloud version; here `catalog` returns no entries plus `local_guidance`.

`query` looks up words, not meaning: pass a few terms the playbooks would use, never the user's sentence. One word in common is enough to be listed; more of them, rarer ones, and ones in the title or a tag come first. `total` counts the playbooks with at least half of the words, `matched_tags` says which tags the first 50 carry, and `NO_WORD_MATCHED` means no playbook has any of them.

In `list` mode, returns `total`, `next_cursor` while there is more, compact summaries (`playbook_id`, `title`, `summary`, `knowledge_status`, `tags`, `conditions`, `best_for`, `skip_if`, `basis`, `version_label`, `updated_at`, `see_also`), and `local_guidance`; call `get_playbook` with a returned `playbook_id` to read one. `see_also` names up to 3 linked ones that may change the pick. `basis` says who tried it, on what product, how it was measured and when, or who suggested it. `best_for` and `skip_if` are a judgment of whom it suits. To recommend one, read it with `get_playbook`, then give its `basis`, whether it suits this user and why, and what to try first. With `include_private` true, also returns `private_playbooks` metadata only; call `get_my_playbooks` with `private_playbook_id` for the full body.

## Parameters

### mode

Lookup mode: `list` (search and filter playbooks, default) or `catalog` (live two-level tag directory).

### tag

One tag slug or alias, short for a `tags` list of one.

### query

A few words to look up, such as `churn cancellation win-back`. Use the English terms the trade uses for the problem, or the name of a company; never a sentence or the user's own words. The server looks in titles, tag names, `summary`, `best_for` and `basis`, each word on its own; hyphens and plurals make no difference.

### project_id

Optional project id from `get_my_projects`. On its own, without `query` and `tags`, it leaves out what the project cannot afford or has ruled out.

### context_override

Optional budget and exclusions to use for this call instead of the saved project's, without editing project memory.

### context_override.budget_tier

Optional marketing budget of the user's own project: `bootstrapped`, `low`, `medium`, or `high`. Without `query` and `tags`, playbooks that cost more are left out. To filter any list by what a playbook costs, use `budget`.

### context_override.exclusions

Optional channels the user has ruled out.

### context_override.exclusions.channels

Optional tags the user has ruled out, such as paid ads or cold email. A playbook is left out when every one of its tags is among them.

### tags

Optional list of up to 10 tag slugs or aliases (read live slugs from `mode` `catalog`); a parent tag automatically includes its child tags.

### group

Optional top-level tag group filter: `research`, `product`, `qa_infra`, `acquisition`, `conversion`, `retention`, `analytics`, or `ops`.

### budget

Optional filter on what a tactic costs to run: `zero_budget`, `low_budget`, or `high_budget`. The user's own marketing budget goes in `context_override.budget_tier`.

### cadence

Optional cadence filter: `one_off`, `monthly`, `weekly`, or `daily`.

### team_size

Optional minimum team size filter: `solo`, `small_team`, or `large_team`.

### time_to_results

Optional time-to-results filter: `short_term`, `mid_term`, or `long_term`.

### site_only

Return only playbooks with at least one verified rising site example (`rising_sites_count` > 0). Defaults to false.

### sort

Ordering in `list` mode. Leave it out for the closest match first with `query`, or one playbook from every tag first without it. `updated` puts the newest first, `sites` the ones with the most rising site examples; with `query`, playbooks with under half of its words still come last.

### include_private

When true, include matching user private playbooks in `private_playbooks`, closest match first with `query`, as metadata only. Call `get_my_playbooks` for full bodies. Defaults to false.

### include_superseded

Include playbooks marked `superseded`. Defaults to false.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Tag names and notes in `catalog`, and titles and summaries in `list`, come back in it, or in English when omitted or not available. Use those names and titles when you write to the user.

### cursor

`next_cursor` from the last page of the same search, for `list` mode. Omit it for the first page.

## Local parameters

### mode

Lookup mode: `list` (default) searches the user's own playbook files. `catalog` lives in the Quiet Winners cloud version and returns no entries on a self-hosted server.

### tags

Optional list of up to 10 tag slugs matching tags already carried by the user's own playbooks (see `get_my_playbooks`).

### site_only

Rising site examples live in the Quiet Winners cloud version, so `true` returns no playbooks on a self-hosted server. Defaults to false.

### language

No effect on a self-hosted server: the named tag catalog lives in the Quiet Winners cloud version.

### sort

Ordering in `list` mode. Leave it out for the closest match first with `query`, or one playbook from every tag first without it. `updated` puts the newest first; with `query`, playbooks with under half of its words still come last. `sites` sorts by rising site examples, which exist only in the cloud version.
