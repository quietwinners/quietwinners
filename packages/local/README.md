# quietwinners

Local self-hosted MCP server, SQLite knowledge base, free public research sources, web report viewer, and standalone HTML exporter for Quiet Winners.

## Requirements

- Node.js 22.13 or later (uses Node's built-in `node:sqlite` module; no native build step or external database required).

## Commands

```bash
# Run the local MCP server over stdio (default)
quietwinners
quietwinners mcp

# Start the local web viewer on http://127.0.0.1:3478
quietwinners serve
quietwinners serve --port 3478

# Start the local web viewer with a local Streamable HTTP MCP endpoint at /mcp
quietwinners serve --mcp

# List sites and saved teardowns in your local SQLite knowledge base
quietwinners list

# Export a saved teardown report as a standalone offline HTML file
quietwinners export <teardown-id-or-host> --out report.html

# Optionally connect a Quiet Winners account for hosted data and leaderboards
quietwinners login
quietwinners status
quietwinners logout
```

## Storage and Configuration

- Knowledge base SQLite file: `~/.quietwinners/knowledge-base.db` (override with `QUIETWINNERS_DB` or `--db`).
- Stored account configuration: `~/.quietwinners/config.json` (permissions `0600`).
- Environment variables:
  - `QUIETWINNERS_DB`: custom SQLite file path.
  - `QUIETWINNERS_HOME`: custom data directory (default `~/.quietwinners`).
  - `QUIETWINNERS_TOKEN`: optional personal access token for connecting to a hosted Quiet Winners account.
  - `QUIETWINNERS_API_URL`: optional remote MCP endpoint override (default `https://mcp.quietwinners.com/mcp`).
  - `QUIETWINNERS_VIEWER_URL`: optional base URL used when formatting saved teardown links.

## Security

- The local HTTP viewer and optional `--mcp` endpoint bind strictly to loopback (`127.0.0.1` or `::1`), reject non-loopback `Host` headers to prevent DNS rebinding, and reject cross-origin `Origin` headers.
- Live quote verification and public data fetchers resolve DNS on every redirect hop and block loopback, private RFC1918, link-local, CGNAT, and cloud metadata IP ranges.
