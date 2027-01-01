# Install Quiet Winners

<!-- Generated from install/hosts.json by npm run build. Edit that file instead of this one. -->

Quiet Winners works in any agent that can connect to a remote MCP server. The server is https://mcp.quietwinners.com/mcp. Agents that load skills can also run teardowns; the rest can use the tools.

## Plugins and one-step installs

| Agent | What you get |
| --- | --- |
| [Claude Code](claude-code.md) | tools, skills, commands, subagents |
| [Codex](codex.md) | tools, skills |
| [Cursor (now Grok Build)](cursor.md) | tools, skills, commands, subagents |
| [Claude on the web, desktop and mobile](claude-apps.md) | tools, skills, commands |
| [Antigravity](antigravity.md) | tools, skills, commands |
| [VS Code with GitHub Copilot](vs-code.md) | tools, skills |

## Skills and MCP settings

| Agent | What you get |
| --- | --- |
| [OpenClaw](openclaw.md) | tools, skills |
| [Hermes Agent](hermes.md) | tools, skills |
| [DeepSeek Harness](deepseek-harness.md) | tools, skills |
| [Kimi Code](kimi-code.md) | tools, skills |
| [OpenCode](opencode.md) | tools, skills |
| [Gemini CLI](gemini-cli.md) | tools, skills |
| [Manus](manus.md) | tools, skills |
| [Other agents](other-agents.md) | tools, skills |

## Tools only

| Agent | What you get |
| --- | --- |
| [ChatGPT](chatgpt.md) | tools |
| [Perplexity](perplexity.md) | tools |
| [Grok](grok.md) | tools |
| [Muse](muse.md) | tools |

## Manual setup

For a client without a guide, add this server to its MCP settings. The exact syntax varies by client.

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

If too many requests from one IP address fail to sign in within a minute, the server answers HTTP 429 before any tool runs. Wait a minute, then reconnect.
