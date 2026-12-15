# Who Uses It and For What (`audience`)

**Every evidence `quote` must keep the exact original language of the source page; never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers five questions defining the real user base, job to be done, prior alternatives, payment motive, and buyer type: `audience.job`, `audience.replaced`, `audience.motive`, `audience.claimed_vs_actual`, and `audience.payer`. `find-a-direction` requires `audience.job@quick` and automatically includes `audience.payer@quick` as free background context (recordable, though not required to complete the plan); `full` deepens all five questions. Read any existing site research records via `get_site_research` (`detail: "findings"`, filtering with `units`) first, then inspect two to four pages across the site's homepage/pricing pages, community threads, and third-party review profiles. Stop at `@quick` once the main question is answered from site research data plus at most one or two pages; complete every sub-item with original-page evidence at `@deep`.

## audience.job

- **What to answer**: The concrete situation and trigger that send people to the product, and the job they want done (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `trigger` (situation/event prompting usage), `job` (the concrete task users want finished).
- **How to research**: Read any `social.mentions` or `reviews_data.ratings` in site research via `get_site_research` (`detail: "findings"`) first, then inspect the homepage/use-case pages alongside community posts and reviews describing when and why users actually opened the product. Stop at `@quick` with the core job and trigger; separate `trigger` and `job` cleanly with user-backed quotes at `@deep`.
- **Required sources**: `own_site`, `community`, `review_sites`.
- **Status**: `supported` (`claim_type: "verified"`) when real user reports confirm the trigger and job (or when site use cases align cleanly with user feedback); `uncertain` (`claim_type: "self_reported"`, with `derivation`) when only landing-page marketing claims exist with no independent user voice; `not_found` (with `search_scope`) if neither site nor user evidence clarifies the job.
- **Pitfalls**: **When landing-page claims and real users disagree on the scenario, trust real users** and note the gap (elaborated in `audience.claimed_vs_actual` at `@deep`). Avoid generic jobs ("be more productive"); name the concrete task ("generate a clean client invoice right after finishing a freelance milestone").
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e11"]`, `value: "Trigger: finishing a freelance project and needing to bill a client immediately. Job: generate and send a clean, branded PDF invoice with payment details in minutes."`, `statement: "Users turn to example.com after finishing client work to produce and send a branded PDF invoice quickly."`
- **Acceptance**: `@deep` requires `trigger` and `job`.

## audience.replaced

- **What to answer**: What users used or did before adopting this product (`@quick` and `@deep`). `value` is a `list` of `{ name, kind }`, where `kind` is `manual_work`, `older_tool`, `rival`, or `not_done`. Deep `sub_items`: `before`.
- **How to research**: Check `social.mentions` in site research via `get_site_research` (`detail: "findings"`), user reviews, and "switched from" or "before using X" community threads; check the site's own comparison or migration copy only as secondary leads to verify against users.
- **Required sources**: `community`, `review_sites`, `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) when user posts or reviews identify concrete prior habits/tools; `uncertain` (with `derivation`) when inferred only from the site's own marketing; `not_found` (with `search_scope`) when no prior-workflow evidence appears.
- **Pitfalls**: Distinguish `manual_work` (hand-formatting Word/Google Docs), `older_tool` (legacy desktop software), `rival` (direct modern competitor), and `not_done` (task previously skipped).
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e11", "e18"]`, `value: [{ "name": "Hand-edited spreadsheet templates", "kind": "manual_work" }, { "name": "Rival A", "kind": "rival" }]`, `statement: "Users most commonly replaced hand-edited invoice spreadsheets and Rival A with example.com."`
- **Acceptance**: `kind` must be `manual_work`, `older_tool`, `rival`, or `not_done`; `@deep` requires `before`.

## audience.motive

- **What to answer**: The primary reason people pay for the product (`@quick` and `@deep`). `value` is an `enum`: `save_time`, `make_money`, `save_money`, `reduce_risk`, `compliance`, `entertainment`, or `identity`. Deep `sub_items`: `evidence` (why people pay, grounded in users' own words).
- **How to research**: Search user reviews, community discussions, and upgrade comments for what made users pull out a credit card (time saved, revenue gained, cheaper than an incumbent, avoiding errors/penalties, legal compliance, fun, or status/identity).
- **Required sources**: `community`, `review_sites`, `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) when independent user statements clearly align with one dominant motive; `uncertain` (with `derivation`) when users cite multiple motives evenly or only marketing copy is available; `not_applicable` (with `reason`) if the product is completely free with no paid conversion; `not_found` (with `search_scope`) when payment motives cannot be observed.
- **Pitfalls**: Pick the single primary payment driver from the 7-value enum; do not guess `make_money` when users actually pay to `save_time` or `save_money` relative to a pricier suite.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e11"]`, `value: "save_time"`, `statement: "Users pay for example.com primarily to save time formatting client invoices and chasing recurring payments."`
- **Acceptance**: `value` must match one of the 7 enum values; `@deep` requires `evidence`.

## audience.claimed_vs_actual

- **What to answer**: Who and what the site claims to serve versus who actually uses it and for what, plus where the two differ (`@deep` only). `value` is `text`. Deep `sub_items`: `claimed`, `actual`, `gap`.
- **How to research**: Compare homepage/use-case positioning (`own_site`) against actual user signals: reviewer job titles/industries (`review_sites`), active subreddits/forums (`community`), geography and device splits from `traffic.geo_device` in site research (`our_data`, via `get_site_research` with `detail: "findings"`), and ad creative/targeting clues in `ads.libraries`.
- **Required sources**: `own_site`, `community`, `review_sites`, `our_data`.
- **Status**: `supported` (`claim_type: "estimated"` with `derivation` when citing estimated `traffic.geo_device` splits alongside user and site evidence; `claim_type: "verified"` when relying solely on observed site copy, reviewer profiles, community posts, and ad creatives without traffic-share estimates; even when claimed and actual match cleanly, state "no major gap" in `gap`); `uncertain` (with `derivation`) when actual user demographics are sparse; `not_found` (with `search_scope`) when user identity cannot be observed.
- **Pitfalls**: Do not invent a gap where none exists; equally, do not miss obvious mismatches (such as a site pitched to "enterprise teams" whose actual reviewers are solo contractors or students, or heavy mobile/regional skew visible in `traffic.geo_device`).
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e1", "e5", "e11"]`, `value: "Site markets to 'agencies and growing businesses', but reviewers and Reddit threads are predominantly solo freelancers in North America and Europe (estimated 81% desktop)."`, `sub_items: [{ "id": "claimed", "answer": "Homepage targets 'agencies and growing businesses' needing branded billing.", "evidence": ["e1"] }, { "id": "actual", "answer": "Reviewers and community posters are mostly solo freelancers; traffic.geo_device estimates 81% desktop in US/UK/EU.", "evidence": ["e5", "e11"] }, { "id": "gap", "answer": "Actual adoption sits down-market with solo freelancers rather than multi-person agencies.", "evidence": ["e1", "e11"] }]`, `derivation: "Claimed positioning and solo-freelancer usage come from own_site and community reviews; the 81% desktop split comes from estimated traffic.geo_device data."`, `statement: "example.com markets to agencies, whereas observed users are mostly solo freelancers (estimated 81% desktop)."`
- **Acceptance**: `@deep` only; requires `claimed`, `actual`, and `gap`.

## audience.payer

- **What to answer**: Who pays (business `b2b`, consumer `b2c`, or `both`) and whether the user and buyer are the same person (`@quick` and `@deep`). `value` is an `enum`: `b2b`, `b2c`, or `both`. Deep `sub_items`: `segment` (who pays and the main customer type), `user_vs_buyer` (whether users and buyers are the same people and who decides).
- **How to research**: Check pricing tiers (team/seat plans, VAT/invoice billing, procurement copy), homepage audience framing, and community/review comments showing whether individuals pay out of pocket or expense it through a company. **Classify strictly by purpose of use, not by whether a company pays**: freelancers, creators, and solopreneurs paying personally for a work tool count as `b2b`. For free sites with no paid tiers, classify the target user base instead.
- **Required sources**: `pricing_page`, `own_site`, `community`.
- **Status**: `supported` (`claim_type: "verified"`) when pricing structure and user context clearly establish `b2b`, `b2c`, or `both`; `uncertain` (with `derivation`) when mixed personal/work usage lacks clear breakdown; `not_found` (with `search_scope`) if uninspectable.
- **Pitfalls**: Do not label a freelancer work tool `b2c` just because buyers pay on a personal card. Clearly separate end-user vs decision-maker in `user_vs_buyer` (self-serve buyer = user vs manager/IT procurement).
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e3", "e11"]`, `value: "b2b"`, `statement: "example.com is b2b: solo freelancers and contractors pay personally for business invoicing, acting as both user and buyer."`
- **Acceptance**: `value` must be `b2b`, `b2c`, or `both`; `@deep` requires `segment` and `user_vs_buyer`.
