#!/usr/bin/env node
/**
 * Static checks over the compiled extension and the site.
 *
 * Runs after `npm run build`, so every reference is validated against the
 * artifact that actually ships rather than the TypeScript sources.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(ROOT, "build");
const failures = [];

function walk(dir, predicate) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) results.push(...walk(full, predicate));
    else if (predicate(full)) results.push(full);
  }
  return results;
}

if (!existsSync(BUILD)) {
  console.error("✖ build/ is missing. Run `npm run build` before `npm run check`.");
  process.exit(1);
}

for (const file of walk(join(BUILD, "src"), (path) => path.endsWith(".js"))) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) failures.push(`${relative(ROOT, file)}: ${result.stderr.trim()}`);
}

for (const file of walk(BUILD, (path) => path.endsWith(".ts"))) {
  failures.push(`${relative(ROOT, file)}: TypeScript source leaked into the build`);
}

for (const file of walk(join(BUILD, "src"), (path) => path.endsWith(".js"))) {
  const source = readFileSync(file, "utf8");
  if (/\beval\s*\(/.test(source)) failures.push(`${relative(ROOT, file)}: uses eval()`);
  if (/new\s+Function\s*\(/.test(source)) failures.push(`${relative(ROOT, file)}: uses new Function()`);
  if (/^\s*import\s+[^;]*from\s+["'][^"']+["']\s*;?\s*$/m.test(source) && /\.ts["']/.test(source)) {
    failures.push(`${relative(ROOT, file)}: imports a TypeScript path at runtime`);
  }
}

const manifestPath = join(BUILD, "manifest.json");
if (!existsSync(manifestPath)) failures.push("build/manifest.json is missing");
else {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  if (manifest.manifest_version !== 3) failures.push("manifest: manifest_version must be 3");
  const chromeManifest = join(ROOT, "dist", "chrome", "manifest.json");
  if (existsSync(chromeManifest)) {
    const targetVersion = JSON.parse(readFileSync(chromeManifest, "utf8")).version;
    if (targetVersion !== pkg.version) failures.push(`manifest: dist version ${targetVersion} != package.json ${pkg.version}`);
  }
  for (const icon of Object.values(manifest.icons || {})) {
    if (!existsSync(join(BUILD, icon))) failures.push(`manifest: missing icon ${icon}`);
  }
  const pages = [
    manifest.action?.default_popup,
    manifest.options_ui?.page,
    manifest.background?.service_worker,
    manifest.background?.scripts?.[0],
  ].filter(Boolean);
  for (const page of pages) {
    if (!existsSync(join(BUILD, page))) failures.push(`manifest: missing ${page}`);
  }
  if (JSON.stringify(manifest).includes("../")) failures.push("manifest: paths must not escape the extension root");
}

for (const vendor of ["marked.min.js", "purify.min.js", "turndown.js", "turndown-plugin-gfm.js"]) {
  if (!existsSync(join(BUILD, "vendor", vendor))) failures.push(`vendor: missing ${vendor}`);
}

for (const html of walk(BUILD, (path) => path.endsWith(".html"))) {
  const source = readFileSync(html, "utf8");
  for (const match of source.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const ref = match[1];
    if (/^(https?:|data:|mailto:)/.test(ref)) continue;
    if (!existsSync(resolve(dirname(html), ref))) failures.push(`${relative(ROOT, html)}: broken reference ${ref}`);
  }
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(source)) failures.push(`${relative(ROOT, html)}: inline scripts are not allowed`);
}

const generatedSite = [join(ROOT, "site", "out"), join(ROOT, "site", ".next"), join(ROOT, "site", "node_modules")];
for (const site of walk(join(ROOT, "site"), (path) => path.endsWith(".html") && !generatedSite.some((dir) => path.startsWith(dir)))) {
  const source = readFileSync(site, "utf8");
  for (const match of source.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const ref = match[1];
    if (/^(https?:|data:|mailto:)/.test(ref)) continue;
    if (!existsSync(resolve(dirname(site), ref))) failures.push(`${relative(ROOT, site)}: broken reference ${ref}`);
  }
}

if (failures.length) {
  console.error(`✖ ${failures.length} check(s) failed`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("✓ compiled JavaScript, manifests, vendor files and HTML references are valid");
