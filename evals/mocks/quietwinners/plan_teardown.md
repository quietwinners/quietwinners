{
  "site": "{{input.site}}",
  "on_board": false,
  "scope": {
    "mode": "full",
    "focus": [],
    "questions": 60,
    "to_research": 60,
    "reused": 0,
    "hands_on": "skipped_no_browser"
  },
  "cards_preview": [
    {
      "card": "product-and-pricing",
      "title": "Product and pricing",
      "question_count": 12,
      "runner": "subagent",
      "step": 1
    },
    {
      "card": "growth",
      "title": "How it gets visitors",
      "question_count": 11,
      "runner": "subagent",
      "step": 1
    },
    {
      "card": "market",
      "title": "Rivals and category",
      "question_count": 9,
      "runner": "subagent",
      "step": 2
    },
    {
      "card": "judgments",
      "title": "Your own judgments",
      "question_count": 8,
      "runner": "main",
      "step": 3
    }
  ],
  "auto_fetched_on_confirm": [
    {
      "question": "traffic.visits",
      "credits": 6,
      "reused": false
    },
    {
      "question": "traffic.channels",
      "credits": 6,
      "reused": false
    },
    {
      "question": "search.overview",
      "credits": 10,
      "reused": false
    }
  ],
  "agent_triggered_sources": [],
  "judgments": [
    {
      "judgment": "revenue",
      "level": "deep",
      "credits": 20,
      "reused": false
    },
    {
      "judgment": "engine",
      "level": "deep",
      "credits": 20,
      "reused": false
    }
  ],
  "quote": {
    "credits": 124,
    "reserve_on_confirm": 124,
    "max_credits": 150,
    "max_credits_min": 124,
    "max_credits_max": 450,
    "balance_credits": 640,
    "enough_balance": true
  },
  "host_effort": {
    "questions": 60,
    "tokens_low": 2000000,
    "tokens_high": 4000000,
    "minutes_low": 40,
    "minutes_high": 70
  },
  "official_report": {
    "exists": false,
    "purchased": false
  },
  "plan_token": "mock-plan-token",
  "plan_token_expires_at": "2099-01-01T00:00:00Z",
  "next": [
    {
      "hint": "CONFIRM_AFTER_USER_AGREES",
      "tool": "confirm_teardown_plan",
      "message": "In the question you ask the user, not in the text before it, give the exact `quote.credits`, `quote.max_credits`, `quote.balance_credits` and minutes in plain words. Call `confirm_teardown_plan` with `plan_token` only after they agree."
    }
  ],
  "notices": [
    {
      "code": "HANDS_ON_SKIPPED",
      "message": "Because `host_capabilities.browser` is false, the `hands_on` research items were dropped from this plan and marked untested."
    }
  ]
}
