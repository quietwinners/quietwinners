# Gemini CLI

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Gemini CLI and install the skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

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
npx skills add quietwinners/quietwinners -g -a gemini-cli
```

If you upgraded from the old quietwinners-* skill names, remove them:

```bash
npx skills remove --global quietwinners-teardown quietwinners-board quietwinners-playbook quietwinners-advisor -a gemini-cli
```

## Remove

Delete the quietwinners entry from ~/.gemini/settings.json, then remove the skills:

```bash
npx skills remove --global qw-website-teardown qw-rising-sites qw-save-playbook qw-idea-positioning qw-mvp-ai-products qw-acquire-users qw-pricing-conversion qw-analytics-experiments qw-ops-compliance qw-founder-advisor -a gemini-cli
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the skills, then add the self-hosted server for all your projects:

```bash
npx skills add quietwinners/quietwinners -g -a gemini-cli --skill qw-website-teardown qw-save-playbook qw-founder-advisor
gemini mcp add --scope user quietwinners node /path/to/quietwinners/packages/local/dist/cli.js mcp
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- Signing in opens a browser on the same machine, so it does not work in a terminal without one, such as over SSH.

## Official documentation

- [MCP servers with Gemini CLI](https://geminicli.com/docs/tools/mcp-server/)
- [Agent Skills](https://geminicli.com/docs/cli/skills/)
