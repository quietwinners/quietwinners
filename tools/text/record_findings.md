# record_findings

## Title

Record evidence and findings

## Description

Save evidence and findings in your private Quiet Winners site research. For whoever works a card: a research subagent, or the main agent when it works alone. Charges only new screenshots (`usage_charges`) and skips them past the cap.

Quotes stay word for word, as `quote` explains. Register evidence first or inline via `ref`, up to 40 evidence items and 25 findings per call. An item that does not fit comes back with a `reason_code`, and smaller parts that arrived broken are listed in `warnings`; the rest is saved: resend only those. Your own judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) go here too. Each research item holds one answer: a second one comes back `ALREADY_ANSWERED` unless it names the version it replaces in `base_version`. A card ends with `wrap_up`; the main agent settles leads with `settle_leads`.

Returns a `summary`, `warnings`, the `evidence_id` of each evidence item, findings (`accepted`, or `rejected` with `reason_code`, `problems`, and a `method_ref` when the research itself falls short), `progress` (the plan's counts and spend; `missing` lists what your `card` still owes), `suggested_queries`, and `charged_credits`.

Examples:
```json
{"plan_id":"plan_123","card":"pricing","evidence":[{"ref":"q1","kind":"quote","url":"https://example.com/pricing","quote":"Pro plan: $19/month"}],"findings":[{"finding_id":"f1","question":"pricing.plans","level":"quick","status":"supported","claim_type":"verified","value":[{"plan":"Pro","price":19,"currency":"USD","period":"month"}],"statement":"Pro plans start at $19/month.","evidence":["q1"]}]}
{"plan_id":"plan_123","card":"usage","findings":[{"finding_id":"f2","question":"usage.retention_outcome","level":"deep","status":"not_found","statement":"No public retention data found.","sub_items":[{"id":"outcomes","status":"not_found","answer":"None is public."}],"search_scope":{"source_types":["community","review_sites","our_data"],"queries":["churn"]}}]}
```

## Local description

Save evidence and findings in this self-hosted server's Quiet Winners site research. For whoever works a card: a research subagent, or the main agent when it works alone.

Quotes stay word for word, as `quote` explains. Register evidence first or inline via `ref`, up to 40 evidence items and 25 findings per call. An item that does not fit comes back with a `reason_code`, and smaller parts that arrived broken are listed in `warnings`; the rest is saved: resend only those. Your own judgments (`top_dependency`, `build_time`, `direction_verdict`, `scores`) go here too. Each research item holds one answer: a second one comes back `ALREADY_ANSWERED` unless it names the version it replaces in `base_version`. A card ends with `wrap_up`; the main agent settles leads with `settle_leads`.

Returns a `summary`, `warnings`, the `evidence_id` of each evidence item, findings (`accepted`, or `rejected` with `reason_code`, `problems`, and a `method_ref` when the research itself falls short), `progress` (the plan's counts; `missing` lists what your `card` still owes), and `suggested_queries`.

Examples:
```json
{"plan_id":"plan_123","card":"pricing","evidence":[{"ref":"q1","kind":"quote","url":"https://example.com/pricing","quote":"Pro plan: $19/month"}],"findings":[{"finding_id":"f1","question":"pricing.plans","level":"quick","status":"supported","claim_type":"verified","value":[{"plan":"Pro","price":19,"currency":"USD","period":"month"}],"statement":"Pro plans start at $19/month.","evidence":["q1"]}]}
{"plan_id":"plan_123","card":"usage","findings":[{"finding_id":"f2","question":"usage.retention_outcome","level":"deep","status":"not_found","statement":"No public retention data found.","sub_items":[{"id":"outcomes","status":"not_found","answer":"None is public."}],"search_scope":{"source_types":["community","review_sites","our_data"],"queries":["churn"]}}]}
```

## Parameters

### card

Name of the card you are working on, from `cards` of `confirm_teardown_plan` or as the main agent named it. Optional; it records who found what and lets a follow-up card pick up where this one stopped.

### evidence

Batch of verbatim page quotes or hands-on observations to save before or alongside `findings` (up to 40 per call). Omit when citing existing `evidence_id` values only.

### evidence[].ref

Temporary id unique within this call (such as q1); must not start with lowercase "e" so it never collides with permanent `evidence_id` values. Cite it inside this call; the server returns permanent `evidence_id` values. To quote one passage of a post you read with `query_data_source`, use the number of the post (such as s3-7).

### evidence[].kind

Evidence type: `quote` (verbatim web excerpt) or `observation` (hands-on browser test steps).

### evidence[].url

Full URL of the page where the `quote` appears or the `observation` took place.

### evidence[].quote

**Copy the text word for word in the source page's original language; never translate or paraphrase it.** Required for `quote`. Open the page at `url` and copy from it, never from a search snippet. Keep to one short contiguous excerpt (up to 125 chars, or your fetch tool's verbatim limit if lower) without joining separate passages with ellipses. Of a post you read with `query_data_source`, copy the words that make your point, wherever they stand in it: the server keeps the whole post, adds who wrote it and when, and shows readers these words. Omit for `observation`.

### evidence[].steps

Ordered list of what you did and what the page showed, one step per item. Required for `observation`; omit for `quote`. Readers see the steps word for word in the report's list of sources: write them in the report's language, for someone who was not there. Leave out who did the check or passed it on, tool names, window sizes, ids, and status codes (say "the page is gone" instead). Good: `["Opened the pricing page signed out.", "It lists three plans, the cheapest at $9 a month."]`. Bad: `["Main agent's browser check, 1280x800, passed on as notes.", "GET /pricing (HTTP 200), compared with e15."]`.

### evidence[].screenshot

Set true only when the report should display this public page as an image; each new capture costs credits (repeated requests for the same page reuse it free). Never set it for a page that shows nudity or sexual content. Most quotes need none. For a screen only a browser can reach, the main agent uses `prepare_evidence_upload`. When the reply says `failed` or `skipped`, the evidence is still saved and `screenshot_note` gives the reason.

### evidence[].logged_in

For an `observation`: true when anything in `steps` only shows after signing in to the site, false when all of it is visible signed out. The report tells readers which it was, so always say.

### evidence[].source_name

Name readers know the source by (such as Trustpilot or The Guardian). Omit when the page's domain says enough.

### evidence[].title

Title of the page, video or post, as it stands there, for an `observation` too. Readers see it in the list of sources: give it when you know it, leave it out when there is none, and never make one up, such as "Pricing page check".

### evidence[].author

Who said or wrote the quoted words, by the name or handle on the page. Give it when you know it, leave it out when the page does not say, and never guess.

### evidence[].published_at

Date the source gives for itself: YYYY, YYYY-MM or YYYY-MM-DD. Give it whenever there is one.

### evidence[].data_as_of

Date the number or claim refers to, when it differs from the publication date: YYYY, YYYY-MM or YYYY-MM-DD.

### evidence[].counts_what

What a quoted number counts, when the quote alone does not say: who, where, over which period (such as "paying teams, worldwide").

### evidence[].operator_relation

Whether the person quoted is tied to the site: `affiliated`, or `none_found` after you checked. Omit when unchecked.

### evidence[].relation_note

How that person is tied to the site, or what you checked.

### findings

Answers to research items to save (up to 25 per call). Send each one as soon as it is settled, in the same turn as your next lookups: the first shows whether the format is right, and nothing is lost if you are cut off. Omit when registering `evidence` alone first.

### findings[].finding_id

An id you choose. Reuse it when you send the same finding again after a timeout or a rejection. When another research item already has it, the reply gives the finding a new one: cite the id in the reply. Never start with board- or d- (reserved for server-written findings).

### findings[].base_version

Version of the answer this one replaces, from `current` or `get_site_research`. The answer keeps its original `finding_id`. Omit for a research item without an answer.

### findings[].question

Research item id in unit.name format (such as `usage.voices` or `pricing.plans`). Must be part of the active plan.

### findings[].param

Parameter value for research items that take one, such as a rival hostname or candidate angle id. Omit for the others.

### findings[].level

Depth answered: `quick` (main answer only) or `deep` (all required `sub_items` answered with evidence).

### findings[].status

Outcome: `supported` (backed by evidence), `uncertain` (inconclusive; requires `derivation`), `refuted` (disproved by evidence), `not_found` (every required source was read and it is not there; requires `search_scope`), or `not_applicable` (does not apply; requires `reason`).

### findings[].claim_type

Source basis: `verified` (independent or verifiable record), `self_reported` (operator or founder claim without outside proof), or `estimated` (estimate or synthesis; requires `derivation`). Omit for `not_found` or `not_applicable`.

### findings[].value

Structured answer in the registry format of the research item (date, enum, list, range, or text). A list can also be sent as JSON text, all of it in one string. Omit for `not_found` or `not_applicable`.

### findings[].statement

One- or two-sentence factual conclusion summarizing the finding (required; aim for under 300 characters). Write in English by default; Chinese is allowed only when both the site and report language are Chinese.

### findings[].evidence

Supporting permanent `evidence_id` values from earlier calls, same-call temporary `ref` ids, or the `ref` of a post from `query_data_source` (such as s3-7), which is saved as evidence here. When one passage of a long post makes your point, register that passage under `evidence` with the same `ref`. Required for supported, refuted, or evidence-backed claims.

### findings[].sub_items

Required when `level` is `deep` on research items with registry sub-items; include every required sub-item. Omit for `quick`. The list can also be sent as JSON text, all of it in one string: `"sub_items": "[{\"id\":\"outcomes\",\"answer\":\"...\"}]"`. If a reply says that a list arrived without its content, send it this way at once and in every later call.

### findings[].sub_items[].id

Registry sub-item id (snake_case) defined for this research item.

### findings[].sub_items[].status

Sub-item outcome: `found` (default; directly backed by evidence), `inferred` (reasoned from cited evidence; requires finding `derivation`), or `not_found` (nothing turned up in the required checks; requires finding `search_scope` and may omit `evidence`).

### findings[].sub_items[].answer

Short factual answer for this sub-item (aim for under 500 characters).

### findings[].sub_items[].evidence

Permanent `evidence_id` values, same-call `ref` ids, or post `ref`s from `query_data_source` backing this sub-item.

### findings[].derivation

How an estimate, uncertain conclusion, or inferred sub-item was worked out, or what it rests on. Required when `status` is `uncertain`, `claim_type` is `estimated`, or any sub-item is `inferred`; optional otherwise.

### findings[].search_scope

Where you looked. Required when `status` or any sub-item is `not_found`; also send it with an `uncertain` answer when a source could not be read or everything has been checked.

### findings[].search_scope.source_types

Registry source type ids from the research item's sources (such as community, review_sites, our_data) that answered at least once, even with nothing in them.

### findings[].search_scope.failed_source_types

Source types you tried but could not read: an error, a timeout, a block, a login wall. While a required one is listed here, an item it leaves open is `uncertain`, not `not_found`.

### findings[].search_scope.queries

Exact search queries or page URLs checked while searching.

### findings[].search_scope.exhausted

Set true when every sensible source has been checked and the basis is still thin, so nobody sends another card after it.

### findings[].reason

Brief explanation of why this research item does not apply. Required when `status` is `not_applicable`; omit otherwise.

### findings[].event_date

Optional YYYY-MM-DD date when the event, claim, or metric occurred. Omit if unknown or not applicable.

### wrap_up

What a card leaves behind, sent once when it is done (with its last findings or alone); send {} when there is nothing. A later card on the same research items receives it. Each of its lists can also be sent as JSON text, all of it in one string.

### wrap_up.unfinished

Research items that still miss something.

### wrap_up.unfinished[].question

Id of the research item the gap belongs to.

### wrap_up.unfinished[].missing

What is missing.

### wrap_up.unfinished[].next_step

How to get it: the page, the query, the person to look for.

### wrap_up.leads

Things you came across outside your research items that could change the picture.

### wrap_up.leads[].seen

What you saw.

### wrap_up.leads[].source

Where: the URL, or the query and site.

### wrap_up.leads[].why

Why it is worth following.

### wrap_up.dead_ends

Ways that led nowhere, so nobody takes them again.

### wrap_up.dead_ends[].kind

`blocked` (could not be read), `empty` (read, nothing there) or `wrong_entity` (about another company or person of the same name).

### wrap_up.dead_ends[].target

What you were looking for, or whom you ran into.

### wrap_up.dead_ends[].source

The page, site or query you tried.

### wrap_up.dead_ends[].scope

How far you looked: pages, dates, search terms.

### wrap_up.dead_ends[].result

What came back.

### settle_leads

For the main agent: what becomes of leads listed in `open_leads`. Leads left open when the report is saved count as not used.

### settle_leads[].lead_id

Lead id from `open_leads` (such as l3).

### settle_leads[].decision

`new_card` (sent a card after it), `existing_card` (added to a card still running), `concluded` (settled from evidence at hand), `parked` (waiting for something; say what in `note`) or `not_used`.

### settle_leads[].note

One line on the reason, or on what a parked lead waits for.

## Local parameters

### evidence[].screenshot

Ignored on a self-hosted server, which takes no screenshots: save the quote or observation as text. The main agent sends images with `prepare_evidence_upload`.
