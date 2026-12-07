# Other agents

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Any agent that connects to remote MCP servers can use the tools, and any agent that loads Agent Skills can run teardowns. The skills installer below supports more than 70 agents.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups and teardown plans.
- The teardown and leaderboard skills, which tell your agent how to research a site and write the report.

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

## Official documentation

- [The skills installer](https://github.com/vercel-labs/skills)
- [Agent Skills specification](https://agentskills.io/specification)
