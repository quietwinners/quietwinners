# Writing method

A teardown report goes to a founder, builder, or operator deciding whether a site's demand is real, how it grew and makes money, and whether to build something adjacent. Saved reports live privately in Quiet Winners **My reports**. Read this file in full before planning figures or drafting prose.

## Report structure

### One-page conclusion (`one_pager`)

Required when saving (`dry_run: false`). Because `one_pager` renders on the web, in MCP responses, and in email, `headline` plus all five fields combined must stay within the hard limit in Lengths (**200 words** in English; `DRAFT_HARD_LIMIT_EXCEEDED`). Bracketed evidence IDs (`[e12]`, `[e12, e15]`) are stripped before counting.

Write `headline` as one sentence under 20 words and each field as one sentence of about 30 words (30 and 65 characters in Chinese, 50 and 80 characters in Japanese, 15 and 22 words in Korean) from these site research questions, then precheck `one_pager` alone (`dry_run` `true`, `one_pager` only) before drafting chapters:

| Field | What it covers | Source questions |
|---|---|---|
| `why_it_grew` | Primary growth engine and time to traction | `engine.primary`, `traction.time` |
| `channels` | Traffic scale and acquisition mix | `traffic.visits`, `traffic.channels` |
| `revenue` | Revenue level and verification basis | `revenue.fact` |
| `time_to_build` | Effort to ship a paid first version | `build_time.estimate` |
| `main_risk` | Single biggest dependency or risk | `top_dependency.fact` |

- Citations and figures: attach at least one evidence ID (`[e12]` or `[e12, e15]`) to every factual sentence in the five fields, and verify prose numbers against site research yourself (this server version does not auto-check prose numbers). Put no evidence IDs in `headline` (back its facts in the five fields) and no `[fig:...]` tags in `one_pager` (MCP responses and email cannot render figures; precheck flags them under `errors`).
- Headline metrics (traffic, revenue range) appear beside `one_pager` on the web, so explain *why* it grew, *through what* channels, and *how far* claims are verified instead of reciting raw numbers.
- State once in `one_pager.revenue` whether revenue is verified, self-reported, or estimated; do not repeat that caveat throughout the draft.

### What each mode submits

- `quick`: `one_pager` only; omit `chapters` and `figures`.
- `find-a-direction`: `one_pager` plus deeply researched chapters (typically `demand`, `growth`, `entry`, `playbook`, `build`, plus any chapter upgraded by `focus`), writing only sections backed by conclusions and omitting chapters without deep findings.
- `full`: `one_pager`, all six chapters in standard order, and `include_scorecard: true` (the server renders the five-dimension scorecard from `scores`; do not repeat scores in prose).
- `focus`-only plans (no `mode`) do not save a teardown report; close them with `confirm_teardown_plan` (`action: "complete"`) and answer directly in chat.

### The six chapters

Use standard `key` values and English titles (or natural equivalents in `language`). Each chapter takes `key`, `title`, optional `subtitle` (one short conclusion clause), and ordered `sections[]`. Each section takes a short `heading`, `body` (paragraphs, bullet lists, and bold emphasis only; no Markdown headings or tables inside `body`), and optional one-sentence `takeaway`.

| `key` | View id | Title | Questions answered | Site research units / questions |
|---|---|---|---|---|
| `overview` | `chapter-overview` | Product and team | When and where did it launch, and how did early users react? Did it pivot or inherit an older domain's traffic? Who built it, what edge did they bring, and can the team sustain its pace? | `origin`, `team` |
| `demand` | `chapter-demand` | Users and revenue | Who uses it, when, and what does it replace? Is usage real, what do users say, and do they stay? How does it price, where does the free tier stop, and what revenue evidence exists? | `audience`, `usage`, `pricing`, `revenue_claims`, `revenue` |
| `growth` | `chapter-growth` | Growth | How large is traffic, how is it trending, and where does it come from? Which tactics drive visits, and when were they last confirmed to work? How do visitors convert, and how fast did traction arrive? | `traffic`, `acquisition`, `conversion`, `engine`, `traction` |
| `entry` | `chapter-entry` | Market and competition | How did the category form, and why now? What trade-offs separate the 3-5 alternatives a buyer actually compares? Why do users switch away or stay? | `category`, `rivals`, `traffic.rivals` |
| `playbook` | `chapter-playbook` | Lessons and opportunities | Which tactics are worth borrowing, under what conditions, and can a newcomer meet them? Which should be skipped? What entry angles exist, what did checks show, and which direction wins? | `acquisition`, `deps`, `team.unfair_edge`, `directions`, `direction_verdict` |
| `build` | `chapter-build` | Build a first version | What does this first version build, and how does it relate to the original site? What starter prompt kicks it off? How do you build it, where are the blockers, and where do first users come from? | `product`, `hands_on`, `build`, `build_time` |

### Fixed section order for `playbook` and `build`

The labels below define content order, not literal heading text. Write every section `heading` as a short conclusion clause (Rule 8):

- `playbook`: (1) Worth borrowing (tactics plus required conditions); (2) Not worth borrowing (failed paths or fragile dependencies); (3) Other angles (ideas worth noting); (4) Where to enter (always last: evaluated directions and verdict, closing with one sentence naming the direction `build` executes).
- `build`: (1) Entry angle (what this version builds and how it differs; name it in the chapter `subtitle` and first sentence); (2) Starter prompt (written by the reader to their AI coding assistant in first person, `I`); (3) Build steps; (4) Blockers; (5) First users.

## Writing rules

Each rule gives the rule, its reason, and an illustrative Bad/Good pair using reserved domains (`example.com`, `rival.example`). When an edge case arises, decide from the reason.

### 1. Explain the site for a first-time reader

- Rule: In the opening and `overview`, state what the site does and how it produces its output before analyzing tactics. Include only background needed to understand the product, with no broad industry essays.
- Why: Most readers have never heard of the site; niche tools make no sense if you open with insider shorthand.
- Bad (illustrative): "example.com captures long-tail seed-code searches through 4,000 programmatic biome pages [e12]."
- Good (illustrative): "example.com lets sandbox-game players paste a world seed and preview where rare biomes spawn before starting a map [e2]; it captures search demand through 4,000 programmatic biome pages [e12]."

### 2. Cite changing facts; leave timeless common knowledge uncited

- Rule: Timeless facts any reader can verify quickly (where a city is, what a famous company is known for, standard technical or genre terms) need no citation. Every mutable state does: beta vs. live status, rankings, visit or user counts, prices, revenue, and recent events. If common knowledge conflicts with site research, follow site research.
- Why: Citing every line attaches irrelevant IDs to basic context or pushes writers to drop context readers need.
- Bad (illustrative): "example.com converts SVG (a vector graphics format [e14]) into CAD files, and its web app is currently in public beta with 40,000 monthly visits."
- Good (illustrative): "example.com converts SVG (a vector graphics format) into CAD files [e2]; the web app is still in public beta [e3] and draws about 40,000 monthly visits [e14]."

### 3. Write only for the reader

- Rule: Keep every sentence on the site or what the reader can use. Never report research process ("blocked us", "could not sign in", "not checked"), internal judgment rules, or sampling mechanics ("detected in our crawl", "sample of 30", "top 30 results"). Put needed qualifiers directly on the number in reader terms: "self-reported", "estimated", "no public data", or "at least 30".
- Why: Process logs describe what an investigator did instead of what the business does.
- Bad (illustrative): "We could not get past the login wall to check checkout, and our sample of the top 30 reviews detected 22 billing complaints [e19]."
- Good (illustrative): "Checkout requires an account before showing tax totals [e18]. Public review threads include at least 22 billing complaints [e19]."

### 4. Headline: real contrast only, include revenue when known

- Rule: Pair two facts readers do not expect together, often modest traffic alongside real revenue. If no real contrast exists, state plainly what the site does and earns instead of forcing drama. Include revenue whenever known. Leave qualifiers ("about", "estimated", "self-reported") out of `headline` and state them on first mention in `one_pager.revenue` and prose. Three hard lines: (1) every fact and number must come from site research (never count funding as revenue, label monthly as annual, or round upward); (2) never attach an unverified negative label to a real company; (3) never promise earnings.
- Why: A headline has one job: earn the next sentence. Forced drama and hedge-heavy headlines get skipped.
- Bad (illustrative): "An estimated ~$12K/month self-reported hidden gem that anyone can copy for easy passive income."
- Good (illustrative): "example.com turns spreadsheets into print-ready labels and brings in $12,000 a month on 18,000 monthly visits."

### 5. Cut defensive filler

- Rule: Cut prose written only to sound careful: pre-empting unlikely misreadings, repeating verification status after stating it once, tagging estimates "for reference only", closing sections with "remains to be seen", or standalone gap-only sentences. Mention a gap only when it changes the section's conclusion, in one short clause: "no public X found" (searched and absent) or "X is currently unknown" (not verified).
- Why: Repeated hedging buries the point and slows down clear judgment.
- Bad (illustrative): "Note that this revenue figure is only an estimate provided for reference only; exact payment records are not public, so actual earnings may differ and remain to be seen [e21]."
- Good (illustrative): "Estimated revenue is $8,000-$14,000/month from traffic and tier prices, though checkout conversion is unknown [e21]."

### 6. Address the reader by chapter role

- Rule: In English, use third person in `one_pager` (including `headline`) and in `overview`, `demand`, `growth`, and `entry`, naming concrete roles ("users", "teachers", "designers") rather than "you". Switch to direct address ("you" and imperatives) in `playbook` and `build`. Never write "the reader" (it reads like a textbook or translation). In Chinese, avoid the second-person pronoun everywhere and use the plain noun meaning reader or builder. Exceptions in all languages: the starter prompt in `build` uses first person (`I`), and verbatim quotes keep their original pronouns.
- Why: Analytical chapters read sharper when detached; action chapters read clearer when spoken directly to the person acting.
- Bad (illustrative, in `demand`): "When you visit example.com, the reader immediately notices that you must pay after three exports [e9]."
- Good (illustrative, in `demand`): "New users hit the paywall after three exports [e9]." (In `build`): "Ship one export template and add a usage meter before building team accounts."

### 7. Describe product experience as input, output, and paywall

- Rule: State what users enter, what they get back, how good the output is, how much is free, and where payment starts. Omit login walls, sign-up forms, verification-email waits, and click-by-click UI step lists. Single exception: when requiring an account *is* the acquisition or monetization tactic (such as gating downloads behind an email), state it in one sentence as product design.
- Why: Readers care about value delivery and monetization friction, not sign-up choreography.
- Bad (illustrative): "After clicking Sign Up, entering an email, waiting two minutes for a confirmation link, and closing a welcome modal, the dashboard opened [e27]."
- Good (illustrative): "Users upload a receipt photo and get a categorized CSV in seconds; three exports are free, and the fourth triggers an email gate and a $15/month paywall [e27]."

### 8. Write chapter subtitles and section headings as short clauses

- Rule: Write every chapter `subtitle` and section `heading` as a short subject-verb or verb-object clause stating the takeaway. Avoid stacked nouns, "A and B" topic labels, and metaphors. Stay within the hard limits in Lengths.
- Why: Compressed noun labels hide the takeaway and force first-time readers to decode jargon.
- Bad (illustrative): "Traffic channels and monetization synergy" / "Pricing overview"
- Good (illustrative): "Template pages drive 70% of visits" / "Annual plans fund paid search"

### 9. Treat translation as native writing

- Rule: When rendering source phrasing or takeaways into the target language, write how a native speaker naturally puts it. Keep facts, numbers, evidence IDs, and `[fig:id]` pointers unchanged; restructure clauses freely.
- Why: Literal clause-by-clause rendering carries unnatural word order and dead metaphors.
- Bad (illustrative): "Under the background of growing AI demand, the site realized rapid traffic growth by seizing the dividend of template keywords [e11]."
- Good (illustrative): "example.com grew fast by ranking template pages as AI search demand took off [e11]."

### 10. Write directly in the target language from facts

- Rule: Most site research findings are stored in English. Extract verified facts and write directly in `language`; never draft in English first and translate line by line.
- Why: Translating finding statements line by line produces stiff prose and leaks research shorthand.
- Bad (illustrative): "Usage evidence shows persistent weekly workflow on Reddit with self-reported churn complaints on annual auto-renewal [e16]."
- Good (illustrative): "Reddit users return to example.com weekly for client reports, though several complain about surprise annual renewals [e16]."

### 11. Make numbers comparable

- Rule: Put compared figures on the same unit and period. State month vs. year explicitly, and separate annual-billed monthly equivalents from annual totals. Keep currencies in their source currency without converting. Do not compare figures under different definitions; if unavoidable, explain the difference.
- Why: Readers price products and size markets from these numbers; mixed periods distort decisions.
- Bad (illustrative): "example.com costs $12 while rival.example costs $180, making example.com much cheaper [e8, e24]."
- Good (illustrative): "example.com charges $12/month billed annually ($144/year), versus $180/year at rival.example [e8, e24]."

### 12. Label estimates clearly, once

- Rule: On the first prose mention of an estimated number, state in one sentence that it is an estimate and how it was derived. Do not repeat the caveat on later mentions.
- Why: Omitting the label treats estimates as fact; repeating it adds clutter (Rule 5).
- Bad (illustrative): "Revenue is $24,000/month [e20]." (Or repeating "estimated revenue" four times in three paragraphs.)
- Good (illustrative): "Revenue is estimated at $18,000-$30,000/month from monthly visits, the $19 Pro tier, and typical self-serve conversion [e20]. Even the low end covers a solo founder's costs."

## Lengths

### Hard limits and soft limits

1. Schema ceilings (`INVALID_ARGUMENTS`): `title` and `heading` <= 80 chars, `subtitle` <= 120 chars, section `takeaway` <= 400 chars (checked before draft rules).
2. Draft hard limits (`DRAFT_HARD_LIMIT_EXCEEDED`): `one_pager` combined (excluding `[e...]` IDs), chapter subtitles, and section headings. Overages block save.
3. Chapter soft limits (`SOFT_LIMIT_EXCEEDED`): overages warn in `dry_run` without blocking save; exceeding 5x a chapter's soft limit fails validation to block accidental note dumps.

Soft limits on chapters avoid costly full rewrites; hard limits protect fixed layout slots.

### Limits by language

Use the column for the draft's `language`. The first three rows are hard limits, the rest chapter targets; `lengths` from `dry_run: true` is authoritative.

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

When `SOFT_LIMIT_EXCEEDED` fires, cut in order: (1) prose repeating numbers already shown in a figure; (2) defensive filler (Rule 5); (3) background that does not change the conclusion.

## Figures and how prose uses them

### Workflow: check gaps, settle figures, then write prose

1. Call `get_site_research` (`site`, `plan_id`, `views`, default `detail: "gaps"`) to check `coverage.missing`. Recorded `not_found` findings are not gaps.
   - If fillable research or host-judgment questions appear in `coverage.missing`, stop before drafting prose and return them to the main agent to resolve and re-dispatch with the same `idempotency_key` (`dry_run` does not consume it; only `dry_run: false` does).
   - If only unfillable gaps remain (failed `auto_data`, unrunnable judgments, or admission gaps), do not stop: where a gap changes a conclusion, note it briefly in reader terms per Rules 3 and 5 ("X is currently unknown", never research-process notes like "data failed to fetch") and save normally (they stay in `coverage.missing` and `dry_run` `warnings`).
2. Fetch findings view by view via `get_site_research` (`views`, `detail: "findings"`), paginating until `next_cursor` is `null`.
3. Plan every figure upfront and call `save_teardown_report` (`dry_run: true`, `figures` only; retrieve via `get_task_result` if `pending`). Read resolved values in `figures[].shows` and keep figures fixed while drafting.
4. Draft `one_pager` and `chapters` around `shows`, run full `dry_run: true` to fix `errors` and review `warnings`, then save with `dry_run: false` and the same `idempotency_key`. Final save marks the plan completed, so all findings and judgments must be recorded first; unaccepted plans cannot save (`PLAN_CLOSED`), while other states including completed plans can.

Locking `shows` upfront keeps prose focused on explanation instead of reciting chart numbers.

### Choosing the right figure

- Draw each data set once, in the chapter where it matters most; link to `[fig:id]` inline in later chapters instead of redrawing.
- Prefer chart over table, and table over prose list, for comparisons, trends, shares, or contrasts; skip figures for one or two numbers.
- Check `auto_data` before adding a `data_block`: include a block only when every required question is `status: "ok"` in `auto_data`, or it renders empty (from registry `blocks`):
  - `traffic-block`: requires `traffic.visits`; also uses `traffic.channels`, `traffic.geo_device`.
  - `seo-panel`: requires `search.overview`; also shows `search.rankings` and `search.backlinks` when site research holds them (table view).
  - `cluster-panel`: requires `search.clusters`.
  - `ads-panel`: requires `ads.libraries`.
  - `product-panel`: no required app question; renders the server-captured home and pricing screenshots taken after confirm, plus `store.metrics`, `store.pricing`, `store.versions` when an app exists.

| Data shape | Use `kind` | Avoid |
|---|---|---|
| Time series (monthly visits; other sequences) | `data_block` (`traffic-block`) for visits; `line` for other series | Listing 12 months in a `table` |
| Composition, 2-7 parts (channels, revenue mix) | `share` (ring chart) | A string of percentages in prose |
| Rankings or size comparisons (keywords, rivals, estimates) | `bars`, largest to smallest | Prose lists; mixing definitions |
| Before/after or two-point shifts (price changes, snapshots) | `change` with 2 `columns` ("before" first, "after" second) | Putting "50% -> 90%" in a KPI card |
| Small set of core metrics | `kpis` | Burying metrics in prose |
| Multi-field details | `table` | Forcing multi-column rows into a chart |
| Evaluated tactics or channels | `table` with row `verdict` (`strong`, `partial`, `weak`, `none`, `stopped`, `not_tried`), sorted by effectiveness | Leaving verdicts only in prose |
| Conflicting or two-sided evidence | `bull_bear` with `relation`, 2 `columns` (left = first side of `relation`), row `result` | Tangling both sides in one paragraph |
| Verbatim quotes (reviews, founder posts, ad copy) | `quotes` with evidence IDs in `refs` | Scattering unattributed excerpts |
| Computed metrics (visits * conversion * price, annualization) | `calc` (2-4 single-number `rows`, 1-3 `ops` left to right, named `result`) | Computing silently in prose |
| Hands-on product flow (input, output, paywall) | `probe_log`, one step per row with `result` (`match`, `mismatch`, `untested`); omit sign-up/login | Screenshot walls |
| Build roadmap | `build_plan`, one step per row with `step` (`work`, `wait`, `gate`) | Walls of text |
| Server-captured public screenshots or media | `screenshot` or `media` with server asset evidence IDs in `refs` | Local host screenshots or uploads |
| Search, page clusters, ads, or product panels | `data_block` (`seo-panel`, `cluster-panel`, `ads-panel`, `product-panel`) | Retyping panel data into a `table` |

### Numbers by reference only

- Each cell in `rows[].cells` sets exactly one of `ref`, `text`, or `value`. Never put raw numbers in `text`.
- **Numeric figures** (`kpis`, `bars`, `line`, `share`, `change`, `calc`) accept only finding IDs (`f:finding_id`) or data questions (`b:<question id>` or `b:<question id>.<field>`, using registry field names) in cell `ref`. Never put `text` or evidence IDs (`e12`) in numeric figure cells.
- **Constants in `calc`**: only `calc` rows may use `{"value": n}` for a positive constant (`> 0`, such as `12` for months in a year, explained in the row `label`); every other number comes through `ref`, and at least one `calc` row must use `ref`. Set `figures[].result` with reader-facing `label` (in `language`) and matching `unit` (from the contract unit enum).
- **Evidence IDs in cells**: use `e12` in a cell `ref` only to cite a verbatim quote in `table`, `bull_bear`, or `probe_log` figures (and in figure-level `refs` for `quotes`, `screenshot`, or `media`).
- **List-valued data questions**: cannot go in a cell `ref`; place them on figure-level `refs` (`b:<question id>`) so the server expands them into rows.
- The server resolves verification status and badges automatically; never write "estimated" or "self-reported" inside figure titles, labels, or `text` cells.
- For derived numbers, use `calc` rather than asking the main agent to record a new finding mid-draft. If a derived number cannot be expressed with `calc` and is absent from site research, leave it out and note the gap.

### Figure text and size limits

- `title`: short conclusion clause (write `"Search brings most of the visits"`, not `"Monthly visits chart"`), without raw numbers.
- `takeaway`: optional (<= 200 chars); add only when `title` cannot carry the full point.
- Caps: row `label`, `title`, and `result.label` <= 80 chars; `columns[]` <= 40 chars; `text` cell <= 200 chars; <= 8 columns and <= 30 rows per figure (`calc`: 2-4 rows, 1-3 `ops`, 1 cell/row, required `result`; `change` and `bull_bear`: 2 `columns`); <= 40 figures/report. Split figures or drop low-signal rows instead of crowding caps.

### Pairing prose with figures

- Place each figure once right after the paragraph that first discusses it, on a **standalone paragraph containing only `[fig:id]`** inside its `figures[].chapter`. Mentioning `[fig:id]` inline inside a sentence elsewhere renders as a jump link only.
- Precheck (`dry_run: true`) reports three placement errors under `errors`: (1) figure absent from all standalone `[fig:id]` paragraphs, (2) figure placed in more than one standalone `[fig:id]` paragraph, or (3) standalone paragraph outside `figures[].chapter`.
- Use prose for what the figure cannot show: *why* it happened, *what it means*, and *what premise* would change the conclusion. Do not narrate obvious trends; translate abstract panels (rankings, clusters) in one plain sentence.
- Numbers in prose still need evidence IDs; when referring to a figure that already shows a number, link to `[fig:id]` inline instead of repeating it.

### Where images come from

Use only server-captured assets (automatic homepage and pricing screenshots, public screenshots queued with `screenshot: true`, or server-downloaded ad/app-store media). Never submit local host screenshots; describe browser tests in words via `probe_log`, since local captures do not persist reliably and can leak signed-in data.

## Citing evidence

### Syntax and placement

- Single source: `[e12]`. Multiple sources: `[e12, e15]`, never `[e12][e15]`.
- Every factual sentence in both the five `one_pager` fields and chapter prose needs at least one evidence ID (omit citations in `one_pager.headline`). Consecutive sentences from the same source may share one citation on the last sentence. Skip pure transitions and timeless common knowledge (Rule 2).

### What the server checks

`save_teardown_report` checks: (1) every cited evidence ID exists for this site; (2) every `[fig:id]` resolves to `figures`, no `[fig:...]` appears in `one_pager`, and each figure meets the single standalone placement rule above; (3) figure refs, `calc` structure, and length limits hold (`lengths` reports counts and limits); and (4) remaining gaps from `coverage.missing` appear in `warnings`.

This server version does not automatically verify prose numbers against cited evidence, so verify every prose number against site research yourself. If a `NUMBER_MISMATCH` warning is returned, review and fix the flagged passage before saving.

### No facts outside site research

Never introduce a fact missing from site research; follow the Step 1 gap workflow above for fillable vs. unfillable `coverage.missing` items. Once saved (`dry_run: false`), a report cannot be edited in place (a completed plan can still save a separate copy with a fresh `idempotency_key`; new findings require a new plan).

### Handling quotes

Put verbatim original-language quotes inside `quotes` figures (via `refs`) or quote cells in `table`, `bull_bear`, or `probe_log`. In prose, paraphrase into `language` with an evidence ID instead of pasting foreign-language blocks.

## Language notes

- Choosing `language`: pass a BCP 47 tag matching the user's language (`en`, `zh-Hans`, etc.). The web UI supports English and Chinese directly; other languages follow Rules 9 and 10.
- English drafts: follow Rule 6 for address and Rule 8 for subtitles, headings, and figure titles. Format money in standard shorthand (`$53K/month`, `$1.2M/year`).
- Chinese drafts: follow Rule 6 (no second-person pronoun; use plain nouns for readers or builders). Keep subtitles and headings within 14 characters as direct subject-verb clauses (avoid coined compounds or four-character idioms). Use standard ten-thousand and hundred-million units and full-width Chinese sentence punctuation.
- Both languages: replace research shorthand from findings with plain phrasing, and keep proper nouns (product, platform, and personal names) in their original spelling.
