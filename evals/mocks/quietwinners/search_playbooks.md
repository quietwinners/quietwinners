{
  "mode": "{{input.mode}}",
  "storage": "hosted",
  "catalog_size": 12,
  "total": 0,
  "catalog": {
    "areas": [
      {
        "id": "acquisition",
        "name": "Acquisition",
        "tags": [
          {
            "id": "referral_program",
            "area_id": "acquisition",
            "name": "Referral program",
            "description": "Users bring other users in return for something.",
            "playbook_count": 0
          },
          {
            "id": "landing_page_layout",
            "area_id": "acquisition",
            "name": "Landing page layout",
            "description": "Where the parts of a landing page sit.",
            "playbook_count": 0
          }
        ]
      },
      {
        "id": "conversion",
        "name": "Conversion",
        "tags": [
          {
            "id": "checkout",
            "area_id": "conversion",
            "name": "Checkout",
            "description": "What buyers see between the cart and the payment.",
            "playbook_count": 0
          },
          {
            "id": "free_trial",
            "area_id": "conversion",
            "name": "Free trial",
            "description": "How a trial starts, runs and turns into a paid plan.",
            "playbook_count": 2
          }
        ]
      },
      {
        "id": "retention",
        "name": "Retention",
        "tags": [
          {
            "id": "billing_emails",
            "area_id": "retention",
            "name": "Billing emails",
            "description": "Emails about charges, renewals and failed payments.",
            "playbook_count": 0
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
    },
    {
      "tag": "checkout",
      "name": "Checkout",
      "total": 0,
      "groups": []
    },
    {
      "tag": "billing_emails",
      "name": "Billing emails",
      "total": 0,
      "groups": []
    },
    {
      "tag": "referral_program",
      "name": "Referral program",
      "total": 0,
      "groups": []
    }
  ],
  "playbooks": []
}
