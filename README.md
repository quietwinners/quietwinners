# Quiet Winners

Quiet Winners connects your AI agent to growth data, structured research methods, and evidence checks so it can find fast-growing websites and break down how they grow, make money, and can be built.

[Website](https://quietwinners.com) | [Tool Reference](docs/tools.md) | [Contributing](CONTRIBUTING.md)

## Why

Ask a general-purpose AI to analyze a fast-growing website and it improvises. Without traffic history, search rankings, or ad libraries, it skips major angles and blends guesses with facts without showing where numbers came from.

Quiet Winners splits the job. For each site you tear down, Quiet Winners maintains private **Site Research** holding evidence and structured findings organized by research item, visible only to your account. Your AI client searches the web, reads pages, records findings, and writes a **report** in your language from that site research; Quiet Winners supplies the registry of research items, research methods, and hosted growth data over MCP. Quotes are kept word for word with a link to their page, data queries return traceable evidence IDs, and missing facts are recorded as `not_found` with the sources checked instead of filled in by guesswork.

When you come back later with deeper questions about the same site, a follow-up **teardown** updates its site research on demand: fresh findings are reused at no extra charge, and only what is missing or expired is researched again. (Leaderboard sites also include baseline official data refreshed monthly.)

## What you can do

### Query leaderboards, reports, and traffic

- Monthly leaderboard (`search_leaderboard`): browse websites taking off this month or look up one domain. Free accounts see the open rows shown on the free web page (up to 20 rows); filtering by category, growth engine, or market and browsing past issues require a paid membership.
- Official teardown reports (`get_teardown_report`, `buy_teardown_report`): read the one-page summary of an official Quiet Winners report, then unlock full chapters with cited evidence using credits after you approve.
- Site traffic and domain age (`lookup_site_traffic`): check any website's monthly visit history and domain registration date from your daily free lookup allowance, without starting a teardown.

### Tear down any website with your own AI

Run a structured teardown on any website using Quiet Winners data and methods in one of three modes:

- `full` (default): every research unit at deep coverage, six chapters, and a five-dimension scorecard.
- `find-a-direction`: deep research on user voices, acquisition channels, revenue claims, rivals, entry directions, and build effort, with the same five-dimension scorecard.
- `quick`: one-page conclusion only, with the core research items at quick depth.

For targeted questions, pass `focus` shortcuts (such as `how-much-it-makes`) without `mode` to research only those angles, store findings in private site research for reuse, answer directly in chat, and close the plan cleanly without saving a full report — or combine `focus` with `find-a-direction` or `full` (never `quick`). See [docs/tools.md](docs/tools.md) for every tool and parameter.

Before spending credits, your agent shows the quote and your balance and waits for approval. Once confirmed, work stays within the plan's credit cap. Evidence and findings stay in your private site research for that site (reused on future follow-up teardowns), and finished reports save to **My reports** on [quietwinners.com](https://quietwinners.com), visible only to your account.

### Find what to try next

Ask about your own product ("my trial converts at 2%", "how do I get my first 100 users?") and your agent goes through the founder playbooks with `quietwinners-advisor`: what others tried, on what product, and what came of it. It searches them or opens whole tags, compares short cards, reads the few that fit in full, and tells you which to try first, why, and how to test it small. It also looks once when you have it write something others have tested, such as a pricing page.

### Build and evolve growth playbooks

Turn external growth articles, social threads, completed teardowns, official Quiet Winners playbooks, and your own experiment results into structured, evidence-backed private playbooks using `quietwinners-playbook` (or `/qw-playbook`):

- **Browse and fork official playbooks** (`search_playbooks`, `get_playbook`, `update_my_playbook`): filter by area (`research`, `product`, `qa_infra`, `acquisition`, `conversion`, `retention`, `analytics`, `ops`), tag, budget, or team size, inspect cohort stats and real examples, attach personal `my_notes`, or fork official playbooks into your private library.
- **Distill articles, teardowns, and first-party notes** (`get_my_playbooks`, `save_my_playbook`, `verify_my_playbook`): save a quick note as an `idea`, or distill a source in full with quote-grounded evidence, which makes it `has_cases` or `proven`, automatic source verification of `proven` entries (using your AI's own quota), multi-tactic splitting, site cross-checking, separate personal `my_notes` (step notes, user-product examples, `first_test`, and own `runs`).
- **Evolve with first-party evidence and audit library health** (`update_my_playbook`, `get_my_playbooks`): record post-test outcomes (`REINFORCE`, `REFINE`, or `SUPERSEDE`), roll back up to five revisions, or run `get_my_playbooks` (`mode: "audit"`) to catch stale or outdated entries. Save private playbooks to your hosted Quiet Winners account (available on Free, Pro, and Max) or keep them locally in `QUIETWINNERS_PLAYBOOKS_DIR` at zero credit cost.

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

Then add the MCP server in your client's settings. Guides for OpenClaw, Hermes Agent, OpenCode, Gemini CLI, Kimi Code, VS Code, Antigravity, Manus, and other clients: [install/README.md](install/README.md).

### Self-hosted mode

Run the teardown, playbook, and project tools on your own machine with no Quiet Winners account: a local MCP server over stdio (or a localhost-only Streamable HTTP endpoint), a single-file SQLite site research store, free public sources (homepage metadata, `/llms.txt`, technology and payment-processor fingerprints, XML sitemap clusters, public RDAP, archive and certificate timelines, Hacker News mentions, and public App Store lookups), live verbatim quote verification, a localhost-only web viewer, and standalone offline HTML report export. Paid data comes from the API keys you add, and a Quiet Winners data key is one of them.

The self-hosted server offers 18 tools: teardowns (`plan_teardown`, `confirm_teardown_plan`, `query_data_source`, `record_findings`, `prepare_evidence_upload`, `run_site_judgment`, `get_site_research`, `save_teardown_report`, `get_task_result`), direct data (`query_site_data`), playbooks (`search_playbooks`, `get_playbook`, `get_my_playbooks`, `save_my_playbook`, `update_my_playbook`, `verify_my_playbook`), and projects (`get_my_projects`, `save_my_project`). Leaderboards, official reports, and account credits are only in the Quiet Winners cloud version.

Requires Node.js 22.13 or later (for built-in `node:sqlite`).

The CLI is on npm as `quietwinners`: `npx -y quietwinners` starts the MCP server over stdio, and `npx -y quietwinners serve` opens the local web viewer. The commands below take the same arguments either way. To run it from a checkout of this repository instead:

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

# See local storage and which data provider keys are set (never prints the keys)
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

Per-client steps for connecting to the self-hosted server are in each guide under [install/](install/README.md). Local data is stored in `~/.quietwinners/quietwinners.db` (configurable via `QUIETWINNERS_DB` or `--db`). If a local proxy maps public domains to reserved IP addresses (such as `198.18.0.0/15`), set `QUIETWINNERS_PUBLIC_DNS=1` or pass `--public-dns` so source verification resolves public hostnames over HTTPS (`1.1.1.1` / `8.8.8.8`) while keeping private-IP SSRF blocking active.

#### Data providers in self-hosted mode

Free public sources need no key. Paid data (traffic, search, ads, reviews, team, and similar) uses the keys you set as environment variables or in `~/.quietwinners/providers.json` (permissions `0600`):

| Provider | Environment variable | Docs | Verification status |
|---|---|---|---|
| Firecrawl | `FIRECRAWL_API_KEY` | [docs.firecrawl.dev](https://docs.firecrawl.dev/) | Free-tier verifiable |
| Tavily | `TAVILY_API_KEY` | [docs.tavily.com](https://docs.tavily.com/) | Free-tier verifiable |
| Similarweb | `SIMILARWEB_API_KEY` | [docs.similarweb.com](https://docs.similarweb.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| Ahrefs | `AHREFS_API_KEY` | [docs.ahrefs.com](https://docs.ahrefs.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| Semrush | `SEMRUSH_API_KEY` | [developer.semrush.com](https://developer.semrush.com/) | `experimental` (implemented against official docs, pending paid-plan live verification) |
| Quiet Winners data | `QUIETWINNERS_API_KEY` | [`query_site_data`](docs/tools.md#query_site_data) | Same data tool as the cloud version; spends Quiet Winners credits |

- When several keys cover the same research item, your own third-party keys answer first and the Quiet Winners data key last. Choose a provider for any item with `questionOverrides` in `providers.json`.
- A provider you configured that fails returns its error. Nothing switches to another provider, so nothing spends money with a provider you did not pick.
- Teardowns use the same routing for automatic and on-demand data. A research item no key covers is reported with the keys that would answer it, so your AI can research it itself or tell you which key to add.
- A Quiet Winners data key is a token you create on [quietwinners.com](https://quietwinners.com) that can only fetch data. It spends credits only through `query_site_data` with a `max_credits` you approved: teardown collection never spends them and reports the price of any answer that would.
- Revenue and growth-engine judgments are recorded as unjudged in self-hosted mode.
- Custom providers: register your own `DataSourceProvider` plugins programmatically on the local runtime.

See [packages/local/README.md](packages/local/README.md) for the `providers.json` format and every option.

### Manual MCP configuration (and web chat apps)

Point your MCP client at `https://mcp.quietwinners.com/mcp`. Clients connected without the skills installed (including ChatGPT, Perplexity, Grok, and Muse) support the query tools only.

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

Configuration syntax varies by client; see [install/README.md](install/README.md). For web chat connectors, see [install/chatgpt.md](install/chatgpt.md), [install/perplexity.md](install/perplexity.md), [install/grok.md](install/grok.md), and [install/muse.md](install/muse.md).

If too many requests from the same IP address fail authentication within a minute, the endpoint returns HTTP 429 with JSON-RPC error code `429` before any tool runs. Wait a minute, then reconnect. This limit is separate from tool-level error codes.

For full tool definitions, parameters, and error codes, see [docs/tools.md](docs/tools.md).

## Prompts to try

Once connected, ask in plain language.

Query the leaderboard, traffic, and official reports (Claude Code, Claude on the web and desktop, Cursor (now Grok Build), Codex, OpenClaw, Hermes Agent, Kimi Code, Manus, ChatGPT, Perplexity, Grok, Muse):

- "Which websites are taking off on Quiet Winners this month?"
- "Check if `example.com` is on the latest Quiet Winners leaderboard."
- "Look up the monthly visit trend and domain registration date for `example.com`."
- "Read the one-page summary of the official Quiet Winners report for `example.com`."

Run a teardown with your own AI (Claude Code, Claude on the web and desktop, Cursor (now Grok Build), Codex):

- "Run a quick Quiet Winners teardown of `example.com` and give me the one-page conclusion."
- "Tear down `example.com` with Quiet Winners: how did it grow, what do users complain about, and where could I enter?"
- "Run a full Quiet Winners teardown of `example.com` with all six chapters and save it to My reports."

Distill and manage growth playbooks (Claude Code, Claude on the web and desktop, Cursor (now Grok Build), Codex):

- "Distill this growth post into structured Quiet Winners playbooks, check any sites it mentions, and see if it fits my current project."
- "Extract reusable growth tactics from my teardown of `example.com` into my private playbook library."
- "Fork the official programmatic SEO playbook into my private playbooks and adapt its steps for a B2B workflow."
- "Audit my private playbooks for stale or outdated entries."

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

- Reading open leaderboard rows, checking balances, recording findings, inspecting site research, and saving to **My reports** spend no credits. Looking up site traffic draws from a daily free allowance.
- Paid data queries, server-side judgments (`revenue` and `engine`), and official teardown reports spend credits.
- New accounts include signup credits to get started.

## Privacy

- Client plugins: no session hooks running scripts inside your coding session, no telemetry, and no reading of files outside your project.
- Server logs: for each call, the tool, how long it took, how long the reply was, credits spent, error codes and which parameters they are about, the kind of client, and the account, plan, and token ids. They leave out site names, URLs, quotes, and report text.
- Account data: reports in **My reports** and private site research are visible only to your account and are deleted if you delete your account.

## Open-core boundary and roadmap

Quiet Winners follows an open-core model:

- Open source (this repository): the registry of research items (`registry/registry.json`), MCP tool definitions and generated contract (`tools/`, `contract/`, `docs/tools.md`), skills, research methods, the core teardown engine (`@quietwinners/core`), the React report renderer (`@quietwinners/renderer`), and the local self-hosted MCP server, SQLite site research store, free public collectors, web viewer, and HTML exporter (`quietwinners`).
- Hosted service (closed source): hosted growth data, monthly leaderboard, official teardown reports, server-side revenue and growth-engine judgments, site monitoring and change alerts (coming soon), operator lookups (coming soon), hosted teardowns (coming soon), and the [quietwinners.com](https://quietwinners.com) web app.

Roadmap:

- Current (`v0.1`): open-source client skills, the self-hosted MCP server and viewer, plus the hosted Quiet Winners MCP service; private site research updates on demand across initial and follow-up teardowns.
- Site monitoring and change alerts are coming soon to the cloud version.

## Packages on npm

This repository is organized as npm workspaces under `packages/`:

- `@quietwinners/contract`: JSON-only contract package carrying `registry/registry.json`, `contract/tools.json`, `contract/snapshots.json`, `contract/answers.schema.json`, and `contract/manifest.json` with zero runtime dependencies. Its version tracks the contract version.
- `@quietwinners/core`: Pure TypeScript teardown planner, state machine, validation rules, dual-generation MCP protocol handler, and unified tool handlers behind pluggable ports.
- `@quietwinners/renderer`: The React report page with its charts, citations, and styles, workspace components, figure finishing for saved teardowns, and export of a report as one offline HTML file.
- `quietwinners`: Local CLI and self-hosted MCP server (`stdio` and optional localhost Streamable HTTP), single-file SQLite site research store (`node:sqlite`), SSRF-safe page fetching, free public data collectors, and localhost report viewer.

The contract package can also be installed on its own:

```bash
npm install @quietwinners/contract
```

```js
import tools from '@quietwinners/contract/contract/tools.json' with { type: 'json' };
import registry from '@quietwinners/contract/registry/registry.json' with { type: 'json' };
```

Each contract file keeps its repository path inside `@quietwinners/contract`. The contract only grows: a minor release adds tools, parameters, codes, or research items, a patch release changes wording, and nothing is renamed or removed. The plugins, skills, and workspace runtime packages keep their own version numbers.

## License and trademark

This repository is licensed under the MIT License. See [LICENSE](LICENSE) for the full text.

- Commercial research and building products: you may use, modify, and distribute this repository under the MIT License, including for commercial research or to build and sell your own products.
- Scope: the MIT License applies only to this repository. The Quiet Winners website, leaderboard data, official reports, models, and brand are All Rights Reserved.
- Trademark: if you fork this repository, do not use the Quiet Winners name for your fork or service.
