# Claude on the web, desktop and mobile

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners marketplace to Claude to get the skills and the tools in chat, or add the MCP server as a custom connector to get the tools only.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans, with site tracking coming soon.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill and verify growth playbooks against their original sources, and write reports.
- Four slash commands: qw-teardown, qw-site, qw-board and qw-playbook.

## Install

Open Customize, then Plugins. Choose Add, then Add marketplace, enter quietwinners/quietwinners, and add the quietwinners plugin from it.

### Other ways to install

For the tools only: open Customize, then Connectors. Choose Add, then Add custom connector, paste https://mcp.quietwinners.com/mcp and choose OAuth as the sign-in method. On the Free plan you can add one custom connector.

## Sign in

Connect the connector when Claude asks you to sign in. In a chat, turn it on from the + menu under Connectors.

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Only the Claude desktop app can start a server on your machine; Claude on the web cannot reach it. In the desktop app, open Settings, then Developer, choose Edit Config and add the server to claude_desktop_config.json, then restart the app:

```json
{
  "mcpServers": {
    "quietwinners": {
      "command": "node",
      "args": ["/path/to/quietwinners/packages/local/dist/cli.js", "mcp"]
    }
  }
}
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- Chat does not run subagents, so a teardown runs in one conversation.
- Skills need code execution to be turned on in your settings.
- Claude Cowork shares the plugins and connectors you set up in Claude.

## Official documentation

- [Plugins in Claude](https://claude.com/docs/plugins/overview)
- [Custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
