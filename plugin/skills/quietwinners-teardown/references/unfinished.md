# When a teardown of this site is not finished

Read this when `plan_teardown` returns `unfinished`, before you ask, and when `confirm_teardown_plan` answers `TEARDOWN_ELSEWHERE`. It changes what you say and offer in the **Ask** step of the skill, not how you ask: with an interactive choice tool, call it with the options below, and never list or number them in the message. They also replace the options for an official report; name such a report in one sentence at most.

A site has one teardown at a time. Confirming a new quote ends the unfinished one: its answers and evidence are kept and used, what it had not collected is not charged, and whoever still works on it is told to stop. So ask every time, even at 0 credits.

## Is someone still working on it?

`unfinished.last_active_minutes_ago` is the time since its agent last did anything. An agent at work is seldom quiet for more than a few minutes.

- **About ten minutes or less**: another conversation is probably working on it right now, so it is still running.
- **Longer**: it stopped partway.
- You ran it yourself in this conversation, or the user says the other one is closed: it stopped partway, whatever the minutes say.

## What to say and offer

One or two sentences first: when it was started, how many of its questions are answered and what it has cost, and when it is still running, how many minutes ago it was last active and that another conversation has it. Then the prices, balance and time of the Ask step. Say times the way people do ("about two hours ago"), and call it the teardown: no ids, no field names.

Three options, the recommended one first:

| The user asked for | It stopped partway | It is still running |
| --- | --- | --- |
| a teardown, no scope named | finish it / start over / not now | let it finish there / move it here / not now |
| another scope than `unfinished` has | what they asked for / finish the unfinished one / not now | let it finish there / what they asked for, here / not now |
| to start over | start over / finish it instead / not now | let it finish there / start over here / not now |

- **Finish it**, **move it here**: the price and minutes of a quote without `mode`, `focus` and `start_over`.
- **Start over**: the price and minutes in `unfinished.start_over`. Every question is looked up again; the old answers stay on file as older versions.
- **What they asked for**: its own quote. It uses what the unfinished one found and ends it.
- **Let it finish there**: nothing is started or paid for here.
- Whatever starts here while the other conversation is still at work says so in the option itself: "stops the other conversation; what it has not saved yet is lost".

Every option that costs something carries its price. When you lack one, call `plan_teardown` once more for it: quoting is free.

## After the answer

- **Finish it, move it here, or what they asked for**: `confirm_teardown_plan` with the `plan_token` of that quote. Its cards cover only what is still open.
- **Start over**: if your quote was not made with `start_over`, call `plan_teardown` again with the same scope and `start_over` `true`, then confirm that one. Ask again only when it costs more than you said.
- **Let it finish there**: confirm nothing, and leave its cards and its questions alone. When the user asks something about the site meanwhile, answer from `get_site_research` with only the `site`: it shows what has been saved so far. Say what is not known yet. If they need one more figure right away, `query_site_data` gets it outside the teardown and charges per call: quote it and ask first.
- **Not now**: confirm nothing. The unfinished teardown stays as it is.

## When confirming answers `TEARDOWN_ELSEWHERE`

Another conversation changed something at this site after your quote. Nothing was started or charged here.

- `state` `running`: it has just started a teardown. Call `plan_teardown` again and ask as above.
- `state` `finished`: it has just finished the one you asked about. Tell the user, with the report's `url` when there is one, and stop there. Plan again only if they want it done anew.
