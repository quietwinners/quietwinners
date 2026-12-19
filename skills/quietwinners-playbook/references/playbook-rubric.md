# Playbook rubric

What to save, which type it is, and how to write it so a busy builder gets it in one read. Section 4 is the part people see on the page; read it before drafting any field.

A playbook holds one reusable move for the reader's own product. Never save a brand case study, and never audit one product's numbers in a `claim_check`. What happened on a named site goes in `proof`.

## 1. Is it worth saving?

- **Private `draft`**: save the idea as it is; this section is advice.
- **Private `active`**: say what looks weak (fluff, missing baseline, tied to one brand, survivorship bias) and suggest generalizing, skipping or a `draft`, then respect the user's choice.
- **Public `active`**: must pass all three baselines and at least one addition, with no red flags.

**Baselines**: (1) it changes what a builder runs, skips or stops; (2) it rests on something inspectable (docs, live pages, metrics, first-party logs); (3) it is one tactic that works on any reader's product.

**Additions** (at least one): overturns an assumption or shows where it fails; explains a cause that transfers; names a costly trap or a stop-loss; brings `L1`-`L3` data, a verified site or a counter-example.

**Red flags** (advise skipping, unless correcting a market-wide belief or stashing a `draft`): generic listicle; big causal claim from one spike or revenue screenshot; restatement with nothing new; disguised pitch; illegal, harmful, account-killing or dead methods.

**A test that found no clear difference** does not support the tactic, even when its write-up claims a gain. Leave it out and tell the user why, unless it corrects a market-wide belief (a claim check) or they want to keep it as a `draft`.

### Risk, in proportion

Solo builders have little attention to spare. Warn about high-enforcement, irreversible harm: fraud, payment fines or bans, store removal, uncapped API bills. Do not police widely used growth tactics that merely sit near broad platform wording: judge them on mechanism, cost and the cheapest test. One `caution` on the step is enough when a platform does throttle or penalize something. Do not hunt uncited policy pages, and skip pages behind 403 or bot checks.

| Situation | Do this |
|---|---|
| Paid creator pushes, launch bursts | Focus on cost per result and a small batch; one `caution` on staggering timing and copy |
| Comment-keyword auto-DM | Focus on product gaps that break the flow and on conversion |
| Cold email, cold DM | Focus on targeting signals, reply rate and caps; one `caution` on a separate sending domain |
| Early MVP on standard tools | Put validation speed first; warn only about payments, moderation and API caps |

## 2. Tactic or claim check?

Ask what the reader does differently afterwards.

- **They carry something out: `tactic`.** It has `conditions`, `how_to.steps` and, when a small trial makes sense, `first_test`.
- **They stop believing or measuring something: `claim_check`.** It has the belief, what is true, the evidence, and where the belief still applies. It has no `conditions`, `skip_if`, `cost_note`, `why_it_works`, `flow`, `how_to` or `first_test`; saving them returns `INVALID_FIELD`. Its `summary` says in one sentence what to look at instead.

Never invent steps to fill out a claim check. When the source also gives a real procedure, save that as its own tactic and link the two in `related`. Use `claim_check` only for beliefs held across a market or platform. A saved entry keeps its type: when a draft turns out to be the other one, create a new entry and archive the draft.

### Splitting one source

Extract every independent tactic the source supports, however many there are; never pad.

1. Strip brand specifics before listing candidates.
2. Split A from B only if a team can adopt, test or drop A alone. Keep coupled sub-steps in one playbook, and merge candidates that would give the reader the same advice, such as one belief told from two sides.
3. Do not build an `active` entry from a one-line mention: fold it in, save a `draft`, or skip.
4. Check existing playbooks first and route matches to `evolve`.
5. Ask the user once which candidates to save, in plain words (SKILL.md step 4).

## 3. Tags and conditions

Call `search_playbooks` (`mode` `catalog`) for the live tags, their `parent_id`, `aliases` and `ai_note`. Never guess slugs. Put the primary tag first, add at most two more, use a parent tag only when no child fits (never both), and follow each `ai_note`. Personal labels go in top-level `custom_tags`.

| Group | Scope |
|---|---|
| `research` | Ideas, demand and competitor validation, user research, market sizing |
| `product` | Positioning, MVP scope, UX/UI, copy, localization, brand design |
| `qa_infra` | AI-assisted development, hosting and payments, performance, QA, security and cost limits |
| `acquisition` | SEO, free tools, AI search, content, social, creators, ads, directories, stores, outbound |
| `conversion` | Landing pages, onboarding, pricing, paywalls, checkout |
| `retention` | Lifecycle messages, habits, churn saves, win-back, payment recovery, referrals |
| `analytics` | Instrumentation, metrics, attribution, experiments |
| `ops` | Survival basics (moderation, API caps, chargebacks, store bans, taxes) and small-team operations; no enterprise bureaucracy |

Tactics carry all four `conditions`. Follow the source when it states one; otherwise judge for a small team that uses AI coding and writing tools, not for the company in the story. Use `null` only when a field cannot be judged.

| Field | Values |
|---|---|
| `budget` | Extra cash beyond hosting and tools already paid for: `zero_budget` none, `low_budget` a first test up to 1,000 USD, `high_budget` more. Commission after a sale does not count. |
| `cadence` | How often the work comes back: `one_off` (set up once, occasional tweaks), `monthly`, `weekly`, `daily`. |
| `team_size` | Your own people: `solo` 1, `small_team` 2 to 5, `large_team` 6 or more. |
| `time_to_results` | `short_term` within 2 weeks, `mid_term` 2 weeks to 3 months, `long_term` longer. |

`applies_to` (`markets`, `languages`) only when the tactic is tied to a market or language.

## 4. How to write it

### Each field has one job

Most bloat comes from repeating the same action in five fields. Actions unfold in `how_to.steps` and nowhere else:

| Field | Owns | Leave out |
|---|---|---|
| `title` | Reusable title drafted freshly from the target-language body: one tactic (with scope, purpose, or pitfall boundary when helpful), or the targeted truth on a `claim_check` | Vague hype ("boost conversion"), uncredited claims, jargon, distorted shorthand, single-site settings, raw tag names, crammed moves |
| `summary` | Overall approach and observed result in 1-2 sentences (`claim_check`: what to look at instead) | Step lists, uncredited effects |
| `at_a_glance.best_for`, `skip_if` | Who it fits and who should skip it (pages show only `best_for` and `time_to_results` up top; `skip_if` and `conditions` still drive matching and filters) | Traps that break execution (put those in that step's `caution`) |
| `conditions`, `cost_note` | Extra cash, cadence, people, time to results | Audience descriptions |
| `why_it_works` | Cause only: why users or the platform react this way | Steps or `summary` repeated |
| `proof` | What happened on a real site or study (`reference` when no result was reported) | General advice, internal version numbers, split before/after rows |
| `how_to.steps` | The only place actions unfold, plus traps (`caution`) and copy-ready `examples` | Brand stories, restating `title` in `detail` |
| `first_test` | Which single piece to try first and scale/stop numbers | Full step list |
| `sources[].note` | Source doubts (bias, missing baseline, other channels, unchecked items); never shown | — |

### Titles, proof, and honest results

- **Titles**: write a title a native reader grasps in one glance — one reusable move, or the targeted truth on a `claim_check`:
  - **Draft freshly per language**: write each language's title anew from that language's body; never translate another language's title or the source headline.
  - **Mechanism over site settings**: state the reusable rule, anchor, or trigger; leave one company's numbers or UI controls (cadence, pause window, widget) to `steps` and `proof`.
  - **Concrete purpose or boundary, no vague hype**: skip filler outcomes ("boost conversion") and uncredited lifts, but state a specific purpose, direct goal, or pitfall avoided when it completes the point ("to prevent mis-sends", "instead of complex branches", "avoiding sales pitches").
  - **Restrained handbook tone**: calm, clear product-handbook prose — neither stiff translated jargon nor casual chat slang.
  - **Natural rhythm and intact terms**: where modifiers stack before nouns (Chinese, Japanese, Korean), use 2-3 comma-separated clauses (`scope, core move, purpose or boundary`). Keep standard domain terms intact instead of misleading shorthand, and replace modifier chains with one everyday term ("personal email" over "real team member's replyable work inbox").
  - **Keep the target on `claim_check`**: name the audience or scenario the myth targets so it corrects a concrete belief, not a platitude.
  - **Stay focused**: split or name the shared principle when unrelated moves clash; omit raw tag names while keeping domain nouns needed to stand alone.
- **Standalone proof**: every `proof` row must make sense without the source — who they are (a few words of context if not universal), what they did, and how numbers moved before and after. Merge before-and-after phases for one site into one contrasting row. Never copy the source's internal version numbers or code names (such as "3.0 to 6.0" or "v8"); describe what changed in plain words.
- **Honest effects**: credit a tactic for a number only when the source does. If a number stayed flat before and after, or other changes ran together, report the before-and-after numbers without claiming this move caused them.
- **No disclaimers**: a bad result is a fact and sits beside the good one. Never write about missing, unpublished, or unproven evidence, thresholds being "just a starting point", or "to do" follow-ups. Drop unsupported claims or state the smaller thing the source supports.

| Instead of | Write |
|---|---|
| "Google launched this feature, though no one has published traffic lifts yet." | "Once a reader follows your site, your pages surface higher in their search results." |
| "Moving the FAQ under pricing drove refunds to a record low." *(when refunds were 2.1% before and 2.0% after)* | "Refunds were 2.1% before the move and 2.0% after." |
| "These thresholds are rough suggestions; tune them to your business." | Only the thresholds, tagged `[Inference]`. Pages hide the tag. |
| "To do: verify refund numbers next month, then finalize this entry." | Nothing here. Tell the user in chat. |

### Steps, examples, and voice

- **Steps**: start each step `title` with an action. Omit `detail` (or leave it empty) when the title already says enough; never reword `title` in `detail`. Keep brand stories in `proof`. Put any trap that breaks a step — including risks from `skip_if` a builder would get hurt by — in that step's `caution`.
- **Examples**: every active `tactic` needs at least one concrete example (`snippet` to copy and adapt, or `compare` with `bad` vs. `good` for a common mistake). Never write blank fill-in templates like `[insert benefit here]`. On private saves, call `get_my_projects` first (when available) and tailor the example to a fitting user project; otherwise use a realistic product.
- **Write like a person**: write for someone who never saw the source, this chat, or other entries — no "this card", "the thread", "the author says", or process notes (`notes` is only for raw draft ideas). Refer to sites by domain. Draft directly in the user's language instead of translating sentences or prompt terms word for word; use everyday trade terms and explain an unfamiliar metric once. Avoid slogans, filler, rhetorical questions, and stiff "not X, Y" contrasts.

### Good vs. bad

| Part | Avoid | Write instead |
|---|---|---|
| **Title** (`tactic`) | `Use transparent trial billing timelines and pre-charge reminders to lift paid conversion` *(crammed moves, jargon, vague hype)* or `Send one weekly intro email from a real human inbox` *(site cadence, distorted shorthand, modifier stack)* | `Keep onboarding emails on one activation track instead of complex branches` or `Before launching onboarding emails, audit logic with AI on real signup data to prevent mis-sends` *(reusable mechanism, handbook tone, concrete boundary; use comma clauses when natural)* |
| **Title** (`claim_check`) | `Buyers do not hate checkout forms, they hate surprise costs` *(stiff contrast)* or `Good onboarding emails work well` *(drops target audience)* | `Unexpected shipping fees drive far more checkout drops than form length` or `Helpful, restrained onboarding emails still perform well with developers` |
| **Summary** | `Remove the signup wall, put shipping on the product page, show a running total beside payment fields, and pre-select the default card to slash abandonment.` *(step dump + overclaimed cause)* | `Show total shipping and tax on the cart screen before asking for payment details. One apparel store saw checkout drop-off move from 68% to 59% after putting fee estimates upfront.` |
| **Proof** | `Team reported v3–v5 ran with a 7-day trial and 11% conversion. Later v7 switched to annual-only.` *(internal versions, no context, split story)* | `Northwind, a habit-tracking app, initially offered free trials on both monthly and annual plans with 11% trial-to-paid conversion. After limiting trials to the annual plan, conversion reached 15% and revenue per 100 installs rose 38% [R1] [Unverified].` |
| **Step** | **Title:** `Add a pre-billing notification trigger` / **Detail:** `Send users an automated notification trigger two days before their free trial ends so they know a charge is coming.` *(jargon; `detail` repeats `title`)* | **Title:** `Email trial users two days before their first charge` / **Detail:** *(omit — title says it all)* / **Caution:** `Link directly to one-click cancellation; burying the cancel link triggers chargebacks instead of saving renewals.` |
| **Example** | `snippet`: `"Hi {{name}}, your [Product] trial ends in [X] days. Click here to manage [plan]."` *(blank fill-in template)* | `compare` — **Bad:** `"Your trial is ending soon. Upgrade today to keep enjoying all Pro features."` / **Good:** `"Your 7-day PulseMail trial ends Friday, and we'll charge $29 for the annual plan then. Keep using it to stay on, or cancel in two clicks here."` |

### Length

Concise wording wins — without clipping standard terms or needed context. For titles, aim for under ~15 words (~30 CJK chars) as soft guidance, not a hard cutoff; the validator warns only above 20 words (~40 CJK chars) on `title` and 18 (~36) on step titles as a guardrail. On other fields, `TRIM_TEXT` and `TRIM_LIST` flag filler to cut rather than move elsewhere. Two CJK characters count as one word.

| Field | Limit |
|---|---|
| `title` | ~15 words (~30 CJK chars) suggested; warns above 20 (~40 CJK) |
| `summary` | 45 words, 1-2 sentences |
| `best_for` / `skip_if` / `cost_note` | 15 / 18 / 8 words |
| `why_it_works` | 80 words, one paragraph |
| `proof` | 4 rows; `metric` 14 words, `takeaway` 55 |
| `how_to.prerequisites` | 20 words |
| `how_to.steps` | 3-6 steps; `title` ~12-15 (warns above 18), `detail` 55 (omit when title suffices), `caution` 40 |
| `first_test` | `experiment` 40 words, `pass_signal` and `kill_criteria` 22 each |
| `claim_verdict` | `statement` 22 words, `reasoning` 28, `exceptions` 40 |

### Links and citations

- `[their spam policy](R2)` links words to one source (an official rule or live example). The parentheses take a `ref`, never a URL.
- `[R1]` records where a figure came from (`[R1, R2]` for two). Use it on numbers and key facts, not every sentence; pages show it only above 10 sources.
- `[Inference]` marks your own deduction, `[Unverified]` a figure only its author vouches for. Pages hide both, so name who reports such a figure: "Example's founder reports 34% more sign-ups".
- Keep all tags in ASCII in every language, and out of `title`, `summary`, `proof[].subject` and step `examples`. Wrap code and HTML in backticks.

### Tactic and claim-check notes

- **`flow`**: only for a real multi-stage funnel or loop that adds more than `why_it_works`.
- **`proof`**: results first, then `reference` rows. `metric` is a result of this tactic, never overall site traffic. Report what the site actually did, even if your steps improve on it; platform background goes in `why_it_works` or a `caution`. On a `claim_check`, `cautionary` speaks against the belief, `positive` for it, and one site is enough when the belief is market-wide.
- **`comparison_table`** (either type): only for real benchmarks or option trade-offs from sources; never repeat its numbers in `proof`.
- **`how_to.prerequisites`**: tools, accounts or permissions needed, not the audience again.
- **`how_to.steps`**: merge a measure-only step into `first_test`, or into the last step when there is no `first_test`. `how_to.checks` are optional checks for a coding assistant (hidden on the page).
- **`first_test`**: leave out for compliance, architecture or one-time setup where a trial makes no sense.
- **`claim_verdict`**: `statement` uses the words people say; `reasoning` explains what is true in one sentence that adds to the title (never a word like "false", since the page shows both side by side); `exceptions` says where the belief still applies. `at_a_glance.best_for` names who tends to make this mistake (used in lists and matching, hidden on the page).
- **Status**: use `contested` only when sources disagree about the tactic as written; if you rewrote around the disputed part, use `active`.

## 5. Evidence and sources

| Level | Meaning | `origin` |
|---|---|---|
| `L1` | Official rules, specs, docs | `official_doc` (enforced) |
| `L2` | Controlled test or large study | `controlled_test`, `observed_external` |
| `L3` | First-party data, outside measurement, reproducible workflow | `first_party_internal` or `observed_external` (enforced) |
| `L4` | One author's claim | `author_claim` |
| `L5` | Synthesis or deduction | `synthesis` |

Grade the core conclusion, not the best source on the page. A missing named site never blocks `active`; keep pure `L5` in `draft`. Keep inference-only statements at or below 50%.

Each source needs a unique `ref`, `title`, `author`, `publisher`, `url` (or `null` with `locator`), `published_at` (or `null` with `date_note`) and `verified_at`. Keep a verbatim `excerpt` (up to 400 characters) in the original language. The page lists title, author and date, so copy the real title, or the first line of a post that has none; never make one up from the URL.

**Primary sources.** Cite where the evidence first appeared. An AI summary, a chat export or notes about someone else's article point to that article: open it and cite it, never the summary. A published retelling (a digest, roundup, curated test library or news write-up) points to an original: open it and take the numbers, quotes and the author's own conclusions from there. Where the two differ, the original wins. If the original cannot be opened, cite the retelling at no higher than `L4` and name what it retells in `sources[].note`. The user's own results stay first-party sources.

Check every outside source for these and record what you find in `sources[].note`. If a finding changes what the reader should do, put the action in `skip_if` or a `caution`; if it is a result, put the number in `proof`.

1. Survivorship: one winner shown, failures hidden.
2. Hidden head start: aged domain, audience, newsletter, budget, brand.
3. Mixed attribution: undisclosed ads, seeding or press; other posts by the same author crediting another channel for the same period.
4. Commercial interest: sells a tool, course, agency or slot.
5. Missing denominators: relative lifts or gross revenue without baseline, churn, refunds or spend.
6. Age and drift: open the official page the source cites; when it changed after publication, write the steps to the current version. A tactic that depends on a platform's ranking, ad auction, store review or policy needs a source from the last two years or the platform's current page; with neither, keep it as a `draft` or skip it.

## 6. What each tier requires

| Check | Private `draft` | Private `active` / `contested` | Public |
|---|---|---|---|
| Safety and types | No secrets, no dangling `[R#]`, valid values | Same; `contested` needs `conflicts`, `superseded` needs `superseded` | Same |
| Tactic | Any one body field | `tags`, `best_for` + `skip_if`, `why_it_works`, `how_to.steps`; `first_test` needs `experiment` + `kill_criteria`; missing `conditions` gives a warning | Same |
| Claim check | Any one body field | `tags`, `claim_verdict` with `statement`, `verdict`, `reasoning`, and at least one `proof` row or a `comparison_table` | Same |
| `sources` | Optional | Empty gives a warning | At least one, complete; every outside source with a `url` carries an `excerpt` |

## 7. Examples

A tactic (`title` and `summary` are top-level arguments; the JSON below is `content`):

- **Title:** Put a working calculator on the landing page for task queries
- **Summary:** Replace static how-to guides with a free calculator for each narrow search task, then offer your product under the result. One site lifted organic sign-ups by 34% in six weeks.

```json
{
  "entry_kind": "tactic", "knowledge_status": "active", "evidence_level": "L4",
  "tags": ["free_tools", "programmatic_seo"],
  "conditions": { "budget": "zero_budget", "cadence": "one_off", "team_size": "solo", "time_to_results": "mid_term" },
  "at_a_glance": {
    "best_for": "Products whose users search for a quick calculation or conversion",
    "skip_if": "Every page would need hand-written copy or heavy server compute",
    "cost_note": "one to three days"
  },
  "why_it_works": [
    "People who type an exact task into search want an answer now and bounce from generic guides. Finishing the calculation on the landing page earns trust right before you introduce the paid workflow [Inference]."
  ],
  "proof": [
    {
      "subject": "example-calc.com", "host": "example-calc.com", "outcome": "positive",
      "metric": "Organic sign-ups +34% in six weeks",
      "takeaway": "Example Calc, a freelance invoicing app, replaced static tax guides with interactive calculators. Organic sign-ups rose 34% and time on page doubled, while paid conversion stayed flat [R1] [Unverified]."
    }
  ],
  "how_to": {
    "prerequisites": "Ten long-tail task queries with clear inputs",
    "steps": [
      { "title": "Put one working calculator above the fold for each search query", "detail": "Render `<div data-calc></div>` with realistic defaults and zero login wall.", "caution": "Vary the inputs or formula on each page; pages that only swap a keyword rarely get indexed." },
      { "title": "Place one product next step directly under the computed result",
        "examples": [
          { "kind": "compare", "label": "Next-step button copy", "bad": "Sign up free to learn more about our platform", "good": "Save this tax estimate and track quarterly invoices" }
        ] },
      { "title": "Link two next-step calculators under each result and add a sitemap" }
    ],
    "checks": [{ "what": "Works without an account", "verify": "Open in a private window and finish one calculation in under 15 seconds." }]
  },
  "first_test": {
    "experiment": "Ship three calculators and watch organic traffic and clicks for 30 days.",
    "pass_signal": "At least 2% of finished calculations click the product link [Inference]",
    "kill_criteria": "Below 0.5% click-through, or fewer than two pages indexed [Inference]"
  },
  "sources": [{
    "ref": "R1", "title": "How we replaced guides with calculators", "author": "Author", "publisher": "Example Blog",
    "url": "https://example.com/post", "evidence_level": "L4", "origin": "author_claim",
    "published_at": "2026-10-01", "verified_at": "2026-12-01",
    "excerpt": "Verbatim excerpt in the original language.",
    "note": "Author sells a related tool; the launch overlapped with a promotion."
  }]
}
```

A claim check (`title` and `summary` are top-level arguments; the JSON below is `content`):

- **Title:** Rising page views often show visitor confusion rather than growth
- **Summary:** Track sign-ups and completed tasks instead of raw page views when judging whether a redesign helped.

```json
{
  "entry_kind": "claim_check", "knowledge_status": "active", "evidence_level": "L2",
  "tags": ["analytics"],
  "at_a_glance": { "best_for": "Teams that report page views as growth" },
  "claim_verdict": {
    "statement": "More page views mean the product is growing",
    "verdict": "contradicted",
    "reasoning": "Page views count every page load, so one lost visitor clicking back and forth adds ten",
    "exceptions": "Page views still help size ad inventory and spot broken pagination."
  },
  "proof": [
    { "subject": "example-app.com", "host": "example-app.com", "outcome": "cautionary", "metric": "Views +60%, sign-ups -4%", "takeaway": "Example App, a project tracker, split one pricing page into five sub-pages. Page views rose 60% the same week while sign-ups fell 4% [R1]." }
  ],
  "sources": [{
    "ref": "R1", "title": "What our redesign did to the numbers", "author": "Author", "publisher": "Example Blog",
    "url": "https://example.com/redesign", "evidence_level": "L2", "origin": "controlled_test",
    "published_at": "2026-09-12", "verified_at": "2026-12-01",
    "excerpt": "Verbatim excerpt in the original language."
  }]
}
```

## 8. Read it back before you save it

Read the draft top to bottom as a colleague who never saw the source, and fix every "yes":

1. **Title**: Drafted freshly from this language's body (not translated from another language's title)? States a reusable mechanism in restrained handbook tone, keeps domain terms intact with natural clause breaks, avoids vague hype or uncredited claims, and keeps the target audience on a `claim_check`?
2. **Repetition**: Is any point told twice across `summary`, `why_it_works`, `proof`, `steps`, and `first_test`? Do actions appear outside `steps`, or does any step `detail` merely reword its `title`?
3. **Proof**: Does any `proof` row rely on the source's internal version numbers or code names, leave out who the site is, or split one site's before-and-after story across separate rows?
4. **Honest effects**: Does any sentence credit the tactic for a number that stayed flat or that the source never attributed to it?
5. **Examples and traps**: Is an active `tactic` missing a concrete, copy-ready example (tailored to a fitting user project on private saves when available), or missing a step `caution` for a trap that breaks execution?
6. **Natural voice**: Does any sentence sound translated word for word, talk about missing or unproven evidence, mention your own process, or only make sense with the source open?
7. **Type, length, and consistency**: Anything to carry out in a `claim_check`, any wordy body field (`TRIM_TEXT` / `TRIM_LIST` — cut filler, never distort a clear title), or any contradiction across fields or cited sources? Check the whole entry, not only what you changed.
