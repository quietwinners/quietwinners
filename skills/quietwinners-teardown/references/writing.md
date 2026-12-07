# Writing method

A teardown draft goes to a founder, builder, or operator deciding whether a site's demand is real, how it grew and makes money, and whether to build something adjacent, and is saved privately to their Quiet Winners My teardowns library. Read this file in full before planning figures or drafting prose.

## Report structure

### One-page conclusion (`one_pager`)

Required whenever saving (`dry_run: false`). Because the same block renders on the web, in MCP responses, and in email in a fixed layout, `headline` plus all five fields combined must stay within **200 words in English** or **400 characters in Chinese** (exceeding this fails with `DRAFT_HARD_LIMIT_EXCEEDED`).

Write `headline` as one sentence and each field in one or two sentences, grounded in these dossier questions:

| Field | What it covers | Source questions |
|---|---|---|
| `why_it_grew` | Primary growth engine and time to traction | `engine.primary`, `traction.time` |
| `channels` | Traffic scale and acquisition mix | `traffic.visits`, `traffic.channels` |
| `revenue` | Revenue level and verification basis | `revenue.fact` |
| `time_to_build` | Effort to ship a paid first version | `build_time.estimate` |
| `main_risk` | Single biggest dependency or risk | `top_dependency.fact` |

- The web page displays headline metrics (traffic, revenue range) from the dossier next to `one_pager`. Do not waste the five fields reciting raw numbers—explain *why* it grew, *through what* channels, and *how far* each claim is verified.
- State whether revenue is verified, self-reported, or estimated once in `one_pager.revenue`; do not repeat that caveat throughout the report.

### What each mode submits

- **`quick`**: `one_pager` only; omit `chapters` and `figures`.
- **`find-a-direction`**: `one_pager` plus the deeply researched chapters—typically `demand`, `growth`, `entry`, `playbook`, and `build` (plus any chapter upgraded by `focus` or `units`). Write only sections backed by deep findings, and omit any chapter without deep conclusions.
- **`full`**: `one_pager`, all six chapters in standard order, and `include_scorecard: true` (the server renders the five-dimension scorecard from `scores` findings; do not repeat scores in prose).
- **Scoped plans (`focus` or extra `units`)**: Submit `one_pager` plus only the chapters with substantive findings.

### The six chapters

Use standard `key` values and English titles (or natural equivalents in `language`) so My teardowns matches official report layout. Each chapter takes `key`, `title`, optional `subtitle` (one short sentence stating the chapter's conclusion), and ordered `sections[]`. Each section takes a short `heading`, `body` (paragraphs, bullet lists, and bold emphasis only—no Markdown headings or tables inside `body`), and optional one-sentence `takeaway`.

| `key` | View id | Title | Questions answered | Dossier units / questions |
|---|---|---|---|---|
| `overview` | `chapter-overview` | Product and team | When and where did it launch, and how did early users react? Did it pivot or inherit an older domain's traffic? Who built it, what edge did they bring, and can the team sustain its pace? | `origin`, `team` |
| `demand` | `chapter-demand` | Users and revenue | Who uses it, when, and what does it replace? Is usage real, what do users say, and do they stay? How does it price, where does the free tier stop, and what revenue evidence exists? | `audience`, `usage`, `pricing`, `revenue_claims`, `revenue` |
| `growth` | `chapter-growth` | Growth | How large is traffic, how is it trending, and where does it come from? Which tactics drive visits, and when were they last confirmed to work? How do visitors convert, and how fast did traction arrive? | `traffic`, `playbook`, `conversion`, `engine`, `traction` |
| `entry` | `chapter-entry` | Market and competition | How did the category form, and why now? What trade-offs separate the 3-5 alternatives a buyer actually compares? Why do users switch away or stay? | `category`, `rivals`, `traffic.rivals` |
| `playbook` | `chapter-playbook` | Lessons and opportunities | Which tactics are worth borrowing, under what conditions, and can a newcomer meet them? Which should be skipped? What entry angles exist, what did checks show, and which direction wins? | `playbook`, `deps`, `team.unfair_edge`, `directions`, `direction_verdict` |
| `build` | `chapter-build` | Build a first version | What does this first version build, and how does it relate to the original site? What starter prompt kicks it off? How do you build it, where are the blockers, and where do first users come from? | `product`, `hands_on`, `build`, `build_time` |

### Fixed section order for `playbook` and `build`

The labels below specify the **content order**, not literal heading text—still write every section's `heading` as a short conclusion clause following Rule 8:

- **`playbook`**: (1) Worth borrowing (tactics plus conditions required); (2) Not worth borrowing (failed paths or fragile dependencies); (3) Other angles (other ideas worth noting); (4) Where to enter (always last: evaluated directions and verdict, closing with one sentence naming the direction `build` executes).
- **`build`**: (1) Entry angle (what this version builds and how it differs—name it in the chapter `subtitle` and first sentence); (2) Starter prompt (written by the reader to their AI coding assistant in first person, `I`); (3) Build steps; (4) Blockers; (5) First users.

## Writing rules

Each rule gives the rule, its reason, and an illustrative Bad/Good pair using fictional reserved domains (example.com, rival.example). When an edge case arises, decide from the reason.

### 1. Explain the site for a first-time reader

- **Rule**: In the opening and `overview`, state what the site does and how it produces its output before analyzing tactics. Add only background needed to understand the product—no broad industry essays.
- **Why**: Most readers have never heard of the site; niche tools make no sense if you open with insider shorthand.
- **Bad** *(illustrative)*: "example.com captures long-tail seed-code searches through 4,000 programmatic biome pages [e12]."
- **Good** *(illustrative)*: "example.com lets sandbox-game players paste a world seed and preview where rare biomes spawn before starting a map [e2]; it captures search demand through 4,000 programmatic biome pages [e12]."

### 2. Cite changing facts; leave timeless common knowledge uncited

- **Rule**: Timeless facts any reader can verify quickly—where a city is, what a famous company is known for, standard technical or genre terms—need no evidence id. Every mutable state does: beta vs. live status, rankings, user or visit counts, prices, revenue, and recent events. If common knowledge conflicts with the dossier, follow the dossier.
- **Why**: Citing every line attaches irrelevant ids to basic context or pushes writers to skip background readers need.
- **Bad** *(illustrative)*: "example.com converts SVG—a vector graphics format [e14]—into CAD files, and its web app is currently in public beta with 40,000 monthly visits."
- **Good** *(illustrative)*: "example.com converts SVG (a vector graphics format) into CAD files [e2]; the web app is still in public beta [e3] and draws about 40,000 monthly visits [e14]."

### 3. Write only for the reader

- **Rule**: Keep every sentence's subject on the site or what the reader can use. Never report research process ("blocked us", "could not sign in", "not checked"), internal judgment rules, or sampling mechanics ("detected in our crawl", "sample of 30", "top 30 results"). Put needed qualifiers directly on the number in reader terms: "self-reported", "estimated", "no public data", or "at least 30".
- **Why**: Process logs report what an investigator did rather than what the business does, and read like internal notes.
- **Bad** *(illustrative)*: "We could not get past the login wall to check checkout, and our sample of the top 30 reviews detected 22 billing complaints [e19]."
- **Good** *(illustrative)*: "Checkout requires an account before showing tax totals [e18]. Public review threads include at least 22 billing complaints [e19]."

### 4. Headline: real contrast only, include revenue when known

- **Rule**: Pair two facts readers do not expect together—often modest traffic alongside real revenue. If no real contrast exists, state plainly what the site does and earns instead of forcing drama. Include revenue whenever known. Leave verification qualifiers ("about", "estimated", "self-reported") out of `headline` and state them on first mention in `one_pager.revenue` and prose. Three hard lines: (1) every fact and number must be in the dossier—never count funding as revenue, label monthly as annual, or round upward; (2) never attach an unverified negative label to a real company; (3) never promise earnings.
- **Why**: A headline has one job—earn the next sentence. Forced contrast and hedge-cluttered headlines get skipped.
- **Bad** *(illustrative)*: "An estimated ~$12K/month self-reported hidden gem that anyone can copy for easy passive income."
- **Good** *(illustrative)*: "example.com turns spreadsheets into print-ready labels and brings in $12,000 a month on 18,000 monthly visits."

### 5. Cut defensive filler

- **Rule**: Cut prose written only to sound careful: pre-empting unlikely misreadings, repeating verification status after stating it once, tagging estimates "for reference only", ending sections with "remains to be seen", or standalone gap-only sentences. Mention a gap only when it changes the section's conclusion, in one short clause: "no public X found" (searched and absent) or "X is currently unknown" (not verified).
- **Why**: Readers want clear facts and judgment; repeated hedging reads defensively and buries the point.
- **Bad** *(illustrative)*: "Note that this revenue figure is only an estimate provided for reference only; exact payment records are not public, so actual earnings may differ and remain to be seen [e21]."
- **Good** *(illustrative)*: "Estimated revenue is $8,000-$14,000/month from traffic and tier prices, though checkout conversion is unknown [e21]."

### 6. Address the reader by chapter role

- **Rule**: In English, use third person in `one_pager` (including `headline`) and in `overview`, `demand`, `growth`, and `entry`, naming concrete roles ("users", "teachers", "designers") rather than "you". Switch to direct address ("you" and imperatives) in `playbook` and `build`. Never write "the reader"—it reads like a textbook or translation. In Chinese, avoid the second-person pronoun everywhere and use the plain noun meaning reader or builder. Exceptions in all languages: the starter prompt in `build` uses first person (`I`), and verbatim quotes keep their original pronouns.
- **Why**: Analytical chapters read sharper when detached; action chapters read clearer when spoken directly to the person acting.
- **Bad** *(illustrative, in `demand`)*: "When you visit example.com, the reader immediately notices that you must pay after three exports [e9]."
- **Good** *(illustrative, in `demand`)*: "New users hit the paywall after three exports [e9]." *(In `build`)*: "Ship one export template and add a usage meter before building team accounts."

### 7. Describe product experience as input, output, and paywall

- **Rule**: State what users enter, what they get back, how good the output is, how much is free, and where payment starts. Omit login walls, sign-up forms, verification-email waits, and click-by-click UI step lists. Single exception: when requiring an account *is* the acquisition or monetization tactic (such as gating downloads behind an email), state it in one sentence as product design.
- **Why**: Readers care about value delivery and monetization friction, not sign-up choreography.
- **Bad** *(illustrative)*: "After clicking Sign Up, entering an email, waiting two minutes for a confirmation link, and closing a welcome modal, the dashboard opened [e27]."
- **Good** *(illustrative)*: "Users upload a receipt photo and get a categorized CSV in seconds; three exports are free, and the fourth triggers an email gate and a $15/month paywall [e27]."

### 8. Write chapter subtitles and section headings as short clauses

- **Rule**: Write every chapter `subtitle` and section `heading` as a short subject-verb or verb-object clause stating the takeaway. Avoid stacked nouns, "A and B" topic labels, and metaphorical phrases. Keep them within the draft check hard limits—**60 characters in English** and **14 characters in Chinese** (`DRAFT_HARD_LIMIT_EXCEEDED`, with `lengths[].hard_limit` from `dry_run` authoritative; exceeding the 80-character schema ceiling fails earlier with `INVALID_ARGUMENTS`).
- **Why**: Tight noun phrases collapse into vague labels or compressed jargon first-time readers cannot decode.
- **Bad** *(illustrative)*: "Traffic channels and monetization synergy" / "Pricing overview"
- **Good** *(illustrative)*: "Template pages drive 70% of visits" / "Annual plans fund paid search"

### 9. Treat translation as native writing

- **Rule**: When rendering source phrasing or takeaways into the target language, write how a native speaker would naturally put it. Keep facts, numbers, evidence ids, and `[fig:id]` pointers unchanged; restructure clauses freely.
- **Why**: Literal clause-by-clause rendering carries unnatural word order and dead metaphors native readers spot immediately.
- **Bad** *(illustrative)*: "Under the background of growing AI demand, the site realized rapid traffic growth by seizing the dividend of template keywords [e11]."
- **Good** *(illustrative)*: "example.com grew fast by ranking template pages as AI search demand took off [e11]."

### 10. Write directly in the target language from facts

- **Rule**: Most dossier findings are stored in English. Extract the verified facts and write directly in `language`—never draft in English first and translate line by line.
- **Why**: Translating finding statements line by line produces stiff prose and leaks research shorthand into the report.
- **Bad** *(illustrative)*: "Usage evidence shows persistent weekly workflow on Reddit with self-reported churn complaints on annual auto-renewal [e16]."
- **Good** *(illustrative)*: "Reddit users return to example.com weekly for client reports, though several complain about surprise annual renewals [e16]."

### 11. Make numbers comparable

- **Rule**: Put compared figures on the same unit and period. State month vs. year explicitly, and separate annual-billed monthly equivalents from annual totals. Keep currencies in their source currency without converting. Do not compare figures measured under different definitions; if unavoidable, explain the difference.
- **Why**: Readers price products and size markets from these numbers; mixed periods or definitions distort decisions.
- **Bad** *(illustrative)*: "example.com costs $12 while rival.example costs $180, making example.com much cheaper [e8, e24]."
- **Good** *(illustrative)*: "example.com charges $12/month billed annually ($144/year), versus $180/year at rival.example [e8, e24]."

### 12. Label estimates clearly, once

- **Rule**: On the first prose mention of an estimated number, state in one sentence that it is an estimate and how it was derived. Do not repeat the caveat on later mentions.
- **Why**: Omitting the label treats estimates as fact; repeating it adds clutter (Rule 5).
- **Bad** *(illustrative)*: "Revenue is $24,000/month [e20]." *(Or repeating "estimated revenue" four times in three paragraphs.)*
- **Good** *(illustrative)*: "Revenue is estimated at $18,000-$30,000/month from monthly visits, the $19 Pro tier, and typical self-serve conversion [e20]. Even the low end covers a solo founder's costs."

## Lengths

### Hard limits and soft limits

1. **Schema ceilings (`INVALID_ARGUMENTS`)**: Tool input schemas enforce hard character maximums such as 80 chars on `title`, `subtitle`, and `heading`; exceeding them fails parameter validation before draft checks run.
2. **Draft hard limits (`DRAFT_HARD_LIMIT_EXCEEDED`)**: `one_pager` combined (200 words EN / 400 chars ZH) and chapter subtitles and section headings (60 chars EN / 14 chars ZH). Going over blocks saving; treat `lengths[].hard_limit` from `dry_run: true` as authoritative.
3. **Chapter soft limits (`SOFT_LIMIT_EXCEEDED`)**: Overages warn in `dry_run` without blocking save.
4. **Runaway ceiling**: Exceeding 5x a chapter's soft limit fails validation to block accidental note dumps.

Why soft limits on chapters: hard rejections force full rewrites that burn model quota, so hard limits apply only where overflow breaks layout.

### Reference chapter targets

Treat `lengths` returned by `save_teardown_report` (`dry_run: true`) as authoritative (`path`, `count`, `unit` as `words` or `chars`, `soft_limit`, `hard_limit`). Use this table only as a drafting guide:

| Chapter (`key`) | English guide | Chinese guide |
|---|---:|---:|
| `overview` | ~900 words | ~1,400 chars |
| `demand` | ~975 words | ~1,500 chars |
| `growth` | ~1,040 words | ~1,600 chars |
| `entry` | ~975 words | ~1,500 chars |
| `playbook` | ~1,690 words | ~2,600 chars |
| `build` (incl. starter prompt) | ~2,400 words | ~3,700 chars |

### What to cut first

When `SOFT_LIMIT_EXCEEDED` fires, trim in order: (1) prose repeating numbers obvious in a figure; (2) defensive filler (Rule 5); (3) background that does not change the conclusion.

## Figures and how prose uses them

### Workflow: settle all figures before drafting prose

1. Fetch findings view by view with `get_site_dossier` (`views`, `detail: "findings"`), paginating until `next_cursor` is `null`.
2. Plan every figure for the whole report: `id`, `chapter`, `kind`, `title`, and kind-specific fields (`block`, `columns`, `rows`, `relation`, `ops`, `refs`, optional `takeaway`).
3. Call `save_teardown_report` with `plan_id`, `idempotency_key`, `dry_run: true`, and `figures` only (if `pending`, retrieve via `get_task_result`). The server resolves references, checks duplicates and ids, and returns `figures[].shows` (resolved labels, values, and sources).
4. Draft `one_pager` and `chapters` against those resolved `shows` outputs. Do not edit figures during drafting.
5. Run a full `dry_run: true` check on all fields to verify citations, `[fig:id]` pointers, and lengths. Fix `errors`, review `warnings`, then save with `dry_run: false` and the same `idempotency_key`.

Why figures first: drafting prose first produces paragraphs that mostly recite chart values; locking resolved `shows` data upfront lets prose focus on explanation.

### Choosing the right figure

- **Draw each data set once**, in the chapter where it matters most; cite `[fig:id]` in later chapters instead of redrawing.
- **Chart over table, table over prose list** when comparing sizes, reading trends, showing shares, or contrasting two sides.
- **Skip figures for one or two numbers**—put them inline in prose.
- **Check `auto_data` before adding a `data_block`**: include a server block only when `get_site_dossier` reports `status: "ok"` for that question, or it renders empty.

| Data shape | Use `kind` | Avoid |
|---|---|---|
| Time series (monthly site visits; other sequences) | `data_block` (`block: "traffic-block"`) for site visits; `line` for other series | Listing 12 months in a `table` |
| Composition, 2-7 parts (channels, revenue mix) | `share` (ring chart) | A string of percentages in prose |
| Rankings / size comparisons (keywords, rivals, competing estimates) | `bars`, largest to smallest | Prose lists; mixing definitions |
| Before/after or two-point shifts (price changes, two snapshots) | `change` | Putting "50% -> 90%" in a KPI card |
| Small set of core metrics | `kpis` | Burying metrics in prose |
| Multi-field details | `table` | Forcing multi-column rows into a chart |
| Evaluated tactics or channels | `table` with row `verdict` (`strong`, `partial`, `weak`, `none`, `stopped`, `not_tried`), sorted by effectiveness | Leaving verdicts only in prose |
| Conflicting / two-sided evidence | `bull_bear` with `relation` (`claim_vs_record`, `promise_vs_terms`, `for_vs_against`, `can_vs_cannot`, `option_vs_option`) | Tangling both sides in one paragraph |
| Verbatim quotes (reviews, founder posts, ad copy) | `quotes` with evidence ids in `refs` | Scattering unattributed excerpts |
| Computed metrics (visits * conversion * price) | `calc` with inputs in `rows` and operators (`+`, `-`, `*`, `/`) in `ops`; evaluated strictly left to right (no parentheses or precedence) | Computing silently in prose |
| Hands-on product flow (input, output, paywall) | `probe_log`, one step per row with `result` (`match`, `mismatch`, `untested`); omit sign-up/login | Screenshot walls |
| Build roadmap | `build_plan`, one step per row with `step` (`work`, `wait`, `gate`) | Walls of text |
| Server-captured public page screenshots | `screenshot` with evidence ids in `refs` | Local host screenshots |
| Ad creatives or app-store assets | `media` with server-downloaded asset evidence ids in `refs` | Local uploads |
| Search, page clusters, ads, or product panels | `data_block` with `block`: `seo-panel`, `cluster-panel`, `ads-panel`, or `product-panel` | Retyping panel data into a `table` |

### Numbers by reference only

- Each cell in `rows[].cells` sets either `ref` (numbers and server-backed values) or `text` (non-numeric labels)—never both, and never raw numbers in `text`.
- Embed full panels with `kind: "data_block"` and `block`. For a single number in a cell, prefer an evidence id (`e12`) or finding id (`f:finding_id`); when referencing a data question's latest dossier value directly, use `b:<question id>` or `b:<question id>.<field>` (with field names from the registry answer format). List-valued data questions cannot go in a cell `ref`—put them in figure-level `refs` so the server expands them into rows.
- The server resolves every number with its verification status (verified, self-reported, or estimated) and renders badges and footnotes automatically. Do not write "estimated" or "self-reported" inside figure titles, labels, or `text` cells.
- For derived numbers (totals, shares, growth rates), use `kind: "calc"` so the server computes them from dossier references; do not ask the main agent to record a new finding mid-draft. If a required derived number cannot be expressed with `calc` and is missing from the dossier, leave it out and report the gap.
- **Why**: copying series introduces transcription errors and burns context; reference-backed figures always match the dossier.

### Figure text and size limits

- **`title`**: Short and conclusion-style—state the point the figure makes rather than its topic (write `"Search brings most of the visits"`, not `"Monthly visits chart"`), and avoid putting raw numbers in titles.
- **`takeaway`**: Optional (up to 200 chars); add only when the title cannot carry the full "so what?".
- **Caps**: Row `label` <= 60 chars; `columns[]` <= 40 chars; `text` cell <= 80 chars; `title` <= 80 chars (prefer section-heading brevity); <= 8 columns and <= 30 rows per figure; <= 40 figures per report. Hitting caps means a figure tries to say too much—split it or drop low-signal rows.

### Pairing prose with figures

- Cite a figure as `[fig:id]` (using `figures[].id`). The web page inserts each figure right after the paragraph that cites it first, so place that first `[fig:id]` where readers should see the figure.
- Use prose only for what the figure cannot show: *why* it happened, *what it means* for the reader, and *what premise* would change the conclusion.
- Do not narrate obvious trends (such as a rising monthly visit line). Translate abstract panels (such as search rankings or page clusters) in one plain sentence explaining what they prove.
- Numbers in prose still need evidence ids; when referring to a figure that already displays the number, point to `[fig:id]` instead of repeating it.
- **Why**: readers already see the figure below the paragraph; reading its numbers aloud wastes their time.

### Where images come from

- Use only server-captured assets: automatic homepage and pricing screenshots after confirm; public page screenshots queued during research (`screenshot: true`); and ad creatives or app-store screenshots downloaded with automatic data.
- Never submit local host screenshots. Describe hands-on browser tests in words using `probe_log`.
- **Why**: local captures do not persist reliably across hosts and can leak private account details from logged-in sessions.

## Citing evidence

### Syntax and placement

- Single source: `[e12]`. Multiple sources: `[e12, e15]`, never `[e12][e15]`.
- Every factual sentence needs at least one evidence id. Consecutive sentences from the same source may share one citation on the last sentence. Skip pure transitions and timeless common knowledge (Rule 2).

### What the server checks

`save_teardown_report` checks four things: (1) every cited evidence id exists for this site; (2) every factual sentence has a citation; (3) prose numbers match cited evidence or findings, with tolerance for unit scaling (`K`, `M`, `B`, and Chinese ten-thousand / hundred-million units), rounding within ±5%, and monthly-to-annual ×12 conversion; (4) every `[fig:id]` resolves to a figure in `figures`.

Numeric mismatches warn (`NUMBER_MISMATCH`) rather than reject. Review each flagged passage once and fix the number/citation or verify why the phrasing legitimately differs.

### No facts outside the dossier

Never introduce a fact missing from the dossier; report gaps to the main agent so they can be verified and recorded first. Why: the dossier is the durable record reused later, and the server cannot verify prose-only facts.

### Handling quotes

Put verbatim original-language quotes inside `quotes` figures (via `refs`). In prose, paraphrase into `language` with an evidence id rather than pasting foreign-language blocks.

## Language notes

### Choosing the language

Set `language` to a BCP 47 tag matching the user's language (`en`, `zh-Hans`, etc.). The web UI directly supports English and Chinese; other languages follow Rules 9 and 10.

### English drafts

- Use chapter-based address (Rule 6): third person with concrete nouns in `one_pager` (including `headline`) and `overview`/`demand`/`growth`/`entry`; direct `you` and imperatives in `playbook` and `build`; never `the reader`.
- Format money in standard shorthand (`$53K/month`, `$1.2M/year`).
- Write subtitles, headings, and figure titles as short verb-driven clauses (Rule 8).

### Chinese drafts

- Never use the second-person pronoun; refer to the audience with the plain noun for readers or builders.
- Keep chapter subtitles and section headings within 14 characters.
- Avoid coined compressed compounds and four-character metaphorical phrases that first-time readers cannot decode; write direct subject-verb clauses instead.
- Express large figures in standard ten-thousand and hundred-million units, rounded cleanly.
- Use standard full-width Chinese sentence-ending punctuation.

### Both languages

- Replace internal research shorthand from findings with plain phrasing any reader understands.
- Keep proper nouns—product names, platform names, and personal names—in their original spelling.
