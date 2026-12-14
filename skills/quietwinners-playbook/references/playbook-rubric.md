# Playbook Distillation Rubric

Authoritative positioning, scoring, admission-tier, taxonomy, and writing rubric for `quietwinners-playbook`.

**Core positioning**: Private playbooks store **atomic, transferable, product-agnostic tactics** that guide a builder's decisions and execution on their own product. Never create standalone entries bound to one specific brand or product (such as a single-product `case_study` or single-product revenue/attribution `claim_check`). Fold source-product observations, revenue checks, and attribution caveats into the related tactic's `site_verifications`, `claims_checked`, and `reality_check.pitfalls_and_bias` as evidence boundaries.

## 1. Value Gate (Advisory for Private, Strict for Public)

- **Private `draft` (Tier 1 inbox)**: purely advisory — capture ideas, links, or quick notes with zero friction.
- **Private `active` (Tier 2 personal card)**: anti-hype advisor — flag fluff, missing baselines, single-product coupling, or survivorship bias and recommend generalizing, skipping, or `draft`, while respecting explicit user choice.
- **Public `active` (Tier 3 publication bar)**: hard gate — must pass all three baselines, at least one delta, and zero red flags.

### Three must-pass baselines & four-pick-one delta

- **Baseline 1 — Decision-changing value**: changes what a builder executes, skips, or stops early via concrete mechanics, constraints, or stop-loss rules.
- **Baseline 2 — Verifiable grounding**: rests on inspectable evidence (official docs, live pages, real metrics, or first-party test logs), or tags unverified claims honestly as `[Unverified]` / `[Inference]`.
- **Baseline 3 — Atomic & product-agnostic transferability**: one independent lever per entry; a reader who does not use or compete with the source product can run every step on their own product. Keep `title`, `summary`, `mechanism`, `execution`, and `first_test` generic; named brands appear only as cited examples, `site_verifications`, or caveats.
- **Four-pick-one delta** (>= 1 for `active`): (1) reframes an assumption or exposes a hidden failure condition; (2) transferable causal mechanism or observable signal; (3) costly pitfall, concrete kill criteria, or survival guardrail; (4) `L1`–`L3` data, site verification, or crash counter-example for an existing entry.

### Five red flags

Advise skipping (unless debunking a **reusable market- or platform-wide myth** as `claim_check`, or stashing as private `draft`): (1) generic listicle fluff without steps or stop-loss; (2) grand causal claims from one viral spike or revenue screenshot hiding starting assets/ad spend; (3) pure restatement adding zero new evidence or boundaries; (4) disguised vendor/agency/course pitch; (5) platform-TOS violations or obsolete exploits (record retired generic tactics only as `superseded` or a platform-wide `claim_check`). Never spin off a standalone `case_study` or product-specific `claim_check` to audit one brand's metrics or attribution — attach those findings to the related tactic's `pitfalls_and_bias` and `claims_checked`.

## 2. Multi-Tactic Splitting (Five Rules)

Extract the natural number of independent, reusable tactics a source supports (**1, 2, 5, or more**; never cap at 3 or pad duplicates):

1. **Product-agnostic generalization**: strip source-product specificity before shortlisting. Replace a brand's bespoke examples with the general selection rule; drop single-product audit candidates and merge their caveats into the related tactics.
2. **Independent reusability**: split A and B only if a team could adopt, test, or drop A independently of B (distinct steps, `first_test`, or phase/category). Keep coupled sub-steps inside one playbook's `execution.steps`.
3. **Evidence sufficiency**: do not spin off a standalone `active` playbook for a one-line mention — fold into the main playbook, save as `draft`, or skip.
4. **Merge first (`evolve`)**: check existing private playbooks (`get_my_playbooks` / `search_playbooks` with `include_private` `true`) for every candidate and route matches to `evolve` (`REINFORCE`, `REFINE`, `CONFLICT`, `SUPERSEDE`).
5. **Ranked shortlist**: for > 1 candidate, present a ranked shortlist (generic title, `entry_kind` default `tactic`, `primary_phase` + `categories`, `NEW` vs `evolve <id>`, Deep Distill / Quick Capture / Skip) and wait for picks.

## 3. Dual-Axis Controlled Taxonomy (6 Lifecycle Phases x 18 Categories)

Use exact ASCII identifiers in schema fields.

### Axis 1: Product lifecycle phase (`primary_phase` + 0–1 `secondary_phases`)

Choose one `primary_phase` (`null` ok on private `draft`) plus 0–1 distinct `secondary_phases` when bridging two stages.

| Enum value | Display name | Scope |
|---|---|---|
| `idea_validation` | Idea & Validation | Opportunity discovery, demand/competitor validation, fake doors/presales, Go/No-Go calls. |
| `product_design` | Product & Design | Differentiation, offer framing, MVP scoping, UX friction removal, conversion copy/localization. |
| `build_ship` | Build & Launch | AI-assisted build workflows, lean launch infra, pre-launch SEO/speed/survival checks, launch pushes. |
| `acquisition` | Acquisition | Pulling visitors/leads (pSEO/free tools, content/social, creators/affiliates, paid ads, directories/OSS, GEO, outbound). |
| `activation_revenue` | Activation & Revenue | Visit-to-signup-to-first-value activation, landing/onboarding, free-to-paid conversion, pricing, paywalls. |
| `retention_growth` | Retention & Compounding | Repeat visits, lifecycle retention, save flows, product-led virality, analytics/experiments, survival guardrails. |

Tie-breaks: SEO calculator capturing signups -> `acquisition` + `["activation_revenue"]`; shareable watermark bringing visitors -> `retention_growth` + `["acquisition"]`; checkout annual toggle -> `activation_revenue` + `[]`.

### Axis 2: Eighteen controlled categories (1–2 for active/public; 0–2 for private draft)

| Typical phase | Enum value | Display name | Typical tactics |
|---|---|---|---|
| Idea & Validation | `idea_discovery` | Idea Discovery | Leaderboard mining, long-tail demand, community pain mining, niche gap analysis. |
| | `demand_validation` | Demand & Competitor Validation | Fake doors, presales, waitlists, customer interviews, rival wedge validation, Go/No-Go gates. |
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
| | `ops_compliance` | Survival Ops & Guardrails | High-impact survival guardrails for solo builders and small teams (boundaries below). |

### Strict boundaries for `ops_compliance`

- **Include**: payment/card-network input+output content moderation before accepting cards on generative/UGC apps; hard daily API budget circuit breakers, rate limits, and guest abuse bounds; chargeback ratio stop-losses, store/social ban triggers, and practical merchant/tax thresholds.
- **Exclude**: enterprise compliance bureaucracy (SOC2 for solo MVPs) or perfectionist legal lecturing over zero-enforcement edge cases.

### Auxiliary `applies_to` vocabularies

- `stages`: `exploring`, `pre_launch`, `launched`, `scaling` | `budget_tiers`: `bootstrapped`, `low`, `medium`, `high`
- `site_types`: `ai_tool`, `saas`, `tool_utility`, `dev_tool`, `consumer_app`, `content_community`, `media_news`, `media_streaming`, `directory`, `game`, `dtc_ecom`, `marketplace`, `affiliate_offer`, `digital_assets`, `lead_gen`, `edu_learning`, `fintech_crypto`
- `channels`: `seo`, `programmatic_seo`, `geo`, `content`, `newsletter`, `app_store_optimization`, `directories`, `app_marketplaces`, `free_tools`, `open_source`, `youtube`, `tiktok`, `instagram`, `x`, `linkedin`, `facebook`, `reddit`, `pinterest`, `threads`, `building_in_public`, `product_hunt`, `hacker_news`, `discord`, `slack_communities`, `forums`, `events`, `google_ads`, `meta_ads`, `tiktok_ads`, `youtube_ads`, `linkedin_ads`, `x_ads`, `apple_search_ads`, `cold_email`, `cold_dm`, `cold_calling`, `email_marketing`, `affiliate_program`, `influencers`, `partnerships`, `podcasts`, `press`, `referral_program`, `webinars`, `viral_sharing`
- `markets`: two-letter ISO codes (`US`, `GB`); `languages`: BCP 47 tags (`en`, `zh-Hans`, `es`).

## 4. Three-Tier Validation Gates

| Check | Tier 1: Private Draft (`private` + `draft`) | Tier 2: Private Active/Contested (`private` + `active`/`contested`) | Tier 3: Public Strict (`public`, default) |
|---|---|---|---|
| **Safety & types** | `SECRET_DETECTED` & `DANGLING_REFERENCE` errors; valid enums & http(s) URLs. | Same + `contested` needs `conflicts`, `superseded` needs `superseded`. | Same (strictest). |
| **Classification** | `primary_phase` (`null` ok) & `categories` (`[]` ok, max 2) optional. | Required: non-null `primary_phase` + 1–2 `categories`. | Required: non-null `primary_phase` + 1–2 `categories`. |
| **Entry kind & body** | Default `tactic`; >= 1 body item (`mechanism`, `notes`, `steps`, `claims_checked`, or `experiment`). | Default `tactic` (`mechanism`, `steps`, 3 `reality_check` lists, `experiment` + `kill_criteria`). Restrict `claim_check` to reusable market/platform myths (`claims_checked` with evidence). Avoid standalone `case_study` — fold site findings into a tactic. | Same full active completeness. |
| **`sources[]`** | Optional (`[]` ok). `first_party_internal`/`synthesis` auto-fill omitted metadata. | Empty `sources` -> `NO_SOURCES` warning. `first_party_internal`/`synthesis` auto-fill omitted defaults. | Mandatory >= 1 complete source; no auto-fill shortcuts. |
| **`[R#]` & `history`** | Zero dangling; no `ORPHAN_SOURCE`; `history` auto-fills `NEW`. | Zero dangling; `ORPHAN_SOURCE` warning; `history` auto-fills `NEW`. | Both dangling & orphan are errors; `history` >= 1 required. |

## 5. Evidence Levels (`L1`–`L5`) & Source Hygiene

Never inflate `evidence_level` beyond what backs the core conclusion. Missing named sites does **not** hard-block `active` (`site_verifications` is optional): `L1` docs and `L3` reproducible workflows qualify directly; `L4` concrete playbooks qualify for private `active` (tag unverified lifts `[Unverified]`); keep pure `L5` deduction in private `draft` until reinforced to `L3`.

| Level | Definition | Allowed `data_support.origin` | Typical `type` |
|---|---|---|---|
| `L1` | Official platform rules, specs, or policy docs | **`official_doc` (enforced)** | `official_policy` |
| `L2` | Controlled experiments or large-sample empirical studies | `controlled_test`, `observed_external` | `quantitative` |
| `L3` | First-party data, observed external telemetry, or reproducible workflows | **`first_party_internal` or `observed_external` (enforced)** | `quantitative`, `qualitative_only` |
| `L4` | Single-party author claims or practitioner methodology | `author_claim` | `quantitative`, `qualitative_only` |
| `L5` | Cross-source synthesis or reasoned deduction | `synthesis` | `qualitative_only` |

Source hygiene: unique `ref` (`R1`, `R2`); valid `http(s)` `url` or `null` + `locator`; `published_at` (`YYYY-MM-DD`, `YYYY-MM`, or `null` with `date_note`); `verified_at` (`YYYY-MM-DD`); `data_support.summary` >= 4 chars; verbatim `excerpt` (<= 400 chars) in the **source's exact original language**.

## 6. Five-Block Writing Standards & Minimal Valid `content` JSON

1. **`mechanism`** (2–4 statements): plain-language causal levers, not slogans.
2. **`execution`**: `inputs` (string[]), ordered `steps` (`{ title, detail }` — wrap raw HTML/code snippets in inline backticks, e.g. `` `<div data-widget></div>` ``), objective `checks` (`{ what, how_to_check[], pass_criteria[], on_fail?[] }`).
3. **`reality_check`** (all 3 required for active tactics): `cost_and_effort[]`, `prerequisites_and_tailwinds[]`, `pitfalls_and_bias[]` (include product-specific evidence boundaries from the source).
4. **`first_test`**: `experiment[]`, `pass_signal[]`, mandatory `kill_criteria[]` (time cap, spend cap, or metric floor).
5. **Provenance**: `sources[]`, optional `site_verifications[]` (`data_sources` in `live_traffic_lookup` | `graph_traffic` | `leaderboard` | `site_research` | `official_report` | `site_diffs` | `public_playbook_stats`; `alignment` in `supports` | `mixed` | `contradicts` | `insufficient_data`), `claims_checked[]` (**`evidence_summary` and `counter_evidence` must be `string[]`, never bare strings**), optional `detection`, `conflicts[]`, `superseded`, `related[]`, `history[]`.

```json
{
  "entry_kind": "tactic",
  "knowledge_status": "active",
  "evidence_level": "L4",
  "primary_phase": "acquisition",
  "secondary_phases": [],
  "categories": ["programmatic_seo"],
  "mechanism": ["Captures high-intent queries with an unauthenticated utility before signup [R1]."],
  "execution": {
    "inputs": ["10 long-tail queries [Inference]"],
    "steps": [{ "title": "Ship one calculator page", "detail": "Embed `<div data-calc></div>` without a login gate [R1]." }],
    "checks": [{ "what": "Works in incognito", "how_to_check": ["Open in private window"], "pass_criteria": ["Renders in < 15s"] }]
  },
  "reality_check": {
    "cost_and_effort": ["1-3 days to ship [Inference]."],
    "prerequisites_and_tailwinds": ["Needs domain crawlability; source had existing links [R1]."],
    "pitfalls_and_bias": ["Source traffic spike coincided with launch promo [R1] [Unverified]."]
  },
  "first_test": {
    "experiment": ["Ship 3 pages for 30 days [Inference]."],
    "pass_signal": ["CTA click rate >= 2% [Inference]."],
    "kill_criteria": ["Stop if CTA click rate < 0.5% after 30 days [Inference]."]
  },
  "sources": [{
    "ref": "R1", "title": "Practitioner guide", "author": "Author", "url": "https://example.com/post",
    "publisher": "Example Blog", "evidence_level": "L4", "published_at": "2026-10-01", "verified_at": "2026-12-01",
    "data_support": { "type": "qualitative_only", "origin": "author_claim", "summary": "Walkthrough without audited logs." },
    "caveats": ["Missing baseline denominator."], "source_skepticism": ["Author sells a related tool."],
    "excerpt": "Verbatim excerpt in original language."
  }],
  "claims_checked": [{
    "statement": "Interactive utilities outperform static guides.",
    "verdict": "insufficient_evidence",
    "evidence_summary": ["Author reported higher signups [R1]."],
    "counter_evidence": ["No split test or baseline provided [R1]."]
  }]
}
```

## 7. Inline Attribution & Source Skepticism Checklist

Use exact ASCII `[R1]` (or `[R1 02:08]`), `[Inference]`, and `[Unverified]` inline tags in every language (common localized variants are recognized as fallback; unrecognized tag forms emit `UNKNOWN_ATTRIBUTION_TAG` warnings). Keep inference-only <= **50%** (`HIGH_INFERENCE_RATIO`), zero dangling `[R#]` (`DANGLING_REFERENCE`), and zero secrets (`SECRET_DETECTED`).

Run this 6-point check on every external source and log findings in `sources[].source_skepticism`, `sources[].caveats`, `claims_checked`, and `reality_check.pitfalls_and_bias`:

1. **Survivorship & selection bias**: spotlighting one winner while hiding stalled clones or prior failures.
2. **Hidden tailwinds & starting base**: aged domain, existing audience, newsletter, agency book, paid budget, or prior brand.
3. **Attribution pollution & same-author consistency**: undisclosed paid ads, seeding, PR, or affiliates credited to "organic". Check other recent posts, interviews, videos, or changelogs by the same author or team to verify whether they credit different channels for the same growth window.
4. **Commercial conflict of interest**: author selling a SaaS tool, agency, course, newsletter slot, or affiliate offer.
5. **Cherry-picked metrics & missing denominators**: relative lifts or gross revenue screenshots without baseline volume, churn, refunds, or ad spend.
6. **Temporal decay & official-doc drift**: results predating platform updates or policy tightening. Open official documentation or policy URLs cited by the source — if an official link redirects to a renamed/merged page or its last-updated date is newer than the source post, flag the drift and base `execution.steps` on the current official doc.
