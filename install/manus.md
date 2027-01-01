# Manus

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Manus as a custom connector and import the skills from GitHub.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

## Install

Open Connectors, choose Create, then Add MCP by URL. Give it a name, paste https://mcp.quietwinners.com/mcp as the server URL, and save.

Open Skills, choose Add, then Import from GitHub. Import the teardown skill from this folder:

```text
https://github.com/quietwinners/quietwinners/tree/main/plugin/skills/qw-website-teardown
```

Import the leaderboard skill the same way:

```text
https://github.com/quietwinners/quietwinners/tree/main/plugin/skills/qw-rising-sites
```

Import the advisor skill the same way:

```text
https://github.com/quietwinners/quietwinners/tree/main/plugin/skills/qw-founder-advisor
```

Import the playbook skill the same way:

```text
https://github.com/quietwinners/quietwinners/tree/main/plugin/skills/qw-save-playbook
```

### Other ways to install

If you cannot sign in from Manus, use a personal access token from the Quiet Winners API tokens page (set a daily credit limit on that token). Add it as a custom header in the connector's settings:

```text
header name: Authorization
header value: Bearer YOUR_TOKEN
```

## Sign in

Turn the connector on for your task. When Manus first uses it, choose Log in and sign in to Quiet Winners in your browser.

## Update

To get the latest skills, remove them on the Skills page and import them again.

## Remove

Disconnect Quiet Winners under Connectors, then remove the skills on the Skills page.

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

Manus connects from the cloud, so it cannot reach a self-hosted server on your machine. Use an agent that can start a local MCP server.

## Good to know

- The four skills above cover every tool and the full playbook library; the other topic advisor skills share the same method as qw-founder-advisor.
- Tasks in Manus use its own credits, which are separate from your Quiet Winners credits.

## Official documentation

- [Connectors in Manus](https://manus.im/docs/integrations/connectors)
- [Custom MCP servers](https://manus.im/docs/integrations/custom-mcp)
- [Skills in Manus](https://manus.im/docs/features/skills)
