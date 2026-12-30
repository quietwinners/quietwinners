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
  <a href="https://quietwinners.com"><img src="docs/images/overview.webp" alt="Quiet Winners connects your projects, founder playbooks, and teardown reports to Claude Code, ChatGPT, Codex, Cursor (now Grok Build), OpenClaw, Hermes Agent, and any other MCP agent"></a>
</p>

## Install

Paste this into Claude Code, Codex, Cursor (now Grok Build), or any other agent:

```text
Set up Quiet Winners MCP: https://quietwinners.com/mcp/install.md
```

It picks the right setup for your app and tells you when to sign in with a free account. To install by hand, follow the [guide for your app](install/README.md).

## What you can ask

| Ask your agent | What you get |
| --- | --- |
| Which sites grew the most this month? | The monthly leaderboard, with each site's traffic, category, and growth engine |
| Tear down `example.com`. How did it grow, and what does it earn? | A report in your language, researched and written by your agent |
| My trial converts at 2%. What should I try next? | Tactics other founders tried, picked to fit your product, and which one to test first |
| Save the tactics in this post: `<link>` | Your own playbooks, with steps and evidence checked against the post |

Teardowns and saved playbooks need an agent that can load skills, such as Claude Code, Codex, or Cursor (now Grok Build).

<p align="center">
  <img src="docs/images/report.webp" alt="First screen of a teardown report: revenue, monthly visits, team size, growth engine, and biggest dependency, with numbered sources and marks for estimates">
</p>

<p align="center"><sub>The first screen of the fermi.gg teardown. Numbers in circles are sources, and estimates are marked.</sub></p>

## Cloud or self-hosted

| | Cloud | Self-hosted |
| --- | --- | --- |
| Teardowns with your own AI | Yes | Yes |
| Your own playbooks | Yes | Yes, as files on your machine |
| Leaderboard and official reports | Yes | No |
| Founder playbook library | Yes | No |
| Traffic, search, and ad data | Credits | Your own API keys |
| Revenue and growth engine estimates | Credits | No |
| Account | Free to start, paid plans for more | Not needed |

On the cloud, your agent shows the price and waits for your OK before it spends credits on a teardown.

### Run it yourself

With Node.js 22.20 or later:

```bash
# Add the skills to the agents you use
npx skills add quietwinners/quietwinners

# Read your reports at http://127.0.0.1:3478
npx -y quietwinners serve
```

Then add `npx -y quietwinners` to your agent as a local MCP server. The [self-hosting guide](packages/local/README.md) covers that step, API keys, and Docker.

## Privacy

The plugin has no telemetry and runs no hooks. On the cloud, your reports and site research are visible only to your account. Self-hosted, they are stored on your machine. See [what the server logs](SECURITY.md#data-and-privacy).

## Contributing

Better research methods, clearer skills, and fixes to the self-hosted server are all welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) for everything in this repository. It does not cover the Quiet Winners name, website, leaderboard data, or official reports, so please give a fork its own name.
