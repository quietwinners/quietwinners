# Working in this repository

- Write everything in English: code, comments, documentation and commit messages.
- Question ids in `registry/registry.json` are a public interface. They may still change before the first release (v0.1.0). After that, add new ids instead of renaming or removing existing ones, and bump the registry version.
- Unit and question ids use snake_case (`revenue_claims.points`). Capability, preset and view ids use hyphenated words (`who-built-it`).
- Run `npm run check` after every change to the registry. It must pass.
- Regenerate `docs/registry-report.md` with `npm run report` instead of editing it by hand.
- Write commit messages as a short English summary of the change itself.
