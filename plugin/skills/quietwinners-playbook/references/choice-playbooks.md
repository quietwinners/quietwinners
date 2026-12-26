# Playbooks about one choice

Some things can only be done one way at a time: ask for payment before the first use or after it, keep onboarding short or make it long, select the yearly plan or the monthly one by default. Two sources that favor different ways are not two tactics, and neither has to be wrong. They are cases for one playbook about that decision, which shows what each way did and on what product.

## Contents

- Is it one choice?
- How to write it
- Example

## Is it one choice?

Ask whether a builder could do both at the same time, for the same people.

- **No**: one playbook. List the ways in `options`, usually two or three. A long list often hides a second decision.
- **Yes**: two playbooks. When one changes how the other is used, link them both ways in `related`.
- Doing one of the ways well (its wording, its layout, its timing) is still a playbook of its own. Link it.

## How to write it

| Field | What goes in |
|---|---|
| `title` | The decision, not the way that did better: `Ask for payment before or after the first use` |
| `summary` | What each way did, and on what product. When nobody reported a result: who does it which way |
| `options` | The ways, each with a short `id` and a `label` of a few words, all worded alike |
| `proof` | One case per product. `product` says what it is, `option` names the way it went with, and `outcome` says how that went (see below) |
| `comparison_table` | From two products with a result on, one row each: the product, what it is, the way it went with, the result |
| `basis` | Every product that reported a result, whichever way it went, and how each was measured |
| `at_a_glance` | `best_for` names the kind of product in the cases and the decision it faces, such as `Subscription apps deciding where the paywall goes`. Which way suits whom belongs in the steps |
| `analysis` | What decides which way does better, drawn from what sets the cases apart (quote what each case says about its users). `mechanism` says why, and each line of `assumptions` is one condition with the option it speaks for |
| `how_to.steps` | First, how readers find out which of those conditions holds for their users: what to ask them, or where to look. Then the smallest test of it: what to change, which number to watch, when to stop |

The status goes by the strongest result on record, whichever way it favors.

`option` says which way a case went with, and `outcome` how it went with that way, whether or not the ways were compared:

| What the case shows | `option` | `outcome` |
|---|---|---|
| It compared them, and one came out ahead. Trying one and going back counts: that is the one it went back to | The one that came out ahead | `positive` |
| It does it one way, and nothing was compared | The way it does it | `positive` when it reported a good result, `reference` when it reported none |
| It tried one way, and that went wrong | The one it tried | `cautionary` |
| It compared them, and none did better | Leave it out | `mixed` |
| It is about none of them, such as a platform's rule | Leave it out | `reference` |

Never tell a way that is only in use as one that did better.

## Example

- **Title:** Ask for payment before or after the first use
- **Summary:** Example Ski, a ski tracking app, got 30% more trials by asking before the first run. Example Puzzle, a daily word game, moved the paywall to the end of the first round and had 12% more subscribers a month later.

```json
{
  "entry_kind": "tactic", "knowledge_status": "proven",
  "tags": ["paywall"],
  "conditions": { "budget": "zero_budget", "cadence": "one_off", "team_size": "solo", "time_to_results": "mid_term" },
  "at_a_glance": { "best_for": "Subscription apps deciding where the paywall goes" },
  "basis": "Example Ski, a ski tracking app, ran a controlled test in 2026, and Example Puzzle, a daily word game, reported its own numbers the same year.",
  "analysis": {
    "mechanism": "People pay once they expect the app to do what they came for. Someone who installs it for a job they already have expects that before opening it. Someone who came to look around has to see it work first.",
    "assumptions": [
      "New users install it for a job they already have, like a trip the next day: ask before the first use.",
      "New users come to see what it is, sent by a friend or an ad: ask after the first use.",
      "The first use shows what the app is worth. When that takes days, asking after the first use comes too early as well: ask after the first week instead."
    ]
  },
  "options": [
    { "id": "before", "label": "Before the first use" },
    { "id": "after", "label": "After the first use" }
  ],
  "proof": [
    {
      "subject": "Example Ski", "site": "ski.example", "product": "ski tracking app, subscription",
      "outcome": "positive", "option": "before", "metric": "Trial starts +30%",
      "takeaway": "Example Ski split its new users. Of those who saw the paywall before their first run, 30% more started a trial. Most install the app the night before a trip.",
      "quotes": [
        { "ref": "R1", "text": "Half of new users saw the paywall before their first run, and 30% more of them started a trial." },
        { "ref": "R1", "text": "Most people install it the night before a ski trip." }
      ]
    },
    {
      "subject": "Example Puzzle", "site": "puzzle.example", "product": "daily word game, subscription",
      "outcome": "positive", "option": "after", "metric": "Subscribers +12%",
      "takeaway": "In its blog post, Example Puzzle reported moving the paywall to the end of the first round. Subscribers were up 12% a month later. Most players come from a puzzle a friend sent them.",
      "quotes": [
        { "ref": "R2", "text": "We moved the paywall to the end of the first round, and subscribers were up 12% a month later." },
        { "ref": "R2", "text": "Most players come from a puzzle a friend sent them." }
      ]
    }
  ],
  "comparison_table": {
    "caption": "Where each app asked, and what came of it",
    "columns": ["App", "What it is", "Where it asks", "Result"],
    "rows": [
      { "cells": ["Example Ski", "Ski tracking", "Before the first use", "Trial starts +30%"] },
      { "cells": ["Example Puzzle", "Daily word game", "After the first use", "Subscribers +12%"] }
    ],
    "quotes": [
      { "ref": "R1", "text": "30% more of them started a trial" },
      { "ref": "R2", "text": "subscribers were up 12% a month later" }
    ]
  },
  "how_to": {
    "steps": [
      {
        "title": "Find out why new users install the app",
        "detail": "Ask ten of them, or read the store searches that brought them. A job they have to do now speaks for asking before, curiosity for asking after."
      },
      {
        "title": "Show half of new users the paywall in the other place",
        "detail": "Keep the price and the page the same, compare paying users per install once a full trial has passed, and stop if fewer people come back the next day."
      }
    ]
  },
  "sources": [
    {
      "ref": "R1", "title": "Our paywall test", "author": "Example team", "publisher": "Example Ski",
      "url": "https://ski.example/paywall", "origin": "controlled_test",
      "published_at": "2026-03-02", "verified_at": "2026-12-01"
    },
    {
      "ref": "R2", "title": "Where we ask for money", "author": "Example team", "publisher": "Example Puzzle",
      "url": "https://puzzle.example/paywall", "origin": "author_claim",
      "published_at": "2026-06-11", "verified_at": "2026-12-01"
    }
  ]
}
```
