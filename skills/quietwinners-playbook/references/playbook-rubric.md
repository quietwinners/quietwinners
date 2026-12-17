# Playbook Distillation Rubric

Authoritative positioning, scoring, admission-tier, tagging, conditions, and editorial v3 writing rubric for `quietwinners-playbook`.

**Core positioning**: Private playbooks store **atomic, transferable, product-agnostic tactics** guiding a builder on their own product. Never create standalone brand-bound case studies or single-product `claim_check` entries; fold source-product metrics, verified telemetry, and attribution caveats into `proof`, `watch_outs`, and `sources[].note`.

## 1. Value Gate (Advisory for Private, Strict for Public)

- **Private `draft` (Tier 1)**: advisory — capture ideas/notes with zero friction.
- **Private `active` (Tier 2)**: anti-hype advisor — flag fluff, missing baselines, single-brand coupling, or survivorship bias and suggest generalizing, skipping, or `draft`, while respecting explicit user choice.
- **Public `active` (Tier 3)**: hard gate — must pass all 3 baselines, >= 1 delta, and 0 red flags.

### Three must-pass baselines & four-pick-one delta

- **Baseline 1 - Decision-changing value**: changes what a builder runs, skips, or stops early via concrete mechanics, constraints, or stop-loss rules.
- **Baseline 2 - Verifiable grounding**: backed by inspectable evidence (docs, live pages, metrics, first-party logs), or tags unverified claims as `[Unverified]` / `[Inference]`.
- **Baseline 3 - Atomic & product-agnostic**: one independent lever per entry usable on any reader's own product. Keep `title`, `summary`, `thesis`, `at_a_glance`, `why_it_works`, `how_to`, and `first_test` generic; brands appear only as cited `proof` rows or `watch_outs` caveats.
- **Four-pick-one delta** (>= 1 for `active`): (1) reframes an assumption or exposes a failure condition; (2) transferable causal mechanism or observable signal; (3) costly pitfall, concrete kill criteria, or survival guardrail; (4) `L1`-`L3` data, site verification (`proof`), or crash counter-example for an existing entry.

### Five red flags

Advise skipping (unless debunking a **reusable market- or platform-wide myth** as `claim_check`, or stashing as private `draft`): (1) generic listicle fluff without steps or stop-loss; (2) grand causal claims from one viral spike or revenue screenshot hiding starting assets/ad spend; (3) pure restatement adding zero new evidence or boundaries; (4) disguised vendor/agency/course pitch; (5) illegal/harmful schemes, high-enforcement ban traps (fraud, account-killing spam), or obsolete exploits that no longer work (record retired tactics only as `superseded` or a platform-wide `claim_check`). Widely practiced industry growth tactics near broad platform wording do **not** trigger red flag 5. Never spin off a standalone brand case study or product-specific `claim_check` to audit one brand's metrics or attribution — attach those findings to `proof`, `watch_outs`, and `sources[].note`.

### Pragmatic risk calibration (solo builders & small teams)

Solo builders and small teams have scarce attention — demand validation and distribution ROI outrank boilerplate TOS audits. Apply enforcement-weighted risk triage across **all** tag groups (not only `ops`):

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
2. **Independent reusability**: split A and B only if a team can adopt, test, or drop A independently (distinct steps, `first_test`, or tag); keep coupled sub-steps in one `how_to.steps`.
3. **Evidence sufficiency**: never spin off an `active` playbook from a one-line mention — fold in, save as `draft`, or skip.
4. **Merge first (`evolve`)**: check existing playbooks (`get_my_playbooks` / `search_playbooks` with `include_private` `true`) per candidate and route matches to `evolve` (`REINFORCE`, `REFINE`, `CONFLICT`, `SUPERSEDE`).
5. **Ranked shortlist**: for > 1 candidate, show a ranked shortlist (generic title, `entry_kind` default `tactic`, proposed `tags`, `NEW` vs `evolve <id>`, Deep Distill / Quick Capture / Skip) and wait for picks.

## 3. Open-Set Catalog Tags & Four Execution Conditions

Use exact lowercase ASCII `snake_case` slugs in schema fields.

### Live tag catalog (`content.tags`: 1-3 ordered slugs; 0-3 on private drafts)

Do **not** memorize or guess official tag slugs. Call `search_playbooks` (`mode` `catalog`) to load the live two-level tag catalog grouped under **8 top-level groups**, along with each tag's `parent_id`, `aliases`, and `ai_note` disambiguation rules:

| Group ID | Scope |
|---|---|
| `research` | Idea discovery, demand & competitor validation, user research, market sizing. |
| `product` | Positioning, MVP scoping, UX/UI, copywriting, localization, brand design. |
| `qa_infra` | AI-assisted dev workflows, lean cloud/payment infra, performance, pre-launch QA, security/cost guardrails. |
| `acquisition` | SEO/pSEO, free tools, GEO/AI search, content & social, creators/affiliates, paid ads, directories/stores, outbound & partnerships. |
| `conversion` | Landing pages, onboarding, activation flows, pricing, packaging, paywalls, checkout optimization. |
| `retention` | Lifecycle messaging, return habits, churn saves, win-back, payment recovery, product-led virality & referrals. |
| `analytics` | Event instrumentation, metric design, attribution hygiene, experiments & small-traffic testing. |
| `ops` | High-enforcement survival guardrails, payment/store risk protection, solo/small-team ops. |

Tagging rules:

1. **Order matters**: put the single primary lever first in `content.tags`, followed by up to 2 distinct secondary tags.
2. **No parent+child duplication**: when picking a specific child tag (e.g. a sub-channel under a broader parent tag), omit the parent tag — filtering by a parent tag automatically includes its children.
3. **Follow `ai_note`**: when `search_playbooks(mode="catalog")` supplies an `ai_note` on a tag, follow its exact boundary rules.
4. **Private custom tags stay separate**: put user-specific organizational labels (e.g. `q1_sprint`, `project_alpha`) in top-level `custom_tags` (up to 20 per private playbook) — never mix personal labels into `content.tags`.
5. **Boundaries for `ops`**: include high-enforcement survival guardrails (generative/UGC moderation, API spend caps, chargeback limits, store ban triggers, practical tax/merchant thresholds); exclude enterprise bureaucracy (SOC2 for solo MVPs) and low-enforcement legal lectures.

### Four structured execution conditions (`content.conditions`)

They say what running the tactic takes. Pick one option for **every** field: follow the source when it states one, otherwise judge by common practice. Judge for the person who will copy the tactic (a small team using AI coding and writing tools), not for the company the story is about. Pass `null` only when a field cannot be judged at all:

| Field | Allowed enum values | Guidance |
|---|---|---|
| `budget` | `zero_budget`, `low_budget`, `high_budget` | Extra cash beyond existing hosting and tool subscriptions: none, a first test up to 1,000 USD, or more than 1,000 USD. Commissions paid after a sale do not count. Add specifics in `at_a_glance.cost_note`. |
| `cadence` | `one_off`, `monthly`, `weekly`, `daily` | How often the work comes back. `one_off`: set up once and it keeps working, including occasional tweaks and anything built into the product. `monthly`: a refresh every month or every few months. `weekly` / `daily`: recurring output or monitoring. |
| `team_size` | `solo`, `small_team`, `large_team` | People needed on your own side: 1, 2 to 5, or 6 and more. Outside creators and affiliates do not count. |
| `time_to_results` | `short_term`, `mid_term`, `long_term` | Time until meaningful results show: within 2 weeks, 2 weeks to 3 months, or more than 3 months. Add specifics in `at_a_glance.time_note`. |

### Auxiliary regional `applies_to`

Only record regional constraints when the tactic is market- or language-specific:
- `markets`: two-letter ISO country codes (`US`, `GB`, `JP`).
- `languages`: BCP 47 language tags (`en`, `zh-Hans`, `es`).

## 4. Three-Tier Validation Gates

| Check | Tier 1: Private Draft | Tier 2: Private Active/Contested | Tier 3: Public Strict (default) |
|---|---|---|---|
| **Safety & types** | `SECRET_DETECTED` & `DANGLING_REFERENCE` errors; valid enums & http(s) URLs. | Same + `contested` -> `conflicts`, `superseded` -> `superseded`. | Same (strictest). |
| **Tags & conditions** | `tags` (`[]` ok, max 3); `conditions` optional. | 1-3 ordered catalog `tags`; all four `conditions` expected (`null` only when unjudgeable). | 1-3 ordered catalog `tags`; all four `conditions` expected. |
| **Kind & body** | Default `tactic`; >= 1 body item (`thesis`/`why_it_works`/`watch_outs`/`notes`/`how_to.steps`/`first_test.experiment`/`claim_verdict`). | `tactic`: `thesis`, `at_a_glance` (`best_for` + `skip_if`), `why_it_works`, `watch_outs`, `how_to.steps`, optional `first_test` (if provided, requires `experiment` + `kill_criteria`). `claim_check`: `thesis`, `claim_verdict`. | Same full active completeness. |
| **`sources[]`** | Optional (`[]` ok). `first_party_internal`/`synthesis` auto-fill defaults. | Empty -> `NO_SOURCES` warning. Same auto-fill. | >= 1 complete source; no auto-fill. |
| **`[R#]` & `history`** | Zero dangling; no `ORPHAN_SOURCE`; `history` auto-fills `NEW`. | Zero dangling; `ORPHAN_SOURCE` warning; auto-fill `NEW`. | Dangling & orphan both errors; `history` >= 1. |

## 5. Evidence Levels (`L1`-`L5`) & Source Hygiene

Never inflate `evidence_level` beyond what backs the core conclusion. Missing named sites does **not** block `active` (`proof` is optional): `L1` docs and `L3` workflows qualify directly; `L4` concrete playbooks qualify for private `active` (tag unverified lifts `[Unverified]`); keep pure `L5` deduction in private `draft` until reinforced to `L3`.

| Level | Definition | Allowed `sources[].origin` |
|---|---|---|
| `L1` | Official platform rules, specs, or docs | **`official_doc` (enforced)** |
| `L2` | Controlled tests or large empirical studies | `controlled_test`, `observed_external` |
| `L3` | First-party data, external telemetry, or reproducible workflows | **`first_party_internal` or `observed_external` (enforced)** |
| `L4` | Single-party author claims or practitioner playbooks | `author_claim` |
| `L5` | Cross-source synthesis or deduction | `synthesis` |

Source hygiene: unique `ref` (`R1`, `R2`); valid `http(s)` `url` or `null` + `locator`; top-level `origin`; `published_at` (`YYYY-MM-DD`, `YYYY-MM`, or `null` + `date_note`); `verified_at` (`YYYY-MM-DD`); optional verbatim `excerpt` (<= 400 chars) in original language; optional 1-line `note` for skepticism/caveats.

## 6. Editorial v3 Writing Standards & Minimal Valid `content` JSON

Write as a sharp, candid founder briefing a peer — never a compliance report or AI template filled with repetitive subheadings:

1. **`thesis`** (1-2 candid sentences): state both **why the lever works** and **the real catch**, with zero slogan fluff.
2. **`conditions` + `at_a_glance`**: pair the 4 structured `conditions` with crisp `at_a_glance.best_for` and `at_a_glance.skip_if` (short scannable phrases, ~5-14 words each), plus optional `cost_note` and `time_note` when nuance helps.
3. **`why_it_works`** (1-3 flowing paragraphs): explain the causal mechanism in natural prose, not fragmented bullets. For `entry_kind` `claim_check`, pair with `claim_verdict` (`statement`, `verdict`, `reasoning`).
4. **Optional visual blocks (schema-constrained, never forced)**:
   - `flow` (2-6 steps, 3-5 recommended, `{ label, sub? }`): use ONLY when the tactic has a genuine multi-stage pipeline, funnel, or loop (e.g. `Query -> Free tool -> Computed result -> Contextual CTA`). Skip for single-step rules or copy edits.
   - `comparison_table` (`{ caption?, columns (2-4), rows (2-6) [{ cells, bar? (0-100) }] }`): use ONLY when real benchmarks, tier comparisons, or structured option trade-offs exist in sources. Never invent synthetic scores or pad columns.
5. **`proof`** (optional real-world evidence rows): `{ subject, outcome: "positive" | "mixed" | "cautionary", metric?, takeaway, host?, verified_at?, data_sources? }`. Include counter-examples or crashes when known so readers see both upside and failure modes.
6. **`watch_outs`** (2-4 de-duplicated `{ title, detail }` traps): rendered **before** execution steps to save founders time. Merge cost surprises, hidden tailwinds, attribution bias, and pragmatic enforcement friction here without repeating yourself.
7. **`first_test`** (optional; 3 crisp single strings when included): `experiment` (cheapest honest test), optional `pass_signal`, and mandatory `kill_criteria` (time cap, spend cap, or metric floor). Include for testable growth/product experiments; **omit** for compliance guardrails, architecture decisions, or foundational engineering habits where an A/B experiment does not fit.
8. **`how_to`**: optional 1-line `prerequisites`, ordered `steps` (`{ title, detail }` — wrap raw HTML/code snippets in inline backticks, e.g. `` `<div data-widget></div>` ``), **concrete tear-out `examples`** (`{ kind: "compare", label, bad, good, why? }` or `{ kind: "snippet", label, text, style?: "prose" | "code" }` — include at least one whenever copy, outreach, code, or page structure matters!), and optional collapsible `checks` (`{ what, verify }`).
9. **Provenance & lifecycle**: slimmed `sources[]`, optional `my_runs[]` (`{ date, project?, outcome, summary }`) for private first-party tests, `conflicts[]`, `superseded`, `related[]`, `history[]`, `notes`.

```json
{
  "entry_kind": "tactic", "knowledge_status": "active", "evidence_level": "L4",
  "tags": ["free_tools", "programmatic_seo"],
  "conditions": {
    "budget": "zero_budget",
    "cadence": "one_off",
    "team_size": "solo",
    "time_to_results": "mid_term"
  },
  "thesis": "Ship unauthenticated single-purpose micro-tools targeting exact search queries so visitors experience value before signup; thin clones without real presets fail to rank.",
  "at_a_glance": {
    "best_for": "Browser-local utilities with clear long-tail search queries",
    "skip_if": "Every route requires manual copywriting or heavy server compute",
    "cost_note": "1-3 days build, $0 marginal infra",
    "time_note": "2-4 weeks for initial search impressions"
  },
  "why_it_works": [
    "Searchers typing exact utility queries have immediate task intent and bounce from generic homepages. Putting a working interactive calculator directly on the landing URL turns search traffic into completed first runs without login friction."
  ],
  "flow": [
    { "label": "Exact-intent query", "sub": "Long-tail task search" },
    { "label": "Zero-auth micro-tool", "sub": "Working defaults above fold" },
    { "label": "Computed result", "sub": "Immediate completed value" },
    { "label": "Contextual CTA", "sub": "Next step below output" }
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
  "comparison_table": {
    "caption": "Reported first-run completion by entry format [R1] [Unverified]",
    "columns": ["Entry format", "Signup friction", "Reported CTA click rate"],
    "rows": [
      { "cells": ["Static guide + top banner", "Low", "0.4%"], "bar": 18 },
      { "cells": ["Gated calculator", "High", "0.9%"], "bar": 41 },
      { "cells": ["Unauthenticated micro-tool", "None", "2.2%"], "bar": 100 }
    ]
  },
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
