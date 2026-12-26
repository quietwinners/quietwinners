{
  "mode": "{{input.mode}}",
  "source": "hosted",
  "catalog_size": 12,
  "total": 2,
  "catalog": {
    "groups": [
      {
        "id": "acquisition",
        "name": "Acquisition",
        "tags": [
          {
            "id": "referral_program",
            "group_id": "acquisition",
            "name": "Referral program",
            "description": "Users bring other users in return for something.",
            "playbook_count": 3
          },
          {
            "id": "landing_page_layout",
            "group_id": "acquisition",
            "name": "Landing page layout",
            "description": "Where the parts of a landing page sit.",
            "playbook_count": 3
          }
        ]
      },
      {
        "id": "conversion",
        "name": "Conversion",
        "tags": [
          {
            "id": "checkout",
            "group_id": "conversion",
            "name": "Checkout",
            "description": "What buyers see between the cart and the payment.",
            "playbook_count": 3
          },
          {
            "id": "free_trial",
            "group_id": "conversion",
            "name": "Free trial",
            "description": "How a trial starts, runs and turns into a paid plan.",
            "playbook_count": 3
          }
        ]
      },
      {
        "id": "retention",
        "name": "Retention",
        "tags": [
          {
            "id": "billing_emails",
            "group_id": "retention",
            "name": "Billing emails",
            "description": "Emails about charges, renewals and failed payments.",
            "playbook_count": 3
          }
        ]
      }
    ]
  },
  "index": [
    {
      "tag": "free_trial",
      "name": "Free trial",
      "total": 2,
      "groups": [
        {
          "kind": "rest",
          "key": "rest",
          "total": 2,
          "playbooks": [
            {
              "playbook_id": "pb_trial_reminder",
              "title": "Say on the paywall when the trial ends, and send a reminder before it does",
              "knowledge_status": "proven"
            },
            {
              "playbook_id": "pb_trial_length",
              "title": "Make the trial as long as it takes to get the first result",
              "knowledge_status": "has_cases"
            }
          ]
        }
      ]
    }
  ],
  "matched_tags": [
    {
      "tag": "free_trial",
      "name": "Free trial",
      "count": 2
    }
  ],
  "playbooks": [
    {
      "playbook_id": "pb_trial_reminder",
      "url": "https://quietwinners.com/playbooks/say-when-the-trial-ends",
      "title": "Say on the paywall when the trial ends, and send a reminder before it does",
      "summary": "Put the day the trial ends and the date of the first charge on the paywall, and email people two days before.",
      "entry_kind": "tactic",
      "knowledge_status": "proven",
      "tags": [
        "free_trial"
      ],
      "conditions": {
        "budget": "zero_budget",
        "cadence": "one_off",
        "team_size": "solo",
        "time_to_results": "mid_term"
      },
      "best_for": "Apps that take a card before the trial starts, where people hesitate for fear of being charged.",
      "skip_if": "Trials without a card: nothing is charged, so there is nothing to fear.",
      "basis": "Example Lens, a photo app, compared the two paywalls for four weeks in 2025.",
      "is_sample": false,
      "rising_sites_count": 2,
      "version_label": "1.0",
      "requires_membership": true
    },
    {
      "playbook_id": "pb_trial_length",
      "url": "https://quietwinners.com/playbooks/fit-the-trial-to-the-first-result",
      "title": "Make the trial as long as it takes to get the first result",
      "summary": "Measure how many days people need to finish the job once, and set the trial a little longer than that.",
      "entry_kind": "tactic",
      "knowledge_status": "has_cases",
      "tags": [
        "free_trial"
      ],
      "conditions": {
        "budget": "zero_budget",
        "cadence": "one_off",
        "team_size": "solo",
        "time_to_results": "mid_term"
      },
      "best_for": "Tools whose job comes round once a month.",
      "skip_if": "Products people get the point of on the first day.",
      "basis": "Example Books, an accounting tool, moved from 7 to 21 days in 2024 after looking at when invoices went out.",
      "is_sample": false,
      "rising_sites_count": 0,
      "version_label": "1.0",
      "requires_membership": true
    }
  ]
}
