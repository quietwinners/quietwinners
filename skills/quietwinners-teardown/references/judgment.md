# Host Judgments (`judgment`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This file defines the synthesis judgments made by the main coordinator after research units finish. It starts with `top_dependency.fact` and `build_time.estimate` (required from `quick` onward); deeper plans add direction verdicts and the five-dimension scorecard. Stop at `@quick` once the main question is answered from recorded quick findings; at `@deep`, complete every listed sub-item with supporting dossier evidence IDs.

## Shared judgment rules

- **Dossier-only inputs**: run these after research units finish by calling `get_site_dossier` (`detail: "findings"`). Base every judgment strictly on findings and server data already recorded in the dossier—never inject unrecorded web claims.
- **Cite evidence or findings**: attach dossier evidence IDs in `evidence` (and reference finding IDs in `derivation` when synthesizing). If required facts are missing or inconclusive, record `status: "uncertain"` (with `derivation` naming what is missing) or `status: "not_found"` (with `search_scope`).
- **Record via `record_findings`**: submit each judgment through `record_findings` using its judgment question ID (`top_dependency.fact`, `build_time.estimate`, etc.) so the server tracks plan completion. Saved reports render scorecards from recorded dossier findings (`save_teardown_report` with `include_scorecard: true`), never hand-typed duplicates in prose.
- **Server-owned judgments**: do not judge revenue (`revenue.*`) or primary growth engine (`engine.*`) here—call `run_site_judgment` for those.
- **Acceptance**: `@quick` needs `level: "quick"`, main answer, and at least one evidence ID; `@deep` needs every registry sub-item ID with `answer` and `evidence`; `not_found` needs `search_scope`; `not_applicable` needs `reason`; `uncertain` or `claim_type: "estimated"` needs `derivation`; `value` must match the registry schema (`INVALID_ARGUMENTS` otherwise); after 3 rejections (`QUESTION_REJECTION_LIMIT`), only `uncertain` or `not_found` is accepted.

## top_dependency.fact

- **What to answer**: The single dependency with the biggest operational impact, its category, and factual exposure (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`:
  - `target` — the single biggest dependency.
  - `kind` — one exact token: `search`, `social_platform`, `app_store`, `marketplace`, `paid_ads`, `ai_model`, `partner`, `key_person`, or `other`.
  - `exposure` — exposure stated strictly as a verifiable number or concrete fact (e.g., share of visits).
- **Inputs and how to judge**: Read `traffic.channels` and all four `deps.*` findings from `get_site_dossier`, plus `team.channels` when founder audience is recorded. Compare acquisition channels, upstream models/APIs, stores/marketplaces, payment rails, partners, and key individuals; pick the **one** dependency whose disruption would hit hardest and quantify or state its exposure factually.
- **Required sources**: `our_data`, `platform_policies`.
- **Status**: `supported` (`claim_type: "verified"`) when dossier facts clearly single out one dominant dependency; `uncertain` (with `derivation`) when two dependencies tie or key inputs are missing; `not_found` (with `search_scope`) when channel and dependency inputs are absent.
- **Pitfalls**: Pick **one** dependency only—do not list multiple co-equal targets. Write verifiable exposure facts ("~62% of visits come from organic search"), never risk adjectives ("high risk"). Use exact `kind` tokens.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5"]`, `value: "Organic search (kind: search) is the top dependency: about 62% of monthly visits to example.com come from organic search."`, `statement: "Illustrative: organic search (kind: search) is example.com's top dependency at about 62% of monthly visits."`
- **Acceptance**: Shared rules apply; `@deep` requires `target`, `kind`, and `exposure` in `sub_items`.

## build_time.estimate

- **What to answer**: Steps, time range, and cash cost for one developer with an AI coding assistant to ship a first paid version (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `steps` (ordered path to a first paid version), `time` (solo AI-assisted time range), `cost` (cash cost range including accounts and licenses).
- **Inputs and how to judge**: Read `product.core` and `build.*` (`build.scope`, `build.off_the_shelf`, `build.blockers`; plus `build.backend` and `stack.fingerprint` at `@deep`) from `get_site_dossier`. Sequence the milestones to collect a first payment, size build/content effort as a range, separate external calendar wait time, and tally startup cash costs (domains, accounts, APIs, licenses).
- **Required sources**: `our_data`.
- **Status**: `supported` with `claim_type: "estimated"` (requires `derivation`) when inputs support a grounded range; `uncertain` with `claim_type: "estimated"` (requires `derivation`) when a major unknown makes the range sensitive; `not_found` (with `search_scope`) if `product.core` or `build.*` inputs are missing.
- **Pitfalls**: Separate human/calendar waits (account approval, store review, recruiting test users) from coding time. Express time and cost as ranges with `claim_type: "estimated"` and `derivation`—never single-day false precision.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e1", "e3", "e8"]`, `value: "Steps: build editor + PDF export, verify 15-20 tax presets, wire billing/auth, test with 5 users. Time: 2-3 weeks build plus 3-7 days payment onboarding wait. Cost: $100-$300 upfront."`, `derivation: "Derived from build.scope and build.off_the_shelf: 1-1.5 weeks core UI/PDF, 1-1.5 weeks tax verification/QA, plus 3-7 calendar days merchant approval; $100-$300 covers domain, hosting, and API tools."`, `statement: "Illustrative: shipping a first paid version of example.com takes 2-3 weeks solo AI-assisted build plus 3-7 days account wait, costing $100-$300."`
- **Acceptance**: Shared rules apply; use `claim_type: "estimated"` with `derivation`; `@deep` requires `steps`, `time`, and `cost`.

## direction_verdict.verdict

- **What to answer**: One verdict **per candidate entry direction** (`param` set to that candidate's exact `id`, minimum 3 parameterized findings) judging whether the direction is `open`, `taken`, or `insufficient` (`@deep` only). `value` is an `enum`: `open`, `taken`, or `insufficient`. Deep `sub_items`: `basis` (why the direction received that verdict based on the three checks).
- **Inputs and how to judge**: Read the corresponding parameterized `directions.check` finding (and `directions.candidates`) from `get_site_dossier`. Apply three hard rules:
  1. **If this site already does it, you cannot judge `open`.**
  2. **Judging `taken` requires at least one evidence ID** proving that this site or a rival already delivers the direction.
  3. **If any of the three checks (`site_does_it`, `rivals_do_it`, `demand`) is unresolved or lacks solid evidence, judge `insufficient`**—never guess optimistically toward `open`.
- **Required sources**: `our_data`.
- **Status**: `supported` when `directions.check` clearly backs `open` or `taken`; `uncertain` (with `derivation` naming the unresolved check) when `value` is `insufficient` (or `supported` if all checks were run and clearly establish insufficiency—either way explain the gap clearly in `basis` and `derivation`); `not_applicable` (with `reason`) only if `directions.candidates` itself was `not_applicable`.
- **Pitfalls**: Do not collapse a failed/shut-down past rival into `taken` without checking whether active rivals still serve the gap—conversely, do not ignore active rivals just because they are pricier unless the differentiation itself is clearly evidenced and unserved. Always match `param` verbatim to `directions.candidates`.
- **Example (illustrative)**: `param: "eu-vat-freelancers"`, `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e21", "e32"]`, `value: "taken"`, `sub_items: [{ "id": "basis", "answer": "Marked taken because Rival A ($29 tier) and an active niche EU tool already cover reverse-charge VAT invoicing despite example.com lacking it.", "evidence": ["e21", "e32"] }]`, `statement: "Illustrative: eu-vat-freelancers is taken—Rival A and an active niche EU tool already serve this workflow."`
- **Acceptance**: Shared rules apply; `@deep` only; every candidate from `directions.candidates` must have a verdict finding with matching `param`; `value` must be `open`, `taken`, or `insufficient`; every `taken` verdict must cite supporting evidence IDs; requires `basis` in `sub_items`.
