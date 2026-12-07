# Conversion and Persuasion (`conversion`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers four questions analyzing how the site turns visitors into paying customers: `conversion.path`, `conversion.above_fold`, `conversion.trust`, and `conversion.intent_match`. All four are deepened in `full` and in `how-it-converts`. **Lead by explaining what actually converts visitors into paying users on this site**; treat the questions below as diagnostic lenses, not a box-ticking CRO checklist. **When common landing-page elements (customer logo walls, refund badges, long social proof) are absent yet the site clearly collects payments, treat that absence as a factual finding**—those elements are not required here, never log them as flaws or bugs. Mobile layout and page-load performance are outside current tool coverage; do not test or speculate on them. Expect to read two to four pages across the homepage, key organic/ad landing pages, and pricing/checkout flows; stop at `@quick` once each main question is grounded, and populate every sub-item with original-page evidence at `@deep`.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema; invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## conversion.path

- **What to answer**: How a visitor actually becomes a paying user, and where the price appears along that path (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `path` (ordered conversion sequence from landing to payment), `price_moment` (exact step where pricing appears).
- **How to research**: Read `pricing.visibility` (required prerequisite) and any `hands_on.core_flow` notes from `get_site_dossier` first. Walk the real visitor journey from the main entry page (homepage or top SEO landing page) through first value, sign-up/onboarding, and checkout trigger. Note whether users experience the product before paying (product-led / try-before-buy), pay upfront, or book a sales call.
- **Required sources**: `own_site`, `pricing_page`, `browser_test`.
- **Status**: `supported` (`claim_type: "verified"`) when the conversion path and price placement are directly observed; `not_applicable` (with `reason`) if the site has no paid conversion path (purely free/ad-supported); `uncertain` (`derivation`) if post-signup upgrade steps are gated without a browser test; `not_found` (`search_scope`) if entry and pricing pages cannot be read.
- **Pitfalls**: Do not describe only the homepage "Buy" button if most visitors actually enter via free tool/template pages and hit an export paywall inside the editor—describe the dominant real conversion path.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e3", "e11"]`, `value: "Visitors land on free '/templates/*' pages, fill an invoice immediately with no sign-up, and hit a $12/month Pro modal when clicking 'Download clean PDF'; pricing is also linked in the header."`, `sub_items: [{ "id": "path", "answer": "Template landing page -> no-signup interactive editor -> PDF export paywall modal -> card checkout.", "evidence": ["e1", "e11"] }, { "id": "price_moment", "answer": "Price is visible upfront via the header modal and surfaces again at the exact PDF download trigger.", "evidence": ["e3", "e11"] }]`, `statement: "Illustrative: example.com converts visitors via a no-signup template editor that surfaces its $12/month Pro modal at PDF export."`
- **Acceptance**: Shared rules apply; `@deep` requires `path` and `price_moment`.

## conversion.above_fold

- **What to answer**: Whether the first screen clearly states who it is for, the problem, the promised result, and the product form, plus calls to action and immediate friction (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `clarity` (audience, problem, result, and product form above the fold), `cta_friction` (primary CTA wording and immediate friction such as sign-up or card walls).
- **How to research**: Read the homepage hero (and top organic landing page if different) on `own_site`. Check strictly what is stated above the fold: target audience, pain point, concrete outcome, product form (web app, template, download, etc.), primary CTA button, and whether clicking it works immediately or forces account creation.
- **Required sources**: `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) once the hero and primary CTA are directly inspected; `not_found` (`search_scope`) if the page fails to load.
- **Pitfalls**: **Missing elements are not automatically bugs.** If a simple utility skips audience copy and drops visitors straight into a live calculator or editor—and converts well—record that direct utility design factually rather than lecturing that it "lacks a proper hero".
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1"]`, `value: "First screen states audience (freelancers), result (clean PDF invoices in 2 minutes), and form (live browser editor), with a zero-signup 'Create invoice now' CTA."`, `statement: "Illustrative: example.com's first screen names freelancers, promises 2-minute PDFs, embeds the browser editor, and requires no signup to start."`
- **Acceptance**: Shared rules apply; `@deep` requires `clarity` and `cta_friction`.

## conversion.trust

- **What to answer**: What trust signals appear on-site and how key buyer objections are addressed (`@deep` only). `value` is `text`. Deep `sub_items`: `signals` (customer logos, usage numbers, reviews, case studies, guarantees), `objections` (how price, credibility, learning cost, migration cost, and privacy concerns are handled).
- **How to research**: Inspect the homepage, pricing page, security/privacy links, and FAQ on `own_site` and `pricing_page`. Note which trust signals and objection-handling elements exist—and equally note which ones are absent.
- **Required sources**: `own_site`, `pricing_page`.
- **Status**: `supported` (`claim_type: "verified"`) once key pages are inspected; `not_found` (`search_scope`) if site pages are unreachable.
- **Pitfalls**: If a low-ticket ($12/mo) self-serve tool has no enterprise logos, no case studies, and no money-back badge because users can test the live editor in 30 seconds before paying, explain that live try-before-buy replaces conventional trust blocks—do not grade missing logos as a failure.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e3"]`, `value: "Shows 3 freelancer testimonials and a privacy note ('invoices saved locally until export'); no customer logo bar or refund guarantee, relying on instant free preview to overcome credibility and learning-cost objections."`, `sub_items: [{ "id": "signals", "answer": "Three short testimonials and a local-storage privacy note; no company logo wall, case studies, or refund badge.", "evidence": ["e1", "e3"] }, { "id": "objections", "answer": "Credibility and learning-cost doubts are handled via instant free live editing; migration and refund terms are not addressed on-page.", "evidence": ["e1", "e3"] }]`, `statement: "Illustrative: example.com uses minimal testimonials plus live try-before-buy to address credibility and learning friction, omitting logos and guarantees."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `signals` and `objections`.

## conversion.intent_match

- **What to answer**: Whether organic search intent and paid ad promises match the landing pages visitors reach (`@deep` only). `value` is `text`. Deep `sub_items`: `match`.
- **How to research**: Read `search.overview` and `ads.libraries` (both required prerequisites) from `get_site_dossier` first. Pick the top non-branded search queries and active ads (if any), then open the exact destination landing pages on `own_site` to check whether headline, content, and immediate action match what the searcher or ad clicker expected.
- **Required sources**: `our_data`, `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) when top queries/ads and their destination pages are compared directly; `uncertain` (`derivation`) if `search.overview` and `ads.libraries` have very little data for a small site; `not_found` (`search_scope`) if neither search/ad records nor landing pages are available.
- **Pitfalls**: Check the actual landing URL recorded in `search.overview` or the ad—not just the homepage. Flag real disconnects (e.g., an ad promising "free forever" landing on a card-gated trial) as well as tight matches (e.g., "freelance photographer invoice template" landing directly on a pre-filled photography invoice editor).
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e6", "e8", "e25"]`, `value: "Strong match on organic search: top query 'freelance designer invoice template' lands directly on a pre-filled designer invoice editor; search ads match Pro PDF pricing accurately."`, `sub_items: [{ "id": "match", "answer": "Top non-branded template queries land directly on pre-filled profession editors; active search ads align with paid PDF export.", "evidence": ["e6", "e8", "e25"] }]`, `statement: "Illustrative: example.com's top search terms and active ads closely match their dedicated template and pricing landing pages."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `match`.
