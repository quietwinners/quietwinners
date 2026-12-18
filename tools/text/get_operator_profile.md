# get_operator_profile

## Title

Inspect an operator profile, linked sites, and signals

## Description

Coming soon: until operator lookups open on Quiet Winners, this tool replies that the feature is not open yet and spends no credits. Read an operator profile in Quiet Winners, including its linked websites, confidence tiers, masked technical signals, and any private reverse-lookup overlay saved for your account. Cloud-only, read-only, and spends no credits.

Provide at least one of `operator_slug` or `host`; when both are provided, `operator_slug` takes precedence. Without a paid membership, only confirmed links and identities are shown. Each returned `operator` summarizes `identity_tier` (`confirmed`, `likely`, `possible`, or `anonymous`), `entity_kind` (`person`, `company`, or `unknown`), `merged_into_slug` when merged into a canonical profile, site counts (`visible_site_count`, `confirmed_site_count`, `hidden_site_count`, `recent_30d_new_sites`), and `combined_monthly_visits`.

Each entry in `linked_sites` reports `tier`, `link_status` (`active`, `offline`, or `detached`), whether attribution is chained (`is_chained` and `chain_path`), and `evidence_refs`. Always communicate non-confirmed links and identity tiers transparently as Quiet Winners' assessment with their supporting evidence. To look for other sites that share this operator's identifiers, call `quote_operator_xray` next.

Examples:
```json
{"host":"example.com"}
{"operator_slug":"acme-labs"}
```

## Parameters

### operator_slug

Optional canonical operator slug returned by `get_operator_profile`, `get_site_research`, or `get_watch_updates`. Provide either `operator_slug` or `host`; when both are given, `operator_slug` takes precedence.

### host

Optional website hostname (such as example.com) used to resolve the operator associated with that site. Provide either `operator_slug` or `host`; any scheme or path is stripped by the server.
