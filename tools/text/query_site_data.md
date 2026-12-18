# query_site_data

## Title

Fetch structured data questions for one site

## Description

Fetch one or more structured data questions for a single website from Quiet Winners hosted paid data sources without opening a full teardown plan. It spends credits: share the expected cost and ask the user before spending credits.

Use this tool when you only need specific data questions (such as `traffic.visits`, `search.overview`, `ads.libraries`, or `reviews_data.ratings`) for one `host`, when the user asks for data that teardown plans do not collect (`search.backlinks` and exact keyword rankings, `search.rankings`), or when enriching a comparison matrix outside a teardown workflow. It needs a membership or a past credit purchase and returns `MEMBERSHIP_REQUIRED` otherwise. Pass `max_credits` to enforce a hard spending ceiling; if the required cost exceeds `max_credits`, no credits are charged and the server returns the updated quote.

Slow upstream sources may answer `pending` with `task_id` and `retry_after_seconds`; wait at least `retry_after_seconds` and poll `get_task_result` instead of repeating the call. For full evidence-backed research and report generation, use `plan_teardown` instead.

Examples:
```json
{"host":"example.com","questions":["traffic.visits","traffic.channels","search.overview"],"max_credits":10}
{"host":"example.com","questions":["traffic.rivals"],"params":{"host":"rival.example"},"max_credits":5}
{"host":"example.com","questions":["search.rankings"],"params":{"keyword":"invoice generator","country":"US","language":"en"},"max_credits":2}
```

## Local description

Fetch one or more structured data questions for a single website on this self-hosted Quiet Winners server without opening a full teardown plan. Each question goes to free public sources, then the user's own third-party keys, then a Quiet Winners data key; only a Quiet Winners data key spends Quiet Winners credits.

Use this tool when you only need specific data questions (such as `traffic.visits`, `search.overview`, `ads.libraries`, or `reviews_data.ratings`) for one `host`, when the user asks for data that teardown plans do not collect (`search.backlinks` and exact keyword rankings, `search.rankings`), when enriching a comparison matrix outside a teardown workflow, or when the user approved spending Quiet Winners credits on data a teardown quoted. A question no key covers comes back failed and names the keys that would answer it, and where a key goes.

A call without `max_credits` spends no Quiet Winners credits: a question that would cost credits comes back failed with the credits it needs. Share that number and ask the user; only after they agree, call again with `max_credits` set to the approved amount. If the cost then exceeds `max_credits`, nothing is charged and `QUOTE_CHANGED` returns the new number: ask again before retrying.

Slow upstream sources may answer `pending` with `task_id` and `retry_after_seconds`; wait at least `retry_after_seconds` and poll `get_task_result` instead of repeating the call. For full evidence-backed research and report generation, use `plan_teardown` instead.

Examples:
```json
{"host":"example.com","questions":["traffic.visits","traffic.channels","search.overview"]}
{"host":"example.com","questions":["traffic.visits"],"max_credits":4}
{"host":"example.com","questions":["search.rankings"],"params":{"keyword":"invoice generator","country":"US","language":"en"}}
```

## Parameters

### host

Target website hostname to fetch data for, such as example.com. Any scheme or path is stripped by the server.

### questions

Unique list of 1 to 15 registry data question ids to fetch for `host` in one batch.

### params

Optional query parameters required by parameterized on-demand questions (such as `traffic.rivals`, `search.rankings`, `social.founder_accounts`, `social.mentions`, or `demand_terms.volume`). They apply to every question in the call, so request a parameterized question on its own, with one keyword or item per call.

### params.host

Secondary or rival hostname parameter for the requested question.

### params.keyword

Search keyword parameter for the requested question.

### params.country

Two-letter ISO country code parameter for the requested question.

### params.language

Language code parameter for the requested question.

### params.name

Person, brand, or advertiser name parameter for the requested question.

### params.url

Exact public page, store, or profile URL parameter for the requested question.

### params.query

Search query text parameter for the requested question.

### params.platform

Social platform parameter (`reddit` or `x`) for the requested question.

### params.since

Earliest YYYY-MM-DD date to include in the requested question.

### max_credits

Optional maximum credits willing to spend on this single-site batch fetch. Required for paid cloud requests; if the actual quote exceeds `max_credits`, the request is rejected with no charge.

## Local parameters

### max_credits

Most Quiet Winners credits this call may spend: the amount the user approved. Only a Quiet Winners data key spends credits; without `max_credits` nothing is spent, and a question that would cost credits comes back failed with the credits it needs.
