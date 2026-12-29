// A small JSON Schema validator for the keywords this repository's contract uses: type, enum,
// const, pattern, minLength, maxLength, minimum, maximum, minItems, maxItems, uniqueItems, items,
// properties, required, additionalProperties, minProperties, maxProperties, anyOf, oneOf, allOf and
// local $ref ("#/$defs/name"). Other keywords (format, default, description) are not checked.
// validate(schema, value, root) returns a list of "path: problem" strings; empty means valid.

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const matchesType = (t, v) => (t === 'integer' ? Number.isInteger(v) : t === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeOf(v) === t);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function validate(schema, value, root = schema, path = '$') {
  if (schema === true || schema === undefined) return [];
  if (schema === false) return [`${path}: not allowed`];
  if (schema.$ref) {
    const m = /^#\/\$defs\/(.+)$/.exec(schema.$ref);
    const target = m && root.$defs?.[m[1]];
    if (!target) return [`${path}: unknown reference ${schema.$ref}`];
    const { $ref, ...rest } = schema;
    return [...validate(target, value, root, path), ...validate(rest, value, root, path)];
  }
  const out = [];
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(t, value))) return [`${path}: expected ${types.join(' or ')}, got ${typeOf(value)}`];
  }
  if (schema.enum && !schema.enum.some((e) => same(e, value))) out.push(`${path}: must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`);
  if ('const' in schema && !same(schema.const, value)) out.push(`${path}: must be ${JSON.stringify(schema.const)}`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && [...value].length < schema.minLength) out.push(`${path}: shorter than ${plural(schema.minLength, 'character')}`);
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) out.push(`${path}: longer than ${plural(schema.maxLength, 'character')}`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(value)) out.push(`${path}: does not match ${schema.pattern}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${path}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${path}: above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${path}: fewer than ${plural(schema.minItems, 'item')}`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${path}: more than ${plural(schema.maxItems, 'item')}`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) out.push(`${path}: items must be unique`);
    if (schema.items) value.forEach((v, i) => out.push(...validate(schema.items, v, root, `${path}[${i}]`)));
  }
  if (typeOf(value) === 'object') {
    const keys = Object.keys(value);
    if (schema.minProperties !== undefined && keys.length < schema.minProperties) out.push(`${path}: needs at least ${schema.minProperties} field(s)`);
    if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) out.push(`${path}: allows at most ${schema.maxProperties} field(s)`);
    for (const k of schema.required ?? []) if (!(k in value)) out.push(`${path}: missing "${k}"`);
    const props = schema.properties ?? {};
    for (const k of keys) {
      if (k in props) out.push(...validate(props[k], value[k], root, `${path}.${k}`));
      else if (schema.additionalProperties === false) out.push(`${path}: unknown field "${k}"`);
      else if (typeof schema.additionalProperties === 'object') out.push(...validate(schema.additionalProperties, value[k], root, `${path}.${k}`));
    }
  }
  for (const part of schema.allOf ?? []) out.push(...validate(part, value, root, path));
  if (schema.anyOf && !schema.anyOf.some((s) => !validate(s, value, root, path).length)) out.push(`${path}: matches none of the allowed shapes`);
  if (schema.oneOf && schema.oneOf.filter((s) => !validate(s, value, root, path).length).length !== 1) out.push(`${path}: must match exactly one of the allowed shapes`);
  return out;
}

// The schema of a reply without room for a field it does not name. The published one leaves that room, so
// that a field added later passes a client with an older tool list; a check of what we send ourselves has
// to catch a field the contract leaves out. An object that says itself what else it takes stays as it is,
// and a shape under oneOf or anyOf also takes the fields of the object it belongs to.
export function closedSchema(schema, around = {}) {
  if (!schema || typeof schema !== 'object') return schema;
  const fields = schema.properties && Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, closedSchema(v)]));
  const shapes = ['oneOf', 'anyOf'].filter((k) => schema[k]);
  const taken = { ...around, ...Object.fromEntries(Object.keys(fields ?? {}).map((k) => [k, true])) };
  return {
    ...schema,
    ...(fields ? { properties: { ...around, ...fields } } : {}),
    ...(schema.items ? { items: closedSchema(schema.items) } : {}),
    ...Object.fromEntries(shapes.map((k) => [k, schema[k].map((shape) => closedSchema(shape, taken))])),
    ...(fields && !shapes.length && schema.additionalProperties === undefined ? { additionalProperties: false } : {}),
  };
}
