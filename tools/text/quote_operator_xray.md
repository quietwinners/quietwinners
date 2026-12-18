# quote_operator_xray

## Title

Quote a deep operator reverse lookup before spending

## Description

Coming soon: until operator lookups open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. Estimate the credit cost and preview reusable identifiers for a deep operator reverse lookup on Quiet Winners before spending any credits. Cloud-only, read-only, spends no credits, and requires a Pro or Max membership (`MEMBERSHIP_REQUIRED`).

Provide at least one of `host` or `operator_slug`; when both are provided, `operator_slug` takes precedence or resolves consistently with `host`. The server collects reusable identifiers for the target (fetching the live site when needed) and checks whether a deep lookup can run now, returning `signal_count`, masked `signals_preview`, `estimated_credits`, `balance_credits`, `sufficient_credits`, and a short-lived `quote_token` with `expires_at`.

Always share `estimated_credits`, `balance_credits`, and the previewed signals with the user and wait for explicit agreement before calling `run_operator_xray` with `quote_token` and `confirm` true. If no reusable identifiers exist or deep lookups are temporarily unavailable, the tool returns `XRAY_NO_SIGNALS_FOUND` or `XRAY_NO_SOURCES_AVAILABLE` without charging credits.

Examples:
```json
{"host":"example.com"}
{"operator_slug":"acme-labs"}
```

## Parameters

### host

Optional seed website hostname (such as example.com) to inspect for reusable lookup identifiers. Provide either `host` or `operator_slug`; any scheme or path is stripped by the server.

### operator_slug

Optional canonical operator slug from `get_operator_profile`. Provide either `host` or `operator_slug`.
