# Pricing and Plans (`pricing`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers five questions: `pricing.plans`, `pricing.free_boundary`, `pricing.visibility`, `pricing.terms`, and `pricing.vs_rivals`. The `quick` preset only requires `pricing.plans@quick`. Expect to read two to three pages: the pricing view (including any price modal opened from a button), app store listings if present, and the billing or refund terms page. Stop at `@quick` once the main question is answered from dossier data plus one or two pages; at `@deep`, answer every listed sub-item and attach at least one evidence ID checked on the original page to each sub-item.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason` (e.g., no free tier or no paid plans).
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums, units); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## pricing.plans

- **What to answer**: Prices, plans, and limits, including app store versus web differences (`@quick` and `@deep`). `value` is a `list` of `{ plan, price, currency, period, limits }`, where `period` is `month`, `year`, `once`, or `usage`. Deep `sub_items`: `plans` (each plan's price, period, and limits), `store_vs_web` (app store vs web price differences).
- **How to research**: Read auto-collected `store.pricing` via `get_site_dossier` first. Then follow real visitor paths on the site—links or buttons labeled Pricing, Plans, Upgrade, or Subscribe on the homepage and main pages. A price modal opened from a button counts as public pricing; if a static page fetch misses what sits behind a button, check hands-on records or open it in a browser. **A guessed path like `/pricing` returning 404 does not prove prices are not public.** Stop at `@quick` once web tiers and dossier store prices are captured; compare web and store prices item by item at `@deep`.
- **Required sources**: `pricing_page`, `app_store`.
- **Status**: `supported` (`claim_type: "verified"`) when public prices are found. If the site only offers "Contact sales", record `supported` with an item omitting `price` and noting contact-sales in `limits` and `statement`. If completely free with no paid plans, record `supported` with one item describing the free tier (`price: 0`)—do not use `not_applicable`. Use `not_found` (with `search_scope`) if pages fail to load or require sign-in with no hands-on record; use `uncertain` (with `derivation`) for unresolved conflicting public prices.
- **Pitfalls**: Web, App Store, and Google Play prices often differ—record each separately rather than merging them or calling it a contradiction. Separate annual-billed-monthly equivalents (e.g., "$8/mo billed yearly") from the actual annual price ("$96/year"). Keep the currency exactly as displayed; never convert.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e3"]`, `value: [{ "plan": "Pro (Monthly)", "price": 12, "currency": "USD", "period": "month", "limits": "50 exports/month" }, { "plan": "Pro (Annual)", "price": 96, "currency": "USD", "period": "year", "limits": "50 exports/month" }]`, `statement: "Illustrative: example.com charges $12/month or $96/year for Pro, limited to 50 exports/month."`
- **Acceptance**: Shared rules apply; every item must use valid fields and `period` enum; `@deep` requires both `plans` and `store_vs_web`.

## pricing.free_boundary

- **What to answer**: Where the free tier ends and why (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `limits` (what the free tier includes and where it stops), `intent` (why the cutoff sits there).
- **How to research**: Read `hands_on.core_flow` in `get_site_dossier` (if available) to see where free quotas and paywalls trigger in practice, then read the pricing comparison table. Stop at `@quick` with observed caps; at `@deep`, cross-check marketing limits against hands-on paywalls and analyze the cutoff logic.
- **Required sources**: `pricing_page`, `browser_test`.
- **Status**: `supported` when free limits are verified and no key part is speculative; `uncertain` (with `derivation`) when the conclusion relies on inferring why the line is drawn there (never present inferred intent as verified fact); `not_applicable` (with `reason`) when no free tier exists; `not_found` (with `search_scope`) when limits are hidden behind sign-in with no hands-on record.
- **Pitfalls**: Inferring "why" (`intent`) is analysis, not observed fact—mark `uncertain` with `derivation` whenever the operator has not explicitly stated its rationale. Do not confuse a time-limited trial with a free tier.
- **Example (illustrative)**: `level: "deep"`, `status: "uncertain"`, `evidence: ["e3", "e11"]`, `value: "Free tier allows 3 watermarked PNG exports; clean PDF export triggers the upgrade wall, likely gating client-ready delivery."`, `sub_items: [{ "id": "limits", "answer": "3 projects with watermarked PNGs; PDF export is paid.", "evidence": ["e3", "e11"] }, { "id": "intent", "answer": "Inferred: lets users test output quality while charging for client delivery.", "evidence": ["e3"] }]`, `derivation: "Limits are verified on the pricing page and browser test; intent is inferred."`, `statement: "Illustrative: example.com caps free users at 3 watermarked projects and paywalls clean PDFs, likely at client delivery."`
- **Acceptance**: Shared rules apply; `@deep` requires `limits` and `intent`.

## pricing.visibility

- **What to answer**: Where visitors see prices, how they get there, and whether sign-in is required (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `where` (where prices appear and navigation path), `sign_in` (whether visitors must sign in first).
- **How to research**: Check homepage header, footer, and main CTAs to trace how a visitor reaches pricing and whether an account wall intervenes. Stop at `@quick` with location and sign-in status; document the exact click path at `@deep`.
- **Required sources**: `pricing_page`, `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) once observed; `not_found` (with `search_scope`) if the site cannot be loaded.
- **Pitfalls**: Whether pricing has a standalone crawlable URL (search-engine indexability) is a separate technical observation—write it in its own sentence and do not mix it with whether prices are publicly visible.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e2", "e3"]`, `value: "Prices open in a public modal from the header 'Upgrade' button with no sign-in required. Pricing has no standalone crawlable URL."`, `statement: "Illustrative: example.com shows public prices via a header modal without sign-in, though without a dedicated URL."`
- **Acceptance**: Shared rules apply; `@deep` requires `where` and `sign_in`.

## pricing.terms

- **What to answer**: Refund, trial, and renewal terms and how they work in practice (`@deep` only). `value` is `text`. Deep `sub_items`: `refund`, `trial`, `renewal`, `practice` (user-reported reality).
- **How to research**: Read pricing FAQs, checkout disclosures, and billing/terms pages; then check dossier `usage.voices` / `reviews_data.ratings` plus community threads and third-party reviews for refund, trial-conversion, or cancellation experiences.
- **Required sources**: `pricing_page`, `community`, `review_sites`.
- **Status**: `supported` when written terms are verified and user feedback aligns (or shows no contradiction); `uncertain` (with `derivation`) when written terms and user reports conflict; `not_applicable` (with `reason`) if free-only; `not_found` (with `search_scope`) if neither terms nor user reports exist.
- **Pitfalls**: When official terms promise easy cancellation or refunds but users report ignored emails or refused refunds, record both sides and set `status: "uncertain"` rather than choosing one.
- **Example (illustrative)**: `level: "deep"`, `status: "uncertain"`, `evidence: ["e4", "e18"]`, `value: "Terms state a 7-day card-gated trial, auto-renewal, and no renewal refunds; several reviews report unanswered cancellation emails."`, `sub_items: [{ "id": "refund", "answer": "No refunds after auto-renewal per billing terms.", "evidence": ["e4"] }, { "id": "trial", "answer": "7-day trial requires a card upfront and auto-converts.", "evidence": ["e4"] }, { "id": "renewal", "answer": "Auto-renews; terms say cancel in settings or via support.", "evidence": ["e4"] }, { "id": "practice", "answer": "Three reviews report delayed support cancellation before renewal.", "evidence": ["e18"] }]`, `derivation: "Written cancellation policy conflicts with multiple user reports."`, `statement: "Illustrative: example.com lists a card-gated 7-day trial and no renewal refunds, while reviews flag slow cancellation."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `refund`, `trial`, `renewal`, and `practice`.

## pricing.vs_rivals

- **What to answer**: Price compared with main rivals and whether pricing is a positioning choice (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `comparison` (price vs main rivals), `positioning` (whether price is a positioning choice and what supports it).
- **How to research**: Read `rivals.list` and `pricing.plans` from `get_site_dossier` first; then read each listed rival's pricing page on equivalent billing cycles and limits. Stop at `@quick` with the relative price band; explain positioning mechanics at `@deep`.
- **Required sources**: `pricing_page`, `rival_sites`.
- **Status**: `supported` (`claim_type: "verified"`) when rival tiers are directly comparable; `uncertain` (with `derivation`) when billing models differ (e.g., usage vs seats) or positioning rationale is inferred; `not_applicable` (with `reason`) if no paid plans or comparable paid rivals exist; `not_found` (with `search_scope`) if rival pricing is gated.
- **Pitfalls**: Being cheaper or pricier is not a finding by itself—explain what allows the site to hold that price (narrower solo scope, bundled templates, lower support overhead, or enterprise compliance). Align monthly vs annual billing and quota limits before comparing.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e3", "e21", "e22"]`, `value: "At $12/month, example.com undercuts Rival A ($29/mo) and Rival B ($25/mo) by focusing on solo PDF invoicing without team roles."`, `statement: "Illustrative: example.com's $12/month tier undercuts Rival A ($29) and Rival B ($25), backed by narrower solo scope."`
- **Acceptance**: Shared rules apply; `@deep` requires `comparison` and `positioning`.
