// The command that starts the local web viewer on the same data as a running stdio server.
import { resolve } from "node:path";

/**
 * This script run with the same node, QUIETWINNERS_HOME and --db, so the viewer opens the reports
 * this server saves. Without a script path it falls back to `quietwinners serve`.
 */
export function viewerCommandFor(input: {
  script?: string | null;
  /** The node binary running this server; a bare `node` may resolve to another version. */
  node?: string | null;
  home?: string | null;
  dbPath?: string | null;
}): string {
  const home = input.home?.trim();
  return [
    home ? `QUIETWINNERS_HOME=${shellQuote(home)}` : null,
    input.script ? `${shellQuote(input.node || "node")} ${shellQuote(resolve(input.script))}` : "quietwinners",
    "serve",
    input.dbPath ? `--db ${shellQuote(resolve(input.dbPath))}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" ");
}

/** A word as a POSIX shell reads it: plain when it is safe, single-quoted otherwise. */
export function shellQuote(word: string): string {
  return /^[A-Za-z0-9_./:@%+=,-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`;
}
