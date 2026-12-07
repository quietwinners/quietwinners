---
description: Browse the Quiet Winners monthly leaderboard of fast-growing websites for the latest or a chosen issue.
argument-hint: [YYYY-MM]
---

Follow the `quietwinners-board` skill to browse the Quiet Winners monthly leaderboard.

- If `$ARGUMENTS` includes a `YYYY-MM` issue month, pass it as `issue` to `search_leaderboard`; otherwise omit `issue` for the latest issue.
- Call `search_leaderboard` without filters first to inspect `facets` (`category`, `growth_engine`, `market`), present the visible rows (noting `LOCKED_ROWS_HIDDEN` when returned), then apply exact facet filters if the user wants to narrow the list.
- Example usage: `/quietwinners:qw-board` or `/quietwinners:qw-board 2026-05`.
