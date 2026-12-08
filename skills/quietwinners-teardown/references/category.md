# Category and Timing (`category`)

**Every evidence `quote` must keep the exact original language of the source page; never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers three questions placing the site in its market context: `category.why_now`, `category.history`, and `category.numbers`. `find-a-direction` requires `category.why_now@quick`; `full` deepens all three questions. Read any existing knowledge base context via `get_site_knowledge_base` (`detail: "findings"`, filtering with `units`) first, then consult authoritative external sources: credible tech or trade news, consultancy reports, public-company filings, or investor research. Stop at `@quick` once the main timing or historical driver is supported from knowledge base data plus at most one or two pages; at `@deep`, inspect two to four external pages, complete every sub-item with original-page evidence, and enforce strict source hygiene on industry numbers.

## Shared acceptance rules

- **Knowledge base reads**: `get_site_knowledge_base` defaults to `detail: "gaps"`. Pass `detail: "findings"` (optionally filtered with `units`) to read recorded findings and server-collected data.
- **Depth and sub-items**: `@quick` requires `level: "quick"`, the main answer, and >=1 evidence ID. `@deep` requires `level: "deep"` and every registry sub-item ID in `sub_items`, each with `answer` and `status` (`found` default, `inferred`, or `not_found`). `found` and `inferred` sub-items each need >=1 original-page `evidence` ID; `not_found` sub-items may omit `evidence`. Overall `status` and `claim_type` reflect the main question; do not downgrade the finding because one sub-item is `inferred` or `not_found`.
- **Evidence IDs and `ref`s**: Server-assigned IDs look like `e12`. Temporary `evidence[].ref` IDs must not start with lowercase `e` (e.g., `q1`) and apply only within the same `record_findings` call; later calls must cite the server-assigned `e<N>` ID.
- **Required fields and `refuted`**: `search_scope` is required whenever the finding or any sub-item is `not_found`: in both cases, `source_types` must include **every** required source type in that question's registry `sources` (omitting any fails with `INVALID_ARGUMENTS`), plus `queries`. `reason` is required for `not_applicable`. `derivation` is required when `status` is `uncertain`, `claim_type` is `estimated`, or any sub-item is `inferred` (optional otherwise). `refuted` is rare and applies only when disproving a claim via an entity-complete authoritative record or contradictory primary/operator documents; absence from secondary listings is not refutation, and backed negative answers on existence questions are `supported`. Most questions in this unit do not use `refuted`.
- **Provenance (`claim_type`)**: `verified` = independently corroborated/authoritative records (including audited filings and official statistical actuals), the subject's own verifiable records/pages, or direct browser observation; `self_reported` = uncorroborated operator/founder claims; `estimated` = tool/model estimates, market-research firm estimates, forecasts, or synthesized assessments. When a list mixes tiers (for example, actual filings alongside forecasts), or when an `uncertain` finding weighs multiple evidence sides, set finding `claim_type` to the weakest tier (`verified` > `self_reported` > `estimated`) and note which items are verified in `statement`.
- **Values and rejection cap**: `value` must match the registry schema (fields, enums, integer years; `INVALID_ARGUMENTS` otherwise). Fill list fields supported by sources and omit absent ones; never guess or use placeholders. After 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), only `uncertain` or `not_found` is accepted.

## category.why_now

- **What to answer**: What changed that makes this product newly possible, viable, or needed now (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `trigger` (specific technical, platform, regulatory, cost, or behavioral shift).
- **How to research**: Read `admission.identity` and (if recorded) `product.core` via `get_site_knowledge_base` (`detail: "findings"`) to pin down the exact category, then search credible news, industry research, and community discussions for concrete inflection triggers: a new technical capability or API, a new distribution platform, a regulatory mandate (e.g., e-invoicing laws), a sharp compute/cost drop, or a measurable shift in user behavior. Stop at `@quick` with the primary documented catalyst; tie specific dated events and user impact together at `@deep`.
- **Required sources**: `news`, `industry_research`, `community`.
- **Status**: `supported` (`claim_type: "verified"`) when concrete dated shifts are documented in reliable sources; `uncertain` (with `derivation`) when the product solves an evergreen problem with no clear recent catalyst (note that explicitly rather than forcing a trend story); `not_found` (with `search_scope`) if no timing context can be established.
- **Pitfalls**: Do not force an "AI boom" or vague macro narrative onto an evergreen utility; if the category is mature and the site is winning on packaging or SEO rather than a new wave, state that honestly.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e33"]`, `value: "Growth in independent cross-border freelancing plus phased regional e-invoicing mandates pushed solo workers toward lightweight browser billing tools."`, `statement: "Cross-border freelancing growth and phased regional e-invoicing mandates increased demand for lightweight browser invoicing."`
- **Acceptance**: Shared rules apply; `@deep` requires `trigger`.

## category.history

- **What to answer**: How the category formed and what major turns shaped it (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `formation` (category origin and major inflection points).
- **How to research**: Search trade press, industry analyses, and public-company historical overviews to trace the category's main generations (for example, desktop software -> cloud accounting suites -> unbundled single-task browser tools) and main turning points (platform launches, major acquisitions, regulatory changes). Stop at `@quick` with a crisp arc; cite dated milestones at `@deep`.
- **Required sources**: `news`, `industry_research`.
- **Status**: `supported` (`claim_type: "verified"`) when major evolutionary milestones are backed by credible reporting or research; `uncertain` (with `derivation`) for brand-new micro-categories lacking documented history; `not_found` (with `search_scope`) when no reliable history exists.
- **Pitfalls**: Keep history focused on shifts that explain today's competition; avoid textbook filler or irrelevant company trivia.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e34"]`, `value: "Small-business billing moved from desktop accounting (1990s) to cloud suites (2010s), creating room after 2020 for unbundled lightweight tools serving solo workers."`, `statement: "Billing evolved from desktop software to cloud suites, opening a post-2020 niche for unbundled solo invoicing tools."`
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
  2. **Secondary tier (usable with caveat)**: public summary pages of established market-research firms; you may cite them, **but explicitly note in `basis` and `statement` that it is a market-research firm estimate**.
  3. **Disqualified**: generic SEO "Global X Market Size 2026-2032" landing pages that top web searches are frequently recycled content-farm copies with contradictory numbers; **do not use them as sources**.
- **Required sources**: `industry_research`.
- **Status**: `supported`:
  - `claim_type: "verified"` when every listed figure is a primary-tier actual (audited comparable-company filing or official statistical release);
  - `claim_type: "estimated"` (with `derivation`) when relying on forecasts or market-research firm estimates, **or** when a list mixes primary-tier actuals with forecasts/estimates (weakest tier; state clearly in `statement` which figures are verified actuals and which are forecasts/estimates);
  - `not_found` (with `search_scope`) when no credible non-content-farm numbers exist for this niche; never scrape low-quality market-size spam just to avoid `not_found`.
- **Pitfalls**:
  - **Current-year and future market-size figures are almost always forecasts**: set `kind: "forecast"` and label them explicitly as forecasts.
  - **Conflicting credible figures**: if two reputable sources report different numbers on the same basis, record both side by side without picking a winner.
  - **Stale figures**: numbers published more than 3 years ago serve only as historical background, not current market size.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e35", "e36"]`, `value: [{ "metric": "Listed peer SMB billing revenue (comparable)", "value": 1.42, "unit": "USD billion", "year": 2025, "basis": "FY2025 annual filing, North America + EU", "kind": "actual" }, { "metric": "Global freelance billing software market", "value": 4.8, "unit": "USD billion", "year": 2026, "basis": "Market-research firm estimate, global SaaS + tools", "kind": "forecast" }]`, `sub_items: [{ "id": "numbers", "answer": "Comparable listed peer reported $1.42B FY2025 revenue; one market-research firm estimates $4.8B global segment in 2026.", "evidence": ["e35", "e36"] }, { "id": "actual_vs_forecast", "answer": "FY2025 filing ($1.42B) is actual; 2026 global market figure ($4.8B) is a market-research forecast.", "evidence": ["e35", "e36"] }]`, `derivation: "Combined an audited comparable-company actual (verified) with a clearly labeled secondary market-research forecast (estimated), using the weakest tier for the mixed list."`, `statement: "A comparable listed peer posted $1.42B verified actual FY2025 billing revenue; a market-research firm forecasts $4.8B globally for 2026."`
- **Acceptance**: Shared rules apply; `@deep` only; `value` must be a number, `year` an integer, `kind` either `actual` or `forecast`; requires `numbers` and `actual_vs_forecast`.
