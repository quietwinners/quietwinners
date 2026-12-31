#!/usr/bin/env node
// Builds the parts of the contract that come from the registry and the finished build:
// - contract/answers.schema.json: a JSON Schema (draft 2020-12) for the value of each question's
//   answer, from its answer shape and format in registry/registry.json; an implementation
//   validates a finding's `value` against `#/$defs/<question id>`;
// - contract/manifest.json: the contract versions and the SHA-256 of every contract file, so a
//   copy of the contract elsewhere can be checked against this repository.
// Run after scripts/build-tools.mjs and the registry snapshots (npm run build does all three).
// Usage: node scripts/build-schemas.mjs [--check]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const reg = JSON.parse(read('registry/registry.json'));
const index = JSON.parse(read('tools/index.json'));

// How a number is qualified, as in the report format: exact, about, at least, over, under, up to.
const QUALIFIER = { type: 'string', enum: ['exact', 'about', 'at_least', 'over', 'under', 'up_to'] };
// A date at the precision the source gives: a year, a month or a day.
const DATE = { type: 'string', pattern: '^[0-9]{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$' };
const FIELD = {
  text: { type: 'string', minLength: 1, maxLength: 300 },
  url: { type: 'string', pattern: '^https?://\\S+$', maxLength: 2048 },
  host: { type: 'string', minLength: 1, maxLength: 253 },
  date: { $ref: '#/$defs/date' },
  integer: { type: 'integer' },
  number: { type: 'number' },
  boolean: { type: 'boolean' },
};
const DEFAULT_TEXT_CHARS = 600;
const UNITS = ['number', 'people', 'visits_per_month', 'percent', 'multiple', 'days', 'months', 'years', 'currency_amount'];

function valueSchema(id, q) {
  const f = q.format ?? {};
  switch (q.answer) {
    case 'enum':
      return { enum: f.values };
    case 'text':
      return { type: 'string', minLength: 1, maxLength: f.max_chars ?? DEFAULT_TEXT_CHARS };
    case 'date':
      return { $ref: '#/$defs/date' };
    case 'duration':
      return {
        type: 'object',
        properties: {
          low: { type: 'number', minimum: 0 },
          high: { type: ['number', 'null'], minimum: 0 },
          unit: { type: 'string', enum: ['days', 'weeks', 'months', 'years'] },
          qualifier: { $ref: '#/$defs/qualifier' },
        },
        required: ['low', 'unit'],
        additionalProperties: false,
      };
    case 'number-range':
      return {
        type: 'object',
        properties: {
          low: { type: 'number' },
          high: { type: ['number', 'null'] },
          unit: f.unit ? { const: f.unit } : { type: 'string', enum: UNITS },
          qualifier: { $ref: '#/$defs/qualifier' },
          as_of: { $ref: '#/$defs/date' },
        },
        required: ['low', 'unit'],
        additionalProperties: false,
      };
    case 'money-range':
      return {
        type: 'object',
        properties: {
          low: { type: 'number', minimum: 0 },
          high: { type: ['number', 'null'], minimum: 0 },
          currency: { type: 'string', pattern: '^[A-Z]{3}$' },
          period: { type: 'string', enum: ['month', 'year', 'once'] },
          qualifier: { $ref: '#/$defs/qualifier' },
          as_of: { $ref: '#/$defs/date' },
        },
        required: ['low', 'currency', 'period'],
        additionalProperties: false,
      };
    case 'list': {
      const properties = {};
      for (const [field, type] of Object.entries(f.item ?? {})) {
        properties[field] = typeof type === 'string' ? FIELD[type] : { type: 'string', enum: type.enum };
      }
      const schema = {
        type: 'array',
        items: { type: 'object', properties, minProperties: 1, additionalProperties: false },
        maxItems: f.max_items ?? 50,
      };
      if (f.min_items) schema.minItems = f.min_items;
      return schema;
    }
    default:
      throw new Error(`question ${id}: no schema for answer shape ${q.answer}`);
  }
}

const answers = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Answer values by question',
  description: `The value of each question's answer, by question id. Registry version ${reg.version}.`,
  $defs: {
    qualifier: QUALIFIER,
    date: DATE,
    ...Object.fromEntries(Object.entries(reg.questions).map(([id, q]) => [id, valueSchema(id, q)])),
  },
};
const answersText = `${JSON.stringify(answers, null, 2)}\n`;

const CONTRACT_FILES = ['registry/registry.json', 'contract/tools.json', 'contract/snapshots.json', 'contract/answers.schema.json', 'contract/guides.json'];
const sha256 = (text) => `sha256:${createHash('sha256').update(text).digest('hex')}`;
const contentOf = (path) => (path === 'contract/answers.schema.json' ? answersText : existsSync(join(ROOT, path)) ? read(path) : null);
const missing = CONTRACT_FILES.filter((p) => contentOf(p) === null);
if (missing.length) {
  console.error(`Missing ${missing.join(', ')}: run npm run build.`);
  process.exit(1);
}
const manifest = {
  interface_version: index.interface_version,
  registry_version: reg.version,
  mcp_spec: index.mcp_spec,
  files: Object.fromEntries(CONTRACT_FILES.map((p) => [p, sha256(contentOf(p))])),
};
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;

const outputs = [
  ['contract/answers.schema.json', answersText],
  ['contract/manifest.json', manifestText],
];
if (CHECK) {
  const stale = outputs.filter(([path, body]) => !existsSync(join(ROOT, path)) || read(path) !== body);
  if (stale.length) {
    for (const [path] of stale) console.error(`${path} is out of date.`);
    console.error('Generated files are out of date: run npm run build.');
    process.exit(1);
  }
  console.log(`Contract schemas and manifest are up to date: ${Object.keys(reg.questions).length} answer schemas.`);
} else {
  for (const [path, body] of outputs) {
    writeFileSync(join(ROOT, path), body);
    console.log(`Wrote ${path}.`);
  }
}
