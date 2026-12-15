---
description: Start an evidence-backed Quiet Winners teardown for a website in quick, find-a-direction, or full mode.
argument-hint: <site> [quick|find-a-direction|full]
---

Follow `quietwinners-teardown` for `$ARGUMENTS`.

- Parse `$ARGUMENTS`: first word is `site`; optional second word (`quick`, `find-a-direction`, or `full`) is `mode` (default `find-a-direction`). If empty, call `search_leaderboard` and offer three sites to pick from.
- Start with `plan_teardown`, share the quote, balance, and estimated host effort, and wait for approval before confirming unless `quote.credits` is `0`.
