# @quietwinners/core

Shared teardown planner, state machines, mechanical validators, dual-generation MCP protocol framing, and six-port tool handlers used by both local and hosted Quiet Winners MCP servers.

## Ports

Implement `CorePorts` to wire this package to any storage, fetcher, judgment, and billing runtime:

1. `siteResearch`: Site research, plan, evidence, panel, task, and teardown persistence.
2. `quoteVerifier`: Live URL quote verification.
3. `dataFetcher`: Automatic and on-demand data collection.
4. `judgmentRunner`: Revenue and growth-engine judgments.
5. `billing`: Pricing, credits, reservations, and signed plan/cap tokens.
6. `clock`: Deterministic clock for freshness and expiration checks.
