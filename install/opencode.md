# OpenCode

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to OpenCode and install the three skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks, project memory, site tracking and teardown plans.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill growth playbooks, and write reports.

## Before you start

- Node.js 22.20 or later, for npx skills.

## Install

Add the MCP server to opencode.json in your project, or to ~/.config/opencode/opencode.json for all projects:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "quietwinners": {
      "type": "remote",
      "url": "https://mcp.quietwinners.com/mcp"
    }
  }
}
```

Install the skills for all projects:

```bash
npx skills add quietwinners/quietwinners -g -a opencode
```

## Sign in

Sign in once:

```bash
opencode mcp auth quietwinners
```

## Update

Update the skills:

```bash
npx skills update -g
```

## Remove

Sign out, delete the quietwinners entry from opencode.json, then remove the skills:

```bash
opencode mcp logout quietwinners
npx skills remove --global quietwinners/quietwinners
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Official documentation

- [MCP servers](https://opencode.ai/docs/mcp-servers/)
- [Agent skills](https://opencode.ai/docs/skills/)
