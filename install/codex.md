# Codex

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Install the Quiet Winners plugin from this repository. Codex reads the same marketplace as Claude Code, and one install adds the MCP server and the skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

## Before you start

- Codex 0.147.0 or later. Versions 0.143 to 0.146 cannot finish the sign-in and stop with "missing required issuer": run codex update in your shell first, or update the ChatGPT desktop app or the IDE extension.

## Install

In your shell, add the marketplace and install the plugin, then start a new session:

```bash
codex plugin marketplace add quietwinners/quietwinners
codex plugin add quietwinners@quietwinners
```

### Other ways to install

Or, in a Codex session, run /plugins and install it from the plugin browser.

```text
/plugins
```

The IDE extension does not support plugins. It shares its settings with the CLI and the ChatGPT desktop app, so add the MCP server on its own there:

```bash
codex mcp add quietwinners --url https://mcp.quietwinners.com/mcp
```

## Sign in

In the CLI or the IDE extension, sign in once; add --no-browser if the machine has no browser. In a Codex session you can also run /mcp login quietwinners.

```bash
codex mcp login quietwinners
```

In the ChatGPT desktop app, open Settings, then MCP servers, and choose Authenticate next to quietwinners. To do it from a shell, add the flag below, or the app will not see the sign-in. To check, run codex mcp list with the same flag: it should show OAuth. If Codex says Unknown feature flag, leave it out.

```bash
codex mcp login --enable secret_auth_storage quietwinners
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

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the skills, then add the self-hosted server:

```bash
npx skills add quietwinners/quietwinners -g -a codex --skill qw-web-teardown qw-save-playbook qw-playbooks
codex mcp add quietwinners -- node /path/to/quietwinners/packages/local/dist/cli.js mcp
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- Plugins are available on ChatGPT Plus, Pro, Business and Enterprise plans.
- Codex uses a skill when your request matches its description; you can also type $ to pick one.
- In Codex Cloud, skip local CLI installs: add https://mcp.quietwinners.com/mcp in your ChatGPT or Codex account settings on the web (on supported plans) and sign in with OAuth.

## Official documentation

- [Plugins](https://learn.chatgpt.com/docs/plugins)
- [Model Context Protocol](https://learn.chatgpt.com/docs/extend/mcp)
- [Skills](https://learn.chatgpt.com/docs/build-skills)
