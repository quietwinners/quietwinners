# Other agents

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Any agent that connects to remote MCP servers can use the tools, and any agent that loads Agent Skills can run teardowns. The skills installer below supports more than 70 agents.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans, with site tracking coming soon.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill and verify growth playbooks against their original sources, and write reports.

## Before you start

- Node.js 22.20 or later, for npx skills.

## Install

Install the skills. The installer asks which skills to install, for which agents, and where:

```bash
npx skills add quietwinners/quietwinners
```

Then add the MCP server in your agent's settings with these values:

```text
name: quietwinners
transport: streamable HTTP
url: https://mcp.quietwinners.com/mcp
sign-in: OAuth
```

## Sign in

Sign in when your agent asks, or from its MCP settings.

## Update

Update the skills:

```bash
npx skills update
```

## Remove

Remove the skills, then remove the server from your agent's settings:

```bash
npx skills remove quietwinners/quietwinners
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Scheduled tracking checks (coming soon)

For headless or cron-driven agents, configure a read-only personal access token from the Quiet Winners Connect AI page and limit scheduled prompts to `get_watch_updates`:

```text
Poll Quiet Winners `get_watch_updates` with the previous cursor, summarize material updates, and save `next_cursor`.
Keep scheduled runs strictly read-only; do not call write tools or credit-spending tools.
On HTTP 401, report that the read-only personal access token may have expired (up to 1 year lifetime) and needs to be regenerated on the Connect AI page.
```

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the skills as above, then add a local MCP server in your agent's settings with these values:

```text
name: quietwinners
transport: stdio
command: node
arguments: /path/to/quietwinners/packages/local/dist/cli.js mcp
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Official documentation

- [The skills installer](https://github.com/vercel-labs/skills)
- [Agent Skills specification](https://agentskills.io/specification)
