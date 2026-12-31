# search_playbooks

## Title

Search founder playbooks

## Description

Find Quiet Winners founder playbooks: real tactics founders tried, on which products, and what happened. Use it for how to get users, first paying users, more sign-ups or traffic, trial or checkout conversion, pricing pages, paywalls, churn, a launch, ads or SEO. Read-only, spends no credits. Always pass the user's `language`.

Two ways in:
- A specific topic or decision: call `mode` `list` with `query`, then judge the rows.
- A symptom, a channel plan, or a missed search: call `mode` `catalog` with `depth` `guide` to see when each tag applies, then `mode` `index` for all titles under 1 to 4 `tags`. Only the catalog confirms the library lacks a topic.

Compare promising titles as cards (`get_playbook`, `detail` `card`), then open the 1 to 3 to act on in full.

In `list`, `query` matches words, not meaning: more hits, rarer terms, and title or tag matches rank higher. `total` counts playbooks matching at least half the terms; if none do, `playbooks` is empty. `matched_tags` tallies tags across the top 50 hits. Without `query`, results take turns by tag. `project_id` alone excludes what the project cannot afford or ruled out, and returns `tag_counts`.

In `index`, if a group lists fewer titles than its `total`, fetch the rest with `groups` (unless the tag includes `locked`). `project_status` flags tactics the project is testing or dropped.

`knowledge_status`: `idea` (reasoned out), `has_cases` (real sites do it), `proven` (measured result). `basis` states who tried it, on what product, how it was measured, and when; `best_for` and `skip_if` judge who it suits. When recommending one, link its title to `url`, cite `basis`, say whether it fits this user and why, and give a first test. Use `my_version` over the official copy; skip `invalidated_for_me`.

Free accounts open samples (`is_sample`) only. With `query` or in `index`, `locked` counts the rest and lists up to 3 titles; other lists return samples only. `include_private` adds the user's playbooks (metadata only).

## Local description

Search the user's own Quiet Winners playbooks on this self-hosted server (YAML or Markdown files in the local playbooks folder). Read-only and spends no credits.

`mode` `list` filters by `tags`, condition filters (`budget`, `cadence`, `team_size`, `time_to_results`), and `query`; page with `cursor` and `limit`. `mode` `index` lists every title under 1 to 4 `tags`, one per line: scan the titles, then compare promising ones as cards (`get_playbook`, `detail` `card`). The official tag catalog (`catalog`) and official library live in the Quiet Winners cloud version; here `catalog` returns no entries plus `local_guidance`.

`query` matches words, not meaning: pass a few standard terms the playbooks would use, not the user's full sentence. More hits, rarer terms, and title or tag matches rank higher. `total` counts playbooks matching at least half the terms; weaker matches follow below them, and if none match half, `playbooks` is empty (`NO_CLOSE_MATCH`). `matched_tags` shows which tags the top 50 hits carry.

In `list` mode, returns `total`, `next_cursor` while there is more, compact summaries (`playbook_id`, `title`, `summary`, `knowledge_status`, `tags`, `conditions`, `best_for`, `skip_if`, `basis`, `version_label`, `updated_at`, `see_also`), and `local_guidance`; call `get_playbook` with a returned `playbook_id` to read one. `see_also` names up to 3 linked ones that may change the pick. `basis` says who tried it, on what product, how it was measured and when, or who suggested it. `best_for` and `skip_if` are a judgment of whom it suits. To recommend one, read it with `get_playbook`, then give its `basis`, whether it suits this user and why, and what to try first. With `include_private` true, also returns `private_playbooks` metadata only; call `get_my_playbooks` with `private_playbook_id` for the full body.

## Parameters

### mode

`list` (default) searches by keywords and filters, `catalog` returns the live two-level tag directory, and `index` lists every title under `tags`.

### depth

With `catalog`: omit for all tags (used when filing a playbook); `guide` for populated tags with when-to-use notes; `steps` adds each tag's ordered `steps` and `when_not` note. `has_map` flags tags grouped by step. If the reply hits the size cap, descriptions drop first, then `when_not`, then `steps` on smaller tags (all still available via `guide` or `index`). With `index`: `titles` (default), or `steps` for group names and counts only. A step with `total` 0 simply has nothing assigned yet: check `rest` before concluding the library lacks it.

### tag

Single tag slug or alias, shorthand for a one-item `tags` list.

### query

Three to six keywords to search for, such as `churn cancellation win-back`. Use standard English terms for the topic or a company name, never a full sentence or conversational phrasing. Matches each word independently across titles, tag names, `summary`, `best_for`, and `basis`; hyphens and plurals are normalized.

### project_id

Optional project id from `get_my_projects`. In `index`, flags tactics the project is testing or dropped (`project_status`). In `list` without `query` or `tags`, excludes playbooks the project cannot afford or ruled out and returns remaining `tag_counts` per tag (including on free accounts).

### context_override

Optional budget and channel exclusions to use for this call instead of the saved project's, without editing project memory.

### context_override.budget_tier

Optional marketing budget of the user's project: `bootstrapped`, `low`, `medium`, or `high`. Without `query` or `tags`, excludes playbooks above that budget. To filter any list by a playbook's own cost, use `budget`.

### context_override.exclusions

Optional channels the user has ruled out.

### context_override.exclusions.channels

Optional tags the user has ruled out (such as paid ads or cold email). Excludes a playbook when all of its tags are ruled out.

### tags

Optional list of up to 10 tag slugs or aliases (read live slugs from `mode` `catalog`), or up to 4 with `index`. Parent tags automatically include their child tags.

### groups

With `index` and a single tag: the `key` of each group whose full title list you want. Requires Pro or Max.

### area

Optional filter by the area of work that tags belong to: `research`, `product`, `qa_infra`, `acquisition`, `conversion`, `retention`, `analytics`, or `ops`.

### budget

Optional filter on what a tactic costs to run: `zero_budget`, `low_budget`, or `high_budget`. The user's own marketing budget goes in `context_override.budget_tier`.

### cadence

Optional cadence filter: `one_off`, `monthly`, `weekly`, or `daily`.

### team_size

Optional minimum team size filter: `solo`, `small_team`, or `large_team`.

### time_to_results

Optional time-to-results filter: `short_term`, `mid_term`, or `long_term`.

### with_rising_sites

Return only playbooks that at least one rising site is known to use (`rising_sites_count` above 0). It drops every other one, however well it fits, so set it only when the user asks for such examples. Defaults to false.

### sort

Sort order in `list` mode. Omit for closest match first with `query`, or category-balanced rotation without `query`. `updated` puts newest first and `rising_sites` puts those with the most rising site examples first; with `query`, playbooks matching fewer than half the terms still rank last.

### include_private

When true, also includes the user's own playbooks (metadata only): as `private_playbooks` in `list` (closest match first with `query`), or `private_index` (titles carrying these tags) in `index`. Call `get_my_playbooks` for full bodies. Defaults to false.

### include_superseded

Include playbooks marked `superseded`. Defaults to false.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Tag names, notes, titles, and summaries return in that language when available, otherwise English. Use the returned names and titles when replying to the user.

### cursor

`next_cursor` from the previous page of the same call, in `list` or in `index` with `groups`. Omit for the first page.

## Local parameters

### groups

With `index` and a single tag: the `key` of each group whose full title list you want.

### project_id

Optional project id from `get_my_projects`. In `index`, flags tactics the project is testing or dropped (`project_status`). In `list` without `query` or `tags`, excludes playbooks the project cannot afford or ruled out.

### include_private

When true, `list` also includes the user's own playbooks as `private_playbooks` (metadata only, closest match first with `query`). `index` already includes them. Call `get_my_playbooks` for full bodies. Defaults to false.

### mode

`list` (default) searches the user's local playbook files, and `index` lists every title under `tags`. `catalog` exists only in the Quiet Winners cloud version and returns no entries on a self-hosted server.

### depth

With `index`: `titles` (default), or `steps` for group names and counts only. Other values belong to the cloud tag catalog.

### tags

Optional list of up to 10 tag slugs matching tags already carried by the user's own playbooks (see `get_my_playbooks`).

### with_rising_sites

Rising site examples live in the Quiet Winners cloud version, so `true` returns no playbooks on a self-hosted server. Defaults to false.

### language

No effect on a self-hosted server: the named tag catalog lives in the Quiet Winners cloud version.

### sort

Sort order in `list` mode. Omit for closest match first with `query`, or category-balanced rotation without `query`. `updated` puts newest first; with `query`, playbooks matching fewer than half the terms still rank last. `rising_sites` relies on rising site examples, available only in the cloud version.
