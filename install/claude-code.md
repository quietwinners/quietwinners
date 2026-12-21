# Claude Code

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Install the Quiet Winners plugin. One install adds the MCP server, all three skills, the slash commands and the subagents.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans, with site tracking coming soon.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill and verify growth playbooks against their original sources, and write reports.
- Four slash commands: qw-teardown, qw-site, qw-board and qw-playbook.
- The research, writing, and playbook-review subagents the teardown and playbook skills hand work to.

## Before you start

- Claude Code 2.1.275 or later for the one-step install. On older versions, use the two-step install below.

## Install

In a Claude Code session, run this, then choose where to install the plugin: for you, for this project, or only here.

```text
/plugin install quietwinners --marketplace quietwinners/quietwinners
```

### Other ways to install

Or from your shell (Claude Code 2.1.292 or later):

```bash
claude plugin install quietwinners --marketplace quietwinners/quietwinners
```

On older versions, add the marketplace first, then install the plugin:

```text
/plugin marketplace add quietwinners/quietwinners
/plugin install quietwinners@quietwinners
```

To load from a local checkout without the GitHub marketplace (for local development or testing), pass the folder for one session:

```bash
claude --plugin-dir /path/to/quietwinners
```

Or register a local checkout as a marketplace and install from it:

```text
/plugin marketplace add /path/to/quietwinners
/plugin install quietwinners@quietwinners
```

To use only the tools, without the skills, add the MCP server on its own:

```bash
claude mcp add --transport http --scope user quietwinners https://mcp.quietwinners.com/mcp
```

## Sign in

Run /mcp, choose plugin:quietwinners:quietwinners (or quietwinners if you added the MCP server on its own) and sign in in your browser. If the browser does not open, copy the link and open it yourself.

```text
/mcp
```

## Update

Plugins from this marketplace do not update on their own unless you turn auto-update on for it (run /plugin, open Marketplaces, choose quietwinners). To update now, run this in your shell, then /reload-plugins in any open session:

```bash
claude plugin update quietwinners@quietwinners
```

## Remove

Remove the plugin:

```bash
claude plugin uninstall quietwinners@quietwinners
```

If you added the MCP server on its own, sign out first so the server also revokes access, then remove it:

```bash
claude mcp logout quietwinners
claude mcp remove quietwinners
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Scheduled tracking checks (coming soon)

Create a read-only personal access token on the Quiet Winners API tokens page so unattended runs cannot write project memory or spend credits. Point your scheduled job at a prompt that calls only `get_watch_updates`:

```text
Call Quiet Winners `get_watch_updates` using the saved cursor (omit cursor on the first run) and summarize any material rival changes for this repo.
Do not call write tools or credit-spending tools. Save the new `next_cursor` locally.
If the server returns HTTP 401, stop and tell me that my read-only personal access token may have reached its 1-year expiry and needs to be regenerated on the API tokens page.
```

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the skills for all projects, then add the self-hosted server for your user. Keep the server name quietwinners so the subagents' tool allowlist matches if you copy them from agents/.

```bash
npx skills add quietwinners/quietwinners -g -a claude-code
claude mcp add --scope user quietwinners -- node /path/to/quietwinners/packages/local/dist/cli.js mcp
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- Plugin commands carry the plugin name: /quietwinners:qw-teardown, /quietwinners:qw-site, /quietwinners:qw-board and /quietwinners:qw-playbook.
- Install either the plugin or the MCP server on its own, not both, so the tools are listed once.
- If you copy the subagents manually alongside a standalone MCP server install, keep the server name quietwinners so their tool allowlist matches (connectors added via claude.ai use mcp__claude_ai_<name>__* prefixes and are not covered by the standalone allowlist).

## Official documentation

- [Install plugins](https://code.claude.com/docs/en/plugins/install)
- [Connect Claude Code to MCP servers](https://code.claude.com/docs/en/mcp)
