# Kimi Code

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Kimi Code and install the skills. The CLI and the desktop app share one configuration.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

## Before you start

- Node.js 22.20 or later, for npx skills.

## Install

Add the MCP server to ~/.kimi-code/mcp.json for all projects, or to .kimi-code/mcp.json at the root of one project:

```json
{
  "mcpServers": {
    "quietwinners": {
      "url": "https://mcp.quietwinners.com/mcp"
    }
  }
}
```

Install the skills for all projects:

```bash
npx skills add quietwinners/quietwinners -g -a kimi-code-cli
```

### Other ways to install

On a machine without a browser, use a personal access token from the Quiet Winners API tokens page (set a daily credit limit on that token). Save it in an environment variable and name that variable in mcp.json:

```json
{
  "mcpServers": {
    "quietwinners": {
      "url": "https://mcp.quietwinners.com/mcp",
      "bearerTokenEnvVar": "QUIETWINNERS_MCP_TOKEN"
    }
  }
}
```

## Sign in

Start a new Kimi Code session, run this and sign in in your browser:

```text
/mcp-config login quietwinners
```

## Update

Update the skills:

```bash
npx skills add quietwinners/quietwinners -g -a kimi-code-cli
```

If you upgraded from the old quietwinners-* skill names, remove them:

```bash
npx skills remove --global quietwinners-teardown quietwinners-board quietwinners-playbook quietwinners-advisor -a kimi-code-cli
```

## Remove

Delete the quietwinners entry from ~/.kimi-code/mcp.json, then remove the skills:

```bash
npx skills remove --global qw-website-teardown qw-rising-sites qw-save-playbook qw-idea-positioning qw-mvp-ai-products qw-acquire-users qw-pricing-conversion qw-analytics-experiments qw-ops-compliance qw-founder-advisor -a kimi-code-cli
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the skills, then add the self-hosted server to ~/.kimi-code/mcp.json:

```bash
npx skills add quietwinners/quietwinners -g -a kimi-code-cli --skill qw-website-teardown qw-save-playbook qw-founder-advisor
```

Then add the server entry to ~/.kimi-code/mcp.json:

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

- Run /mcp in a session to check that the server is connected.

## Official documentation

- [MCP in Kimi Code](https://www.kimi.com/code/docs/en/kimi-code-cli/customization/mcp.html)
- [Skills in Kimi Code](https://www.kimi.com/code/docs/en/kimi-code-cli/customization/skills.html)
