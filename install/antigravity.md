# Antigravity

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Install the Quiet Winners plugin in Antigravity. One command adds the MCP server, the skills and the commands, and shares them across the App, the CLI, the IDE and the editor extensions.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.
- Four slash commands: qw-teardown, qw-site, qw-board and qw-playbook.

## Install

Install the plugin from the Antigravity CLI:

```bash
agy plugin install https://github.com/quietwinners/quietwinners
```

### Other ways to install

To add only the MCP server without the plugin, add it from the CLI:

```bash
agy mcp add --type http quietwinners https://mcp.quietwinners.com/mcp
```

Or add the server to ~/.gemini/config/mcp_config.json (all workspaces) or .agents/mcp_config.json in a workspace:

```json
{
  "mcpServers": {
    "quietwinners": {
      "serverUrl": "https://mcp.quietwinners.com/mcp"
    }
  }
}
```

To copy only the skills without the plugin, clone this repository and copy them into ~/.gemini/config/skills (or .agents/skills in one workspace):

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
mkdir -p ~/.gemini/config/skills
cp -R quietwinners-repo/plugin/skills/* ~/.gemini/config/skills/
```

## Sign in

In the App, open Plugins, then Installed, open quietwinners and choose Sign in (or choose Authenticate next to quietwinners under MCP Servers; if MCP Servers is not shown, switch Interface Layout to Software Engineering in Settings, under General). If the plugin does not appear yet, refresh or restart the App. In the CLI, run /plugin, expand quietwinners under Installed, and choose Sign in (or run /mcp, choose quietwinners and choose Authenticate).

## Update

Run the install command again to replace the plugin with the latest version:

```bash
agy plugin install https://github.com/quietwinners/quietwinners
```

## Remove

Uninstall the plugin:

```bash
agy plugin uninstall quietwinners
```

If you added the MCP server and skills on their own, delete the quietwinners entry from mcp_config.json and remove the Quiet Winners folders from ~/.gemini/config/skills/.

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Clone this repository and copy the three self-hosted skills into ~/.gemini/config/skills (or .agents/skills in one workspace):

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
mkdir -p ~/.gemini/config/skills
cp -R quietwinners-repo/plugin/skills/qw-website-teardown quietwinners-repo/plugin/skills/qw-save-playbook quietwinners-repo/plugin/skills/qw-founder-advisor ~/.gemini/config/skills/
```

Then add the self-hosted server to ~/.gemini/config/mcp_config.json (all workspaces) or .agents/mcp_config.json in a workspace:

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

- Antigravity asks you before each MCP tool call unless you change that setting.

## Official documentation

- [Plugins in Antigravity](https://antigravity.google/docs/plugins)
- [MCP in Antigravity](https://antigravity.google/docs/mcp)
- [Skills in Antigravity](https://antigravity.google/docs/skills)
