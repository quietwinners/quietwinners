# Rivals and Alternatives (`rivals`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers three questions: `rivals.list`, `rivals.why_switch`, and `rivals.tradeoffs`. `find-a-direction` and `full` deepen all three questions. **Focus strictly on the 3–5 alternatives readers genuinely compare—never pad a list with generic vendors just to fill slots.** Look beyond direct competitors to non-rival substitutes: cheaper or free tools, open-source projects, built-in platform features, and do-it-yourself workarounds (spreadsheets, scripts, or manual workflows). **"No serious alternative exists" is also a valid conclusion** when backed by a thorough search scope. Read auto-collected `peers.similar` in `get_site_dossier` as a starting point, then inspect three to five rival sites and community comparison threads. After recording `rivals.list`, follow the server's `suggested_queries` to call `query_data_source` for `traffic.rivals` before answering `rivals.tradeoffs`. Stop at `@quick` once `rivals.list` is grounded; complete all deep sub-items with original-page evidence at `@deep`.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums, item counts); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## rivals.list

- **What to answer**: Three to five alternatives readers actually compare against this site, covering both direct rivals and non-rival options (`@quick` and `@deep`). `value` is a `list` of 3 to 5 items (`min_items: 3`, `max_items: 5`), each `{ name, url, kind }`, where `kind` is:
  - `rival` — direct paid or commercial competitor solving the same job;
  - `cheaper_or_free` — lower-cost or free alternative;
  - `open_source` — open-source project or self-hosted tool;
  - `built_in` — feature bundled inside a platform users already own (OS, office suite, payment processor);
  - `do_it_yourself` — spreadsheet, script, or manual workaround.
  - Deep `sub_items`: `alternatives` (the 3–5 compared alternatives with their kinds), `non_rival_options` (free, open-source, built-in, and DIY substitutes evaluated).
- **How to research**: Read `peers.similar` from `get_site_dossier` first as a seed list. Search community discussions ("X alternatives", "X vs Y", "switched from X") and third-party comparison sites to see what real users compare, then check whether a free, open-source, built-in, or DIY substitute competes for the same task. Visit each shortlisted alternative's site to verify it is live and relevant. **Handoff**: once `record_findings` accepts `rivals.list`, read `suggested_queries` in the tool response and call `query_data_source` for `traffic.rivals` with those rival hosts so `rivals.tradeoffs` has traffic context.
- **Required sources**: `rival_sites`, `community`, `review_sites`, `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) when 3–5 genuine alternatives are verified (combining direct rivals and non-rival substitutes). **Never pad with weak or unrelated vendors just to reach 3 items.** If genuinely fewer than 3 real alternatives exist even after checking free, open-source, built-in, and DIY options, omit `value` (since the schema enforces `min_items: 3`) and record `status: "not_found"` with a full `search_scope`, stating clearly in `statement` which 0–2 real alternatives exist and why no others apply.
- **Pitfalls**:
  - Do not list five near-identical SaaS competitors while ignoring the free built-in option or spreadsheet template that most prospects actually fall back to.
  - Include a working canonical `url` for every item (for `do_it_yourself`, link to the representative template hub, docs, or community workflow guide cited as evidence).
  - Skipping `suggested_queries` for `traffic.rivals` leaves `rivals.tradeoffs` missing required dossier data.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e9", "e21", "e22", "e23"]`, `value: [{ "name": "Rival A", "url": "https://rival-a.example", "kind": "rival" }, { "name": "Rival B", "url": "https://rival-b.example", "kind": "rival" }, { "name": "OpenInvoice", "url": "https://openinvoice.example", "kind": "open_source" }, { "name": "Spreadsheet Invoice Pack", "url": "https://sheets-guide.example/invoices", "kind": "do_it_yourself" }]`, `sub_items: [{ "id": "alternatives", "answer": "Rival A and Rival B (direct paid rivals), OpenInvoice (open source), and DIY spreadsheets.", "evidence": ["e9", "e21", "e22"] }, { "id": "non_rival_options", "answer": "OpenInvoice provides self-hosted free PDFs; freelancers also use built-in payment links or spreadsheet templates.", "evidence": ["e23"] }]`, `statement: "Illustrative: example.com is compared mainly against Rival A, Rival B, OpenInvoice (open source), and DIY invoice spreadsheets."`
- **Acceptance**: Shared rules apply; `value` must contain 3–5 items with valid `kind` enum and `url`; `@deep` requires `alternatives` and `non_rival_options`.

## rivals.why_switch

- **What to answer**: Why users switch away from this site (or to it from rivals) and why they stay (`@deep` only). `value` is a `list` of `{ direction, reason }`, where `direction` is `switch_away` or `stay`. Deep `sub_items`: `switch_away`, `stay`.
- **How to research**: Read `rivals.list` and `social.mentions` from `get_site_dossier` first (both required prerequisites). Search community threads and third-party reviews for migration stories, pricing/feature trade-off discussions, switching costs (exported data, templates, integrations), and community lock-in.
- **Required sources**: `community`, `review_sites`.
- **Status**: `supported` (`claim_type: "verified"`) when first-hand user statements document concrete switch-away and stay reasons; `uncertain` (with `derivation`) when only one direction appears or mentions are thin; `not_found` (with `search_scope`) when no user switching discussions exist.
- **Pitfalls**: Do not speculate about switching motives from feature tables alone—ground every item in user discussions about trade-offs, migration friction, or why they stayed.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e11", "e18"]`, `value: [{ "direction": "switch_away", "reason": "Growing studios leave for Rival A when they need bookkeeping and multi-seat approvals" }, { "direction": "stay", "reason": "Solo freelancers stay to keep saved client templates and avoid paying 2x for unused accounting" }]`, `sub_items: [{ "id": "switch_away", "answer": "Users leave once they need full accounting, expenses, and team roles.", "evidence": ["e18"] }, { "id": "stay", "answer": "Solo users stay for fast layout, lower price, and saved client history.", "evidence": ["e11"] }]`, `statement: "Illustrative: users switch away from example.com for team accounting and stay for solo speed, lower price, and saved templates."`
- **Acceptance**: Shared rules apply; `@deep` only; `direction` must be `switch_away` or `stay`; requires `switch_away` and `stay` in `sub_items`.

## rivals.tradeoffs

- **What to answer**: Each shortlisted rival's concrete trade-offs relative to this site (`@deep` only). `value` is a `list` of `{ rival, tradeoff }`. Deep `sub_items`: `tradeoffs`.
- **How to research**: Read `rivals.list` and `traffic.rivals` (fetched via `query_data_source` after `rivals.list`) from `get_site_dossier` first. Combine relative traffic scale from `traffic.rivals` with verified product, workflow, and pricing differences from rival sites and third-party reviews.
- **Required sources**: `rival_sites`, `review_sites`, `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) when each rival's trade-off is backed by rival pages, reviews, and dossier traffic; `uncertain` (with `derivation`) if `traffic.rivals` or rival feature details were unavailable; `not_found` (with `search_scope`) if no rivals could be compared.
- **Pitfalls**: Make every trade-off two-sided (what the rival gives up vs what it gains relative to this site) and cite `traffic.rivals` evidence so scale context is grounded rather than guessed.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e21", "e22", "e30"]`, `value: [{ "rival": "Rival A", "tradeoff": "10x higher monthly traffic and full bookkeeping, but costs $29/mo and requires full onboarding" }, { "rival": "OpenInvoice", "tradeoff": "Free and self-hosted with full control, but requires Docker setup and manual email configuration" }]`, `sub_items: [{ "id": "tradeoffs", "answer": "Rival A trades simplicity and price for full accounting at 10x traffic; OpenInvoice trades setup convenience for zero cost.", "evidence": ["e21", "e22", "e30"] }]`, `statement: "Illustrative: Rival A offers full accounting at 10x traffic and 2.4x price; OpenInvoice is free but requires self-hosting."`
- **Acceptance**: Shared rules apply; `@deep` only; requires `tradeoffs`.
