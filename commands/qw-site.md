---
description: Look up a website's monthly traffic history, domain registration date, and Quiet Winners leaderboard status without starting a teardown.
argument-hint: <site>
---

Follow `quietwinners-board` for the site in the arguments, without starting a teardown.

- If the arguments are empty, ask for a hostname (for example, `example.com`).
- Call `lookup_site_traffic` (if `status` is `pending`, wait `retry_after_seconds` then call `get_task_result`) and `search_leaderboard` with `site`.
- Answer plainly with the numbers, registration date, and leaderboard status; only call `plan_teardown` if the user asks for a teardown.

Arguments: $ARGUMENTS
