# Launch and Early Days (`origin`)

**Every evidence `quote` must keep the exact original language of the source page—never translate quotes.** Write finding statements and sub-item answers in English by default.

This unit covers four questions tracing how the site started, found its first users, evolved, and whether it inherited legacy domain momentum: `origin.launch`, `origin.cold_start`, `origin.pivots`, and `origin.migration`. All four are deepened in `full`; `origin.launch@quick` and `origin.cold_start@deep` also feed targeted focuses. On plan confirmation, our servers automatically collect `timeline_data.registered`, `timeline_data.first_seen`, and `timeline_data.first_mentions`, and derive `traction.time`—**always read `get_site_dossier` first**. **Perform domain registration, TLS certificate, or corporate registry archaeology only when needed to test whether traffic came from an old-domain migration or to rule out a same-name collision**; treat raw archaeology details as verification aids, not narrative padding. Expect to read two to four pages across launch posts, archive snapshots, and founder interviews; stop at `@quick` once the main question is grounded, and populate every sub-item with original-page evidence at `@deep`.

## Shared acceptance rules

- `@quick`: `level: "quick"`, main question answered, at least one evidence ID.
- `@deep`: `level: "deep"`, every registry sub-item ID included in `sub_items`, each with `answer` and at least one `evidence` ID.
- `not_found`: requires `search_scope` (`source_types` covering all required sources, plus `queries` tried).
- `not_applicable`: requires `reason`.
- `uncertain` or `claim_type: "estimated"`: requires `derivation` explaining the reasoning.
- `value`: must match the registry schema (fields, enums, date formats); invalid shapes fail with `INVALID_ARGUMENTS`.
- Rejection cap: after 3 rejections for one question in a plan (`QUESTION_REJECTION_LIMIT`), the server only accepts `uncertain` or `not_found`.

## origin.launch

- **What to answer**: When the current product first became publicly usable and which record dates it (`@quick` and `@deep`). `value` is a `date` (`YYYY-MM-DD`, `YYYY-MM`, or `YYYY` matching the precision supported by the primary source; use day precision whenever available, never invent a day or month). Deep `sub_items`: `first_public` (when the product first became publicly usable), `dating` (which record dates it: launch post, archive snapshot, registration, or first mention).
- **How to research**: Read `timeline_data.registered`, `timeline_data.first_seen`, and `timeline_data.first_mentions` from `get_site_dossier` first. Then check the site's earliest blog/changelog post, launch platform posts (e.g., Product Hunt, Hacker News), archived homepage snapshots, or launch press to pinpoint when the *current product* went live.
- **Required sources**: `own_site`, `launch_platforms`, `web_archive`, `news`.
- **Status**: `supported` (`claim_type: "verified"`) when a launch post, press piece, or live product archive clearly dates first public availability; `uncertain` (with `derivation`) when only registration or delayed archive snapshots exist leaving a wide window; `not_found` (with `search_scope`) if no dating record exists.
- **Pitfalls**: **Domain registration date is not launch date**—domains often sit parked or host a different product for years. If the domain previously hosted an unrelated site, date when the *current* product first became publicly usable and record the prior domain history under `origin.migration`.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e2", "e19"]`, `value: "2023-05-14"`, `sub_items: [{ "id": "first_public", "answer": "Current browser invoice builder first went live publicly on 2023-05-14.", "evidence": ["e19"] }, { "id": "dating", "answer": "Dated by the founder's Product Hunt launch post on 2023-05-14; domain was registered earlier in 2022-11.", "evidence": ["e2", "e19"] }]`, `statement: "Illustrative: example.com's current product first launched publicly on 2023-05-14, dated by its Product Hunt post."`
- **Acceptance**: Shared rules apply; `value` must match `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`; `@deep` requires `first_public` and `dating`.

## origin.cold_start

- **What to answer**: Where the product first launched or was shared, how it was received, and who the earliest users were (`@quick` and `@deep`). `value` is `text`. Deep `sub_items`: `first_channel` (first launch/share channel), `reception` (votes, comments, sign-ups, or press response), `early_users` (who the first users were and how they found it).
- **How to research**: Read `timeline_data.first_mentions` in `get_site_dossier` first to locate the earliest Hacker News, Product Hunt, or Reddit threads. Follow those links and search founder retrospectives, launch posts, podcasts, and early press to capture launch metrics and how early adopters discovered the product.
- **Required sources**: `launch_platforms`, `community`, `founder_accounts`, `news`.
- **Status**: `supported` (`claim_type: "verified"` for public launch metrics/threads, `"self_reported"` if relying strictly on founder recollections of early users); `uncertain` (with `derivation`) if only partial fragments exist; `not_found` (with `search_scope`) if no early launch trace survives.
- **Pitfalls**: Do not assume a later big launch post was the actual cold start—check timestamps against `timeline_data.first_mentions` and early forum shares.
- **Example (illustrative)**: `level: "quick"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e19", "e20"]`, `value: "Launched on Product Hunt (2023-05-14, 310 upvotes) and a freelance subreddit thread; first users were independent designers replacing Word templates."`, `statement: "Illustrative: example.com started via a 310-upvote Product Hunt launch and a freelance subreddit post targeting solo designers."`
- **Acceptance**: Shared rules apply; `@deep` requires `first_channel`, `reception`, and `early_users`.

## origin.pivots

- **What to answer**: Major changes of audience, business model, owner, or product—with dates and whether traffic or usage changed afterward (`@quick` and `@deep`). `value` is a `list` of `{ date, kind, change }`, where `date` is `YYYY`, `YYYY-MM`, or `YYYY-MM-DD` and `kind` is `audience`, `business_model`, `owner`, or `product`. Deep `sub_items`: `events` (each pivot with its date), `effect` (whether traffic or user trajectory shifted afterward, checked against the traffic curve).
- **How to research**: Compare archived homepage/pricing snapshots (`web_archive`), changelogs/blogs (`own_site`), founder posts (`founder_accounts`), and acquisition/rebrand news (`news`) alongside `traffic.visits` history in `get_site_dossier`. Map each version, positioning, or pricing shift onto the traffic curve to see which change actually moved traction.
- **Required sources**: `own_site`, `web_archive`, `news`, `founder_accounts`.
- **Status**: `supported` (`claim_type: "verified"`) when dated pivots are verified (or when archive/changelog review confirms no major pivot occurred—record `not_found` with `search_scope` or a concise `supported` summary noting continuous focus); `uncertain` (with `derivation`) if an archive change occurred without clear dates or attribution.
- **Pitfalls**: Minor UI redesigns are not pivots—record substantive shifts in target audience, pricing/monetization model, ownership, or core product direction, and explicitly check whether traffic moved after the change.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e5", "e21", "e22"]`, `value: [{ "date": "2024-06", "kind": "business_model", "change": "Switched from $19 one-time download to $12/month Pro subscription" }]`, `sub_items: [{ "id": "events", "answer": "Moved from a $19 one-time fee to a $12/month subscription in 2024-06 per archived pricing pages.", "evidence": ["e21", "e22"] }, { "id": "effect", "answer": "Monthly visits rose 2.4x over the 6 months after launching free template pages alongside the new model.", "evidence": ["e5", "e22"] }]`, `statement: "Illustrative: example.com shifted from $19 one-time to $12/month subscriptions in 2024-06 alongside a 2.4x traffic rise."`
- **Acceptance**: Shared rules apply; `kind` must be `audience`, `business_model`, `owner`, or `product`; `date` must be valid; `@deep` requires `events` and `effect`.

## origin.migration

- **What to answer**: Whether traffic came from an old domain migration or legacy audience momentum (`@deep` only; investigate deeply only when in doubt). `value` is an `enum`: `none`, `old_domain`, `legacy_momentum`, or `unclear`. Deep `sub_items`: `signals` (redirects, rebrand, or prior product clues), `curve` (whether the traffic curve starts before the current product launched).
- **How to research**: Read `timeline_data.registered`, `timeline_data.first_seen`, and `traffic.visits` from `get_site_dossier` first. If registration, archive snapshots, and traffic curve all line up cleanly with `origin.launch` and no redirect or rebrand hints appear, record `none` with a brief factual basis—do not waste pages on deep archaeology. When suspicious signals appear (domain far older than launch, traffic already high on day one, 301 redirects from an older brand, or founder migrating an existing newsletter/product), inspect archive snapshots, redirect chains, and press announcements.
- **Required sources**: `web_archive`, `news`, `own_site`, `our_data`.
- **Status**: `supported` (`claim_type: "verified"`) when signals clearly establish `none`, `old_domain`, or `legacy_momentum`; `uncertain` (with `derivation`) when evidence points to `unclear`.
- **Pitfalls**: Do not conflate an ordinary early parked domain (zero content, zero traffic) with an `old_domain` migration that transferred rankings and traffic.
- **Example (illustrative)**: `level: "deep"`, `status: "supported"`, `claim_type: "verified"`, `evidence: ["e2", "e5"]`, `value: "none"`, `sub_items: [{ "id": "signals", "answer": "No redirects, prior unrelated brand, or inherited site found in archive snapshots.", "evidence": ["e2"] }, { "id": "curve", "answer": "Traffic history stays near zero until after the 2023-05 public launch.", "evidence": ["e5"] }]`, `statement: "Illustrative: example.com shows no old-domain migration or legacy momentum; traffic began after its 2023-05 launch."`
- **Acceptance**: Shared rules apply; `@deep` only; `value` must be `none`, `old_domain`, `legacy_momentum`, or `unclear`; requires `signals` and `curve`.
