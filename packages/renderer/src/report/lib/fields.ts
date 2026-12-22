// Reads stored values whose shape is not known in advance.

export type Fields = Record<string, unknown>;

/** The value as an object with fields, or null for anything else. */
export function fieldsOf(value: unknown): Fields | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : null;
}

/** The value as a list; anything else is an empty one. */
export function listOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}
