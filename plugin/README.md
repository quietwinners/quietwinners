# Quiet Winners

Quiet Winners connects your AI agent to monthly leaderboards of fast-growing websites, 4,000+ proven founder playbooks, structured website teardown methods, and project memory.

## What it does

Ask your agent in plain language to:

- **Find fast-growing websites** on the monthly leaderboard, check estimated monthly traffic and domain age, or read official teardown reports (`qw-rising-sites`).
- **Tear down any website** to see where its users come from, how it earns, how it competes, and what building a first version would take (`qw-web-teardown`).
- **Pick proven tactics that fit your product** across seven lifecycle advisor skills covering ideas and positioning (`qw-idea-positioning`), MVP and AI product decisions (`qw-mvp-ai-products`), user acquisition (`qw-acquire-users`), pricing and conversion (`qw-pricing-conversion`), analytics and experiments (`qw-analytics-experiments`), business operations and compliance (`qw-ops-compliance`), and cross-area growth diagnosis (`qw-playbooks`).
- **Save and verify your own playbooks** by distilling articles, threads, teardown findings, and experiment results into private playbooks checked against their original sources (`qw-save-playbook`).

## What is included

- **10 `qw-*` skills** (`skills/`): `qw-web-teardown`, `qw-rising-sites`, `qw-save-playbook`, `qw-playbooks`, and six topic advisors (`user-invocable: false` so slash menus stay clean while automatic matching covers every domain).
- **3 subagents** (`agents/`): `researcher` for parallel site research, `writer` for report drafting, and `playbook-reviewer` for checking saved playbooks against their original sources.
- **MCP server config** (`.mcp.json`): connects to `https://mcp.quietwinners.com/mcp` over Streamable HTTP with OAuth.

## Account, credits, and public research

- **Free account required**: sign in with a free [Quiet Winners](https://quietwinners.com) account when prompted on first use. Free accounts include open monthly leaderboard sites, free traffic lookups, public playbook samples plus 10 full playbooks of your choice, unlimited private playbooks, and sign-up credits.
- **Paid plans and credits**: Pro and Max unlock the full monthly leaderboard, all 4,000+ proven playbooks at 0 credits, 12-month traffic history, and monthly credits. Unlocking an official report, running a cloud website teardown, or querying paid site data spends credits; your agent always quotes the credit cost and waits for your approval before spending any credits. See [pricing](https://quietwinners.com/pricing) for current plans and credit top-ups.
- **Public founder and company research**: website teardowns look up publicly available business information about a site's founders, team, and company alongside traffic, pricing, and product evidence.

## Install and legal

In Claude Code:

```text
/plugin install quietwinners --marketplace quietwinners/quietwinners
```

See the [repository README](https://github.com/quietwinners/quietwinners#readme) for setup in Cursor (now Grok Build), Codex, Antigravity, VS Code, Claude, and other clients, as well as the MIT-licensed self-hosted server.

- [Privacy Policy](https://quietwinners.com/privacy)
- [Terms of Service](https://quietwinners.com/terms)
- Support: support@quietwinners.com
