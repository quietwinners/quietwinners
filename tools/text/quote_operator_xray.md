# quote_operator_xray

## Title

Quote a deep operator reverse lookup before spending

## Description

Estimate the credit cost and inspect discovered signals for a deep operator reverse lookup on Quiet Winners before spending any credits. Cloud-only, read-only, and spends no credits.

Provide at least one of `host` or `operator_slug`; when both are provided, `operator_slug` takes precedence or resolves consistently with `host`. The server inspects reusable technical and public signals for the target and checks which configured external reverse-lookup providers are available, returning `signal_count`, `available_sources_count`, masked `signals_preview`, `estimated_credits`, `balance_credits`, `sufficient_credits`, and a short-lived `quote_token` with `expires_at`.

Always share `estimated_credits`, `balance_credits`, and the previewed signals with the user and wait for explicit agreement before calling `run_operator_xray` with `quote_token` and `confirm` true. If no reusable signals exist or no configured external reverse-lookup providers are available, the tool returns `XRAY_NO_SIGNALS_FOUND` or `XRAY_NO_SOURCES_AVAILABLE` without charging credits.

Examples:
```json
{"host":"example.com"}
{"operator_slug":"acme-labs"}
```

## Parameters

### host

Optional seed website hostname (such as example.com) to inspect for reusable reverse-lookup signals. Provide either `host` or `operator_slug`; any scheme or path is stripped by the server.

### operator_slug

Optional canonical operator slug from `get_operator_profile`. Provide either `host` or `operator_slug`.
