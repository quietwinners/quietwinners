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

Write as an experienced builder sharing practical notes with a peer who never saw the source or this chat. Keep simple tactics brief, and explain complex ones thoroughly enough to actually carry out.

### What each field holds

| Field | Role |
|---|---|
| `title` | Standalone, reusable title drafted freshly from this language's body: one move (with its scope, purpose, or boundary when helpful), or the targeted truth on a `claim_check` |
| `summary` | Overall approach and observed result (`claim_check`: what to look at or do instead) |
| `at_a_glance` | `best_for` and `skip_if` (pages show `best_for` and `time_to_results` up top; `skip_if` and `conditions` still drive matching and filters), plus optional `cost_note` |
| `conditions` | Extra cash, cadence, people, and time to results |
| `why_it_works` | Why users or the platform react this way (a couple of plain sentences when obvious, fuller when subtle) |
| `proof` | What happened on real sites or studies (`reference` when no result was reported) |
| `how_to` | Optional `prerequisites`, ordered `steps` (with traps in `caution` and copy-ready `examples`), and optional `checks` |
| `first_test` | Which small piece to try first and what numbers mean scale vs. stop |
| `sources[].note` | Source doubts (bias, missing baseline, other channels, drift); never shown on the page |

### Four principles

1. **Draft directly in the user's language from the substance**: do your analysis and fact-checking however works best, then set the English source and schema wording aside and write every reader-facing field natively in the target language. For every language (including localizations), draft `title` freshly from that language's completed body — never translate another language's title or carry over foreign phrasing and idioms. Use one name for one thing throughout, and take it from the tag name the catalog returns in that language when there is one.
2. **Match depth to complexity; never compress into shorthand**: simple moves need only a few plain lines, while multi-part tactics deserve full context and nuance. Never coin cramped abbreviations, stack modifiers, or pack clauses with semicolons and parentheses just to look short — and never pad empty slots just to fill a form (omit a step's `detail` when its `title` already says enough).
3. **Stay honest and self-contained**: credit a tactic for a number only when the source does; when metrics stayed flat or multiple changes ran together, report what happened before and after without claiming cause. Every `proof` row must stand on its own (who they are, what they did, and before/after merged per site, without internal version names like "v7"). Skip disclaimers, "no data yet" notes, and to-dos — put source doubts in `sources[].note`.
4. **Make it usable right away**: pitch titles at the reusable mechanism (not one company's settings) in calm, plain handbook prose, keeping standard domain terms intact and the target audience clear on a `claim_check`. Put actions in `how_to.steps`, real failure traps in `caution`, and at least one concrete `snippet` or `compare` example in every active `tactic` (tailored to a fitting project from `get_my_projects` on private saves when available; never blank `[insert X]` templates).

### Good vs. bad

| Part | Avoid | Write instead |
|---|---|---|
| **Title** (`tactic`) | `Use transparent trial billing timelines and pre-charge reminders to lift paid conversion` or `Send one weekly intro email from a real human inbox` | `Keep onboarding emails on one activation track instead of complex branches` or `Before launching onboarding emails, audit logic with AI on real signup data to prevent mis-sends` |
| **Title** (`claim_check`) | `Good onboarding emails work well` *(drops the target audience)* | `Unexpected shipping fees drive far more checkout drops than form length` or `Helpful, restrained onboarding emails still perform well with developers` |
| **Proof** | `Team reported v3–v5 ran with a 7-day trial and 11% conversion. Later v7 switched to annual-only.` | `Northwind, a habit-tracking app, initially offered free trials on both monthly and annual plans with 11% trial-to-paid conversion. After limiting trials to the annual plan, conversion reached 15% and revenue per 100 installs rose 38% [R1] [Unverified].` |
| **Step** | **Title:** `Add a pre-billing notification trigger` / **Detail:** `Send users an automated notification trigger two days before their free trial ends so they know a charge is coming.` | **Title:** `Email trial users two days before their first charge` / **Detail:** *(omit — title says it all)* / **Caution:** `Link directly to one-click cancellation; burying the cancel link triggers chargebacks instead of saving renewals.` |
| **Example** | `snippet`: `"Hi {{name}}, your [Product] trial ends in [X] days. Click here to manage [plan]."` | `compare` — **Bad:** `"Your trial is ending soon. Upgrade today to keep enjoying all Pro features."` / **Good:** `"Your 7-day PulseMail trial ends Friday, and we'll charge $29 for the annual plan then. Keep using it to stay on, or cancel in two clicks here."` |

### Links and citations

- `[their spam policy](R2)` links words to one source (an official rule or live example). The parentheses take a `ref`, never a URL.
- `[R1]` records where a figure came from (`[R1, R2]` for two). Use it on numbers and key facts, not every sentence; pages show it only above 10 sources. Put it right after the fact it backs, never at the end of a passage that mixes the fact with your own advice. Your own reasoning about what went wrong, what to do in numbers the source never gave, or what would happen past a limit goes in a separate sentence, untagged or marked `[Inference]`.
- `[Inference]` marks your own deduction, `[Unverified]` a figure only its author vouches for. Pages hide both, so note who reported an unverified figure naturally in the target language (such as "in its public write-up, Example reported...") and vary phrasing across entries instead of repeating one stamp.
- Keep all tags in ASCII in every language, and out of `title`, `summary`, `proof[].subject` and step `examples`. Wrap code and HTML in backticks.

### Tactic and claim-check notes

- **`flow`**: only for a real multi-stage funnel or loop that adds more than `why_it_works`.
- **`proof`**: results first, then `reference` rows. `metric` is a result of this tactic, never overall site traffic. Report what the site actually did, even if your steps improve on it; platform background goes in `why_it_works` or a `caution`. On a `claim_check`, `cautionary` speaks against the belief, `positive` for it, and one site is enough when the belief is market-wide.
- **`comparison_table`** (either type): only for real benchmarks or option trade-offs from sources; never repeat its numbers in `proof`.
- **`how_to.prerequisites`**: tools, accounts or permissions needed, not the audience again.
- **`how_to.steps`**: merge a measure-only step into `first_test`, or into the last step when there is no `first_test`. `how_to.checks` are optional checks for a coding assistant (hidden on the page).
- **`first_test`**: leave out for compliance, architecture or one-time setup where a trial makes no sense.
- **`claim_verdict`**: `statement` uses the words people say; `reasoning` explains what is true and adds to the title (never a word like "false", since the page shows both side by side); `exceptions` says where the belief still applies. `at_a_glance.best_for` names who tends to make this mistake (used in lists and matching, hidden on the page).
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

Set the source aside and read the draft in the target language as a peer seeing it for the first time:

1. **Natural voice and fresh title**: Does every field read like natural prose written directly in this language — free of translated phrasing, cramped shorthand, or repeated templates from earlier entries? Was `title` drafted freshly from this language's body?
2. **Honest and self-contained**: Are results credited only where the source credits them, and does every `proof` row make sense without opening the source or decoding internal version names?
3. **Actually usable**: Does an active `tactic` give concrete copy-ready examples and real step `caution`s, without repeating the same action across fields or padding unnecessary `detail`s?
4. **Clean structure and sources**: No steps or conditions inside a `claim_check`, zero dangling `[R#]` citations, and no contradictions across fields or sources.

Then open the source again for the last check:

5. **True to the source**: Pair every sentence that carries `[R#]` or says what a named site did with the words on the page that back it, copied from the page rather than recalled, step `caution`s and `exceptions` included. With no such words, delete the sentence, or drop the citation and the name and mark it `[Inference]`. Then check each pair:
   - a percentage keeps what it is a share of: `18% of shoppers surveyed have abandoned an order over X` is not `18% of abandoned orders come from X`, and figures from two different counts are never nested in each other;
   - a sentence about two groups, sites, versions or periods holds for each of them;
   - it is no stronger than the page: `a few` stays a few, one site's story stays that site's story, and a guess (`I think`, `maybe`, `likely`) is told as a guess, with whose it is;
   - what the author advises is told as advice, never as something a site did or measured;
   - a result on the same page that points the other way is in the entry too;
   - a fact from another page has that page in `sources`.

   `examples` have no source behind them, so they claim nothing about a real site and give the user's own product no figure the user did not supply. Sample figures belong to a made-up product.
