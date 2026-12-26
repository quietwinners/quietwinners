# get_playbook

## Title

Read one or more founder playbooks

## Description

Read the full Quiet Winners founder playbook for one `playbook_id`, or a batch of up to 10 shortlisted playbooks via `playbook_ids`, including structured content (tags, who it fits, conditions, why it works, real examples, steps with cautions, or `claim_check` verdict and proof, plus cited sources), attached personal notes (`my_notes`), the playbooks it links to (`related_playbooks`), monthly stats, and site examples. Read-only and spends no credits.

Call this only for the 1 to 5 playbooks shortlisted via `search_playbooks` for the current question; do not bulk-export the library. Pass `project_id` or `context_override` so site examples match the user's product and stage; `project_id` also filters returned `my_notes` (omit to see all personal notes with `project_name`).

A playbook records what others tried. `basis` in `content` says in a sentence who tried it, on what product, how it was measured and when, or who suggested it. `best_for` and `skip_if` are a judgment of which products it suits, and which it does nothing for or works against. When you recommend one, give its `basis`, say whether it suits the user's product and why, and what to try first.

Hosted playbooks return structured `content`, monthly adoption/tracking `stats` (no causal win-rate claims), and `benchmark`, `crash`, and `recovery` examples with `evidence_urls`. Free samples (`is_sample` true) open on any tier; other hosted playbooks need Pro or Max (`MEMBERSHIP_REQUIRED`). Signed-in users also get `my_version` (their copy and whether it is behind) and `invalidated_for_me` (an entry of theirs replaces or disproves it): advise from their copy and skip invalidated ones. Name versions to people by `version_label` (and `latest_version_label` on single reads).

## Local description

Read one Quiet Winners playbook from the user's local files on this self-hosted server by `playbook_id`, or a batch of up to 10 via `playbook_ids`, including its structured content (tags, who it fits, conditions, why it works, real examples, steps with cautions, or `claim_check` verdict and proof, plus cited sources), attached personal notes (`my_notes`), and the playbooks it links to (`related_playbooks`). Read-only and spends no credits.

Call this only for playbooks shortlisted via `search_playbooks` for the current question. `basis` in `content` says in a sentence who tried it, on what product, how it was measured and when, or who suggested it. `best_for` and `skip_if` are a judgment of which products it suits, and which it does nothing for or works against. When you recommend one, give its `basis`, say whether it suits the user's product and why, and what to try first.

Reads matching Markdown or YAML files from the local playbooks folder and returns `PLAYBOOK_NOT_FOUND` for any other id. Name versions to people by `version_label` (such as 2.1). Official playbooks, monthly stats, and site examples live in the Quiet Winners cloud version.

## Parameters

### playbook_id

Single playbook id from `search_playbooks`. Pass either `playbook_id` or `playbook_ids`, not both.

### playbook_ids

Batch of 1 to 10 shortlisted playbook ids to read together when comparing tactics. Pass either `playbook_id` or `playbook_ids`, not both.

### context_override

Optional live product context used to pick site examples closest to the user's current product without editing project memory.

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

Include `related_playbooks`: the title, summary and link reason (`why`) of every playbook this one links to, except archived and replaced ones (`true` by default), the other side of the same decision (`relation` `either_or`) at the top, then other ways to do the same job (`alternative`). Read them before you advise: weigh an `either_or` against this one for the user's product, and let the user hear of the other ways even when this one suits them. Set `false` for this playbook alone.

### version

Optional earlier official version to read, such as the base version a private copy was forked from (`upstream` in `get_my_playbooks`). Works with `playbook_id` only; returns `latest_version` and `latest_version_label` under the same access rules.

### changes_since

Optional version to list changes from, such as `upstream.version` or `official_relations[].version`. Works with `playbook_id` only; returns `changes` with each later official version's `version_label`, `change_type` (`new`, `wording`, `addition`, `correction`, `scope`, or `withdrawal`), and `note`.

### fields

Optional list of top-level `content` sections (`at_a_glance`, `claim_verdict`, `why_it_works`, `flow`, `proof`, `comparison_table`, `how_to`, `sources`) to keep while dropping the rest to save tokens.

## Local parameters

### include_examples

Ignored on a self-hosted server: site examples and monthly stats live in the Quiet Winners cloud version, and a local playbook returns its own content only.

### version

Not used on a self-hosted server: earlier versions of official playbooks live in the Quiet Winners cloud version.
