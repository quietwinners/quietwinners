# search_playbooks

## Title

Search founder playbooks

## Description

Find Quiet Winners founder playbooks: what others tried, on what product, and what came of it. Read-only and spends no credits. Pass the user's `language` on every call.

Two ways in:
- The user names the thing (a trial that converts at 2%, a paywall before onboarding): `mode` `list` with `query`. Read the rows and judge for yourself; when they miss, take the other way.
- They describe a symptom, want a whole area, or the search missed: `mode` `catalog` with `depth` `guide` says when to look under each tag, then `mode` `index` gives every title under 1 to 4 `tags`. Only the catalog can show that the library has nothing on it.

Read what may fit as cards (`get_playbook`, `detail` `card`), then the 1 to 3 to act on in full.

In `list`, `query` looks up words, not meaning: more of them, rarer ones, and ones in a title or tag name come first. `total` counts the playbooks with at least half of the words; when none has, nothing is listed. `matched_tags` counts the tags of the first 50. Without `query`, every tag puts one forward before any puts a second. `project_id` alone leaves out what the project cannot afford or has ruled out, and adds `tag_counts`.

In `index`, a group with fewer titles than its `total` was cut: ask for it with `groups`, unless the tag has `locked`. `project_status` is what the user is trying or has dropped.

`knowledge_status`: `idea`, reasoned out; `has_cases`, real sites do it; `proven`, it has a result of its own. `basis` says who tried it, on what product, how it was measured and when; `best_for` and `skip_if` judge whom it suits. When you recommend one, link its title to its `url`, give its `basis`, whether it suits this user and why, and what to try first. `my_version` is the user's own copy: open that instead; skip rows with `invalidated_for_me`.

On a free account only the samples (`is_sample`) open. With `query` and in `index`, `locked` counts the rest and names up to 3; other lists hold and count the samples alone. `include_private` adds the user's own playbooks, metadata only.

## Local description

Search the user's own Quiet Winners playbooks on this self-hosted server (YAML or Markdown files in the local playbooks folder). Read-only and spends no credits.

`mode` `list` takes `tags`, condition filters (`budget`, `cadence`, `team_size`, `time_to_results`), and `query`; page with `cursor` and `limit`. `mode` `index` gives every title under 1 to 4 `tags`, one line each: read those, then the ones that may fit as cards (`get_playbook`, `detail` `card`). The official tag catalog (`catalog`) and official library live in the Quiet Winners cloud version; here `catalog` returns no entries plus `local_guidance`.

`query` looks up words, not meaning: pass a few terms the playbooks would use, never the user's sentence. More of them, rarer ones, and ones in the title or a tag come first. `total` counts the playbooks with at least half of the words; those with fewer are listed after them, and when none has half, nothing is listed (`NO_CLOSE_MATCH`). `matched_tags` says which tags the first 50 carry.

In `list` mode, returns `total`, `next_cursor` while there is more, compact summaries (`playbook_id`, `title`, `summary`, `knowledge_status`, `tags`, `conditions`, `best_for`, `skip_if`, `basis`, `version_label`, `updated_at`, `see_also`), and `local_guidance`; call `get_playbook` with a returned `playbook_id` to read one. `see_also` names up to 3 linked ones that may change the pick. `basis` says who tried it, on what product, how it was measured and when, or who suggested it. `best_for` and `skip_if` are a judgment of whom it suits. To recommend one, read it with `get_playbook`, then give its `basis`, whether it suits this user and why, and what to try first. With `include_private` true, also returns `private_playbooks` metadata only; call `get_my_playbooks` with `private_playbook_id` for the full body.

## Parameters

### mode

`list` (default) looks up words and filters, `catalog` gives the live two-level tag directory, and `index` every title under `tags`.

### depth

With `catalog`: leave it out for every tag, to file a playbook under; `guide` for the tags that have playbooks, with when to look there; `steps` for the same with the steps of each direction in order (`steps`) and when it is not worth taking (`when_not`). `has_map` marks the tags whose titles come by step. `when_not` and what each step settles (`note`) need Pro or Max. When it is too much for one reply, descriptions go first, then `when_not`, then `steps` of the smallest tags: `guide` and an index of the tag still have them. With `index`: `titles` (default), or `steps` for the groups and their counts alone. A step with a `total` of 0 has nothing filed under it: look through `rest` before you say the library has nothing on it.

### tag

One tag slug or alias, short for a `tags` list of one.

### query

A few words to look up, such as `churn cancellation win-back`. Use the English terms the trade uses for the problem, or the name of a company; never a sentence or the user's own words. The server looks in titles, tag names, `summary`, `best_for` and `basis`, each word on its own; hyphens and plurals make no difference.

### project_id

Optional project id from `get_my_projects`. In `index` it marks what the project is trying or has dropped (`project_status`). In `list` on its own, without `query` and `tags`, it leaves out what the project cannot afford or has ruled out, and `tag_counts` says how many the library has left under each tag, on a free account too.

### context_override

Optional budget and exclusions to use for this call instead of the saved project's, without editing project memory.

### context_override.budget_tier

Optional marketing budget of the user's own project: `bootstrapped`, `low`, `medium`, or `high`. Without `query` and `tags`, playbooks that cost more are left out. To filter any list by what a playbook costs, use `budget`.

### context_override.exclusions

Optional channels the user has ruled out.

### context_override.exclusions.channels

Optional tags the user has ruled out, such as paid ads or cold email. A playbook is left out when every one of its tags is among them.

### tags

Optional list of up to 10 tag slugs or aliases (read live slugs from `mode` `catalog`), at most 4 with `index`; a parent tag automatically includes its child tags.

### groups

With `index` and one tag: the `key` of each group whose titles you want in full. Needs Pro or Max.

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

When true, also returns the user's own playbooks, as metadata only: in `list` as `private_playbooks`, closest match first with `query`; in `index` as `private_index`, the titles that carry these tags. Call `get_my_playbooks` for full bodies. Defaults to false.

### include_superseded

Include playbooks marked `superseded`. Defaults to false.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Tag names and notes, titles, and summaries come back in it, or in English when omitted or not available. Use those names and titles when you write to the user.

### cursor

`next_cursor` from the last page of the same call, in `list`, or in `index` with `groups`. Omit it for the first page.

## Local parameters

### groups

With `index` and one tag: the `key` of each group whose titles you want in full.

### project_id

Optional project id from `get_my_projects`. In `index` it marks what the project is trying or has dropped (`project_status`). In `list` on its own, without `query` and `tags`, it leaves out what the project cannot afford or has ruled out.

### include_private

When true, `list` also returns the user's own playbooks as `private_playbooks`, metadata only, closest match first with `query`. An index holds them already. Call `get_my_playbooks` for full bodies. Defaults to false.

### mode

`list` (default) searches the user's own playbook files, and `index` gives every title under `tags`. `catalog` lives in the Quiet Winners cloud version and returns no entries on a self-hosted server.

### depth

With `index`: `titles` (default), or `steps` for the groups and their counts alone. The other values belong to the tag catalog of the cloud version.

### tags

Optional list of up to 10 tag slugs matching tags already carried by the user's own playbooks (see `get_my_playbooks`).

### site_only

Rising site examples live in the Quiet Winners cloud version, so `true` returns no playbooks on a self-hosted server. Defaults to false.

### language

No effect on a self-hosted server: the named tag catalog lives in the Quiet Winners cloud version.

### sort

Ordering in `list` mode. Leave it out for the closest match first with `query`, or one playbook from every tag first without it. `updated` puts the newest first; with `query`, playbooks with under half of its words still come last. `sites` sorts by rising site examples, which exist only in the cloud version.
