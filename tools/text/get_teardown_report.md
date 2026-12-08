# get_teardown_report

## Title

Read an official teardown report

## Description

Read an official Quiet Winners teardown report for a website, returning the one-page summary and `chapters` list by default (`chapters[].available` shows whether the caller can currently read each chapter) or one `chapter` with its cited evidence. Read-only and spends no credits.

Use when an official report exists (`rows[].report.exists` on the leaderboard or `official_report.exists` in `plan_teardown`). Pass `chapter` to read one chapter at a time; full reports are too large for one call. Not for a site's private knowledge base or in-progress findings (use `get_site_knowledge_base`); on `REPORT_NOT_FOUND`, offer `plan_teardown` or `request_hosted_teardown`.

Long chapters split into whole-section parts under about 20,000 tokens each: `chapter.part` gives the part number and total, and when `chapter.next_cursor` is not null, call again with `cursor` for the next part. Each part lists only the evidence its sections cite (an item cited across multiple parts appears in each); if one section's evidence overflows a part, the rest follows in the next part with empty `markdown`. For `observation` items, `evidence[].quote` is a reader-facing summary sentence rather than verbatim webpage text. Any `evidence[].quote` over about 800 characters is cut at a word or sentence boundary and includes `quote_truncated` (true) and `quote_length` (omitted unless cut; full length in Unicode code points, not UTF-16 code units); open `url` for the full source.

When `access.purchased` is false, chapter text is omitted (even for an open leaderboard row, which exposes only the site name and one-page summary), `cursor` is ignored, and `access` returns `price_credits`, `balance_credits`, and a short-lived `confirm_code` (`confirm_code_expires_at`). Share the price and balance with the user; once they agree, call `buy_teardown_report` with `confirm_code`, then read chapter by chapter.

## Parameters

### chapter

Chapter to read: `overview` (product and team), `demand` (users and revenue), `growth` (growth channels and conversion), `entry` (market and competition), `playbook` (lessons and entry directions), or `build` (building a first version). Omit to fetch only `one_pager` and the `chapters` list.

### issue

Issue month in YYYY-MM format when a site has multiple published reports. Omit to read the latest report.

### language

Preferred report language as a BCP 47 tag (such as en or zh-Hans). Omit to use the default language; available languages are listed in `report.languages`.

### cursor

Opaque `chapter.next_cursor` token from the previous response to read the next part of a long chapter; omit for the first part. Matched to the resolved report, language, and chapter rather than raw input spelling (omitting `issue` vs. passing the same issue, zh-CN vs. zh-Hans, or www. host variants all match). Changing the site, chapter, or language, or using a cursor from before a report revision, returns `INVALID_ARGUMENTS`; restart without `cursor`. Ignored when `access.purchased` is false, returning the price and `confirm_code` as usual.
