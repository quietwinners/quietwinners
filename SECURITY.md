# Security Policy

## Reporting a vulnerability

If you discover a security vulnerability in this repository or in the hosted Quiet Winners MCP service (`https://mcp.quietwinners.com/mcp`), please do not report it in a public GitHub issue.

Send your report privately to:

[security@quietwinners.com](mailto:security@quietwinners.com)

## Scope

We welcome reports covering:

- This repository (skills, research methods, prompt-injection issues in skill instructions, tool schemas, and scripts).
- The hosted Quiet Winners MCP server (`https://mcp.quietwinners.com/mcp`) and `quietwinners.com` (authentication, access control over private site research or **My reports**, credit handling, and rate limits).

## What to include

Please include as much of the following as you can so we can reproduce and fix the issue quickly:

- A clear description of the vulnerability and its potential impact.
- The affected file, MCP tool name, or endpoint.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Your client environment, such as Claude Code, Cursor (now Grok Build), Codex, or another MCP client, if relevant.

## Guidelines

- Test only against accounts you own; do not access or modify another user's private site research or teardowns.
- Avoid automated high-volume traffic or denial-of-service testing against `mcp.quietwinners.com` or `quietwinners.com`.
- Please allow reasonable time to investigate and resolve the issue before disclosing it publicly.

We will acknowledge your report, investigate, and keep you updated as we work on a fix.

## Data and privacy

- **Client plugins**: no session hooks, no telemetry, and no reading of files outside your project.
- **Cloud server logs**: for each call, the tool, how long it took, how long the reply was, credits spent, error codes and which parameters they are about, the kind of client, and the account, plan, and token ids. They leave out site names, URLs, quotes, and report text.
- **Account data**: your reports and private site research are visible only to your account and are deleted if you delete your account.
