# buy_teardown_report

## Title

Buy an official teardown report

## Description

Buy permanent access to an official Quiet Winners teardown report using the short-lived `confirm_code` from `get_teardown_report`. Spends credits (`price_credits`) and requires explicit user approval first.

Call only after sharing `price_credits` and `balance_credits` in plain words and getting the user's agreement. Never buy before asking, reuse a `confirm_code` on another `site`, or retry an expired code (call `get_teardown_report` again for a fresh one).

Returns `already_owned` (true at zero cost if already owned on web or MCP), `charged_credits`, `balance_credits`, and `chapters` in the report's main language. Repeating the same `confirm_code` is idempotent and never double-charges. Afterward, call `get_teardown_report` with `chapter` to read one chapter at a time (pass `language` for another available language).

## Parameters

### confirm_code

Short-lived one-time code from `access.confirm_code` in `get_teardown_report` for this exact `site`. On `CONFIRM_CODE_INVALID`, call `get_teardown_report` again.
