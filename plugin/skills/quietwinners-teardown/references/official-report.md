# When an official report exists

Cloud version only. Read this when `plan_teardown` returns `official_report.exists` `true`, before you quote. It changes what you say and offer in the **Ask** step of the skill, not how you ask: with an interactive choice tool, call it with the options below, and never list or number them in the message.

- **Already bought** (`official_report.purchased` `true`)
  - Message: they can read the official report first with `get_teardown_report`, at no cost, before spending on a fresh run.
  - Options: read the official report (no cost, recommended) / run a fresh teardown (price and minutes) / not now.
- **Not bought**
  - Message: compare two ways in plain sentences, not as a list, and bring up no third one. The official report costs `official_report.price_credits`, opens at once and uses none of their AI: all six chapters and the scorecard, with data as of `official_report.data_as_of`. A fresh teardown in the scope they asked for costs `quote.credits`, at most `quote.max_credits`, and takes `host_effort.minutes_low`–`minutes_high` minutes and their own AI: everything in it is gathered today. `official_report` already carries what you need, so do not open the report to quote it.
  - Options: unlock the official report (price, opens at once) / run a fresh teardown (price and minutes) / a lighter scope or not now.

`official_report.freshness` says which of those two to recommend and put first:

- `current`: the official report. Say what date its data is from, without a warning.
- `aging`: the official report, adding that traffic, pricing or rivals may have moved since.
- `dated`: the fresh teardown. Say plainly that the report is old.

When the user asked for a scope narrower than `full`, you may add in one sentence what a full run would cost (`full_mode_comparison`).
