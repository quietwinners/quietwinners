# Hermes Agent

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Hermes Agent and install the skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans.
- The Quiet Winners skills, which tell your agent how to research sites, pick playbooks that fit your product, save new ones and check them against their original sources, and write reports.

## Install

Add the remote MCP server with OAuth:

```bash
hermes mcp add quietwinners --url https://mcp.quietwinners.com/mcp --auth oauth
```

Get the skills from this repository and copy them into ~/.hermes/skills:

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
mkdir -p ~/.hermes/skills
cp -R quietwinners-repo/plugin/skills/* ~/.hermes/skills/
```

### Other ways to install

On a remote server or Docker container without a browser, add the server to ~/.hermes/config.yaml with a personal access token from the Quiet Winners API tokens page (store the token in ~/.hermes/.env and set a daily credit limit):

```yaml
mcp_servers:
  quietwinners:
    url: "https://mcp.quietwinners.com/mcp"
    headers:
      Authorization: "Bearer ${QUIETWINNERS_MCP_TOKEN}"
```

If you have Node.js 22.20 or later, you can also install the skills with npx skills (pick Hermes Agent when prompted):

```bash
npx skills add quietwinners/quietwinners -g
```

## Sign in

Hermes opens your browser to sign in when you add the server with --auth oauth. To sign in again later, run:

```bash
hermes mcp login quietwinners
```

In an active session, reload MCP servers without restarting:

```text
/reload mcp
```

## Update

Remove old Quiet Winners skill folders, pull the latest skills, and copy them again:

```bash
rm -rf ~/.hermes/skills/quietwinners-teardown ~/.hermes/skills/quietwinners-board ~/.hermes/skills/quietwinners-playbook ~/.hermes/skills/quietwinners-advisor
rm -rf ~/.hermes/skills/qw-website-teardown ~/.hermes/skills/qw-rising-sites ~/.hermes/skills/qw-save-playbook ~/.hermes/skills/qw-idea-positioning ~/.hermes/skills/qw-mvp-ai-products ~/.hermes/skills/qw-acquire-users ~/.hermes/skills/qw-pricing-conversion ~/.hermes/skills/qw-analytics-experiments ~/.hermes/skills/qw-ops-compliance ~/.hermes/skills/qw-founder-advisor
git -C quietwinners-repo pull
cp -R quietwinners-repo/plugin/skills/* ~/.hermes/skills/
```

## Remove

Delete the quietwinners entry from ~/.hermes/config.yaml, then remove the skills:

```bash
rm -rf ~/.hermes/skills/quietwinners-teardown ~/.hermes/skills/quietwinners-board ~/.hermes/skills/quietwinners-playbook ~/.hermes/skills/quietwinners-advisor
rm -rf ~/.hermes/skills/qw-website-teardown ~/.hermes/skills/qw-rising-sites ~/.hermes/skills/qw-save-playbook ~/.hermes/skills/qw-idea-positioning ~/.hermes/skills/qw-mvp-ai-products ~/.hermes/skills/qw-acquire-users ~/.hermes/skills/qw-pricing-conversion ~/.hermes/skills/qw-analytics-experiments ~/.hermes/skills/qw-ops-compliance ~/.hermes/skills/qw-founder-advisor
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Self-hosted server

The self-hosted server runs on your own machine with no Quiet Winners account; paid data comes from the API keys you add (see the README of https://github.com/quietwinners/quietwinners). Build it once from a checkout of the repository with `npm ci` and then `npm run build:packages`, and connect your agent to it instead of the hosted server. Install the skills on their own rather than through a plugin, because a plugin also adds the hosted server.

Clone this repository, copy the three self-hosted skills into ~/.hermes/skills, then add the self-hosted server:

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
mkdir -p ~/.hermes/skills
cp -R quietwinners-repo/plugin/skills/qw-website-teardown quietwinners-repo/plugin/skills/qw-save-playbook quietwinners-repo/plugin/skills/qw-founder-advisor ~/.hermes/skills/
hermes mcp add quietwinners --command node --args /path/to/quietwinners/packages/local/dist/cli.js mcp
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- Run hermes mcp test quietwinners after signing in to verify the connection.
- Leaderboard lookups, traffic checks and saving playbooks run fast in chat channels; full teardowns take longer and work best with a frontier model and generous tool timeout.

## Official documentation

- [MCP in Hermes Agent](https://hermesagent.com/docs/user-guide/features/mcp)
- [Skills System](https://hermesagent.com/docs/user-guide/features/skills)
