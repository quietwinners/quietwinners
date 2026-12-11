# Acquisition Channels (`acquisition`)

**Every evidence `quote` must keep the exact original language of the source page; never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers eight questions explaining how the site currently acquires visits and users: `acquisition.search_read`, `acquisition.paid_read`, `acquisition.clusters_read`, `acquisition.content`, `acquisition.ai_channel`, `acquisition.direct_source`, `acquisition.failed`, and `acquisition.verified_at`. `find-a-direction` and `full` deepen all applicable questions. On confirm, our servers auto-collect `traffic.channels`, `search.overview`, `search.clusters`, `search.backlinks`, and `ads.libraries`; exact rankings (`search.rankings`) are fetched on demand via `query_data_source`. **Read `get_site_research` (`detail: "findings"`, filtering with `units`) first and cite existing site research evidence IDs; do not re-fetch automatic sources that succeeded for the right entity.** If `ads.libraries` or `social.company_accounts` failed or matched the wrong advertiser or account, retry via `query_data_source` with the exact advertiser `name` or `url`. Research what automated baselines miss: competitor ad activity, first-hand commentary on ad performance, content strategy, creators, communities, AI referrals, direct sources, and failed plays. **Date every play with two dates**: when its effect first appeared, and the latest date of evidence showing it still works (`acquisition.verified_at`). **Record failed moves as valid findings.** Stop at `@quick` after grounding the main question from site research data plus at most one or two pages; at `@deep`, read two to five pages as needed and complete every sub-item with original-page evidence.

## Shared acceptance rules

- **Site research reads**: `get_site_research` defaults to `detail: "gaps"`. Pass `detail: "findings"` (optional `units` filter) to read recorded findings and auto-collected data.
- **Depth and sub-items**: `@quick` needs `level: "quick"`, main answer, >=1 evidence ID. `@deep` needs `level: "deep"` and every registry sub-item ID in `sub_items` with `answer` and `status` (`found` default, `inferred`, or `not_found`). `found`/`inferred` sub-items each need >=1 original-page `evidence` ID; `not_found` sub-items may omit `evidence`. Overall `status` and `claim_type` follow the main question; never downgrade the finding because one sub-item is `inferred` or `not_found`.
- **Evidence IDs and `ref`s**: Permanent IDs look like `e12`. Temporary `evidence[].ref` IDs must not start with lowercase `e` (e.g., `q1`) and apply only within the same `record_findings` call; later calls must cite the permanent `e<N>` ID.
- **Required fields and `refuted`**: `search_scope` is required whenever the finding or any sub-item is `not_found`: in both cases, `source_types` must include **every** required source type in that question's registry `sources` (omitting any fails with `INVALID_ARGUMENTS`), plus `queries`; `reason` for `not_applicable`; `derivation` when `status` is `uncertain`, `claim_type` is `estimated`, or any sub-item is `inferred` (optional otherwise). `refuted` is rare (requires an entity-complete authoritative record or contradictory primary/operator documents; backed negatives on existence questions are `supported`) and rarely used here.
- **Provenance (`claim_type`)**: `verified` = independent/authoritative records or the subject's own verifiable records/pages; `self_reported` = uncorroborated operator/founder claims; `estimated` = tool/model estimates (including server `traffic.channels` shares and search volumes), forecasts, or synthesized assessments. Findings citing `traffic.channels` shares must use `estimated` + `derivation`; mixed lists, and `uncertain` findings weighing multiple evidence sides, take the weakest tier (`verified` > `self_reported` > `estimated`).
- **Values and rejection cap**: `value` must match the registry schema (`INVALID_ARGUMENTS` otherwise). Fill fields present in sources and omit absent ones. After 3 rejections per question (`QUESTION_REJECTION_LIMIT`), only `uncertain` or `not_found` is accepted.

## acquisition.search_read

- **What to answer**: Whether organic search is the main source, plus which terms/pages drive visits and branded share (`@quick` and `@deep`). `value`: `text`. Deep `sub_items`: `share`, `terms_pages`.
- **How to research**: Read `traffic.channels` and `search.overview` via `get_site_research` (`detail: "findings"`; `@deep` adds `search.backlinks` and on-demand `search.rankings`). **Judge whether organic search is the main source strictly from `traffic.channels`. Use keyword-ranking click estimates only for structure (top terms, landing pages, branded share); never cite them as total search visit volume.** Note when search traction first appeared if visible.
- **Required sources**: `our_data`.
- **Status**: `supported` (`claim_type: "estimated"` + `derivation`) from `traffic.channels` share estimates and search baselines; `uncertain` (`derivation`) if sparse; `not_found` (`search_scope`) if server data failed.
- **Pitfalls**: Never quote keyword-tool click estimates as visit totals, and never conflate channel-mix share with keyword structure (state them as two separate facts). Separate branded from non-branded terms.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e5", "e6"]`, `value: "Channel mix: organic search leads at 62% of estimated visits. Keyword structure: top rankings concentrate on non-branded '/templates/*' pages (<15% branded)."`, `derivation: "Organic share (62%) is from estimated traffic.channels; keyword/page structure is from search.overview."`, `statement: "Organic search leads example.com's estimated traffic at 62% (channel mix); top rankings center on non-branded '/templates/*' pages (keyword structure)."`
- **Acceptance**: Shared rules; `@deep` requires `share` and `terms_pages`.

## acquisition.paid_read

- **What to answer**: Whether paid acquisition exists, its scale, and active/stopped windows (`@quick` and `@deep`). `value`: `text`. Deep `sub_items`: `presence`, `scale`.
- **How to research**: Read `ads.libraries` (active, stopped, `first_seen`/`last_seen`) and paid share in `traffic.channels` via `get_site_research` (`detail: "findings"`). If auto-collected `ads.libraries` failed or matched the wrong advertiser entity, retry via `query_data_source` (`question: "ads.libraries"`) with the correct advertiser `name` or exact `url` before concluding nothing was found. Note competitor ad activity and first-hand ad-performance commentary when found.
- **Required sources**: `our_data`.
- **Status**: `supported` (`claim_type: "estimated"` + `derivation` when citing estimated paid share from `traffic.channels`; `"verified"` if grounded solely in `ads.libraries`); `not_found` (`search_scope`) only if `ads.libraries` still fails after retrying with the right name/URL and paid share data is unavailable.
- **Pitfalls**: Empty ad libraries do not prove zero spend; they cover major supported platforms only and miss sponsorships or separate advertiser entities. State which platforms were covered.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e5", "e8"]`, `value: "Paid traffic is 2% of estimated visits; covered ad libraries show 4 active search ads since 2026-07 and no active social ads."`, `derivation: "Paid share (2%) comes from estimated traffic.channels; ad count and start date come from ads.libraries."`, `statement: "example.com has 2% estimated paid traffic and 4 active search ads running since 2026-07 in covered ad libraries."`
- **Acceptance**: Shared rules; `@deep` requires `presence` and `scale`.

## acquisition.clusters_read

- **What to answer**: Whether page clusters are an SEO play and whether they work (`@deep` only). `value`: `text`. Deep `sub_items`: `is_play`, `working`.
- **How to research**: Read `search.clusters` and `search.overview` via `get_site_research` (`detail: "findings"`), then inspect 2-3 live sample URLs. **Judge by five signals, never page count alone**: (1) page count and update cadence, (2) content overlap across samples, (3) `noindex` tags and title patterns, (4) cluster rankings and estimated clicks, and (5) visual/content quality.
- **Required sources**: `our_data`.
- **Status**: `supported` (`claim_type: "verified"` from observed sample pages and rankings; `"estimated"` + `derivation` if relying on estimated click volumes); `not_applicable` (`reason`) if no clusters exist; `uncertain` (`derivation`) if attribution is unclear.
- **Pitfalls**: Thousands of paginated or thin pages do not make a working SEO play; verify indexability, uniqueness, and real non-branded rankings.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e6", "e7", "e25"]`, `value: "140 '/templates/{profession}' pages form a working SEO play: indexable templated titles, distinct copy, and 28 top-5 non-branded rankings."`, `sub_items: [{ "id": "is_play", "answer": "140 indexable templated pages with distinct copy.", "evidence": ["e7", "e25"] }, { "id": "working", "answer": "28 top-5 non-branded rankings in search.overview.", "evidence": ["e6", "e7"] }]`, `statement: "example.com's 140 '/templates/*' pages are a working SEO cluster with 28 top-5 non-branded rankings."`
- **Acceptance**: Shared rules; `@deep` only; requires `is_play` and `working`.

## acquisition.content

- **What to answer**: Content, creator, and community plays and dated evidence of results, including when effects first appeared (`@deep` only). `value`: `list` of `{ play, channel, result }`. Deep `sub_items`: `plays`, `results`.
- **How to research**: Read `social.company_accounts` (retry via `query_data_source` with exact `url` if auto-collection matched the wrong account) and `traffic.channels` via `get_site_research` (`detail: "findings"`), then inspect the blog, free tools, creator partnerships, newsletters, and forum/video mentions for dated traction.
- **Required sources**: `community`, `founder_accounts`, `news`, `own_site`.
- **Status**: `supported` (`claim_type: "verified"` for independent evidence; `"self_reported"` for founder/operator claims; `"estimated"` + `derivation` if citing channel shares; mixed lists take the weakest tier); `not_found` (`search_scope`) if none exist.
- **Pitfalls**: Posting content is activity, not a result; tie each play to dated traction or mark `results` `status: "not_found"` with `search_scope` listing all four required `source_types` (`community`, `founder_accounts`, `news`, `own_site`) plus `queries`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e12", "e26"]`, `value: [{ "play": "Free tax-calculator embed pitched to freelance newsletters", "channel": "newsletter", "result": "Featured in 6 newsletters starting 2026-03 with recurring referral mentions" }]`, `sub_items: [{ "id": "plays", "answer": "Embeddable freelance tax calculator pitched to newsletters.", "evidence": ["e26"] }, { "id": "results", "answer": "Cited by 6 freelance newsletters starting 2026-03 with referral mentions.", "evidence": ["e12", "e26"] }]`, `statement: "example.com's embeddable tax calculator earned features in 6 freelance newsletters starting 2026-03."`
- **Acceptance**: Shared rules; `@deep` only; requires `plays` and `results`.

## acquisition.ai_channel

- **What to answer**: Whether AI traffic comes from AI answer recommendations, AI app/connector directories (assistant stores, connectors, MCP directories), or AI chat ads (`@deep` only). `value`: `text`. Deep `sub_items`: `kind`, `evidence`.
- **How to research**: Read `traffic.channels` via `get_site_research` (`detail: "findings"`) for AI share, then check directory listings, user prompts/statements, or ad disclosures separating the three mechanisms.
- **Required sources**: `community`, `own_site`, `our_data`.
- **Status**: `supported` (`claim_type: "estimated"` + `derivation` when citing estimated AI share; `"verified"` if citing only observed listings/statements without share estimates); `not_applicable` (`reason`) when AI traffic and directory presence are absent; `uncertain` (`derivation`) when AI traffic lacks mechanism proof; `not_found` (`search_scope`) if nothing found.
- **Pitfalls**: AI channel share alone cannot separate answer citations, directory apps, and chat ads; cite concrete listings or user statements.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e5", "e27"]`, `value: "Estimated AI traffic (4%) stems from AI answer citations of '/templates/*' guides; no assistant directory app or chat ads found."`, `sub_items: [{ "id": "kind", "answer": "AI answer recommendations rather than directory installs or chat ads.", "evidence": ["e5", "e27"] }, { "id": "evidence", "answer": "Two community threads cite discovering example.com in AI answers; no assistant store listing exists.", "evidence": ["e27"] }]`, `derivation: "AI share (4%) comes from estimated traffic.channels; citation mechanism is observed in community threads."`, `statement: "example.com's 4% estimated AI visits come from AI answer citations rather than directories or ads."`
- **Acceptance**: Shared rules; `@deep` only; requires `kind` and `evidence`.

## acquisition.direct_source

- **What to answer**: Where direct traffic comes from when direct visits exceed 50% (`@deep` only; conditional `when: "direct-majority"`). `value`: `text`. Deep `sub_items`: `entry_points`.
- **How to research**: The server auto-marks this `not_applicable` when direct share is <=50%. When >50%, trace referrer-less entry points: apps and in-app links, QR codes/print, emails, group chats/communities, creator bio/video links, and AI assistants; report `not_found` honestly if untraceable.
- **Required sources**: `own_site`, `community`, `founder_accounts`.
- **Status**: `supported` (`claim_type: "estimated"` + `derivation` when citing estimated direct share; `"verified"` if reporting only observed entry points without share estimates); `uncertain` (`derivation`) for partial clues; `not_found` (`search_scope`) if untraceable; `not_applicable` (`reason`) when direct <=50%.
- **Pitfalls**: High direct share often reflects email links, dark-social chats, or apps, not necessarily pure brand recall.
- **Example (illustrative, separate direct-heavy site)**: `level: "deep"`, `status: "supported"`, `claim_type: "estimated"`, `evidence: ["e15", "e28"]`, `value: "Estimated direct visits (56%) match reminder emails and client-shared links sent over messaging apps."`, `sub_items: [{ "id": "entry_points", "answer": "Reminder email login links and shared client links in messaging apps.", "evidence": ["e28"] }]`, `derivation: "Direct share (56%) comes from estimated traffic.channels; entry links are observed in user posts."`, `statement: "direct-app.example's 56% estimated direct share aligns with reminder emails and links shared in messaging apps."`
- **Acceptance**: Shared rules; `@deep` only; requires `entry_points`.

## acquisition.failed

- **What to answer**: Channels and moves tried that did not work, with dates (`@deep` only). `value`: `list` of `{ move, when, evidence }` (`when`: `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). Deep `sub_items`: `failed`.
- **How to research**: Check stopped campaigns in `ads.libraries` and dormant accounts in `social.company_accounts` via `get_site_research` (`detail: "findings"`), plus founder retrospectives, removed sections, and flat launch threads.
- **Required sources**: `our_data`, `community`, `founder_accounts`.
- **Status**: `supported` (`claim_type: "verified"` for stopped ad-library campaigns, dormant public accounts, or archived pages; `"self_reported"` when any listed item relies on founder retrospectives, taking the weakest tier); `not_found` (`search_scope`) if none appear (do not submit `value: []` as `supported`, since absence of mention does not prove nothing failed).
- **Pitfalls**: Distinguish brief seasonal pauses from truly halted campaigns or abandoned channels.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e8"]`, `value: [{ "move": "Paid social retargeting stopped after 6 weeks", "when": "2026-04", "evidence": "12 social ads inactive since 2026-04 in covered ad libraries with no restart" }]`, `sub_items: [{ "id": "failed", "answer": "12 paid social ads ran 6 weeks and stopped in 2026-04 with no restarts.", "evidence": ["e8"] }]`, `statement: "example.com halted a 12-ad paid social campaign in 2026-04 after 6 weeks with no restart."`
- **Acceptance**: Shared rules; `@deep` only; valid date in `when`; requires `failed`.

## acquisition.verified_at

- **What to answer**: Latest evidence date showing each active play still works (`@deep` only). `value`: `list` of `{ play, verified_at }` (`verified_at`: `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). Deep `sub_items`: `latest`.
- **How to research**: Pull latest working-evidence dates from `acquisition.search_read`, `acquisition.paid_read`, and `acquisition.content` (required prerequisites) via `get_site_research` (`detail: "findings"`). Record the *latest* working date here (first-effect dates belong in individual play findings).
- **Required sources**: `our_data`, `community`.
- **Status**: `supported` (`claim_type: "verified"` when every date comes from verified primary records such as ad `last_seen`, ranking snapshots, or timestamped public posts; `"self_reported"` or `"estimated"` + `derivation` if any date relies on founder claims or estimated traffic snapshots); `uncertain` (`derivation`) if dates are ambiguous.
- **Pitfalls**: **Use the timestamp of the evidence itself (post date, ad `last_seen`, ranking snapshot), never the date you ran the teardown.**
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e6", "e8", "e26"]`, `value: [{ "play": "Template SEO", "verified_at": "2026-10" }, { "play": "Search ads", "verified_at": "2026-10-12" }, { "play": "Newsletter embed", "verified_at": "2026-09-18" }]`, `sub_items: [{ "id": "latest", "answer": "SEO verified 2026-10, search ads 2026-10-12, newsletter embed 2026-09-18.", "evidence": ["e6", "e8", "e26"] }]`, `statement: "example.com's active plays carry latest working evidence from 2026-09-18 to 2026-10-12."`
- **Acceptance**: Shared rules; `@deep` only; valid date in `verified_at`; requires `latest`.
