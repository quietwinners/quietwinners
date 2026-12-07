# Dependencies and Platform Rules (`deps`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers four questions: `deps.upstream`, `deps.payment`, `deps.key_person`, and `deps.rule_changes`. All four are used in `quick` (at `@quick`) and deepened in `full` (at `@deep`). Expect to read two to four pages: docs, integration pages, privacy/sub-processor lists, checkout or store pages, and relevant platform policy updates. Stop at `@quick` once each main question is answered from dossier data plus one or two pages; at `@deep`, complete every sub-item with original-page evidence. **Record material dependency facts and dates only—do not rate risk severity here.** Synthesizing which single dependency matters most belongs in `references/judgment.md` (`top_dependency.fact`).

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums, dates); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## deps.upstream

- **What to answer**: Upstream models, APIs, and cloud services, with their terms and prices (`@quick` and `@deep`). `value` is a `list` of `{ service, kind, terms }`, where `kind` is `model`, `api`, `cloud`, or `other`. Deep `sub_items`: `services` (upstream models, APIs, and cloud services), `terms` (their published terms and prices).
- **How to research**: Read `stack.fingerprint` in `get_site_dossier` first as a lead only. Then inspect the site's integration pages, docs, security page, and privacy policy sub-processor list (often the clearest disclosure of cloud hosts, AI models, and core APIs). Stop at `@quick` once core disclosed upstream services are captured; at `@deep`, verify current pricing and API policy terms on each upstream provider's site.
- **Required sources**: `own_site`, `platform_policies`, `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) when services are disclosed on-site or observed in `stack.fingerprint` and terms are checked; `uncertain` (with `derivation`) if inferred indirectly; `not_found` (with `search_scope`) if none are disclosed or detected.
- **Pitfalls**: Absence from `stack.fingerprint` means "not detected", never "not used". Focus on operationally material services (core models, critical APIs, primary hosting/media compute), not minor analytics or font CDNs.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e6", "e9"]`, `value: [{ "service": "Example Cloud Storage", "kind": "cloud", "terms": "Metered storage and egress" }, { "service": "Example Transcription API", "kind": "api", "terms": "Per-minute API pricing; commercial use allowed" }]`, `statement: "Illustrative: example.com's sub-processor list names Example Cloud Storage and Example Transcription API as core upstream services."`
- **Acceptance**: Shared rules apply; `kind` must be `model`, `api`, `cloud`, or `other`; `@deep` requires `services` and `terms`.

## deps.payment

- **What to answer**: Payment processors, payout rails, and app store fees (`@quick` and `@deep`). `value` is a `list` of `{ provider, fee }`. Deep `sub_items`: `payments` (all applicable payment, payout, and store fee rails).
- **How to research**: Check `stack.fingerprint` and `store.pricing` in `get_site_dossier` first. Then check pricing, checkout, billing FAQ, and Terms of Service for the payment processor or merchant of record, and confirm standard fee schedules on the provider or app store policy page. Stop at `@quick` with the primary billing rail; cover every web and mobile billing surface at `@deep`.
- **Required sources**: `pricing_page`, `app_store`, `platform_policies`.
- **Status**: `supported` (`claim_type: "verified"`) when payment rails and published fees are verified; `not_applicable` (with `reason`) if the site does not charge money; `not_found` (with `search_scope`) if checkout is gated and terms name no processor; `uncertain` (with `derivation`) when enterprise or custom rates cannot be confirmed.
- **Pitfalls**: Distinguish payment processors from merchants of record (different fee and tax handling). If the product sells on both web and mobile app stores, list both rails—do not assume one commission applies everywhere.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e3", "e8", "e10"]`, `value: [{ "provider": "ExamplePay (web)", "fee": "2.9% + $0.30 standard card fee" }, { "provider": "App Store IAP", "fee": "15% small business or 30% standard commission" }]`, `statement: "Illustrative: example.com collects web payments via ExamplePay and mobile plans via App Store IAP."`
- **Acceptance**: Shared rules apply; `@deep` requires `payments`.

## deps.key_person

- **What to answer**: Whether distribution is tied to a founder's personal account (`@quick` and `@deep`). `value` is an `enum`: `yes`, `partly`, or `no`. Deep `sub_items`: `ties` (factual link between founder accounts and site traffic/conversions).
- **How to research**: Read `traffic.channels` (and `team.channels`, required before `deps.key_person@deep`) from `get_site_dossier`. Compare founder follower counts and posting activity against the site's social/referral traffic share and launch announcements. Stop at `@quick` once founder prominence is checked against channel mix; cite concrete accounts, follower numbers, and traffic shares at `@deep`.
- **Required sources**: `founder_accounts`, `our_data`.
- **Status**: `supported` when channel shares and founder accounts clearly support `yes`, `partly`, or `no`; `uncertain` (with `derivation`) when founders are anonymous or social attribution between brand and personal accounts is unclear; `not_found` (with `search_scope`) when neither founder accounts nor channel data are available.
- **Pitfalls**: A well-known founder does not automatically mean distribution depends on them—verify whether traffic and conversions actually flow through their personal account. Use `yes` for primary ongoing reliance, `partly` for meaningful contribution alongside independent channels, and `no` when acquisition runs independently.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5", "e12"]`, `value: "partly"`, `statement: "Illustrative: social drives 22% of example.com visits and the founder's 45k-follower account links launches, while search brings 58%."`
- **Acceptance**: Shared rules apply; `value` must be `yes`, `partly`, or `no`; `@deep` requires `ties`.

## deps.rule_changes

- **What to answer**: Whether relevant platform rules changed, and when (`@quick` and `@deep`). `value` is a `list` of `{ platform, change, date }` (`date`: `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). Deep `sub_items`: `changes` (relevant rule changes with dates).
- **How to research**: Read `traffic.channels` from `get_site_dossier` first (plus `deps.upstream` / `deps.payment` if recorded) to see which platforms dominate. Then check official policy changelogs and credible news for algorithm updates, API terms/pricing changes, ad restrictions, or suspension/delisting waves affecting *those specific platforms and tactics*. Stop at `@quick` after checking the top one or two platforms; cover all major platform dependencies at `@deep`.
- **Required sources**: `platform_policies`, `news`.
- **Status**: `supported` (`claim_type: "verified"`) when dated relevant changes are confirmed on official policies or credible news; `not_found` (with `search_scope` covering `platform_policies` and `news`) when no relevant rule changes occurred on key platforms; `uncertain` (with `derivation`) for unconfirmed community enforcement rumors.
- **Pitfalls**: Include only changes relevant to this site's actual playbook—do not list every routine platform release. Explicitly note dates when a rule change happened *after* the site's playbook was last shown to work. State facts only without forecasting bans.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e16"]`, `value: [{ "platform": "Major Search Engine", "change": "Scaled content abuse policy tightened against templated thin pages", "date": "2024-03" }]`, `statement: "Illustrative: Major Search Engine tightened its scaled-content policy in 2024-03, directly affecting example.com's templated SEO pages."`
- **Acceptance**: Shared rules apply; `date` must match `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`; `@deep` requires `changes`.
