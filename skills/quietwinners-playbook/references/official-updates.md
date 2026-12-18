# Official updates and alignment

A private entry forked from an official playbook carries `upstream` in `get_my_playbooks`:

- `edited` `false`: an unedited fork. It is a link that always shows the latest official version, so there is nothing to merge. Read its body with `get_playbook`. The first edit makes the user's own copy of the version current at that moment.
- `edited` `true`: the user's own copy, based on official `version`. `behind` `true` means the official playbook has changed since (`current_version`).

Both passes below need access to official bodies. A free account sees only titles and summaries, so skip them there.

## 1. Merge an official update into a copy

Run it when an entry shows `behind` `true` (the audit lists these in `upstream_behind_ids`) or when the user asks. Do one entry at a time, and ask before starting several.

1. Read three versions:
   - the official base: `get_playbook` with `playbook_id` and `version` set to `upstream.version`;
   - the current official version: `get_playbook` without `version`;
   - the copy: `get_my_playbooks` with `private_playbook_id` and `include_revisions` `true`, for its change reasons.

   Note the three numbers: the base, the official version now, and the copy now.
2. List what each side changed since the base, with its reason. Take the official side from the newer version's `history`, and the user's side from the copy's `history` and revisions. A change means a change of meaning, not of wording.
3. Rebuild on the current official version. Start from it, then re-apply each of the user's changes that still holds (`evolve` takes only a `patch`, so the rebuild goes through `fork`, step 5). Drop the changes that the update already made or made obsolete. When both sides changed the same point, keep the user's version only if their own evidence supports it (a run, or a source the official version lacks); otherwise take the official one and say so.
4. Read the whole result for contradictions, not only the places that changed:
   - two statements that clash;
   - a step that relies on something removed;
   - a number cited against a source that no longer says it;
   - `conditions` or `skip_if` that no longer match the steps.

   Fix each one, then read it back with rubric §8.
5. Check it with `save_my_playbook` and `validate_only` `true`, using:
   - `action` `fork`, `source_playbook_id`, and the copy's `private_playbook_id` and `base_version`;
   - the user's kept changes as `patch`, which the server applies to the latest official version, or the whole rebuilt text as `content`;
   - a `change_reason` that names both versions.

   The server records the official version it used in `content.upstream`. Re-read the official playbook right before saving if time has passed.
6. Show the user two short lists in their own words:
   - what the official update changes in their copy;
   - which of their own changes were kept, adjusted or dropped, and why.

   Name the three version numbers once. Save only after they confirm.
7. If the user declines the update, leave the copy as it is and move its base to the current official version with `patch.set_upstream`. The reminder then stops until the next official change.

Never merge field by field or line by line. Two edits in different places can still contradict each other.

## 2. Align a library after an upgrade

Offer this once, when the audit carries the `ALIGN_WITH_OFFICIAL` hint (sent for two weeks after a user gains access to official bodies), or when the user asks. Never start it unasked. `align_candidate_ids` lists the entries to check: no official base, and the same type and main tag as an official playbook.

1. For each candidate, find the official playbooks that make the same lever with the same-tag sweep (SKILL.md step 3), and read them.
2. Put each candidate in one row:
   - **Covered**: the official playbook says everything the entry says, and the entry has no run, source, step or limit that the official one lacks. Turn it into an unedited fork in place: `save_my_playbook` with `action` `fork`, `source_playbook_id`, `private_playbook_id` and `base_version`. Its id and labels stay the same, and its old text stays in its revisions.
   - **Adds something**: the entry has its own runs, sources, steps or limits. Rebuild it on the current official version and keep the additions: `fork` with `source_playbook_id`, its `private_playbook_id` and `base_version`, and the additions as `patch` (or the whole rebuilt text as `content`), following steps 3-6 of the merge above.
   - **Unsure**: the lever turns out to be different on closer reading, or the match is only partial. Leave it as it is.
   - **No official counterpart**: keep it as it is.
3. Show one table (entry, official match, row, what is kept) and get one approval for it. Then work through the approved rows and report once.
