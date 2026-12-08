import test from "node:test";
import assert from "node:assert/strict";

import {
  GithubClient, GithubError, buildTreeEntries, decodeBase64Utf8, encodeUtf8Base64,
  encodePath, encodeBranch, flattenTree, joinUrl, mapGithubError, toRepoSummary,
  validateRepoName,
} from "../extension/src/lib/github.js";

function createFakeFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const result = handler(url, init);
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      headers: { get: (name) => (result.headers ?? { "content-type": "application/json" })[name.toLowerCase()] ?? null },
      json: async () => {
        if (result.json !== undefined) return result.json;
        return JSON.parse(result.body ?? "null");
      },
      text: async () => result.body ?? "",
    };
  };
  return { fetchImpl, calls };
}

test("base64 round-trips UTF-8", () => {
  const text = "Hello — 👋 — héllo\n{\"a\":1}";
  assert.equal(decodeBase64Utf8(encodeUtf8Base64(text)), text);
  assert.equal(decodeBase64Utf8("aGVsbG8=\n"), "hello");
});

test("encodePath and encodeBranch keep slashes readable", () => {
  assert.equal(encodePath("docs/hello world.md"), "docs/hello%20world.md");
  assert.equal(encodeBranch("feature/login"), "feature/login");
  assert.equal(joinUrl("https://api.github.com/", "/user"), "https://api.github.com/user");
  assert.equal(joinUrl("https://x.test/openai", ""), "https://x.test/openai");
});

test("flattenTree keeps blobs and drops trees", () => {
  const files = flattenTree({
    tree: [
      { path: "src", type: "tree" },
      { path: "src/app.js", type: "blob", mode: "100644", size: 12, sha: "abc" },
      { path: "README.md", type: "blob", mode: "100644", size: 3, sha: "def" },
    ],
  });
  assert.equal(files.length, 2);
  assert.deepEqual(files[0], { path: "src/app.js", mode: "100644", size: 12, sha: "abc" });
});

test("buildTreeEntries handles edits and deletions", () => {
  const entries = buildTreeEntries([
    { path: "a.txt", status: "added", content: "hi" },
    { path: "b.txt", status: "deleted" },
  ]);
  assert.equal(entries[0].content, "hi");
  assert.equal(entries[1].sha, null);
  assert.throws(() => buildTreeEntries([{ path: "c.txt", status: "modified" }]), GithubError);
});

test("error mapping never leaks credentials", () => {
  const error = mapGithubError(401, { message: "Bad credentials" });
  assert.equal(error.code, "AUTH");
  assert.ok(!error.message.includes("ghp_"));
  assert.equal(mapGithubError(403, {}, { remaining: 0 }).code, "RATE_LIMIT");
  assert.equal(mapGithubError(404, {}).code, "NOT_FOUND");
  assert.equal(mapGithubError(500, {}).code, "SERVER");
});

test("toRepoSummary normalises the API payload", () => {
  const summary = toRepoSummary({
    name: "demo", full_name: "wokabis/demo", private: true, default_branch: "main",
    owner: { login: "wokabis" }, html_url: "https://github.com/wokabis/demo", stargazers_count: 3,
  });
  assert.equal(summary.owner, "wokabis");
  assert.equal(summary.fullName, "wokabis/demo");
  assert.equal(summary.stars, 3);
});

test("repo name validation", () => {
  assert.equal(validateRepoName("my-repo").ok, true);
  assert.equal(validateRepoName("my repo").ok, false);
  assert.equal(validateRepoName("..").ok, false);
  assert.equal(validateRepoName("").ok, false);
});

test("request attaches the token and normalises errors", async () => {
  const token = "ghp_superSecretToken";
  const { fetchImpl, calls } = createFakeFetch(() => ({ status: 401, json: { message: "Bad credentials" } }));
  const client = new GithubClient({ token, fetchImpl });
  await assert.rejects(() => client.getAuthenticatedUser(), (error) => {
    const err = /** @type {any} */ (error);
    assert.equal(err.code, "AUTH");
    assert.ok(!err.message.includes(token));
    return true;
  });
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${token}`);
  assert.equal(calls[0].init.headers.Accept, "application/vnd.github+json");
});

test("getFile falls back to the blob API for large files", async () => {
  const content = "x".repeat(50);
  const { fetchImpl, calls } = createFakeFetch((url) => {
    if (url.includes("/contents/")) {
      return { status: 200, json: { type: "file", sha: "blobsha", size: 2_000_000, content: "", encoding: "none" } };
    }
    if (url.includes("/git/blobs/")) {
      return { status: 200, json: { content: encodeUtf8Base64(content), encoding: "base64", size: 50 } };
    }
    return { status: 404, json: { message: "not found" } };
  });
  const client = new GithubClient({ token: "t", fetchImpl });
  const file = await client.getFile("wokabis", "demo", { path: "big.txt", ref: "main" });
  assert.equal(file.content, content);
  assert.equal(file.encoding, "utf-8");
  assert.equal(calls.length, 2);
});

test("commitChanges performs the atomic Git Data sequence", async () => {
  const { fetchImpl, calls } = createFakeFetch((url, init) => {
    if (url.endsWith("/git/ref/heads/main")) return { status: 200, json: { object: { sha: "base123" } } };
    if (url.endsWith("/git/commits/base123")) return { status: 200, json: { tree: { sha: "tree123" } } };
    if (url.endsWith("/git/blobs")) return { status: 201, json: { sha: "blob1" } };
    if (url.endsWith("/git/trees")) return { status: 201, json: { sha: "newtree" } };
    if (url.endsWith("/git/commits")) return { status: 201, json: { sha: "commit456", html_url: "https://github.com/wokabis/demo/commit/commit456" } };
    if (url.endsWith("/git/refs/heads/main")) return { status: 200, json: {} };
    return { status: 404, json: { message: `unexpected ${url}` } };
  });
  const client = new GithubClient({ token: "t", fetchImpl });
  const result = await client.commitChanges("wokabis", "demo", {
    branch: "main",
    message: "Update README",
    changes: [
      { path: "README.md", status: "modified", content: "# Hello" },
      { path: "old.txt", status: "deleted" },
    ],
  });
  assert.equal(result.sha, "commit456");
  assert.equal(result.branch, "main");

  const methods = calls.map((call) => `${call.init.method} ${call.url.split("api.github.com")[1]}`);
  assert.deepEqual(methods, [
    "GET /repos/wokabis/demo/git/ref/heads/main",
    "GET /repos/wokabis/demo/git/commits/base123",
    "POST /repos/wokabis/demo/git/blobs",
    "POST /repos/wokabis/demo/git/trees",
    "POST /repos/wokabis/demo/git/commits",
    "PATCH /repos/wokabis/demo/git/refs/heads/main",
  ]);
  const treeBody = JSON.parse(calls[3].init.body);
  assert.equal(treeBody.base_tree, "tree123");
  assert.equal(treeBody.tree[1].sha, null);
});

test("commitChanges refuses empty or invalid input before any request", async () => {
  const { fetchImpl, calls } = createFakeFetch(() => ({ status: 200, json: {} }));
  const client = new GithubClient({ token: "t", fetchImpl });
  await assert.rejects(() => client.commitChanges("wokabis", "demo", { branch: "main", message: "", changes: [{ path: "a", status: "added", content: "x" }] }));
  await assert.rejects(() => client.commitChanges("wokabis", "demo", { branch: "main", message: "x", changes: [] }));
  assert.equal(calls.length, 0);
});
