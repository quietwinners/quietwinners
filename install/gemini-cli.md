# Gemini CLI

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Gemini CLI and install the three skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks, project memory, site tracking and teardown plans.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill growth playbooks, and write reports.

## Before you start

- Node.js 22.20 or later, for npx skills.

## Install

Add the MCP server for all your projects:

```bash
gemini mcp add --transport http --scope user quietwinners https://mcp.quietwinners.com/mcp
```

Install the skills for all projects:

```bash
npx skills add quietwinners/quietwinners -g -a gemini-cli
```

## Sign in

Gemini CLI opens your browser to sign in the first time it connects. To sign in again later, run this in a Gemini CLI session:

```text
/mcp auth quietwinners
```

## Update

Update the skills:

```bash
npx skills update -g
```

## Remove

Delete the quietwinners entry from ~/.gemini/settings.json, then remove the skills:

```bash
npx skills remove --global quietwinners/quietwinners
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Good to know

- Signing in opens a browser on the same machine, so it does not work in a terminal without one, such as over SSH.

## Official documentation

- [MCP servers with Gemini CLI](https://geminicli.com/docs/tools/mcp-server/)
- [Agent Skills](https://geminicli.com/docs/cli/skills/)
