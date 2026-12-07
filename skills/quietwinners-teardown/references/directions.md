# Entry Directions (`directions`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers two `@deep`-only questions that identify and stress-test concrete ways a newcomer could enter around this site: `directions.candidates` and `directions.check`. Both are used in `find-a-direction` and `full`. First propose at least three concrete, buildable candidate directions grounded in recorded gaps, complaints, or underserved segments; then run a three-part reality check on **every** candidate—whether this site already does it, whether rivals do it (including ones that tried and stopped), and whether real demand exists. Expect to read three to six pages across this site, rival sites, search results, and community threads, plus run on-demand `demand_terms.volume` via `query_data_source`. Final verdicts (`open`, `taken`, `insufficient`) are made later in `references/judgment.md` (`direction_verdict.verdict`).

## Shared acceptance rules

- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason` (for example, regulated or exclusive-resource business unsuitable for indie entry).
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, item counts); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## directions.candidates

- **What to answer**: At least three concrete candidate entry directions, each with a short slug ID, title, and evidence-backed basis (`@deep` only). `value` is a `list` of at least 3 items (`min_items: 3`), each `{ id, title, basis }`:
  - `id` (text): short lowercase hyphenated identifier (e.g., `eu-vat-invoicing`, `offline-cli-invoices`) reused verbatim as `param` in `directions.check` and `direction_verdict.verdict`.
  - `title` (text): clear, concrete description of the narrow product or angle.
  - `basis` (text): the specific complaint, omitted feature, unserved audience, or pricing gap from the dossier that motivates it.
  - Deep `sub_items`: `candidates` (at least three candidate directions with short IDs), `basis` (the concrete gaps, complaints, or underserved users behind each).
- **How to research**: Call `get_site_dossier` (`detail: "findings"`) first to read required prerequisites `rivals.list`, `audience.job`, and `usage.evidence`, plus helpful context from `usage.voices`, `pricing.vs_rivals`, `product.diff`, `category.why_now`, and `audience.payer`. Derive candidates directly from real user friction or unserved sub-segments (for example, a recurring complaint in `usage.voices`, an overpriced tier, a missing regional compliance workflow, or an underserved adjacent persona). Do not invent generic ideas disconnected from dossier evidence.
- **Required sources**: `community`, `review_sites`, `our_data`.
- **Status**: `supported` when at least 3 grounded, distinct, buildable candidate directions are proposed from dossier evidence; `not_applicable` (with `reason`) when the site relies on regulated licensing, proprietary network lock-in, or exclusive assets such that giving indie entry directions would be misleading; `uncertain` (with `derivation`) if user complaints and rival data are too thin to ground 3 solid angles.
- **Pitfalls**:
  - **Keep every candidate buildable by a solo developer or small team**: narrow the wedge ("VAT-compliant invoice generator for EU cross-border contractors"), not a vague slogan ("build a better invoicing platform").
  - **Use stable lowercase hyphenated `id` slugs**: every `id` here must match the `param` string passed to `directions.check` and `direction_verdict.verdict` later.
  - **Distinct candidates**: do not submit three slight rewordings of the same idea just to hit `min_items: 3`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e12", "e18", "e21"]`, `value: [{ "id": "eu-vat-freelancers", "title": "EU reverse-charge VAT invoice builder for cross-border solo contractors", "basis": "Users in usage.voices complain about missing EU VAT reverse-charge templates" }, { "id": "offline-local-invoices", "title": "Local-first desktop/web invoice generator with zero cloud account", "basis": "Privacy-conscious users hesitate to upload client billing data to SaaS" }, { "id": "agency-retainer-tracker", "title": "Lightweight retainer hours-to-invoice tool for 2-5 person studios", "basis": "Users cancel when moving beyond single-freelancer billing but dislike $29 accounting suites" }]`, `sub_items: [{ "id": "candidates", "answer": "Three scoped angles: eu-vat-freelancers, offline-local-invoices, and agency-retainer-tracker.", "evidence": ["e12", "e18", "e21"] }, { "id": "basis", "answer": "Grounded in non-US/EU tax complaints, privacy friction, and solo-to-studio churn in usage.voices.", "evidence": ["e12", "e18"] }]`, `derivation: "Synthesized directly from recorded complaints, cancellation drivers, and rival pricing gaps in the dossier."`, `statement: "Illustrative: proposed 3 entry candidates around example.com: eu-vat-freelancers, offline-local-invoices, and agency-retainer-tracker."`
- **Acceptance**: Shared rules apply; `@deep` only; `value` must have at least 3 items with `id`, `title`, and `basis`; requires `candidates` and `basis` in `sub_items`.

## directions.check

- **What to answer**: One finding **per candidate direction** (`param` set to that candidate's exact `id`, minimum 3 parameterized findings) checking three facts: whether this site already does it, whether rivals do it (including ones that tried and stopped), and whether people want it (`@deep` only). `value` is `text`. Deep `sub_items`:
  - `site_does_it` — whether this site already offers or announced this direction.
  - `rivals_do_it` — whether named or unnamed rivals do it, including past attempts that shut down.
  - `demand` — whether search volume, community requests, or market evidence show people want it.
- **How to research**:
  1. Read `directions.candidates` from `get_site_dossier` and ensure `demand_terms.volume` has been fetched via `query_data_source` for relevant demand keywords covering each candidate.
  2. **Check `site_does_it`**: inspect already-collected pages for this site first; if anything is unclear, check its feature pages, pricing tiers, FAQ, changelog, blog, job posts, and product announcements so you do not miss an existing or recently shipped capability.
  3. **Check `rivals_do_it`**: check every rival named in `rivals.list` one by one, then run one or two targeted searches for unnamed niche tools addressing the exact angle—explicitly checking whether earlier startups built it and later shut down or pivoted away (dead attempts are critical market evidence).
  4. **Check `demand`**: combine `demand_terms.volume` search volume and trend from the dossier with real community questions, complaints, workarounds, and willingness-to-pay mentions.
  5. **Evidence rule**: **any conclusion that this site or a rival already does it must attach an evidence ID** pointing to the exact feature page, changelog, or product page.
- **Required sources**: `own_site`, `rival_sites`, `community`, `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) when all three checks are concretely verified with primary evidence; `uncertain` (with `derivation`) when one of the three checks remains inconclusive (e.g., unclear rival coverage or zero search-volume data); `not_found` (with `search_scope`) if none of the three checks yield observable data.
- **Pitfalls**:
  - **Never claim "this site does not do it" after reading only the homepage**: check pricing tables, docs, FAQ, and recent changelogs.
  - **Never skip checking failed or discontinued rivals**: a graveyard of shut-down tools serving the exact angle warns of hidden distribution or monetization traps.
  - **Keep `param` exact**: set `findings[].param` to the exact lowercase hyphenated `id` from `directions.candidates` (e.g., `"param": "eu-vat-freelancers"`).
  - Do not assign the final verdict (`open` / `taken` / `insufficient`) inside `directions.check`; report the three factual checks cleanly so `direction_verdict.verdict` can synthesize them.
- **Example (illustrative)**: `param: "eu-vat-freelancers"`, `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e3", "e21", "e31", "e32"]`, `value: "Site: example.com lacks EU reverse-charge VAT validation in docs/changelog. Rivals: Rival A supports EU VAT on its $29 tier; two niche EU tools exist, one shut down in 2025. Demand: 2,400/mo growing searches and active EU freelancer forum threads."`, `sub_items: [{ "id": "site_does_it", "answer": "No: pricing, docs, and 2026 changelog confirm example.com lacks EU reverse-charge VAT validation.", "evidence": ["e3", "e31"] }, { "id": "rivals_do_it", "answer": "Yes: Rival A includes EU VAT on its $29 plan, and one niche EU tool serves this angle (another shut down in 2025).", "evidence": ["e21", "e32"] }, { "id": "demand", "answer": "Demand keywords show 2,400 monthly searches (growing) plus 14 recent forum requests for lightweight EU VAT invoicing.", "evidence": ["e12", "e31"] }]`, `statement: "Illustrative: example.com lacks EU reverse-charge VAT, Rival A and a niche tool cover it, and search/forum demand is growing."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `param` matching each candidate `id` (at least 3 parameterized findings) and all three sub-items (`site_does_it`, `rivals_do_it`, `demand`); every "already done" claim must cite an evidence ID.
