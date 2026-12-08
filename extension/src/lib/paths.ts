/**
 * Pure path, language and text utilities shared by the editor, the AI tools and
 * the tests. No browser APIs are used here, so the module runs unchanged in
 * Node, a worker or the extension pages.
 */

const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "tiff", "psd",
  "woff", "woff2", "ttf", "otf", "eot",
  "zip", "tar", "gz", "tgz", "bz2", "7z", "rar", "xz",
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  "mp3", "mp4", "webm", "ogg", "wav", "mov", "avi",
  "wasm", "class", "jar", "exe", "dll", "so", "dylib",
]);

const LANGUAGE_BY_EXTENSION: Readonly<Record<string, string>> = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
  ts: "typescript", mts: "typescript", cts: "typescript", tsx: "typescript",
  json: "json", jsonc: "json", webmanifest: "json", har: "json",
  html: "html", htm: "html", xhtml: "html",
  css: "css", scss: "css", less: "css",
  md: "markdown", markdown: "markdown", mdx: "markdown",
  yaml: "yaml", yml: "yaml",
  py: "python", pyi: "python",
  rb: "ruby", go: "go", rs: "rust", java: "java", kt: "kotlin",
  php: "php", swift: "swift", c: "c", h: "c", cc: "cpp", cpp: "cpp", hpp: "cpp",
  cs: "csharp", sh: "shell", bash: "shell", zsh: "shell",
  sql: "sql", xml: "xml", svg: "svg", toml: "toml", ini: "ini", cfg: "ini",
  csv: "table", tsv: "table",
  vue: "html", svelte: "html", astro: "html",
};

const SPECIAL_FILENAMES: Readonly<Record<string, string>> = {
  dockerfile: "dockerfile",
  makefile: "makefile",
  license: "text",
  changelog: "markdown",
  readme: "markdown",
  ".gitignore": "ini",
  ".gitattributes": "ini",
  ".editorconfig": "ini",
  ".nvmrc": "text",
  ".env": "ini",
};

/**
 * Normalise a repository-relative path. Returns "" when the path would escape
 * the repository root or is otherwise unusable.
 */
export function normalizePath(input: unknown): string {
  if (typeof input !== "string") return "";
  const value = input.replace(/\\/g, "/").trim();
  if (!value || value.includes("\0")) return "";

  const parts: string[] = [];
  for (const segment of value.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return "";
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  if (parts.length === 0) return "";
  const joined = parts.join("/");
  if (joined.length > 1024) return "";
  if (parts[0] === ".git") return "";
  return joined;
}

/** True when the path is safe to use with the GitHub contents/tree APIs. */
export function isSafeRepoPath(input: unknown): boolean {
  const normalized = normalizePath(input);
  return Boolean(normalized) && !normalized.split("/").some((part) => part === ".." || part === ".git");
}

export function joinPath(directory: string, name: string): string {
  return normalizePath(`${directory || ""}/${name || ""}`);
}

export function dirname(input: string): string {
  const path = normalizePath(input);
  if (!path) return "";
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

export function basename(input: string): string {
  const path = normalizePath(input);
  if (!path) return "";
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Lowercase extension including the dot, or "" for dotfiles and extension-less files. */
export function extname(input: string): string {
  const base = basename(input);
  const index = base.lastIndexOf(".");
  if (index <= 0) return "";
  return base.slice(index).toLowerCase();
}

export function detectLanguage(input: string): string {
  const base = basename(input).toLowerCase();
  const special = SPECIAL_FILENAMES[base];
  if (special) return special;
  const extension = extname(base).slice(1);
  return LANGUAGE_BY_EXTENSION[extension] ?? "text";
}

export function isBinaryPath(input: string): boolean {
  return BINARY_EXTENSIONS.has(extname(input).slice(1));
}

/** Heuristic used before decoding API payloads: NUL bytes or many control characters mean binary. */
export function looksBinary(text: unknown): boolean {
  if (typeof text !== "string" || text.length === 0) return false;
  if (text.includes("\0")) return true;
  const sample = text.slice(0, 4096);
  let control = 0;
  for (const char of sample) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 32 && char !== "\n" && char !== "\r" && char !== "\t") control += 1;
  }
  return sample.length > 0 && control / sample.length > 0.08;
}

export function isEditablePath(input: string): boolean {
  return isSafeRepoPath(input) && !isBinaryPath(input);
}

/** Every directory mentioned by a set of file paths, sorted with shallow folders first. */
export function listDirectories(paths: readonly string[]): string[] {
  const directories = new Set<string>();
  for (const raw of paths) {
    const path = normalizePath(raw);
    if (!path) continue;
    const segments = path.split("/");
    segments.pop();
    let current = "";
    for (const segment of segments) {
      current = current ? `${current}/${segment}` : segment;
      directories.add(current);
    }
  }
  return [...directories].sort(comparePaths);
}

/** Directories strictly below `root` ("" means the repository root). */
export function listDirectoriesUnder(paths: readonly string[], root = ""): string[] {
  const prefix = normalizePath(root);
  return listDirectories(paths).filter((directory) =>
    prefix ? directory.startsWith(`${prefix}/`) : Boolean(directory),
  );
}

/** Files directly inside a directory (not recursive). */
export function filesInDirectory(paths: readonly string[], directory = ""): string[] {
  const prefix = normalizePath(directory);
  const results: string[] = [];
  for (const raw of paths) {
    const path = normalizePath(raw);
    if (!path) continue;
    if (prefix ? dirname(path) === prefix : !path.includes("/")) results.push(path);
  }
  return results.sort(comparePaths);
}

/** Files inside a directory and all of its descendants. */
export function filesUnder(paths: readonly string[], directory = ""): string[] {
  const prefix = normalizePath(directory);
  return paths
    .map(normalizePath)
    .filter((path) => path && (!prefix || path.startsWith(`${prefix}/`)))
    .sort(comparePaths);
}

/** Fuzzy matching used by quick open and the cascading repository selectors. */
export function fuzzyScore(query: string, text: string): number {
  if (!query) return 1;
  const haystack = String(text || "").toLowerCase();
  const needle = String(query).toLowerCase().trim();
  if (!needle) return 1;
  if (!haystack) return 0;
  if (haystack === needle) return 120;
  if (haystack.startsWith(needle)) return 100;

  const lastSegment = haystack.slice(haystack.lastIndexOf("/") + 1);
  if (lastSegment.startsWith(needle)) return 90;
  if (haystack.includes(needle)) return 70;

  const wordStart = haystack.replace(/[-_./ ]/g, " ").split(" ").some((word) => word.startsWith(needle));
  if (wordStart) return 60;

  let index = 0;
  for (const char of needle) {
    index = haystack.indexOf(char, index);
    if (index === -1) return 0;
    index += 1;
  }
  return Math.max(5, 30 - Math.max(0, haystack.length - needle.length * 3));
}

export function comparePaths(a: string, b: string): number {
  const depth = (value: string): number => (value ? value.split("/").length : 0);
  const depthDelta = depth(a) - depth(b);
  if (depthDelta !== 0) return depthDelta;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

export function formatBytes(bytes: unknown): string {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB"];
  let size = value / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(size < 10 ? 1 : 0)} ${units[unit]}`;
}

export function truncateMiddle(value: unknown, maxLength = 48): string {
  const text = String(value ?? "");
  if (text.length <= maxLength) return text;
  const keep = Math.max(1, Math.floor((maxLength - 1) / 2));
  return `${text.slice(0, keep)}…${text.slice(-keep)}`;
}

export function parseJson(text: string, fallback: unknown = null): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return fallback;
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
