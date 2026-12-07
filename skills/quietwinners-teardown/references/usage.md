# Usage and Reputation (`usage`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers five questions testing whether real people use the product and whether usage lasts: `usage.evidence`, `usage.voices`, `usage.retention_mechanism`, `usage.retention_outcome`, and `usage.persistence`. `find-a-direction` and `full` deepen all five questions. **Payment is one form of usage evidence, not a gate**: free products with real active users can be well supported here, while dollar revenue figures belong in `revenue_claims`. Keep two sides of persistence separate: **retention mechanisms** (observable product or billing hooks) and **retention outcomes** (return visits, cross-period use, repeat purchases—often sparse in public data). **A retention mechanism does not prove users stay, and frequent team updates do not equal user retention.** Read auto-collected `store.metrics` and `reviews_data.ratings` from `get_site_dossier` first (and on-demand `social.mentions` via `query_data_source` on Reddit and X for deep reputation checks), then inspect two to four community or review pages. Stop at `@quick` with the main answer from dossier data plus one or two pages; complete every sub-item with original-page evidence at `@deep`.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## usage.evidence

- **What to answer**: Evidence that real people use the product, plus scale signals and whether each is self-reported (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `real_use` (concrete reviews, posts, counts, or case studies), `scale` (scale signals and whether each is self-reported or independent).
- **How to research**: Read `store.metrics`, `reviews_data.ratings`, and any `social.mentions` from `get_site_dossier` first. Supplement with independent forum discussions, social posts, review sites, or public user examples (shared links, community showcases). Stop at `@quick` once independent usage evidence and primary scale claims are documented; separate verified vs self-reported scale signals explicitly at `@deep`.
- **Required sources**: `community`, `review_sites`, `app_store`, `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) when independent usage signals (third-party reviews, store download/rating counts, organic community posts) exist; `supported` (`claim_type: "self_reported"`) if the only scale signals come from the operator itself (make clear independent usage was weak or absent); `uncertain` (with `derivation`) if sparse or ambiguous mentions; `not_found` (with `search_scope`) if no real-user trace exists across all required sources.
- **Pitfalls**: An on-site badge claiming "100,000 users" is `self_reported`, never verified usage. A single stray review or comment cannot support a broad claim of sustained demand.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e4", "e11", "e19"]`, `value: "Independent use is evidenced by 1,420 iOS store ratings (4.6 avg) and 18 organic Reddit threads sharing invoice exports; the homepage claim of '80,000 freelancers' is self-reported."`, `sub_items: [{ "id": "real_use", "answer": "1,420 iOS ratings and 18 independent Reddit threads discussing workflow use.", "evidence": ["e4", "e11"] }, { "id": "scale", "answer": "Store rating count (1,420) is independent; homepage '80,000 freelancers' claim is self-reported.", "evidence": ["e4", "e19"] }]`, `statement: "Illustrative: example.com shows real use via 1,420 store ratings and 18 Reddit threads; its 80k-user claim is self-reported."`
- **Acceptance**: Shared rules apply; `@deep` requires `real_use` and `scale`.

## usage.voices

- **What to answer**: Representative user praise, complaints, and reasons users cancel or leave (`@quick` and `@deep`). `value` is a `list` of `{ kind, summary }`, where `kind` is `praise`, `complaint`, or `cancel_reason`. Deep `sub_items`: `praise`, `complaints`, `cancel_reasons` (all three required at `@deep`).
- **How to research**: Read `reviews_data.ratings`, `store.metrics`, and `social.mentions` from `get_site_dossier` first (at `@deep`, call `query_data_source` for `social.mentions` on Reddit and X if not yet fetched). If dossier mentions do not cover all three angles, search community threads, third-party review profiles, and app store review text directly. Stop at `@quick` with dominant themes; populate all three buckets at `@deep` (note explicitly if no cancellation reasons appeared after searching).
- **Required sources**: `community`, `review_sites`, `app_store`.
- **Status**: `supported` (`claim_type: "verified"`) when representative user voices are quoted from primary sources; `uncertain` (with `derivation`) when sample size is tiny (e.g., 1–2 comments); `not_found` (with `search_scope`) when no user voices exist across community, reviews, and app stores.
- **Pitfalls**: App store reviews do not verify paid purchases—treat them as reputation signals, not proof of paying subscribers. Keep every evidence `quote` in its original language without translating. Pick sharp, representative recurring themes rather than dumping dozens of repetitive quotes.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e11", "e12", "e18"]`, `value: [{ "kind": "praise", "summary": "Fast PDF layout with no account setup needed to test" }, { "kind": "complaint", "summary": "Limited multi-currency tax presets outside US/EU" }, { "kind": "cancel_reason", "summary": "Freelancers cancel once client work shifts to full bookkeeping suites" }]`, `sub_items: [{ "id": "praise", "answer": "Users praise fast clean PDF output and zero-signup preview.", "evidence": ["e11"] }, { "id": "complaints", "answer": "Users report weak tax presets outside US and EU.", "evidence": ["e12"] }, { "id": "cancel_reasons", "answer": "Multiple users cancelled after outgrowing simple invoicing into bookkeeping.", "evidence": ["e18"] }]`, `statement: "Illustrative: users praise example.com's fast PDFs, complain about non-US/EU tax gaps, and cancel when moving to bookkeeping suites."`
- **Acceptance**: Shared rules apply; `kind` must be `praise`, `complaint`, or `cancel_reason`; `@deep` requires `praise`, `complaints`, and `cancel_reasons`.

## usage.retention_mechanism

- **What to answer**: Product, data, or billing mechanisms designed to keep users coming back (`@quick` and `@deep`). `value` is a `list` of `{ mechanism }`. Deep `sub_items`: `mechanisms`.
- **How to research**: Inspect the site's feature pages, pricing/billing terms (e.g., rollover credits, annual lock-in, seat sharing), and community discussions mentioning switching costs, stored client data, recurring schedules, or cancellation friction.
- **Required sources**: `own_site`, `pricing_page`, `community`.
- **Status**: `supported` (`claim_type: "verified"`) when observable mechanisms are documented (or when confirmed the product is stateless/transactional with minimal lock-in—state that explicitly); `not_found` (with `search_scope`) if product and pricing flows cannot be inspected.
- **Pitfalls**: Describe observable hooks factually (stored history, recurring reminders, rollover credits, custom integrations, annual discounts, cancellation steps) without claiming those hooks actually achieve high retention.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e3", "e11"]`, `value: [{ "mechanism": "Saved client directory and past invoice history" }, { "mechanism": "Automated monthly recurring invoice reminders" }]`, `statement: "Illustrative: example.com retains users through saved client records and automated recurring invoice reminders."`
- **Acceptance**: Shared rules apply; `@deep` requires `mechanisms`.

## usage.retention_outcome

- **What to answer**: Observable evidence of actual return visits, use across billing periods, or repeat purchases (`@deep` only). `value` is `text`. Deep `sub_items`: `outcomes`.
- **How to research**: Check dossier `social.mentions`, `reviews_data.ratings`, and any traffic/cohort disclosures first; then search community threads and long-term user reviews for explicit multi-month or multi-year usage statements, renewal confirmations, or published retention/churn metrics.
- **Required sources**: `community`, `review_sites`, `our_data`.
- **Status**: `supported` (`claim_type: "verified"` or `"self_reported"`) when multi-period usage, repeat purchases, or cohort metrics are directly evidenced; `uncertain` (with `derivation`) when only indirect hints exist; `not_found` (with `search_scope`) when public retention outcome evidence is absent—this is common and completely valid.
- **Pitfalls**: **Never substitute retention mechanisms or active team shipping logs for retention outcomes.** Public retention outcomes are frequently missing; report `not_found` with `search_scope` rather than stretching thin clues.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e11", "e20"]`, `value: "Four independent reviews and forum posts confirm multi-year paid renewal (1-3 years of monthly client billing); no aggregate churn rate is published."`, `sub_items: [{ "id": "outcomes", "answer": "Four independent users explicitly report renewing for 1-3 years; aggregate cohort retention is unpublished.", "evidence": ["e11", "e20"] }]`, `statement: "Illustrative: four independent users report 1-3 years of repeat billing on example.com; aggregate retention is unpublished."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `outcomes`.

## usage.persistence

- **What to answer**: Whether demand is one-off, recurring, or mixed (`@quick` and `@deep`). `value` is an `enum`: `one_off`, `recurring`, or `mixed`. Deep `sub_items`: `pattern` (whether the same user needs it repeatedly, or steady cohorts of new users keep needing it).
- **How to research**: Read `usage.evidence` (required prerequisite) and any `usage.voices` / `usage.retention_outcome` findings from `get_site_dossier`. Evaluate the underlying job frequency from user reviews and community discussions.
- **Required sources**: `community`, `review_sites`.
- **Status**: `supported` when user use cases clearly fit `one_off`, `recurring`, or `mixed`; `uncertain` (with `derivation`) when usage spans unclear horizons; `not_found` (with `search_scope`) when user workflows cannot be observed.
- **Pitfalls**: Match persistence to product purpose—do not penalize a naturally one-off task (like moving checklists, event invites, or occasional document conversion) for lacking monthly renewals; evaluate whether new cohorts continuously need the job instead.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e11", "e20"]`, `value: "recurring"`, `statement: "Illustrative: freelancers invoice clients every month, making demand for example.com recurring."`
- **Acceptance**: Shared rules apply; `value` must be `one_off`, `recurring`, or `mixed`; `@deep` requires `pattern`.
