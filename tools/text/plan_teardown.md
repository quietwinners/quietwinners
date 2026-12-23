# plan_teardown

## Title

Plan and quote a site teardown

## Description

Plan and price a Quiet Winners teardown of a website: questions to answer, research cards to hand out and data collected automatically. Read-only: nothing is spent until `confirm_teardown_plan`. For the main agent.

Use when the user asks to tear down a site, see how it grew or makes money, or decide whether to build one, also when a teardown of it was started before: what is known is reused and only the rest priced. Default `mode` is `full`, or the scope of what is `unfinished`; set it only for entry angles (`find-a-direction`), a fast check (`quick`), or `focus`. For traffic or age alone use `lookup_site_traffic`.

Returns `scope`, `cards_preview`, `auto_fetched_on_confirm`, `agent_triggered_sources` (`batch_by`: items alike in these cost one `credits_per_item` together), `usage_charges` (`site_screenshots`, `evidence_screenshots`), `judgments`, `quote` (`credits`, the cap `max_credits`, `balance_credits`), `host_effort` (`tokens_low`-`tokens_high` the user's AI reads, mostly cached, more or less by client and thinking level, and `minutes_low`-`minutes_high`), `full_mode_comparison`, and `plan_token`, valid for 30 minutes. `official_report` is Quiet Winners' own report on this site: whether it `exists` and is `purchased`, its `price_credits` and `freshness`.

`unfinished` is set when an earlier teardown of this site stopped partway or is running in another conversation: how far it got, what it spent, when it was last active, what starting over costs. Confirming here ends it, so the user chooses first.

Confirm once the user has seen the price, the cap, their balance and the time, and agreed; only a 0-credit quote with nothing `unfinished` needs no yes. When `official_report.exists`, say so first: it may already answer the question.

Examples:
```json
{"site":"example.com","mode":"full","host_capabilities":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
{"site":"example.com","mode":"find-a-direction","host_capabilities":{"browser":true,"subagents":false}}
{"site":"example.com","focus":["how-much-it-makes"],"host_capabilities":{"browser":false,"subagents":false}}
```

## Local description

Plan a Quiet Winners teardown of a website on this self-hosted server: the questions to answer, the research cards to hand out, and the data collected automatically. Read-only: creates no plan. For the main agent. A self-hosted server spends no Quiet Winners credits, so `quote.credits` is always 0 and balance fields do not apply.

Use this when the user asks to tear down a site, see how it grew or makes money, or decide whether to build something similar, also when a teardown of it was started before: what is known is reused. Default `mode` is `full`, or the scope of what is `unfinished`; set it only when they ask for one.

Returns `scope` (questions vs. reused local findings and `hands_on` status), `cards_preview` (provisional; the final `cards` come from `confirm_teardown_plan`), `auto_fetched_on_confirm` (free public sources plus configured user keys; do not query manually), `agent_triggered_sources`, `judgments`, `quote`, `host_effort` (rough `tokens_low`-`tokens_high` the user's AI reads, mostly cached, more or less by client and thinking level, and `minutes_low`-`minutes_high`; follow-ups add to both), and a `plan_token` valid for 30 minutes. `official_report` is always empty and `on_board` always false here.

`unfinished` is set when an earlier teardown of this site is not finished: how far it got and how long ago it was last active. It stopped partway, or another conversation is running it. Confirming here ends it, so ask the user first. Otherwise call `confirm_teardown_plan` with `plan_token` right away: nothing needs approval. An automatic source with no covering key fails after confirming and names the keys that supply it.

Examples:
```json
{"site":"example.com","mode":"full","host_capabilities":{"browser":true,"subagents":true},"skill_version":"0.1.0"}
{"site":"example.com","mode":"find-a-direction","host_capabilities":{"browser":true,"subagents":false}}
{"site":"example.com","focus":["how-much-it-makes"],"host_capabilities":{"browser":false,"subagents":false}}
```

## Parameters

### mode

Teardown preset: `full` (default; all units at `deep`, six chapters, and scorecard), `find-a-direction` (one-page summary plus deep work on voices, acquisition, revenue claims, rivals, entry angles, and build cost), or `quick` (one-page summary with `quick` answers only, lowest cost). Passing only `focus` scopes strictly to those angles without `one_pager` or automatic screenshots. Never combine `quick` with `focus`. Left out for a site with an `unfinished` teardown, the scope is that one's.

### focus

Shortcuts for targeted questions: `who-built-it`, `how-much-it-makes`, `how-it-grew`, `how-big-is-demand`, `is-there-room`, `how-long-to-build`, `what-it-depends-on`, or `how-it-converts`. Alone (without `mode`), answers only those angles in chat, saves findings for reuse, and closes via `confirm_teardown_plan` `complete`. May combine with `find-a-direction` or `full`, never `quick`.

### force_refresh_questions

Optional list of question ids to fetch fresh instead of reusing recent findings. Bypasses reuse and bills at current prices; free questions cannot be force-refreshed.

### start_over

True when the user wants nothing reused: every question in scope is looked up again at the full price, and earlier answers stay on file as older versions. Leave it out otherwise.

### max_credits

Optional custom credit cap inside `quote.max_credits_min` to `quote.max_credits_max` (else `MAX_CREDITS_OUT_OF_RANGE`). Call `plan_teardown` again with a new cap to change it before confirming.

### host_capabilities

What your own environment can do. Decides whether `hands_on` is in scope and who works each card.

### host_capabilities.browser

Whether your environment can open and test live pages in a browser. If false, `hands_on` questions are dropped and marked untested.

### host_capabilities.subagents

Whether your environment can run parallel research subagents. Decides the `runner` of each card.

### skill_version

Version of the installed Quiet Winners skill, as written in the skill. Leave it out when no skill is installed: the reply then says how to get one.

## Local parameters

### max_credits

Ignored on a self-hosted server: its plans never spend credits, so the cap stays 0.

### force_refresh_questions

Optional list of question ids to fetch fresh instead of reusing recent findings. Any question can be refreshed at zero cost.

### start_over

True when the user wants nothing reused: every question in scope is looked up again, and earlier answers stay on file as older versions. Leave it out otherwise.
