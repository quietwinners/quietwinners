# quietwinners

Local self-hosted MCP server, SQLite site research store, four-tier data provider router, web report viewer, and standalone HTML exporter for Quiet Winners.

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

# List sites and saved teardowns in your local SQLite database
quietwinners list

# Export a saved teardown report as a standalone offline HTML file
quietwinners export <teardown-id-or-host> --out report.html

# Connect Quiet Winners Cloud (recommended single-key path for paid data and leaderboards)
quietwinners login

# Show local database info, Cloud connection state, BYOK adapter status, and overrides (redacted)
quietwinners status

# Remove the stored Quiet Winners Cloud token
quietwinners logout
```

## Data Provider Routing

The local runtime resolves `query_site_data` across four provider tiers in priority order:

1. **Free public sources** (`free_public`): runs locally with zero keys. Covers homepage metadata, `/llms.txt`, technology and payment-processor HTML fingerprints, XML sitemap clusters, public RDAP, archive/CT timelines, Hacker News mentions, and public App Store lookups.
2. **Quiet Winners Cloud** (`quietwinners_cloud`, recommended single-key default for paid data): active when `QUIETWINNERS_TOKEN` is set or saved via `quietwinners login`. Calls the hosted Quiet Winners MCP service, polls slow background tasks via `get_task_result` respecting `retry_after_seconds`, persists pending `task_id` records in local SQLite for 24-hour cross-restart resume, and stores normalized answers in `quietwinners.db`.
3. **Optional user-supplied BYOK backup adapters**: direct third-party vendor adapters for self-hosted users who supply their own API keys via environment variables or `~/.quietwinners/providers.json`.
4. **Custom providers** (`custom`): extensible `DataSourceProvider` hook via `runtime.registerProvider(provider)`.

### Failure Semantics

Only unconfigured providers fall through to the next tier. If a configured provider fails (for example due to an expired token, invalid API key, insufficient credits, HTTP 429 rate limit, or upstream error), the runtime returns an explicit error with next-step guidance and never silently falls through to spend money on another paid tier.

### Optional BYOK Adapters

These adapters talk directly to each third-party vendor's official API using your own API key:

| Adapter | Environment variable | Scope | Official API docs | Status |
|---|---|---|---|---|
| `firecrawl` | `FIRECRAWL_API_KEY` | JS-rendered page scraping to markdown | [docs.firecrawl.dev](https://docs.firecrawl.dev/) | Free-tier verifiable |
| `tavily` | `TAVILY_API_KEY` | Web search evidence and mentions | [docs.tavily.com](https://docs.tavily.com/) | Free-tier verifiable |
| `similarweb` | `SIMILARWEB_API_KEY` | Traffic visits, channels, geography, rivals | [docs.similarweb.com](https://docs.similarweb.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| `ahrefs` | `AHREFS_API_KEY` | Site explorer overview, backlinks, rankings | [docs.ahrefs.com](https://docs.ahrefs.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| `semrush` | `SEMRUSH_API_KEY` | Domain overview, organic rankings, keyword volume | [developer.semrush.com](https://developer.semrush.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |

### Provider Configuration File

Store optional BYOK keys and per-question routing overrides in `~/.quietwinners/providers.json` (written with `0600` permissions; override path with `QUIETWINNERS_PROVIDERS_CONFIG`):

```json
{
  "version": 1,
  "cloud": { "enabled": true },
  "byok": {
    "firecrawl": { "enabled": true, "apiKey": "<your-firecrawl-api-key>" },
    "tavily": { "enabled": true, "apiKey": "<your-tavily-api-key>" }
  },
  "questionOverrides": {
    "pricing.plans": "firecrawl",
    "social.mentions": "tavily"
  }
}
```

Run `quietwinners status` to inspect which providers are configured and which overrides are active. Secret tokens and API keys are never printed by `status` or logs.

## Storage and Configuration

- Local SQLite database file: `~/.quietwinners/quietwinners.db` (override with `QUIETWINNERS_DB` or `--db`). Schema upgrades run automatically via `PRAGMA user_version` migrations.
- Stored Quiet Winners Cloud token: `~/.quietwinners/config.json` (permissions `0600`).
- Stored provider configuration: `~/.quietwinners/providers.json` (permissions `0600`).
- Environment variables:
  - `QUIETWINNERS_DB`: custom SQLite file path.
  - `QUIETWINNERS_HOME`: custom data directory (default `~/.quietwinners`).
  - `QUIETWINNERS_PROVIDERS_CONFIG`: custom path for `providers.json`.
  - `QUIETWINNERS_TOKEN`: personal access token for Quiet Winners Cloud.
  - `QUIETWINNERS_API_URL`: optional Quiet Winners Cloud MCP endpoint override (default `https://mcp.quietwinners.com/mcp`).
  - `QUIETWINNERS_VIEWER_URL`: optional base URL used when formatting saved teardown links.
  - `SIMILARWEB_API_KEY`, `AHREFS_API_KEY`, `SEMRUSH_API_KEY`, `FIRECRAWL_API_KEY`, `TAVILY_API_KEY`: optional keys for user-supplied BYOK backup adapters.

## Security

- The local HTTP viewer and optional `--mcp` endpoint bind strictly to loopback (`127.0.0.1` or `::1`), reject non-loopback `Host` headers to prevent DNS rebinding, and reject cross-origin `Origin` headers.
- Live quote verification and public data fetchers resolve DNS on every redirect hop and block loopback, private RFC1918, link-local, CGNAT, and cloud metadata IP ranges.
- Credential files (`config.json` and `providers.json`) are created with `0600` POSIX permissions, and `quietwinners status` redacts all secret values.
