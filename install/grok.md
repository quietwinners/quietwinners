# Grok

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Grok on the web to use the tools: the leaderboard, reports and traffic lookups. Teardowns need an agent that loads skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans, with site tracking coming soon.

## Install

Open grok.com/connectors, choose Add Connector, then select Custom. Paste https://mcp.quietwinners.com/mcp as the server URL and confirm.

## Sign in

Grok opens the Quiet Winners sign-in page while you set the connector up. Sign in there.

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

Grok on the web connects only to remote servers, so it cannot use the self-hosted server. Use an agent that can start a local MCP server.

## Good to know

- On Grok Business and Enterprise workspaces, a team administrator must enable the custom connector first in console.x.ai.

## Official documentation

- [Remote MCP tools](https://docs.grok.com/developers/tools/remote-mcp)
