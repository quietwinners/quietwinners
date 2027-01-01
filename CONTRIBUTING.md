# Contributing to Quiet Winners

Thanks for your interest in contributing to Quiet Winners.

## What we welcome

- **Research methods and skills**: Changes to the research methods, writing guidelines, and agent skills help every teardown. Sharper verification steps, real edge cases, and common pitfalls make the biggest difference.
- **Tool wording and documentation**: Clearer descriptions in `tools/text/` and fixes to documentation.
- **Validation scripts**: Bug fixes and tighter checks in `scripts/`.

## Before you open a pull request

- **Adding or changing research questions**: Open an issue first to discuss any new question, sub-item, or change to `registry/registry.json`. Question IDs, tool names, parameter names, codes, and enum values are a public interface.
- **Out of scope for the hosted service**: The hosted Quiet Winners API, leaderboard ranking, paid data pipelines, and server-side judgment models are not open source. Contributions to the local self-hosted packages under `packages/` are welcome.
- **License**: Contributions are submitted under the repository's [MIT License](LICENSE) (inbound = outbound).
- **Repository rules**: Write everything in English (except UI translation dictionaries under `packages/renderer/src/locales/<locale>.ts` and `packages/web/src/locales/<locale>.ts`, plus translated `README.<locale>.md` files), keep tool wording edits in `tools/text/` and structure edits in `tools/*.json`, regenerate derived files with `npm run build` or `npm run report` instead of editing them by hand, and make sure `npm run check` passes. See [AGENTS.md](AGENTS.md) for the full list of conventions.

## Working in this repository

### Layout

- `registry/registry.json`: the research questions, the units they are grouped into, the dependencies between them, and the capabilities and views built on top. It is the single source of truth for question ids.
- `tools/*.json`: the structure of each MCP tool: parameters, results, annotations and the errors it can return. A call takes no parameter it does not name, while the published schema of a result leaves room for other fields: a field added later must not fail a client that checks results against an older tool list. `tools/messages.json` lists the error, notice and next-step codes; `tools/shared.json` holds the schema pieces the tools share. `tools/index.json` lists the tools. The names under `unreleased` have a definition that `npm run check` validates, but they are not part of the contract: no server lists them, the generated files leave them out, and their parameters can still change. Moving a name to `tools` releases it.
- `tools/text/*.md`: all wording for the tools: titles, descriptions, parameter descriptions, server instructions and the messages for each code.
- `plugin/`: the plugin. Installing it copies this folder and nothing else of the repository, so what the plugin does not use stays out of it. `LICENSE` in it is a copy of the one at the root.
- `skill-sources/`: single source of truth for the seven generated `qw-*` advisor skills (`advisor-skills.json`, `advisor-core.md`, and `advisor-references/`). `scripts/build-skills.mjs` builds them into `plugin/skills/` so each skill stays standalone.
- `plugin/skills/qw-website-teardown/`: the skill an agent follows to research a site. `SKILL.md` covers the modes, the flow and how the work is split between the main agent and its subagents; `references/` holds the briefs for the research and writing subagents, the writing method, and one method file per unit (the unit's `method` in the registry names it).
- `plugin/skills/qw-rising-sites/`: browsing the leaderboard, traffic lookups, official reports, and the user's projects (`references/projects.md`).
- `plugin/skills/qw-save-playbook/`: the skill and rubric (`references/playbook-rubric.md`) for distilling, cross-verifying, forking, evolving, and auditing structured playbooks.
- `plugin/skills/qw-{idea-positioning,mvp-ai-products,acquire-users,pricing-conversion,analytics-experiments,ops-compliance,founder-advisor}/`: seven topic-routed advisor skills generated from `skill-sources/` that share one full-library playbook retrieval and product-fit method (`references/project-fit.md`, `references/plans.md`).
- `plugin/agents/`: the research and writing subagents for Claude Code. Each one's tools match the brief it follows.
- `plugin/commands/`: the Claude Code commands `qw-teardown`, `qw-site`, `qw-board` and `qw-playbook`.
- `plugin/.claude-plugin/`, `plugin/.cursor-plugin/` and `plugin/.mcp.json`: the plugin manifests, the icon and the MCP server address.
- `.claude-plugin/` and `.cursor-plugin/`: the repository is its own marketplace, and these point it to `plugin/`. `.cursor-plugin/plugin.json` is for people who clone the repository into Cursor's folder for local plugins, where Cursor reads the manifest at the root of the clone: it says what the one in `plugin/` says, plus where the skills, subagents and commands are.
- `.claude/CLAUDE.md`: points Claude Code to `AGENTS.md`.
- `evals/`: requests to try the plugin on with `claude plugin eval`, against a mocked server. See [evals/README.md](evals/README.md).
- `install/`: install guides generated from `install/hosts.json` by `npm run build`.
- `examples/` (none yet): complete sample teardowns, validated by `npm run check` once added.
- `contract/`: the contract other implementations build against, generated by `npm run build`: `tools.json` (the final tool definitions with the wording merged in), `snapshots.json` (for every mode, shortcut and view, each question it needs and at which level), `answers.schema.json` (a JSON Schema for the value of each question's answer) and `manifest.json` (the versions and the SHA-256 of each contract file).
- `packages/contract/`: the `@quietwinners/contract` JSON-only npm package synced from `registry/` and `contract/` by `scripts/sync-contract-pkg.mjs`.
- `packages/core/`: `@quietwinners/core`, the pure TypeScript planner, validators, MCP protocol layer, and unified tool handlers behind pluggable ports.
- `packages/renderer/`: `@quietwinners/renderer`, the React report page (`src/report/`), the workspace components, their styles, and the exporter that writes a report as one offline HTML file. Every place that shows a report uses this one page, so a change to it shows everywhere.
- `packages/local/`: `quietwinners`, the local CLI, SQLite site research store (`node:sqlite`), SSRF-safe page fetching, free public collectors, stdio MCP server, and loopback HTTP viewer.
- `scripts/sync-contract.mjs` and `scripts/sync_contract.py`: copy the contract into another project and check that copy against this repository or a tagged release (the second needs only Python's standard library).
- `scripts/check-registry.mjs`: validates the registry, works out everything each capability needs once its prerequisites are added, and checks which capabilities contain or overlap each other.
- `scripts/check-tools.mjs`: validates the tool structure and wording, and reports wording that is still missing.
- `scripts/check-tool-examples.mjs`: runs every example call in `tools/text/` through the schema of its tool and the rules the tool applies on top, so an agent copying one is not turned down.
- `scripts/build-skills.mjs`: builds the seven shared advisor skills in `plugin/skills/` from `skill-sources/`.
- `scripts/build-agents.mjs`: builds the body of `plugin/agents/playbook-reviewer.md` from the reviewer brief, which is the one to edit.
- `scripts/build-evals.mjs`: builds the tool list of the mocked server in `evals/` from the contract, and checks the mocks and the graders against it.
- `scripts/check-skills.mjs`: checks the skills, subagents, commands and manifests against the contract: tool names, links, the size of each `SKILL.md`, the contents of long reference files, the tools each subagent may use, and a method section for every question. It also checks that the plugin is whole in `plugin/`, with nothing else in there.
- `scripts/check-examples.mjs`: validates sample teardowns in `examples/` against the contract and the checks the server runs on a draft (skipped while `examples/` is empty).
- `scripts/check-english.mjs`: fails if any file outside the UI locale directories (`packages/renderer/src/locales/<locale>.ts` and `<locale>-report.ts`, `packages/web/src/locales/<locale>.ts`) and translated `README.<locale>.md` files contains non-English text.
- `scripts/check-package.mjs`: packs the npm package the way `npm publish` would, installs it into a temporary project, and checks that it carries the contract files (along with `package.json`, `README.md`, and `LICENSE`) and nothing else, each importable at its path in this repository.
- `docs/registry-report.md`: generated by `npm run report`.
- `docs/tools.md`: the tool reference, generated by `npm run build`.

### Commands

- `npm ci`: install workspace dependencies (`typescript`, `react`, `react-dom`, `react-markdown`, `remark-gfm`).
- `npm run check`: run all checks, including generated contract parity, package builds, and script + workspace tests.
- `npm run build`: regenerate `contract/`, `docs/tools.md`, `install/` guides and the tool list in `evals/`, sync `packages/contract`, and build all workspace packages.
- `npm run typecheck`: typecheck all TypeScript workspace packages.
- `npm run test`: run repository script tests and all workspace package tests.
- `npm run scaffold-text`: add headings for new tools, parameters or codes to `tools/text/` without touching existing wording.
- `npm run check-text`: list every piece of tool, skill and plugin wording that is still missing.
- `npm run report`: regenerate `docs/registry-report.md`.

Requires Node.js 22.13 or later. The tests are TypeScript files that Node.js runs directly, which needs 22.18 or later.

### Versions

The contract carries two versions, both recorded in `contract/manifest.json`: `interface_version` in `tools/index.json` for the tools and `version` in `registry/registry.json` for the registry. The two always carry the same number, which is also the contract tag, and starting from the first public release the contract is additive-only:

- The first release is 1.0.0. Version numbers in earlier commits were only used during development and never released.
- Add tools, parameters, codes, enum values and question ids; never rename or remove them once publicly released.
- Raise the version once per release, not with each change. Merging a change leaves the number alone, and until the release `npm run check` only notes that the contract has changed since the tag of its version. At the release, the largest change since the last tag decides what goes up: the patch version for wording alone, the minor version for an addition, the major version for a change that breaks existing callers. Raise both versions together, even when only the tools or only the registry changed, so each release has one number and one tag.
- Each contract release is tagged `contract-vX.Y.Z`, so another project can check its copy with `node <this repo>/scripts/sync-contract.mjs --check <dir> --tag contract-vX.Y.Z`.
- The npm package `@quietwinners/contract` (`packages/contract/package.json`) uses the contract version as its own, so its `version` changes with the other two; `npm run check` fails until it does. `@quietwinners/web` is the only workspace package that stays private: its build ships inside `quietwinners`. Before `npm publish` uploads `@quietwinners/contract`, `prepublishOnly` runs `scripts/check-package.mjs --release`, which requires the tag `contract-vX.Y.Z`, identical contract files to that tag, and no uncommitted changes to files going into the package.

The plugins and skills keep their own version (`0.1.0` and up), separate from the contract. Before a release, `claude plugin validate --strict .` (the marketplace) and `claude plugin validate --strict plugin` have to pass (they need Claude Code). Tag each plugin release `plugin-vX.Y.Z`. After that, any change in `plugin/` needs a higher version in the plugin manifests and in the `skill_version` of the teardown skill: installed plugins update only when the number changes, and `npm run check` fails until it does. Raise `min_skill_version` in `tools/index.json` only when older skills no longer work with the tools.
