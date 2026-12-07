import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_SETTINGS, exportConfig, importConfig, isAllowedEndpoint, maskSecret,
  mergeSettings, sanitizeCustomProviders,
} from "../extension/src/lib/storage.js";

test("mergeSettings applies defaults and clamps values", () => {
  const settings = mergeSettings({}, { fontSize: 99, tabSize: 0, temperature: 5, maxTokens: -1, theme: "neon" });
  assert.equal(settings.fontSize, 24);
  assert.equal(settings.tabSize, 1);
  assert.equal(settings.temperature, 2);
  assert.equal(settings.maxTokens, 1);
  assert.equal(settings.theme, "dark");
  assert.equal(settings.schemaVersion, 1);
  assert.equal(settings.previewMode, "split");
});

test("mergeSettings preserves valid customisation", () => {
  const settings = mergeSettings({ fontSize: 16, theme: "light", previewMode: "preview", temperature: 0.7 }, {});
  assert.equal(settings.fontSize, 16);
  assert.equal(settings.theme, "light");
  assert.equal(settings.previewMode, "preview");
  assert.equal(settings.temperature, 0.7);
  assert.equal(settings.wordWrap, DEFAULT_SETTINGS.wordWrap);
});

test("sanitizeCustomProviders keeps safe endpoints and repairs bad ones", () => {
  const providers = sanitizeCustomProviders([
    { id: "good", name: "Good", baseUrl: "https://api.example.test/v1", auth: "optional", models: ["m"] },
    { id: "bad", name: "Bad", baseUrl: "javascript:alert(1)" },
    { id: "http", name: "Localhost", baseUrl: "http://localhost:1234/v1" },
    { id: "http-remote", name: "Remote HTTP", baseUrl: "http://example.com/v1" },
    { name: "No id", baseUrl: "https://x.test/v1", keyHeader: "Bad Header", keyPrefix: 123 },
  ]);
  assert.equal(providers.length, 3);
  assert.equal(providers[0].id, "good");
  assert.equal(providers[1].id, "http");
  assert.equal(providers[2].keyHeader, "Authorization");
  assert.equal(providers[2].keyPrefix, "Bearer ");
  assert.equal(isAllowedEndpoint("https://api.example.test/v1"), true);
  assert.equal(isAllowedEndpoint("http://127.0.0.1:11434/v1"), true);
  assert.equal(isAllowedEndpoint("http://example.com"), false);
  assert.equal(isAllowedEndpoint("file:///etc/passwd"), false);
});

test("exportConfig never contains credentials", () => {
  const settings = mergeSettings({}, { lastRepo: "wokabis/demo", providerId: "kilo" });
  const exported = exportConfig({ ...settings, githubToken: "ghp_secret", providerKeys: { kilo: "secret-key" } });
  assert.ok(!exported.includes("ghp_secret"));
  assert.ok(!exported.includes("secret-key"));
  assert.equal(JSON.parse(exported).app, "RepoSmith");
});

test("importConfig strips secrets and validates JSON", () => {
  const imported = importConfig('{"app":"RepoSmith","settings":{"theme":"light","fontSize":18,"githubToken":"ghp_x","providerKeys":{"a":"b"}}}');
  assert.equal(imported.ok, true);
  assert.equal(imported.settings.theme, "light");
  assert.equal(imported.settings.fontSize, 18);
  assert.equal(imported.settings.githubToken, undefined);
  assert.equal(imported.settings.providerKeys, undefined);
  assert.equal(importConfig("{not json").ok, false);
  assert.equal(importConfig("[]").ok, false);
});

test("maskSecret reveals only the final characters", () => {
  assert.equal(maskSecret(""), "");
  assert.equal(maskSecret("abc"), "••••");
  assert.equal(maskSecret("ghp_abcdef1234"), "••••••••1234");
});
