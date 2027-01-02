# Cursor (now Grok Build)

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Install the Quiet Winners plugin in Cursor, which is now called Grok Build. One install adds the MCP server, the skills and the subagents.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.
- The research, writing, and playbook-review subagents the teardown and playbook skills hand work to.

## Install

Clone the plugin into Cursor's folder for local plugins, then run Developer: Reload Window from the command palette:

```bash
git clone https://github.com/quietwinners/quietwinners ~/.cursor/plugins/local/quietwinners
```

### Other ways to install

Or import this repository as a marketplace: run Open Customize from the command palette, go to Plugins, choose Browse Marketplace, then Add Marketplace and Import from GitHub. Paste https://github.com/quietwinners/quietwinners, keep the scope on User, and add the Quiet Winners plugin for yourself.

To use only the tools, open this link to add the MCP server:

```text
https://cursor.com/link/mcp/install?name=quietwinners&config=eyJ1cmwiOiJodHRwczovL21jcC5xdWlldHdpbm5lcnMuY29tL21jcCJ9
```

## Sign in

The server shows Needs Authentication in Cursor's MCP settings. Choose Authenticate and sign in in your browser.

## Update

If you cloned the plugin, pull the latest version, then reload the window:

```bash
git -C ~/.cursor/plugins/local/quietwinners pull
```

## Remove

If you cloned the plugin, delete its folder, then reload the window:

```bash
rm -r ~/.cursor/plugins/local/quietwinners
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the skills, then add the self-hosted server to ~/.cursor/mcp.json:

```bash
npx skills add quietwinners/quietwinners -g -a cursor --skill qw-web-teardown qw-save-playbook qw-playbooks
```

The server entry:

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

- Cursor is now called Grok Build. The plugin files, the marketplace and the install links still use the Cursor name.
- Plugin skills appear while Settings > Agents > Third-Party Imports > Include Third-Party Plugins, Skills, and Other Configs is on, which is the default.
- A marketplace imported from GitHub may not pick up new versions yet; the cloned copy updates with git pull.
- In Cloud Agents, skip local clones: add https://mcp.quietwinners.com/mcp in your account or web UI MCP settings (Dashboard > Plugins & MCPs for team setups) and sign in with OAuth. Cloud Agents keep their own MCP sign-ins, separate from your machine.

## Official documentation

- [Plugins](https://docs.grok.com/build/agents-window/plugins)
- [MCP](https://docs.grok.com/build/agents-window/mcp)
