# Extracting playbooks from a teardown

Use this when distilling a completed teardown or Site Research (`get_site_research` / `get_teardown_report`), or when handed off right after a teardown in `quietwinners-teardown`. The rules in [playbook-rubric.md](playbook-rubric.md) still decide what is worth saving, how to split independent moves, and how every field reads; this page covers the teardown evidence rules and the post-teardown offer order.

## 1. Post-teardown offer (deferred deduplication)

When offering reusable playbooks right after delivering a teardown report or chat answer:

- **Screen for `active` first, plus worthwhile `draft` moves**: apply [playbook-rubric.md](playbook-rubric.md) §1-§2 to every borrowable lead the writer returned (your own findings when there was no writer), however many there are, without rereading the research for more, and **never pad**. Include only independent moves that stand on their own without the site's brand or unfair edge:
  - **`active` candidates**: concrete move with clear observed results in Site Research isolated to that move (list best first).
  - **Worthwhile `draft` candidates**: concrete, live, verified moves on the site that a builder could genuinely adopt even when external research cannot isolate their conversion or revenue lift — mark them in plain words as early ideas to save as a draft (noting there is no isolated result yet; never claim an unmeasured effect or attribute whole-site metrics to one feature, and skip generic fluff, brand-bound tricks, or unverified mentions).
  - **If nothing qualifies** (neither `active` nor worthwhile `draft`): skip the selection prompt and close with **one brief plain line** stating that no standalone reusable playbooks stood out from this teardown (never omit silently).
- **Zero pre-delivery deduplication**: do not call `search_playbooks`, `get_my_playbooks`, or `get_playbook` before delivering the report link or answer, and do not label candidates as new or existing yet.
- **Message first**: the report link (or answer) and brief takeaways, then all the qualifying candidates as a numbered list, best first (`active` before `draft`), in the user's chat language. One plain line each, worded as in SKILL.md Step 4: the concrete action, and either the result observed on that site or a plain note that no isolated result was measured yet, so it would be saved as a draft. No internal terms, tags, statuses, or IDs. How you ask is set here, not in Step 4, and nothing is said about what you skipped.
- **Then ask what to save, in the same turn**: a list without the question is only half an offer. The options are always these three, however many candidates there are and whatever the tool allows: save all (say how many) / I'll pick some / read the report first, save nothing now. With a single candidate there are two: save it / read the report first, save nothing now. A candidate is never an option of its own.
  - **With an interactive choice tool** (any tool that shows the user a question with options to click), call it right after the message: one question, single select. The message does not ask. Some clients cut or cover the message while the tool is open, so the question has to make sense by itself: say the report is saved, and name every candidate by number and short title.
    - Bad: "Save the 3 moves from this report?"
    - Good: "The example.com report is saved. Which of its moves should go into your playbooks? 1 First label without an account; 2 Watermark on the free download; 3 One page per ingredient"
  - **Without one**, or when the message is the answer to a focused question and must not be cut, close the message with one plain line: they can reply with the numbers, with "all", or skip for now.
- **After the answer**, your next message gives the report link again, because the first one may not have been seen in full.
- **If the user wants to pick**, show the numbered list once more and ask for the numbers in one plain line, without calling the tool again. Numbers they typed into the tool's own text field are already that answer. Save exactly what the numbers name, and do not ask a second time.
- **If the user skips**, acknowledge it in one brief phrase (they can ask later to extract playbooks from this report), end the turn, and do not offer again.

## 2. After the user picks (or on a direct teardown extraction)

1. **Read Site Research**: fetch the supporting findings and verbatim evidence via `get_site_research` (or `get_teardown_report` for an official report). Do not draft from chat memory alone.
2. **Run full deduplication**: follow SKILL.md step 3 (`search_playbooks` `mode` `catalog` -> same-tag sweep across `get_my_playbooks` `mode` `dedup` and `search_playbooks` `mode` `list` -> plain-words `query` -> inspect matching entries).
   - If the user started from a direct request without naming specific tactics yet (for example, "extract playbooks from example.com"), ask once in plain words per SKILL.md step 4 before writing.
   - If the user already selected candidates from a post-teardown offer (all of them, or by number, in the tool or in a reply), act on the deduplication result directly without asking a second time where their choice already covers it:
     - **New tactic**: save `active` candidates with `knowledge_status` `active`, verify per [reviewer-brief.md](reviewer-brief.md), and reply with the linked title. Save draft-labeled candidates with `knowledge_status` `draft` via `save_my_playbook` (`action` `create`, preserving verified Site Research `sources` and `proof` with `outcome` `reference` when no isolated result exists), and reply directly with the returned `url`.
     - **Official playbook already covers it** (nothing new to add): save nothing and share the linked official playbook title (optionally offer to attach it to a project).
     - **Private playbook already covers the same tactic**: when only appending this site as supporting proof (`update_my_playbook` `action` `evolve`, `evolution_action` `REINFORCE`, `change_type` `addition`, leaving existing steps intact), update directly, verify, and reply with the linked title noting the added case. When steps, scope, or conflicts would change (`REFINE`, `CONFLICT`, `SUPERSEDE` per [editing-playbooks.md](editing-playbooks.md), or `fork` of an official playbook), confirm in one plain line before updating.

## 3. Site Research evidence and verification

- Grade verified teardown evidence as `L3` (`origin` `observed_external`) unless a cited primary source justifies a different level per [playbook-rubric.md](playbook-rubric.md) §5. Attach the verified site in `proof` (`site`, `verified_at`, `data_sources` `site_research` or `official_report`) with verbatim original-language `quotes`. Never create brand-bound case entries.
- **Public evidence pages**: put the original page `url` in `sources[]` with the verbatim quote recorded in Site Research. When that evidence has no title, open the page and copy it; if you cannot, leave `title` out.
- **Automatic data and hands-on findings with no public page**: set `sources[].url` to `null` with a clear `locator` (for example, the site, question, and observation date in Site Research) and pass the exact recorded Site Research excerpts to verification per [reviewer-brief.md](reviewer-brief.md).
