# @quietwinners/contract

Machine-readable question registry, MCP tool definitions, closure snapshots, and answer JSON Schemas for the Quiet Winners MCP contract.

Its package version is the contract version, independent of the CLI and runtime release version.

## Exports

- `@quietwinners/contract/registry/registry.json`
- `@quietwinners/contract/contract/tools.json`
- `@quietwinners/contract/contract/snapshots.json`
- `@quietwinners/contract/contract/answers.schema.json`
- `@quietwinners/contract/contract/guides.json`
- `@quietwinners/contract/contract/manifest.json`

## Use

```bash
npm install @quietwinners/contract
```

```js
import tools from '@quietwinners/contract/contract/tools.json' with { type: 'json' };
import registry from '@quietwinners/contract/registry/registry.json' with { type: 'json' };
```

The contract only grows: a minor release adds tools, parameters, codes, or research items, a patch release changes wording, and nothing is renamed or removed.
