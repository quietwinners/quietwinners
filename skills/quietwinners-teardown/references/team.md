# Founders and Team (`team`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers six questions about who runs the site, their prior reach, funding, hiring, team capacity, and whether a newcomer can match their starting advantages: `team.founders`, `team.channels`, `team.funding`, `team.hiring`, `team.shape`, and `team.unfair_edge`. All six are deepened in `full` and in `who-built-it`. On plan confirmation, our servers automatically collect company-page headcount (`team_data.headcount`) and role/location/join-year distribution (`team_data.distribution`)—**cite those dossier records directly rather than re-fetching the same company profile page**. **Remember the exact definition: `team_data.headcount` counts people listing the company as their current employer on its company page, not verified payroll employees**—always keep that qualification when citing it. After recording `team.founders` (with each founder's public `url`), use the server's `suggested_queries` to call `query_data_source` for `social.founder_accounts` before answering `team.channels`. Expect to read three to five pages; stop at `@quick` once each main question is grounded, and populate every sub-item with verified evidence at `@deep`.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main answer, >=1 evidence ID. `@deep`: `level: "deep"`, every registry `sub_items` ID with `answer` and >=1 `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources + `queries`). `not_applicable`: requires `reason`. `uncertain` or `claim_type: "estimated"`: requires `derivation`.
- `value` must match the registry schema (`INVALID_ARGUMENTS` otherwise); after 3 rejections (`QUESTION_REJECTION_LIMIT`), only `uncertain` or `not_found` is accepted.

## team.founders

- **What to answer**: Who the founders are (each with name, role, public profile URL, and relevant prior background) (`@quick` and `@deep`). `value` is a `list` of `{ name, role, url, background }`. Deep `sub_items`: `who` (each founder's name, role, and public link), `track_record` (what each built or did before).
- **How to research**: Read `admission.identity` in `get_site_dossier` first, then inspect the site's About page, footer, terms/imprint, founder interviews, press releases, and company filings. **Always populate `url` with a real public profile or personal site for each founder**—downstream `social.founder_accounts` relies on `name` and `url` as parameters.
- **Required sources**: `own_site`, `founder_accounts`, `news`, `company_records`.
- **Status**: `supported` (`claim_type: "verified"`) when founder identities and public URLs are verified; `uncertain` (with `derivation`) when only pseudonyms or partial clues exist; `not_found` (with `search_scope`) for anonymous operators with no public founder trace.
- **Pitfalls**: Include only public, business-relevant background (prior startups, engineering/marketing roles, domain expertise); never record private personal details unrelated to the product.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e23", "e24"]`, `value: [{ "name": "Alex Rivera", "role": "Founder", "url": "https://alexrivera.example", "background": "Former billing engineer at an SMB software firm; shipped two solo tools previously" }]`, `statement: "Illustrative: example.com was founded by Alex Rivera, a former SMB billing engineer with two prior solo tools."`
- **Acceptance**: Shared rules apply; include valid `url` for each founder; `@deep` requires `who` and `track_record`.

## team.channels

- **What to answer**: Each founder's existing public accounts, follower reach, and non-social audiences (`@quick` and `@deep`). `value` is a `list` of `{ founder, channel, url, audience }`. Deep `sub_items`: `accounts` (personal accounts and follower counts), `other_audience` (newsletters, community roles, industry networks, users of prior products).
- **How to research**: Call `query_data_source` for `social.founder_accounts` using the `suggested_queries` returned after recording `team.founders` (required prerequisite). Read those results from `get_site_dossier`, then check personal newsletters, podcasts, YouTube channels, community moderator/creator roles, and user bases carried over from prior products.
- **Required sources**: `founder_accounts`, `community`.
- **Status**: `supported` (`claim_type: "verified"`) when accounts and follower/subscriber counts are observed; `not_found` (with `search_scope`) if founders maintain no public distribution channels or are anonymous.
- **Pitfalls**: Do not stop at a single social profile—newsletters, niche community reputation, and prior-product email lists often drive more early conversion than raw follower counts.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e12", "e25"]`, `value: [{ "founder": "Alex Rivera", "channel": "X", "url": "https://x.example/alexrivera", "audience": "45,000 followers" }, { "founder": "Alex Rivera", "channel": "Newsletter", "url": "https://alexrivera.example/notes", "audience": "8,200 freelance subscribers" }]`, `statement: "Illustrative: founder Alex Rivera reaches 45k followers on X and 8,200 freelance newsletter subscribers."`
- **Acceptance**: Shared rules apply; valid `url` per item; `@deep` requires `accounts` and `other_audience`.

## team.funding

- **What to answer**: Public funding record (rounds, amounts, investors) and whether it matches what the site claims (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `record` (documented rounds, amounts, investors), `claims_match` (whether public records align with the site's own statements).
- **How to research**: Check company/funding databases, press releases, regulatory filings, and credible tech news (`company_records`, `news`), and compare them directly against any funding or "bootstrapped" claims on `own_site` or founder posts.
- **Required sources**: `company_records`, `news`, `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) when funding records exist and are reconciled with site claims (or when confirmed bootstrapped statements match zero filings); `uncertain` (with `derivation`) if site claims conflict with records or omit key details; `not_found` (with `search_scope`) when neither funding records nor funding/bootstrapped statements exist.
- **Pitfalls**: **Never label "no funding records found" as "bootstrapped."** Absence of public funding filings can simply mean undisclosed angel rounds, parent-company funding, or private debt—record `not_found` with `search_scope` unless bootstrapping is explicitly stated. Cross-check every on-site "raised $X" claim for round, amount, and investors.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e23", "e26"]`, `value: "No external venture rounds appear in company filings or news; the About page explicitly states the company is self-funded, matching public records."`, `statement: "Illustrative: no external funding appears in public records, matching example.com's explicit self-funded claim."`
- **Acceptance**: Shared rules apply; `@deep` requires `record` and `claims_match`.

## team.hiring

- **What to answer**: Current open roles on the careers page and what they reveal about priorities (`@quick` and `@deep`). `value` is a `list` of `{ role, location, posted }` (`posted`: date `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). Deep `sub_items`: `roles`.
- **How to research**: Check the site's Careers/Jobs link (header, footer, About page) and major job boards under the company name. Record role titles, locations, posting dates if shown, and whether hiring clusters in engineering, sales, content/SEO, or support.
- **Required sources**: `job_posts`.
- **Status**: `supported` (`claim_type: "verified"`) when open roles are observed; `not_found` (with `search_scope`) when no careers page or public job listings exist; `not_applicable` (with `reason`) if confirmed a solo operator with no hiring page.
- **Pitfalls**: Omit `posted` if a listing shows no date rather than guessing today's date; distinguish active open roles from stale closed postings cached in search results.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e24"]`, `value: [{ "role": "Full-Stack Engineer", "location": "Remote (US/EU)", "posted": "2026-08-19" }]`, `statement: "Illustrative: example.com has one open Full-Stack Engineer role (remote, posted 2026-08-19), indicating product-focused investment."`
- **Acceptance**: Shared rules apply; `posted` must match valid date format if provided; `@deep` requires `roles`.

## team.shape

- **What to answer**: Team makeup (roles, locations, outsourcing/partners) and whether this setup can sustain the product and growth pace (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `makeup`, `capacity`.
- **How to research**: Read `team_data.headcount`, `team_data.distribution`, and `product.cadence` (if recorded) from `get_site_dossier` first, then combine with `team.hiring` and founder statements about contractors or agencies.
- **Required sources**: `our_data`, `job_posts`, `founder_accounts`.
- **Status**: `supported` when dossier headcount/distribution and cadence support a grounded view (`claim_type: "estimated"` + `derivation` when assessing `capacity`); `uncertain` (`derivation`) when team size or contractor reliance is opaque; `not_found` (`search_scope`) if no team profile or founder info exists.
- **Pitfalls**: **Never state "`team_data.headcount` = N employees."** Always frame it accurately as "N profiles list the company as current employer on its company page" (which can include part-time contractors, advisors, or stale profiles, and miss unlinked staff).
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e13", "e27"]`, `value: "Company page lists 4 profiles (2 engineering, 1 design, 1 content/support, US/EU remote), matching its twice-monthly release pace and narrow product scope."`, `derivation: "Matched company-page profile count/roles against biweekly changelog cadence and single-product scope."`, `statement: "Illustrative: 4 company-page profiles (2 eng, 1 design, 1 content/support) fit example.com's biweekly shipping pace."`
- **Acceptance**: Shared rules apply; `@deep` requires `makeup` and `capacity`.

## team.unfair_edge

- **What to answer**: What conditions this site's playbook relies on (audience, network, capital, licenses, data) and whether a newcomer can obtain each (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `conditions`, `access`.
- **How to research**: Read `team.channels`, `engine.primary`, and `traffic.channels` (all required prerequisites) from `get_site_dossier`, plus `build.blockers` and `deps.*` if recorded. Isolate only the prerequisites that actually power the primary growth engine, then test whether a newcomer without the founder's history can acquire them.
- **Required sources**: `founder_accounts`, `our_data`.
- **Status**: `supported` (`claim_type: "estimated"` + `derivation`) when prerequisites and newcomer accessibility are clearly traced to dossier findings; `uncertain` (`derivation`) when the primary engine or founder advantage is unclear; `not_found` (`search_scope`) if prerequisites are missing.
- **Pitfalls**: Distinguish nice-to-have polish from true unfair advantages—if the primary engine is non-branded template SEO (62% of visits), a founder's 45k social following helped cold start but may not block a newcomer from replicating the SEO play.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e5", "e12", "e25"]`, `value: "Playbook relies on domain SEO authority (3 years of backlinks) and founder's 45k-follower launch channel; newcomers can replicate SEO over 6-12 months but lack instant launch reach."`, `derivation: "Compared traffic.channels (62% search, 22% social) against founder audience size and backlink history."`, `statement: "Illustrative: example.com's edge combines 3-year SEO authority (replicable over time) and a 45k founder audience (harder to match at launch)."`
- **Acceptance**: Shared rules apply; `@deep` requires `conditions` and `access`.
