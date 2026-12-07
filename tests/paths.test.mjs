import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizePath, isSafeRepoPath, joinPath, dirname, basename, extname,
  detectLanguage, isBinaryPath, looksBinary, listDirectories, listDirectoriesUnder,
  filesInDirectory, filesUnder, fuzzyScore, formatBytes, comparePaths, clamp,
} from "../extension/src/lib/paths.js";

test("normalizePath cleans separators, dots and duplicate slashes", () => {
  assert.equal(normalizePath("./src//lib/./github.js"), "src/lib/github.js");
  assert.equal(normalizePath("a\\b\\c.txt"), "a/b/c.txt");
  assert.equal(normalizePath("  README.md  "), "README.md");
});

test("normalizePath rejects paths that escape the repository root", () => {
  assert.equal(normalizePath("../secrets.txt"), "");
  assert.equal(normalizePath("a/../../b.txt"), "");
  assert.equal(normalizePath(""), "");
  assert.equal(normalizePath("/"), "");
  assert.equal(normalizePath("a\0b"), "");
  assert.equal(normalizePath(".git/config"), "");
  assert.equal(isSafeRepoPath(".git/config"), false);
  assert.equal(isSafeRepoPath("src/app.js"), true);
});

test("path helpers", () => {
  assert.equal(joinPath("src", "app.js"), "src/app.js");
  assert.equal(joinPath("", "app.js"), "app.js");
  assert.equal(dirname("src/lib/a.js"), "src/lib");
  assert.equal(dirname("a.js"), "");
  assert.equal(basename("src/lib/a.js"), "a.js");
  assert.equal(extname("src/app.test.ts"), ".ts");
  assert.equal(extname(".gitignore"), "");
  assert.equal(extname("Dockerfile"), "");
});

test("language detection covers common web files", () => {
  assert.equal(detectLanguage("app.js"), "javascript");
  assert.equal(detectLanguage("app.tsx"), "typescript");
  assert.equal(detectLanguage("package.json"), "json");
  assert.equal(detectLanguage("index.html"), "html");
  assert.equal(detectLanguage("style.css"), "css");
  assert.equal(detectLanguage("README.md"), "markdown");
  assert.equal(detectLanguage("ci.yml"), "yaml");
  assert.equal(detectLanguage("app.py"), "python");
  assert.equal(detectLanguage("Dockerfile"), "dockerfile");
  assert.equal(detectLanguage("notes.txt"), "text");
  assert.equal(detectLanguage("logo.svg"), "svg");
});

test("binary detection", () => {
  assert.equal(isBinaryPath("logo.png"), true);
  assert.equal(isBinaryPath("font.woff2"), true);
  assert.equal(isBinaryPath("app.js"), false);
  assert.equal(looksBinary("hello\nworld"), false);
  assert.equal(looksBinary("abc\0def"), true);
  assert.equal(looksBinary("\u0001\u0002\u0003\u0004\u0005"), true);
});

test("directory and file listings", () => {
  const paths = ["README.md", "src/app.js", "src/lib/a.js", "src/lib/b.js", "docs/guide.md", "docs/images/logo.png"];
  assert.deepEqual(listDirectories(paths), ["docs", "src", "docs/images", "src/lib"]);
  assert.deepEqual(listDirectoriesUnder(paths, "src"), ["src/lib"]);
  assert.deepEqual(listDirectoriesUnder(paths), ["docs", "src", "docs/images", "src/lib"]);
  assert.deepEqual(filesInDirectory(paths, ""), ["README.md"]);
  assert.deepEqual(filesInDirectory(paths, "src/lib"), ["src/lib/a.js", "src/lib/b.js"]);
  assert.deepEqual(filesUnder(paths, "docs"), ["docs/guide.md", "docs/images/logo.png"]);
});

test("fuzzy scoring prefers prefixes and exact matches", () => {
  assert.ok(fuzzyScore("app", "app.js") > fuzzyScore("app", "happy.js"));
  assert.ok(fuzzyScore("readme", "README.md") > 0);
  assert.equal(fuzzyScore("zzz", "README.md"), 0);
  assert.equal(fuzzyScore("", "anything"), 1);
  assert.ok(fuzzyScore("slg", "src/lib/github.js") > 0);
});

test("misc formatting helpers", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatBytes(-1), "—");
  assert.equal(clamp(12, 0, 10), 10);
  assert.ok(comparePaths("a/b", "a") > 0);
  assert.ok(comparePaths("a/b", "a/c") < 0);
});
