# VS Code with GitHub Copilot

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to GitHub Copilot in VS Code and copy in the skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

## Install

Add the server to ~/.copilot/mcp-config.json for all workspaces, or to .mcp.json at the root of one workspace:

```json
{
  "mcpServers": {
    "quietwinners": {
      "type": "http",
      "url": "https://mcp.quietwinners.com/mcp"
    }
  }
}
```

Get the skills from this repository and copy them into ~/.copilot/skills:

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
mkdir -p ~/.copilot/skills
cp -R quietwinners-repo/plugin/skills/* ~/.copilot/skills/
```

## Sign in

When VS Code offers it, choose Authenticate among the server's actions in the chat session, and sign in in your browser.

## Update

Pull the latest skills and copy them again:

```bash
git -C quietwinners-repo pull
cp -R quietwinners-repo/plugin/skills/* ~/.copilot/skills/
```

## Remove

Delete the quietwinners entry from the file you added it to, then remove the skills:

```bash
rm -r ~/.copilot/skills/quietwinners-teardown ~/.copilot/skills/quietwinners-board ~/.copilot/skills/quietwinners-playbook ~/.copilot/skills/quietwinners-advisor
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Copy in the skills as above, then add the self-hosted server to ~/.copilot/mcp-config.json or to .mcp.json at the root of one workspace:

```json
{
  "mcpServers": {
    "quietwinners": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/quietwinners/packages/local/dist/cli.js", "mcp"]
    }
  }
}
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- These steps are for the Copilot harness, which new chat sessions in VS Code use by default.

## Official documentation

- [MCP configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)
- [Agent skills reference](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference)
