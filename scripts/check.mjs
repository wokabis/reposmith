#!/usr/bin/env node
/** Static checks: JS syntax, manifest JSON, vendor presence and HTML references. */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { ensureIcons } from "./build.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
ensureIcons();

function walk(dir, predicate) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) results.push(...walk(full, predicate));
    else if (predicate(full)) results.push(full);
  }
  return results;
}

for (const file of walk(join(ROOT, "extension"), (path) => path.endsWith(".js") && !path.includes("vendor"))) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) failures.push(`${relative(ROOT, file)}: ${result.stderr.trim()}`);
}

const manifestPath = join(ROOT, "extension", "manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (manifest.manifest_version !== 3) failures.push("manifest: manifest_version must be 3");
for (const icon of Object.values(manifest.icons || {})) {
  if (!existsSync(join(ROOT, "extension", icon))) failures.push(`manifest: missing icon ${icon}`);
}
for (const page of [manifest.action?.default_popup, manifest.options_ui?.page, manifest.background?.service_worker]) {
  if (page && !existsSync(join(ROOT, "extension", page))) failures.push(`manifest: missing ${page}`);
}
for (const vendor of ["marked.min.js", "purify.min.js", "turndown.js", "turndown-plugin-gfm.js"]) {
  if (!existsSync(join(ROOT, "extension", "vendor", vendor))) failures.push(`vendor: missing ${vendor}`);
}

for (const html of walk(join(ROOT, "extension"), (path) => path.endsWith(".html"))) {
  const source = readFileSync(html, "utf8");
  for (const match of source.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const ref = match[1];
    if (/^(https?:|data:|mailto:)/.test(ref)) continue;
    const target = resolve(dirname(html), ref);
    if (!existsSync(target)) failures.push(`${relative(ROOT, html)}: broken reference ${ref}`);
  }
  if (/<script(?![^>]*src=)[^>]*>/i.test(source)) failures.push(`${relative(ROOT, html)}: inline scripts are not allowed`);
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
console.log(`✓ syntax, manifests, vendor files and HTML references are valid`);
