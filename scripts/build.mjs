#!/usr/bin/env node
/**
 * Build the extension.
 *
 * TypeScript sources compile to plain ES modules with `tsc` — there is no
 * bundler and no runtime dependency. Static files (manifest, HTML, CSS, icons,
 * vendored libraries) are copied alongside the compiled output so `build/` is
 * a complete, loadable extension.
 *
 *   node scripts/build.mjs                   -> build/ + dist/{chrome,edge,firefox}
 *   node scripts/build.mjs --extension-only  -> build/ only (used by tests)
 *   node scripts/build.mjs --zip             -> also dist/release/*.zip + SHA256SUMS.txt
 */
import {
  cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import zlib from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(ROOT, "extension");
const BUILD = join(ROOT, "build");
const DIST = join(ROOT, "dist");
const RELEASE = join(DIST, "release");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

const SKIP_EXTENSIONS = new Set([".ts", ".tsbuildinfo"]);
const SKIP_NAMES = new Set(["tsconfig.json", ".DS_Store"]);

export const targets = {
  chrome: (manifest) => manifest,
  edge: (manifest) => ({ ...manifest, short_name: "RepoSmith" }),
  firefox: (manifest) => {
    const background = manifest.background?.service_worker
      ? { scripts: [manifest.background.service_worker] }
      : manifest.background;
    return {
      ...manifest,
      background,
      browser_specific_settings: {
        gecko: { id: "reposmith@wokabis.github.io", strict_min_version: "115.0" },
      },
    };
  },
};

export function pngSolid(size, [r, g, b]) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const offset = row + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = 255;
    }
  }
  const crcTable = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc32 = (buffer) => {
    let crc = -1;
    for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ -1) >>> 0;
  };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const typeBuffer = Buffer.from(type, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
    return Buffer.concat([length, typeBuffer, data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Create placeholder icons only when a real icon is missing. */
export function ensureIcons() {
  const dir = join(EXT, "assets", "icons");
  mkdirSync(dir, { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    const file = join(dir, `icon-${size}.png`);
    if (!existsSync(file)) writeFileSync(file, pngSolid(size, [240, 166, 60]));
  }
}

function compileTypeScript() {
  const tsc = join(ROOT, "node_modules", "typescript", "bin", "tsc");
  if (!existsSync(tsc)) throw new Error("TypeScript is not installed. Run `npm install` first.");
  execFileSync(process.execPath, [tsc, "-p", join(ROOT, "tsconfig.build.json")], { stdio: "inherit" });
}

/** Copy every non-TypeScript file so build/ is a complete extension. */
function copyStatic(from = EXT, to = BUILD) {
  for (const name of readdirSync(from)) {
    if (SKIP_NAMES.has(name) || SKIP_EXTENSIONS.has(name.slice(name.lastIndexOf(".")))) continue;
    const source = join(from, name);
    const destination = join(to, name);
    if (statSync(source).isDirectory()) {
      mkdirSync(destination, { recursive: true });
      copyStatic(source, destination);
    } else {
      mkdirSync(dirname(destination), { recursive: true });
      cpSync(source, destination);
    }
  }
}

export function buildExtension() {
  ensureIcons();
  rmSync(BUILD, { recursive: true, force: true });
  mkdirSync(BUILD, { recursive: true });
  compileTypeScript();
  copyStatic();
  return BUILD;
}

function emitManifest(target, destination) {
  const base = JSON.parse(readFileSync(join(BUILD, "manifest.json"), "utf8"));
  const manifest = targets[target]({ ...base, version: pkg.version });
  writeFileSync(join(destination, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

function copyTarget(target) {
  const out = join(DIST, target);
  rmSync(out, { recursive: true, force: true });
  cpSync(BUILD, out, { recursive: true });
  emitManifest(target, out);
  return out;
}

function zipDirectory(source, destination) {
  execFileSync("python3", ["-c", `
import os, sys, zipfile
source, destination = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as archive:
    for root, dirs, files in os.walk(source):
        dirs[:] = sorted(d for d in dirs if d != "__pycache__")
        for name in sorted(files):
            full = os.path.join(root, name)
            archive.write(full, os.path.relpath(full, source))
`, source, destination], { stdio: "inherit" });
}

function main() {
  const extensionOnly = process.argv.includes("--extension-only");
  const zip = process.argv.includes("--zip");

  buildExtension();
  console.log(`✓ compiled TypeScript and staged ${relative(ROOT, BUILD)}/`);
  if (extensionOnly) return;

  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  const built = Object.keys(targets).map((name) => ({ name, out: copyTarget(name) }));
  for (const { name } of built) console.log(`✓ built ${name} -> dist/${name}`);

  if (!zip) return;
  mkdirSync(RELEASE, { recursive: true });
  const checksums = [];
  for (const { name, out } of built) {
    const file = join(RELEASE, `reposmith-${name}-mv3-v${pkg.version}.zip`);
    zipDirectory(out, file);
    const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
    checksums.push(`${hash}  ${file.split("/").pop()}`);
    console.log(`✓ packaged ${file.split("/").pop()}`);
  }
  writeFileSync(join(RELEASE, "SHA256SUMS.txt"), `${checksums.join("\n")}\n`);
  console.log(`✓ wrote ${checksums.length} checksums`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
