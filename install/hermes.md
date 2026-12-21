# Hermes Agent

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server to Hermes Agent and install the three skills.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks (which automatically check saved playbooks against their original sources using your AI's own quota), project memory and teardown plans, with site tracking coming soon.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill and verify growth playbooks against their original sources, and write reports.

## Install

Add the remote MCP server with OAuth:

```bash
hermes mcp add quietwinners --url https://mcp.quietwinners.com/mcp --auth oauth
```

Get the skills from this repository and copy them into ~/.hermes/skills:

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
mkdir -p ~/.hermes/skills
cp -R quietwinners-repo/skills/* ~/.hermes/skills/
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
/reload-mcp
```

## Update

Pull the latest skills and copy them again:

```bash
git -C quietwinners-repo pull
cp -R quietwinners-repo/skills/* ~/.hermes/skills/
```

## Remove

Delete the quietwinners entry from ~/.hermes/config.yaml, then remove the skills:

```bash
rm -r ~/.hermes/skills/quietwinners-teardown ~/.hermes/skills/quietwinners-board ~/.hermes/skills/quietwinners-playbook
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

Copy in the skills as above, then add the self-hosted server:

```bash
hermes mcp add quietwinners --command node --args /path/to/quietwinners/packages/local/dist/cli.js mcp
```

To check it, ask your agent: "Run a quick Quiet Winners teardown of example.com." The plan should quote 0 credits; data that needs a key you have not added is reported with the keys that would supply it.

## Good to know

- Run hermes mcp test quietwinners after signing in to verify the connection.
- Leaderboard lookups, traffic checks and saving playbooks run fast in chat channels; full teardowns take longer and work best with a frontier model and generous tool timeout.

## Official documentation

- [MCP in Hermes Agent](https://hermesagent.com/docs/user-guide/features/mcp)
- [Skills System](https://hermesagent.com/docs/user-guide/features/skills)
