# DeepSeek Harness

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Add the Quiet Winners MCP server from the Connectors page and copy in the three skills. DeepSeek Harness is a developer preview, so these steps may change.

## What you get

- The Quiet Winners MCP tools: the leaderboard, reports, traffic lookups, playbooks, project memory, site tracking and teardown plans.
- The teardown, leaderboard, and playbook skills, which tell your agent how to research sites, distill growth playbooks, and write reports.

## Before you start

- DeepSeek Harness 0.2.3-alpha.3 or later. Earlier versions cannot sign in to MCP servers with OAuth.

## Install

Open Plugins, then Experimental plugins, and turn on Connectors. On the Connectors page, choose Add MCP server, paste https://mcp.quietwinners.com/mcp and choose OAuth.

Get the skills from this repository:

```bash
git clone https://github.com/quietwinners/quietwinners quietwinners-repo
```

Copy them into ~/.agents/skills for all projects, or into .agents/skills in one project:

```bash
mkdir -p ~/.agents/skills
cp -R quietwinners-repo/skills/* ~/.agents/skills/
```

## Sign in

Sign in from the Connectors page, in your browser.

## Update

Pull the latest skills and copy them again:

```bash
git -C quietwinners-repo pull
cp -R quietwinners-repo/skills/* ~/.agents/skills/
```

## Remove

Remove the server on the Connectors page, then remove the skills:

```bash
rm -r ~/.agents/skills/quietwinners-teardown ~/.agents/skills/quietwinners-board ~/.agents/skills/quietwinners-playbook
```

## Check that it works

Ask your agent: "Which sites are growing fastest on Quiet Winners this month?" It should call the leaderboard tool and list sites.

## Official documentation

- [DeepSeek Harness](https://www.deepseek.com/en/harness/)
- [MCP in DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/en/guide/mcp-memory)
