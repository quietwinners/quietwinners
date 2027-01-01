# quietwinners

Self-hosted Quiet Winners MCP server, SQLite site research store, data provider router, web report viewer, and standalone HTML exporter. It runs entirely on your machine and needs no Quiet Winners account: free public sources work without keys, and paid data comes from the API keys you add, including an optional Quiet Winners data key.

The server offers the teardown, direct data, playbook, and project tools (18 of the 23 contract tools). Leaderboards, official reports, and account credits are only in the Quiet Winners cloud version.

## Requirements

- Node.js 22.13 or later (uses Node's built-in `node:sqlite` module; no native build step or external database required).

## Connect your agent

The package is on npm as `quietwinners`. Install the skills on their own, because the plugin also adds the cloud server, then add the local server. In Claude Code:

```bash
npx skills add quietwinners/quietwinners -g -a claude-code --skill qw-website-teardown qw-save-playbook qw-founder-advisor
claude mcp add --scope user quietwinners -- npx -y quietwinners
```

Any other client that runs stdio servers takes the same command:

```json
{
  "mcpServers": {
    "quietwinners": {
      "command": "npx",
      "args": ["-y", "quietwinners"]
    }
  }
}
```

Each guide under [install/](../../install/README.md) has the steps for one client. `npx skills` needs Node.js 22.20 or later.

To run it from a checkout instead, build it once and use `node /path/to/quietwinners/packages/local/dist/cli.js` wherever this page says `quietwinners`:

```bash
git clone https://github.com/quietwinners/quietwinners
cd quietwinners
npm ci
npm run build:packages
```

## Commands

With npx, put `npx -y` in front of each command.

```bash
# Run the local MCP server over stdio (default)
quietwinners
quietwinners mcp

# Start the local web viewer on http://127.0.0.1:3478
quietwinners serve
quietwinners serve --port 3478

# Start the local web viewer with a local Streamable HTTP MCP endpoint at /mcp
# (prints a bearer token at startup, which clients send in the Authorization header)
quietwinners serve --mcp

# List sites and saved teardowns in your local SQLite database
quietwinners list

# Export a saved teardown report as a standalone offline HTML file
quietwinners export <teardown-id-or-host> --out report.html

# Show local database info, which data provider keys are set, and overrides (keys are never printed)
quietwinners status
```

## Data Provider Routing

`query_site_data` and teardown data collection (automatic sources on `confirm_teardown_plan` and on-demand `query_data_source` items) look up each research item in this order:

1. **Free public sources** (`free_public`): run locally with zero keys. Homepage metadata, `/llms.txt`, technology and payment-processor HTML fingerprints, XML sitemap clusters, public RDAP, archive and certificate timelines, Hacker News mentions, and public App Store lookups.
2. **Keyed providers** (`byok`), in this order: `similarweb`, `ahrefs`, `semrush`, `firecrawl`, `tavily`, then `quietwinners`. Your own third-party keys answer before the Quiet Winners data key.
3. **Custom providers** (`custom`): your own `DataSourceProvider` plugins registered with `runtime.registerProvider(provider)`.

A research item no configured provider covers is reported with the providers whose key would answer it (in `get_site_research`, each failed `auto_data` item carries a `note`). Derived items such as `traction.time` are not fetched; your AI works them out from the related findings. Revenue and growth-engine judgments are recorded as unjudged.

### Failure Semantics

Only unconfigured providers are skipped. If a configured provider fails (an invalid key, insufficient credits, HTTP 429, or an upstream error), the runtime returns that error with next-step guidance and never falls through to another provider. An override for a single research item in `questionOverrides` is strict: an unknown, unsupported, or unconfigured override is an error, never a silent switch.

### Keyed Providers

| Provider | Environment variable | Scope | Docs | Status |
|---|---|---|---|---|
| `firecrawl` | `FIRECRAWL_API_KEY` | JS-rendered page scraping to markdown | [docs.firecrawl.dev](https://docs.firecrawl.dev/) | Free-tier verifiable |
| `tavily` | `TAVILY_API_KEY` | Web search evidence and mentions | [docs.tavily.com](https://docs.tavily.com/) | Free-tier verifiable |
| `similarweb` | `SIMILARWEB_API_KEY` | Traffic visits, channels, geography, rivals | [docs.similarweb.com](https://docs.similarweb.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| `ahrefs` | `AHREFS_API_KEY` | Site explorer overview, backlinks, rankings | [docs.ahrefs.com](https://docs.ahrefs.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| `semrush` | `SEMRUSH_API_KEY` | Domain overview, organic rankings, keyword volume | [developer.semrush.com](https://developer.semrush.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| `quietwinners` | `QUIETWINNERS_API_KEY` | Every research item the hosted `query_site_data` tool answers with paid data | [`query_site_data`](../../docs/tools.md#query_site_data) | Spends Quiet Winners credits |

### Quiet Winners Data Key

A Quiet Winners data key is a token you create in your account settings on [quietwinners.com](https://quietwinners.com) with data access only; it cannot read or change anything else in the account. The runtime sends it only to `https://mcp.quietwinners.com/mcp` (a custom `baseUrl` must use that host, or a loopback address when `QUIETWINNERS_ALLOW_LOOPBACK_BYOK=1` is set for testing) and calls only `query_site_data` and `get_task_result`.

Credits are spent only with your approval:

- Teardown collection and `query_data_source` always ask with `max_credits` 0. Free data comes back as usual; anything that would cost credits comes back failed with the number of credits it needs, and nothing is charged.
- `query_site_data` spends up to the `max_credits` you pass (0 when omitted). If the answer needs more, nothing is charged and the tool returns `QUOTE_CHANGED` with `quoted_credits` and `new_credits`.
- Slow answers return a `task_id`; the runtime keeps it in SQLite for 24 hours, polls it with `get_task_result`, and resumes a pending request after a restart only when the host, research items, parameters and `max_credits` all match.

### Provider Configuration File

Store keys and provider overrides for single research items in `~/.quietwinners/providers.json` (written with `0600` permissions; override the path with `QUIETWINNERS_PROVIDERS_CONFIG`):

```json
{
  "version": 1,
  "byok": {
    "similarweb": { "enabled": true, "apiKey": "<your-similarweb-api-key>" },
    "tavily": { "enabled": true, "apiKey": "<your-tavily-api-key>" },
    "quietwinners": { "enabled": true, "apiKey": "<your-quiet-winners-data-key>" }
  },
  "questionOverrides": {
    "search.overview": "quietwinners",
    "social.mentions": "tavily"
  }
}
```

Keys set as environment variables take precedence over the file and are never sent to a custom `baseUrl`. You can also enter keys on the Settings page of `quietwinners serve`. Run `quietwinners status` to see which providers are configured and which overrides are active; keys are never printed by `status`, the web viewer, or logs.

## Storage and Configuration

- Local SQLite database file: `~/.quietwinners/quietwinners.db` (override with `QUIETWINNERS_DB` or `--db`). Stores site research, projects, and per-project personal playbook notes (`my_notes`, scoped by playbooks folder). Schema upgrades run automatically via `PRAGMA user_version` migrations.
- Local playbooks directory: `~/.quietwinners/playbooks` (override with `QUIETWINNERS_PLAYBOOKS_DIR`).
- Uploaded screenshots: `~/.quietwinners/media`, one file per image named by its SHA-256. EXIF data, locations, color profiles, and other metadata are removed before an image is stored.
- Stored provider configuration: `~/.quietwinners/providers.json` (permissions `0600`).
- Environment variables:
  - `QUIETWINNERS_DB`: custom SQLite file path.
  - `QUIETWINNERS_HOME`: custom data directory (default `~/.quietwinners`).
  - `QUIETWINNERS_PLAYBOOKS_DIR`: custom directory for local Markdown and YAML playbooks (default `~/.quietwinners/playbooks`).
  - `QUIETWINNERS_PROVIDERS_CONFIG`: custom path for `providers.json`.
  - `QUIETWINNERS_HOST`: HTTP server bind address (default `127.0.0.1`; set `0.0.0.0` for container or LAN deployment).
  - `QUIETWINNERS_PORT`: HTTP server port (default `3478`).
  - `QUIETWINNERS_ENABLE_MCP`: set `true` or `1` to enable the `/mcp` Streamable HTTP endpoint alongside the dashboard.
  - `QUIETWINNERS_AUTH_TOKEN`: required high-entropy access token (at least 32 non-whitespace characters) that unlocks this server's dashboard and `/mcp` Bearer auth when binding to a non-loopback address. It belongs to your server only, not to any account.
  - `QUIETWINNERS_PUBLIC_URL`: required exact `http://` or `https://` origin (no path, query, or fragment) enforced against `Host` and `Origin` headers in non-loopback mode.
  - `QUIETWINNERS_TRUSTED_PROXY_HEADER`: optional client IP header name (such as `x-forwarded-for` or `x-real-ip`) read only from trusted reverse proxies so auth rate limiting tracks each client IP independently.
  - `QUIETWINNERS_TRUSTED_PROXY_IPS`: optional comma-separated allowlist of trusted proxy peer IP addresses (defaults to loopback and private network addresses when `QUIETWINNERS_TRUSTED_PROXY_HEADER` is set).
  - `QUIETWINNERS_VIEWER_URL`: optional base URL used when formatting saved teardown links.
  - `QUIETWINNERS_PUBLIC_DNS`: set `1` or `true` (or an `https://` DNS-over-HTTPS JSON endpoint URL, or pass `--public-dns`) to resolve public hostnames via public DNS over HTTPS (`1.1.1.1` / `8.8.8.8`) instead of the OS resolver. Helpful when a local proxy returns reserved fake-IP addresses (such as `198.18.0.0/15`), while still blocking any resolved private or reserved IP address.
  - `QUIETWINNERS_NO_UPDATE_CHECK`: set `1`, `true`, or `yes` to suppress the one-time notice when a newer Quiet Winners contract version is available.
  - `SIMILARWEB_API_KEY`, `AHREFS_API_KEY`, `SEMRUSH_API_KEY`, `FIRECRAWL_API_KEY`, `TAVILY_API_KEY`, `QUIETWINNERS_API_KEY`: data provider keys.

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
- Custom frontmatter keys (such as `author`, `source`, or `aliases`) and top-level YAML comments are preserved when updating a playbook through `update_my_playbook`.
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
4. Let request bodies of at least 2 MB through, or larger screenshots from your agent stop at the proxy (for example `client_max_body_size 3m;` in nginx, whose default is 1 MB).

## Security

- By default, `quietwinners serve` binds to loopback (`127.0.0.1` or `::1`), rejects non-loopback `Host` headers to prevent DNS rebinding, and enforces exact loopback `Origin` headers on state-changing requests.
- When bound to a non-loopback address (for example `--host 0.0.0.0` or Docker), the server refuses to start unless both a high-entropy `QUIETWINNERS_AUTH_TOKEN` (at least 32 characters) and an exact `QUIETWINNERS_PUBLIC_URL` are set. Failed attempts to unlock the dashboard, `/api/*`, and `/mcp` share a unified per-client rate limiter.
- Playbook source checks and public data fetchers resolve DNS on every redirect hop and block loopback, private RFC1918, link-local, CGNAT, and cloud metadata IP ranges.
- `prepare_evidence_upload` hands out one-time links that take a screenshot from your agent for 10 minutes. A server started with `serve --mcp` answers them itself; over stdio, the first link opens an extra loopback address that only takes uploads and closes with the server. A stored image is served only as part of a report that shows it, behind the same access token as the report.
- Data directories are hardened to `0700` and the key file (`providers.json`) plus the local SQLite database are hardened to `0600` POSIX permissions; `quietwinners status` and API responses redact all secret values.
