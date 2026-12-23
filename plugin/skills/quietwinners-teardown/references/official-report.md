# When an official report exists

Cloud version only. Read this when `plan_teardown` returns `official_report.exists` `true`, before you quote.

- **Already bought** (`official_report.purchased` `true`): offer to read it first with `get_teardown_report`, at no cost, before spending on a fresh run.
- **Not bought**: give the user a two-way choice, and nothing else, unless they asked for a narrower scope. `official_report` already carries what you need, so do not open the report to quote it.
  1. **Unlock the official report**: `official_report.price_credits`, instant, none of their AI usage; all six chapters and the scorecard, with data as of `official_report.data_as_of`.
  2. **Run a fresh teardown**: `quote.credits`, at most `quote.max_credits`, `host_effort.minutes_low`–`minutes_high` minutes and their own AI; everything gathered today.

`official_report.freshness` says which one to recommend:

- `current`: the official report. Say what date its data is from, without a warning.
- `aging`: the official report, adding that traffic, pricing or rivals may have moved since.
- `dated`: the fresh run. Say plainly that the report is old.

With a choice prompt, a lighter scope or "not now" may be the third option. When the user asked for a scope narrower than `full`, you may add in one sentence what a full run would cost (`full_mode_comparison`).
