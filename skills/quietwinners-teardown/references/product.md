# Product and Releases (`product`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers five questions: `product.core`, `product.pitch`, `product.surfaces`, `product.diff` (`@deep` only), and `product.cadence`. The `quick` preset requires only `product.core@quick`; `full` deepens all five questions. Expect to read two to four pages: homepage, feature and pricing pages, changelog or product blog, and app store listings if present. When reading recorded findings or automatic data from `get_site_dossier`, always pass `detail: "findings"` (and filter with `units` when helpful), because the default `detail: "gaps"` returns coverage and status only. Stop at `@quick` once the main question is answered from dossier data plus one or two pages; at `@deep`, answer every listed sub-item with original-page evidence on `found` and `inferred` sub-items.

## Shared acceptance rules

- **Dossier reads**: call `get_site_dossier` with `detail: "findings"` (optionally filtered by `units`) whenever reading recorded findings or collected data.
- **`@quick`**: `level: "quick"`, main question answered, at least one evidence ID.
- **`@deep`**: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and `status` (`"found"` default, `"inferred"`, or `"not_found"`). Attach at least one evidence ID checked on the original page to every `found` and `inferred` sub-item; `not_found` sub-items may omit `evidence` but require `search_scope` on the finding. Any `inferred` sub-item requires `derivation` on the finding.
- **Whole-finding status and `claim_type`**: follow the main question only; do not downgrade a verified finding solely because a secondary sub-item is `inferred` or `not_found`.
- **`claim_type`**: `verified` (the site's own product pages, docs, changelogs, app store listings, rival product pages, direct hands-on observation, or independent authoritative records), `self_reported` (operator claims about user counts or unverified achievements), `estimated` (tool/model estimates or derived estimates; requires `derivation`). When a list mixes verification tiers, set finding-level `claim_type` to the weakest tier present (`verified` > `self_reported` > `estimated`).
- **`derivation`**: required when finding `status` is `uncertain`, `claim_type` is `estimated`, or any sub-item has `status: "inferred"`; optional otherwise.
- **`search_scope`**: required when finding `status` is `not_found` or any sub-item has `status: "not_found"` (`source_types` covering checked required sources, plus `queries` tried).
- **`not_applicable`**: requires `reason`.
- **`refuted`**: rarely used in this unit; reserved for questions testing a claim disproved by an exhaustive authoritative source covering that entity and time window or by directly incompatible first-party records.
- **Evidence IDs and `ref`**: permanent dossier IDs have the form `e12`; temporary `ref` IDs registered in the same `record_findings` call must never start with lowercase `e` (e.g., use `q1`).
- **`value` and URLs**: must match the registry schema (valid field types, enums, no extra properties; invalid shapes fail with `INVALID_ARGUMENTS`). Fill every field shown on the source page and omit unstated fields rather than guessing. Every `url` field (in answers or evidence) must start with `http://` or `https://` with no whitespace; the server checks URL format only, so fill `url` whenever a surface has its own public page.
- **Rejection cap**: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server accepts only `uncertain` (with `derivation`) or `not_found` (with `search_scope`).

## product.core

- **What to answer**: Core features and whether each is paid (`@quick` and `@deep`). `value` is a `list` of `{ feature, paid }` (`paid` is boolean). Deep `sub_items`: `features` (core capabilities), `free_vs_paid` (which core features are free vs paid).
- **How to research**: Read `pricing.plans` and `hands_on.core_flow` via `get_site_dossier` (`detail: "findings"`) if already recorded (neither is a strict prerequisite for this question), then read the site's feature overview and pricing matrix. Stop at `@quick` once the core feature set and free/paid split are clear from one or two pages; at `@deep`, verify free-vs-paid status for each core feature and reconcile with hands-on behavior.
- **Required sources**: `own_site`, `pricing_page`, `browser_test`.
- **Status**: `supported` (`claim_type: "verified"`) when features and paid flags are confirmed on-site or in hands-on notes; `uncertain` (with `derivation`) when free vs paid status is hidden behind sign-in; `not_found` (with `search_scope`) when product features are completely gated.
- **Pitfalls**: List only the core features users actually come for—a single-purpose tool may have just one or two, while a broader product may have several; do not copy every minor bullet from the marketing page. When marketing claims conflict with hands-on testing, follow what actually worked and note the gap.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e3"]`, `value: [{ "feature": "Browser invoice draft editor", "paid": false }, { "feature": "Watermark-free PDF export", "paid": true }, { "feature": "Recurring payment reminders", "paid": true }]`, `statement: "example.com's core features are a free browser invoice editor plus paid clean PDF export and recurring payment reminders."`
- **Acceptance**: Shared rules apply; each item uses `feature` (text) and `paid` (boolean); `@deep` requires `features` and `free_vs_paid`.

## product.pitch

- **What to answer**: What the site sells in one line and the result it promises (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `pitch` (one-line description of what it sells), `promise` (the concrete result promised).
- **How to research**: Read `admission.identity` via `get_site_dossier` (`detail: "findings"`, `units: ["admission"]`) first for the site's baseline one-line summary, then read the homepage above the fold (headline, subheadline, hero CTA). Stop at `@quick` once the homepage hero establishes what it sells and the main result promised; at `@deep`, separate the literal `pitch` from the concrete `promise` with original-page evidence on each sub-item.
- **Required sources**: `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) when clear on the homepage; `uncertain` (with `derivation`) if messaging is vague or contradictory across entry pages; `not_found` (with `search_scope`) if the homepage is unreachable or login-gated with no copy.
- **Pitfalls**: Do not repeat empty slogans ("Transform your workflow") as the pitch—state literally what the product is and what outcome it promises. Put plain-language restatements only in `value`, `sub_items`, and `statement`; keep the evidence `quote` itself verbatim in the source page's original language.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1"]`, `value: "Browser invoice builder for freelancers promising client-ready PDFs and faster payment in under two minutes."`, `statement: "example.com pitches a browser invoice builder promising client-ready PDFs in under two minutes."`
- **Acceptance**: Shared rules apply; `@deep` requires `pitch` and `promise`.

## product.surfaces

- **What to answer**: Every product surface and platform it runs on (`@quick` and `@deep`). `value` is a `list` of `{ form, url }`, where `form` is one of `web_app`, `ios_app`, `android_app`, `browser_extension`, `desktop_app`, `api`, `plugin`, `templates`, `course`, `newsletter`, `directory`, `content_site`, `community`, `marketplace`, `service`, or `physical_product`. Deep `sub_items`: `surfaces`.
- **How to research**: Read `store.metrics`, `store.pricing`, and `store.versions` via `get_site_dossier` (`detail: "findings"`, `units: ["store"]`) first to verify live mobile apps. Then inspect header, footer, downloads, docs, and extension links on the site. Always fill `url` with the live `http://` or `https://` URL whenever a surface has its own public page or store listing. Stop at `@quick` once dossier store listings and primary live surfaces from the homepage are verified; at `@deep`, confirm every listed surface URL resolves to a live product rather than a waitlist or dead link.
- **Required sources**: `own_site`, `app_store`.
- **Status**: `supported` (`claim_type: "verified"`) when active surfaces and URLs are verified; `not_found` (with `search_scope`) if unreachable with no store listings.
- **Pitfalls**: Only list `ios_app` or `android_app` when an actual live app store listing exists (confirmed via dossier store data or the real app store listing URL)—never rely on homepage badges alone or link to an internal marketing page as the store URL.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e7", "e19"]`, `value: [{ "form": "web_app", "url": "https://app.example.com" }, { "form": "ios_app", "url": "https://app-store.example/app/example-invoices/id000000000" }, { "form": "templates", "url": "https://example.com/templates" }]`, `statement: "example.com runs a web app, a live iOS app on the app store, and a template library."`
- **Acceptance**: Shared rules apply; `form` must match one of the 16 enum values; the server checks `url` format only (`http://` or `https://`, no whitespace), and every surface with a public page or store listing must include its live `url`; `@deep` requires `surfaces`.

## product.diff

- **What to answer**: What it does that rivals do not, and what it leaves out that rivals have (`@deep` only). `value` is `text`. Deep `sub_items`: `unique` (capabilities rivals lack), `left_out` (standard rival capabilities omitted here).
- **How to research**: Read `rivals.list` and `product.core` via `get_site_dossier` (`detail: "findings"`, `units: ["rivals", "product"]`) first (both required prerequisites). Compare features directly against the main rivals' own product and documentation pages so every addition and omission is verified on both sides.
- **Required sources**: `own_site`, `rival_sites`.
- **Status**: `supported` (`claim_type: "verified"`) when additions and omissions are verified on both this site and rival sites; `uncertain` (with `derivation`) when rival features sit behind sales demos; `not_found` (with `search_scope`) when comparable public docs are absent.
- **Pitfalls**: Do not trust the target site's "Us vs Rival" comparison table without checking each rival's actual site. Deliberate omissions (such as cutting multi-seat permissions or accounting ledgers) are often the real differentiator. Attach evidence from both this site and rival sites to `unique` and `left_out`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e21", "e22"]`, `value: "Offers zero-signup browser invoice drafting with local autosave; omits bookkeeping ledgers, expense tracking, and multi-seat roles included in Rival A and Rival B."`, `sub_items: [{ "id": "unique", "status": "found", "answer": "Zero-signup browser invoice drafting with local autosave, which neither Rival A nor Rival B offers without sign-up.", "evidence": ["e1", "e21", "e22"] }, { "id": "left_out", "status": "found", "answer": "Omits bookkeeping ledgers, expense tracking, and multi-seat roles that Rival A and Rival B include.", "evidence": ["e1", "e21", "e22"] }]`, `statement: "example.com uniquely supports zero-signup browser drafting with local autosave while omitting bookkeeping, expense tracking, and team roles found in Rival A and Rival B."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `unique` and `left_out` with evidence from both sides.

## product.cadence

- **What to answer**: Release frequency, whether updates deepen the core workflow or spread out, and how fast it follows new model or platform releases (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `cadence`, `direction`, `follow_speed`.
- **How to research**: Read `store.versions` via `get_site_dossier` (`detail: "findings"`, `units: ["store"]`) first when mobile apps exist. Then check the site's changelog, release notes, product blog, and founder posts. Stop at `@quick` with observed shipping rhythm and latest release date; review the last 6–12 months of releases at `@deep` to judge `direction` and `follow_speed`.
- **Required sources**: `own_site`, `app_store`, `founder_accounts`.
- **Status**: `supported` (`claim_type: "verified"`) when dated release logs exist; `uncertain` (with `derivation`) if only undated marketing posts exist; `not_found` (with `search_scope`) when no dated release trail exists. At `@deep`, if relevant platform or model releases occurred but no dated evidence shows follow speed, mark `follow_speed` `status: "not_found"` and include `search_scope` on the finding.
- **Pitfalls**: Separate actual product updates from SEO or marketing blog posts. If new AI models or platform APIs are not central to the product, state that explicitly in `follow_speed` rather than inventing a rating.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e13"]`, `value: "Ships updates about twice monthly (latest 2026-10-14), deepening invoice templates and tax rules rather than adding new modules."`, `statement: "example.com ships roughly twice monthly (latest 2026-10-14), deepening core invoice templates and tax presets."`
- **Acceptance**: Shared rules apply; `@deep` requires `cadence`, `direction`, and `follow_speed`.
