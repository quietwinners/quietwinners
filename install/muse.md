# Muse

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Ask Muse to connect to the Quiet Winners MCP server so you can use the tools: the leaderboard, reports and traffic lookups. Teardowns need an agent that loads skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.

## Install

Create a personal access token on the Quiet Winners API tokens page and set a daily credit limit on it.

Muse has no settings page for MCP servers: it builds a custom connector when you ask for one in a chat. Send it this message:

```text
Create a Custom Connector for a remote MCP server.
Name: Quiet Winners
URL: https://mcp.quietwinners.com/mcp
Transport: Streamable HTTP
Auth: bearer token in the Authorization header
Ask for the token in your secure credentials prompt, not here.
Save the connector for future chats, then list its tools.
```

## Sign in

When Muse asks for the token, enter it in the secure prompt. Do not paste it into the chat.

## Update

Before the token expires, create a new one on the Quiet Winners API tokens page and ask Muse to replace the old one.

## Remove

Disconnect Quiet Winners in Settings under Connectors, or ask Muse to remove it. Then revoke the token on the Quiet Winners API tokens page.

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

Muse connects from the cloud, so it cannot reach a self-hosted server on your machine. Use an agent that can start a local MCP server.

## Official documentation

- [Connectors in Muse](https://www.meta.com/help/superintelligence/1687253048996149/)
