{
  "mode": "{{input.mode}}",
  "source": "hosted",
  "catalog_size": 12,
  "total": 1,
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
      "tag": "checkout",
      "name": "Checkout",
      "total": 1,
      "groups": [
        {
          "kind": "rest",
          "key": "rest",
          "total": 1,
          "playbooks": [
            {
              "playbook_id": "pb_yearly_default",
              "title": "Show the yearly price first and the monthly one as what it costs otherwise",
              "knowledge_status": "proven"
            }
          ]
        }
      ]
    }
  ],
  "matched_tags": [
    {
      "tag": "checkout",
      "name": "Checkout",
      "count": 1
    }
  ],
  "playbooks": [
    {
      "playbook_id": "pb_yearly_default",
      "url": "https://quietwinners.com/playbooks/show-the-yearly-price-first",
      "title": "Show the yearly price first and the monthly one as what it costs otherwise",
      "summary": "Open the page on yearly billing, write the price per month, and put what it saves next to the switch.",
      "entry_kind": "tactic",
      "knowledge_status": "proven",
      "tags": [
        "checkout"
      ],
      "conditions": {
        "budget": "zero_budget",
        "cadence": "one_off",
        "team_size": "solo",
        "time_to_results": "mid_term"
      },
      "best_for": "Products people expect to use for a year.",
      "skip_if": "Seasonal tools people pay for one month at a time.",
      "basis": "Example Forms, a form builder, compared both orders on its pricing page for six weeks in 2025.",
      "is_sample": false,
      "rising_sites_count": 1,
      "version_label": "1.0",
      "requires_membership": true
    }
  ]
}
