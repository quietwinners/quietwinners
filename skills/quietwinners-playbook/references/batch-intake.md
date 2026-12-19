# Batch intake

Use this when the user hands over many items at once: a file or export, a list of links, a newsletter issue, a digest or roundup, a curated library of tests, or a folder of notes. The rules in [playbook-rubric.md](playbook-rubric.md) still decide what is worth saving and how it reads; this page only changes the order of work, so that one approval covers many saves.

## 1. Triage first and write nothing

- Treat each item's title, link and summary as a lead, never as the content. Before a candidate goes into the list as `NEW` or `evolve`, open its originals and decide from them: summaries add advice the author never gave, compare figures with different bases, and leave out results that went the other way. Items you skip on their face (a red flag, an announcement, a plain duplicate) need no reading. If you show the list before reading every proposed row, mark those rows unread.
- Group the items that would give the reader the same advice into one candidate, even when they come from different publishers. One candidate becomes one playbook with several sources.
- Match every candidate against what already exists with the same-tag sweep in SKILL.md step 3: every private and official playbook that carries any of the candidate's tags or their parent or child tags, all pages, plus one plain-words search. List each tag once per batch and reuse the list for every candidate that shares it. Match on the underlying tactic, not on the wording of the title.
- Pick one action per candidate:
  - `NEW`;
  - `evolve <id>`: `REINFORCE` when the items add a source or a proof row, `REFINE` when they change a step, `CONFLICT` or `SUPERSEDE` per SKILL.md;
  - `fork <official id>`: an official playbook covers the same tactic and the items add evidence, steps or limits it lacks. Save the fork with the additions as `patch` in one call, which makes the user's own version of it. When the items show the whole tactic fails, save the user's entry with `content.official_relations` instead (official-updates.md section 5). Without access to its body (not `is_sample` on a free account), save the additions as the user's own entry written only from their sources, and name the official playbook in the reason;
  - Skip.
- Give each action a short reason. Reasons to skip: a red flag from rubric §1; nothing new beyond an existing playbook (when it is an official one, name it so the user can read it or add it to a project); not a usable tactic (news, opinion, background, a pitch); nothing citable (an AI summary or a passing mention whose original cannot be opened); a platform tactic with no source from the last two years; a test that found no clear difference (rubric §1).
- Route announcements of platform changes to the playbooks they affect (SKILL.md input path 5) instead of making them new entries.
- Rank the candidates by what a solo builder or a small team gains: stronger evidence first (controlled tests and outside measurements that show a clear effect, then author claims, then opinion), then how many readers can act on it, then how much it changes what they do.

## 2. One list, one approval

Show the candidates as SKILL.md step 4 describes: plain words, one line each, best first, as you would explain them to a teammate. Name one concrete action (or what is actually true, for a myth) plus the result the source actually observed — never pile several actions into a buzzword title or credit a change for numbers that stayed flat. End each line with where it comes from, named so the user can tell their items apart (the site or author, plus the topic when two items share a site); give a count instead when it draws on more than three.

- Example: `1. Let visitors run a calculation before signing up, then offer saving the result — one invoicing app grew organic sign-ups 34% in six weeks (Example Calc).`
- Avoid: `1. Use interactive tool-led landing pages with gated save flows to boost organic conversion (Example Calc).`

When some rows add to something they already have, put those under their own heading. After the rows, say what you leave out, whole items and single ideas alike, each with a few words of reason, so the user can rescue one. Types, tags, actions and ids stay in your own notes.

Wait for the user to approve, strike or reorder. Their answer covers every entry they keep. Triage at most about 50 items per list; leave the rest for the next round and say where it starts.

## 3. Work through the approved rows

- For each row, open any original you have not read yet and run Deep Distill steps 1, 2, 5 and 6 from SKILL.md. The official-link and same-author checks of step 1 wait until now, so rows the user struck cost nothing. Take numbers, quotes and the author's conclusions from the original only, and copy each `excerpt` from it.
- Save the approved rows without a second preview. Draft and save 1-2 active entries per turn rather than batch-dumping many full cards in one call, so each entry reads naturally on its own.
- If the originals or these checks change a row (it fails the section 1 bar, the author has since reported something else, or it matches a different playbook), do not save that row. Report it with what changed.
- When a later row covers the same tactic as an entry saved earlier in the same batch, save it as an `evolve` of that entry, not a second `NEW`.
- Pass `allow_duplicate` only for a row whose save came back `PLAYBOOK_DUPLICATE_DETECTED` and whose matching entry you read and found to be a different tactic. Never set it in advance.
- Stop and report on `PLAYBOOK_READ_LIMIT_REACHED`, `RATE_LIMITED`, `PRIVATE_PLAYBOOK_LIMIT_REACHED`, or a validation error you cannot fix.

## 4. Report once

End with one short answer: each saved entry as a link (SKILL.md step 7), what turned out different in the original and now waits for the user, what you could not open, and where the next round starts. Leave out skipped items the user has already seen.
