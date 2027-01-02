# search_playbooks

## Title

Search founder playbooks

## Description

Find Quiet Winners founder playbooks on what builders tried and what happened. Use it for positioning, MVP or AI product tradeoffs, model evals, MCP, acquisition (social, SEO, GEO, cold email, ads, launches), pricing, paywalls, signup, onboarding, churn, analytics, A/B tests, ops automation, compliance, or cost cuts. Read-only, spends no credits. Always pass the user's `language`.

Two ways in:
- A specific topic or decision: call `mode` `list` with `query`, then judge the rows.
- A symptom, a channel plan, or a missed search: call `mode` `catalog` with `depth` `guide` to see when each tag applies, then `mode` `index` for all titles under 1 to 4 `tags`. Only the catalog confirms the library lacks a topic.

Compare promising titles as cards (`get_playbook`, `detail` `card`), then open the 1 to 3 to act on in full.

In `list`, `query` matches words, not meaning: more hits, rarer terms, and title or tag matches rank higher. `total` counts playbooks matching at least half the terms; if none do, `playbooks` is empty. `matched_tags` tallies tags across the top 50 hits. Without `query`, results take turns by tag. `project_id` alone excludes what the project cannot afford or ruled out, and returns `tag_counts`.

In `index`, check group names and counts first, then pass `groups` to open only the matching group.

`knowledge_status`: `idea` (reasoned out), `has_cases` (real sites do it), `proven` (measured result). `basis` states who tried it, on what product, how it was measured, and when; `best_for` and `skip_if` judge who it suits. Link each title you name only to its returned `url`, or to `url_format` with a returned id; never invent URLs or slugs. When recommending one, cite `basis`, say whether and why it fits this user, and give a first test. Use `my_version` over the official copy; skip `invalidated_for_me`.

Free accounts read samples (`is_sample`) and playbooks they already opened in full, and spend no credits on playbooks. Eligible free accounts also get a one-time free-read allowance shown in `free_reads` (`remaining` of `limit`). In `index`, locked playbooks list their `playbook_id` and `title` marked `locked` true (at most 50 titles per call on free accounts); check groups first and pass `groups` for the matching group only. When free title browsing reaches its limit (`PLAYBOOK_TITLE_LIMIT_REACHED`), previously seen titles, open playbooks, counts, and up to 3 preview titles per unvisited tag still return. In `list` with `query`, `locked` returns the match count and up to 3 titles: open the matching `tags` in `index` to see titles before picking. Locked titles themselves name concrete moves founders tried and are useful directions for the user. While `free_reads` has `remaining` above 0 (marked `free_read_available` true on locked rows), ignore `requires_membership` and call `get_playbook` in `full` mode on 1 to 3 relevant locked ids without asking first (for user questions, not background drafts or scheduled runs); you can also link 1 to 2 extra unopened matching titles (`url`, or `url_format` with `playbook_id`) as further directions. When `remaining` is 0 (or `limit` is 0), actively link 2 to 3 of the closest locked titles (`url`, or `url_format` with `playbook_id`) as concrete directions worth checking, saying they require a subscription to read in full (never use the word "locked" to the user) and never guessing steps or numbers beyond the title. `include_private` adds the user's playbooks (metadata only).

## Local description

Search the user's own Quiet Winners playbooks on this self-hosted server (YAML or Markdown files in the local playbooks folder). Read-only and spends no credits.

`mode` `list` filters by `tags`, condition filters (`budget`, `cadence`, `team_size`, `time_to_results`), and `query`; page with `cursor` and `limit`. `mode` `index` lists every title under 1 to 4 `tags`, one per line: scan the titles, then compare promising ones as cards (`get_playbook`, `detail` `card`). The official tag catalog (`catalog`) and official library live in the Quiet Winners cloud version; here `catalog` returns no entries plus `local_guidance`.

`query` matches words, not meaning: pass a few standard terms the playbooks would use, not the user's full sentence. More hits, rarer terms, and title or tag matches rank higher. `total` counts playbooks matching at least half the terms; weaker matches follow below them, and if none match half, `playbooks` is empty (`NO_CLOSE_MATCH`). `matched_tags` shows which tags the top 50 hits carry.

In `list` mode, returns `total`, `next_cursor` while there is more, compact summaries (`playbook_id`, `title`, `summary`, `knowledge_status`, `tags`, `best_for`, `skip_if`, `basis`), and `local_guidance`. What a tactic costs to run and the ones it links to are on its card: call `get_playbook` with a returned `playbook_id` for the card or the full text. `basis` says who tried it, on what product, how it was measured and when, or who suggested it. `best_for` and `skip_if` are a judgment of whom it suits. To recommend one, read it with `get_playbook`, then give its `basis`, whether it suits this user and why, and what to try first. With `include_private` true, also returns `private_playbooks` metadata only; call `get_my_playbooks` with `private_playbook_id` for the full body.

## Parameters

### mode

`list` (default) searches by keywords and filters, `catalog` returns the tag directory, and `index` lists every title under `tags`.

### depth

With `catalog`: omit for all tags (used when filing a playbook); `guide` for populated tags with when-to-use notes; `steps` adds each tag's ordered `steps` and `when_not` note. `has_map` flags tags grouped by step. A long reply leaves out descriptions, `when_not` and some `steps`: `guide` and `index` have them. With `index`: `titles` (default), or `steps` for group names and counts only. A step with `total` 0 has nothing assigned yet: check `rest` before concluding the library lacks it.

### tag

One tag, short for a one-item `tags` list.

### query

Three to six keywords, such as `churn cancellation win-back`: standard English terms for the topic, or a company name, never a full sentence. Each word is matched on its own in titles, tag names, `summary`, `best_for`, and `basis`.

### project_id

Project id from `get_my_projects`. In `index`, flags tactics the project is testing or dropped (`project_status`). In `list` without `query` or `tags`, excludes playbooks the project cannot afford or ruled out and returns `tag_counts` of the rest.

### context_override

Budget and channel exclusions to use for this call instead of the saved project's, without editing project memory.

### context_override.budget_tier

Marketing budget of the user's project. Without `query` or `tags`, excludes playbooks above it.

### context_override.exclusions

Channels the user has ruled out.

### context_override.exclusions.channels

Tags the user has ruled out (such as paid ads or cold email). Excludes a playbook when all of its tags are ruled out.

### tags

Up to 10 tag slugs or aliases (read live slugs from `mode` `catalog`), or up to 4 with `index`. Parent tags automatically include their child tags.

### groups

With `index` and a single tag: the `key` of each group whose full title list you want.

### area

Filter by the area of work that tags belong to.

### budget

Filter on what a tactic costs to run. The user's own marketing budget goes in `context_override.budget_tier`.

### cadence

Filter by how often it is done.

### team_size

Filter by the smallest team that can do it.

### time_to_results

Filter by the time until results show.

### with_rising_sites

Only playbooks a rising site is known to use. Drops all others, however well they fit: set it only when the user asks for such examples.

### sort

Order of a `list`. Omit for closest match first with `query`, or a mix of categories without it. `updated` puts newest first, `rising_sites` those with the most rising site examples.

### include_private

Also return the user's own playbooks (metadata only): `private_playbooks` in `list`, `private_index` in `index`. Call `get_my_playbooks` for full bodies.

### include_superseded

Include playbooks marked `superseded`.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Tag names, notes, titles, and summaries return in that language when available, otherwise English; reply with the names and titles they return.

### cursor

`next_cursor` from the previous page of the same call, in `list` or in `index` with `groups`.

## Local parameters

### groups

With `index` and a single tag: the `key` of each group whose full title list you want.

### project_id

Project id from `get_my_projects`. In `index`, flags tactics the project is testing or dropped (`project_status`). In `list` without `query` or `tags`, excludes playbooks the project cannot afford or ruled out.

### include_private

When true, `list` also includes the user's own playbooks as `private_playbooks` (metadata only, closest match first with `query`). `index` already includes them. Call `get_my_playbooks` for full bodies.

### mode

`list` (default) searches the user's local playbook files, and `index` lists every title under `tags`. `catalog` exists only in the Quiet Winners cloud version and returns no entries on a self-hosted server.

### depth

With `index`: `titles` (default), or `steps` for group names and counts only. Other values belong to the cloud tag catalog.

### tags

Up to 10 tag slugs matching tags already carried by the user's own playbooks (see `get_my_playbooks`).

### with_rising_sites

Rising site examples live in the Quiet Winners cloud version, so `true` returns no playbooks on a self-hosted server.

### language

No effect on a self-hosted server: the named tag catalog lives in the Quiet Winners cloud version.

### sort

Sort order in `list` mode. Omit for closest match first with `query`, or category-balanced rotation without `query`. `updated` puts newest first. `rising_sites` relies on rising site examples, available only in the cloud version.
