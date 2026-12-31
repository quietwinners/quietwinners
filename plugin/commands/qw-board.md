---
description: Browse the Quiet Winners monthly leaderboard of fast-growing websites for the latest or a chosen issue.
argument-hint: [YYYY-MM]
disable-model-invocation: true
---

Follow `quietwinners-board` to browse the monthly leaderboard.

- When the arguments name a `YYYY-MM` month, pass it as `issue` to `search_leaderboard`; otherwise omit `issue` for the latest issue.
- Call without filters first to read `facets`, present visible rows plainly (say clearly when `LOCKED_ROWS_HIDDEN` hides locked rows on the free tier, and end with the line the skill describes for `UNLOCK_WITH_MEMBERSHIP`), and filter with exact facet values only when the user asks.
- Set `sort` when the user asks for the fastest-growing, largest, top-earning, or newest sites; `rank` answers none of those.

Arguments: $ARGUMENTS
