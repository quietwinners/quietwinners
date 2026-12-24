# Extracting playbooks from a teardown

Use this when distilling a completed teardown or Site Research (`get_site_research` / `get_teardown_report`), or when handed off right after a teardown in `quietwinners-teardown`. The rules in [playbook-rubric.md](playbook-rubric.md) still decide what is worth saving, how to split independent moves, and how every field reads; this page covers the teardown evidence rules and the post-teardown offer order.

## 1. Post-teardown offer (deferred deduplication)

When offering reusable playbooks right after delivering a teardown report or chat answer:

- **Screen for `active` first, plus worthwhile `draft` moves**: apply [playbook-rubric.md](playbook-rubric.md) §1-§2 to every borrowable lead the writer returned (your own findings when there was no writer), however many there are, without rereading the research for more, and **never pad**. Include only independent moves that stand on their own without the site's brand or unfair edge:
  - **`active` candidates**: concrete move with clear observed results in Site Research isolated to that move (list best first).
  - **Worthwhile `draft` candidates**: concrete, live, verified moves on the site that a builder could genuinely adopt even when external research cannot isolate their conversion or revenue lift — mark them in plain words as early ideas to save as a draft (noting there is no isolated result yet; never claim an unmeasured effect or attribute whole-site metrics to one feature, and skip generic fluff, brand-bound tricks, or unverified mentions).
  - **If nothing qualifies** (neither `active` nor worthwhile `draft`): skip the selection prompt and close with **one brief plain line** stating that no standalone reusable playbooks stood out from this teardown (never omit silently).
- **Zero pre-delivery deduplication**: do not call `search_playbooks`, `get_my_playbooks`, or `get_playbook` before delivering the report link or answer, and do not label candidates as new or existing yet.
- **Message first**: the report link (or answer) and brief takeaways, then all the qualifying candidates as a numbered list, best first (`active` before `draft`), in the user's chat language. One plain line each, worded as in SKILL.md Step 4: the concrete action (the move as the writer worded it), and either the result observed on that site or a plain note that no isolated result was measured yet, so it would be saved as a draft. No internal terms, tags, statuses, or IDs. How you ask is set here, not in Step 4, and nothing is said about what you skipped.
- **Then ask what to save, in the same turn**: a list without the question is only half an offer. The options are always these three, however many candidates there are and whatever the tool allows: save all (say how many) / I'll pick some / read the report first, save nothing now. With a single candidate there are two: save it / read the report first, save nothing now. A candidate is never an option of its own.
  - **With an interactive choice tool** (any tool that shows the user a question with options to click), call it right after the message: one question, single select. The message does not ask. Some clients cut or cover the message while the tool is open, so the question has to make sense by itself: say the report is saved, and name every candidate by number and short title.
    - Bad: "Save the 3 moves from this report?"
    - Good: "The example.com report is saved. Which of its moves should go into your playbooks? 1 First label without an account; 2 Watermark on the free download; 3 One page per ingredient"
  - **Without one**, or when the message is the answer to a focused question and must not be cut, close the message with one plain line: they can reply with the numbers, with "all", or skip for now.
- **After the answer**, your next message gives the report link again, because the first one may not have been seen in full.
- **If the user wants to pick**, show the numbered list once more and ask for the numbers in one plain line, without calling the tool again. Numbers they typed into the tool's own text field are already that answer. Save exactly what the numbers name, and do not ask a second time.
- **If the user skips**, acknowledge it in one brief phrase (they can ask later to extract playbooks from this report), end the turn, and do not offer again.

## 2. After the user picks (or on a direct teardown extraction)

1. **Save the three parts of the line as they are, and read what to quote.** The writer's line holds the move, how the site did it, and who it suits, worded in the report to be saved. When you have no such line, word the three yourself from the findings.
   - **The move** is the `title` and the backbone of `how_to.steps`. It already fits any product: do not put the site's own terms back in, and do not join two moves.
   - **How the site did it** is the case: `takeaway` in `proof`, with a few words on what the site is.
   - **Who it suits** is `at_a_glance.best_for`.
     - The line: `Show the finished result before asking for payment | Six labels appear in full, two free to download with a watermark | Products whose result can be judged at a glance`
     - Bad title: `Cap full free previews at 2 and promise the watermark goes without a re-render`. It tells the case over again in the site's terms, and holds two moves.
     - Good title: `Show the finished result before asking for payment`, with the six labels in `takeaway`.
   - **Quotes and missing facts come from the research**: for the research items behind each move, call `get_site_research` with `detail` `findings`, and again with `evidence` (`get_teardown_report` for an official report). Do not draft from chat memory alone. A finding's `statement` is what the evidence adds up to: when it holds a fact the line had no room for, add that fact to the case as it stands.
     - Finding: `One clip, a near miss on the last tile, drew 1.4 million views as daily players went from 900 to 6,200 in four days.`
     - Bad: `Example Puzzle posted five clips in a week, with 12,000 to 1.4 million views each, and daily players went from 900 to 6,200.` The clip that mattered is lost in a range.
     - Good: `Example Puzzle posted five clips in a week. One, a near miss on the last tile, drew 1.4 million views as daily players went from 900 to 6,200 in four days.`
   - **The evidence is what the case quotes**: copy a sentence for every fact in it that stands on a public page (section 3).
2. **Run full deduplication**: follow SKILL.md step 3 (`search_playbooks` `mode` `catalog` -> same-tag sweep across `get_my_playbooks` `mode` `dedup` and `search_playbooks` `mode` `list` -> plain-words `query` -> inspect matching entries).
   - If the user started from a direct request without naming specific tactics yet (for example, "extract playbooks from example.com"), ask once in plain words per SKILL.md step 4 before writing.
   - If the user already selected candidates from a post-teardown offer (all of them, or by number, in the tool or in a reply), act on the deduplication result directly without asking a second time where their choice already covers it:
     - **New tactic**: save `active` candidates with `knowledge_status` `active`, verify per [reviewer-brief.md](reviewer-brief.md), and reply with the linked title. Save draft-labeled candidates with `knowledge_status` `draft` via `save_my_playbook` (`action` `create`, with the evidence per section 3, and `outcome` `reference` without a `metric` when no isolated result exists), and reply directly with the returned `url`. That no result was measured belongs in the chat only. The page marks the entry as a draft, so do not carry the remark over from your list into `summary` or any other field (rubric §4).
     - **Official playbook already covers it** (nothing new to add): save nothing and share the linked official playbook title (optionally offer to attach it to a project).
     - **Private playbook already covers the same tactic**: when only appending this site as supporting proof (`update_my_playbook` `action` `evolve`, `evolution_action` `REINFORCE`, `change_type` `addition`, leaving existing steps intact), update directly, verify, and reply with the linked title noting the added case. When steps, scope, or conflicts would change (`REFINE`, `CONFLICT`, `SUPERSEDE` per [editing-playbooks.md](editing-playbooks.md), or `fork` of an official playbook), confirm in one plain line before updating.

## 3. What a case from a teardown rests on

- Grade verified teardown evidence as `L3` (`origin` `observed_external`) unless a cited primary source justifies a different level per [playbook-rubric.md](playbook-rubric.md) §5. Attach the verified site in `proof` (`site`, `verified_at`, `data_sources` `site_research` or `official_report`). Never create brand-bound case entries.
- **Public pages**: put the original page `url` in `sources[]` and the sentence that stands on that page, as Site Research recorded it, in `quotes`. When that evidence has no title, open the page and copy it; if you cannot, leave `title` out.
- **Everything else is our own research**: automatic data, your hands-on test, and every conclusion in Site Research. State the fact in `takeaway`, and that is all: it is not a quote, and it gets no entry in `sources`. `data_sources` makes the page link the case to the user's report on that site.
  - Bad: a source `puzzle.example: clips against daily players`, published by Quiet Winners, with no `url`, and a quote from it: `The five clips drew 12,000 to 310,000 views.` The reader gets a title that opens nothing and our own sentence in quotation marks.
  - Good: the five clip pages in `sources`, each quoted in its own words, the view counts in `takeaway`, and `data_sources` `["site_research"]`.
- **Verification** (finished playbooks only): what has no public page cannot be looked up, so pass the exact Site Research excerpts behind it, labelled by case, per [reviewer-brief.md](reviewer-brief.md).
