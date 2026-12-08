# get_teardown_report

## Title

Read an official teardown report

## Description

Read an official Quiet Winners teardown report for a website, returning the one-page summary and chapter list by default or one chapter with its cited evidence. Read-only and spends no credits.

Use this tool when the user wants to know how a site grew or makes money and an official report exists (indicated by `rows[].report.exists` on the leaderboard or `official_report.exists` in `plan_teardown`). Read one chapter at a time by passing `chapter`, since full reports are too large to return in one call. Do not use it to inspect knowledge base gaps or in-progress research findings (use `get_site_knowledge_base`), and if no official report exists (`REPORT_NOT_FOUND`), offer `plan_teardown` or `request_hosted_teardown` instead.

Long chapters come in parts made of whole sections, each under about 20,000 tokens: when `chapter.next_cursor` is not null, call again with `cursor` to read the next part (`chapter.part` gives its number and the total). Each part lists only the evidence its sections cite; when one section cites more evidence than fits, the rest follows in the next part with empty `markdown`. Quotes longer than about 800 characters are cut at a word or sentence boundary and marked with `quote_truncated` and `quote_length` (the full length in characters); open `url` for the full source.

Calling this tool never spends credits. When the report is not purchased (`access.purchased` is false), chapter text is omitted (even for an open leaderboard row, which exposes only the site name and one-page summary without purchase), and `access` returns `price_credits`, `balance_credits`, and a short-lived `confirm_code` (expiring at `confirm_code_expires_at`). Share the exact price and balance with the user; once they agree, call `buy_teardown_report` with that `confirm_code`, then call this tool chapter by chapter to read the report.

## Parameters

### chapter

Chapter to read: `overview` (product and team), `demand` (users and revenue), `growth` (growth channels and conversion), `entry` (market and competition), `playbook` (lessons and entry directions), or `build` (building a first version). Omit to fetch only `one_pager` and the `chapters` list.

### issue

Issue month in YYYY-MM format when a site has multiple published reports. Omit to read the latest report.

### language

Preferred report language as a BCP 47 tag (such as en or zh-Hans). Omit to use the default language; available languages are listed in `report.languages`.

### cursor

Opaque `chapter.next_cursor` token from the previous response, to read the next part of a long chapter; pass it with the same `site`, `chapter`, `issue` and `language`, and omit it for the first part. A cursor that does not match the request, or one issued before the report was updated, returns `INVALID_ARGUMENTS`; read the chapter again from the start without `cursor`.
