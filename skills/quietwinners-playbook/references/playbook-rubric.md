# Playbook Distillation Rubric

Authoritative positioning, scoring, admission-tier, taxonomy, and writing rubric for `quietwinners-playbook`.

**Core positioning**: Private playbooks store **atomic, transferable, product-agnostic tactics** guiding a builder on their own product. Never create standalone brand-bound `case_study` or single-product `claim_check` entries; fold source-product metrics and attribution caveats into `site_verifications`, `claims_checked`, and `reality_check.pitfalls_and_bias`.

## 1. Value Gate (Advisory for Private, Strict for Public)

- **Private `draft` (Tier 1)**: advisory — capture ideas/notes with zero friction.
- **Private `active` (Tier 2)**: anti-hype advisor — flag fluff, missing baselines, single-brand coupling, or survivorship bias and suggest generalizing, skipping, or `draft`, while respecting explicit user choice.
- **Public `active` (Tier 3)**: hard gate — must pass all 3 baselines, >= 1 delta, and 0 red flags.

### Three must-pass baselines & four-pick-one delta

- **Baseline 1 — Decision-changing value**: changes what a builder runs, skips, or stops early via concrete mechanics, constraints, or stop-loss rules.
- **Baseline 2 — Verifiable grounding**: backed by inspectable evidence (docs, live pages, metrics, first-party logs), or tags unverified claims as `[Unverified]` / `[Inference]`.
- **Baseline 3 — Atomic & product-agnostic**: one independent lever per entry usable on any reader's own product. Keep `title`, `summary`, `mechanism`, `execution`, and `first_test` generic; brands appear only as cited examples, `site_verifications`, or caveats.
- **Four-pick-one delta** (>= 1 for `active`): (1) reframes an assumption or exposes a failure condition; (2) transferable causal mechanism or observable signal; (3) costly pitfall, concrete kill criteria, or survival guardrail; (4) `L1`–`L3` data, site verification, or crash counter-example for an existing entry.

### Five red flags

Advise skipping (unless debunking a **reusable market- or platform-wide myth** as `claim_check`, or stashing as private `draft`): (1) generic listicle fluff without steps or stop-loss; (2) grand causal claims from one viral spike or revenue screenshot hiding starting assets/ad spend; (3) pure restatement adding zero new evidence or boundaries; (4) disguised vendor/agency/course pitch; (5) illegal/harmful schemes, high-enforcement ban traps (fraud, account-killing spam), or obsolete exploits that no longer work (record retired tactics only as `superseded` or a platform-wide `claim_check`). Widely practiced industry growth tactics near broad platform wording do **not** trigger red flag 5. Never spin off a standalone `case_study` or product-specific `claim_check` to audit one brand's metrics or attribution — attach those findings to `pitfalls_and_bias` and `claims_checked`.

### Pragmatic risk calibration (solo builders & small teams)

Solo builders and small teams have scarce attention — demand validation and distribution ROI outrank boilerplate TOS audits. Apply enforcement-weighted risk triage across **all** phases and categories (not only `ops_compliance`):

- **Escalate high-enforcement, irreversible hazards**: illegal acts/fraud, card-network or payment fines/bans (missing input+output moderation on generative/UGC apps, chargebacks), permanent store removals, and uncapped API bills.
- **Do not over-police widely practiced tactics**: judge common growth tactics near broad platform wording on mechanism, unit economics, and cheapest test. Note practical enforcement friction in 1 line under `pitfalls_and_bias` — never as a legal lecture, title disclaimer, or policy homework.

| Situation | Avoid (over-policing) | Prefer (pragmatic handling) |
|---|---|---|
| **Paid creator pushes / launch bursts** | Hunting authenticity/TOS pages, chasing 403/CAPTCHA via browser/archives, putting compliance labels in playbook titles, telling builders to read full policies first, or killing on one throttled account. | Focus on CPM/CAC vs. ads, attribution gaps, and a small-batch ROI test; add 1 `pitfalls_and_bias` line on throttling friction (stagger timing/copy). |
| **Comment-keyword auto-DM** | Blocking/downgrading with "verify every platform's auto-DM policy first." | Focus on product gaps that break execution (e.g., no native DMs -> pinned comment/bio link) and conversion rate. |
| **Cold email / cold DM** | Turning B2B outreach into a legal checklist or rejecting under red flag 5 over unsolicited-DM wording. | Focus on targeting signals, reply rate, and test caps; add 1 guardrail against irreversible loss (secondary sending domain). |
| **Early MVP & standard tools** | Lecturing solo MVPs on SOC2, heavy legal review, or zero-enforcement clauses on standard tools. | Prioritize validation speed; escalate only high-enforcement survival hazards (payment moderation fines, chargebacks, API caps). |
| **Research & stop-loss drift** | Searching uncited Help Center TOS pages, mixing boilerplate TOS into credibility checks, or writing defensive stop-losses ("stop if policy unclear"). | Reserve `L1` lookups for official features/specs or existential ban/fine traps; keep credibility checks on data/attribution and `kill_criteria` on ROI or irreversible loss. |

## 2. Multi-Tactic Splitting (Five Rules)

Extract every independent, reusable tactic a source supports (**1, 2, 5, or more**; never cap at 3 or pad duplicates):

1. **Product-agnostic generalization**: strip brand specifics before shortlisting; replace bespoke examples with the general rule and merge single-product audit caveats into related tactics.
2. **Independent reusability**: split A and B only if a team can adopt, test, or drop A independently (distinct steps, `first_test`, or phase/category); keep coupled sub-steps in one `execution.steps`.
3. **Evidence sufficiency**: never spin off an `active` playbook from a one-line mention — fold in, save as `draft`, or skip.
4. **Merge first (`evolve`)**: check existing playbooks (`get_my_playbooks` / `search_playbooks` with `include_private` `true`) per candidate and route matches to `evolve` (`REINFORCE`, `REFINE`, `CONFLICT`, `SUPERSEDE`).
5. **Ranked shortlist**: for > 1 candidate, show a ranked shortlist (generic title, `entry_kind` default `tactic`, `primary_phase` + `categories`, `NEW` vs `evolve <id>`, Deep Distill / Quick Capture / Skip) and wait for picks.

## 3. Dual-Axis Controlled Taxonomy (6 Lifecycle Phases x 18 Categories)

Use exact ASCII identifiers in schema fields.

### Axis 1: Product lifecycle phase (`primary_phase` + 0–1 `secondary_phases`)

Choose one `primary_phase` (`null` ok on private `draft`) plus 0–1 distinct `secondary_phases` when bridging two stages.

| Enum (Display name) | Scope |
|---|---|
| `idea_validation` (Idea & Validation) | Opportunity discovery, demand/competitor validation, fake doors/presales, Go/No-Go calls. |
| `product_design` (Product & Design) | Differentiation, offer framing, MVP scoping, UX friction removal, conversion copy/localization. |
| `build_ship` (Build & Launch) | AI-assisted build workflows, lean launch infra, pre-launch SEO/speed/survival checks, launch pushes. |
| `acquisition` (Acquisition) | Pulling visitors/leads (pSEO/free tools, content/social, creators/affiliates, paid ads, directories/OSS, GEO, outbound). |
| `activation_revenue` (Activation & Revenue) | Visit-to-signup-to-first-value activation, landing/onboarding, free-to-paid conversion, pricing, paywalls. |
| `retention_growth` (Retention & Compounding) | Repeat visits, lifecycle retention, save flows, product-led virality, analytics/experiments, survival guardrails. |

Tie-breaks: SEO calculator capturing signups -> `acquisition` + `["activation_revenue"]`; shareable watermark bringing visitors -> `retention_growth` + `["acquisition"]`; checkout annual toggle -> `activation_revenue` + `[]`.

### Axis 2: Eighteen controlled categories (1–2 for active/public; 0–2 for private draft)

| Phase | Enum (Display name) | Typical tactics |
|---|---|---|
| Idea | `idea_discovery` (Idea Discovery) | Leaderboard mining, long-tail demand, community pain mining, niche gap analysis. |
| | `demand_validation` (Demand & Competitor Validation) | Fake doors, presales, waitlists, customer interviews, rival wedge validation, Go/No-Go gates. |
| Design | `positioning_mvp` (Positioning & MVP Scoping) | Differentiation, offer packaging, cutting v1 to a 3–7 day minimal value loop. |
| | `ux_copywriting` (UX & Conversion Copy) | Friction removal, hero/pricing/paywall copy, removing generic AI phrasing, localization. |
| Build | `engineering_launch` (AI Build & Launch Infra) | Coding-agent workflows, lean cloud/payment stacks, pre-launch SEO/speed checks, launch pushes. |
| Acquire | `programmatic_seo` (Programmatic SEO & Free Tools) | Long-tail template/comparison pages, free calculators/micro-tools, dataset hubs. |
| | `content_social` (Content & Social) | Editorial SEO guides, X/Reddit/LinkedIn organic distribution, short-form hooks, building in public. |
| | `creators_affiliates` (Creators, KOLs & Affiliates) | Creator sponsorships, UGC seeding, newsletter sponsorships, recurring affiliate programs. |
| | `paid_acquisition` (Paid Ads & Funnels) | Search/social ad funnels, creative testing loops, message-matched landing pages, spend stop-losses. |
| | `directories_ecosystems` (Directories & Ecosystems) | Directories, app/browser/IDE stores, open-source distribution, plugin/MCP ecosystems. |
| | `geo_ai_search` (GEO & AI Search) | Citation-ready docs, structured benchmarks, entity clarity, review footprints for AI answer engines. |
| | `outbound_partnerships` (Outbound & Partnerships) | Cold email, targeted DM outreach, signal-based outbound, co-marketing swaps, bundle partnerships. |
| Activate | `landing_onboarding` (Landing Pages & Onboarding) | Above-the-fold clarity, no-signup first runs, interactive demos, template cloning, activation checklists. |
| | `pricing_paywalls` (Pricing & Paywalls) | Tier packaging, freemium vs reverse trial, metered credits, aha-moment paywalls, annual anchoring. |
| Retain | `lifecycle_retention` (Lifecycle & Retention Loops) | Triggered lifecycle emails, return hooks, cancel pause/downgrade saves, dunning payment recovery. |
| | `product_led_virality` (Product-Led Virality) | Powered-by badges, shareable outputs, collaborative invites, embeddable widgets, user galleries. |
| Cross | `analytics_experiments` (Analytics & Experiments) | Metric definitions, event instrumentation, attribution hygiene, small-traffic before/after tests. |
| | `ops_compliance` (Survival Ops & Guardrails) | High-impact survival guardrails for solo builders and small teams (boundaries below). |

### Strict boundaries for `ops_compliance`

- **Include**: high-enforcement survival guardrails from §1 — generative/UGC input+output payment moderation, daily API spend caps/rate limits, chargeback stop-losses, store/account ban triggers, practical merchant/tax thresholds.
- **Exclude**: enterprise compliance bureaucracy (SOC2 for solo MVPs) or legal lecturing over low-enforcement edge cases.

### Auxiliary `applies_to` vocabularies

- `stages`: `exploring`, `pre_launch`, `launched`, `scaling` | `budget_tiers`: `bootstrapped`, `low`, `medium`, `high`
- `site_types`: `ai_tool`, `saas`, `tool_utility`, `dev_tool`, `consumer_app`, `content_community`, `media_news`, `media_streaming`, `directory`, `game`, `dtc_ecom`, `marketplace`, `affiliate_offer`, `digital_assets`, `lead_gen`, `edu_learning`, `fintech_crypto`
- `channels`: `seo`, `programmatic_seo`, `geo`, `content`, `newsletter`, `app_store_optimization`, `directories`, `app_marketplaces`, `free_tools`, `open_source`, `youtube`, `tiktok`, `instagram`, `x`, `linkedin`, `facebook`, `reddit`, `pinterest`, `threads`, `building_in_public`, `product_hunt`, `hacker_news`, `discord`, `slack_communities`, `forums`, `events`, `google_ads`, `meta_ads`, `tiktok_ads`, `youtube_ads`, `linkedin_ads`, `x_ads`, `apple_search_ads`, `cold_email`, `cold_dm`, `cold_calling`, `email_marketing`, `affiliate_program`, `influencers`, `partnerships`, `podcasts`, `press`, `referral_program`, `webinars`, `viral_sharing`
- `markets`: two-letter ISO codes (`US`, `GB`); `languages`: BCP 47 tags (`en`, `zh-Hans`, `es`).

## 4. Three-Tier Validation Gates

| Check | Tier 1: Private Draft | Tier 2: Private Active/Contested | Tier 3: Public Strict (default) |
|---|---|---|---|
| **Safety & types** | `SECRET_DETECTED` & `DANGLING_REFERENCE` errors; valid enums & http(s) URLs. | Same + `contested` -> `conflicts`, `superseded` -> `superseded`. | Same (strictest). |
| **Classification** | `primary_phase` (`null` ok) & `categories` (`[]` ok, max 2) optional. | Non-null `primary_phase` + 1–2 `categories`. | Non-null `primary_phase` + 1–2 `categories`. |
| **Kind & body** | Default `tactic`; >= 1 body item (`mechanism`/`notes`/`steps`/`claims_checked`/`experiment`). | `tactic`: `mechanism`, `steps`, 3 `reality_check` lists, `experiment` + `kill_criteria`. `claim_check`: market/platform myths (`claims_checked` + evidence). Avoid `case_study`. | Same full active completeness. |
| **`sources[]`** | Optional (`[]` ok). `first_party_internal`/`synthesis` auto-fill defaults. | Empty -> `NO_SOURCES` warning. Same auto-fill. | >= 1 complete source; no auto-fill. |
| **`[R#]` & `history`** | Zero dangling; no `ORPHAN_SOURCE`; `history` auto-fills `NEW`. | Zero dangling; `ORPHAN_SOURCE` warning; auto-fill `NEW`. | Dangling & orphan both errors; `history` >= 1. |

## 5. Evidence Levels (`L1`–`L5`) & Source Hygiene

Never inflate `evidence_level` beyond what backs the core conclusion. Missing named sites does **not** block `active` (`site_verifications` is optional): `L1` docs and `L3` workflows qualify directly; `L4` concrete playbooks qualify for private `active` (tag unverified lifts `[Unverified]`); keep pure `L5` deduction in private `draft` until reinforced to `L3`.

| Level | Definition | Allowed `data_support.origin` | Typical `type` |
|---|---|---|---|
| `L1` | Official platform rules, specs, or docs | **`official_doc` (enforced)** | `official_policy` |
| `L2` | Controlled tests or large empirical studies | `controlled_test`, `observed_external` | `quantitative` |
| `L3` | First-party data, external telemetry, or reproducible workflows | **`first_party_internal` or `observed_external` (enforced)** | `quantitative`, `qualitative_only` |
| `L4` | Single-party author claims or practitioner playbooks | `author_claim` | `quantitative`, `qualitative_only` |
| `L5` | Cross-source synthesis or deduction | `synthesis` | `qualitative_only` |

Source hygiene: unique `ref` (`R1`, `R2`); valid `http(s)` `url` or `null` + `locator`; `published_at` (`YYYY-MM-DD`, `YYYY-MM`, or `null` + `date_note`); `verified_at` (`YYYY-MM-DD`); `data_support.summary` >= 4 chars; verbatim `excerpt` (<= 400 chars) in original language.

## 6. Five-Block Writing Standards & Minimal Valid `content` JSON

1. **`mechanism`** (2–4 statements): plain-language causal levers, not slogans.
2. **`execution`**: `inputs` (string[]), ordered `steps` (`{ title, detail }` — wrap raw HTML/code snippets in inline backticks, e.g. `` `<div data-widget></div>` ``), objective `checks` (`{ what, how_to_check[], pass_criteria[], on_fail?[] }`).
3. **`reality_check`** (all 3 required for active tactics): `cost_and_effort[]`, `prerequisites_and_tailwinds[]`, `pitfalls_and_bias[]` (include product-specific evidence boundaries from the source).
4. **`first_test`**: `experiment[]`, `pass_signal[]`, mandatory `kill_criteria[]` (time cap, spend cap, or metric floor).
5. **Provenance**: `sources[]`, optional `site_verifications[]` (`data_sources` in `live_traffic_lookup` | `graph_traffic` | `leaderboard` | `site_research` | `official_report` | `site_diffs` | `public_playbook_stats`; `alignment` in `supports` | `mixed` | `contradicts` | `insufficient_data`), `claims_checked[]` (**`evidence_summary` and `counter_evidence` must be `string[]`, never bare strings**), optional `detection`, `conflicts[]`, `superseded`, `related[]`, `history[]`.

```json
{
  "entry_kind": "tactic", "knowledge_status": "active", "evidence_level": "L4",
  "primary_phase": "acquisition", "secondary_phases": [], "categories": ["programmatic_seo"],
  "mechanism": ["Captures high-intent queries with an unauthenticated utility before signup [R1]."],
  "execution": {
    "inputs": ["10 long-tail queries [Inference]"],
    "steps": [{ "title": "Ship one calculator page", "detail": "Embed `<div data-calc></div>` without login [R1]." }],
    "checks": [{ "what": "Works in incognito", "how_to_check": ["Open private window"], "pass_criteria": ["Renders < 15s"] }]
  },
  "reality_check": {
    "cost_and_effort": ["1-3 days to ship [Inference]."],
    "prerequisites_and_tailwinds": ["Domain crawlability; source had existing links [R1]."],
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
    "statement": "Interactive utilities outperform static guides.", "verdict": "insufficient_evidence",
    "evidence_summary": ["Author reported higher signups [R1]."],
    "counter_evidence": ["No split test or baseline provided [R1]."]
  }]
}
```

## 7. Inline Attribution & Source Skepticism Checklist

Use exact ASCII `[R1]` (or `[R1 02:08]`), `[Inference]`, and `[Unverified]` inline tags in every language (localized fallbacks recognized; unrecognized variants emit `UNKNOWN_ATTRIBUTION_TAG`). Keep inference-only <= **50%** (`HIGH_INFERENCE_RATIO`), zero dangling `[R#]` (`DANGLING_REFERENCE`), and zero secrets (`SECRET_DETECTED`).

Run this 6-point check on every external source and log findings in `sources[].source_skepticism`, `sources[].caveats`, `claims_checked`, and `reality_check.pitfalls_and_bias`:

1. **Survivorship & selection bias**: spotlighting one winner while hiding stalled clones or prior failures.
2. **Hidden tailwinds & starting base**: aged domain, existing audience, newsletter, agency book, paid budget, or prior brand.
3. **Attribution pollution & same-author consistency**: undisclosed paid ads, seeding, PR, or affiliates credited to "organic". Check other recent posts, interviews, videos, or changelogs by the same author or team to verify whether they credit different channels for the same growth window.
4. **Commercial conflict of interest**: author selling a SaaS tool, agency, course, newsletter slot, or affiliate offer.
5. **Cherry-picked metrics & missing denominators**: relative lifts or gross revenue screenshots without baseline volume, churn, refunds, or ad spend.
6. **Temporal decay & official-doc drift**: results predating major algorithm/feature changes. Open an official product or spec URL when the source directly cites it or the tactic hinges on that spec (or a high-enforcement survival rule) — if it redirects or was updated after `published_at`, flag the drift and anchor `execution.steps` to the current spec. Do **not** search uncited Help Center TOS pages for widely practiced growth tactics, and skip pages blocked by 403 or bot challenges instead of chasing browser/archive workarounds.
