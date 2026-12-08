# buy_teardown_report

## Title

Buy an official teardown report

## Description

Buy permanent access to an official Quiet Winners teardown report using the short-lived `confirm_code` returned by `get_teardown_report`. Spends credits (see `price_credits` in `get_teardown_report`) and requires explicit user approval first.

Use this tool only after sharing `price_credits` and `balance_credits` from `get_teardown_report` with the user and receiving their agreement to buy. Never purchase before asking, never reuse a `confirm_code` for another `site`, and never retry an expired code (call `get_teardown_report` again for a fresh code).

Returns `already_owned` (true with zero charge if already bought on the web or via MCP), `charged_credits`, `balance_credits`, and the `chapters` list in the report's primary language. Repeating the same `confirm_code` is idempotent and never charges twice. After purchase, call `get_teardown_report` with `chapter` to read one chapter at a time (pass `language` to read another available language).

## Parameters

### confirm_code

Short-lived one-time confirmation code returned in `access.confirm_code` by `get_teardown_report` for this exact `site`. If expired or invalid (`CONFIRM_CODE_INVALID`), call `get_teardown_report` again.
