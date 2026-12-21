# OpenClaw

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to OpenClaw and install the three skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans, with site tracking coming soon.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill and verify growth playbooks against their original sources, and write reports.

## Before you start

- Node.js 22.20 or later, for npx skills.

## Install

Add the remote MCP server:

```bash
openclaw mcp add quietwinners --url https://mcp.quietwinners.com/mcp --transport streamable-http
```

Install the skills (pick OpenClaw when prompted):

```bash
npx skills add quietwinners/quietwinners -g
```

### Other ways to install

On a remote server or Docker gateway without a browser, add the server to openclaw.json with a personal access token from the Quiet Winners API tokens page (set a daily credit limit on that token):

```json
{
  "mcp": {
    "servers": {
      "quietwinners": {
        "url": "https://mcp.quietwinners.com/mcp",
        "transport": "streamable-http",
        "headers": {
          "Authorization": "Bearer ${QUIETWINNERS_MCP_TOKEN}"
        }
      }
    }
  }
}
```

Instead of npx skills, clone this repository and copy the skills into ~/.openclaw/skills:

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
mkdir -p ~/.openclaw/skills
cp -R quietwinners-repo/skills/* ~/.openclaw/skills/
```

## Sign in

Sign in with OAuth in your browser (or use the API token setup under Other ways to install on a headless server):

```bash
openclaw mcp login quietwinners
```

## Update

Update the skills:

```bash
npx skills update -g
```

## Remove

Sign out, remove the quietwinners entry from openclaw.json (or Settings > MCP in the Control UI), then remove the skills:

```bash
openclaw mcp logout quietwinners
npx skills remove --global quietwinners/quietwinners
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Scheduled tracking checks (coming soon)

For headless or cron-driven agents, configure a read-only personal access token from the Quiet Winners API tokens page and limit scheduled prompts to `get_watch_updates`:

```text
Poll Quiet Winners `get_watch_updates` with the previous cursor, summarize material updates, and save `next_cursor`.
Keep scheduled runs strictly read-only; do not call write tools or credit-spending tools.
On HTTP 401, report that the read-only personal access token may have expired (up to 1 year lifetime) and needs to be regenerated on the API tokens page.
```

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Install the skills as above, then add the self-hosted server:

```bash
openclaw mcp add quietwinners --command node --arg /path/to/quietwinners/packages/local/dist/cli.js --arg mcp
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- Run openclaw mcp doctor quietwinners --probe after signing in to check that the tools are reachable.
- Leaderboard lookups, traffic checks and saving playbooks run fast in chat channels; full teardowns take longer and work best with a frontier model and generous tool timeout.

## Official documentation

- [Connect MCP servers](https://docs.openclaw.ai/tools/mcp)
- [Skills](https://docs.openclaw.ai/tools/skills)
