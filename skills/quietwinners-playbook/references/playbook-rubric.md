# Playbook rubric

What to save, which type it is, and how to write it so a busy builder gets it in one read. Section 4 is the part people see on the page; read it before drafting any field.

A playbook holds one reusable lever for the reader's own product. Never save a brand case study, and never audit one product's numbers in a `claim_check`. What happened on a named site goes in `proof`.

## 1. Is it worth saving?

- **Private `draft`**: save the idea as it is; this section is advice.
- **Private `active`**: say what looks weak (fluff, missing baseline, tied to one brand, survivorship bias) and suggest generalizing, skipping or a `draft`, then respect the user's choice.
- **Public `active`**: must pass all three baselines and at least one addition, with no red flags.

**Baselines**: (1) it changes what a builder runs, skips or stops; (2) it rests on something inspectable (docs, live pages, metrics, first-party logs); (3) it is one lever that works on any reader's product.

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

Extract every independent lever the source supports, however many there are; never pad.

1. Strip brand specifics before listing candidates.
2. Split A from B only if a team can adopt, test or drop A alone. Keep coupled sub-steps in one playbook, and merge candidates that would give the reader the same advice, such as one belief told from two sides.
3. Do not build an `active` entry from a one-line mention: fold it in, save a `draft`, or skip.
4. Check existing playbooks first and route matches to `evolve`.
5. Ask the user once which candidates to save, in plain words (SKILL.md step 4).

## 3. Tags and conditions

Call `search_playbooks` (`mode` `catalog`) for the live tags, their `parent_id`, `aliases` and `ai_note`. Never guess slugs. Put the main lever first, add at most two more, use a parent tag only when no child fits (never both), and follow each `ai_note`. Personal labels go in top-level `custom_tags`.

| Group | Scope |
|---|---|
| `research` | Ideas, demand and competitor validation, user research, market sizing |
| `product` | Positioning, MVP scope, UX/UI, copy, localization, brand design |
| `qa_infra` | AI-assisted development, hosting and payments, performance, QA, security and cost limits |
| `acquisition` | SEO, free tools, AI search, content, social, creators, ads, directories, stores, outbound |
| `conversion` | Landing pages, onboarding, pricing, paywalls, checkout |
| `retention` | Lifecycle messages, habits, churn saves, win-back, payment recovery, referrals |
| `analytics` | Instrumentation, metrics, attribution, experiments |
| `ops` | Survival guardrails (moderation, API caps, chargebacks, store bans, taxes) and small-team operations; no enterprise bureaucracy |

Tactics carry all four `conditions`. Follow the source when it states one; otherwise judge for a small team that uses AI coding and writing tools, not for the company in the story. Use `null` only when a field cannot be judged.

| Field | Values |
|---|---|
| `budget` | Extra cash beyond hosting and tools already paid for: `zero_budget` none, `low_budget` a first test up to 1,000 USD, `high_budget` more. Commission after a sale does not count. |
| `cadence` | How often the work comes back: `one_off` (set up once, occasional tweaks), `monthly`, `weekly`, `daily`. |
| `team_size` | Your own people: `solo` 1, `small_team` 2 to 5, `large_team` 6 or more. |
| `time_to_results` | `short_term` within 2 weeks, `mid_term` 2 weeks to 3 months, `long_term` longer. |

`applies_to` (`markets`, `languages`) only when the tactic is tied to a market or language.

## 4. How to write it

### One fact, one place

Most bloat comes from saying the same thing in several fields. Every fact has one home:

| What you know | Where it goes |
|---|---|
| What to do and what it brings (claim check: what to look at instead) | `summary` |
| Who it suits, who it does not | `at_a_glance.best_for`, `skip_if` |
| Money, time and people it takes | `conditions`, plus a few words in `cost_note` |
| Why it works | `why_it_works` |
| What happened on a real site, good or bad | `proof`: the number in `metric`, the story in `takeaway` |
| A live example that reports no result | `proof` with `outcome` `reference` |
| A trap while doing a step | that step's `caution` |
| Wording or code to copy | that step's `examples` |
| When to scale up or stop | `first_test` |
| Doubts about a source: bias, missing baseline, conflicting accounts | `sources[].note` (kept for the next assistant, never shown) |
| What you could not check, what is still missing | `sources[].note`; your reply only when it changes what the user should do |

### State what happened; leave out disclaimers

Name who did it, the number, and what else happened in the same period. A bad result is a fact and sits in the same `proof` row as the good one. Do not write sentences about evidence that is missing, unpublished or unproven, about numbers being suggestions, or about something being for reference only. If the sources do not support a statement, drop it or say the smaller thing they do support.

| Instead of | Write |
|---|---|
| "The feature is official, but the post shared no data and nobody has published results." | "After a reader follows your site, your pages are more likely to show up in their top results." |
| "It can lift sign-ups, though there is no proof it lasts." | "Sign-ups rose 34% in six weeks; refunds doubled in the same period." |
| "These thresholds are only a starting point, adjust as needed." | Only the thresholds, tagged `[Inference]`. Pages hide the tag. |
| "To do: check traffic per directory, then turn this into a full card." | Nothing here. Tell the user in chat. |

### Write for the reader, not about your work

The reader never saw the source, the chat or the other cards. Leave out notes to self, the saving process, "this card", "the thread", "the author says" and "the example above". Refer to a site by its domain. Keep steps to the action itself: what a named site did belongs in `proof`, not in a step. `notes` is only for the user's own raw idea on a quick `draft`.

### Plain, professional wording

- The title names the action and what it brings. A claim check's title states what is true.
- Say what to do. Avoid sentences that open with "don't", rhetorical questions, slogans and stacked two-word commands.
- Use terms people in the trade use, and explain an unfamiliar metric once, where it first appears.
- Write in the user's language from scratch; do not translate the source's sentences. Use that market's own term for a concept instead of leaving the source's word in the sentence.

### Length

The page shows everything you write, so shorter wins. The validator warns (`TRIM_TEXT`, `TRIM_LIST`) above these limits; fix it by cutting, not by moving text elsewhere. Two Chinese, Japanese or Korean characters count as one word.

| Field | Limit |
|---|---|
| `title` | 12 words |
| `summary` | 45 words, 1-2 sentences |
| `best_for` / `skip_if` / `cost_note` | 15 / 18 / 8 words |
| `why_it_works` | 80 words, one paragraph |
| `proof` | 4 rows; `metric` 14 words, `takeaway` 55 |
| `how_to.prerequisites` | 20 words |
| `how_to.steps` | 3-6 steps; `title` 12 words, `detail` 55, `caution` 40 |
| `first_test` | `experiment` 40 words, `pass_signal` and `kill_criteria` 22 each |
| `claim_verdict` | `statement` 22 words, `reasoning` 28, `exceptions` 40 |

### Links and citations

- `[their spam policy](R2)` links words to one source. Use it where a reader would want to open something: an official rule, a live example. The parentheses take a `ref`, never a URL.
- `[R1]` records where a figure came from; two sources are `[R1, R2]`. Use it on numbers and key facts, not on every sentence; pages show it only above 10 sources.
- `[Inference]` marks your own deduction, `[Unverified]` a figure only its author vouches for. Pages hide both, so name who reports such a figure: "Example's founder reports 34% more sign-ups".
- Keep all tags in ASCII in every language, and out of `title`, `summary`, a proof row's `subject` and step `examples`, which people copy as they are. Wrap code and HTML in backticks.

### Tactic fields

- **`why_it_works`**: one paragraph on the cause, in terms the reader can apply to their product. The summary already said what it brings, so start from why that happens: what the user or platform does, and what changes.
- **`flow`**: only for a real multi-stage funnel or loop, and only if it says more than the paragraph.
- **`proof`**: every row is someone using this tactic, results first, then `reference` rows. `metric` is a result of this tactic; never put a site's overall traffic there. Report what the site actually did, even where your steps improve on it. A background fact about a platform goes in `why_it_works` or a `caution`.
- **`comparison_table`** (either type): only for real benchmarks or option trade-offs found in the sources. Its numbers are not repeated in `proof`.
- **`how_to.prerequisites`**: tools, accounts or permissions needed, not the audience again.
- **`how_to.steps`**: each starts with an action and carries its own `examples`: a `snippet` to copy, or a `compare` when the wrong version is a common mistake. Merge a step that only measures into `first_test`, or into the last step when there is no `first_test`.
- **`how_to.checks`**: optional checks for a coding assistant; not shown on the page.
- **`first_test`**: one small trial, the line for scaling up and the line for stopping. Leave it out for compliance, architecture or one-time setup where a trial makes no sense.

### Claim check fields

- **`claim_verdict.statement`**: the belief in the words people use.
- **`claim_verdict.reasoning`**: what is true and why the belief fails, in one sentence that says more than the title. The page shows the two side by side, so do not write the verdict as a word such as "false".
- **`proof`**: one row per piece of evidence, with the numbers; `cautionary` speaks against the belief, `positive` for it, `reference` is a rule or page without a result. One site can be the evidence as long as the belief is held across the market.
- **`claim_verdict.exceptions`**: where the belief or the metric is still useful.
- **`at_a_glance.best_for`**: who tends to make this mistake. Shown in the list and used for matching, not on the page itself.

### Status

Use `contested` only when sources disagree about the tactic as you wrote it. If you rewrote it to avoid the disputed part, it is `active`.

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

A tactic:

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
    "People who type an exact task into search want it done now and leave generic pages. A working tool on the landing page finishes the task, then introduces the product while they are still there [Inference]."
  ],
  "proof": [
    {
      "subject": "example-calc.com", "host": "example-calc.com", "outcome": "positive",
      "metric": "+34% organic sign-ups in six weeks",
      "takeaway": "Replaced static guides with calculator pages. Time on page doubled, and paid conversion stayed flat [R1]."
    }
  ],
  "how_to": {
    "prerequisites": "Ten long-tail task queries with clear inputs",
    "steps": [
      { "title": "Build one tool per query", "detail": "Put `<div data-calc></div>` above the fold with working defaults and no login.", "caution": "Vary the inputs or the output logic on each page; pages that only swap a word rarely get indexed." },
      { "title": "Offer the product on the result", "detail": "Place one next step under the computed output.",
        "examples": [{ "kind": "snippet", "label": "Button copy", "text": "Save this result and track it monthly", "style": "prose" }] },
      { "title": "Link the tools to each other", "detail": "Under each result, link the two tools people need next, and list every tool in one sitemap." }
    ],
    "checks": [{ "what": "Works without an account", "verify": "Open in a private window and finish one calculation in under 15 seconds." }]
  },
  "first_test": {
    "experiment": "Publish three tool pages and watch them for 30 days.",
    "pass_signal": "At least 2% of finished calculations click through [Inference]",
    "kill_criteria": "Below 0.5%, or fewer than two pages indexed [Inference]"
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

A claim check:

```json
{
  "entry_kind": "claim_check", "knowledge_status": "active", "evidence_level": "L2",
  "tags": ["analytics"],
  "at_a_glance": { "best_for": "Teams that report page views as growth" },
  "claim_verdict": {
    "statement": "More page views mean the product is growing",
    "verdict": "contradicted",
    "reasoning": "Page views count loads, so one confused visitor can add ten",
    "exceptions": "Page views still help size ad inventory and spot broken pagination."
  },
  "proof": [
    { "subject": "example-app.com", "host": "example-app.com", "outcome": "cautionary", "metric": "Views +60%, sign-ups -4%", "takeaway": "A redesign split one page into five. Views rose the same week and sign-ups fell [R1]." }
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

Read the draft top to bottom as someone who never saw the source, and fix every "yes":

1. Is any point made twice? Keep the one in its home from the table in section 4.
2. Does any sentence talk about what is missing, unproven, suggested or still to do?
3. Does any step tell a story about a site instead of giving an action?
4. Does any sentence only make sense if you saw the source or this chat?
5. Is there anything to carry out in a claim check?
6. Did the validator return `TRIM_TEXT` or `TRIM_LIST`?
7. Read as a whole, does any statement contradict another one, or a source it cites? Check the entire entry, not only what you changed.
