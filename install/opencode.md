# OpenCode

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to OpenCode and install the skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

## Before you start

- Node.js 22.20 or later, for npx skills.

## Install

Add the remote MCP server for all projects:

```bash
opencode mcp add quietwinners --global --url https://mcp.quietwinners.com/mcp
```

Install the skills for all projects:

```bash
npx skills add quietwinners/quietwinners -g -a opencode
```

### Other ways to install

Or add the MCP server to opencode.json in your project, or to ~/.config/opencode/opencode.json for all projects:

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

## Sign in

Sign in once:

```bash
opencode mcp auth quietwinners
```

## Update

Update the skills:

```bash
npx skills add quietwinners/quietwinners -g -a opencode
```

If you upgraded from the old quietwinners-* skill names, remove them:

```bash
npx skills remove --global quietwinners-teardown quietwinners-board quietwinners-playbook quietwinners-advisor -a opencode
```

## Remove

Sign out, delete the quietwinners entry from opencode.json, then remove the skills:

```bash
opencode mcp logout quietwinners
npx skills remove --global qw-website-teardown qw-rising-sites qw-save-playbook qw-idea-positioning qw-mvp-ai-products qw-acquire-users qw-pricing-conversion qw-analytics-experiments qw-ops-compliance qw-founder-advisor -a opencode
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the skills, then add the self-hosted server to opencode.json:

```bash
npx skills add quietwinners/quietwinners -g -a opencode --skill qw-website-teardown qw-save-playbook qw-founder-advisor
```

Then add the server entry to opencode.json:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "quietwinners": {
      "type": "local",
      "command": ["node", "/path/to/quietwinners/packages/local/dist/cli.js", "mcp"]
    }
  }
}
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Official documentation

- [MCP servers](https://opencode.ai/docs/mcp-servers/)
- [Agent skills](https://opencode.ai/docs/skills/)
