<p align="center">
  <img src="docs/images/logo.svg" width="76" alt="">
</p>

<h1 align="center">Quiet Winners</h1>

<p align="center">
  <strong>Find rising sites and proven playbooks to grow with your AI.</strong><br>
  Open source skills and an MCP server. Use our cloud, or run it on your own machine.
</p>

<p align="center">
  <a href="https://quietwinners.com">Website</a> &nbsp;|&nbsp;
  <a href="install/README.md">Install guides</a> &nbsp;|&nbsp;
  <a href="docs/tools.md">Tool reference</a> &nbsp;|&nbsp;
  <a href="packages/local/README.md">Self-hosting</a>
</p>

<p align="center">
  <a href="https://glama.ai/mcp/servers/quietwinners/quietwinners">
    <img src="https://glama.ai/mcp/servers/quietwinners/quietwinners/badges/score.svg" alt="Quiet Winners MCP server on Glama">
  </a>
</p>

<p align="center">
  <a href="https://quietwinners.com">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/demo-overview-still.webp">
      <img src="https://raw.githubusercontent.com/quietwinners/quietwinners/media/demo-overview.webp" alt="Demo: from one chat, find fast-growing game sites, tear one down, turn a report into playbooks, and use them to improve a paywall">
    </picture>
  </a>
</p>

## Install

Paste this into Claude Code, Codex, Cursor (now Grok Build), or any other agent:

```text
Set up Quiet Winners MCP: https://quietwinners.com/mcp/install.md
```

It picks the right setup for your app and prompts you to sign in with a free account, which includes 10 full playbooks of your choice and sign-up credits to try an official report or teardown. To install by hand, follow the [guide for your app](install/README.md).

## What you can do

### Find what's taking off

Spot real demand before you build. Every month we rank thousands of fast-growing sites and show what each one does, how much traffic it gained, and what drives it.

> **Ask:** Which game sites are growing fastest right now?

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/demo-leaderboard-still.webp">
    <img src="https://raw.githubusercontent.com/quietwinners/quietwinners/media/demo-leaderboard.webp" alt="Demo: the agent answers with three fast-growing game sites and their traffic gains, then opens the full monthly leaderboard">
  </picture>
</p>

### See how any site grows and earns

Your agent researches the site and writes a report on where its users come from, how it makes money, and what it would take to build. Sources are numbered, and estimates are marked.

> **Ask:** Tear down `boreen.ie`. How does it grow and make money?

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/demo-teardown-still.webp">
    <img src="https://raw.githubusercontent.com/quietwinners/quietwinners/media/demo-teardown.webp" alt="Demo: the agent researches boreen.ie chapter by chapter, then opens the finished report">
  </picture>
</p>

### Distill links into playbooks

Share any article, post, or podcast. Your agent pulls out the tactics worth reusing, with who tried them and what came of it, and saves them as playbooks of your own.

> **Ask:** Extract proven playbooks from `https://www.revenuecat.com/state-of-subscription-apps` and save them.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/demo-distill-still.webp">
    <img src="https://raw.githubusercontent.com/quietwinners/quietwinners/media/demo-distill.webp" alt="Demo: the agent reads an industry report, extracts three playbooks with their results, and saves them to the playbook library">
  </picture>
</p>

### Let your AI run the playbook

Skip the guesswork with 4,000+ ready-to-use playbooks: who tried it, on what product, and what came of it. Your agent picks the ones that fit your product, tells you what to test first, and can make the change for you.

> **Ask:** I want more people to start a trial. What should I change?

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/demo-apply-still.webp">
    <img src="https://raw.githubusercontent.com/quietwinners/quietwinners/media/demo-apply.webp" alt="Demo: the agent picks two playbooks for a paywall, applies them, and shows the updated page">
  </picture>
</p>

Teardowns and saved playbooks work best in an agent that can load skills, such as Claude Code, Codex, or Cursor (now Grok Build).

## Cloud or self-hosted

| | Cloud | Self-hosted |
| --- | :---: | :---: |
| In-depth teardowns of any site, run by your own AI | ✅ Uses credits | ✅ No credits |
| Revenue and growth engine estimates | ✅ Uses credits | Cloud only |
| A private playbook library that learns from your own results | ✅ | ✅ Markdown files you own |
| Monthly leaderboard and official reports | ✅ | Cloud only |
| 4,000+ ready-to-use playbooks | ✅ 10 free full reads + samples; all on Pro & Max | Cloud only |
| Research methods and 10 `qw-*` skills | ✅ | ✅ 3 self-hosted skills, editable |
| Project memory for your AI | ✅ | ✅ |
| Traffic and search data | Built in, paid with credits | One key from us, or your own |
| Reports | Online, in My reports | Local viewer and offline HTML |
| Cost | Free account (10 full playbooks + sign-up credits); Pro & Max for full access | Free, MIT licensed |
| Setup | Paste one line, then sign in | Node.js or Docker |
| Your data | In your private account | On your own machine |
| Updates | Automatic | Pull new versions yourself |

Start with a free account to browse open leaderboard sites, check site traffic, read 10 full playbooks of your choice, save unlimited private playbooks, and use sign-up credits on an official report or a teardown. On the cloud, your agent shows the credit cost and waits for your OK before spending credits. See [pricing](https://quietwinners.com/pricing) for current plans.

### Run it yourself

The research methods, skills, report page, and local server are all in this repository under the MIT license. With Node.js 22.20 or later:

```bash
# Add the self-hosted skills to the agents you use
npx skills add quietwinners/quietwinners --skill qw-web-teardown qw-save-playbook qw-playbooks

# Read your reports at http://127.0.0.1:3478
npx -y quietwinners serve
```

Then add `npx -y quietwinners` to your agent as a local MCP server. The [self-hosting guide](packages/local/README.md) covers that step and Docker.

### Add data keys

Free public sources work out of the box. Add a key to get more. One Quiet Winners key covers the most, and your agent asks before it spends any credits.

| Key | What it adds |
| --- | --- |
| [Quiet Winners](https://quietwinners.com/api-tokens) | Traffic, search, ads, social, and more, paid with credits |
| [Similarweb](https://docs.similarweb.com/) | Visits, traffic channels, countries, and rivals |
| [Ahrefs](https://docs.ahrefs.com/) | Backlinks and search rankings |
| [Semrush](https://developer.semrush.com/) | Search rankings and keyword volume |
| [Firecrawl](https://docs.firecrawl.dev/) | Pricing and product pages that need a browser to load |
| [Tavily](https://docs.tavily.com/) | Mentions, reviews, and similar sites from web search |

Set keys on the Settings page of the report viewer or as environment variables. For Quiet Winners, create a Data-only token and use it as the key. Similarweb, Ahrefs, and Semrush support is experimental. See [how keys are used](packages/local/README.md#data-provider-routing).

## Privacy

The plugin has no telemetry and runs no hooks. On the cloud, your reports and site research are visible only to your account. Self-hosted, they are stored on your machine. See [what the server logs](SECURITY.md#data-and-privacy).

## Contributing

Better research methods, clearer skills, and fixes to the self-hosted server are all welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) for everything in this repository. It does not cover the Quiet Winners name, website, leaderboard data, or official reports, so please give a fork its own name.
