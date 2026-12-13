# Antigravity

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Antigravity and copy in the three skills. The App, the CLI, the IDE and the editor extensions share one configuration.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks, project memory, site tracking and teardown plans.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill growth playbooks, and write reports.

## Install

Add the MCP server from the Antigravity CLI:

```bash
agy mcp add --type http quietwinners https://mcp.quietwinners.com/mcp
```

Or add it to ~/.gemini/config/mcp_config.json (all workspaces) or .agents/mcp_config.json in a workspace:

```json
{
  "mcpServers": {
    "quietwinners": {
      "serverUrl": "https://mcp.quietwinners.com/mcp"
    }
  }
}
```

Get the skills from this repository:

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
```

Copy them into ~/.gemini/config/skills for all workspaces, or into .agents/skills in one workspace:

```bash
mkdir -p ~/.gemini/config/skills
cp -R quietwinners-repo/skills/* ~/.gemini/config/skills/
```

## Sign in

In the App, open Customizations, then Installed, then MCP Servers, choose Authenticate, sign in in your browser and paste the code back into the App. In the CLI, run /mcp, choose the server marked Auth Needed and choose Authenticate.

## Update

Pull the latest skills and copy them again:

```bash
git -C quietwinners-repo pull
cp -R quietwinners-repo/skills/* ~/.gemini/config/skills/
```

## Remove

Delete the quietwinners entry from mcp_config.json, then remove the skills:

```bash
rm -r ~/.gemini/config/skills/quietwinners-teardown ~/.gemini/config/skills/quietwinners-board ~/.gemini/config/skills/quietwinners-playbook
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Scheduled tracking checks

When setting up a recurring Antigravity automation, use a read-only personal access token from Quiet Winners API Access settings and default only to `get_watch_updates`:

```text
Call Quiet Winners `get_watch_updates` using the stored cursor, report material tracked-site updates, and save `next_cursor`.
Do not call memory-writing or credit-spending tools.
If authentication fails with HTTP 401, tell me the read-only token may have reached its 1-year expiry and should be regenerated in API Access settings.
```

## Good to know

- Antigravity asks you before each MCP tool call unless you change that setting.

## Official documentation

- [MCP in Antigravity](https://antigravity.google/docs/mcp)
- [Skills in Antigravity](https://antigravity.google/docs/skills)
