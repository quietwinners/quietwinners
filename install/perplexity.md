# Perplexity

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Perplexity to use the tools: the leaderboard, reports and traffic lookups. Teardowns need an agent that loads skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans, with site tracking coming soon.

## Install

Open Plugins in Perplexity, choose Add custom, then Add MCP connector. Give it a name, paste https://mcp.quietwinners.com/mcp as the server URL, choose Streamable HTTP, and save.

## Sign in

Sign in to Quiet Winners when prompted, or supply a personal access token from the Quiet Winners API tokens page if your Perplexity plan asks for an API key.

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

Perplexity connects only to remote servers, so it cannot use the self-hosted server. Use an agent that can start a local MCP server.

## Official documentation

- [Custom MCP connectors](https://docs.perplexity.ai/docs/agent-api/tools/connectors)
