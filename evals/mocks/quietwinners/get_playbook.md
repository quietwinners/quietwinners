{
  "storage": "hosted",
  "url_format": "https://quietwinners.com/playbooks/{playbook_id}",
  "cards": [
    {
      "playbook_id": "pb_trial_reminder",
      "url": "https://quietwinners.com/playbooks/say-when-the-trial-ends",
      "title": "Say on the paywall when the trial ends, and send a reminder before it does",
      "summary": "Put the day the trial ends and the date of the first charge on the paywall, and email people two days before.",
      "entry_kind": "tactic",
      "knowledge_status": "proven",
      "basis": "Example Lens, a photo app, compared the two paywalls for four weeks in 2025.",
      "best_for": "Apps that take a card before the trial starts, where people hesitate for fear of being charged.",
      "skip_if": "Trials without a card: nothing is charged, so there is nothing to fear.",
      "conditions": {
        "budget": "zero_budget",
        "cadence": "one_off",
        "team_size": "solo",
        "time_to_results": "mid_term"
      },
      "prerequisites": "A card taken before the trial starts",
      "related": [
        {
          "id": "pb_trial_length",
          "title": "Make the trial as long as it takes to get the first result",
          "relation": "alternative",
          "why": "Moves the decision to when the product has shown what it does; pick it when people run out of days before their first result."
        }
      ],
      "has_objections": false
    },
    {
      "playbook_id": "pb_trial_length",
      "url": "https://quietwinners.com/playbooks/fit-the-trial-to-the-first-result",
      "title": "Make the trial as long as it takes to get the first result",
      "summary": "Measure how many days people need to finish the job once, and set the trial a little longer than that.",
      "entry_kind": "tactic",
      "knowledge_status": "has_cases",
      "basis": "Example Books, an accounting tool, moved from 7 to 21 days in 2024 after looking at when invoices went out.",
      "best_for": "Tools whose job comes round once a month.",
      "skip_if": "Products people get the point of on the first day.",
      "conditions": {
        "budget": "zero_budget",
        "cadence": "one_off",
        "team_size": "solo",
        "time_to_results": "mid_term"
      },
      "related": [],
      "has_objections": false
    }
  ],
  "playbook": {
    "playbook_id": "pb_trial_reminder",
    "title": "Say on the paywall when the trial ends, and send a reminder before it does",
    "summary": "Put the day the trial ends and the date of the first charge on the paywall, and email people two days before.",
    "version": 1,
    "version_label": "1.0",
    "is_sample": false,
    "content": {
      "entry_kind": "tactic",
      "knowledge_status": "proven",
      "tags": [
        "free_trial"
      ],
      "basis": "Example Lens, a photo app, compared the two paywalls for four weeks in 2025.",
      "at_a_glance": {
        "best_for": "Apps that take a card before the trial starts, where people hesitate for fear of being charged.",
        "skip_if": "Trials without a card: nothing is charged, so there is nothing to fear."
      },
      "why_it_works": [
        "People who know when they will be charged start the trial with less to worry about."
      ],
      "proof": [
        {
          "subject": "Example Lens",
          "product": "A photo app with a yearly plan",
          "outcome": "positive",
          "metric": "Trial starts rose from 14% to 19%, and paying after the trial held at 31%",
          "takeaway": "More people started the trial, and as many of them stayed."
        }
      ],
      "how_to": {
        "prerequisites": "A card taken before the trial starts",
        "steps": [
          {
            "title": "Write the day the trial ends and the date of the first charge on the paywall"
          },
          {
            "title": "Send an email two days before"
          }
        ]
      }
    }
  },
  "examples": []
}
