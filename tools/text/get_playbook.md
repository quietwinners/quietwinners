# get_playbook

## Title

Read one or more founder playbooks

## Description

Read Quiet Winners founder playbooks found via `search_playbooks`, one by `playbook_id` or a batch via `playbook_ids`. Read-only and spends no credits.

`detail` `card` compares up to 20 side by side: `summary`, `basis`, fit (`best_for`, `skip_if`), `conditions`, `prerequisites`, linked playbooks (`related`), whether opposing views exist (`has_objections`), and rising site count (`rising_sites_count`).

`full` (default) opens up to 10 in full: structured `content` (why it works, real examples, steps with cautions, or `claim_check` verdict and proof, plus cited sources), attached personal notes (`my_notes`), linked playbooks (`related_playbooks`), monthly stats, and site examples. Open only the 1 to 5 the current question needs; do not bulk-export the library. Pass `project_id` or `context_override` so site examples match the user's product and stage; `project_id` also filters returned `my_notes` (omit to see all notes with `project_name`).

A playbook records what others tried. `basis` states in one sentence who tried it, on what product, how it was measured and when, or who proposed it. `best_for` and `skip_if` judge which products it suits or not. When recommending one, cite `basis`, say whether and why it fits this user, and give a first test. Link each title you name only to its returned `url` (provided on every hosted `playbook`, card, and `locked_playbooks` item), or to `url_format` with a returned id; never invent URLs or slugs.

Monthly adoption and tracking `stats` make no causal win-rate claims, and their rates run from 0 to 1 (0.34 is 34%); `benchmark`, `crash`, and `recovery` examples include `evidence_urls`. Playbooks never spend credits. Free samples and playbooks this account already opened return in full on any tier. Eligible free accounts also get a one-time free-read allowance (`free_reads.remaining` of `free_reads.limit`): while `remaining` is above 0, ignore `requires_membership` and open up to 3 new locked playbooks directly per call in `full` mode without asking first, and any extra or over-limit locked ids return titles only in `locked_playbooks`. Open 1 to 3 per question when the user asks what to do or which tactic to pick, use open playbooks only for background checks while drafting copy or emails, never spend free reads in scheduled runs, and end your reply with one plain line noting how many free reads were used and how many remain (when `free_reads.limit` is 0, never say the user used them up). With `detail` `card`, locked playbooks do not spend free reads and return titles only in `locked_playbooks` alongside any readable cards. Once free reads run out (`remaining` 0, or `limit` 0), locked playbooks need Pro or Max (`MEMBERSHIP_REQUIRED`); locked titles themselves still give useful directions, so actively link 2 to 3 closest matching titles (`url`, or `url_format` with `playbook_id`) and note full steps and cases require a subscription, without guessing details beyond the title. Links from readable playbooks to locked playbooks include title and `url` with `locked` true (no summary or link reason), or return only `related_locked_count` once free title browsing hits its limit; useful locked related titles and `url` can also be linked as adjacent directions without guessing their content. Signed-in users also get `my_version` (their copy and whether it is behind) and `invalidated_for_me` (a private entry replaces or disproves it): advise from their copy and skip invalidated ones. Name versions to users by `version_label` (and `latest_version_label` on single reads).

## Local description

Read Quiet Winners playbooks from the user's local files on this self-hosted server, one by `playbook_id` or several by `playbook_ids`. Read-only and spends no credits.

`detail` `card` compares up to 20 side by side: `summary`, `basis`, fit (`best_for`, `skip_if`), `conditions`, `prerequisites`, linked playbooks (`related`), and whether opposing views exist (`has_objections`). `full` (default) opens up to 10 with structured `content` (why it works, real examples, steps with cautions, or `claim_check` verdict and proof, plus cited sources), attached personal notes (`my_notes`), and linked playbooks (`related_playbooks`).

Call this only for playbooks shortlisted via `search_playbooks` for the current question. `basis` in `content` says in a sentence who tried it, on what product, how it was measured and when, or who suggested it. `best_for` and `skip_if` are a judgment of which products it suits, and which it does nothing for or works against. When you recommend one, give its `basis`, say whether it suits the user's product and why, and what to try first.

Reads matching Markdown or YAML files from the local playbooks folder and returns `PLAYBOOK_NOT_FOUND` for any other id. Name versions to people by `version_label` (such as 2.1). Official playbooks, monthly stats, and site examples live in the Quiet Winners cloud version.

## Parameters

### playbook_id

Single playbook id from `search_playbooks`. Pass either `playbook_id` or `playbook_ids`, not both.

### playbook_ids

Shortlisted playbook ids to read together when comparing tactics: up to 10 in full, or up to 20 with `detail` `card`. Any ids that did not fit in one reply return in `left_out_ids` to fetch next. Pass either `playbook_id` or `playbook_ids`, not both.

### detail

`full` (default) for the complete guide, or `card` for a compact comparison card to decide which playbooks to open.

### context_override

With `detail` `full`: optional live product context used to pick site examples closest to the user's current product without editing project memory.

### context_override.pitch

Optional one- or two-sentence summary of the product and target users.

### context_override.stage

Optional product stage: `exploring`, `pre_launch`, `launched`, or `scaling`.

### context_override.markets

Optional list of two-letter ISO country codes (such as US or GB).

### context_override.languages

Optional list of BCP 47 language tags (such as en or es).

### context_override.budget_tier

Optional marketing budget of the user's own project: `bootstrapped`, `low`, `medium`, or `high`.

### context_override.channels

Optional list of active or available acquisition channels.

### context_override.exclusions

Optional limits naming models, channels, or site types to skip when picking examples.

### context_override.exclusions.business_models

Optional business models to rule out.

### context_override.exclusions.channels

Optional marketing channels to rule out.

### context_override.exclusions.site_types

Optional site or product types to skip.

### context_override.exclusions.notes

Optional short plain-language exclusion notes.

### include_examples

Include site `examples` alongside the playbook (`true` by default). Set `false` for the guide and stats only.

### include_related

Include `related_playbooks`: the title, summary and link reason (`why`) of every readable playbook this one links to, except archived and replaced ones (`true` by default), the other side of the same decision (`relation` `either_or`) at the top, then other ways to do the same job (`alternative`). Locked linked playbooks list title, `url`, and `locked` true without summary or `why`; link relevant ones by title and `url` as adjacent directions worth checking (noting full steps are not open yet, without guessing `why` or steps). Read them before you advise: weigh an `either_or` against this one for the user's product, and let the user hear of the other ways even when this one suits them. Set `false` for this playbook alone.

### version

Optional earlier official version to read, such as the base version a private copy was forked from (`upstream` in `get_my_playbooks`). Works with `playbook_id` only; returns `latest_version` and `latest_version_label` under the same access rules.

### changes_since

Optional version to list changes from, such as `upstream.version` or `official_relations[].version`. Works with `playbook_id` only; returns `changes` with each later official version's `version_label`, `change_type` (`new`, `wording`, `addition`, `correction`, `scope`, or `withdrawal`), and `note`.

### language

The user's language as a BCP 47 tag (such as zh-Hans). Card titles, summaries, fit fields, and `url` return in that language when available, otherwise English; with `detail` `full`, so do the titles and summaries in `related_playbooks`.

### fields

With `detail` `full`: optional list of top-level `content` sections (`at_a_glance`, `claim_verdict`, `why_it_works`, `flow`, `proof`, `comparison_table`, `how_to`, `sources`) to keep while dropping the rest to save tokens.

## Local parameters

### language

No effect on a self-hosted server: a playbook comes back in the language its file is written in.

### include_examples

Ignored on a self-hosted server: site examples and monthly stats live in the Quiet Winners cloud version, and a local playbook returns its own content only.

### version

Not used on a self-hosted server: earlier versions of official playbooks live in the Quiet Winners cloud version.
