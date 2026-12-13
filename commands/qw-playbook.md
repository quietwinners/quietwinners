---
description: Distill a growth article, teardown, official playbook, or experiment outcome into a structured private playbook, or audit your playbook library.
argument-hint: <url-or-text | quick <note> | site <domain> | fork <playbook_id> | evolve <id> | audit>
---

Follow `quietwinners-playbook` for `$ARGUMENTS`.

- If `$ARGUMENTS` is empty, ask what the user wants to do: distill a URL or pasted text, quick-capture a draft, extract tactics from a completed site teardown, fork an official playbook, evolve an existing playbook with experiment results, or audit their playbook library.
- Route by intent:
  - `audit`: call `get_my_playbooks` with `mode` `audit` and summarize validation issues, contested entries, stale entries (over 180 days), and high-inference entries.
  - `quick <note-or-url>`: run Quick Capture (`knowledge_status` `draft`, zero-friction inbox allowing empty sources and optional phase/categories) in one turn and confirm once before calling `save_my_playbook`.
  - `site <domain>`: load verified findings via `get_site_research` or `get_teardown_report` and distill grounded `L3` tactics or case studies.
  - `fork <playbook_id>`: read the official playbook with `get_playbook` (or search first with `search_playbooks`) and fork it via `save_my_playbook` (`action` `fork`).
  - `evolve <private_playbook_id>`: read the existing playbook with `get_my_playbooks` and apply a partial `patch` (`REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`) via `save_my_playbook` (`action` `evolve`).
  - URL, thread, transcript, or pasted text: run Deep Distill (Value Gate, 1-N split, library dedup, three-tier site verification, 5-block extraction, and optional project fit).
- Always confirm with the user before writes (`save_my_playbook`, `save_my_project`) or credit-spending calls (`query_site_data`, `buy_teardown_report`, `confirm_teardown_plan`).
