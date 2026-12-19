# get_operator_profile

## Title

Inspect an operator profile, linked sites, and signals

## Description

Coming soon: until operator lookups open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. Read an operator profile in Quiet Winners, including linked websites, confidence tiers, masked technical signals, and any private reverse-lookup overlay saved on your account. Cloud-only, read-only, and spends no credits.

Pass `operator_slug` or `host` (if both are given, `operator_slug` wins). Without a paid membership, only confirmed links and identities appear. Returns `operator` (`identity_tier`: `confirmed`, `likely`, `possible`, or `anonymous`; `entity_kind`: `person`, `company`, or `unknown`; `merged_into_slug`; site counts; `combined_monthly_visits`), `linked_sites` (`tier`, `link_status`: `active`, `offline`, or `detached`; `is_chained` and `chain_path`; `evidence_refs`), `signals`, and `private_overlay`.

Present non-confirmed links and identity tiers clearly as Quiet Winners' assessment alongside their supporting evidence. Call `quote_operator_xray` next to check for other sites sharing this operator's identifiers.

Examples:
```json
{"host":"example.com"}
{"operator_slug":"acme-labs"}
```

## Parameters

### operator_slug

Optional canonical operator slug from `get_operator_profile`, `get_site_research`, or `get_watch_updates`. Pass either `operator_slug` or `host` (`operator_slug` wins if both are given).

### host

Optional hostname (such as example.com) to look up its operator. Pass either `operator_slug` or `host`; any scheme or path is stripped.
