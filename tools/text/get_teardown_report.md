# get_teardown_report

## Title

Read an official teardown report

## Description

Read an official Quiet Winners teardown report for a website, returning `one_pager` (its `intro` says what the site is, before how it grew, what it earns, and what building one takes) and the `chapters` list by default (`chapters[].available` shows whether each chapter is readable) or one `chapter` with cited evidence. Newer reports (`format_version` `v2_mcp`) also return structured `overview_findings` and public `overview_evidence` on overview and locked responses. Read-only and spends no credits.

Use when an official report exists (`rows[].report.exists` on the leaderboard or `official_report.exists` in `plan_teardown`). Read one `chapter` at a time; full reports are too large for one call. Use `get_site_research` for private research or in-progress findings; on `REPORT_NOT_FOUND`, offer a self-run teardown with `plan_teardown`.

Long chapters split into whole-section parts under ~20,000 tokens: `chapter.part` gives index and total, and `chapter.next_cursor`, when present, is the `cursor` of the next part. Each part includes only evidence cited by its sections (overflowing evidence continues in the next part with empty `markdown`). For `observation` items, `evidence[].quote` is a reader-facing summary rather than verbatim page text. Quotes over ~800 chars trim cleanly and set `quote_truncated` (true) and `quote_length` (full length in Unicode code points); open `url` for the full text.

When `access.purchased` is false, chapter prose and paid chapter subtitles are omitted (`chapters` lists standard chapter names and `section_count` only, alongside the site name and one-page summary), `cursor` is ignored, and `access` returns `price_credits`, `balance_credits`, and a `confirm_code` valid for 10 minutes. Buying takes the user's agreement to that price: `buy_teardown_report` with `confirm_code`.

## Parameters

### chapter

Chapter to read: `overview` (product and team), `demand` (users and revenue), `growth` (growth channels and conversion), `entry` (market and competition), `playbook` (lessons and entry directions), or `build` (building a first version). Omit for `one_pager` and the `chapters` list only.

### issue

Issue month in YYYY-MM format when a site has multiple published reports. Omit for the latest report.

### language

Preferred report language as a BCP 47 tag (such as en or zh-Hans). Omit for the default; available languages appear in `report.languages`.

### cursor

Opaque `chapter.next_cursor` token from the previous response for the next part of a long chapter; omit on the first part. Matches the resolved report, language, and chapter rather than raw input spelling. Changing site, chapter, or language, or passing a stale pre-revision cursor, returns `INVALID_ARGUMENTS` (restart without `cursor`). Ignored when `access.purchased` is false.
