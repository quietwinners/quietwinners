# Host Judgments (`judgment`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This file defines the four host-run synthesis judgments evaluated after underlying research finishes: `top_dependency.fact` and `build_time.estimate` (from `quick` onward), `direction_verdict.verdict` (from `find-a-direction` onward), and the five-dimension scorecard (`scores.demand`, `scores.growth`, `scores.entry`, `scores.playbook`, `scores.build` in `full`). Record every judgment via `record_findings` using the `assignment_id` of the finalized assignment from `confirm_teardown_plan` that lists these questions (whether run by the main agent or a delegated subagent). Stop at `@quick` once the main question is answered from recorded quick findings; at `@deep`, populate every listed sub-item with permanent dossier evidence IDs.

## Shared judgment rules

- **Dossier-only inputs**: run after research units finish by calling `get_site_dossier` with `detail: "findings"` (filtered with `units` when helpful). Base every judgment strictly on findings and server data already recorded in the dossier—never inject unrecorded web claims.
- **Assignment ID & saving**: submit every judgment via `record_findings` under the `assignment_id` of the assignment in `confirm_teardown_plan` that lists these judgment questions—the rule is identical whether `runner` is `main` (executed by the main agent) or `subagent`. Saved reports render scorecards directly from dossier findings (`save_teardown_report` with `include_scorecard: true`); never copy hand-written scores into prose.
- **Evidence IDs & `derivation`**: attach the **permanent server-assigned dossier evidence IDs (`e12`)** carried by the underlying findings you relied on in both `evidence` and `sub_items[].evidence`—**never cite temporary `ref` IDs (such as `q1` or `obs_flow_1`) from earlier `record_findings` calls**. In `derivation`, state which prerequisite questions you relied on and how the judgment follows (citing finding IDs is optional).
- **`claim_type`**: `build_time.estimate`, `direction_verdict.verdict`, and all five `scores.*` always use `claim_type: "estimated"` (so `derivation` is always required). `top_dependency.fact` takes its `claim_type` from the source of its exposure fact (`estimated` when relying on estimated data such as `traffic.channels`; `verified` when relying on verified primary records such as official app store terms or fee schedules).
- **Server-owned judgments**: do not judge revenue (`revenue.estimate`, `revenue.fact`) or growth engine and site type (`engine.primary`, `engine.site_type`) here—use `run_site_judgment` for those.
- **Acceptance**: `@quick` requires `level: "quick"`, main answer, and >=1 permanent `e<N>` evidence ID (omit `sub_items`); `@deep` requires every registry `sub_items` ID with `answer`, `status` (`"found"` default, `"inferred"`, or `"not_found"`), and >=1 permanent `e<N>` evidence ID on `found` and `inferred` sub-items. `derivation` is required when `status` is `uncertain`, `claim_type` is `estimated`, or any sub-item is `inferred` (optional otherwise); `search_scope` is required when `status` is `not_found` or any sub-item is `not_found`; `not_applicable` requires `reason`. `refuted` does not normally apply to host judgments. `value` must match the registry schema (`INVALID_ARGUMENTS` otherwise); after 3 rejections (`QUESTION_REJECTION_LIMIT`), only `uncertain` or `not_found` is accepted.

## top_dependency.fact

- **What to answer**: The single dependency with the biggest operational impact, its category, and factual exposure (`@quick` and `@deep`). `value`: `text`. Deep `sub_items`: `target` (the one biggest dependency), `kind` (`search`, `social_platform`, `app_store`, `marketplace`, `paid_ads`, `ai_model`, `partner`, `key_person`, or `other`), `exposure` (verifiable number or concrete fact).
- **Inputs & method**: Read `traffic.channels`, all four `deps.*` findings, and `team.channels` (if recorded) via `get_site_dossier` (`detail: "findings"`). Compare acquisition channels, upstream models/APIs, stores, payment rails, partners, and key individuals; pick the **one** dependency whose disruption hits hardest and state its exposure factually.
- **Required sources**: `our_data`, `platform_policies`.
- **Status**: `supported` when dossier inputs establish the biggest dependency. **When two or more dependencies are roughly tied, pick the one with the deepest exposure for `target` and record `status: "supported"` normally—do not downgrade to `uncertain` on a tie** (briefly note the near-tied dependency in `statement` or `derivation`). Set `claim_type` from the exposure fact's source: `estimated` (requires `derivation`) when exposure relies on estimated data like `traffic.channels`; `verified` when grounded directly in verified primary records such as official store terms/fees; `self_reported` if exposure comes only from operator self-reports. Explain why this dependency outweighs others in `derivation` (required whenever `claim_type` is `estimated` or `status` is `uncertain`, optional otherwise). Use `uncertain` (with `derivation`) only when key inputs are missing or contradictory; `not_found` (with `search_scope`) if inputs are absent.
- **Pitfalls**: Pick **one** dependency only. State concrete exposure facts ("an estimated ~62% of visits come from organic search"), never risk adjectives ("high risk"). Use exact `kind` tokens.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e5"]`, `value: "Organic search (kind: search) is the top dependency: an estimated ~62% of monthly visits to example.com come from organic search."`, `derivation: "Compared traffic.channels (~62% organic search, ~22% social) against deps.upstream, deps.payment, and deps.key_person; search carries the highest exposure."`, `statement: "Organic search (kind: search) is example.com's top dependency at an estimated ~62% of monthly visits."`
- **Acceptance**: Shared rules; `@deep` requires `target`, `kind`, and `exposure`.

## build_time.estimate

- **What to answer**: Steps, time range, and cash cost for **one person with an AI coding assistant** to ship a first paid version (`@quick` and `@deep`). `value`: `text`. Deep `sub_items`: `steps`, `time`, `cost` (including accounts and licenses).
- **Inputs & method**: Read `product.core` and `build.*` (plus `stack.fingerprint` at `@deep`) via `get_site_dossier` (`detail: "findings"`). Sequence milestones to collect a first payment, size build/content work as a range, separate external calendar waits and human recruiting/testing time, and tally startup cash costs.
- **Required sources**: `our_data`.
- **Status**: `supported` (`claim_type: "estimated"`, requires `derivation`) when grounded; `uncertain` (`claim_type: "estimated"`, `derivation`) when a key unknown makes the range sensitive; `not_found` (`search_scope`) if inputs are missing.
- **Pitfalls**: Separate human and calendar wait time (account approval, store review, recruiting and running user tests) from coding time in both `time` and `derivation`. State time and cost as ranges with `claim_type: "estimated"` and `derivation`.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e1", "e3", "e8"]`, `value: "Steps: build editor + PDF export, verify 15-20 tax presets, wire billing/auth, recruit and test with 5 users. Time: 2-3 weeks AI-assisted build + 3-7 days payment onboarding wait + 3-5 days user recruiting/testing (partly overlapping). Cost: $100-$300 upfront."`, `derivation: "From product.core, build.scope, build.off_the_shelf, and build.blockers: 1-1.5w core UI/PDF, 1-1.5w tax QA, 3-7d merchant approval wait, 3-5d recruiting/testing 5 users; $100-$300 covers domain, hosting, and APIs."`, `statement: "A first paid version of example.com takes 2-3 weeks of one-person AI-assisted build plus 3-7 days merchant wait and 3-5 days user testing, costing $100-$300."`
- **Acceptance**: Shared rules; `claim_type: "estimated"` + `derivation`; `@deep` requires `steps`, `time`, and `cost`.

## direction_verdict.verdict

- **What to answer**: One verdict **per candidate entry direction** (`param` = candidate `id`, min 3 findings; `@deep` only; `when: "has-directions"`). `value`: `enum`—`open` (genuine unmet opening confirmed by all three checks), `taken` (already served by this site or an active rival), or `insufficient` (evidence is unresolved, missing, or does not confirm real demand). Deep `sub_items`: `basis`.
- **Inputs & method**: Read that candidate's `directions.check` via `get_site_dossier` (`detail: "findings"`). Apply four hard rules: (1) **`open` requires all three conditions simultaneously**: this site does not do it (`site_does_it`), rivals do not actively do it or prior attempts shut down (`rivals_do_it`), and at least one evidence-backed demand signal exists (`demand`); (2) **if this site already does it, it cannot be `open`**; (3) **judging `taken` requires at least one permanent dossier evidence ID** proving this site or an active rival does it; (4) **if any check is unresolved, if no demand signal was found, or if evidence shows nobody wants it, judge `insufficient`**—never guess optimistically toward `open` and never invent another enum value; state clearly in `basis` and `derivation` whether demand evidence was missing or indicated lack of demand.
- **Required sources**: `our_data`.
- **Status**: Always `claim_type: "estimated"` with `derivation`. Record `status: "supported"` when checks establish `open` or `taken`; record `status: "uncertain"` (`derivation` naming the gap or lack of demand) when `value` is `insufficient`. **When `directions.candidates` is `not_applicable` (allowed only when the site has shut down, charges by deception, or is a scam), the server automatically marks `direction_verdict.verdict` `not_applicable`—do not submit findings for it.**
- **Pitfalls**: Match `param` verbatim to `directions.candidates`; check active vs shut-down rivals carefully before calling `taken` or `open`; never mark `open` when `demand` has no supporting evidence.
- **Example (illustrative)**: `param: "eu-vat-freelancers"`, `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e21", "e32"]`, `value: "taken"`, `sub_items: [{ "id": "basis", "status": "found", "answer": "Rival A ($29 tier) and an active regional VAT tool already cover reverse-charge VAT despite example.com lacking it.", "evidence": ["e21", "e32"] }]`, `derivation: "From directions.check (eu-vat-freelancers): site_does_it is no, but rivals_do_it confirms two active products already cover this flow, making the direction taken."`, `statement: "eu-vat-freelancers is taken: Rival A and an active regional tool already serve reverse-charge VAT invoicing."`
- **Acceptance**: Shared rules; `@deep` only; `claim_type: "estimated"` + `derivation`; every candidate in `directions.candidates` needs a verdict when `has-directions` holds; `taken` requires supporting evidence; requires `basis`.

## Scorecard rules

- **Always include `value`, `claim_type: "estimated"`, and `derivation`**: Every score finding must carry `value` (`1`–`5`, `"undetermined"`, or `"not_applicable"` on `scores.playbook` only), `claim_type: "estimated"`, and `derivation` naming which prerequisite questions were read and how the score follows. Cite permanent dossier evidence IDs (`e<N>`) from those underlying findings in `evidence` (and in `sub_items` `basis` at `@deep`; omit `sub_items` at `@quick`)—never temporary `ref` IDs.
- **Status pairing**: Pair `1`–`5` and `"not_applicable"` with **`status: "supported"`**; pair `"undetermined"` with **`status: "uncertain"`** (with `derivation` naming what inputs or evidence are missing). **Never use `status: "not_found"` or `status: "not_applicable"` on score questions**—the scorecard renders from recorded `value` fields (`save_teardown_report` with `include_scorecard: true`), so missing evidence must always be `value: "undetermined"` (`status: "uncertain"`), and an inapplicable playbook must be `value: "not_applicable"` (`status: "supported"`).
- **Sentinels**: `"undetermined"` is not a low score; use it whenever key evidence is missing, verification failed, subject scope is unclear, or coverage is insufficient. Only `scores.playbook` allows `"not_applicable"`, and only when genuinely no evaluable playbook exists (unverified effect, unclear mechanics, or missing evidence all take `"undetermined"`).
- **Fixed scope & time**: anchor every score to one product/business line, scenario, and time window; historical facts do not become current facts simply because you checked them today.

## scores.demand

- **What to answer**: Demand validation—is there credible evidence real users need and use it, and is use sustained? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined"]`. Deep `sub_items`: `basis`.
- **Inputs & rubric**: Read `audience.*` and `usage.*` via `get_site_dossier` (`detail: "findings"`).
  - `5` Sustained demand verified: cross-period use, repeat purchase, or repeated core tasks across distinct users or credible cohort data (subscriber counts or revenue totals only show payment happened, not cross-period retention).
  - `4` Actual demand verified: verifiable real usage or transactions, persistence unverified.
  - `3` Early signals: independent trial feedback, concrete buying intent, or specific actions without verified usage/transactions.
  - `2` Mostly self-reported: evidence comes mainly from the operator or affiliates.
  - `1` No support found in checked scope.
- **Required sources**: `our_data`.
- **Status**: See `Scorecard rules`: always include `value`, `claim_type: "estimated"`, and `derivation` (`1`–`5` use `supported`; `"undetermined"` uses `uncertain`).
- **Pitfalls**: One verified transaction supports one real case (tier 4), not broad demand. Free products can score high on real use. Platform payouts to creators do not prove buyer demand. Review volume, buzz, or self-reported user counts are not direct usage proof—anchor tier 5 on cross-period use or repeat renewals, treating rating volume as secondary context at most.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e11", "e20", "e28"]`, `value: 5`, `sub_items: [{ "id": "basis", "status": "found", "answer": "Four distinct users report multi-year renewals for recurring billing, backed by 18 independent usage threads (store rating count is secondary context only).", "evidence": ["e11", "e20", "e28"] }]`, `derivation: "From audience.job, usage.evidence, usage.voices, and usage.retention_outcome: independent multi-year renewals across distinct users meet tier 5."`, `statement: "scores.demand = 5 for example.com from independent multi-year renewals across distinct users and recurring usage threads."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined"]`; `@deep` requires `basis`.

## scores.growth

- **What to answer**: Growth validation—in a clear time window, which actions drove what acquisition effect, and can the same method repeat? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined"]`. Deep `sub_items`: `basis`.
- **Inputs & rubric**: Read `traffic.visits`, `traffic.channels`, `traction.time`, `playbook.*`, `conversion.*`, and `origin.*` via `get_site_dossier` (`detail: "findings"`).
  - `5` Repeatable effect verified: same method steadily drove verifiable acquisition across multiple cycles/cohorts, main alternative explanations checked.
  - `4` Mechanism effect verified: action, path, and result align and can repeat; cross-cycle repeatability unverified.
  - `3` Partial validation: effect signals with incomplete attribution, or one-off event only.
  - `2` Actions visible, effect unverified.
  - `1` No acquisition effect observed (main checked channels show no effective acquisition or stopped, backed by observation).
- **Required sources**: `our_data`.
- **Status**: See `Scorecard rules`: always include `value`, `claim_type: "estimated"`, and `derivation` (`1`–`5` use `supported`; `"undetermined"` uses `uncertain`).
- **Pitfalls**: Overall decline does not invalidate a working local channel; small scale does not force a low score. A one-off viral spike cannot alone reach tier 4 or 5. Legacy traffic from an old-domain migration is not new acquisition proof. Keep channel-mix share separate from keyword/cluster structure (never attribute a channel-mix share directly to a page cluster). Name which outcome is scored (visits, sign-ups, leads, payments).
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e5", "e6", "e7"]`, `value: 5`, `sub_items: [{ "id": "basis", "status": "found", "answer": "Scored on visits: organic search is ~62% of visits in traffic.channels; 140 template pages rank steadily for non-branded terms across quarters with no migration.", "evidence": ["e5", "e6", "e7"] }]`, `derivation: "From traffic.channels, playbook.search_read, playbook.clusters_read, and origin.migration: steady multi-quarter non-branded rankings and dominant organic share with no migration meet tier 5."`, `statement: "scores.growth = 5 (visits) for example.com: organic search is ~62% of visits, and 140 template pages rank steadily across quarters."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined"]`; `@deep` requires `basis`.

## scores.entry

- **What to answer**: Room to enter—in a clear audience, scenario, geography, and window, is there a reachable opportunity with real demand for a new entrant? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined"]`. Deep `sub_items`: `basis`.
- **Inputs & rubric**: Read `rivals.*`, `category.*`, and (`@deep`) `direction_verdict.verdict` via `get_site_dossier` (`detail: "findings"`).
  - `5` Clear, reachable opportunity: unmet demand independently supported, existing alternatives have concrete defects, users reachable, prerequisites obtainable.
  - `4` Clear gap: concrete audience/scenario/delivery gap with demand proof; some entry conditions still unverified.
  - `3` Enterable, advantage unproven: no confirmed gate and category demand exists, but no evidenced differentiation.
  - `2` Entry clearly constrained: main paths blocked by platforms, distribution, rules, or incumbents; only demanding niches remain.
  - `1` Effectively closed in evaluated scope.
- **Required sources**: `our_data`.
- **Status**: See `Scorecard rules`: always include `value`, `claim_type: "estimated"`, and `derivation` (`1`–`5` use `supported`; `"undetermined"` uses `uncertain`).
- **Pitfalls**: Few rivals is not automatic upside (weak demand); many rivals is not automatically closed. "Cheaper" or "better UX" needs concrete evidenced user pain. This site running poorly does not prove category room. If every candidate in `direction_verdict.verdict` is `taken`, do not score 4 or 5. If demand or competitive bounds are unclear, use `"undetermined"`—never default to `3`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e12", "e18", "e21"]`, `value: 4`, `sub_items: [{ "id": "basis", "status": "found", "answer": "agency-retainer-tracker is open with churn-backed demand while existing alternatives omit retainer tracking; acquisition path remains to validate.", "evidence": ["e12", "e18", "e21"] }]`, `derivation: "From rivals.list, rivals.why_switch, category.why_now, and direction_verdict.verdict: one open demand-backed gap with unverified acquisition fits tier 4."`, `statement: "scores.entry = 4 around example.com given one open demand-backed gap with unverified distribution."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined"]`; `@deep` requires `basis`.

## scores.playbook

- **What to answer**: Playbook learnability—can a newcomer obtain the prerequisites to apply the verified acquisition method in a similar scenario, and does it still work? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined", "not_applicable"]`. Deep `sub_items`: `basis`.
- **Inputs & rubric**: Read `playbook.*`, `team.*`, and `deps.*` via `get_site_dossier` (`detail: "findings"`).
  - `5` Directly learnable: clear core steps, broadly obtainable prerequisites, no major gate, no known adverse rule change since validation.
  - `4` Learnable with investment: transferable with named budget, skills, content capacity, or ramp time; same rule-stability check.
  - `3` Partially transferable: some steps usable, key parts require substitute resources or another wedge.
  - `2` Heavily reliant on special conditions: depends on rare status, relationships, timing, or legacy assets.
  - `1` Core prerequisites unobtainable.
  - `"not_applicable"`: genuinely no evaluable playbook exists (record with `status: "supported"`).
- **Required sources**: `our_data`.
- **Status**: See `Scorecard rules`: always include `value`, `claim_type: "estimated"`, and `derivation` (`1`–`5` and `"not_applicable"` use `supported`; `"undetermined"` uses `uncertain`).
- **Pitfalls**: Cite both the playbook's latest verification date (`playbook.verified_at`) and dependent platform rules (`deps.rule_changes`) in `basis`. **If dependent rules changed after validation with no newer proof it still works, do not assign 4 or 5.** If acquisition effectiveness is unverified, mechanics are unclear, or inputs are missing, score `"undetermined"` (`status: "uncertain"`), not `"not_applicable"`. Stopping acquisition today does not bar scoring a historical playbook; market room belongs in `scores.entry`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e6", "e16", "e25"]`, `value: 4`, `sub_items: [{ "id": "basis", "status": "found", "answer": "Template SEO verified working through 2026-10 (after Example Search Platform's 2026-07 templated-page rule update); replicable with 6-12 months content/link ramp.", "evidence": ["e6", "e16", "e25"] }]`, `derivation: "From playbook.search_read, playbook.verified_at, team.unfair_edge, and deps.rule_changes: verified after the 2026-07 rule shift and replicable with 6-12 months ramp, fitting tier 4."`, `statement: "scores.playbook = 4 for example.com: template SEO stays verified after Example Search Platform's 2026-07 rule update, needing 6-12 months ramp."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined", "not_applicable"]`; `@deep` requires `basis`.

## scores.build

- **What to answer**: Ease of building—can **one person with an AI coding assistant**, using obtainable tech, content, and data resources, deliver equivalent core value? (`@quick` and `@deep`; `full` uses `@deep`). `value`: `enum` `[1, 2, 3, 4, 5, "undetermined"]`. Deep `sub_items`: `basis`.
- **Inputs & rubric**: Read `build.*`, `product.*`, (`@deep`) `build_time.estimate`, and `hands_on.core_flow` when available via `get_site_dossier` (`detail: "findings"`).
  - `5` Assemblable with off-the-shelf tools and AI coding.
  - `4` Needs modest custom features or content work.
  - `3` Real technical or content hurdles (complex integrations, specialist content, data pipelines, accuracy review).
  - `2` Heavy engineering or content investment (even with full AI use, requires major engineering, data collection, original content, or equipment with no lightweight substitute).
  - `1` Essential resource unobtainable.
- **Required sources**: `our_data`.
- **Status**: See `Scorecard rules`: always include `value`, `claim_type: "estimated"`, and `derivation` (`1`–`5` use `supported`; `"undetermined"` uses `uncertain`).
- **Pitfalls**: Benchmark equivalent core value, quality, coverage, and reliability—not every feature of a mature company. AI does not replace factual accuracy, originality, licensing, and update verification. Rankings, backlinks, brand, and audiences built atop content are growth assets, not build barriers. Score `"undetermined"` if a decisive part is opaque. Use `hands_on.core_flow` results when present, citing only permanent dossier evidence IDs (`e<N>`).
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e1", "e3", "e6", "e34"]`, `value: 4`, `sub_items: [{ "id": "basis", "status": "found", "answer": "Standard web/PDF tools fit the core flow observed hands-on (e34); needs 2-3 weeks print QA and verifying 15-20 tax presets, no hard blockers.", "evidence": ["e1", "e6", "e34"] }]`, `derivation: "From product.core, build.scope, build.off_the_shelf, build.blockers, build_time.estimate, and hands_on.core_flow: off-the-shelf tools cover most code with modest QA and tax checks, fitting tier 4."`, `statement: "scores.build = 4 for example.com: off-the-shelf tools cover most code for one person with AI coding, leaving modest print QA and tax checks."`
- **Acceptance**: Shared/scorecard rules; `value` in `[1, 2, 3, 4, 5, "undetermined"]`; `@deep` requires `basis`.
