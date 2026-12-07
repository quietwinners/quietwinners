# Product and Releases (`product`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers five questions: `product.core`, `product.pitch`, `product.surfaces`, `product.diff`, and `product.cadence`. The `quick` preset requires only `product.core@quick`; `full` deepens all five questions. Expect to read two to four pages: homepage, feature/pricing pages, changelog or product blog, and app store listings if present. Stop at `@quick` once the main question is answered from dossier data plus one or two pages; at `@deep`, answer every listed sub-item with original-page evidence.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums, URLs); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## product.core

- **What to answer**: Core features and whether each is paid (`@quick` and `@deep`). `value` is a `list` of `{ feature, paid }` (`paid` is boolean). Deep `sub_items`: `features` (core capabilities), `free_vs_paid` (which core features are free vs paid).
- **How to research**: Read `pricing.plans` and any `hands_on.core_flow` notes in `get_site_dossier` first, then read the site's feature overview and pricing matrix. Stop at `@quick` once the core feature set and free/paid split are clear from one or two pages; at `@deep`, verify free-vs-paid status for each core feature and reconcile with hands-on behavior.
- **Required sources**: `own_site`, `pricing_page`, `browser_test`.
- **Status**: `supported` (`claim_type: "verified"`) when features and paid flags are confirmed on-site or in hands-on notes; `uncertain` (with `derivation`) when free vs paid status is hidden behind sign-in; `not_found` (with `search_scope`) when product features are completely gated.
- **Pitfalls**: List only the 3–7 core features users actually come for—do not copy every minor bullet from the marketing page. When marketing claims conflict with hands-on testing, follow what actually worked and note the gap.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e3"]`, `value: [{ "feature": "Browser invoice draft editor", "paid": false }, { "feature": "Watermark-free PDF export", "paid": true }, { "feature": "Recurring payment reminders", "paid": true }]`, `statement: "Illustrative: example.com's core features are a free browser invoice editor plus paid clean PDF export and recurring reminders."`
- **Acceptance**: Shared rules apply; each item needs `feature` (text) and `paid` (boolean); `@deep` requires `features` and `free_vs_paid`.

## product.pitch

- **What to answer**: What the site sells in one line and the result it promises (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `pitch` (one-line description of what it sells), `promise` (the concrete result promised).
- **How to research**: Read the homepage above the fold (headline, subheadline, hero CTA). Translate slogans into plain language anchored to the original hero quote.
- **Required sources**: `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) when clear on the homepage; `uncertain` (with `derivation`) if messaging is vague or contradictory across entry pages; `not_found` (with `search_scope`) if homepage is unreachable or login-gated with no copy.
- **Pitfalls**: Do not repeat empty taglines ("Transform your workflow") as the pitch—state literally what the product is and what outcome it promises.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1"]`, `value: "Browser invoice builder for freelancers promising client-ready PDFs and faster payment in under two minutes."`, `statement: "Illustrative: example.com pitches a browser invoice builder promising client-ready PDFs in under two minutes."`
- **Acceptance**: Shared rules apply; `@deep` requires `pitch` and `promise`.

## product.surfaces

- **What to answer**: Every product surface and platform it runs on (`@quick` and `@deep`). `value` is a `list` of `{ form, url }`, where `form` is one of `web_app`, `ios_app`, `android_app`, `browser_extension`, `desktop_app`, `api`, `plugin`, `templates`, `course`, `newsletter`, `directory`, `content_site`, `community`, `marketplace`, `service`, or `physical_product`. Deep `sub_items`: `surfaces`.
- **How to research**: Check `store.metrics`, `store.pricing`, and `store.versions` in `get_site_dossier` first to verify live mobile apps. Then inspect header, footer, downloads, docs, and extension links on the site, confirming each URL resolves to a live surface rather than a waitlist.
- **Required sources**: `own_site`, `app_store`.
- **Status**: `supported` (`claim_type: "verified"`) when active surfaces and URLs are verified; `not_found` (with `search_scope`) if unreachable with no store listings.
- **Pitfalls**: Only list `ios_app` or `android_app` when an actual live app store listing exists (confirmed via dossier store data or store URL)—never rely on homepage badges alone.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e7", "e19"]`, `value: [{ "form": "web_app", "url": "https://app.example.com" }, { "form": "ios_app", "url": "https://apps.example.com/ios/example-invoices" }, { "form": "templates", "url": "https://example.com/templates" }]`, `statement: "Illustrative: example.com runs a web app, a live iOS app, and a template library."`
- **Acceptance**: Shared rules apply; `form` must match one of the 16 enum values; `@deep` requires `surfaces`.

## product.diff

- **What to answer**: What it does that rivals do not, and what it leaves out that rivals have (`@deep` only). `value` is `text`. Deep `sub_items`: `unique` (capabilities rivals lack), `left_out` (standard rival capabilities omitted here).
- **How to research**: Read `rivals.list` and `product.core` from `get_site_dossier` first (both required prerequisites). Compare features directly against the main rivals' own product and documentation pages.
- **Required sources**: `own_site`, `rival_sites`.
- **Status**: `supported` (`claim_type: "verified"`) when additions and omissions are verified on both sides; `uncertain` (with `derivation`) when rival features sit behind sales demos; `not_found` (with `search_scope`) when comparable public docs are absent.
- **Pitfalls**: Do not trust the target site's "Us vs Rival" comparison table without checking each rival's actual site. Deliberate omissions (such as cutting multi-seat permissions or accounting ledgers) are often the real differentiator.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e21", "e22"]`, `value: "Offers no-signup browser invoice drafting with local autosave; omits bookkeeping, expense tracking, and multi-seat roles standard in Rival A and Rival B."`, `sub_items: [{ "id": "unique", "answer": "Zero-signup browser invoice drafting with instant preview.", "evidence": ["e1"] }, { "id": "left_out", "answer": "No bookkeeping ledger, receipt OCR, or multi-seat permissions found in Rival A and Rival B.", "evidence": ["e21", "e22"] }]`, `statement: "Illustrative: example.com uniquely supports zero-signup drafting while omitting accounting and team roles."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `unique` and `left_out`.

## product.cadence

- **What to answer**: Release frequency, whether updates deepen the core workflow or spread out, and how fast it follows new model or platform releases (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `cadence`, `direction`, `follow_speed`.
- **How to research**: Read `store.versions` in `get_site_dossier` first when mobile apps exist. Then check the site's changelog, release notes, product blog, and founder posts. Stop at `@quick` with observed shipping rhythm and latest release date; review the last 6–12 months of releases at `@deep` to judge `direction` and `follow_speed`.
- **Required sources**: `own_site`, `app_store`, `founder_accounts`.
- **Status**: `supported` (`claim_type: "verified"`) when dated release logs exist; `uncertain` (with `derivation`) if only undated marketing posts exist; `not_found` (with `search_scope`) when no dated release trail exists.
- **Pitfalls**: Separate actual product updates from SEO/marketing blog posts. If new AI models or platform APIs are not central to the product, state that explicitly in `follow_speed` rather than inventing a score.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e13"]`, `value: "Ships updates about twice monthly (latest 2026-10-14), deepening invoice templates and tax rules rather than adding new modules."`, `statement: "Illustrative: example.com ships roughly twice monthly (latest 2026-10-14), deepening core templates and tax presets."`
- **Acceptance**: Shared rules apply; `@deep` requires `cadence`, `direction`, and `follow_speed`.
