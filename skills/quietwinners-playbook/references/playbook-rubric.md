# Playbook Distillation Rubric

Authoritative scoring, admission-tier, taxonomy, and writing rubric for `quietwinners-playbook`. Apply it whenever distilling external sources, extracting teardown tactics, checking claims, or evolving playbooks.

## 1. Value Gate (Advisory for Private, Strict for Public)

- **Private `draft` (Tier 1 inbox)**: purely advisory — if the user wants to stash an idea, link, or quick lesson as a draft, capture it with zero friction.
- **Private `active` (Tier 2 personal card)**: acts as an **anti-hype advisor** — flag fluff, missing baselines, or survivorship bias and recommend skipping or saving as `draft`, while respecting the user's explicit choice.
- **Public `active` (Tier 3 publication bar)**: hard screening standard — must pass both baselines, at least one delta, and trigger zero red flags.

### Two must-pass baselines & four-pick-one delta

- **Baseline 1 — Decision-changing value**: changes what a builder executes, skips, or stops early via concrete mechanics, constraints, or stop-loss rules.
- **Baseline 2 — Verifiable grounding**: rests on inspectable evidence (official docs, live pages, real metrics, or first-party test logs), or tags unverified claims honestly as `[Unverified]` / `[Inference]` without hype.
- **Four-pick-one delta** (at least one for `active`): (1) reframes a common assumption or exposes a hidden failure condition; (2) transferable causal mechanism or observable signal; (3) costly pitfall, concrete kill criteria, or high-impact survival guardrail; (4) `L1`–`L3` data, site verification, or real crash counter-example for an existing entry.

### Five red flags

Advise skipping (unless debunking as `claim_check` or stashing as private `draft`): (1) generic listicle fluff without steps or stop-loss; (2) grand causal claims from one viral spike or revenue screenshot hiding starting assets/ad spend; (3) pure restatement adding zero new evidence or boundaries; (4) disguised vendor/agency/course pitch; (5) platform-TOS violations or obsolete exploits (record retired exploits only as `superseded` or `claim_check`).

## 2. Multi-Tactic Splitting (Four Rules)

Extract the natural number of independent tactics a source actually supports — **1, 2, 5, or more**. **Never apply an arbitrary cap (such as 3)** and never pad one tactic into duplicates.

1. **Independent reusability test**: split A and B into separate playbooks only if a team could adopt, test, or drop A independently of B (distinct steps, `first_test`, or phase/category). Keep tightly coupled sub-steps inside one playbook's `execution.steps`.
2. **Evidence sufficiency test**: do not spin off a standalone `active` playbook for a passing one-line mention. Keep thin items as bullets in the main playbook, save as `draft`, or skip.
3. **Merge before creating (`evolve` first)**: check existing private playbooks (`get_my_playbooks` / `search_playbooks` with `include_private` `true`) for every candidate. Route matches to `action` `evolve` (`REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`) instead of duplicating.
4. **Ranked shortlist before full extraction**: when > 1 candidate emerges, present a ranked shortlist first (title, `entry_kind`, `primary_phase` + `categories`, `NEW` vs `evolve <id>`, recommended mode: Deep Distill / Quick Capture / Skip) and wait for user selection.

## 3. Dual-Axis Controlled Taxonomy (6 Lifecycle Phases x 18 Categories)

Use exact ASCII identifiers in schema fields.

### Axis 1: Product lifecycle phase (`primary_phase` + 0–1 `secondary_phases`)

Choose **one** `primary_phase` to anchor primary shelf placement (optional `null` on private `draft` captures), plus **0–1** distinct `secondary_phases` when a tactic bridges two stages (never repeat `primary_phase`).

| Enum value | Display name | Scope and tie-break |
|---|---|---|
| `idea_validation` | Idea & Validation | Opportunity discovery, demand and competitor validation, pre-build fake doors/presales, Go/No-Go calls. |
| `product_design` | Product & Design | Differentiation, offer framing, MVP scoping, core UX friction reduction, high-conversion copy and localization. |
| `build_ship` | Build & Launch | AI-assisted build workflows, lean launch infrastructure, pre-launch SEO/performance/survival checks, initial launch pushes. |
| `acquisition` | Acquisition | Pulling new visitors or leads in (pSEO/free tools, content/social, creators/affiliates, paid ads, directories/OSS, GEO, outbound). |
| `activation_revenue` | Activation & Revenue | Visit-to-signup-to-first-value activation, landing/onboarding flows, free-to-paid conversion, pricing, packaging, and paywalls. |
| `retention_growth` | Retention & Compounding | Repeat visits, lifecycle retention, save flows, product-led virality, analytics/experiments, and long-term survival guardrails. |

Tie-breaks: free SEO calculator that captures signups -> `primary_phase` `acquisition`, `secondary_phases` `["activation_revenue"]`; shareable watermark bringing new visitors -> `primary_phase` `retention_growth`, `secondary_phases` `["acquisition"]`; checkout annual toggle -> `primary_phase` `activation_revenue`, `secondary_phases` `[]`.

### Axis 2: Eighteen controlled categories (`categories`, 1–2 items for active/public; 0–2 for private draft)

| Typical phase | Enum value | Display name | Typical tactics |
|---|---|---|---|
| Idea & Validation | `idea_discovery` | Idea Discovery | Leaderboard mining, long-tail demand discovery, community pain mining, niche gap analysis. |
| | `demand_validation` | Demand & Competitor Validation | Fake-door pages, presales, waitlists, customer interviews, rival wedge validation, Go/No-Go gates. |
| Product & Design | `positioning_mvp` | Positioning & MVP Scoping | Differentiation, offer packaging, cutting v1 to a 3–7 day minimal value loop. |
| | `ux_copywriting` | UX & Conversion Copy | Friction removal, hero/pricing/paywall copy, removing generic AI phrasing, localization. |
| Build & Launch | `engineering_launch` | AI Build & Launch Infra | Coding-agent workflows, lean cloud/payment stacks, pre-launch SEO/speed checks, launch-day execution. |
| Acquisition | `programmatic_seo` | Programmatic SEO & Free Tools | Long-tail template pages, comparison pages, free calculators/micro-tools, dataset hubs. |
| | `content_social` | Content & Social | Editorial SEO guides, X/Reddit/LinkedIn organic distribution, short-form video hooks, building in public. |
| | `creators_affiliates` | Creators, KOLs & Affiliates | Creator sponsorships, UGC seeding, newsletter sponsorships, recurring affiliate programs. |
| | `paid_acquisition` | Paid Ads & Funnels | Search/social ad funnels, creative testing loops, message-matched landing pages, spend stop-losses. |
| | `directories_ecosystems` | Directories & Ecosystems | Directories, app/browser/IDE stores, open-source distribution, plugin and MCP ecosystems. |
| | `geo_ai_search` | GEO & AI Search | Citation-ready docs, structured benchmarks, entity clarity, review footprints for AI answer engines. |
| | `outbound_partnerships` | Outbound & Partnerships | Cold email, targeted DM outreach, signal-based outbound, co-marketing swaps, bundle partnerships. |
| Activation & Revenue | `landing_onboarding` | Landing Pages & Onboarding | Above-the-fold clarity, no-signup first runs, interactive demos, template cloning, activation checklists. |
| | `pricing_paywalls` | Pricing & Paywalls | Tier packaging, freemium vs reverse trial, metered credits, aha-moment paywalls, annual anchoring. |
| Retention & Compounding | `lifecycle_retention` | Lifecycle & Retention Loops | Triggered lifecycle emails, return hooks, cancel pause/downgrade saves, dunning payment recovery. |
| | `product_led_virality` | Product-Led Virality | Powered-by badges, shareable outputs, collaborative invites, embeddable widgets, user galleries. |
| Cross-phase | `analytics_experiments` | Analytics & Experiments | Metric definitions, event instrumentation, attribution hygiene, small-traffic before/after tests. |
| | `ops_compliance` | Survival Ops & Guardrails | Strictly high-leverage survival guardrails for solo builders and small teams (see boundaries below). |

### Strict boundaries for `ops_compliance`

Keep `ops_compliance` lean, practical, and focused on high-impact survival risks where one miss causes severe cash loss, merchant blacklisting, or shutdown:

- **Include**:
  - **Payment and card-network moderation guardrails**: enforcing both user-input and model-output content moderation before accepting card payments on generative or UGC apps to prevent card-network brand fines and permanent merchant-list blacklisting.
  - **Runaway API and abuse caps**: hard daily budget circuit breakers, per-IP/account rate limits, and guest abuse bounds to stop scripted traffic from draining LLM, image, or video API budgets.
  - **Account and platform survival thresholds**: chargeback ratio monitoring and proactive refund stop-losses, app/browser store or social-account ban triggers, and practical baseline merchant/tax thresholds.
- **Exclude**:
  - Enterprise-only compliance bureaucracy (demanding expensive certifications such as SOC2 for solo MVPs) or perfectionist legal lecturing that tells small teams to abandon standard tools over zero-enforcement theoretical edge cases.

### Auxiliary `applies_to` vocabularies

- `stages`: `exploring`, `pre_launch`, `launched`, `scaling` | `budget_tiers`: `bootstrapped`, `low`, `medium`, `high`
- `site_types`: `ai_tool`, `saas`, `tool_utility`, `dev_tool`, `consumer_app`, `content_community`, `media_news`, `media_streaming`, `directory`, `game`, `dtc_ecom`, `marketplace`, `affiliate_offer`, `digital_assets`, `lead_gen`, `edu_learning`, `fintech_crypto`
- `channels`: `seo`, `programmatic_seo`, `geo`, `content`, `newsletter`, `app_store_optimization`, `directories`, `app_marketplaces`, `free_tools`, `open_source`, `youtube`, `tiktok`, `instagram`, `x`, `linkedin`, `facebook`, `reddit`, `pinterest`, `threads`, `building_in_public`, `product_hunt`, `hacker_news`, `discord`, `slack_communities`, `forums`, `events`, `google_ads`, `meta_ads`, `tiktok_ads`, `youtube_ads`, `linkedin_ads`, `x_ads`, `apple_search_ads`, `cold_email`, `cold_dm`, `cold_calling`, `email_marketing`, `affiliate_program`, `influencers`, `partnerships`, `podcasts`, `press`, `referral_program`, `webinars`, `viral_sharing`
- `markets`: two-letter ISO codes (`US`, `GB`); `languages`: BCP 47 tags (`en`, `zh-Hans`, `es`).

## 4. Three-Tier Validation Gates

`validatePlaybookContent` switches by `scope` (`"private"` vs default fail-closed `"public"`) and `knowledge_status`:

| Check | Tier 1: Private Draft (`private` + `draft`) | Tier 2: Private Active/Contested (`private` + `active`/`contested`) | Tier 3: Public Strict (`public`, default) |
|---|---|---|---|
| **Safety & types** | `SECRET_DETECTED` & `DANGLING_REFERENCE` hard errors; valid enums & http(s) URLs. | Same + `contested` needs `conflicts`, `superseded` needs `superseded`. | Same (strictest). |
| **Classification** | `primary_phase` (`null` ok) and `categories` (`[]` ok, max 2) optional. | Required: non-null `primary_phase` (1 of 6) + 1–2 `categories`. | Required: non-null `primary_phase` + 1–2 `categories`. |
| **Body & 5 blocks** | >= 1 body item (`mechanism`, `notes`, `steps`, `claims_checked`, or `experiment`). | Active completeness (`tactic`: `mechanism`, `steps`, 3 `reality_check` lists, `experiment` + `kill_criteria`; `case_study` & `claim_check` unchanged). | Same full active completeness. |
| **`sources[]`** | Optional (`[]` ok). `first_party_internal`/`synthesis` auto-fill omitted metadata. | Empty `sources` -> `NO_SOURCES` warning. `first_party_internal`/`synthesis` auto-fill `author`, `publisher`, `locator`, `date_note`, `verified_at`, and short `data_support.summary`. | Mandatory >= 1 complete source; full source hygiene, no auto-fill shortcuts. |
| **`[R#]` closure & `history`** | Zero dangling; no `ORPHAN_SOURCE`; `history` auto-fills `NEW`. | Zero dangling; `ORPHAN_SOURCE` warning; `history` auto-fills `NEW`. | Both dangling & orphan are errors; `history` >= 1 required. |

## 5. Evidence Levels (`L1`–`L5`) and No-Case Methodology Grading

Never inflate `evidence_level` beyond what backs the *core* conclusion.

| Level | Definition | Allowed `data_support.origin` | Typical `type` | Examples |
|---|---|---|---|---|
| `L1` | Official platform rules, specs, or policy docs | **`official_doc` (enforced)** | `official_policy` | Search spam policies, payment/card-network rules, app store guidelines, official API docs. |
| `L2` | Controlled experiments or large-sample empirical studies | `controlled_test`, `observed_external` | `quantitative` | Randomized A/B tests with sample sizes, audited large-cohort studies. |
| `L3` | First-party internal data or objective external observation | **`first_party_internal` or `observed_external` (enforced)** | `quantitative`, `qualitative_only` | User's own product test logs, Quiet Winners traffic/teardown observations, reproducible engineering workflows, live page diffs. |
| `L4` | Single-party author claims or practitioner methodology | `author_claim` | `quantitative`, `qualitative_only` | Founder threads, Reddit retrospectives, podcasts, solid operator playbooks without external proof. |
| `L5` | Cross-source synthesis or reasoned deduction | `synthesis` | `qualitative_only` | Hypotheses or abstract mental models without direct empirical verification. |

### Pure methodology without concrete case studies

Lack of named websites or public case studies does **not** hard-block `active` (`site_verifications` is optional). Grade honestly and gate on actionability, boundaries, and stop-loss:

- **Platform rules (`L1`) or deterministically reproducible engineering/guardrail workflows (`L3`)**: eligible directly for both private and public `active` without needing commercial case examples.
- **Concrete practitioner methodology (`L4`, `author_claim`, `qualitative_only`)**: clear steps, costs, pitfalls, and `first_test.kill_criteria`, with any unverified lift numbers tagged `[Unverified]`. Directly eligible for private `active`; for public `active`, add 1–2 corroborating public examples or official docs when externally observable, or publish honestly at `L4` for internal-funnel/design tactics without overclaiming proof.
- **Pure deduction or abstract frameworks (`L5`, `synthesis`)**: keep in private `draft` as an unverified hypothesis; do **not** promote to public `active` until first-party experiments or external evidence reinforce it to `L3` via `evolve` (`REINFORCE`).
- **Generic platitudes without steps or kill criteria**: skip (at most private `draft` if the user explicitly wants to keep a note); never publish.

### Source hygiene (strict for public and external sources)

- `ref`: unique `R1`, `R2`, ...; `title`, `author`, `publisher` non-empty (auto-filled for `first_party_internal`/`synthesis` in private scope).
- `url`: valid `http(s)` URL, or `null` with `locator` (never fabricate URLs).
- `published_at`: `YYYY-MM-DD`, `YYYY-MM`, or `null` (`date_note` required when `null` or month-only).
- `verified_at`: exact `YYYY-MM-DD` date; `data_support.summary` >= 4 chars.
- `excerpt` (<= 400 chars): verbatim in the **source's exact original language** — never translate.

## 6. Five-Block Writing Standards

1. **`mechanism`** (2–4 crisp causal statements): explain *why* it works in plain language, not slogans.
2. **`execution`** (`inputs`, `steps`, `checks`):
   - `inputs`: concrete assets, data, tools, or access needed before step 1.
   - `steps`: ordered `{ title, detail }` instructions specific enough to act on.
   - `checks`: objective `{ what, how_to_check[], pass_criteria[], on_fail?[] }` verifiable by humans or coding agents (e.g., "Open homepage in incognito -> core output renders in < 15s without an auth wall", not "reads well").
3. **`reality_check`** (all 3 required for active tactics):
   - `cost_and_effort`: real cash spend, calendar time to signal, and ongoing maintenance debt.
   - `prerequisites_and_tailwinds`: hard prerequisites AND unstated starting assets (aged domain, audience, brand trust, funding).
   - `pitfalls_and_bias`: failure modes, policy/payment hazards, attribution pollution, and author conflicts of interest.
4. **`first_test`** (`experiment`, `pass_signal`, `kill_criteria`):
   - `experiment`: smallest test runnable in days or weeks.
   - `pass_signal`: observable metric threshold justifying scale-up.
   - `kill_criteria` (**mandatory for active tactics**): explicit stop-loss bounds (time cap, spend cap, or metric floor).
5. **Provenance, verification, and evolution**:
   - `site_verifications`: `data_sources` in `live_traffic_lookup`, `graph_traffic`, `leaderboard`, `site_research`, `official_report`, `site_diffs`, `public_playbook_stats`; `alignment` in `supports`, `mixed`, `contradicts`, `insufficient_data`. State estimation variance rather than alleging fraud; present cohort `stats` strictly as observed correlation, never causal win rates.
   - `claims_checked`: `verdict` in `supported`, `partially_supported`, `contradicted`, `insufficient_evidence`.
   - `detection`: optional (`observability` `high` | `medium` | `low`, `observability_reason`, `signals`, `false_positives`, `false_negatives`); omit for internal funnel tactics.
   - `history`: chronological log (`at` `YYYY-MM-DD`, `action` in `NEW` | `REINFORCE` | `REFINE` | `CONFLICT` | `SUPERSEDE`, `summary`).

## 7. Inline Attribution & Source Skepticism Checklist

Attribute substantive claims with `[R1]` (or `[R1 02:08]`), `[Inference]`, or `[Unverified]` (localized Chinese equivalents are also accepted). Keep inference-only statements <= **50%** (`HIGH_INFERENCE_RATIO`), zero dangling `[R#]` citations (`DANGLING_REFERENCE`), and zero secrets (`SECRET_DETECTED`).

Run this 6-point skepticism check on every external post or case study and log findings in `sources[].source_skepticism`, `sources[].caveats`, and `reality_check.pitfalls_and_bias`:

1. **Survivorship & selection bias**: spotlighting one winner while hiding prior failures or stalled clones.
2. **Hidden tailwinds & starting base**: aged domain, existing audience, newsletter, agency book, paid budget, or prior brand.
3. **Attribution pollution**: undisclosed paid ads, influencer seeding, PR, affiliates, or launch spikes credited to "organic".
4. **Commercial conflict of interest**: author selling a SaaS tool, agency, course, newsletter slot, or affiliate offer.
5. **Cherry-picked metrics & missing denominators**: relative lifts ("+240%") or gross revenue screenshots without baseline volume, churn, refunds, or ad spend.
6. **Temporal decay & platform drift**: results predating search updates, reach throttling, policy tightening, or category saturation.
