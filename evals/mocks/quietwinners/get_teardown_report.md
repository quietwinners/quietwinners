{
  "site": "{{input.site}}",
  "report": {
    "issue": "2026-11",
    "published_at": "2026-12-08",
    "language": "en",
    "languages": [
      "en"
    ]
  },
  "access": {
    "purchased": false,
    "open_row": true,
    "price_credits": 90,
    "balance_credits": 640,
    "confirm_code": "MOCK-CODE",
    "confirm_code_expires_at": "2099-01-01T00:00:00Z"
  },
  "one_pager": {
    "headline": "Label Baker prints bakery labels and doubled its visits in five months",
    "why_it_grew": "One page per ingredient answers the label question a baker types into a search engine.",
    "channels": "Most visits come from search; newsletters for home bakers bring a small share.",
    "revenue": "The owner says subscriptions bring in about $9,000 a month.",
    "time_to_build": "A coding assistant needs a few hours; checking the label rules takes one person about a week.",
    "main_risk": "It depends on one search engine for most of its visits."
  },
  "chapters": [
    {
      "key": "overview",
      "title": "Product and team",
      "available": false,
      "section_count": 4
    },
    {
      "key": "demand",
      "title": "Users and revenue",
      "available": false,
      "section_count": 5
    },
    {
      "key": "growth",
      "title": "Growth",
      "available": false,
      "section_count": 6
    },
    {
      "key": "entry",
      "title": "Market and competition",
      "available": false,
      "section_count": 4
    },
    {
      "key": "playbook",
      "title": "Lessons and opportunities",
      "available": false,
      "section_count": 4
    },
    {
      "key": "build",
      "title": "Build a first version",
      "available": false,
      "section_count": 5
    }
  ],
  "next": [
    {
      "hint": "BUY_AFTER_USER_AGREES",
      "tool": "buy_teardown_report",
      "message": "In the question you ask the user, not in the text before it, give the exact `price_credits` and `balance_credits` in plain words. Call `buy_teardown_report` with `confirm_code` only after they agree."
    }
  ]
}
