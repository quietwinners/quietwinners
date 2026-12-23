# Extracting playbooks from a teardown

Use this when distilling a completed teardown or Site Research (`get_site_research` / `get_teardown_report`), or when handed off right after a teardown in `quietwinners-teardown`. The rules in [playbook-rubric.md](playbook-rubric.md) still decide what is worth saving, how to split independent moves, and how every field reads; this page covers the teardown evidence rules and the post-teardown offer order.

## 1. Post-teardown offer (deferred deduplication)

When offering reusable playbooks right after delivering a teardown report or chat answer:

- **Screen for `active` first, plus worthwhile `draft` moves**: apply [playbook-rubric.md](playbook-rubric.md) §1-§2 to the borrowable leads the writer returned (your own findings when there was no writer), without rereading the research for more, and **never pad**. Include only independent moves that stand on their own without the site's brand or unfair edge:
  - **`active` candidates**: concrete move with clear observed results in Site Research isolated to that move (list best first).
  - **Worthwhile `draft` candidates**: concrete, live, verified moves on the site that a builder could genuinely adopt even when external research cannot isolate their conversion or revenue lift — mark them in plain words as early ideas to save as a draft (noting there is no isolated result yet; never claim an unmeasured effect or attribute whole-site metrics to one feature, and skip generic fluff, brand-bound tricks, or unverified mentions).
  - **If nothing qualifies** (neither `active` nor worthwhile `draft`): skip the selection prompt and close with **one brief plain line** stating that no standalone reusable playbooks stood out from this teardown (never omit silently).
- **Zero pre-delivery deduplication**: do not call `search_playbooks`, `get_my_playbooks`, or `get_playbook` before delivering the report link or answer, and do not label candidates as new or existing yet.
- **Format and adaptive selection**: always put the report link (or answer) and brief takeaways in chat text first so they stay visible before any prompt appears. Order qualifying candidates best first (`active` before `draft`) in the user's chat language per SKILL.md step 4: one plain line each with the concrete action and either the observed result on that site or a brief plain note that no isolated result was measured yet so it would be saved as a draft (no skipped-items line and no internal terms, tags, statuses, or IDs). Then adapt the selection prompt to the client's UI capabilities:
  - **Interactive multi-select prompt available**: present each qualifying candidate as a short, selectable option (keep the full one-line result detail in the brief text above if labels would truncate) plus one light opt-out option ("Read report first, skip for now").
  - **Interactive single-select prompt only**: list the numbered candidates in the brief chat text above, then present concise single-select actions — for 1 candidate, "Save this playbook" vs. "Read report first, skip for now"; for 2+ candidates, "Save all (N)", "Pick specific numbers", and "Read report first, skip for now".
  - **Plain chat only (no interactive choice tool)**: list the numbered candidates directly after the compact report link and takeaways, and close with one plain line inviting the user to reply with the numbers (or "all") to check against their library and save, or skip for now.
  - If the user skips for now, acknowledge in one brief phrase (noting they can ask later to extract playbooks from this report) and end the turn.

## 2. After the user picks (or on a direct teardown extraction)

1. **Read Site Research**: fetch the supporting findings and verbatim evidence via `get_site_research` (or `get_teardown_report` for an official report). Do not draft from chat memory alone.
2. **Run full deduplication**: follow SKILL.md step 3 (`search_playbooks` `mode` `catalog` -> same-tag sweep across `get_my_playbooks` `mode` `dedup` and `search_playbooks` `mode` `list` -> plain-words `query` -> inspect matching entries).
   - If the user started from a direct request without naming specific tactics yet (for example, "extract playbooks from example.com"), ask once in plain words per SKILL.md step 4 before writing.
   - If the user already selected candidates from a post-teardown offer (via an interactive choice prompt or by replying with numbers or "all"), act on the deduplication result directly without asking a second time where their choice already covers it:
     - **New tactic**: save `active` candidates with `knowledge_status` `active`, verify per [reviewer-brief.md](reviewer-brief.md), and reply with the linked title. Save draft-labeled candidates with `knowledge_status` `draft` via `save_my_playbook` (`action` `create`, preserving verified Site Research `sources` and `proof` with `outcome` `reference` when no isolated result exists), and reply directly with the returned `url`.
     - **Official playbook already covers it** (nothing new to add): save nothing and share the linked official playbook title (optionally offer to attach it to a project).
     - **Private playbook already covers the same tactic**: when only appending this site as supporting proof (`update_my_playbook` `action` `evolve`, `evolution_action` `REINFORCE`, `change_type` `addition`, leaving existing steps intact), update directly, verify, and reply with the linked title noting the added case. When steps, scope, or conflicts would change (`REFINE`, `CONFLICT`, `SUPERSEDE` per [editing-playbooks.md](editing-playbooks.md), or `fork` of an official playbook), confirm in one plain line before updating.

## 3. Site Research evidence and verification

- Grade verified teardown evidence as `L3` (`origin` `observed_external`) unless a cited primary source justifies a different level per [playbook-rubric.md](playbook-rubric.md) §5. Attach the verified site in `proof` (`site`, `verified_at`, `data_sources` `site_research` or `official_report`) with verbatim original-language `quotes`. Never create brand-bound case entries.
- **Public evidence pages**: put the original page `url` in `sources[]` with the verbatim quote recorded in Site Research.
- **Automatic data and hands-on findings with no public page**: set `sources[].url` to `null` with a clear `locator` (for example, the site, question, and observation date in Site Research) and pass the exact recorded Site Research excerpts to verification per [reviewer-brief.md](reviewer-brief.md).
