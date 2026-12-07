# Host Judgments (`judgment`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This file defines the synthesis judgments made by the main coordinator after underlying research finishes: `top_dependency.fact` and `build_time.estimate` (from `quick` onward), `direction_verdict.verdict` (from `find-a-direction` onward), and the five-dimension scorecard (`scores.demand`, `scores.growth`, `scores.entry`, `scores.playbook`, `scores.build` in `full`). Stop at `@quick` once the main question is answered from recorded quick findings; at `@deep`, populate every listed sub-item with supporting dossier evidence IDs.

## Shared judgment rules

- **Dossier-only inputs**: run after research units finish by calling `get_site_dossier` (`detail: "findings"`). Base every judgment strictly on findings and server data already recorded in the dossier—never inject unrecorded web claims.
- **Cite and stay honest**: attach dossier evidence IDs in `evidence` (and reference finding IDs in `derivation`). When facts are missing or inconclusive, record `status: "uncertain"` (with `derivation` naming what is missing) or `status: "not_found"` (with `search_scope`).
- **Record via `record_findings`**: submit every judgment under its question ID so the server tracks completion. Saved reports render scorecards directly from dossier findings (`save_teardown_report` with `include_scorecard: true`), never duplicate hand-written scores in prose.
- **Server-owned judgments**: do not judge revenue (`revenue.*`) or primary growth engine (`engine.*`) here—use `run_site_judgment` for those.
- **Acceptance**: `@quick` needs `level: "quick"`, main answer, >=1 evidence ID; `@deep` needs all registry `sub_items` IDs with `answer` and `evidence`; `not_found` needs `search_scope`; `not_applicable` needs `reason`; `uncertain` or `claim_type: "estimated"` needs `derivation`; `value` must match the registry schema (`INVALID_ARGUMENTS` otherwise); after 3 rejections (`QUESTION_REJECTION_LIMIT`), only `uncertain` or `not_found` is accepted.

## top_dependency.fact

- **What to answer**: The single dependency with the biggest operational impact, its category, and factual exposure (`@quick` and `@deep`). `value`: `text`. Deep `sub_items`: `target` (the one biggest dependency), `kind` (`search`, `social_platform`, `app_store`, `marketplace`, `paid_ads`, `ai_model`, `partner`, `key_person`, or `other`), `exposure` (verifiable number or concrete fact).
- **Inputs & method**: Read `traffic.channels`, all four `deps.*` findings, and `team.channels` (if recorded) from `get_site_dossier`. Compare acquisition channels, upstream models/APIs, stores, payment rails, partners, and key individuals; pick the **one** dependency whose disruption hits hardest and state its exposure factually.
- **Required sources**: `our_data`, `platform_policies`.
- **Status**: `supported` (`claim_type: "verified"`) when dossier facts single out one dominant dependency; `uncertain` (`derivation`) if two tie or inputs are incomplete; `not_found` (`search_scope`) if inputs are absent.
- **Pitfalls**: Pick **one** dependency only. State verifiable exposure facts ("~62% of visits come from organic search"), never risk adjectives ("high risk"). Use exact `kind` tokens.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5"]`, `value: "Organic search (kind: search) is the top dependency: ~62% of monthly visits to example.com come from organic search."`, `statement: "Illustrative: organic search (kind: search) is example.com's top dependency at ~62% of monthly visits."`
- **Acceptance**: Shared rules; `@deep` requires `target`, `kind`, and `exposure`.

## build_time.estimate

- **What to answer**: Steps, time range, and cash cost for one developer with an AI coding assistant to ship a first paid version (`@quick` and `@deep`). `value`: `text`. Deep `sub_items`: `steps`, `time`, `cost` (including accounts and licenses).
- **Inputs & method**: Read `product.core` and `build.*` (plus `stack.fingerprint` at `@deep`) from `get_site_dossier`. Sequence milestones to collect a first payment, size build/content work as a range, separate external calendar waits, and tally startup cash costs.
- **Required sources**: `our_data`.
- **Status**: `supported` (`claim_type: "estimated"`, requires `derivation`) when grounded; `uncertain` (`claim_type: "estimated"`, `derivation`) when a key unknown makes the range sensitive; `not_found` (`search_scope`) if inputs are missing.
- **Pitfalls**: Separate human/calendar wait time (account approval, store review, recruiting test users) from coding time. State time and cost as ranges with `claim_type: "estimated"` and `derivation`.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e1", "e3", "e8"]`, `value: "Steps: build editor + PDF export, verify 15-20 tax presets, wire billing/auth, test with 5 users. Time: 2-3 weeks build + 3-7 days payment onboarding wait. Cost: $100-$300 upfront."`, `derivation: "From build.scope and build.off_the_shelf: 1-1.5w core UI/PDF, 1-1.5w tax QA, 3-7d merchant wait; $100-$300 covers domain, hosting, and APIs."`, `statement: "Illustrative: a first paid version of example.com takes 2-3 weeks solo AI-assisted build plus 3-7 days wait, costing $100-$300."`
- **Acceptance**: Shared rules; `claim_type: "estimated"` + `derivation`; `@deep` requires `steps`, `time`, and `cost`.

## direction_verdict.verdict

- **What to answer**: One verdict **per candidate entry direction** (`param` = candidate `id`, min 3 findings; `@deep` only). `value`: `enum` (`open`, `taken`, `insufficient`). Deep `sub_items`: `basis`.
- **Inputs & method**: Read that candidate's `directions.check` in `get_site_dossier`. Apply three hard rules: (1) **if this site already does it, it cannot be `open`**; (2) **judging `taken` requires at least one evidence ID** proving this site or a rival already does it; (3) **if any of the three checks (`site_does_it`, `rivals_do_it`, `demand`) is unresolved, judge `insufficient`**—never guess optimistically toward `open`.
- **Required sources**: `our_data`.
- **Status**: `supported` when checks cleanly establish `open` or `taken`; `uncertain` (`derivation` naming the gap) when `insufficient`; `not_applicable` (`reason`) only if `directions.candidates` was `not_applicable`.
- **Pitfalls**: Match `param` verbatim to `directions.candidates`; check active vs shut-down rivals carefully before calling `taken` or `open`.
- **Example (illustrative)**: `param: "eu-vat-freelancers"`, `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e21", "e32"]`, `value: "taken"`, `sub_items: [{ "id": "basis", "answer": "Rival A ($29 tier) and an active niche EU tool already cover reverse-charge VAT despite example.com lacking it.", "evidence": ["e21", "e32"] }]`, `statement: "Illustrative: eu-vat-freelancers is taken—Rival A and an active niche tool already serve it."`
- **Acceptance**: Shared rules; `@deep` only; every candidate in `directions.candidates` needs a verdict; `taken` requires supporting evidence; requires `basis`.

## Scorecard rules

- **Scale & sentinels**: score `1`–`5` (`5` highest) by the fixed tier rules below. Use `"undetermined"` whenever key evidence is missing, verification failed, subject scope is unclear, or coverage is insufficient—**`"undetermined"` is not a low score**. Only `scores.playbook` also allows `"not_applicable"` (when no evaluable playbook exists).
- **Fixed scope & time**: anchor every score to one product/business line, scenario, and time window; historical facts do not become current facts simply because you checked them today.
- **Status & saving**: judge strictly from dossier findings and put cited reasoning in `sub_items` (`basis`). Pair `1`–`5` with `status: "supported"`, `"undetermined"` with `status: "uncertain"` (+ `derivation`), and `"not_applicable"` with `status: "not_applicable"` (+ `reason`). Pass `include_scorecard: true` to `save_teardown_report` so the server renders recorded scores—never copy scores manually into prose.

## scores.demand

- **What to answer**: Demand validation—is there credible evidence real users need and use it, and is use sustained? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined"]`. Deep `sub_items`: `basis`. Required sources: `our_data`.
- **Inputs & rubric**: Read `audience.*` and `usage.*` from `get_site_dossier`.
  - `5` Sustained demand verified: cross-period use, repeat purchase, or repeated core tasks across distinct users or credible cohort data (subscriber counts or revenue totals only show payment happened, not cross-period retention).
  - `4` Actual demand verified: verifiable real usage or transactions, persistence unverified.
  - `3` Early signals: independent trial feedback, concrete buying intent, or specific actions without verified usage/transactions.
  - `2` Mostly self-reported: evidence comes mainly from the operator or affiliates.
  - `1` No support found in checked scope.
- **Pitfalls**: One verified transaction supports one real case (tier 4), not broad demand. Free products can score high on real use. Platform payouts to creators do not prove buyer demand. Review volume, buzz, or self-reported user counts are not direct usage proof.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e4", "e11", "e20"]`, `value: 5`, `sub_items: [{ "id": "basis", "answer": "1,420 store ratings, 18 Reddit usage threads, and 4 independent multi-year renewal reports.", "evidence": ["e4", "e11", "e20"] }]`, `statement: "Illustrative: scores.demand = 5 for example.com from independent ratings, usage threads, and multi-year renewals."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined"]`; `@deep` requires `basis`.

## scores.growth

- **What to answer**: Growth validation—in a clear time window, which actions drove what acquisition effect, and can the same method repeat? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined"]`. Deep `sub_items`: `basis`. Required sources: `our_data`.
- **Inputs & rubric**: Read `traffic.visits`, `traffic.channels`, `traction.time`, `playbook.*`, `conversion.*`, and `origin.*` from `get_site_dossier`.
  - `5` Repeatable effect verified: same method steadily drove verifiable acquisition across multiple cycles/cohorts, main alternative explanations checked.
  - `4` Mechanism effect verified: action, path, and result align and can repeat; cross-cycle repeatability unverified.
  - `3` Partial validation: effect signals with incomplete attribution, or one-off event only.
  - `2` Actions visible, effect unverified.
  - `1` No acquisition effect observed (main checked channels show no effective acquisition or stopped, backed by observation).
- **Pitfalls**: Overall decline does not invalidate a working local channel; small scale does not force a low score. A one-off viral spike cannot alone reach tier 4 or 5. Legacy traffic from an old-domain migration is not new acquisition proof. Name which outcome is scored (visits, sign-ups, leads, payments).
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5", "e6", "e7"]`, `value: 5`, `sub_items: [{ "id": "basis", "answer": "Scored on visits: 140 template SEO pages drove 62% organic traffic across multiple quarters with no migration.", "evidence": ["e5", "e6", "e7"] }]`, `statement: "Illustrative: scores.growth = 5 (visits) for example.com from multi-quarter non-branded template SEO."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined"]`; `@deep` requires `basis`.

## scores.entry

- **What to answer**: Room to enter—in a clear audience, scenario, geography, and window, is there a reachable opportunity with real demand for a new entrant? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined"]`. Deep `sub_items`: `basis`. Required sources: `our_data`.
- **Inputs & rubric**: Read `rivals.*`, `category.*`, and (`@deep`) `direction_verdict.verdict` from `get_site_dossier`.
  - `5` Clear, reachable opportunity: unmet demand independently supported, rivals have concrete defects, users reachable, prerequisites obtainable.
  - `4` Clear gap: concrete audience/scenario/delivery gap with demand proof; some entry conditions still unverified.
  - `3` Enterable, advantage unproven: no confirmed gate and category demand exists, but no evidenced differentiation.
  - `2` Entry clearly constrained: main paths blocked by platforms, distribution, rules, or incumbents; only demanding niches remain.
  - `1` Effectively closed in evaluated scope.
- **Pitfalls**: Few rivals is not automatic upside (weak demand); many rivals is not automatically closed. "Cheaper" or "better UX" needs concrete evidenced user pain. This site running poorly does not prove category room. If every candidate in `direction_verdict.verdict` is `taken`, do not score 4 or 5. If demand or competitive bounds are unclear, use `"undetermined"`—never default to `3`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e12", "e18", "e21"]`, `value: 4`, `sub_items: [{ "id": "basis", "answer": "agency-retainer-tracker is verified open with churn-backed demand; acquisition path remains to validate.", "evidence": ["e12", "e18", "e21"] }]`, `statement: "Illustrative: scores.entry = 4 around example.com given one open demand-backed gap with unverified distribution."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined"]`; `@deep` requires `basis`.

## scores.playbook

- **What to answer**: Playbook learnability—can a newcomer obtain the prerequisites to apply the verified acquisition method in a similar scenario, and does it still work? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined", "not_applicable"]`. Deep `sub_items`: `basis`. Required sources: `our_data`.
- **Inputs & rubric**: Read `playbook.*`, `team.*`, and `deps.*` from `get_site_dossier`.
  - `5` Directly learnable: clear core steps, broadly obtainable prerequisites, no major gate, no known adverse rule change since validation.
  - `4` Learnable with investment: transferable with named budget, skills, content capacity, or ramp time; same rule-stability check.
  - `3` Partially transferable: some steps usable, key parts require substitute resources or another wedge.
  - `2` Heavily reliant on special conditions: depends on rare status, relationships, timing, or legacy assets.
  - `1` Core prerequisites unobtainable.
  - `not_applicable`: genuinely no evaluable playbook exists.
- **Pitfalls**: Cite both the playbook's latest verification date (`playbook.verified_at`) and dependent platform rules (`deps.rule_changes`) in `basis`. **If dependent rules changed after validation with no newer proof it still works, do not assign 4 or 5.** If acquisition effectiveness is unverified, score `"undetermined"`—easy-to-copy actions are not a working playbook. Stopping acquisition today does not bar scoring a historical playbook; market room belongs in `scores.entry`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e6", "e16", "e25"]`, `value: 4`, `sub_items: [{ "id": "basis", "answer": "Template SEO verified working through 2026-10 (post 2024-03 search policy change); replicable with 6-12 months content/link ramp.", "evidence": ["e6", "e16", "e25"] }]`, `statement: "Illustrative: scores.playbook = 4 for example.com—template SEO remains verified post-2024 rule shift, needing 6-12 months ramp."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined", "not_applicable"]`; `@deep` requires `basis`.

## scores.build

- **What to answer**: Ease of building—can one developer with an AI coding assistant, using obtainable tech, content, and data resources, deliver equivalent core value? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined"]`. Deep `sub_items`: `basis`. Required sources: `our_data`.
- **Inputs & rubric**: Read `build.*`, `product.*`, (`@deep`) `build_time.estimate`, and `hands_on.core_flow` when available in `get_site_dossier`.
  - `5` Assemblable with off-the-shelf tools and AI coding.
  - `4` Needs modest custom features or content work.
  - `3` Real technical or content hurdles (complex integrations, specialist content, data pipelines, accuracy review).
  - `2` Heavy engineering or content investment (even with full AI use, requires major engineering, data collection, original content, or equipment with no lightweight substitute).
  - `1` Essential resource unobtainable.
- **Pitfalls**: Benchmark equivalent core value, quality, coverage, and reliability—not every feature of a mature company. AI does not replace factual accuracy, originality, licensing, and update verification. Rankings, backlinks, brand, and audiences built atop content are growth assets, not build barriers. Score `"undetermined"` if a decisive part is opaque. Use `hands_on.core_flow` results when present.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e1", "e3", "e6", "obs_flow_1"]`, `value: 4`, `sub_items: [{ "id": "basis", "answer": "Standard web/PDF tools fit core flow verified hands-on; needs 2-3 weeks print QA and verifying 15-20 tax presets, no hard blockers.", "evidence": ["e1", "e6", "obs_flow_1"] }]`, `statement: "Illustrative: scores.build = 4 for example.com—off-the-shelf tools cover most code, leaving modest print QA and tax checks."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined"]`; `@deep` requires `basis`.
