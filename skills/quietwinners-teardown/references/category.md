# Category and Timing (`category`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers three questions placing the site in its market context: `category.why_now`, `category.history`, and `category.numbers`. `find-a-direction` requires `category.why_now@quick`; `full` deepens all three questions. Expect to read two to four authoritative external pages—credible tech or trade news, consultancy reports, public-company filings, or investor research. Stop at `@quick` once the main timing or historical driver is supported by one or two reliable sources; at `@deep`, complete every sub-item with original-page evidence and enforce strict source hygiene on industry numbers.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums, integer years); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## category.why_now

- **What to answer**: What changed that makes this product newly possible, viable, or needed now (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `trigger` (specific technical, platform, regulatory, cost, or behavioral shift).
- **How to research**: Read `admission.identity` and `product.core` from `get_site_dossier` to pin down the exact category, then search credible news, industry research, and community discussions for concrete inflection triggers: a new technical capability or API, a new distribution platform, regulatory mandate (e.g., e-invoicing laws), sharp compute/cost drop, or measurable shift in user behavior. Stop at `@quick` with the primary documented catalyst; tie specific dated events and user impact together at `@deep`.
- **Required sources**: `news`, `industry_research`, `community`.
- **Status**: `supported` (`claim_type: "verified"`) when concrete dated shifts are documented in reliable sources; `uncertain` (with `derivation`) when the product solves an evergreen problem with no clear recent catalyst (note that explicitly rather than forcing a trend story); `not_found` (with `search_scope`) if no timing context can be established.
- **Pitfalls**: Do not force an "AI boom" or vague macro narrative onto an evergreen utility—if the category is mature and the site is winning on packaging or SEO rather than a new wave, state that honestly.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e33"]`, `value: "Growth in independent cross-border freelancing plus phased 2025-2027 EU e-invoicing rules pushed solo workers toward lightweight browser billing tools."`, `statement: "Illustrative: cross-border freelancing growth and 2025-2027 EU e-invoicing mandates increased demand for lightweight browser invoicing."`
- **Acceptance**: Shared rules apply; `@deep` requires `trigger`.

## category.history

- **What to answer**: How the category formed and what major turns shaped it (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `formation` (category origin and major inflection points).
- **How to research**: Search trade press, industry analyses, and public-company historical overviews to trace the category's main generations (for example, desktop software -> cloud accounting suites -> unbundled single-task browser tools) and key turning points (platform launches, major acquisitions, regulatory changes). Stop at `@quick` with a crisp arc; cite dated milestones at `@deep`.
- **Required sources**: `news`, `industry_research`.
- **Status**: `supported` (`claim_type: "verified"`) when key evolutionary milestones are backed by credible reporting or research; `uncertain` (with `derivation`) for brand-new micro-categories lacking documented history; `not_found` (with `search_scope`) when no reliable history exists.
- **Pitfalls**: Keep history focused on shifts that explain today's competitive landscape—avoid textbook filler or irrelevant company trivia.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e34"]`, `value: "Small-business billing moved from desktop accounting (1990s) to cloud suites (2010s), creating room after 2020 for unbundled lightweight tools serving solo workers."`, `statement: "Illustrative: billing evolved from desktop software to cloud suites, opening a post-2020 niche for unbundled solo invoicing tools."`
- **Acceptance**: Shared rules apply; `@deep` requires `formation`.

## category.numbers

- **What to answer**: Credible industry numbers with their year, measurement basis, and whether each is an actual figure or a forecast (`@deep` only). `value` is a `list` of `{ metric, value, unit, year, basis, kind }`:
  - `metric` (text): what is being measured (e.g., "US independent workers", "Global e-invoicing software revenue").
  - `value` (number): numeric figure.
  - `unit` (text): exact unit (e.g., `million people`, `USD billion`, `percent`).
  - `year` (integer): 4-digit year the figure applies to.
  - `basis` (text): scope, geography, definition, and source tier (explicitly note when a figure is a market-research firm estimate).
  - `kind` (enum): `actual` or `forecast`.
  - Deep `sub_items`: `numbers` (the figures with year and basis), `actual_vs_forecast` (which numbers are actuals vs forecasts).
- **How to research**: **Follow a strict source hierarchy**:
  1. **Primary tier (preferred)**: free public reports from major consultancies, annual filings/prospectuses of publicly listed comparable companies, government/statistical bureau releases, and public industry analyses from reputable investment firms.
  2. **Secondary tier (usable with caveat)**: public summary pages of established market-research firms—you may cite them, **but explicitly note in `basis` and `statement` that it is a market-research firm estimate**.
  3. **Disqualified**: generic SEO "Global X Market Size 2026–2032" landing pages that top web searches are frequently recycled content-farm copies with contradictory numbers—**do not use them as sources**.
- **Required sources**: `industry_research`.
- **Status**: `supported` (`claim_type: "verified"` for primary-tier actuals; `claim_type: "estimated"` + `derivation` when relying on forecasts or market-research estimates); `not_found` (with `search_scope`) when no credible non-content-farm numbers exist for this niche—never scrape low-quality market-size spam just to avoid `not_found`.
- **Pitfalls**:
  - **Current-year and future market-size figures are almost always forecasts**: set `kind: "forecast"` and label them explicitly as forecasts.
  - **Conflicting credible figures**: if two reputable sources report different numbers on the same basis, record both side by side without picking a winner.
  - **Stale figures**: numbers published more than 3 years ago serve only as historical background, not current market size.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e35", "e36"]`, `value: [{ "metric": "Listed peer SMB billing revenue (comparable)", "value": 1.42, "unit": "USD billion", "year": 2025, "basis": "FY2025 annual filing, North America + EU", "kind": "actual" }, { "metric": "Global freelance billing software market", "value": 4.8, "unit": "USD billion", "year": 2026, "basis": "Market-research firm estimate, global SaaS + tools", "kind": "forecast" }]`, `sub_items: [{ "id": "numbers", "answer": "Comparable listed peer reported $1.42B FY2025 revenue; one market-research firm estimates $4.8B global segment in 2026.", "evidence": ["e35", "e36"] }, { "id": "actual_vs_forecast", "answer": "FY2025 filing ($1.42B) is actual; 2026 global market figure ($4.8B) is a market-research forecast.", "evidence": ["e35", "e36"] }]`, `derivation: "Combined an audited comparable-company actual with a clearly labeled secondary market-research forecast while excluding generic SEO market-size pages."`, `statement: "Illustrative: a comparable listed peer posted $1.42B actual FY2025 billing revenue; a market-research firm forecasts $4.8B globally for 2026."`
- **Acceptance**: Shared rules apply; `@deep` only; `value` must be a number, `year` an integer, `kind` either `actual` or `forecast`; requires `numbers` and `actual_vs_forecast`.
