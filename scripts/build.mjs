#!/usrr/bin/env node
/**
 * Build browser-specific extension packages.
 *   node scripts/build.mjs          -> dist/{chrome,firefox,edge}
 *   node scripts/build.mjs --zip    -> dist/release/*.zip + SHA256SUMS.txt
 * No dependencies: files are copied, manifests are transformed, zips are made
 * with Python's stdlib (available on all CI runners).
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import zlib from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(ROOT, "extension");
const DIST = join(ROOT, "dist");
const RELEASE = join(DIST, "release");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

const targets = {
  chrome: (manifest) => manifest,
  edge: (manifest) => ({ ...manifest, name: manifest.name.replace("RepoSmith", "RepoSmith") }),
  firefox: (manifest) => {
    const { service_worker, ...background } = manifest.background || {};
    return {
      ...manifest,
      background: { scripts: ["src/background.js"] },
      browser_specific_settings: {
        gecko: { id: "reposmith@wokabis.github.io", strict_min_version: "115.0" },
      },
    };
  },
};

function pngSolid(size, [r, g, b]) {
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

function ensureIcons() {
  const dir = join(EXT, "assets", "icons");
  mkdirSync(dir, { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    const file = join(dir, `icon-${size}.png`);
    if (!existsSync(file)) writeFileSync(file, pngSolid(size, [240, 166, 60]));
  }
}

function copyExtension(target, transform) {
  const out = join(DIST, target);
  rmSync(out, { recursive: true, force: true });
  cpSync(EXT, out, { recursive: true });
  const base = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8"));
  writeFileSync(join(out, "manifest.json"), JSON.stringify(transform(base), null, 2) + "\n");
  return out;
}

function zipDirectory(source, destination) {
  execFileSync("python3", ["-c", `
import sys, zipfile, os
source, destination = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as archive:
    for root, dirs, files in os.walk(source):
        dirs[:] = [d for d in dirs if d != "__pycache__"]
        for name in files:
            full = os.path.join(root, name)
            archive.write(full, os.path.relpath(full, source))
`, source, destination], { stdio: "inherit" });
}

function main() {
  const zip = process.argv.includes("--zip");
  ensureIcons();
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  const built = [];
  for (const [name, transform] of Object.entries(targets)) {
    const out = copyExtension(name, transform);
    built.push({ name, out });
    console.log(`✓ built ${name} -> ${join("dist", name)}`);
  }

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
export { pngSolid, ensureIcons, targets };
