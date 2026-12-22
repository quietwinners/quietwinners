# query_site_data

## Title

Fetch structured data questions for one site

## Description

Fetch specific structured data questions for one website from Quiet Winners hosted paid data sources without starting a full teardown plan. Spends credits, and every call needs `max_credits`: get the price first and ask the user.

To get the price, call with `max_credits` 0. Nothing is charged: `QUOTE_CHANGED` gives the price as `new_credits`, while data that costs nothing comes back at once. Share the price, and once the user agrees repeat the call with `max_credits` set to it. If the price rises past `max_credits`, nothing is charged and you get the new one.

Use this when you only need targeted data questions (such as `traffic.visits`, `search.overview`, `ads.libraries`, or `reviews_data.ratings`) for one `host`, when the user asks for data teardown plans skip (`search.backlinks` and exact keyword rankings, `search.rankings`), or when filling a comparison matrix outside a teardown. Requires a membership or past credit purchase (`MEMBERSHIP_REQUIRED` otherwise).

Slow sources may return `pending` with `task_id`: get on with other work, then call `get_task_result` instead of retrying. For full research and reports, use `plan_teardown`.

Examples:
```json
{"host":"example.com","questions":["traffic.visits","traffic.channels","search.overview"],"max_credits":0}
{"host":"example.com","questions":["traffic.visits","traffic.channels","search.overview"],"max_credits":10}
{"host":"example.com","questions":["traffic.rivals"],"params":{"host":"rival.example"},"max_credits":5}
{"host":"example.com","questions":["search.rankings"],"params":{"keyword":"nutrition label maker","country":"US","language":"en"},"max_credits":2}
```

## Local description

Fetch specific structured data questions for one website on this self-hosted Quiet Winners server without starting a full teardown plan. Tries free public sources, then user third-party keys, then a Quiet Winners data key; only a Quiet Winners data key spends Quiet Winners credits.

Use this for targeted data questions (`traffic.visits`, `search.overview`, `ads.libraries`, `reviews_data.ratings`), data teardown plans skip (`search.backlinks`, `search.rankings`), comparison matrices, or after the user approves a Quiet Winners credit quote from a teardown. Uncovered questions come back failed naming the keys that answer them and where keys go.

Without `max_credits`, nothing is charged: items that would cost credits fail with the credits needed. Share that quote and ask the user; only after approval, call again with `max_credits` set to the approved amount. If the cost rises past `max_credits`, nothing is charged and `QUOTE_CHANGED` returns the new quote: ask again first.

Slow sources return `pending` with `task_id`: get on with other work, then call `get_task_result`. For full research and reports, use `plan_teardown`.

Examples:
```json
{"host":"example.com","questions":["traffic.visits","traffic.channels","search.overview"]}
{"host":"example.com","questions":["traffic.visits"],"max_credits":4}
{"host":"example.com","questions":["search.rankings"],"params":{"keyword":"nutrition label maker","country":"US","language":"en"}}
```

## Parameters

### host

Target hostname to query, such as example.com. Any scheme or path is stripped.

### questions

Unique list of 1 to 15 registry data question ids to fetch for `host`.

### params

Optional parameters for parameterized questions (`traffic.rivals`, `search.rankings`, `social.founder_accounts`, `social.mentions`, `demand_terms.volume`). Applies to every question in the call, so send a parameterized question on its own with one item per call.

### params.host

Secondary or rival hostname for the requested question.

### params.keyword

Search keyword for the requested question.

### params.country

Two-letter ISO country code for the requested question.

### params.language

Language code for the requested question.

### params.name

Person, brand, or advertiser name for the requested question.

### params.url

Exact public page, store, or profile URL for the requested question. With `social.mentions`, a Reddit post to read with its comments, sent alone.

### params.query

Search query string for the requested question.

### params.platform

Platform to search for the requested question: `reddit`, `x`, `youtube`, `tiktok` or `hacker_news`.

### params.since

Earliest YYYY-MM-DD date to include.

### max_credits

Maximum credits this call may spend: `0` to get the price without spending, then the amount the user agreed to. The cloud version requires it on every call; if the price is higher, nothing is charged.

## Local parameters

### max_credits

Maximum Quiet Winners credits this call may spend (the user-approved amount). Only a Quiet Winners data key spends credits; omit `max_credits` to preview cost without spending.
