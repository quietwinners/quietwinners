# Quiet Winners plugin

Quiet Winners connects your AI agent to growth data, structured research methods, and evidence checks so it can find fast-growing websites and break down how they grow, make money, and can be built.

This folder is what gets installed:

- `skills/`: ten `qw-*` skills covering website teardowns (`qw-website-teardown`), monthly leaderboards and traffic lookups (`qw-rising-sites`), saving and tidying playbooks (`qw-save-playbook`), and seven lifecycle advisors (`qw-idea-positioning`, `qw-mvp-ai-products`, `qw-acquire-users`, `qw-pricing-conversion`, `qw-analytics-experiments`, `qw-ops-compliance`, and `qw-founder-advisor`).
- `commands/`: `qw-teardown`, `qw-site`, `qw-board` and `qw-playbook`.
- `agents/`: the subagents that research a site, write the report, and check a saved playbook against its source.
- `.mcp.json`: the address of the Quiet Winners MCP server. Sign in with your [Quiet Winners](https://quietwinners.com) account when prompted on first use.

To install it in Claude Code:

```text
/plugin install quietwinners --marketplace quietwinners/quietwinners
```

The [README of the repository](https://github.com/quietwinners/quietwinners#readme) covers other clients, what to ask, and the self-hosted server.
