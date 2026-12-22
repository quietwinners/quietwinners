# plan_teardown

## Title

Plan and quote a site teardown

## Description

For the main agent: calculate the scope, research cards, data lists, and credit quote for a Quiet Winners site teardown, returning a signed `plan_token`. Read-only: spends or reserves nothing.

Use when the user asks to tear down a site, see how it grew or makes money, or decide whether to build one. Default `mode` is `full` unless they ask for entry angles (`find-a-direction`), a fast check (`quick`), or `focus`. Use `lookup_site_traffic` for traffic/age or `get_teardown_report` for an official report.

Returns `scope`, `cards_preview`, `auto_fetched_on_confirm`, `agent_triggered_sources`, `usage_charges` (`site_screenshots`, `evidence_screenshots`, `quote_check_fetches` at zero credits up to the cap), `judgments`, `quote`, `host_effort` (rough `tokens_low`-`tokens_high` the user's AI reads, mostly cached, and `minutes_low`-`minutes_high`; follow-ups add to both), `official_report` (`issue`, `data_as_of`, `price_credits`, `languages`, `chapters_count`, `has_scorecard`), optional `full_mode_comparison`, and `plan_token`.

Share exact `quote.credits`, cap (`quote.max_credits`), `quote.balance_credits`, wait time, and AI effort plainly without reservation/question breakdowns; confirm only after approval (or directly if 0). If `official_report.purchased`, suggest reading it first. If `official_report.exists` and not purchased, skip `get_teardown_report` just to quote and offer a two-way choice: `official_report.price_credits` (instant, zero AI quota; by `data_as_of`, recommend <=60d, note shifts 61-90d, flag dated >90d without recommending) vs. `quote.credits` (note `full_mode_comparison` only if narrower). If short, share `ADD_CREDITS`.

Examples:
```json
{"site":"example.com","mode":"full","host":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
{"site":"example.com","mode":"find-a-direction","host":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
{"site":"example.com","focus":["how-much-it-makes"],"host":{"browser":false,"subagents":false}}
```

## Local description

For the main agent: calculate the scope, research cards, and data lists for a Quiet Winners website teardown on this self-hosted server, returning a signed `plan_token`. Read-only: creates no plan. A self-hosted server spends no Quiet Winners credits, so `quote.credits` is always 0 and balance fields do not apply.

Use this when the user asks to tear down a site, see how it grew or makes money, or decide whether to build something similar.

Returns `scope` (questions vs. reused local findings and `hands_on` status), `cards_preview` (provisional; the final `cards` come from `confirm_teardown_plan`), `auto_fetched_on_confirm` (free public sources plus configured user keys; do not query manually), `agent_triggered_sources`, `judgments`, `quote`, `host_effort` (rough `tokens_low`-`tokens_high` the user's AI reads, mostly cached, and `minutes_low`-`minutes_high`; follow-ups add to both), and a short-lived `plan_token` (`plan_token_expires_at`). `official_report` is always empty and `on_board` always false here.

Call `confirm_teardown_plan` with `plan_token` right away: nothing needs approval. An automatic source with no covering key fails after confirming and names the keys that supply it.

Examples:
```json
{"site":"example.com","mode":"full","host":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
{"site":"example.com","mode":"find-a-direction","host":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
{"site":"example.com","focus":["how-much-it-makes"],"host":{"browser":false,"subagents":false}}
```

## Parameters

### mode

Teardown preset: `full` (default; all units at `deep`, six chapters, and scorecard), `find-a-direction` (one-page summary plus deep work on voices, acquisition, revenue claims, rivals, entry angles, and build cost), or `quick` (one-page summary with `quick` answers only, lowest cost). Passing only `focus` scopes strictly to those angles without `one_pager` or automatic screenshots. Never combine `quick` with `focus`.

### focus

Shortcuts for targeted questions: `who-built-it`, `how-much-it-makes`, `how-it-grew`, `how-big-is-demand`, `is-there-room`, `how-long-to-build`, `what-it-depends-on`, or `how-it-converts`. Alone (without `mode`), answers only those angles in chat, saves findings for reuse, and closes via `confirm_teardown_plan` `complete`. May combine with `find-a-direction` or `full`, never `quick`.

### force_refresh_questions

Optional list of question ids to fetch fresh instead of reusing recent findings. Bypasses reuse and bills at current prices; free questions cannot be force-refreshed.

### max_credits

Optional custom credit cap inside `quote.max_credits_min` to `quote.max_credits_max` (else `MAX_CREDITS_OUT_OF_RANGE`). Call `plan_teardown` again with a new cap to change it before confirming.

### host

Capabilities of the calling AI environment, used to decide `hands_on` scope and who works each card.

### host.browser

Whether your environment can open and test live pages in a browser. If false, `hands_on` questions are dropped and marked untested.

### host.subagents

Whether your environment can run parallel research subagents. Decides the `runner` of each card.

### skill_version

Installed Quiet Winners skill version in semver format. Pass whenever installed; omit if not installed.

## Local parameters

### max_credits

Ignored on a self-hosted server: its plans never spend credits, so the cap stays 0.

### force_refresh_questions

Optional list of question ids to fetch fresh instead of reusing recent findings. Any question can be refreshed at zero cost.
