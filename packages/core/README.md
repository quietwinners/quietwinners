# @quietwinners/core

Shared teardown planner, state machines, mechanical validators, dual-generation MCP protocol framing, and tool handlers behind five ports, used by both local and hosted Quiet Winners MCP servers.

## Ports

Implement `CorePorts` to wire this package to any storage, fetcher, judgment, and billing runtime:

1. `siteResearch`: Site research, plan, evidence, panel, task, and teardown persistence.
2. `dataFetcher`: Automatic and on-demand data collection.
3. `judgmentRunner`: Revenue and growth-engine judgments.
4. `billing`: Pricing, credits, reservations, and signed plan/cap tokens.
5. `clock`: Deterministic clock for freshness and expiration checks.
