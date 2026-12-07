# Build Cost (`build`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers four questions: `build.scope`, `build.off_the_shelf`, `build.blockers`, and `build.backend`. The `quick` preset uses `build.scope@quick`, `build.off_the_shelf@quick`, and `build.blockers@quick`; `find-a-direction` and `full` deepen all four (including `build.backend@deep`). Benchmark every estimate against **one developer using an AI coding assistant as the primary build tool** (someone who reads code, makes trade-offs, sets up accounts, and tests). Define equivalent core value, content coverage, and reliability first; then separate what AI coding, open-source parts, APIs, and content tools can cover from remaining integration, content work, data cleaning/review, and hard blockers. **Do not mirror the target site's exact tech stack, and do not estimate from pure manual hours or a flat AI speedup multiplier.** Expect to read two to four pages; stop at `@quick` once each main question is grounded, and populate every sub-item with original-page evidence at `@deep`.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## build.scope

- **What to answer**: What equivalent core value requires, including content coverage and reliability (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `core_value` (essential product scope), `coverage` (content coverage and reliability required).
- **How to research**: Read `product.core` (required prerequisite) and any `hands_on.core_flow` or `pricing.plans` findings in `get_site_dossier`. Inspect product pages or hands-on notes to pinpoint why users do not stick with free alternatives—the minimum workflow, output quality, and catalog/data coverage required. Stop at `@quick` with the core scope and main quality bar; quantify coverage and reliability thresholds at `@deep`.
- **Required sources**: `own_site`, `browser_test`.
- **Status**: `supported` (with `claim_type: "estimated"` + `derivation` when sizing coverage thresholds, or `verified` when anchored directly to observed catalog/feature scope); `uncertain` (with `derivation`) when core quality is behind a paywall without hands-on testing; `not_found` (with `search_scope`) if uninspectable.
- **Pitfalls**: Do not treat the whole mature site as the rebuild scope—exclude secondary modules. For content, directory, or data products, content coverage, accuracy, and freshness are often the main bottleneck, not UI code.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e1", "e3"]`, `value: "Equivalent core value needs a browser invoice editor, pixel-clean PDF export, 15-20 locale tax presets, and hosted payment links; bookkeeping is unnecessary."`, `derivation: "Scoped from paid core features in product.core while omitting secondary reporting views."`, `statement: "Illustrative: matching example.com's core value requires an invoice editor, clean PDF export, 15-20 tax presets, and payment links."`
- **Acceptance**: Shared rules apply; `@deep` requires `core_value` and `coverage`; `claim_type: "estimated"` requires `derivation`.

## build.off_the_shelf

- **What to answer**: What AI coding, open-source parts, APIs, and content tools can cover, and what remains (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `covered` (what off-the-shelf components and AI coding handle), `remaining` (integration, content, data cleaning, and accuracy review).
- **How to research**: Read `build.scope` (required prerequisite) from `get_site_dossier`. Check `own_site` docs/integrations and `code_hosts` (open-source ecosystems, engineering blogs) to map each core piece to concrete libraries or APIs, then isolate what still requires human integration, content authoring, or QA.
- **Required sources**: `code_hosts`, `own_site`.
- **Status**: `supported` with `claim_type: "estimated"` (include `derivation`) once components and remaining work are concretely mapped; `uncertain` (with `derivation`) if proprietary technical difficulty is opaque; `not_found` (with `search_scope`) if scope cannot be mapped.
- **Pitfalls**: Name concrete open-source library categories or API types (e.g., headless browser PDF rendering, managed auth/billing APIs, speech-to-text APIs)—never write vague lines like "AI can build it fast". AI-drafted domain content still requires factual review and maintenance.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e1", "e17"]`, `value: "Covered: web UI, managed auth/billing SDKs, and open-source HTML-to-PDF rendering drafted with AI coding. Remaining: multi-language print layout edge cases, verifying 15-20 regional tax rules, and email deliverability setup."`, `derivation: "Mapped build.scope items to mature web/PDF libraries and separated manual domain verification."`, `statement: "Illustrative: standard web, billing, and PDF libraries cover most code, leaving print QA, tax verification, and email setup."`
- **Acceptance**: Shared rules apply; `@deep` requires `covered` and `remaining`; `claim_type: "estimated"` requires `derivation`.

## build.blockers

- **What to answer**: Licenses, platform approvals, exclusive data, or access gates you cannot build without (`@quick` and `@deep`). `value` is a `list` of `{ blocker, kind }`, where `kind` is `license`, `access`, `data`, or `other`. Deep `sub_items`: `blockers`.
- **How to research**: Check `own_site` (data attributions, compliance notices, partner badges, terms) and `platform_policies` (closed API whitelists, regulated licenses, exclusive partnerships). Stop at `@quick` after checking obvious hard gates; verify formal eligibility criteria at `@deep`.
- **Required sources**: `own_site`, `platform_policies`.
- **Status**: `supported` (`claim_type: "verified"`) when hard blockers are confirmed—OR when confirmed none exist, record one item `{ "blocker": "No blocking license, closed access gate, or exclusive dataset found after checking site disclosures and upstream policies", "kind": "other" }` (alternatively use `not_found` with `search_scope`). Use `uncertain` (with `derivation`) if data licensing status is unclear.
- **Pitfalls**: Readers are in validation stage—routine legal boilerplate (indemnity, output ownership, resale terms) is **not** a build blocker. Separate true blockers from routine wait times (standard store reviews belong in `build_time.estimate`).
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e6", "e8"]`, `value: [{ "blocker": "No blocking license, closed API approval, or exclusive dataset found; public tax tables and standard payment onboarding suffice", "kind": "other" }]`, `statement: "Illustrative: no build-blocking licenses or closed platform gates were found for example.com."`
- **Acceptance**: Shared rules apply; `kind` must be `license`, `access`, `data`, or `other`; `@deep` requires `blockers`.

## build.backend

- **What to answer**: Backend and architecture clues from job posts, engineering blogs, and public code hosts (`@deep` only). `value` is `text`. Deep `sub_items`: `clues`.
- **How to research**: Read `stack.fingerprint` (required prerequisite) in `get_site_dossier` first to note what frontend signals exist, then search `job_posts` (careers page, archived engineering listings) and `code_hosts` (official repos, SDKs, engineering blogs) for backend languages, databases, queues, and hosting clues.
- **Required sources**: `job_posts`, `code_hosts`.
- **Status**: `supported` (`claim_type: "verified"`) when backend clues appear in official postings, repos, or engineering posts; `uncertain` (with `derivation`) for dated or indirect mentions; `not_found` (with `search_scope` covering `job_posts` and `code_hosts`) when no public clues exist.
- **Pitfalls**: Backend languages, frameworks, and databases do not show up in webpage fingerprints—write "not detected in frontend fingerprint", never "does not use X". Rely solely on indirect evidence and report `not_found` when absent.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e24"]`, `value: "Backend is not visible in frontend fingerprints; a 2026-08 engineer job post cites TypeScript services, PostgreSQL, and async PDF worker queues."`, `sub_items: [{ "id": "clues", "answer": "2026-08 job listing specifies TypeScript, PostgreSQL, and background PDF workers; no public repos found.", "evidence": ["e24"] }]`, `statement: "Illustrative: a 2026-08 job post indicates example.com uses TypeScript, PostgreSQL, and async PDF workers."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `clues`.
