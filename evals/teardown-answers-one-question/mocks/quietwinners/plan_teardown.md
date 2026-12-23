{
  "site": "{{input.site}}",
  "on_board": false,
  "scope": {
    "focus": [
      "how-much-it-makes"
    ],
    "questions": 6,
    "to_research": 6,
    "reused": 0,
    "hands_on": "not_in_scope"
  },
  "cards_preview": [
    {
      "card": "revenue",
      "title": "How it charges and what it has said it earns",
      "question_count": 5,
      "runner": "subagent",
      "step": 1
    }
  ],
  "auto_fetched_on_confirm": [
    {
      "question": "traffic.visits",
      "credits": 6,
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
    }
  ],
  "quote": {
    "credits": 31,
    "reserve_on_confirm": 31,
    "max_credits": 40,
    "max_credits_min": 31,
    "max_credits_max": 120,
    "balance_credits": 640,
    "enough_balance": true
  },
  "host_effort": {
    "questions": 6,
    "tokens_low": 200000,
    "tokens_high": 400000,
    "minutes_low": 8,
    "minutes_high": 15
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
  "full_mode_comparison": {
    "credits": 124,
    "max_credits": 150,
    "questions": 60,
    "tokens_low": 2000000,
    "tokens_high": 4000000,
    "minutes_low": 40,
    "minutes_high": 70,
    "hands_on": "skipped_no_browser"
  }
}
