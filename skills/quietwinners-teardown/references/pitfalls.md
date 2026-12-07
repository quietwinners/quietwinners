# Pitfalls and examples

Use this reference to avoid recurring errors that cut across research units, judgments, and drafts. Single-question traps live in each unit's method file; this file covers the cross-cutting mistakes that cause rejected findings, misleading claims, or failed draft checks. All examples use the fictional site `example.com` for illustration only.

## Evidence

### Translating or paraphrasing a quote
Submitting a translated or cleaned-up excerpt in `evidence[].quote` breaks server verification. The server fetches `url` and matches exact text in the source page's original language, so altered wording fails with `QUOTE_NOT_FOUND` and blocks the finding.

- **Bad (illustrative):** Page displays `"Pro Abonnement: 19 EUR pro Monat"` at `https://example.com/preise`, and the agent submits `quote: "Pro subscription: 19 EUR per month"`.
- **Good (illustrative):** Agent submits `quote: "Pro Abonnement: 19 EUR pro Monat"` verbatim in `evidence` and writes the finding `statement` in English: `"Pro costs 19 EUR per month."`

### Quoting a search-result snippet instead of the source page
Copying a truncated search engine blurb as `evidence[].quote` fails verification and often distorts context. Search snippets splice non-contiguous sentences with ellipses that never appear verbatim on the destination page.

- **Bad (illustrative):** Agent copies `"example.com launched in 2024 ... reached 40k users"` from a search result page without opening the interview.
- **Good (illustrative):** Agent opens the interview at `https://news.example.org/example-interview`, verifies the full sentence, and submits the exact verbatim quote `"We launched example.com in March 2024 and crossed 40,000 signups in October."`

### Stretching one quote across multiple unsupported claims
Attaching one `evidence_id` to several findings or sub-items when the quote only proves one of them leaves the other claims ungrounded. Readers and reviewers checking the citation will see no basis for the extra assertions.

- **Bad (illustrative):** Quote `"Pro starts at $19/month"` (`e4`) is cited as sole evidence for `pricing.plans`, `pricing.terms` ("no refunds"), and `usage.voices` ("users call it affordable").
- **Good (illustrative):** Cite `e4` only for the `$19/month` tier; register separate verbatim quotes from the billing terms page (`e5`) and a user review (`e6`) for refunds and sentiment.

### Citing a lookalike site or an unrelated old domain
Recording evidence from another company with a similar brand name—or an unrelated previous owner of the domain—contaminates the dossier with false facts. Shared brand words and recycled domains are common among fast-growing sites.

- **Bad (illustrative):** Researching `example.com` (an invoicing web app), the agent cites a 2018 press release about `"Example Labs"` (a hardware startup at `examplelabs.io`) under `team.funding`.
- **Good (illustrative):** Confirm product description, founders, and domain ownership match `example.com` before recording; discard unrelated entities with the same word in their name.

## Status and not found

### Treating one guessed 404 URL as proof that information is not public
Guessing `/pricing` or `/about`, hitting a 404, and claiming the site hides pricing produces false negatives. Many sites show prices inside an upgrade modal opened from a header button or under `/plans` or `/billing`.

- **Bad (illustrative):** Agent fetches `https://example.com/pricing` (404) and records `pricing.plans` as `"Pricing is not publicly disclosed."`
- **Good (illustrative):** Agent checks links and CTAs on `https://example.com`, finds the header `"Upgrade"` button opening the public price table (or inspects hands-on notes), and records the observed tiers—or documents every navigation path tried before using `not_found`.

### Recording `not_found` without a complete `search_scope`
Submitting `status` `not_found` with an empty `search_scope`—or leaving out required `source_types` from the question's method—causes server rejection and hides whether the check was thorough. An honest gap only has value when the checked scope is explicit.

- **Bad (illustrative):** Agent submits `revenue_claims.points` with `status: "not_found"` and `search_scope: { "source_types": ["own_site"] }`.
- **Good (illustrative):** Agent checks all five required `source_types` (`revenue_records`, `founder_accounts`, `community`, `news`, `company_records`) and submits `search_scope` listing all five plus the exact `queries` searched.

### Confusing a blocked check (`not_found`) with a disproved claim (`refuted`)
When a page times out, blocks crawlers, or sits behind a login wall, you have not proved the feature or record is absent. Marking an unverified block as `refuted` turns missing visibility into a false negative claim.

- **Bad (illustrative):** Careers page returns HTTP 403; agent records `team.hiring` as `status: "refuted"`, `"example.com is not hiring."`
- **Good (illustrative):** Agent records `team.hiring` as `status: "not_found"` with `search_scope` noting the blocked careers URL and job-board queries tried, stating `"Careers page returned 403 and no public job listings appeared in checked sources."`

### Using `not_found` when `not_applicable` fits
Marking a question `not_found` when the prerequisite simply does not exist misleads readers into thinking data is hidden. Use `not_applicable` with a clear `reason` whenever the site genuinely lacks that surface or feature.

- **Bad (illustrative):** `example.com` is a web-only app with no iOS or Android listing; agent records `store.metrics` or `pricing.terms` (on a 100% free tool) as `not_found`.
- **Good (illustrative):** Agent verifies no mobile app exists (or no paid plan exists) and records `status: "not_applicable"` with `reason: "example.com is web-only with no iOS or Android app."`

## Numbers and estimates

### Treating self-reported numbers as verified facts
Marking a founder's social post or interview revenue claim as `claim_type` `verified` overstates certainty. Unless backed by an independent payment-verified record or audited filing, operator statements are `self_reported`.

- **Bad (illustrative):** Founder posts `"We hit $25k MRR today"` on social media; agent records `revenue_claims.points` with `claim_type: "verified"`.
- **Good (illustrative):** Agent records `claim_type: "self_reported"`, sets `whose` to the founder's post, and notes the post date in `as_of`.

### Mixing monthly and annual billing periods
Confusing an annual-billed-monthly display price (`$8/month billed yearly`) with either a true monthly plan (`$12/month`) or the annual charge (`$96/year`) corrupts downstream revenue estimates and rival comparisons.

- **Bad (illustrative):** Pricing page shows `"$8/mo (billed annually at $96)"` and `"$12/mo monthly"`; agent records a single monthly tier at `$8` with `period: "month"`.
- **Good (illustrative):** Agent records two separate items in `pricing.plans`: `"Pro (Monthly)"` at `12` (`period: "month"`) and `"Pro (Annual)"` at `96` (`period: "year"`), noting the `$8/month` equivalent in `limits` or `statement`.

### Converting displayed currencies
Converting EUR, GBP, or JPY prices into USD introduces exchange-rate drift and breaks verbatim matching with the source page. Always preserve the displayed currency code exactly as shown.

- **Bad (illustrative):** Page lists `"EUR 29/month"`; agent converts and records `price: 31.5, currency: "USD"`.
- **Good (illustrative):** Agent records `price: 29, currency: "EUR"`, matching the source quote verbatim.

### Submitting an estimate or uncertain claim without `derivation`
Setting `claim_type` `estimated` or `status` `uncertain` without `derivation` fails schema expectations and hides the assumptions behind the number. Every estimate or uncertain conclusion must show its math or evidence gap concisely.

- **Bad (illustrative):** Agent submits `build_time.estimate` with `claim_type: "estimated"`, `value: "2-3 weeks"`, and omits `derivation`.
- **Good (illustrative):** Agent includes `derivation: "From build.scope and build.off_the_shelf: 1-1.5 weeks core UI/export plus 1 week template QA, plus 3-5 days payment account approval."`

### Generalizing a small sample to all users
Reading a recent slice of reviews and writing "users unanimously love X" exaggerates the evidence. Always anchor summary claims to the exact scope inspected.

- **Bad (illustrative):** After reading the latest 30 reviews on one review site, agent writes `"All example.com users say support is slow."`
- **Good (illustrative):** Agent writes `"In 30 recent reviews on one review site, 7 users reported slow support responses."`

## Judgments

### Judging before required inputs are recorded
Calling `run_site_judgment` or writing a host judgment before prerequisite research units are stored either fails with `JUDGMENT_INPUTS_MISSING` or yields shallow guesses. Judgments synthesize recorded dossier answers—never raw intuition.

- **Bad (illustrative):** Agent runs `top_dependency.fact` after reading only the homepage, before `traffic.channels` and `deps.*` are recorded.
- **Good (illustrative):** Agent calls `get_site_dossier` (`detail` `findings`) to confirm `traffic.channels` and all `deps.*` findings exist, then records `top_dependency.fact` citing those dossier evidence IDs.

### Relying on a single source for a multi-factor judgment
Basing a scorecard rating or top dependency on one convenient finding while ignoring conflicting dossier answers skews the conclusion. Multi-factor judgments must weigh every required input listed in [judgment.md](judgment.md).

- **Bad (illustrative):** Agent scores `scores.playbook` as `5` solely because template SEO looks easy to copy, ignoring a `deps.rule_changes` finding showing a recent search update with no post-update verification.
- **Good (illustrative):** Agent weighs `playbook.verified_at`, `team.unfair_edge`, and `deps.rule_changes` together and caps the score or marks `undetermined` per the rubric.

### Judging entry directions on personal preference instead of evidence
Marking a candidate direction `open` because it sounds appealing—without checking whether `example.com` or rivals already serve it and whether demand exists—misleads builders into crowded or empty niches.

- **Bad (illustrative):** Agent records `direction_verdict.verdict` as `open` for `eu-vat-invoicing` saying `"This sounds like a great niche for indie founders"`, even though `rivals_do_it` was unchecked.
- **Good (illustrative):** Agent verifies all three `directions.check` sub-items (`site_does_it`, `rivals_do_it`, `demand`), cites evidence for any active rival, and records `insufficient` whenever any check remains unresolved.

## Drafts

### Introducing facts that are not in the dossier
Adding fresh statistics, extra rivals, or memory-based background facts during drafting bypasses evidence verification and leaves the dossier incomplete for future queries. Every factual claim in the draft (except timeless general knowledge) must come from recorded dossier evidence.

- **Bad (illustrative):** Writer adds `"example.com raised a $2M seed round in 2025"` from memory even though `team.funding` was recorded as `not_found`.
- **Good (illustrative):** Writer leaves the unrecorded claim out and reports the gap to the main agent if a follow-up check is needed.

### Writing raw numbers inside figure cells instead of dossier references
Typing numbers into `figures[].rows[].cells[].text` breaks single-source-of-truth grounding and invites copy errors. The server fills every numeric value from dossier references (`e12`, `f:finding_id`, `b:block.field`) and attaches its verification status automatically.

- **Bad (illustrative):** Figure row cell uses `{ "text": "$19/mo" }` or `{ "text": "142,000" }`.
- **Good (illustrative):** Figure row cell uses `{ "ref": "e4" }` or `{ "ref": "f:pricing_plans_1" }`, keeping `text` strictly for non-numeric labels like `"Pro (Monthly)"`.

### Using generic descriptive figure titles instead of conclusion-style titles
Naming a chart `"Monthly visits"` or `"Pricing comparison"` forces readers to decode the chart before learning the point. Write each figure `title` as a short conclusion stating what the figure proves.

- **Bad (illustrative):** `title: "Traffic channel mix"`
- **Good (illustrative):** `title: "Organic search brings 62% of monthly visits"`

### Repeating chart numbers verbatim in prose
Listing every bar or monthly figure from a chart in the surrounding paragraph wastes space and pushes chapters over soft length limits. Because figures are settled first, prose should explain causes, caveats, and implications that the chart cannot show.

- **Bad (illustrative):** Paragraph after `[fig:traffic-trend]` reads `"Visits were 40K in Jan, 52K in Feb, 68K in Mar, 85K in Apr, and 110K in May."`
- **Good (illustrative):** Paragraph after `[fig:traffic-trend]` reads `"Growth accelerated after example.com shipped 140 template landing pages in February, pushing non-branded search ahead of referral traffic [e9, e14]."`

### Referencing a figure id that does not exist
Citing `[fig:pricing-table]` in a chapter when the figure was named `pricing-tiers`—or dropped during planning—breaks rendering and fails `save_teardown_report` validation. Always match every `[fig:...]` tag to an exact `id` verified in the figures-only `dry_run`.

- **Bad (illustrative):** Chapter body writes `"See [fig:rivals-chart]"` while `figures` defines `id: "rival-traffic"`.
- **Good (illustrative):** Chapter body writes `"See [fig:rival-traffic]"` matching the verified `id` returned by `checked.figures`.
