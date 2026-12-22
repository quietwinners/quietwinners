// Puts the styles into dist: viewer.css and workspace.css as they are, the report page's own files under
// dist/report for hosts that import all of them or one area, and dist/report.css, which bundles them
// with colors, fonts, and an element reset for pages that have nothing of their own.

import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pkgRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const stylesDir = join(pkgRoot, "src", "styles");
const reportDir = join(pkgRoot, "src", "report");
const distDir = join(pkgRoot, "dist");
const reportDist = join(distDir, "report");

mkdirSync(reportDist, { recursive: true });
for (const name of ["viewer.css", "workspace.css"]) copyFileSync(join(stylesDir, name), join(distDir, name));

const REPORT_IMPORT = /^@import "\.\/(styles\/[a-z-]+\.css)";$/gm;
const entry = readFileSync(join(reportDir, "report.css"), "utf8");
const files = [...entry.matchAll(REPORT_IMPORT)].map((match) => match[1]);
const unlisted = readdirSync(join(reportDir, "styles")).filter((name) => !files.includes(`styles/${name}`));
if (unlisted.length) throw new Error(`src/report/report.css does not import ${unlisted.join(", ")}`);

rmSync(join(reportDist, "styles"), { recursive: true, force: true });
cpSync(join(reportDir, "styles"), join(reportDist, "styles"), { recursive: true });
for (const name of ["report.css", "standalone.css"]) copyFileSync(join(reportDir, name), join(reportDist, name));

const bundle = ["standalone.css", ...files]
  .map((name) => readFileSync(join(reportDir, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").trim())
  .join("\n")
  .replace(/\n\s*\n+/g, "\n");
writeFileSync(join(distDir, "report.css"), `${bundle}\n`, "utf8");

console.log(`Copied ${files.length} report page styles and bundled them into dist/report.css (${bundle.length} bytes)`);
