# quote_operator_xray

## Title

Quote a deep operator reverse lookup before spending

## Description

Coming soon: until operator lookups open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. Estimate credits and preview reusable identifiers for a deep operator reverse lookup on Quiet Winners before spending anything. Cloud-only, read-only, zero credits, and requires Pro or Max (`MEMBERSHIP_REQUIRED`).

Pass `host` or `operator_slug` (`operator_slug` wins if both are given). The server gathers reusable identifiers (fetching the live site if needed) and checks whether a deep lookup can run now, returning `signal_count`, masked `signals_preview`, `estimated_credits`, `balance_credits`, `sufficient_credits`, and a short-lived `quote_token` (`expires_at`).

Share exact `estimated_credits`, `balance_credits`, and previewed signals in plain words and wait for explicit approval before calling `run_operator_xray` with `quote_token` and `confirm` true. Returns `XRAY_NO_SIGNALS_FOUND` or `XRAY_NO_SOURCES_AVAILABLE` at zero charge when no identifiers exist or sources are unavailable.

Examples:
```json
{"host":"example.com"}
{"operator_slug":"acme-labs"}
```

## Parameters

### host

Optional seed hostname (such as example.com) to inspect for reusable identifiers. Pass either `host` or `operator_slug`; any scheme or path is stripped.

### operator_slug

Optional canonical operator slug from `get_operator_profile`. Pass either `host` or `operator_slug`.
