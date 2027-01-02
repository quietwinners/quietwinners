# Other agents

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Works in any agent that supports plugins, Agent Skills or remote MCP servers. Pick the highest option your client supports.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

## Before you start

- Node.js 22.20 or later, for npx skills.

## Install

1. Plugin or bundle (best, if supported): check your client's own docs or --help for Claude Code plugin support (.claude-plugin/plugin.json and .mcp.json in the plugin/ folder) and install from https://github.com/quietwinners/quietwinners.

2. Separate skills and MCP server (if plugins are not supported): install the skills (supports more than 70 agents):

```bash
npx skills add quietwinners/quietwinners
```

Then add the remote MCP server in your agent's settings with these values (use this step on its own if your client does not load skills):

```text
name: quietwinners
transport: streamable HTTP
url: https://mcp.quietwinners.com/mcp
sign-in: OAuth
```

## Sign in

Sign in with your client's built-in sign-in tool, its CLI login command, or its MCP settings page.

## Update

Update the skills:

```bash
npx skills add quietwinners/quietwinners
```

If you upgraded from the old quietwinners-* skill names, remove them:

```bash
npx skills remove quietwinners-teardown quietwinners-board quietwinners-playbook quietwinners-advisor
```

## Remove

Remove the skills, then remove the server from your agent's settings:

```bash
npx skills remove qw-web-teardown qw-rising-sites qw-save-playbook qw-idea-positioning qw-mvp-ai-products qw-acquire-users qw-pricing-conversion qw-analytics-experiments qw-ops-compliance qw-playbooks
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the three self-hosted skills:

```bash
npx skills add quietwinners/quietwinners --skill qw-web-teardown qw-save-playbook qw-playbooks
```

Then add a local MCP server in your agent's settings with these values:

```text
name: quietwinners
transport: stdio
command: node
arguments: /path/to/quietwinners/packages/local/dist/cli.js mcp
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- In a cloud agent or ephemeral container whose files do not sync back to your account, skip local installs: add https://mcp.quietwinners.com/mcp in your client's account or web UI MCP settings and sign in with OAuth.

## Official documentation

- [The skills installer](https://github.com/vercel-labs/skills)
- [Agent Skills specification](https://agentskills.io/specification)
