# Writing method

A teardown report helps a founder, builder, or operator judge whether a site's demand is real, how it grew and earns money, and whether it is worth building something similar. Saved reports live privately in Quiet Winners **My reports**. Read this file in full before planning figures or drafting prose.

## Report structure

### One-page conclusion (`one_pager`)

Required to save. Because `one_pager` appears on the web, in MCP responses, and in email, `headline` plus all five fields combined must stay within the hard limit in Limits by language (**200 words** in English). Bracketed evidence IDs (`[e12]`, `[e12, e15]`) do not count toward the limit.

Keep `headline` under 20 words and each field to one sentence of about 30 words (30 and 65 characters in Chinese, 50 and 80 characters in Japanese, 15 and 22 words in Korean; see Limits by language for Spanish and Portuguese). Check `one_pager` alone with `save_teardown_report` before drafting chapters:

| Field | What it covers | Source questions |
|---|---|---|
| `why_it_grew` | Main growth engine and time to traction | `engine.primary`, `traction.time` |
| `channels` | Traffic scale and acquisition mix | `traffic.visits`, `traffic.channels` |
| `revenue` | Revenue level and how well it is backed | `revenue.fact` |
| `time_to_build` | Effort to ship a paid first version: how long a coding assistant works and how long the person does, never added up | `build_time.estimate` |
| `main_risk` | Single biggest dependency or risk | `top_dependency.fact` |

- Cite `[e12]` or `[e12, e15]` on every factual sentence in the five fields; leave IDs out of `headline` and `[fig:...]` out of `one_pager`.
- Key numbers already sit beside `one_pager` on the web, so focus on *why* it grew, *which* channels worked, and *how firm* revenue is instead of reciting raw figures.
- State revenue basis (verified, self-reported, or estimated) once in `one_pager.revenue`; do not repeat that label later.

### Words for key facts and scores (`cover_lines`, `score_basis`)

The report opens with key facts and, in `full`, the scorecard. Findings hold research shorthand, so you supply the words, in `language`:

| Field | What it says | Source question |
|---|---|---|
| `cover_lines.growth_engine` | What brings most of the growth | `engine.primary` |
| `cover_lines.top_dependency` | What the site depends on most | `top_dependency.fact` |
| `cover_lines.funding` | How the site is funded | `team.funding` |
| `score_basis.demand`, `growth`, `entry`, `playbook`, `build` | Why the dimension got its score | `scores.*` |

- Cover lines: a few plain words (about 8, or 14 characters in Chinese and 25 in Japanese), not a sentence, no evidence IDs. Skip a line whose question has no answer.
  - Bad: "seo-led: programmatic tool pages (~76% organic)". Good: "Free converter pages that rank on Google".
- Score basis: one or two sentences with the facts behind the score, cited with `[e12]`. Leave out the score, rubric wording, and question names.
  - Bad: "Tier 4 on `usage.evidence`; persistence unverified [e20]." Good: "Bakeries pay for it and praise it on forums, but nothing public shows how many renew [e20, e28]."

### Key moments (`timeline`)

In `full` teardowns and whenever `overview` is written, pass 3-12 chronological milestones in `timeline` to draw the color-coded vertical **Key moments** timeline at the top of `overview` (or the first chapter): `date` (`YYYY`, `YYYY-MM`, or `YYYY-MM-DD`; omit only when unknown and set `timing_note` with no IDs/figures), `kind` (`identity` domain/ownership, `product` launch/pivot/pricing, `deal` funding/M&A, `growth` traffic/viral/channel, `public` press/legal/outage), one-sentence `event` in `language` (no `[fig:...]`), and `refs` (`["e4"]`). Skip repeating the same milestones in an `overview` table.

### What each mode submits

- `quick`: `one_pager` and `cover_lines` only.
- `find-a-direction`: `one_pager`, `cover_lines`, and deeply researched chapters (`demand`, `growth`, `entry`, `playbook`, `build`, plus `focus` chapters; add `timeline` if `overview` is included).
- `full`: `one_pager`, `cover_lines`, `timeline`, all six chapters, and `include_scorecard: true` with `score_basis` (never repeat scorecard numbers in prose).
- `focus`-only plans (no `mode`) do not save a report; close with `confirm_teardown_plan` (`action: "complete"`).

### The six chapters

Use standard `key` values and English titles (or natural equivalents in `language`). Each chapter takes `key`, `title`, optional `subtitle`, and ordered `sections[]`. Each section takes a short `heading`, `body` (paragraphs, bullet lists, and bold emphasis only; no Markdown headings or tables inside `body`), and optional one-sentence `takeaway`. Text readers copy whole, such as the starter prompt, goes in a fenced code block.

| `key` | View id | Title | Questions answered | Site research units / questions |
|---|---|---|---|---|
| `overview` | `chapter-overview` | Product and team | Launch, early reaction, pivot or inherited domain? Who built it, what edge they had, and can they keep shipping? | `origin`, `team` |
| `demand` | `chapter-demand` | Users and revenue | Who uses it and what it replaces? Real usage, user feedback, retention? Pricing, free limits, and revenue proof? | `audience`, `usage`, `pricing`, `revenue_claims`, `revenue` |
| `growth` | `chapter-growth` | Growth | Traffic scale, trend, and sources? Which tactics still pull visits? Conversion path and time to traction? | `traffic`, `acquisition`, `conversion`, `engine`, `traction` |
| `entry` | `chapter-entry` | Market and competition | How the category formed and why now? Trade-offs across 3-5 real alternatives? Why users switch or stay? | `category`, `rivals`, `traffic.rivals` |
| `playbook` | `chapter-playbook` | Lessons and opportunities | Worth copying, and under what conditions? What failed or is fragile? Entry angles, checks, and winning pick? | `acquisition`, `deps`, `team.unfair_edge`, `directions`, `direction_verdict` |
| `build` | `chapter-build` | Build a first version | What this version builds and how it differs? Starter prompt, build steps, launch blockers, and first users? | `product`, `hands_on`, `build`, `build_time` |

### Fixed section order for `playbook` and `build`

The labels below define section order, not literal heading text. Write every section `heading` so a reader scanning the page gets the point (Rule 8):

- `playbook`: (1) Worth borrowing (tactics plus conditions); (2) Not worth borrowing (paths that failed or depend on hard-to-copy edges); (3) Other angles (ideas worth noting); (4) Where to enter (always last: weighed directions and final pick, ending with one sentence naming the angle `build` carries out).
- `build`: (1) Entry angle (what this version builds and how it differs; state it in the chapter `subtitle` and first sentence); (2) Starter prompt (written to an AI coding assistant in first person, `I`, whole in one fenced code block so readers can copy it with one click; no evidence IDs or figures inside, cite its facts in the prose around it); (3) Build steps; (4) Blockers; (5) First users.

## Writing rules

Each rule gives the point, why it matters, and a fresh Bad/Good example using reserved domains (`example.com`, `rival.example`). Judge edge cases by the reason, not by rigid word matching.

### 1. Explain the site for a first-time reader

- Rule: In the opening and `overview`, say what the site does and what output it produces before analyzing growth tactics. Keep only background needed to understand the product; skip broad industry essays.
- Why: Most readers have never heard of the site, so tactics make no sense until they know what it sells.
- Bad: "example.com wins commercial-kitchen searches with 1,200 programmatic allergen pages [e12]."
- Good: "example.com lets small bakeries paste a recipe and print FDA-ready nutrition and allergen labels [e2]; it draws search traffic from 1,200 ingredient-specific label pages [e12]."

### 2. Cite changing facts; leave timeless common knowledge uncited

- Rule: Common facts any reader can check quickly (where a city is, what a famous company makes, standard file formats or genres) need no citation. Facts that can change always do: beta vs. live status, rankings, traffic or user counts, prices, revenue, and recent events. If common knowledge conflicts with site research, follow site research.
- Why: Attaching IDs to basic definitions clutters the page and tempts writers to drop helpful context.
- Bad: "example.com exports WAV (a lossless audio format [e14]) stems and currently has a public desktop beta with 28,000 monthly visits."
- Good: "example.com exports WAV (a lossless audio format) stems for podcast editors [e2]; its desktop app is still in beta [e3] and the site draws about 28,000 monthly visits [e14]."

### 3. Write only for the reader

- Rule: Keep every sentence on the business or what the reader can act on. Leave out research-process notes ("blocked us", "could not log in", "not checked"), internal scoring rules, and sampling mechanics ("in our crawl", "sample of 30", "top 30 results"). Put qualifiers directly on the number in plain words: "self-reported", "estimated", "no public data", or "at least 30".
- Why: Readers want to understand the site, not read an investigator's work log.
- Bad: "We were stopped by a signup wall before seeing export pricing, and our sample of the top 30 forum threads detected 17 refund complaints [e19]."
- Good: "Export pricing appears only after account creation [e18]. Public forum threads mention at least 17 refund complaints [e19]."

### 4. Headline: real contrast only, include revenue when known

- Rule: Pair two facts that surprise together (often modest traffic beside steady revenue); otherwise state plainly what the site does and earns. Include revenue when known. Leave qualifiers ("about", "estimated", "self-reported") out of `headline` and state them once below. Never invent numbers, confuse funding with revenue, pass monthly as annual, round up, attach unverified negative labels, or promise earnings.
- Why: A headline earns the next sentence; hype and hedge-heavy lines get skipped.
- Bad: "A hidden-gem self-reported ~$9K/mo passive-income machine anyone can clone effortlessly."
- Good: "example.com generates custom funeral programs from family photos and earns $9,000 a month on 14,000 visits."

### 5. Cut defensive filler

- Rule: Cut sentences written only to sound careful: pre-empting unlikely misreadings, repeating verification status after stating it once, calling estimates "for reference only", ending sections with "remains to be seen", or standalone lines saying only that data is missing. Mention a gap only when it changes the section's conclusion, in one brief clause: "no public X found" (searched and absent) or "X is currently unknown" (unverified).
- Why: Hedging buries the point and slows down clear reading.
- Bad: "It is worth noting that these earnings are only an estimate for reference purposes; exact bank records are unavailable, so actual revenue may vary and remains to be seen [e21]."
- Good: "Estimated revenue is $11,000-$17,000/month based on visits and plan prices, though paid conversion is unknown [e21]."

### 6. Address the reader by chapter role

- Rule: Keep `one_pager` and `overview`, `demand`, `growth`, `entry` in third person in English, naming real roles ("users", "dentists") rather than "you". Switch to direct address ("you") in `playbook` and `build`. Never write "the reader". In Chinese, avoid the second-person pronoun everywhere and use a plain noun. Exceptions: `build` starter prompt uses `I`; quotes keep original pronouns.
- Why: Analytical chapters stay sharp at arm's length; action chapters read cleaner when spoken straight to the person building.
- Bad (`demand`): "When you open example.com, the reader sees you have to upgrade to export more than two schedules [e9]."
- Good (`demand`): "Dental office managers can export two shift schedules free; the third requires a paid plan [e9]." (`build`): "Ship one schedule export and a usage counter before building multi-clinic permissions."

### 7. Describe product experience as input, output, and paywall

- Rule: Say what users put in, what they get back, how good the output is, how much is free, and where payment starts. Skip signup forms, email-confirmation waits, and click-by-click UI walkthroughs. Only mention an account requirement when requiring an email *is* the growth or pricing tactic, in one plain sentence.
- Why: Readers care about what the product delivers and where it charges, not signup steps.
- Bad: "After clicking Get Started, entering an email, confirming a verification link, and dismissing the onboarding tour, the editor loaded [e27]."
- Good: "Users upload a floor-plan PDF and receive a clean SVG layout in under a minute; two exports carry a watermark, and clean files start at $19/month [e27]."

### 8. Write headings and subtitles that read naturally in the target language

- Rule: Every chapter `subtitle`, section `heading`, and figure `title` should tell a reader scanning the page what the point is, without vague topic labels ("Pricing overview", "Growth channels and monetization"), buzzwords, or metaphors. Follow each language's own natural heading habits — a short verb phrase, a compact noun phrase carrying the finding, or a plain spoken line — instead of forcing English clause order onto another language. Stay within the limits in Limits by language.
- Why: Generic labels hide the point, and forced sentence shapes read like machine translation in other languages.
- Bad: "Acquisition overview" / "Pricing and retention synergy"
- Good: "Comparison pages bring half the sign-ups" / "Half of sign-ups via comparison pages"

### 9. Rewrite ideas natively instead of translating line by line

- Rule: When working from source quotes or phrasing, write how a native speaker would actually explain it. Keep facts, numbers, evidence IDs, and `[fig:id]` pointers exact; rearrange sentences freely.
- Why: Word-for-word rendering carries stiff clause order and dead corporate idioms.
- Bad: "Under the background of rising compliance needs, the platform realized rapid growth by capturing the dividend of checklist queries [e11]."
- Good: "example.com grew quickly as small clinics searched for ready-made compliance checklists [e11]."

### 10. Draft directly in `language` from the facts

- Rule: Most site research findings are stored in English. Pull out the verified facts and write directly in `language`; never draft an English version first and translate it sentence by sentence.
- Why: Translating finding notes line by line leaks research shorthand and sounds unnatural.
- Bad: "Usage evidence shows recurring weekly workflow on Reddit with self-reported annual-plan billing friction [e16]."
- Good: "Pet sitters on Reddit return to example.com every week for booking calendars, though several complain about surprise annual renewals [e16]."

### 11. Make numbers comparable

- Rule: Put compared numbers on the same unit and period. Say month or year explicitly, and separate annual-billed monthly rates from annual totals. Keep amounts in their original currency without converting. Do not compare figures measured differently unless you explain the gap.
- Why: Readers size markets and set prices from these numbers; mixed periods skew decisions.
- Bad: "example.com costs $19 while rival.example charges $299, making it far cheaper [e8, e24]."
- Good: "example.com charges $19/month billed annually ($228/year), compared with $299/year at rival.example [e8, e24]."

### 12. Label estimates clearly, once

- Rule: On the first prose mention of an estimated number, note in one sentence that it is an estimate and how it was calculated. Do not repeat the caveat later in the chapter.
- Why: Leaving the label off treats guesses as facts; repeating it clutters every paragraph (Rule 5).
- Bad: "Revenue is $18,000/month [e20]." (Or repeating "estimated revenue" four times in three lines.)
- Good: "Revenue is estimated at $14,000-$22,000/month from monthly visits, the $24 Pro plan, and typical self-serve conversion [e20]. Even the bottom of that range funds a solo maintainer."

### 13. State causes only when the evidence shows them

- Rule: Credit a change for a result only when the source tests it or isolates it. When two changes happened together or a number stayed flat before and after, report the before-and-after facts plainly without claiming one move caused the shift.
- Why: Turning timing into proof misleads readers about which tactic is actually worth copying.
- Bad: "Adding live chat to the pricing page cut cancellations in half [e18]." *(when annual pricing also dropped that week and churn went from 6.0% to 5.4%)*
- Good: "The site added live chat the same week it cut annual prices; monthly churn moved from 6.0% to 5.4% the following month [e18]."

### 14. Say each point once and skip AI filler

- Rule: Give each slot one job: `one_pager` states the verdict, chapter `subtitle` states the chapter's main finding, `heading` signals the section's point, `body` carries the reasoning and proof, and optional `takeaway` adds a sharp closing line only when it says something new. Drop stiff "not X, Y" contrasts, forced three-item lists, repeated dash chains, and consulting buzzwords (`value proposition`, `actionable`, `robust`, `leverage`, `unlock`, `moat`, `synergy`, `game-changer`).
- Why: Restating the same line across fields pads the report and makes it read like generated copy.
- Bad: "Pricing is not about charging less, it is about unlocking a robust value proposition across onboarding, retention, and expansion."
- Good: "A $9 starter pack turns one-off wedding buyers into paying customers without asking for a subscription."

## Lengths

### Hard limits and soft limits

1. Schema ceilings (`INVALID_ARGUMENTS`): `title`/`heading` <= 80 chars, `subtitle` <= 120 chars, `takeaway` <= 400 chars.
2. Hard limits (listed in `errors`): `one_pager` combined (excl. `[e...]`), `subtitle`, and `heading` block save.
3. Soft limits (`SOFT_LIMIT_EXCEEDED`): chapter overages warn without blocking, and fail past 5x.

### Limits by language

Use the column for the draft's `language`. The first three rows are hard limits, the rest chapter targets; `lengths` in the reply to a check is authoritative.

| | English, others (words) | Spanish (words) | Portuguese (words) | Korean (words) | Japanese (chars) | Chinese (chars) |
|---|---:|---:|---:|---:|---:|---:|
| `one_pager` | 200 | 230 | 230 | 150 | 570 | 440 |
| `subtitle` (chars) | 90 | 90 | 90 | 52 | 45 | 14 |
| `heading` (chars) | 60 | 60 | 60 | 35 | 30 | 14 |
| `overview` | 900 | 1040 | 1040 | 660 | 2570 | 1980 |
| `demand` | 975 | 1130 | 1120 | 710 | 2780 | 2150 |
| `growth` | 1040 | 1210 | 1200 | 760 | 2960 | 2290 |
| `entry` | 975 | 1130 | 1120 | 710 | 2780 | 2150 |
| `playbook` | 1690 | 1960 | 1940 | 1230 | 4820 | 3720 |
| `build` (incl. starter prompt) | 2400 | 2780 | 2760 | 1750 | 6840 | 5280 |

When `SOFT_LIMIT_EXCEEDED` fires, cut in order: (1) prose repeating numbers already in a figure; (2) defensive filler (Rule 5); (3) background that does not change the conclusion.

## Figures and how prose uses them

### Workflow: check gaps, settle figures, then write prose

1. Call `get_site_research` (`site`, `plan_id`, `views`, `detail: "gaps"`) to check `coverage.missing` (`not_found` is not a gap). Return fillable missing questions to the main agent before drafting and re-dispatch with the same `idempotency_key`; note unfillable gaps briefly per Rules 3 and 5.
2. Fetch findings view by view (`detail: "findings"`), paginating until `next_cursor` is `null`.
3. Plan figures upfront and check them with `save_teardown_report` (`figures` only; poll `get_task_result` if `pending`). Lock figures from `figures[].shows`.
4. Add `one_pager`, `cover_lines`, `timeline` (when `overview` is in scope), `chapters`, and `score_basis` around `shows` to the same draft (`draft_id`), sending only what is new or changed, until `ok` and `complete` are `true`. Then save with only `plan_id`, `idempotency_key`, and the last `draft_id` (saving completes the plan; unaccepted plans return `PLAN_CLOSED`).

### Choosing the right figure

- Draw each dataset once in the chapter where it matters most; link `[fig:id]` inline elsewhere instead of redrawing.
- Prefer chart over table, and table over prose list, for trends, shares, or comparisons; skip figures for one or two numbers.
- Add a `data_block` only when every required question is `status: "ok"` in `auto_data`: `traffic-block` (`traffic.visits`; also channels, geo/device); `seo-panel` (`search.overview`; also rankings, backlinks); `cluster-panel` (`search.clusters`); `ads-panel` (`ads.libraries`); `product-panel` (no required app question; renders home/pricing screenshots plus store metrics, pricing, versions when an app exists).

| Data shape | Use `kind` | Avoid |
|---|---|---|
| Time series (monthly visits; other sequences) | `data_block` (`traffic-block`) for visits; `line` for other series | Listing 12 months in a `table` |
| Composition, 2-7 parts (channels, revenue mix) | `share` (ring chart) | A string of percentages in prose |
| Rankings or size comparisons (keywords, rivals, estimates) | `bars`, largest to smallest | Prose lists; mixing definitions |
| Before/after or two-point shifts (price changes, snapshots) | `change` with 2 `columns` ("before" first, "after" second) | Putting "50% -> 90%" in a KPI card |
| Small set of core metrics | `kpis` | Burying metrics in prose |
| Multi-field details | `table` | Forcing multi-column rows into a chart |
| Secondary chronological milestones (beyond `overview` `timeline`) | `table` with dates (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`, `Mon YYYY`, `Q1 2026`) in column 1 (`row.label`) — draws as a vertical timeline | Event names in `row.label` and dates in column 2 (falls back to a table) |
| Evaluated tactics or channels | `table` with row `verdict` (`strong`, `partial`, `weak`, `none`, `stopped`, `not_tried`), sorted by effectiveness | Leaving verdicts only in prose |
| Conflicting or two-sided evidence | `bull_bear` with `relation`, 2 `columns` (left = first side of `relation`), row `result` | Tangling both sides in one paragraph |
| Verbatim quotes (reviews, founder posts, ad copy) | `quotes` with evidence IDs in `refs` | Scattering unattributed excerpts |
| Computed metrics (visits * conversion * price, annualization) | `calc` (2-4 single-number `rows`, 1-3 `ops` left to right, named `result`) | Computing silently in prose |
| Hands-on product flow (input, output, paywall) | `probe_log`, one step per row with `result` (`match`, `mismatch`, `untested`); omit sign-up/login | Screenshot walls |
| Build roadmap | `build_plan`, one step per row with `step` (`work`, `wait`, `gate`) | Walls of text |
| Server-captured public screenshots or media | `screenshot` or `media` with server asset evidence IDs in `refs` | Local host screenshots or uploads |
| Search, page clusters, ads, or product panels | `data_block` (`seo-panel`, `cluster-panel`, `ads-panel`, `product-panel`) | Retyping panel data into a `table` |

### Numbers by reference only

- Each cell sets exactly one of `ref`, `text`, or `value`. Never put raw numbers in `text`.
- Numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`) accept only `f:finding_id` or `b:<question id>[.<field>]` in `ref` — never `text` or `e12`. Only `calc` rows may use `{"value": n}` (`> 0`, explained in `label`), with at least one `ref` row; set `result` with reader-facing `label` and contract `unit`.
- Use `e12` in cell `ref` only for quotes in `table`, `bull_bear`, or `probe_log` (and figure-level `refs` for `quotes`, `screenshot`, or `media`). Put list-valued data questions on figure-level `refs` (`b:<question id>`).
- The server adds verification badges automatically; keep "estimated" and "self-reported" out of figure titles, labels, and `text` cells. Use `calc` for derived numbers rather than requesting new findings mid-draft; if `calc` cannot express one, omit it and note the gap.

### Figure text and size limits

- `title`: short takeaway phrased naturally in `language` (Rule 8; e.g., `"Search brings most of the visits"`, not `"Monthly visits chart"`), without raw numbers.
- `takeaway`: optional (<= 200 chars); add only when `title` cannot carry the full point.
- Caps: row `label`, `title`, and `result.label` <= 80 chars; `columns[]` <= 40 chars; `text` cell <= 200 chars; <= 8 columns and <= 30 rows per figure (`calc`: 2-4 rows, 1-3 `ops`, 1 cell/row, required `result`; `change` and `bull_bear`: 2 `columns`); <= 40 figures/report. Split figures or drop minor rows instead of crowding caps.

### Pairing prose with figures

- Place each figure once right after its first mention as a standalone `[fig:id]` paragraph in its `figures[].chapter` (inline `[fig:id]` links only; missing, duplicate, or wrong-chapter placement errors).
- Use prose for what figures cannot show (*why*, *what it means*, *what changes the conclusion*) instead of repeating chart numbers.

### Where images come from

Use server-captured assets only (never local screenshots); log browser checks in `probe_log`.

## Citing evidence

- Syntax: `[e12]` or `[e12, e15]`, never `[e12][e15]`. Cite every factual sentence in chapters and the five `one_pager` fields (none in `headline`; skip transitions and common knowledge per Rule 2).
- Server checks: evidence IDs, figure refs/placement (none in `one_pager` or `timeline`), `timeline` dates, `calc` shape, code blocks, and `lengths`. Warnings flag `coverage.missing`, missing `cover_lines`/`score_basis`/`timeline`, and unfenced starter prompts. Verify prose numbers against site research yourself.
- No facts outside site research; saved reports cannot be edited in place (save a copy with a fresh `idempotency_key`, or start a new plan for new findings).
- Quotes: put verbatim original-language quotes in `quotes` figures or quote cells (`table`/`bull_bear`/`probe_log`); paraphrase into `language` with citations in prose.

## Language notes

- Choosing `language`: pass a BCP 47 tag matching the user's language (`en`, `zh-Hans`, `zh-Hant`, `ja`, `ko`, `es`, `pt-BR`, etc.). The web UI and renderer support those seven languages directly; other languages follow Rules 9 and 10.
- English drafts: follow Rule 6 for address, Rule 8 for headings and figure titles, and standard money shorthand (`$53K/month`, `$1.2M/year`).
- Chinese drafts: follow Rule 6 (no second-person pronoun; name readers or builders with plain nouns). Keep subtitles and headings within 14 characters using natural Chinese wording — no coined compounds, stiff four-character idioms, or translated clause patterns. Use standard ten-thousand and hundred-million units and full-width Chinese sentence punctuation.
- Japanese, Korean, Spanish, Portuguese, and other languages: follow each language's own natural heading, register, and punctuation habits rather than mirroring English phrasing.
- All languages: replace research shorthand from findings with everyday wording, and keep proper nouns (product, platform, and personal names) in their original spelling.
