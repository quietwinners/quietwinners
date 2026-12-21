# Extracting playbooks from a teardown

Use this when distilling a completed teardown or Site Research (`get_site_research` / `get_teardown_report`), or when handed off right after a teardown in `quietwinners-teardown`. The rules in [playbook-rubric.md](playbook-rubric.md) still decide what is worth saving, how to split independent moves, and how every field reads; this page covers the teardown evidence rules and the post-teardown offer order.

## 1. Post-teardown offer (deferred deduplication)

When offering reusable playbooks right after delivering a teardown report or chat answer:

- **Screen strictly at the `active` bar**: apply [playbook-rubric.md](playbook-rubric.md) §1-§2 to the teardown's borrowable leads with **no cap on count** and **never pad**. Include only independent moves that stand on their own without the site's brand or unfair edge and have clear observed results in Site Research (skip passing or unmeasured mentions that would only be `draft`). If none qualify, omit the offer completely.
- **Zero pre-delivery deduplication**: do not call `search_playbooks`, `get_my_playbooks`, or `get_playbook` before delivering the report link or answer, and do not label candidates as new or existing yet.
- **Format**: list qualifying items best first in the user's chat language following SKILL.md step 4 (one plain line each: concrete action + observed result on that site; no skipped-items line and no internal terms, tags, statuses, or IDs). Close with one plain line inviting the user to reply with the numbers to check against their library and save (or ignore).

## 2. After the user picks (or on a direct teardown extraction)

1. **Read Site Research**: fetch the supporting findings and verbatim evidence via `get_site_research` (or `get_teardown_report` for an official report). Do not draft from chat memory alone.
2. **Run full deduplication**: follow SKILL.md step 3 (`search_playbooks` `mode` `catalog` -> same-tag sweep across `get_my_playbooks` `mode` `dedup` and `search_playbooks` `mode` `list` -> plain-words `query` -> inspect matching entries).
   - If the user started from a direct request without naming specific tactics yet (for example, "extract playbooks from example.com"), ask once in plain words per SKILL.md step 4 before writing.
   - If the user already picked numbers from a post-teardown offer, act on the deduplication result directly without asking a second time where their choice already covers it:
     - **New tactic**: draft, save via `save_my_playbook` (`action` `create`), verify per [reviewer-brief.md](reviewer-brief.md), and reply with the linked title.
     - **Official playbook already covers it** (nothing new to add): save nothing and share the linked official playbook title (optionally offer to attach it to a project).
     - **Private playbook already covers the same tactic**: when only appending this site as supporting proof (`update_my_playbook` `action` `evolve`, `evolution_action` `REINFORCE`, `change_type` `addition`, leaving existing steps intact), update directly, verify, and reply with the linked title noting the added case. When steps, scope, or conflicts would change (`REFINE`, `CONFLICT`, `SUPERSEDE` per [editing-playbooks.md](editing-playbooks.md), or `fork` of an official playbook), confirm in one plain line before updating.

## 3. Site Research evidence and verification

- Grade verified teardown evidence as `L3` (`origin` `observed_external`) unless a cited primary source justifies a different level per [playbook-rubric.md](playbook-rubric.md) §5. Attach the verified site in `proof` (`host`, `verified_at`, `data_sources` `site_research` or `official_report`) with verbatim original-language `quotes`. Never create brand-bound case entries.
- **Public evidence pages**: put the original page `url` in `sources[]` with the verbatim quote recorded in Site Research.
- **Automatic data and hands-on findings with no public page**: set `sources[].url` to `null` with a clear `locator` (for example, the Site Research host, question, and observation date) and pass the exact recorded Site Research excerpts to verification per [reviewer-brief.md](reviewer-brief.md).
