# Shared parameters

## site

Target website hostname, such as example.com. Any scheme or path is stripped by the server; use the normalized hostname returned by the server in later calls.

## cursor

Opaque `next_cursor` token from the previous response. Pass it unchanged to fetch the next page; omit it on the first call.

## limit

Maximum number of items to return per page. Defaults and maximums vary by tool; omit to use the tool default.

## plan_id

Active teardown plan id returned by `confirm_teardown_plan`. Pass it to every tool call made inside that plan.
