# Pitfalls and examples

Avoid recurring errors across research units, judgments, and drafts. Question-specific traps live in each unit's method file; this file covers cross-cutting mistakes that cause rejected findings, misleading claims, or failed draft checks. All examples use fictional reserved domains (`example.com`, `example.org`, `example-labs.example`) for illustration only.

## Evidence

### Translating or paraphrasing a quote
The server fetches `url` and matches exact text in the source page's original language; translated or cleaned-up wording fails with `QUOTE_NOT_FOUND`.

- **Bad (illustrative):** Page displays `"Pro Abonnement: 19 EUR pro Monat"` at `https://example.com/preise`; agent submits `quote: "Pro subscription: 19 EUR per month"`.
- **Good (illustrative):** Submit `quote: "Pro Abonnement: 19 EUR pro Monat"` verbatim in `evidence` and write the finding `statement` in English: `"Pro costs 19 EUR per month."`

### Quoting a search-result snippet or exceeding a fetch tool's verbatim cap
Search snippets splice non-contiguous sentences with ellipses that never appear verbatim on the destination page, and some fetch tools cap verbatim excerpts from unapproved domains (for example, at 125 characters). Keep every `quote` to a short, contiguous excerpt from the page (up to 125 characters, or your fetch tool's verbatim excerpt limit if lower).

- **Bad (illustrative):** Copy `"example.com launched in 2024 ... reached 40k users"` from search results without opening the page, or ask a fetch tool to paraphrase a long block into a fake quote.
- **Good (illustrative):** Open `https://news.example.org/example-interview`, pick a concise contiguous line within the fetch tool's verbatim cap, and submit `"We launched example.com in March 2024 and crossed 40,000 signups in October."`

### Stretching one quote across unsupported claims
Reusing one `evidence_id` across unrelated findings or sub-items leaves the extra claims ungrounded.

- **Bad (illustrative):** Cite `"Pro starts at $19/month"` (`e4`) as sole evidence for `pricing.plans`, `pricing.terms`, and `usage.voices`.
- **Good (illustrative):** Cite `e4` only for the `$19/month` tier; register separate quotes from billing terms (`e5`) and a user review (`e6`) for refunds and sentiment.

### Citing a lookalike site or an unrelated old domain
Shared brand words and recycled domains are common; evidence from another entity contaminates the knowledge base.

- **Bad (illustrative):** While researching `example.com` (an invoicing app), cite a 2018 press release for `"Example Labs"` (a hardware startup at `example-labs.example`) under `team.funding`.
- **Good (illustrative):** Verify product, founders, and domain ownership match `example.com` before recording; discard lookalikes.

## Status and not found

### Treating one guessed 404 URL as proof that info is hidden
Many sites place pricing in a header modal or under `/plans` or `/billing`; one 404 is not proof of absence.

- **Bad (illustrative):** Fetch `https://example.com/pricing` (404) and record `"Pricing is not publicly disclosed."`
- **Good (illustrative):** Check links and CTAs on `https://example.com`, open the header `"Upgrade"` price table (or check hands-on notes), or log every path checked before using `not_found`.

### Recording `not_found` without a complete `search_scope`
Whenever `search_scope` is required (whether the whole finding or a single sub-item is `not_found`), `source_types` must include every required source in the question's registry `sources` (dropping any required source fails with `INVALID_ARGUMENTS`).

- **Bad (illustrative):** Submit `revenue_claims.points` as `not_found` with `search_scope: { "source_types": ["own_site"] }`.
- **Good (illustrative):** Check all five required `source_types` (`revenue_records`, `founder_accounts`, `community`, `news`, `company_records`) and list all five plus exact `queries`.

### Confusing a blocked check (`not_found`) with a disproved claim (`refuted`)
A 403, timeout, or login wall means you could not verify, not that the fact is false.

- **Bad (illustrative):** Careers page returns HTTP 403; record `team.hiring` as `status: "refuted"`, `"example.com is not hiring."`
- **Good (illustrative):** Record `status: "not_found"` with `search_scope` logging the 403 URL and job-board queries: `"Careers page returned 403 and no public listings appeared in checked sources."`

### Using `not_found` when `not_applicable` fits
Marking an inapplicable question `not_found` implies data is hidden instead of absent by design.

- **Bad (illustrative):** `example.com` has no free tier (paid plans only); agent records `pricing.free_boundary` as `not_found`.
- **Good (illustrative):** Verify no free tier exists and record `pricing.free_boundary` with `status: "not_applicable"` and `reason: "example.com has no free tier."`

## Numbers and estimates

### Treating self-reported numbers as verified facts
Founder posts and interviews are `self_reported` unless backed by independent payment-verified data or audited/statutory filings.

- **Bad (illustrative):** Founder posts `"We hit $25k MRR today"` on social media; agent records `revenue_claims.points` with `claim_type: "verified"`.
- **Good (illustrative):** Record the finding and item with `claim_type: "self_reported"`, set `whose: "example.com"` (the entity the revenue belongs to), put the post date in `as_of`, and describe the source basis in `basis` (such as `"founder social post, unverified MRR"`).

### Mixing monthly and annual billing periods
Recording an annual-billed-monthly display price (`$8/mo billed yearly`) as a true monthly plan distorts revenue estimates and comparisons.

- **Bad (illustrative):** Page shows `"$8/mo (billed annually at $96)"` and `"$12/mo monthly"`; record one monthly tier at `$8` (`period: "month"`).
- **Good (illustrative):** Record two `pricing.plans` items: `"Pro (Monthly)"` at `12` (`period: "month"`) and `"Pro (Annual)"` at `96` (`period: "year"`), noting the `$8/month` annual-billed equivalent in `statement` only (not in `limits`).

### Converting displayed currencies
Converting EUR, GBP, or JPY prices into USD introduces exchange-rate drift and breaks source matching.

- **Bad (illustrative):** Page lists `"EUR 29/month"`; record `price: 31.5, currency: "USD"`.
- **Good (illustrative):** Record `price: 29, currency: "EUR"`, matching the source quote verbatim.

### Submitting an estimate, uncertain claim, or inferred sub-item without `derivation`
`derivation` is required whenever `status` is `uncertain`, `claim_type` is `estimated`, or any sub-item has `status: "inferred"` (optional otherwise).

- **Bad (illustrative):** Submit `build_time.estimate` with `claim_type: "estimated"`, `value: "2-3 weeks"`, and no `derivation`.
- **Good (illustrative):** Include `derivation: "From build.scope and build.off_the_shelf: 1-1.5 weeks core UI/export, 1 week template QA, plus 3-5 days payment account approval."`

### Generalizing a small sample to all users
Anchor summary claims in findings to the exact slice inspected rather than generalizing to everyone.

- **Bad (illustrative):** After checking 30 recent reviews on one site, write in `statement`: `"All example.com users say support is slow."`
- **Good (illustrative):** Write in the finding `statement`: `"In 30 recent reviews on one review site, 7 users reported slow support responses."`

## Judgments

### Judging before required inputs are recorded
Running `run_site_judgment` or a host judgment early fails (`JUDGMENT_INPUTS_MISSING`) or yields shallow guesses.

- **Bad (illustrative):** Record `top_dependency.fact` after reading only the homepage, before `traffic.channels` and `deps.*` exist.
- **Good (illustrative):** Check `get_site_knowledge_base` (`detail` `findings`) to confirm `traffic.channels` and `deps.*` are recorded, then record `top_dependency.fact` citing those evidence IDs.

### Relying on one source for a multi-factor judgment
Multi-factor judgments must weigh every required input in [judgment.md](judgment.md), not cherry-pick one convenient finding.

- **Bad (illustrative):** Score `scores.playbook` as `5` because template SEO looks easy, ignoring a `deps.rule_changes` update with no post-update verification.
- **Good (illustrative):** Weigh `playbook.verified_at`, `team.unfair_edge`, and `deps.rule_changes` together and cap or mark `undetermined` per the rubric.

### Judging entry directions on intuition instead of checks
Marking a direction `open` without completing all three `directions.check` sub-items misleads builders into crowded or empty niches.

- **Bad (illustrative):** Mark `eu-vat-invoicing` `open` because it sounds promising while `rivals_do_it` is unchecked.
- **Good (illustrative):** Verify `site_does_it`, `rivals_do_it`, and `demand`, cite rival evidence, and record `insufficient` whenever any check is unresolved.

## Drafts

### Introducing facts absent from the knowledge base
Every factual claim in a draft (outside timeless common knowledge) must come from recorded knowledge base evidence.

- **Bad (illustrative):** Add `"example.com raised a $2M seed round in 2025"` from memory when `team.funding` is `not_found`.
- **Good (illustrative):** Omit the unrecorded claim and report the gap to the main agent if a follow-up check is needed.

### Writing raw numbers inside figure cells instead of knowledge base references
The server resolves numeric values and badges from knowledge base references; raw numbers in `text` break grounding. Embed full panels with `data_block`. Numeric figures (`kpis`, `bars`, `line`, `share`, `change`, `calc`) accept only finding (`f:finding_id`) or data question (`b:<question id>` or `b:<question id>.<field>`) refs (list-valued data questions go on figure-level `refs`), plus positive constant `value` cells (> 0) on `calc` rows (at least one `ref` row, with `ops` and `result`). Use evidence IDs (`e12`) in cells only to cite verbatim quotes in `table`, `bull_bear`, or `probe_log` figures.

- **Bad (illustrative):** Cell uses `{ "text": "$19/mo" }` or `{ "text": "142,000" }`, puts `{ "ref": "e4" }` in a numeric chart cell, or puts `{ "value": 12 }` in a non-`calc` figure.
- **Good (illustrative):** Numeric cells use `{ "ref": "f:pricing_plans_1" }` or `{ "ref": "b:traffic.visits" }` (with `{ "value": 12 }` allowed only for constants in `calc` rows); evidence IDs like `{ "ref": "e4" }` go only in quote cells of `table`, `bull_bear`, or `probe_log`, keeping `text` strictly for non-numeric labels like `"Pro (Monthly)"`.

### Using topic labels or unverified numbers in figure titles
Figure titles should state the takeaway, not a generic topic, without embedding raw numbers (figure titles are not number-checked against the knowledge base).

- **Bad (illustrative):** `title: "Traffic channel mix"` or `title: "Organic search brings 62% of monthly visits"`
- **Good (illustrative):** `title: "Organic search brings most monthly visits"`

### Repeating chart numbers verbatim in prose
Because figures are settled first, prose should explain causes, caveats, and implications instead of reading the chart aloud.

- **Bad (illustrative):** `"Visits were 40K in Jan, 52K in Feb, 68K in Mar, 85K in Apr, and 110K in May."`
- **Good (illustrative):** `"Growth accelerated after example.com shipped 140 template landing pages in February, pushing non-branded search ahead of referrals [e9, e14]."`

### Misplacing figures or referencing an unknown figure id
Every `[fig:...]` tag must match an exact `id` verified in the figures-only `dry_run`, and each figure must be placed exactly once on a standalone `[fig:id]` paragraph inside its `figures[].chapter` (inline mentions render as jump links only).

- **Bad (illustrative):** Prose writes `"See [fig:rivals-chart]"` while `figures` defines `id: "rival-traffic"`, or only mentions `[fig:rival-traffic]` inline without a standalone paragraph in its chapter.
- **Good (illustrative):** Place `[fig:rival-traffic]` on its own standalone paragraph right after the paragraph first discussing it in its `figures[].chapter`, and link to it elsewhere inline as `"See [fig:rival-traffic]"`.
