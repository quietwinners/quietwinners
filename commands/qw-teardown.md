---
description: Start an evidence-backed Quiet Winners teardown for a website in quick, find-a-direction, or full mode.
argument-hint: <site> [quick|find-a-direction|full]
---

Follow the `quietwinners-teardown` skill to tear down the website in `$ARGUMENTS`.

- Parse `$ARGUMENTS`: the first word is `site`, and an optional second word (`quick`, `find-a-direction`, or `full`) is `mode` (default to `find-a-direction`). If `$ARGUMENTS` is empty, ask the user for a site (for example, `/quietwinners:qw-teardown example.com` or `/quietwinners:qw-teardown example.com full`).
- Follow the skill's full workflow in order: call `plan_teardown` first, share the exact credit quote, balance, and estimated host effort, and wait for user approval before confirming unless `quote.credits` is `0`.
