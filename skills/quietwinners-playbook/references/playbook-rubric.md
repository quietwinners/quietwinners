# Playbook Distillation Rubric

Authoritative positioning, scoring, admission-tier, taxonomy, and editorial v2 writing rubric for `quietwinners-playbook`.

**Core positioning**: Private playbooks store **atomic, transferable, product-agnostic tactics** guiding a builder on their own product. Never create standalone brand-bound case studies or single-product `claim_check` entries; fold source-product metrics, verified telemetry, and attribution caveats into `proof`, `watch_outs`, and `sources[].note`.

## 1. Value Gate (Advisory for Private, Strict for Public)

- **Private `draft` (Tier 1)**: advisory — capture ideas/notes with zero friction.
- **Private `active` (Tier 2)**: anti-hype advisor — flag fluff, missing baselines, single-brand coupling, or survivorship bias and suggest generalizing, skipping, or `draft`, while respecting explicit user choice.
- **Public `active` (Tier 3)**: hard gate — must pass all 3 baselines, >= 1 delta, and 0 red flags.

### Three must-pass baselines & four-pick-one delta

- **Baseline 1 — Decision-changing value**: changes what a builder runs, skips, or stops early via concrete mechanics, constraints, or stop-loss rules.
- **Baseline 2 — Verifiable grounding**: backed by inspectable evidence (docs, live pages, metrics, first-party logs), or tags unverified claims as `[Unverified]` / `[Inference]`.
- **Baseline 3 — Atomic & product-agnostic**: one independent lever per entry usable on any reader's own product. Keep `title`, `summary`, `thesis`, `at_a_glance`, `why_it_works`, `how_to`, and `first_test` generic; brands appear only as cited `proof` rows or `watch_outs` caveats.
- **Four-pick-one delta** (>= 1 for `active`): (1) reframes an assumption or exposes a failure condition; (2) transferable causal mechanism or observable signal; (3) costly pitfall, concrete kill criteria, or survival guardrail; (4) `L1`–`L3` data, site verification (`proof`), or crash counter-example for an existing entry.

### Five red flags

Advise skipping (unless debunking a **reusable market- or platform-wide myth** as `claim_check`, or stashing as private `draft`): (1) generic listicle fluff without steps or stop-loss; (2) grand causal claims from one viral spike or revenue screenshot hiding starting assets/ad spend; (3) pure restatement adding zero new evidence or boundaries; (4) disguised vendor/agency/course pitch; (5) illegal/harmful schemes, high-enforcement ban traps (fraud, account-killing spam), or obsolete exploits that no longer work (record retired tactics only as `superseded` or a platform-wide `claim_check`). Widely practiced industry growth tactics near broad platform wording do **not** trigger red flag 5. Never spin off a standalone brand case study or product-specific `claim_check` to audit one brand's metrics or attribution — attach those findings to `proof`, `watch_outs`, and `sources[].note`.

### Pragmatic risk calibration (solo builders & small teams)

Solo builders and small teams have scarce attention — demand validation and distribution ROI outrank boilerplate TOS audits. Apply enforcement-weighted risk triage across **all** phases and categories (not only `ops_compliance`):

- **Escalate high-enforcement, irreversible hazards**: illegal acts/fraud, card-network or payment fines/bans (missing input+output moderation on generative/UGC apps, chargebacks), permanent store removals, and uncapped API bills.
- **Do not over-police widely practiced tactics**: judge common growth tactics near broad platform wording on mechanism, unit economics, and cheapest test. Note practical enforcement friction in 1 line under `watch_outs` — never as a legal lecture, title disclaimer, or policy homework.

| Situation | Avoid (over-policing) | Prefer (pragmatic handling) |
|---|---|---|
| **Paid creator pushes / launch bursts** | Hunting authenticity/TOS pages, chasing 403/CAPTCHA via browser/archives, putting compliance labels in playbook titles, telling builders to read full policies first, or killing on one throttled account. | Focus on CPM/CAC vs. ads, attribution gaps, and a small-batch ROI test; add 1 `watch_outs` item on throttling friction (stagger timing/copy). |
| **Comment-keyword auto-DM** | Blocking/downgrading with "verify every platform's auto-DM policy first." | Focus on product gaps that break execution (e.g., no native DMs -> pinned comment/bio link) and conversion rate. |
| **Cold email / cold DM** | Turning B2B outreach into a legal checklist or rejecting under red flag 5 over unsolicited-DM wording. | Focus on targeting signals, reply rate, and test caps; add 1 guardrail against irreversible loss (secondary sending domain). |
| **Early MVP & standard tools** | Lecturing solo MVPs on SOC2, heavy legal review, or zero-enforcement clauses on standard tools. | Prioritize validation speed; escalate only high-enforcement survival hazards (payment moderation fines, chargebacks, API caps). |
| **Research & stop-loss drift** | Searching uncited Help Center TOS pages, mixing boilerplate TOS into credibility checks, or writing defensive stop-losses ("stop if policy unclear"). | Reserve `L1` lookups for official features/specs or existential ban/fine traps; keep credibility checks on data/attribution and `kill_criteria` on ROI or irreversible loss. |

## 2. Multi-Tactic Splitting (Five Rules)

Extract every independent, reusable tactic a source supports (**1, 2, 5, or more**; never cap at 3 or pad duplicates):

1. **Product-agnostic generalization**: strip brand specifics before shortlisting; replace bespoke examples with the general rule and merge single-product audit caveats into related tactics.
2. **Independent reusability**: split A and B only if a team can adopt, test, or drop A independently (distinct steps, `first_test`, or phase/category); keep coupled sub-steps in one `how_to.steps`.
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
| **Kind & body** | Default `tactic`; >= 1 body item (`thesis`/`why_it_works`/`watch_outs`/`notes`/`how_to.steps`/`first_test.experiment`/`claim_verdict`). | `tactic`: `thesis`, `at_a_glance` (4 fields), `why_it_works`, `watch_outs`, `first_test` (`experiment` + `kill_criteria`; `pass_signal` recommended), `how_to.steps`. `claim_check`: `thesis`, `claim_verdict` (`why_it_works` recommended). | Same full active completeness. |
| **`sources[]`** | Optional (`[]` ok). `first_party_internal`/`synthesis` auto-fill defaults. | Empty -> `NO_SOURCES` warning. Same auto-fill. | >= 1 complete source; no auto-fill. |
| **`[R#]` & `history`** | Zero dangling; no `ORPHAN_SOURCE`; `history` auto-fills `NEW`. | Zero dangling; `ORPHAN_SOURCE` warning; auto-fill `NEW`. | Dangling & orphan both errors; `history` >= 1. |

## 5. Evidence Levels (`L1`–`L5`) & Source Hygiene

Never inflate `evidence_level` beyond what backs the core conclusion. Missing named sites does **not** block `active` (`proof` is optional): `L1` docs and `L3` workflows qualify directly; `L4` concrete playbooks qualify for private `active` (tag unverified lifts `[Unverified]`); keep pure `L5` deduction in private `draft` until reinforced to `L3`.

| Level | Definition | Allowed `sources[].origin` |
|---|---|---|
| `L1` | Official platform rules, specs, or docs | **`official_doc` (enforced)** |
| `L2` | Controlled tests or large empirical studies | `controlled_test`, `observed_external` |
| `L3` | First-party data, external telemetry, or reproducible workflows | **`first_party_internal` or `observed_external` (enforced)** |
| `L4` | Single-party author claims or practitioner playbooks | `author_claim` |
| `L5` | Cross-source synthesis or deduction | `synthesis` |

Source hygiene: unique `ref` (`R1`, `R2`); valid `http(s)` `url` or `null` + `locator`; top-level `origin`; `published_at` (`YYYY-MM-DD`, `YYYY-MM`, or `null` + `date_note`); `verified_at` (`YYYY-MM-DD`); optional verbatim `excerpt` (<= 400 chars) in original language; optional 1-line `note` for skepticism/caveats.

## 6. Editorial v2 Writing Standards & Minimal Valid `content` JSON

Write as a sharp, candid founder briefing a peer — never a compliance report or AI template filled with repetitive subheadings:

1. **`thesis`** (1–2 candid sentences): state both **why the lever works** and **the real catch**, with zero slogan fluff.
2. **`at_a_glance`** (4 ultra-short scannable cells, ~3–8 words each): `cost`, `time_to_signal`, `best_for`, `skip_if`. Founders use this in 10 seconds to decide whether to keep reading.
3. **`why_it_works`** (1–3 flowing paragraphs): explain the causal mechanism in natural prose, not fragmented bullets. For `entry_kind` `claim_check`, pair with `claim_verdict` (`statement`, `verdict`, `reasoning`).
4. **`proof`** (optional real-world evidence rows): `{ subject, outcome: "positive" | "mixed" | "cautionary", metric?, takeaway, host?, verified_at?, data_sources? }`. Include counter-examples or crashes when known so readers see both upside and failure modes.
5. **`watch_outs`** (2–4 de-duplicated `{ title, detail }` traps): rendered **before** execution steps to save founders time. Merge cost surprises, hidden tailwinds, attribution bias, and pragmatic enforcement friction here without repeating yourself.
6. **`first_test`** (3 crisp single strings, never arrays): `experiment` (cheapest honest test), `pass_signal`, and mandatory `kill_criteria` (time cap, spend cap, or metric floor).
7. **`how_to`**: optional 1-line `prerequisites`, ordered `steps` (`{ title, detail }` — wrap raw HTML/code snippets in inline backticks, e.g. `` `<div data-widget></div>` ``), **concrete tear-out `examples`** (`{ kind: "compare", label, bad, good, why? }` or `{ kind: "snippet", label, text, style?: "prose" | "code" }` — include at least one whenever copy, outreach, code, or page structure matters!), and optional collapsible `checks` (`{ what, verify }`).
8. **Provenance & lifecycle**: slimmed `sources[]`, optional `my_runs[]` (`{ date, project?, outcome, summary }`) for private first-party tests, `conflicts[]`, `superseded`, `related[]`, `history[]`, `notes`.

```json
{
  "entry_kind": "tactic", "knowledge_status": "active", "evidence_level": "L4",
  "primary_phase": "acquisition", "secondary_phases": [], "categories": ["programmatic_seo"],
  "thesis": "Ship unauthenticated single-purpose micro-tools targeting exact search queries so visitors experience value before signup; thin clones without real presets fail to rank.",
  "at_a_glance": {
    "cost": "1-3 days build, $0 infra",
    "time_to_signal": "2-4 weeks",
    "best_for": "Browser-local utilities with clear long-tail queries",
    "skip_if": "Every route requires manual copywriting or heavy server compute"
  },
  "why_it_works": [
    "Searchers typing exact utility queries have immediate task intent and bounce from generic homepages. Putting a working interactive calculator directly on the landing URL turns search traffic into completed first runs without login friction."
  ],
  "proof": [
    {
      "subject": "example-calc.com",
      "host": "example-calc.com",
      "outcome": "positive",
      "metric": "+34% organic signups",
      "takeaway": "Standalone browser calculator pages drove higher reported signup intent than static blog guides [R1] [Unverified]."
    }
  ],
  "watch_outs": [
    {
      "title": "Source traffic coincided with launch promotion",
      "detail": "The original write-up had existing backlinks and a launch spike, so expect slower week-one indexing on a fresh domain [R1] [Unverified]."
    },
    {
      "title": "Thin template swaps trigger index bloat",
      "detail": "Only build routes where the input fields, defaults, or output logic genuinely differ."
    }
  ],
  "first_test": {
    "experiment": "Ship 3 dedicated micro-tool routes for 30 days with a single contextual CTA below the result.",
    "pass_signal": "At least 2% of tool completions click the product CTA [Inference].",
    "kill_criteria": "Stop expanding templates if CTA click rate stays below 0.5% after 30 days or fewer than 2 of 3 pages index [Inference]."
  },
  "how_to": {
    "prerequisites": "10 long-tail utility queries with clear inputs and client-side execution.",
    "steps": [
      { "title": "Ship one focused tool per query", "detail": "Embed `<div data-calc></div>` above the fold with working defaults and zero login wall." },
      { "title": "Place the product CTA on the result state", "detail": "Offer one next step directly beneath the computed output rather than interrupting before first use." }
    ],
    "examples": [
      {
        "kind": "compare",
        "label": "Landing page headline",
        "bad": "Free Online Calculator Suite for Modern Teams",
        "good": "Calculate SaaS Churn Impact in 10 Seconds (No Signup)",
        "why": "Mirrors the exact task query and removes the login objection immediately."
      }
    ],
    "checks": [
      { "what": "Zero-auth incognito run", "verify": "Open in a private window and confirm the tool completes an input in under 15 seconds." }
    ]
  },
  "sources": [{
    "ref": "R1", "title": "Practitioner guide", "author": "Author", "url": "https://example.com/post",
    "publisher": "Example Blog", "evidence_level": "L4", "origin": "author_claim",
    "published_at": "2026-10-01", "verified_at": "2026-12-01",
    "excerpt": "Verbatim excerpt in original language.",
    "note": "Author sells a related tool; no audited baseline denominator provided."
  }]
}
```

## 7. Inline Attribution & Source Skepticism Checklist

Use exact ASCII `[R1]` (or `[R1 02:08]`), `[Inference]`, and `[Unverified]` inline tags in every language (localized fallbacks recognized; unrecognized variants emit `UNKNOWN_ATTRIBUTION_TAG`). Keep inference-only <= **50%** (`HIGH_INFERENCE_RATIO`), zero dangling `[R#]` (`DANGLING_REFERENCE`), and zero secrets (`SECRET_DETECTED`).

**Cite sparingly, never every sentence**: anchor each source in `sources[]` with `[R#]` only on specific metrics, `proof` takeaways, non-obvious caveats in `watch_outs`, `claim_verdict` reasoning, or `conflicts` — omit repetitive `[R#]` tags on general mechanism prose and execution steps. Keeping sparse `[R#]` anchors preserves provenance as a playbook evolves over time (readers see inline citation numbers once a playbook exceeds 10 sources; cards with 10 or fewer sources display a clean bottom reference list).

Run this 6-point check on every external source and log findings in `watch_outs`, `proof`, and `sources[].note`:

1. **Survivorship & selection bias**: spotlighting one winner while hiding stalled clones or prior failures.
2. **Hidden tailwinds & starting base**: aged domain, existing audience, newsletter, agency book, paid budget, or prior brand.
3. **Attribution pollution & same-author consistency**: undisclosed paid ads, seeding, PR, or affiliates credited to "organic". Check other recent posts, interviews, videos, or changelogs by the same author or team to verify whether they credit different channels for the same growth window.
4. **Commercial conflict of interest**: author selling a SaaS tool, agency, course, newsletter slot, or affiliate offer.
5. **Cherry-picked metrics & missing denominators**: relative lifts or gross revenue screenshots without baseline volume, churn, refunds, or ad spend.
6. **Temporal decay & official-doc drift**: results predating major algorithm/feature changes. Open an official product or spec URL when the source directly cites it or the tactic hinges on that spec (or a high-enforcement survival rule) — if it redirects or was updated after `published_at`, flag the drift in `watch_outs` and `sources[].note` and anchor `how_to.steps` to the current spec. Do **not** search uncited Help Center TOS pages for widely practiced growth tactics, and skip pages blocked by 403 or bot challenges instead of chasing browser/archive workarounds.
