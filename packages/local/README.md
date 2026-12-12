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
- Local playbooks directory: `~/.quietwinners/playbooks` (override with `QUIETWINNERS_PLAYBOOKS_DIR`).
- Stored Quiet Winners Cloud token: `~/.quietwinners/config.json` (permissions `0600`).
- Stored provider configuration: `~/.quietwinners/providers.json` (permissions `0600`).
- Environment variables:
  - `QUIETWINNERS_DB`: custom SQLite file path.
  - `QUIETWINNERS_HOME`: custom data directory (default `~/.quietwinners`).
  - `QUIETWINNERS_PLAYBOOKS_DIR`: custom directory for local Markdown and YAML playbooks (default `~/.quietwinners/playbooks`).
  - `QUIETWINNERS_PROVIDERS_CONFIG`: custom path for `providers.json`.
  - `QUIETWINNERS_HOST`: HTTP server bind address (default `127.0.0.1`; set `0.0.0.0` for container or LAN deployment).
  - `QUIETWINNERS_PORT`: HTTP server port (default `3478`).
  - `QUIETWINNERS_ENABLE_MCP`: set `true` or `1` to enable the `/mcp` Streamable HTTP endpoint alongside the dashboard.
  - `QUIETWINNERS_AUTH_TOKEN`: required high-entropy access token (at least 32 non-whitespace characters) protecting dashboard login and `/mcp` Bearer auth when binding to a non-loopback address.
  - `QUIETWINNERS_PUBLIC_URL`: required exact `http://` or `https://` origin (no path, query, or fragment) enforced against `Host` and `Origin` headers in non-loopback mode.
  - `QUIETWINNERS_TRUSTED_PROXY_HEADER`: optional client IP header name (such as `x-forwarded-for` or `x-real-ip`) read only from trusted reverse proxies so auth rate limiting tracks each client IP independently.
  - `QUIETWINNERS_TRUSTED_PROXY_IPS`: optional comma-separated allowlist of trusted proxy peer IP addresses (defaults to loopback and private network addresses when `QUIETWINNERS_TRUSTED_PROXY_HEADER` is set).
  - `QUIETWINNERS_TOKEN`: personal access token for Quiet Winners Cloud.
  - `QUIETWINNERS_API_URL`: optional Quiet Winners Cloud MCP endpoint override (default `https://mcp.quietwinners.com/mcp`; non-loopback URLs require `https://`).
  - `QUIETWINNERS_VIEWER_URL`: optional base URL used when formatting saved teardown links.
  - `QUIETWINNERS_NO_UPDATE_CHECK`: set `1`, `true`, or `yes` to suppress the one-time notice when a newer Quiet Winners contract version is available.
  - `SIMILARWEB_API_KEY`, `AHREFS_API_KEY`, `SEMRUSH_API_KEY`, `FIRECRAWL_API_KEY`, `TAVILY_API_KEY`: optional keys for user-supplied BYOK backup adapters.

### Local Playbook Markdown Format

Local private playbooks are stored as `.md` files (with optional read-only `.yaml`/`.yml` support) inside `QUIETWINNERS_PLAYBOOKS_DIR` (up to 200 files per directory, 16 KB UTF-8 body limit per playbook). Each Markdown file uses YAML frontmatter for metadata and standard Markdown for the body:

```markdown
---
private_playbook_id: local_pb_free-calculators
title: "Free Calculator Micro-Tools"
summary: "Capture high-intent search traffic with single-purpose calculators."
tags:
  - "seo"
  - "free-tools"
base_version: 1
archived: false
updated_at: "2026-01-15T10:00:00.000Z"
---

# Free Calculator Micro-Tools

Build one fast standalone calculator page per recurring search formula.
```

- Managed frontmatter fields: `private_playbook_id` (always `local_pb_<slug>` for local files; derived automatically from the filename if omitted), `title`, `summary` (also supports YAML block scalars such as `|` and `>`), `tags`, `base_version` (optimistic-lock revision counter), `archived`, optional `import_key`, and `updated_at` (ISO 8601 timestamp).
- Optional classification fields for offline filtering: `growth_engine`, `stages`, `budget_tiers`, `prerequisites`, `steps`, and `risks`.
- Custom frontmatter keys (such as `author`, `source`, or `aliases`) and top-level YAML comments are preserved when updating a playbook through `save_my_playbook`.
- Up to 5 recent revision snapshots (including pre-edit raw file content) are kept under `.revisions/` inside the playbooks directory so edits can be rolled back cleanly without losing custom frontmatter.

## Self-Hosting with Docker and Reverse Proxies

The repository includes a production `Dockerfile` and `docker-compose.yml` for running the web dashboard and `/mcp` endpoint inside a container:

```bash
export QUIETWINNERS_AUTH_TOKEN="$(openssl rand -hex 32)"
docker compose up -d
```

By default, `docker-compose.yml` binds port `3478` on `127.0.0.1` and sets `QUIETWINNERS_PUBLIC_URL=http://localhost:3478` so opening `http://localhost:3478` works immediately.

When exposing the container behind a reverse proxy (such as nginx, Caddy, or Traefik):

1. Set `QUIETWINNERS_PUBLIC_URL` to your exact public origin (for example `https://qw.example.com`). Using `https://` automatically enables the `Secure` attribute on session cookies.
2. Configure the reverse proxy to forward the exact `Host` header matching `QUIETWINNERS_PUBLIC_URL` (for example `proxy_set_header Host $http_host;` in nginx). Requests whose `Host` or `Origin` header does not match `QUIETWINNERS_PUBLIC_URL` are rejected with HTTP `403`.
3. Optionally set `QUIETWINNERS_TRUSTED_PROXY_HEADER=x-forwarded-for` (or `x-real-ip` / `cf-connecting-ip`) and `QUIETWINNERS_TRUSTED_PROXY_IPS` so failed authentication attempts are rate-limited per client IP instead of sharing a single bucket for the proxy address.

## Security

- By default, `quietwinners serve` binds to loopback (`127.0.0.1` or `::1`), rejects non-loopback `Host` headers to prevent DNS rebinding, and enforces exact loopback `Origin` headers on state-changing requests.
- When bound to a non-loopback address (for example `--host 0.0.0.0` or Docker), the server refuses to start unless both a high-entropy `QUIETWINNERS_AUTH_TOKEN` (at least 32 characters) and an exact `QUIETWINNERS_PUBLIC_URL` are set. Failed authentication attempts across login, `/api/*`, and `/mcp` share a unified per-client rate limiter.
- Live quote verification and public data fetchers resolve DNS on every redirect hop and block loopback, private RFC1918, link-local, CGNAT, and cloud metadata IP ranges.
- Data directories are hardened to `0700` and credential files (`config.json`, `providers.json`) plus the local SQLite database are hardened to `0600` POSIX permissions; `quietwinners status` and API responses redact all secret values.
