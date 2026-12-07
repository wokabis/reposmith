import test from "node:test";
import assert from "node:assert/strict";

import {
  PROVIDER_PRESETS, buildChatRequest, buildHeaders, buildImageUrl, buildModelsRequest,
  describeAuth, getPreset, joinUrl, listModelIds, parseHeaderOverrides, redactSecrets,
  resolveProvider, summarizeProvider,
} from "../extension/src/lib/providers.js";

test("every preset declares an auth policy and a base URL", () => {
  for (const preset of PROVIDER_PRESETS) {
    assert.ok(["none", "optional", "required"].includes(preset.auth), preset.id);
    assert.ok(preset.baseUrl === "" || /^https:\/\//.test(preset.baseUrl), preset.id);
    assert.ok(Array.isArray(preset.models), preset.id);
  }
  assert.equal(getPreset("pollinations").auth, "none");
  assert.equal(getPreset("kilo").auth, "required");
  assert.equal(describeAuth(getPreset("pollinations")), "No API key needed");
});

test("resolveProvider merges custom providers and overrides", () => {
  const provider = resolveProvider("my-gateway", {
    customProviders: [{ id: "my-gateway", name: "My Gateway", baseUrl: "https://example.test/v1", models: ["m1"] }],
    overrides: { model: "ignored-not-a-field", defaultModel: "m1" },
  });
  assert.equal(provider.name, "My Gateway");
  assert.equal(provider.baseUrl, "https://example.test/v1");
  assert.equal(provider.defaultModel, "m1");
  assert.equal(resolveProvider("does-not-exist").id, "custom");
});

test("header overrides accept Authorization but block unsafe headers", () => {
  const good = parseHeaderOverrides('{"Authorization": "Bearer abc", "X-Title": "RepoSmith"}');
  assert.equal(good.ok, true);
  assert.equal(good.headers.Authorization, "Bearer abc");

  const crlf = parseHeaderOverrides('{"X-Test": "a\\r\\nInjected: 1"}');
  assert.equal(crlf.ok, false);

  const host = parseHeaderOverrides('{"Host": "evil.test"}');
  assert.equal(host.ok, false);

  const notJson = parseHeaderOverrides("Authorization: Bearer abc");
  assert.equal(notJson.ok, false);

  const array = parseHeaderOverrides("[]");
  assert.equal(array.ok, false);
});

test("buildHeaders adds the provider key unless the user supplied auth", () => {
  const provider = getPreset("openai");
  const withKey = buildHeaders({ provider, apiKey: "sk-test", extraHeaders: {} });
  assert.equal(withKey.Authorization, "Bearer sk-test");
  assert.equal(withKey["Content-Type"], "application/json");

  const userAuth = buildHeaders({ provider, apiKey: "sk-test", extraHeaders: { Authorization: "Bearer custom" } });
  assert.equal(userAuth.Authorization, "Bearer custom");

  const anonymous = buildHeaders({ provider: getPreset("pollinations"), apiKey: "ignored", extraHeaders: {} });
  assert.equal(anonymous.Authorization, undefined);
});

test("buildChatRequest targets each provider's real endpoint", () => {
  const pollinations = buildChatRequest({
    provider: getPreset("pollinations"),
    model: "openai",
    messages: [{ role: "user", content: "hi" }],
    stream: true,
    temperature: 0.2,
    maxTokens: 100,
  });
  assert.equal(pollinations.url, "https://text.pollinations.ai/openai");
  assert.equal(pollinations.body.stream, true);
  assert.equal(pollinations.body.max_tokens, 100);

  const kilo = buildChatRequest({
    provider: getPreset("kilo"),
    apiKey: "kilo-key",
    model: "openrouter/free",
    messages: [{ role: "user", content: "hi" }],
    tools: [{ type: "function", function: { name: "list_files", parameters: { type: "object" } } }],
  });
  assert.equal(kilo.url, "https://api.kilo.ai/api/gateway/v1/chat/completions");
  assert.equal(kilo.headers.Authorization, "Bearer kilo-key");
  assert.equal(kilo.body.tools.length, 1);
  assert.equal(kilo.body.stream, false);
});

test("buildModelsRequest honours absolute model URLs", () => {
  const pollinations = buildModelsRequest({ provider: getPreset("pollinations") });
  assert.equal(pollinations.url, "https://text.pollinations.ai/models");
  const ovh = buildModelsRequest({ provider: getPreset("ovh") });
  assert.equal(ovh.url, "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models");
});

test("listModelIds handles both array and {data} responses", () => {
  assert.deepEqual(listModelIds(["a", "b"]), ["a", "b"]);
  assert.deepEqual(listModelIds({ data: [{ id: "x" }, { name: "y" }] }), ["x", "y"]);
  assert.deepEqual(listModelIds({ data: "nope" }), []);
});

test("image URL is encoded, clamped and includes safe parameters", () => {
  const url = new URL(buildImageUrl({ prompt: "a red cube & more", width: 4000, height: 10, seed: 42, model: "flux" }));
  assert.equal(url.origin, "https://image.pollinations.ai");
  assert.ok(url.pathname.includes("a%20red%20cube"));
  assert.equal(url.searchParams.get("width"), "2048");
  assert.equal(url.searchParams.get("height"), "16");
  assert.equal(url.searchParams.get("seed"), "42");
  assert.equal(url.searchParams.get("safe"), "true");
  assert.equal(url.searchParams.get("nologo"), "true");
  assert.throws(() => buildImageUrl({ prompt: "   " }));
});

test("redactSecrets masks known keys in provider error snippets", () => {
  const output = redactSecrets("failed for sk-abcdef123456", ["sk-abcdef123456"]);
  assert.ok(!output.includes("sk-abcdef123456"));
  assert.ok(output.includes("••••"));
  assert.equal(joinUrl("https://x.test/v1/", "/models"), "https://x.test/v1/models");
  assert.ok(summarizeProvider(getPreset("ovh")).includes("2026-12-07"));
});
