# DeepSeek Harness

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server from the Connectors page and copy in the skills. DeepSeek Harness is a developer preview, so these steps may change.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

## Before you start

- DeepSeek Harness 0.2.3-alpha.3 or later. Earlier versions cannot sign in to MCP servers with OAuth.

## Install

Open Plugins, then Experimental plugins, and turn on Connectors. On the Connectors page, choose Add MCP server, paste https://mcp.quietwinners.com/mcp and choose OAuth.

Get the skills from this repository:

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
```

Copy them into ~/.agents/skills for all projects, or into .agents/skills in one project:

```bash
mkdir -p ~/.agents/skills
cp -R quietwinners-repo/plugin/skills/* ~/.agents/skills/
```

## Sign in

Sign in from the Connectors page, in your browser.

## Update

Remove old Quiet Winners skill folders, pull the latest skills, and copy them again:

```bash
rm -rf ~/.agents/skills/quietwinners-teardown ~/.agents/skills/quietwinners-board ~/.agents/skills/quietwinners-playbook ~/.agents/skills/quietwinners-advisor
rm -rf ~/.agents/skills/qw-website-teardown ~/.agents/skills/qw-rising-sites ~/.agents/skills/qw-save-playbook ~/.agents/skills/qw-idea-positioning ~/.agents/skills/qw-mvp-ai-products ~/.agents/skills/qw-acquire-users ~/.agents/skills/qw-pricing-conversion ~/.agents/skills/qw-analytics-experiments ~/.agents/skills/qw-ops-compliance ~/.agents/skills/qw-founder-advisor
git -C quietwinners-repo pull
cp -R quietwinners-repo/plugin/skills/* ~/.agents/skills/
```

## Remove

Remove the server on the Connectors page, then remove the skills:

```bash
rm -rf ~/.agents/skills/quietwinners-teardown ~/.agents/skills/quietwinners-board ~/.agents/skills/quietwinners-playbook ~/.agents/skills/quietwinners-advisor
rm -rf ~/.agents/skills/qw-website-teardown ~/.agents/skills/qw-rising-sites ~/.agents/skills/qw-save-playbook ~/.agents/skills/qw-idea-positioning ~/.agents/skills/qw-mvp-ai-products ~/.agents/skills/qw-acquire-users ~/.agents/skills/qw-pricing-conversion ~/.agents/skills/qw-analytics-experiments ~/.agents/skills/qw-ops-compliance ~/.agents/skills/qw-founder-advisor
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Steps for this agent are not written yet. If it can start a local MCP server over stdio, use the command `node` with the arguments `/path/to/quietwinners/packages/local/dist/cli.js mcp`, and name the server quietwinners.

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Official documentation

- [DeepSeek Harness](https://www.deepseek.com/en/harness/)
- [MCP in DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/en/guide/mcp-memory)
