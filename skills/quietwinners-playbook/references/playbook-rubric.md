# Playbook Distillation Rubric

Authoritative scoring, taxonomy, and writing rubric for `quietwinners-playbook`. Apply it whenever distilling external sources, extracting teardown tactics, checking claims, or evolving playbooks.

## 1. Value Gate

### Two must-pass baselines

A source must pass **both baselines** to merit an `active` `tactic` or `case_study`:

| # | Baseline | Pass bar | If it fails |
|---|---|---|---|
| 1 | **Decision-changing value** | Reading this entry would change what a builder actually executes, skips, or stops early — concrete mechanics, constraints, or stop-loss guardrails rather than generic advice. | Skip, or offer Quick Capture (`draft`) only if the user explicitly wants a personal bookmark. |
| 2 | **Verifiable grounding** | Core claims rest on inspectable evidence (primary docs, live pages, reproducible artifacts, real metrics, or first-party test logs), or are explicitly tagged `[Unverified]` / `[Inference]` without hype. | Skip, or save as a `claim_check` if a widely repeated myth is worth debunking. |

### Four-pick-one delta

To earn a new `active` playbook (or justify an evolution update), the source must also deliver **at least one** concrete increment:

1. **Reframes a common assumption**: Challenges default conventional wisdom or exposes a hidden condition where standard advice breaks down.
2. **Transferable mechanism or observable signal**: Explains a repeatable causal lever (why it moves metrics) or external signals that help a team spot the pattern on real sites.
3. **Expensive pitfall, stop-loss boundary, or policy guardrail**: Captures a costly failure mode, concrete time/budget kill criteria, or platform compliance limit that prevents wasted effort or account risk.
4. **Hard evidence or counter-example for an existing playbook**: Contributes `L1`–`L3` data, live site verification, or a real crash/failure case that reinforces, refines, contests, or supersedes an existing entry.

### Five red flags

Advise skipping (unless the user wants a `claim_check` to debunk a myth or a Quick Capture `draft`) when a source hits any of these:

1. **Vague fluff or generic listicles**: Platitudes ("stay consistent", "10 growth hacks") with no concrete mechanics, constraints, or verifiable evidence.
2. **Grand causal claims from tiny or unverified samples**: Extrapolating universal rules from a single viral break, revenue screenshot brag, or tiny sample while hiding starting assets, ad spend, or survivorship bias.
3. **Pure restatement with no new evidence**: Paraphrases an existing library entry without new steps, tighter boundaries, fresh data, or a counter-example — skip instead of logging an empty `REINFORCE`.
4. **Disguised vendor pitch**: Exists primarily to sell the author's tool, agency, newsletter, or course rather than document an independent, testable lever.
5. **Platform-TOS violation or obsolete exploit**: Relies on spam automation, fake reviews, cloaking, impersonation, or a patched loophole. Never codify TOS violations as actionable tactics; record retired exploits only as `superseded` or `claim_check`.

## 2. Multi-Tactic Splitting (Four Rules)

Extract the natural number of independent tactics a source actually supports — **1, 2, 5, or more**. **Never apply an arbitrary cap (such as 3)** and never pad one tactic into artificial duplicates.

1. **Independent reusability test**: split A and B into separate playbooks only if a team could adopt, test, or drop A independently of B (distinct steps, `first_test`, or AARRR goal/category). Keep tightly coupled sub-steps inside one playbook's `execution.steps`.
2. **Evidence sufficiency test**: do not spin off a standalone `active` playbook for a passing one-line mention. Thin items stay as bullets inside the main playbook, drop to Quick Capture (`draft`), or are skipped.
3. **Merge before creating (`evolve` first)**: check existing private playbooks (`get_my_playbooks` / `search_playbooks` with `include_private` `true`) for every candidate tactic. If a candidate reinforces, refines, contradicts, or supersedes an existing playbook, route it to `action` `evolve` (`REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`) instead of duplicating.
4. **Ranked shortlist before full extraction**: when > 1 candidate tactic emerges, present a ranked shortlist first (ordered by evidence strength, actionability, and novelty vs the library) showing title, `entry_kind`, `primary_goal` + `categories`, `NEW` vs `evolve <id>`, and recommended mode (**Deep Distill** / **Quick Capture** / **Skip**). Wait for user selection before building full 5-block entries.

## 3. Dual-Axis Controlled Taxonomy

Use exact ASCII identifiers in schema fields.

### Axis 1: AARRR funnel goal (`primary_goal` + 0–1 `secondary_goals`)

Choose **one** `primary_goal` to anchor shelf placement without cross-tab clutter, plus **0–1** distinct `secondary_goals` when the tactic genuinely bridges two stages (never repeat `primary_goal`).

| Enum value | Display name | Scope and tie-break |
|---|---|---|
| `acquisition` | Acquisition | Pulling new visitors or leads in (search, social, ads, creators, directories, outbound, AI search). |
| `activation` | Activation | Turning visits into signups and first core value (landing pages, try-before-signup, interactive demos, onboarding). |
| `retention` | Retention | Repeat visits, habit loops, churn prevention, save flows, and renewals. |
| `revenue` | Revenue | Free-to-paid conversion, ARPU, packaging, paywall triggers, usage tiers, and annual upgrades. |
| `referral` | Referral | Existing users or shareable outputs bringing new users (powered-by badges, public links, referral incentives). |

Tie-breaks: free SEO tool that captures trials -> `primary_goal` `acquisition`, `secondary_goals` `["activation"]`; shareable watermark bringing new visitors -> `primary_goal` `referral`, `secondary_goals` `["acquisition"]`; checkout annual toggle -> `primary_goal` `revenue`, `secondary_goals` `[]`.

### Axis 2: Eleven controlled tactical categories (`categories`, 1–2 items)

| Enum value | Display name | Typical tactics |
|---|---|---|
| `programmatic_seo` | Programmatic SEO & Free Tools | Long-tail template pages, comparison/alternative pages, free calculators/micro-tools, dataset hubs. |
| `content_social` | Content & Social | Editorial SEO guides, X/LinkedIn/Reddit organic posts, short-form video hooks, building in public. |
| `creators_affiliates` | Creators, KOLs & Affiliates | Creator sponsorships, UGC seeding, newsletter ads, micro-influencer campaigns, recurring affiliates. |
| `paid_acquisition` | Paid Ads & Funnels | Search/social/display ad funnels, creative iteration, retargeting, message-matched landing pages. |
| `directories_ecosystems` | Directories & Ecosystems | Directories, app/browser/IDE marketplaces, open-source distribution, plugin and integration listings. |
| `geo_ai_search` | GEO & AI Search | Citation-ready docs, structured benchmarks, entity clarity, review footprints for AI answer engines. |
| `outbound_partnerships` | Outbound & Partnerships | Cold email, targeted DM outreach, signal-based outbound, co-marketing swaps, bundle partnerships. |
| `landing_onboarding` | Landing Pages & Onboarding | Hero clarity, interactive tours, no-signup first runs, progressive profiling, activation checklists. |
| `pricing_paywalls` | Pricing & Paywalls | Tier packaging, freemium vs reverse trial, metered credits, aha-moment upgrade prompts, annual anchoring. |
| `lifecycle_retention` | Lifecycle & Retention Loops | Triggered email/in-app drips, digest hooks, win-back flows, pause/downgrade saves, dunning recovery. |
| `product_led_virality` | Product-Led Virality | Powered-by badges, shareable outputs, collaborative invites, embeddable widgets, user template galleries. |

### Auxiliary `applies_to` vocabularies (optional)

- `stages`: `exploring`, `pre_launch`, `launched`, `scaling`
- `budget_tiers`: `bootstrapped`, `low`, `medium`, `high`
- `site_types`: `ai_tool`, `saas`, `tool_utility`, `dev_tool`, `consumer_app`, `content_community`, `media_news`, `media_streaming`, `directory`, `game`, `dtc_ecom`, `marketplace`, `affiliate_offer`, `digital_assets`, `lead_gen`, `edu_learning`, `fintech_crypto`
- `channels`: `seo`, `programmatic_seo`, `geo`, `content`, `newsletter`, `app_store_optimization`, `directories`, `app_marketplaces`, `free_tools`, `open_source`, `youtube`, `tiktok`, `instagram`, `x`, `linkedin`, `facebook`, `reddit`, `pinterest`, `threads`, `building_in_public`, `product_hunt`, `hacker_news`, `discord`, `slack_communities`, `forums`, `events`, `google_ads`, `meta_ads`, `tiktok_ads`, `youtube_ads`, `linkedin_ads`, `x_ads`, `apple_search_ads`, `cold_email`, `cold_dm`, `cold_calling`, `email_marketing`, `affiliate_program`, `influencers`, `partnerships`, `podcasts`, `press`, `referral_program`, `webinars`, `viral_sharing`
- `markets`: two-letter ISO codes (`US`, `GB`, `DE`); `languages`: BCP 47 tags (`en`, `zh-Hans`, `es`).

## 4. Evidence Levels (`L1`–`L5`) and `data_support.origin` Matrix

Never inflate entry-level `evidence_level` beyond what backs the *core* conclusion.

| Level | Definition | Allowed `data_support.origin` | Typical `type` | Examples |
|---|---|---|---|---|
| `L1` | Official platform rules, specs, or policy docs | **`official_doc` (enforced)** | `official_policy` | Search spam policies, ad platform rules, app store guidelines, official API/pricing docs. |
| `L2` | Controlled experiments or large-sample empirical studies | `controlled_test`, `observed_external` | `quantitative` | Randomized A/B tests with sample sizes/confidence, audited large-cohort studies. |
| `L3` | First-party internal data or objective external observation | **`first_party_internal` or `observed_external` (enforced)** | `quantitative`, `qualitative_only` | User's own product test logs, Quiet Winners traffic lookups, verified `get_site_research` / `get_teardown_report` findings, live public page checks, archived page diffs. |
| `L4` | Single-party author claims or practitioner write-ups | `author_claim` | `quantitative`, `qualitative_only` | Founder X threads, Reddit retrospectives, podcasts, unverified conversion claims. |
| `L5` | Cross-source synthesis or reasoned deduction | `synthesis` | `qualitative_only` | Analyst hypotheses combining partial signals without direct verification. |

### Source hygiene hard gates (`content.sources[]`)

- `ref`: unique `R1`, `R2`, ...; `title`, `author`, `publisher` non-empty.
- `url`: valid `http(s)` URL, or `null` with mandatory `locator` (never fabricate URLs).
- `published_at`: `YYYY-MM-DD`, `YYYY-MM`, or `null` (mandatory `date_note` whenever `null` or month-only).
- `verified_at`: exact `YYYY-MM-DD` date verified; `data_support.summary` >= 4 chars.
- `excerpt` (<= 400 chars): verbatim in the **source's exact original language** — never translate.
- Populate `caveats` and `source_skepticism` with concrete limitations and bias notes.

## 5. Five-Block Writing Standards

### Completeness gates by `knowledge_status` and `entry_kind`

| Status + `entry_kind` | Required fields (beyond header, `sources`, `history`) |
|---|---|
| `draft` (any kind) | `primary_goal`, `categories`, >= 1 valid source, `[R#]` closure, `history`, valid vocab, zero secrets. |
| `active` / `contested` + `tactic` | `mechanism`, `execution.steps`, all 3 `reality_check` lists, `first_test.experiment`, `first_test.kill_criteria`. |
| `active` / `contested` + `case_study` | `mechanism`, `reality_check.prerequisites_and_tailwinds`, `reality_check.pitfalls_and_bias`. |
| `active` / `contested` + `claim_check` | `claims_checked` (>= 1 item with `statement`, `verdict`, and non-empty `evidence_summary` or `counter_evidence`). |
| `contested` (any) | `conflicts` (>= 1 entry: `side_a`, `side_b`, `open_question`). |
| `superseded` (any) | `superseded` (`at` `YYYY-MM-DD`, `reason`, optional `by` replacement ID). |

### Writing bar per block

1. **`mechanism`** (2–4 crisp causal statements): explain *why* it works in plain language, not slogans (e.g., "Comparison pages for `[tool A] vs [tool B]` intercept high-intent buyers at lower keyword difficulty than category head terms [R1]").
2. **`execution`** (`inputs`, `steps`, `checks`):
   - `inputs`: concrete assets, data, tools, or access needed before step 1.
   - `steps`: ordered `{ title, detail }` instructions specific enough to act on.
   - `checks`: objective `{ what, how_to_check[], pass_criteria[], on_fail?[] }` verifiable by humans or coding agents.
     - Weak: `{ what: "Strong page", how_to_check: ["Review copy"], pass_criteria: ["Reads well"] }`
     - Concrete: `{ what: "No-signup first run", how_to_check: ["Open homepage in incognito and submit one sample input"], pass_criteria: ["Core output renders in < 15s without an auth wall"], on_fail: ["Move signup behind export or second run"] }`
3. **`reality_check`** (3 mandatory parts for active tactics):
   - `cost_and_effort`: real cash spend, calendar time to signal, and ongoing maintenance debt.
   - `prerequisites_and_tailwinds`: hard prerequisites AND unstated starting assets (aged domain, existing following, brand trust, email list, funding).
   - `pitfalls_and_bias`: failure modes, policy hazards, attribution pollution (undisclosed ads/PR), and author conflicts of interest.
4. **`first_test`** (`experiment`, `pass_signal`, `kill_criteria`):
   - `experiment`: smallest test runnable in days/weeks, not quarters.
   - `pass_signal`: observable metric threshold justifying scale-up.
   - `kill_criteria` (**mandatory for active tactics**): explicit stop-loss bounds (time cap, spend cap, or metric floor); displayed directly while testing on a project.
5. **Provenance, verification, and evolution**:
   - `site_verifications`: `data_sources` in `live_traffic_lookup`, `graph_traffic`, `leaderboard`, `site_research`, `official_report`, `site_diffs`, `public_playbook_stats`; `alignment` in `supports`, `mixed`, `contradicts`, `insufficient_data`.
     - *Traffic/launch claims*: compare against `registered_on` and multi-month `months` curve; state estimation variance ("diverges materially from third-party estimates") instead of alleging fraud.
     - *Channel claims*: compare against verified channel/search/ad data; if absent, note honestly that channel mix is unverified.
     - *Universality*: compare against official playbook `stats` and `crash` counter-examples as cohort distribution only — never causal win rates.
     - *On-site funnel/policy*: check `site_diffs` and `L1` docs; keep private funnel rates `L4` and `[Unverified]`.
   - `claims_checked`: `verdict` in `supported`, `partially_supported`, `contradicted`, `insufficient_evidence`.
   - `detection`: optional (`observability` `high` | `medium` | `low`, `observability_reason`, `signals`, `false_positives`, `false_negatives`); include only when external signals exist, omit for internal funnel tactics.
   - `history`: chronological log (`at` `YYYY-MM-DD`, `action` in `NEW` | `REINFORCE` | `REFINE` | `CONFLICT` | `SUPERSEDE`, `summary`).

## 6. Inline Attribution Rules

Attribute substantive statements in `mechanism`, `execution.inputs`, `execution.steps[].detail`, `reality_check.*`, `first_test.*`, `claims_checked[].evidence_summary`/`counter_evidence`, and `conflicts[].side_a`/`side_b`:

- `[R1]` (or with locator like `[R1 02:08]`): directly supported by source `R1`.
- `[Inference]`: reasoned deduction or guardrail not explicitly stated in a source.
- `[Unverified]`: author claim (such as private conversion lift or net margin) not independently verifiable.

Hard invariants:

- **Zero dangling citations**: every `[R#]` in text must exist in `content.sources` (`DANGLING_REFERENCE`).
- **Zero orphan sources**: every source in `content.sources` must be cited inline at least once (`ORPHAN_SOURCE`).
- **Anti-inflation cap**: keep inference-only statements (`[Inference]` without `[R#]`) <= **50%** of attributed statements; exceeding 50% (when >= 3 statements) triggers `HIGH_INFERENCE_RATIO`.
- **Bilingual compatibility**: prose follows user language, `sources[].excerpt` stays in the source's exact original language, and the validator accepts both English `[Inference]` / `[Unverified]` and localized Chinese equivalents.
- **Zero secrets**: credentials, tokens, and private keys are rejected (`SECRET_DETECTED`).

## 7. Source Skepticism and Survivorship Bias Checklist

Run this 6-point check on every external post or case study and record findings in `sources[].source_skepticism`, `sources[].caveats`, and `reality_check.pitfalls_and_bias`:

1. **Survivorship & selection bias**: Does the author spotlight one winner while hiding prior failures or stalled clones?
2. **Hidden tailwinds & starting base**: Did the site launch on an aged domain, existing audience, newsletter, agency book, paid budget, or prior brand?
3. **Attribution pollution**: Could paid ads, influencer seeding, PR, affiliates, or launch spikes explain growth credited solely to "organic SEO" or "virality"?
4. **Commercial conflict of interest**: Does the author sell a SaaS tool, agency, course, newsletter slot, or affiliate offer tied to making this tactic look easy?
5. **Cherry-picked metrics & missing denominators**: Are relative lifts ("+240%") or gross revenue screenshots shown without baseline volume, timeframe, churn, refunds, or ad spend?
6. **Temporal decay & platform drift**: Did the result predate search updates, social reach throttling, policy tightening, or category saturation?
