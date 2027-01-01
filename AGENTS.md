# Working in this repository

- Write everything in English: code, comments, documentation and commit messages. The only exceptions are UI translation dictionaries under `packages/renderer/src/locales/` (`<locale>.ts`, and `<locale>-report.ts` for the report page) and `packages/web/src/locales/<locale>.ts`, plus translated `README.<locale>.md` files.
- Question ids in `registry/registry.json` are a public interface, additive-only starting from the first public release: add new ids instead of renaming or removing existing ones.
- Leave the contract version alone when you change the tools or the registry. It goes up once per release, as Versions in `CONTRIBUTING.md` describes.
- Unit and question ids use snake_case (`revenue_claims.points`). Capability, preset and view ids use hyphenated words (`who-built-it`).
- Run `npm run check` after every change. It must pass.
- Tool structure (names, parameters, results, annotations, codes) lives in `tools/*.json`. All tool wording lives in `tools/text/*.md`. A wording change edits only `tools/text/`; a structure change leaves existing wording alone and adds headings with `npm run scaffold-text`.
- `"listed_depth": 2` in a tool's file means that servers list its parameters with wording on the first two levels only, and check calls against all of it. `"listed_also"` names single parameters further down that keep a line. When an agent fills in such a tool wrongly, put the rule where it belongs, not into a longer description:

  | What went wrong | Where the rule goes |
  |---|---|
  | A program can tell right from wrong: a format, a missing field, two fields that contradict each other | A check on the server, and its error message |
  | It takes judgment: whether something counts as a case, how to word where a result comes from | The skill file the guide of the tool is built from (`tools/guides.json`) |
  | The name of a field misleads | The description of that parameter, still in one or two sentences |
- Keep the listed parameters of a tool under 5,000 bytes: above that, Codex shows its model no description of any of them. `npm run check` warns when a tool goes over, apart from the four in `OVER_LISTED_BYTES` that cannot get below it.
- `get_tool_guide` returns the guides in `contract/guides.json`, built from the files of the skills and the registry for agents that do not have them. Edit those files, not the guides, and keep each page under the limit the build checks: say a thing once, and move whole examples to a second page.
- After changing anything in `tools/` or `registry/`, run `npm run build` and commit the regenerated files in `contract/`, `docs/tools.md` and `evals/mocks/` with it. Do not edit generated files by hand.
- Tool names, parameter names, codes and enum values are a public interface, additive-only starting from the first public release: add new ones instead of renaming or removing existing ones.
- `plugin/` is the folder people install, all of it and nothing else: put what only this repository needs somewhere else.
- Each unit in the registry names its method file (`method`, relative to `plugin/skills/qw-website-teardown/`). Give every question of the unit a `## <question id>` section there.
- Start the `description` of a skill with "Use when …", avoid unquoted `: ` in YAML front matter, and keep the first line of the server instructions readable on its own: many agents show only the beginning of either.
- The seven `qw-*` advisor skills under `plugin/skills/` are generated from `skill-sources/advisor-skills.json`, `skill-sources/advisor-core.md`, and `skill-sources/advisor-references/` by `npm run build` (`scripts/build-skills.mjs`). Edit those source files instead of the generated advisor skill folders.
- Keep each `SKILL.md` under 5,000 tokens; move detail into `references/`. Link every reference file from `SKILL.md` itself, and open one that runs over 100 lines with a `## Contents` list of its sections.
- A subagent in `plugin/agents/` lists exactly the MCP tools its brief in `plugin/skills/qw-website-teardown/references/` allows. Change both together. The body of `plugin/agents/playbook-reviewer.md` is built from `plugin/skills/qw-save-playbook/references/reviewer-brief.md`: edit that brief and run `npm run build`.
- Install guides in `install/` are generated from `install/hosts.json`. Edit that file and run `npm run build`; do not edit the guides by hand.
- Each folder in `examples/` is a complete sample teardown: `draft.json` (what `save_teardown_report` receives, without the plan fields), `evidence.json` and, when figures cite findings, `findings.json`. `npm run check` validates them.
- Regenerate `docs/registry-report.md` with `npm run report` instead of editing it by hand.
- Write commit messages in English as `type(scope): summary`, in lowercase after the colon, such as `fix(local): read prices with a decimal comma`. Types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`. Wording in `plugin/` and `tools/` is part of the product, so a change to it is `feat` or `fix`, not `docs`. The scope is optional and names the area: `core`, `local`, `renderer`, `web`, `report`, `playbooks`, `skills`, `tools`, `registry`, `contract`, `install`, `plugin`, `evals`, `scripts`, `readme`, `deps`. The summary describes the change itself.
