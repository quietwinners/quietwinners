import { defaultRegistry, readRegistry } from "../dist/index.js";

/**
 * The registry with a scope offered that is switched off in it, so that what this scope plans stays
 * tested and it can be switched on again.
 */
export function registryOffering(id) {
  const { raw } = defaultRegistry();
  const { status, ...preset } = raw.presets[id];
  if (status !== "planned") throw new Error(`${id} is offered already: use the registry as it is`);
  return readRegistry({ ...raw, presets: { ...raw.presets, [id]: preset } });
}
