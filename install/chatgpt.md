# ChatGPT

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to ChatGPT on the web to use the tools: the leaderboard, reports and traffic lookups. Teardowns need an agent that loads skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.

## Before you start

- ChatGPT on the web. Business, Enterprise and Edu workspaces can connect custom MCP servers; Pro accounts can connect them with read and fetch permissions only.

## Install

Open Plugins, choose +, then Add custom MCP server. Give it a name, paste https://mcp.quietwinners.com/mcp as the server URL, choose OAuth for authentication, confirm, and create it as a plugin. Install that plugin, then pick it with @ in a new chat.

## Sign in

ChatGPT opens the Quiet Winners sign-in page while you set the server up. Sign in there.

## Update

When Quiet Winners adds or changes tools, open the connection and choose Refresh.

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

ChatGPT connects only to remote servers, so it cannot use the self-hosted server. Use an agent that can start a local MCP server.

## Good to know

- Business, Enterprise and Edu workspaces also support Agent Skills under Plugins, then Skills: zip the skill folders from plugin/skills in https://github.com/quietwinners/quietwinners and upload them there.

## Official documentation

- [Connect to custom MCP servers](https://developers.openai.com/api/docs/guides/custom-mcp-server)
