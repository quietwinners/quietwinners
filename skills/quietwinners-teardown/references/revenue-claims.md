# Revenue Claims and Payment Evidence (`revenue_claims`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers two questions: `revenue_claims.lines` (how the site charges money and whether each line counts) and `revenue_claims.points` (specific revenue figures found in public records or disclosures). The `quick` preset only requires `revenue_claims.lines@quick`; `find-a-direction` and `full` deepen both questions. Plan to read two to four pages: pricing and monetization pages on the site, plus public revenue dashboards, founder posts, interviews, or filings. Stop at `@quick` once the main question is answered from dossier data plus one or two pages; at `@deep`, complete every listed sub-item with original-page evidence. **Do not calculate or synthesize total headline revenue here**—this unit only records charging paths and raw data points, while the server computes revenue estimates and headline revenue via `run_site_judgment` (`judgment: "revenue"`).

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums, dates); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## revenue_claims.lines

- **What to answer**: Revenue lines and whether each counts toward this site's revenue (`@quick` and `@deep`). `value` is a `list` of `{ model, counted, reason }`:
  - `model` (enum): `subscription`, `one_time`, `usage_based`, `digital_products`, `advertising`, `sponsorship`, `affiliate`, `marketplace_fee`, `services`, `product_sales`, `enterprise_contract`, `other`.
  - `counted` (boolean): whether this line counts toward this site's revenue.
  - `reason` (text): required whenever `counted` is `false` (brief context optional when `true`).
  - Deep `sub_items`: `lines` (each way it charges money), `counted` (whether each counts and why not when excluded).
- **How to research**: Read `pricing.plans` from `get_site_dossier` first to capture primary paid models. Then scan the homepage, footer, blog, newsletter, and directory/tool pages for display ads, sponsorships, outbound affiliate links (where this site earns commission), digital downloads, marketplace take rates, services, or physical products. Document every charging path clearly even when no revenue amounts are public. Stop at `@quick` after checking pricing and primary pages; at `@deep`, check secondary pages ("Advertise", "Sponsor", "Templates", "Services") and verify entity ownership for each line.
- **Required sources**: `pricing_page`, `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) if at least one monetization path has page evidence. If verified free (no paid plans, ads, sponsorships, or affiliate links), record `supported` with one item `{ "model": "other", "counted": false, "reason": "No paid plans, ads, sponsorships, or affiliate monetization found on the site" }` and state the evidence in `statement`. Use `not_found` (with `search_scope`) if pages are unreachable or gated; use `uncertain` (with `derivation`) if ownership of a linked paid offer is ambiguous.
- **Pitfalls**:
  - Paying promoters via your own affiliate program is a growth cost, not a revenue line; use `affiliate` only when this site earns commission referring users to other businesses.
  - Classify courses, templates, icon packs, and ebooks as `digital_products`, not `one_time` (reserve `one_time` for one-off software licenses, lifetime deals, or single-purchase unlocks).
  - Exclude unrelated offers billed by a separate agency or parent portfolio (`counted: false` + `reason`).
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e3", "e7"]`, `value: [{ "model": "subscription", "counted": true, "reason": "Pro SaaS plans billed on example.com" }, { "model": "digital_products", "counted": true, "reason": "Template pack sold on /templates" }, { "model": "services", "counted": false, "reason": "Footer links to founder's separate agency domain" }]`, `sub_items: [{ "id": "lines", "answer": "Pro subscriptions ($12/mo, $96/yr), $29 template pack, and a linked agency consulting page.", "evidence": ["e3", "e7"] }, { "id": "counted", "answer": "Subscriptions and templates count for example.com; consulting is excluded as a separate agency.", "evidence": ["e3", "e7"] }]`, `statement: "Illustrative: example.com earns from Pro subscriptions and template packs; linked consulting belongs to a separate agency."`
- **Acceptance**: Shared rules apply; every `model` must match the 12-value enum; `counted: false` requires `reason`; `@deep` requires `lines` and `counted`.

## revenue_claims.points

- **What to answer**: All public revenue figures found for the site, including whose number it is, scope, basis, and as-of date (`@quick` and `@deep`). `value` is a `list` of `{ amount, currency, period, scope, basis, as_of, whose }`:
  - `amount` (number), `currency` (text, e.g., `USD`), `period` (enum: `month`, `year`, `total`), `scope` (text: site-only vs parent company), `basis` (text: MRR, ARR, monthly gross, GMV, cumulative sales), `as_of` (date: `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`), `whose` (text: source/speaker).
  - Deep `sub_items`: `points` (each figure with whose it is, scope, and basis), `as_of` (the exact date/month each figure applies to).
- **How to research**: Read `admission.identity` and `team.founders` (if recorded) from `get_site_dossier` so searches cover domain, brand, parent company, and founder names. Search across all five buckets: public revenue dashboards and startup revenue databases, founder social accounts and interviews, community threads/AMAs, press coverage, and company disclosures/filings. **Record revenue figures from multiple months for this site when available, prioritizing the most recent.** Stop at `@quick` with the freshest credible figure (or fast negative check); exhaust all five source types at `@deep` and capture both latest and historical milestone figures.
- **Required sources**: `revenue_records`, `founder_accounts`, `community`, `news`, `company_records`.
- **Status & `claim_type`**:
  - `supported` with `claim_type: "verified"`: actual payment-backed evidence matching payer and transactions (e.g., a payment-processor-verified public dashboard or audited filing for this product).
  - `supported` with `claim_type: "self_reported"`: public statements by the founder, operator, or affiliated party without independent payment verification.
  - `uncertain` (with `derivation`): conflicting claims or unclear entity/currency scope.
  - `not_found` (with `search_scope` covering all five `source_types` plus `queries`): no revenue figures found.
- **Pitfalls**:
  - Separate payer from payee: confirm whether this site or another parent entity collects the funds.
  - Record exact `scope` (single product vs multi-product studio/company) and exact `basis` (ARR, MRR, GMV, gross monthly sales, cumulative total—never treat them as interchangeable).
  - Never record funding rounds, grants, or crowdfunding raised as revenue (`team.funding` covers funding).
  - Set `as_of` to the period the figure represents, not the date you read an article reposting it.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "self_reported"`, `evidence: ["e14", "e15"]`, `value: [{ "amount": 18500, "currency": "USD", "period": "month", "scope": "example.com standalone", "basis": "MRR", "as_of": "2026-09", "whose": "Founder public post" }, { "amount": 9200, "currency": "USD", "period": "month", "scope": "example.com standalone", "basis": "MRR", "as_of": "2026-02", "whose": "Founder interview" }]`, `sub_items: [{ "id": "points", "answer": "Founder reported $18,500 standalone MRR in a post and $9,200 earlier in an interview; unverified by payment data.", "evidence": ["e14", "e15"] }, { "id": "as_of", "answer": "Latest figure applies to 2026-09; earlier benchmark applies to 2026-02.", "evidence": ["e14", "e15"] }]`, `statement: "Illustrative: the founder self-reported $18,500 standalone MRR for example.com as of 2026-09, up from $9,200 in 2026-02."`
- **Acceptance**: Shared rules apply; `period` must be `month`, `year`, or `total`; `as_of` must match `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`; `not_found` must list all five required `source_types`; `@deep` requires `points` and `as_of`.
