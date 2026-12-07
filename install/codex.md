# Codex

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Install the Quiet Winners plugin from this repository. Codex reads the same marketplace as Claude Code, and one install adds the MCP server and both skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups and teardown plans.
- The teardown and leaderboard skills, which tell your agent how to research a site and write the report.

## Install

In your shell, add the marketplace and install the plugin, then start a new session:

```bash
codex plugin marketplace add quietwinners/quietwinners
codex plugin add quietwinners@quietwinners
```

Or, in a Codex session, run /plugins and install it from the plugin browser.

```text
/plugins
```

The IDE extension does not support plugins. It shares its settings with the CLI and the ChatGPT desktop app, so add the MCP server on its own there:

```bash
codex mcp add quietwinners --url https://mcp.quietwinners.com/mcp
```

## Sign in

Sign in once; add --no-browser if the machine has no browser. In a Codex session you can also run /mcp login quietwinners.

```bash
codex mcp login quietwinners
```

## Update

Refresh the marketplace, then start a new session (/new) so Codex loads the new version:

```bash
codex plugin marketplace upgrade quietwinners
```

## Remove

Remove the plugin:

```bash
codex plugin remove quietwinners@quietwinners
```

If you added the MCP server on its own, sign out, then remove it:

```bash
codex mcp logout quietwinners
codex mcp remove quietwinners
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Good to know

- Plugins are available on ChatGPT Plus, Pro, Business and Enterprise plans.
- Codex uses a skill when your request matches its description; you can also type $ to pick one.

## Official documentation

- [Plugins](https://learn.chatgpt.com/docs/plugins)
- [Model Context Protocol](https://learn.chatgpt.com/docs/extend/mcp)
- [Skills](https://learn.chatgpt.com/docs/build-skills)
