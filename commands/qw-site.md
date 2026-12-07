---
description: Look up a website's monthly traffic history, domain registration date, and Quiet Winners leaderboard status without starting a teardown.
argument-hint: <site>
---

Follow the `quietwinners-board` skill to check the website in `$ARGUMENTS` without starting a teardown.

- If `$ARGUMENTS` is empty, ask the user for a website hostname (for example, `/quietwinners:qw-site example.com`).
- Call `lookup_site_traffic` with `site` for monthly visit history and domain registration date (poll `get_task_result` if `status` is `pending`).
- Call `search_leaderboard` with `site` to check whether it appears on the leaderboard and whether an official report exists.
- Present the results clearly; do not call `plan_teardown` unless the user asks for a teardown.
