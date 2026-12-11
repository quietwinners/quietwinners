// Copies the built @quietwinners/web SPA bundle into packages/local/web-dist for packaging.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const localDir = resolve(here, "..");
const webDistSrc = resolve(localDir, "..", "web", "dist");
const webDistDest = join(localDir, "web-dist");

if (!existsSync(join(webDistSrc, "index.html"))) {
  console.error(
    `Missing built web dashboard at ${webDistSrc}. Run \`npm --workspace=@quietwinners/web run build\` first.`,
  );
  process.exit(1);
}

rmSync(webDistDest, { recursive: true, force: true });
mkdirSync(webDistDest, { recursive: true });
cpSync(webDistSrc, webDistDest, { recursive: true });
console.log(`Copied web dashboard assets from ${webDistSrc} to ${webDistDest}.`);
