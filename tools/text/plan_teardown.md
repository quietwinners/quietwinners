# plan_teardown

## Title

Plan and quote a site teardown

## Description

For the main agent: calculate the scope, task preview, data lists, and credit quote for a Quiet Winners website teardown, returning a signed `plan_token`. Read-only: creates no plan and reserves or spends no credits.

Use this tool when the user asks to tear down a site, learn how it grew or makes money, or decide whether to build something like it. Do not use it for a standalone traffic or domain-age check (`lookup_site_traffic`), to read an existing official report (`get_teardown_report`), or when the user wants Quiet Winners to run a hosted teardown (`request_hosted_teardown`).

Returns `scope` (questions to research vs. findings reused from site research: yours, leaderboard facts, and an owned official report's; plus `hands_on` status), `assignments_preview` (preview only; final `assignments` come from `confirm_teardown_plan`), `auto_fetched_on_confirm` (collected after confirm; do not query manually), `agent_triggered_sources` (paid sources queried via `query_data_source`), `usage_charges` (server work billed as used, with per-plan `max_items`: `site_screenshots` taken after confirming on `find-a-direction` and `full` plans are in the quote; `quick` and `focus`-only plans skip them; `evidence_screenshots` and `quote_check_fetches` from `record_findings` are billed as used and not in the quote), `judgments`, `quote`, `host_effort` (`questions` plus `tokens_low`-`tokens_high`: rough cumulative host input tokens across turns, mostly prompt-cached reads, separate from credits), `official_report`, and a short-lived `plan_token` (not a `plan_id`, expiring at `plan_token_expires_at`).

Share `quote.credits` and `quote.balance_credits` verbatim with the user; call `confirm_teardown_plan` with `plan_token` only after approval (confirm directly without asking if `quote.credits` is 0). If `official_report.purchased` is true, suggest reading it first; the quote already reuses its findings, while chart data (traffic, search, ads, app stores) is still fetched and charged. If `quote.enough_balance` is false, share the `ADD_CREDITS` links.

Examples:
```json
{"site":"example.com","mode":"find-a-direction","host":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
{"site":"example.com","focus":["how-much-it-makes"],"host":{"browser":false,"subagents":false}}
{"site":"example.com","mode":"full","host":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
```

## Local description

For the main agent: calculate the scope, task preview, and data lists for a Quiet Winners website teardown on this self-hosted server, returning a signed `plan_token`. Read-only: creates no plan. A self-hosted server never spends Quiet Winners credits, so `quote.credits` is always 0 and the balance fields do not apply.

Use this tool when the user asks to tear down a site, learn how it grew or makes money, or decide whether to build something like it.

Returns `scope` (questions to research vs. findings reused from this server's site research, plus `hands_on` status), `assignments_preview` (preview only; final `assignments` come from `confirm_teardown_plan`), `auto_fetched_on_confirm` (collected after confirm by free public sources and the data providers the user added keys for; do not query manually), `agent_triggered_sources` (on-demand sources queried via `query_data_source`), `judgments`, `quote`, `host_effort` (`questions` plus `tokens_low`-`tokens_high`: rough cumulative host input tokens across turns, mostly prompt-cached reads), and a short-lived `plan_token` (not a `plan_id`, expiring at `plan_token_expires_at`). `official_report` is always empty and `on_board` always false here.

Call `confirm_teardown_plan` with `plan_token` right away: there is nothing to approve. An automatic source that no key covers fails after confirming and names the keys that would answer it.

Examples:
```json
{"site":"example.com","mode":"find-a-direction","host":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
{"site":"example.com","focus":["how-much-it-makes"],"host":{"browser":false,"subagents":false}}
{"site":"example.com","mode":"quick","host":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
```

## Parameters

### mode

Teardown preset: `quick` (one-page conclusion with `quick` answers only, lowest cost), `find-a-direction` (default; one-page conclusion plus deep research on user voices, acquisition, revenue claims, rivals, entry directions, and build cost), or `full` (all units at `deep`, six chapters, and scorecard, highest cost). Giving only `focus` (without `mode`) scopes strictly to those targeted shortcuts and their prerequisites without `one_pager` or automatic site screenshots. Do not combine `quick` with `focus`.

### focus

Shortcut entry points for targeted questions: `who-built-it`, `how-much-it-makes`, `how-it-grew`, `how-big-is-demand`, `is-there-room`, `how-long-to-build`, `what-it-depends-on`, or `how-it-converts`. Alone (without `mode`), researches only those angles, stores findings in private site research for reuse, answers in chat, and closes via `confirm_teardown_plan` `complete` instead of saving a report. May be combined with `find-a-direction` or `full`, never `quick`.

### force_refresh_questions

Optional list of question ids to fetch fresh instead of reusing recent findings from site research. Forced refreshes bypass fresh-finding reuse and are quoted and charged at current prices; free questions cannot be force-refreshed.

### max_credits

Optional custom credit cap for the plan. Must stay within the allowed range (`quote.max_credits_min` to `quote.max_credits_max`, at least the credits reserved on confirm and no higher than the default cap; otherwise returns `MAX_CREDITS_OUT_OF_RANGE`). Call `plan_teardown` again with a new value to change the cap before confirming.

### host

Capabilities of the calling AI environment, used to decide whether `hands_on` testing stays in scope and how `assignments_preview` recommends splitting work.

### host.browser

Whether your environment can open and interact with live web pages in a browser. If false, `hands_on` questions are excluded from scope and recorded as not tested.

### host.subagents

Whether your environment can dispatch parallel research subagents. Guides the recommended `runner` in `assignments_preview`.

### skill_version

Installed Quiet Winners skill version in semver format. Pass whenever the Quiet Winners skill is installed; omit if not installed (the server returns a setup notice).

## Local parameters

### max_credits

Ignored on a self-hosted server: its plans never spend credits, so the cap stays 0.

### force_refresh_questions

Optional list of question ids to fetch fresh instead of reusing recent findings from site research. Any question can be refreshed, and nothing here costs credits.
