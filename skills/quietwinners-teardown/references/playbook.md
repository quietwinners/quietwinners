# Current Playbook (`playbook`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers eight questions explaining how the site currently acquires visits and users: `playbook.search_read`, `playbook.paid_read`, `playbook.clusters_read`, `playbook.content`, `playbook.ai_channel`, `playbook.direct_source`, `playbook.failed`, and `playbook.verified_at`. `find-a-direction` and `full` deepen all applicable questions. On confirm, our servers auto-collect `traffic.channels`, `search.overview`, `search.clusters`, `search.backlinks`, and `ads.libraries`; exact rankings (`search.rankings`) are fetched on demand via `query_data_source`. **Read `get_site_dossier` first and cite existing dossier evidence IDs—do not re-fetch auto-collected data.** Focus on interpreting baselines and researching what automated feeds miss (content, creators, communities, AI referrals, direct sources, and failed plays). **Date every play** and **record failed moves as valid findings**. Read two to five pages as needed; stop at `@quick` after grounding the main question, and populate every sub-item with original-page evidence at `@deep`.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main answer, >=1 evidence ID. `@deep`: `level: "deep"`, all registry `sub_items` IDs, each with `answer` and >=1 `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources + `queries`). `not_applicable`: requires `reason`. `uncertain` or `claim_type: "estimated"`: requires `derivation`.
- `value` must match the registry schema (`INVALID_ARGUMENTS` otherwise); after 3 rejections in one plan (`QUESTION_REJECTION_LIMIT`), only `uncertain` or `not_found` is accepted.

## playbook.search_read

- **What to answer**: Whether organic search is the primary source, plus which terms/pages drive visits and branded share (`@quick` and `@deep`). `value`: `text`. Deep `sub_items`: `share`, `terms_pages`.
- **How to research**: Read `traffic.channels` and `search.overview` via `get_site_dossier` (`@deep` also uses `search.backlinks` and on-demand `search.rankings`). **Judge whether organic search is the main source strictly from the search share in `traffic.channels`. Use keyword-ranking click estimates only for structure (top terms, landing pages, branded share)—never cite them as total search traffic volume.**
- **Required sources**: `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) from dossier baselines; `uncertain` (`derivation`) if sparse; `not_found` (`search_scope`) if server data failed.
- **Pitfalls**: Never quote keyword-tool click estimates as site visit totals; separate branded queries from non-branded discovery terms.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5", "e6"]`, `value: "Organic search leads at 62% of visits; non-branded '/templates/*' pages drive top rankings (<15% branded)."`, `statement: "Illustrative: organic search drives 62% of example.com visits via non-branded '/templates/*' pages."`
- **Acceptance**: Shared rules; `@deep` requires `share` and `terms_pages`.

## playbook.paid_read

- **What to answer**: Whether paid acquisition exists, its scale, and active/stopped windows (`@quick` and `@deep`). `value`: `text`. Deep `sub_items`: `presence`, `scale`.
- **How to research**: Read `ads.libraries` (active, stopped, `first_seen`/`last_seen`) and paid shares in `traffic.channels` via `get_site_dossier`.
- **Required sources**: `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) from ad libraries and paid share; `not_found` (`search_scope`) if collection failed.
- **Pitfalls**: Empty ad libraries do not prove zero paid spend—they cover major supported platforms only and miss sponsorships or separate advertiser entities; state which platforms were covered.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5", "e8"]`, `value: "Paid traffic is 2% of visits; covered ad libraries show 4 active search ads since 2026-07 and no active social ads."`, `statement: "Illustrative: example.com has 2% paid traffic with 4 active search ads running since 2026-07."`
- **Acceptance**: Shared rules; `@deep` requires `presence` and `scale`.

## playbook.clusters_read

- **What to answer**: Whether page clusters are an SEO play and whether they work (`@deep` only). `value`: `text`. Deep `sub_items`: `is_play`, `working`.
- **How to research**: Read `search.clusters` and `search.overview` in the dossier, then inspect 2–3 live sample URLs. **Judge using five signals, never page count alone**: (1) page count and update cadence, (2) content overlap across sample pages, (3) `noindex` tags and templated title patterns, (4) cluster rankings and estimated clicks, and (5) visual/content quality of sample pages.
- **Required sources**: `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) when signals align; `not_applicable` (`reason`) when no clusters exist; `uncertain` (`derivation`) when ranking attribution is unclear.
- **Pitfalls**: Thousands of paginated or thin pages do not make a working SEO play—verify indexability, uniqueness, and real non-branded rankings.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e6", "e7", "e25"]`, `value: "140 '/templates/{profession}' pages form a working SEO play: indexable templated titles, distinct copy, and 28 top-5 non-branded rankings."`, `sub_items: [{ "id": "is_play", "answer": "140 indexable templated pages with distinct copy.", "evidence": ["e7", "e25"] }, { "id": "working", "answer": "28 top-5 non-branded rankings in search.overview.", "evidence": ["e6", "e7"] }]`, `statement: "Illustrative: example.com's 140 '/templates/*' pages are a working SEO cluster with 28 top-5 rankings."`
- **Acceptance**: Shared rules; `@deep` only; requires `is_play` and `working`.

## playbook.content

- **What to answer**: Content, creator, and community plays and evidence of results (`@deep` only). `value`: `list` of `{ play, channel, result }`. Deep `sub_items`: `plays`, `results`.
- **How to research**: Read `social.company_accounts` and `traffic.channels` in the dossier first; then check the site's blog, free tools, creator partnerships, newsletters, and forum/video mentions for concrete traction signals.
- **Required sources**: `community`, `founder_accounts`, `news`, `own_site`.
- **Status**: `supported` (`claim_type: "verified"`) when plays and outcomes are documented; `not_found` (`search_scope`) if none exist.
- **Pitfalls**: Posting content is an activity, not a result—tie each play to observable traction or note clearly that results are unverified.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e12", "e26"]`, `value: [{ "play": "Free tax-calculator embed pitched to freelance newsletters", "channel": "newsletter", "result": "Featured in 6 newsletters with referral mentions" }]`, `sub_items: [{ "id": "plays", "answer": "Embeddable freelance tax calculator pitched to newsletters.", "evidence": ["e26"] }, { "id": "results", "answer": "Cited by 6 freelance newsletters with ongoing referral clicks.", "evidence": ["e12", "e26"] }]`, `statement: "Illustrative: example.com's embeddable tax calculator earned features in 6 freelance newsletters."`
- **Acceptance**: Shared rules; `@deep` only; requires `plays` and `results`.

## playbook.ai_channel

- **What to answer**: Whether AI traffic comes from AI answer recommendations, AI platform app/connector directories (assistant app stores, connectors, MCP directories), or AI chat ads (`@deep` only). `value`: `text`. Deep `sub_items`: `kind`, `evidence`.
- **How to research**: Read `traffic.channels` in the dossier for AI referral share, then look for directory listings, user prompts/statements, or ad disclosures that distinguish the three mechanisms.
- **Required sources**: `community`, `own_site`, `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) when direct evidence distinguishes the mechanism; `not_applicable` (`reason`) when AI traffic and directory presence are absent; `uncertain` (`derivation`) when AI traffic appears without mechanism proof; `not_found` (`search_scope`) if nothing found.
- **Pitfalls**: AI channel share alone cannot separate answer citations, directory apps, and chat ads—cite concrete listings or user statements.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5", "e27"]`, `value: "AI traffic (4%) stems from AI answer citations of '/templates/*' guides; no assistant directory app or chat ads found."`, `sub_items: [{ "id": "kind", "answer": "AI answer recommendations rather than directory installs or chat ads.", "evidence": ["e5", "e27"] }, { "id": "evidence", "answer": "Two community threads cite discovering example.com in AI answers; no assistant store listing exists.", "evidence": ["e27"] }]`, `statement: "Illustrative: example.com's 4% AI visits come from AI answer citations rather than directories or ads."`
- **Acceptance**: Shared rules; `@deep` only; requires `kind` and `evidence`.

## playbook.direct_source

- **What to answer**: Where direct traffic comes from when direct visits exceed 50% (`@deep` only; conditional `when: "direct-majority"`). `value`: `text`. Deep `sub_items`: `entry_points`.
- **How to research**: The server auto-marks this `not_applicable` when direct share is <=50%. When >50%, trace referrer-less entry points: apps and in-app links, QR codes/print, emails, group chats/communities, creator bio/video links, and AI assistants; report `not_found` honestly if untraceable.
- **Required sources**: `own_site`, `community`, `founder_accounts`.
- **Status**: `supported` when entry points are evidenced; `uncertain` (`derivation`) for partial clues; `not_found` (`search_scope`) if untraceable; `not_applicable` (`reason`) when direct <=50%.
- **Pitfalls**: High direct share often reflects email links, dark-social chats, or apps—not necessarily pure brand recall.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5", "e28"]`, `value: "Direct visits (56%) match invoice-reminder emails and client-shared invoice URLs sent over messaging apps."`, `sub_items: [{ "id": "entry_points", "answer": "Reminder email login links and shared client invoice links in messaging apps.", "evidence": ["e28"] }]`, `statement: "Illustrative: example.com's 56% direct share is driven by reminder emails and shared invoice links."`
- **Acceptance**: Shared rules; `@deep` only; requires `entry_points`.

## playbook.failed

- **What to answer**: Channels and moves tried that did not work, with dates (`@deep` only). `value`: `list` of `{ move, when, evidence }` (`when`: `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). Deep `sub_items`: `failed`.
- **How to research**: Check stopped campaigns in `ads.libraries` and dormant accounts in `social.company_accounts` via `get_site_dossier`, plus founder retrospectives, removed sections, and flat launch threads.
- **Required sources**: `our_data`, `community`, `founder_accounts`.
- **Status**: `supported` (`claim_type: "verified"`) when dated failed/stopped moves are evidenced; `not_found` (`search_scope`) if none are visible.
- **Pitfalls**: Distinguish brief seasonal pauses from truly halted campaigns or abandoned channels.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e8", "e29"]`, `value: [{ "move": "Paid social retargeting stopped after 6 weeks", "when": "2026-04", "evidence": "12 social ads inactive since 2026-04; founder cited high CAC" }]`, `sub_items: [{ "id": "failed", "answer": "Paid social halted in 2026-04 after high CAC.", "evidence": ["e8", "e29"] }]`, `statement: "Illustrative: example.com stopped a 12-ad social campaign in 2026-04 after high CAC."`
- **Acceptance**: Shared rules; `@deep` only; valid date in `when`; requires `failed`.

## playbook.verified_at

- **What to answer**: Latest evidence date showing each active play still works (`@deep` only). `value`: `list` of `{ play, verified_at }` (`verified_at`: `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`). Deep `sub_items`: `latest`.
- **How to research**: Pull exact dates from the primary evidence recorded under `playbook.search_read`, `playbook.paid_read`, and `playbook.content` (required prerequisites).
- **Required sources**: `our_data`, `community`.
- **Status**: `supported` (`claim_type: "verified"`) when every active play has a dated anchor; `uncertain` (`derivation`) if dates are ambiguous.
- **Pitfalls**: **Use the timestamp of the evidence itself (post date, ad `last_seen`, ranking snapshot)—never the date you ran the teardown.**
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e6", "e8", "e26"]`, `value: [{ "play": "Template SEO", "verified_at": "2026-10" }, { "play": "Search ads", "verified_at": "2026-10-12" }, { "play": "Newsletter embed", "verified_at": "2026-09-18" }]`, `sub_items: [{ "id": "latest", "answer": "SEO verified 2026-10, search ads 2026-10-12, newsletter embed 2026-09-18.", "evidence": ["e6", "e8", "e26"] }]`, `statement: "Illustrative: example.com's active plays carry latest working evidence from 2026-09-18 to 2026-10-12."`
- **Acceptance**: Shared rules; `@deep` only; valid date in `verified_at`; requires `latest`.
