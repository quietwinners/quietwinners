# Quiet Winners

Quiet Winners connects your AI agent to growth data, structured research methods, and evidence checks so it can find fast-growing websites and break down how they grow, make money, and can be built.

[Website](https://quietwinners.com) | [Tool Reference](docs/tools.md) | [Contributing](CONTRIBUTING.md)
<!-- X profile link -->

<!-- demo gif -->

## Why

Ask a general-purpose AI to analyze a fast-growing website and it improvises. Without traffic history, search rankings, or ad libraries, it skips major angles and blends guesses with facts without showing where numbers came from.

Quiet Winners splits the job. For each site you tear down, Quiet Winners maintains private **Site Research** holding verified evidence and structured findings organized by research question, visible only to your account. Your AI client searches the web, reads pages, records findings, and writes a **report** in your language from that site research; Quiet Winners supplies the question registry, research methods, hosted growth data, and server verification over MCP. Quotes are checked verbatim against the source page, data queries return traceable evidence IDs, and missing facts are recorded as `not_found` with the sources checked instead of filled in by guesswork.

When you come back later with deeper questions about the same site, a follow-up **teardown** updates its site research on demand: fresh findings are reused at no extra charge, and only missing or expired questions are researched again. (Leaderboard sites also include baseline official data refreshed monthly.)

## What you can do

### Query leaderboards, reports, and traffic

- Monthly leaderboard (`search_leaderboard`): browse websites taking off this month or look up one domain. Free accounts see the open rows shown on the free web page (up to 20 rows); filtering by category, growth engine, or market and browsing past issues require a paid membership.
- Official teardown reports (`get_teardown_report`, `buy_teardown_report`): read the one-page summary of an official Quiet Winners report, then unlock full chapters with cited evidence using credits after you approve.
- Site traffic and domain age (`lookup_site_traffic`): check any website's monthly visit history and domain registration date from your daily free lookup allowance, without starting a teardown.

### Tear down any website with your own AI

Run a structured teardown on any website using Quiet Winners data and methods in one of three modes:

- `quick`: one-page conclusion only, answering core questions at quick depth.
- `find-a-direction` (default): deep research on user voices, acquisition channels, revenue claims, rivals, entry directions, and build effort.
- `full`: every research unit at deep coverage, six chapters, and a five-dimension scorecard.

For targeted questions, pass `focus` shortcuts (such as `how-much-it-makes`) without `mode` to research only those angles, store findings in private site research for reuse, answer directly in chat, and close the plan cleanly without saving a full report — or combine `focus` with `find-a-direction` or `full` (never `quick`). See [docs/tools.md](docs/tools.md) for every tool and parameter.

Before spending credits, your agent shows the quote and your balance and waits for approval. Once confirmed, work stays within the plan's credit cap. Verified evidence and findings stay in your private site research for that site (reused on future follow-up teardowns), and finished reports save to **My Teardowns** on [quietwinners.com](https://quietwinners.com), visible only to your account.

### Build and evolve growth playbooks

Turn external growth articles, social threads, completed teardowns, official Quiet Winners playbooks, and your own experiment results into structured, evidence-backed private playbooks using `quietwinners-playbook` (or `/qw-playbook`):

- **Browse and fork official playbooks** (`search_playbooks`, `get_playbook`, `save_my_playbook`): filter by product lifecycle phase (`idea_validation`, `product_design`, `build_ship`, `acquisition`, `activation_revenue`, `retention_growth`) and 18 categories, inspect cohort stats and real examples, and fork official playbooks into your private library.
- **Distill articles, teardowns, and first-party notes** (`get_my_playbooks`, `save_my_playbook`): run zero-friction Quick Capture (`draft` inbox) or Deep Distill (`active`) with tiered validation, multi-tactic splitting, site cross-checking, 5-block extraction (mechanism, execution checks, reality check, first test with kill criteria, and cited sources), and optional project fit checks.
- **Evolve with first-party evidence and audit library health**: record post-test outcomes (`REINFORCE`, `REFINE`, `CONFLICT`, or `SUPERSEDE`) at `L3` first-party evidence, roll back up to five revisions, or run `get_my_playbooks` (`mode: "audit"`) to catch stale, contested, or high-inference entries. Save private playbooks to your hosted account (Pro or Max) or keep them locally in `QUIETWINNERS_PLAYBOOKS_DIR` at zero credit cost.

### Request a hosted teardown

If you prefer not to run research with your own AI, ask your agent to create a hosted teardown draft (`request_hosted_teardown`). It returns a web link where you review the credit range, choose public or private visibility where offered, set a cap, and confirm. Hosted teardowns spend credits and support `full` mode at launch.

## Quick start

Hosted MCP endpoint: `https://mcp.quietwinners.com/mcp`

Sign in with your [Quiet Winners](https://quietwinners.com) account when prompted on first use.

### Claude Code

```text
/plugin install quietwinners --marketplace quietwinners/quietwinners
```

Needs Claude Code 2.1.275 or later. Other install methods, sign-in, and updates: [install/claude-code.md](install/claude-code.md).

### Claude (web and desktop)

Add the `quietwinners/quietwinners` marketplace under **Customize > Plugins** to install the skills and the MCP connector. Chat sessions run without subagents, so the main agent handles research and writing directly. Guide: [install/claude-apps.md](install/claude-apps.md).

### Cursor (now Grok Build)

```bash
git clone https://github.com/quietwinners/quietwinners ~/.cursor/plugins/local/quietwinners
```

Then run `Developer: Reload Window`. Other install options: [install/cursor.md](install/cursor.md).

### Codex

```bash
codex plugin marketplace add quietwinners/quietwinners
codex plugin add quietwinners@quietwinners
```

Then start a new session. Guide: [install/codex.md](install/codex.md).

### Other Agent Skills clients

```bash
npx skills add quietwinners/quietwinners
```

Then add the MCP server in your client's settings. Guides for OpenCode, Gemini CLI, VS Code, Antigravity, and other clients: [install/README.md](install/README.md).

### Local and self-hosted mode

Run the same Quiet Winners MCP tools locally with your own SQLite site research store, free public sources (homepage metadata, `/llms.txt`, technology and payment-processor fingerprinting, XML sitemap clusters, public RDAP, archive/CT timelines, Hacker News mentions, and public App Store lookup), live verbatim quote verification, a localhost-only web viewer, and standalone offline HTML report export.

Requires Node.js 22.13 or later (for built-in `node:sqlite`).

> Note: The workspace npm packages are not yet published to the npm registry. Until the first npm release, run the local CLI directly from a cloned checkout of this repository:

```bash
git clone https://github.com/quietwinners/quietwinners
cd quietwinners
npm ci
npm run build:packages

# Run the local MCP server over stdio (default)
node packages/local/dist/cli.js

# Open the local web viewer at http://127.0.0.1:3478
node packages/local/dist/cli.js serve

# Optional: also expose a localhost-only Streamable HTTP MCP endpoint at /mcp
# (prints a startup bearer token required in the Authorization header)
node packages/local/dist/cli.js serve --mcp

# Export a saved teardown as a single offline HTML file
node packages/local/dist/cli.js export example.com --out example-teardown.html

# Recommended for paid data: connect Quiet Winners Cloud with a single token
node packages/local/dist/cli.js login

# Inspect local storage and provider status (never prints secret keys)
node packages/local/dist/cli.js status
```

Point any stdio-capable MCP client at your local checkout:

```json
{
  "mcpServers": {
    "quietwinners": {
      "command": "node",
      "args": ["/path/to/quietwinners/packages/local/dist/cli.js", "mcp"]
    }
  }
}
```

Local data is stored in `~/.quietwinners/quietwinners.db` (configurable via `QUIETWINNERS_DB` or `--db`).

#### Data providers in local mode

`query_site_data` routes requests across four provider tiers in order:

1. **Free public sources** (zero keys required): homepage metadata, `/llms.txt`, technology and payment-processor fingerprints, XML sitemap clusters, RDAP, archive/CT timelines, Hacker News mentions, and App Store lookups.
2. **Quiet Winners Cloud** (recommended single-key default for paid data): run `quietwinners login` or set `QUIETWINNERS_TOKEN` to access Quiet Winners' hosted data service through one token, with automatic slow-task polling and 24-hour local resume in SQLite.
3. **Optional bring-your-own-key (BYOK) backup adapters**: if you prefer to query third-party vendor APIs directly with your own subscriptions, configure keys via environment variables or `~/.quietwinners/providers.json` (permissions `0600`), with optional per-question `questionOverrides`.
4. **Custom providers**: register your own `DataSourceProvider` plugins programmatically on the local runtime.

Only unconfigured tiers fall through to the next tier. If a configured provider returns an error (such as an expired token, invalid key, insufficient credits, or a rate limit), the local runtime stops and returns that error with next-step guidance instead of silently spending money on another tier.

| Optional BYOK adapter | Environment variable | Official API docs | Verification status |
|---|---|---|---|
| Firecrawl | `FIRECRAWL_API_KEY` | [docs.firecrawl.dev](https://docs.firecrawl.dev/) | Free-tier verifiable |
| Tavily | `TAVILY_API_KEY` | [docs.tavily.com](https://docs.tavily.com/) | Free-tier verifiable |
| Similarweb | `SIMILARWEB_API_KEY` | [docs.similarweb.com](https://docs.similarweb.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| Ahrefs | `AHREFS_API_KEY` | [docs.ahrefs.com](https://docs.ahrefs.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| Semrush | `SEMRUSH_API_KEY` | [developer.semrush.com](https://developer.semrush.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |

Without a connected Quiet Winners Cloud account or an optional BYOK key for the requested question, paid data queries report as unconfigured and server-side judgments are honestly recorded as unjudged. See [packages/local/README.md](packages/local/README.md) for provider configuration details.

### Manual MCP configuration (and ChatGPT)

Point your MCP client at `https://mcp.quietwinners.com/mcp`. Clients connected without the skills installed (including ChatGPT) support the query tools only.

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

Configuration syntax varies by client; see [install/README.md](install/README.md). For ChatGPT, see [install/chatgpt.md](install/chatgpt.md).

If too many requests from the same IP address fail authentication within a minute, the endpoint returns HTTP 429 with JSON-RPC error code `-32029` before any tool runs. Wait a minute, then reconnect. This limit is separate from tool-level error codes.

For full tool definitions, parameters, and error codes, see [docs/tools.md](docs/tools.md).

## Prompts to try

Once connected, ask in plain language.

Query the leaderboard, traffic, and official reports (Claude Code, Claude on the web and desktop, Cursor (now Grok Build), Codex, ChatGPT):

- "Which websites are taking off on Quiet Winners this month?"
- "Check if `example.com` is on the latest Quiet Winners leaderboard."
- "Look up the monthly visit trend and domain registration date for `example.com`."
- "Read the one-page summary of the official Quiet Winners report for `example.com`."

Run a teardown with your own AI (Claude Code, Claude on the web and desktop, Cursor (now Grok Build), Codex):

- "Run a quick Quiet Winners teardown of `example.com` and give me the one-page conclusion."
- "Tear down `example.com` with Quiet Winners: how did it grow, what do users complain about, and where could I enter?"
- "Run a full Quiet Winners teardown of `example.com` with all six chapters and save it to My Teardowns."

Distill and manage growth playbooks (Claude Code, Claude on the web and desktop, Cursor (now Grok Build), Codex):

- "Distill this growth post into structured Quiet Winners playbooks, check any sites it mentions, and see if it fits my current project."
- "Extract reusable growth tactics from my teardown of `example.com` into my private playbook library."
- "Fork the official programmatic SEO playbook into my private playbooks and adapt the first test for my product."
- "Audit my private playbooks for stale entries, conflicts, or weak citations."

Request a hosted teardown:

- "Request a hosted full teardown of `example.com` from Quiet Winners and give me the confirmation link."

## Where it works

| Client | Query tools (leaderboard, reports, traffic) | Agent-driven teardowns |
|---|---|---|
| Claude Code | Yes | Yes |
| Claude (web and desktop) | Yes | Yes (single agent, no subagents) |
| Cursor (now Grok Build) | Yes | Yes |
| Codex | Yes | Yes |
| ChatGPT | Yes | No (query tools only) |

Running teardowns with your own AI requires a client that can install the Quiet Winners skills (including other Agent Skills clients listed in [install/README.md](install/README.md)). ChatGPT supports the query tools only.

## Credits

- Reading open leaderboard rows, checking balances, recording findings, inspecting site research, and saving to **My Teardowns** spend no credits. Looking up site traffic draws from a daily free allowance.
- Paid data queries, server-side judgments (`revenue` and `engine`), official teardown reports, and hosted teardowns spend credits.
- New accounts include signup credits to get started.

## Privacy

- Client plugins: no session hooks running scripts inside your coding session, no telemetry, and no reading of files outside your project.
- Server logs: call logs store only the tool name, duration, credits spent, and error code.
- Account data: reports in **My Teardowns** and private site research are visible only to your account and are deleted if you delete your account.

## Open-core boundary and roadmap

Quiet Winners follows an open-core model:

- Open source (this repository): the research question registry (`registry/registry.json`), MCP tool definitions and generated contract (`tools/`, `contract/`, `docs/tools.md`), skills, research methods, the core teardown engine (`@quietwinners/core`), the React report renderer (`@quietwinners/renderer`), and the local self-hosted MCP server, SQLite site research store, free public collectors, web viewer, and HTML exporter (`quietwinners`).
- Hosted service (closed source): hosted growth data, monthly leaderboard, official teardown reports, server-side revenue and growth-engine judgments, and the [quietwinners.com](https://quietwinners.com) web app.

Roadmap:

- Current (`v0.1`): open-source client skills, local self-hosted MCP server and viewer, plus the hosted Quiet Winners MCP service; private site research updates on demand across initial and follow-up teardowns.
- Planned (post-launch): ongoing site monitoring and change alerts.

## Packages on npm

This repository is organized as npm workspaces under `packages/`:

- `@quietwinners/contract`: JSON-only contract package carrying `registry/registry.json`, `contract/tools.json`, `contract/snapshots.json`, `contract/answers.schema.json`, and `contract/manifest.json` with zero runtime dependencies. Its version tracks the contract version.
- `@quietwinners/core`: Pure TypeScript teardown planner, state machine, validation rules, dual-generation MCP protocol handler, and unified tool handlers behind six pluggable ports.
- `@quietwinners/renderer`: Pure React report components, CSS stylesheets, local dashboard and site-research views, SSR rendering, and zero-network standalone HTML export.
- `quietwinners`: Local CLI and self-hosted MCP server (`stdio` and optional localhost Streamable HTTP), single-file SQLite site research store (`node:sqlite`), SSRF-safe live quote verifier, free public data collectors, and localhost report viewer.

Once published to npm, the contract package can be installed standalone:

```bash
npm install @quietwinners/contract
```

```js
import tools from '@quietwinners/contract/contract/tools.json' with { type: 'json' };
import registry from '@quietwinners/contract/registry/registry.json' with { type: 'json' };
```

Each contract file keeps its repository path inside `@quietwinners/contract`. The contract only grows: a minor release adds tools, parameters, codes, or questions, a patch release changes wording, and nothing is renamed or removed. The plugins, skills, and workspace runtime packages keep their own version numbers.

## License and trademark

This repository is licensed under the MIT License. See [LICENSE](LICENSE) for the full text.

- Commercial research and building products: you may use, modify, and distribute this repository under the MIT License, including for commercial research or to build and sell your own products.
- Scope: the MIT License applies only to this repository. The Quiet Winners website, leaderboard data, official reports, models, and brand are All Rights Reserved.
- Trademark: if you fork this repository, do not use the Quiet Winners name for your fork or service.
