import test from "node:test";
import assert from "node:assert/strict";

import {
  accumulateToolCalls, chat, executeToolCall, extractCodeBlocks, parseToolArguments,
  runAgent, selectToolDefinitions, testProvider, TOOL_DEFINITIONS,
} from "../extension/src/lib/ai.js";
import { getPreset } from "../extension/src/lib/providers.js";

function jsonResponse(body, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  };
}

test("accumulateToolCalls merges streamed deltas by index", () => {
  const calls = accumulateToolCalls([
    { index: 0, id: "call_1", function: { name: "read_file", arguments: '{"pa' } },
    { index: 0, function: { arguments: 'th":"a.txt"}' } },
    { index: 1, id: "call_2", function: { name: "list_files", arguments: "{}" } },
  ]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].function.name, "read_file");
  assert.deepEqual(parseToolArguments(calls[0].function.arguments).value, { path: "a.txt" });
  assert.equal(calls[1].id, "call_2");
});

test("parseToolArguments rejects malformed JSON", () => {
  assert.equal(parseToolArguments("").ok, true);
  assert.equal(parseToolArguments("{bad").ok, false);
  assert.equal(parseToolArguments("[1]").ok, false);
});

test("extractCodeBlocks reads fenced blocks and filenames", () => {
  const blocks = extractCodeBlocks([
    "Here you go:",
    '```js title="src/app.js"',
    "console.log('hi');",
    "```",
    "```python",
    "print(1)",
    "```",
    "No code here.",
  ].join("\n"));
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].filename, "src/app.js");
  assert.equal(blocks[0].lang, "js");
  assert.equal(blocks[0].code, "console.log('hi');");
  assert.equal(blocks[1].lang, "python");
});

test("tool definitions cover the workspace operations", () => {
  const names = TOOL_DEFINITIONS.map((tool) => tool.function.name);
  for (const expected of ["list_files", "read_file", "write_file", "delete_file", "search_files", "repo_info"]) {
    assert.ok(names.includes(expected), expected);
  }
  assert.equal(selectToolDefinitions(["read_file"]).length, 1);
  assert.equal(selectToolDefinitions([]).length, TOOL_DEFINITIONS.length);
});

test("executeToolCall stages files and reports errors as JSON", async () => {
  const writes = [];
  const context = {
    listFiles: async () => ["a.txt", "b.txt"],
    readFile: async ({ path }) => ({ path, content: "hello", sha: "s", binary: false }),
    writeFile: async ({ path, content }) => { writes.push({ path, content }); },
    deleteFile: async () => {},
    searchFiles: async () => [],
    repoInfo: async () => ({ owner: "wokabis", name: "demo", branch: "main", fileCount: 2 }),
  };
  const read = JSON.parse(await executeToolCall({ function: { name: "read_file", arguments: '{"path":"a.txt"}' } }, context));
  assert.equal(read.ok, true);
  assert.equal(read.content, "hello");

  const write = JSON.parse(await executeToolCall({ function: { name: "write_file", arguments: '{"path":"c.txt","content":"new"}' } }, context));
  assert.equal(write.ok, true);
  assert.equal(write.staged, true);
  assert.deepEqual(writes, [{ path: "c.txt", content: "new" }]);

  const unsafe = JSON.parse(await executeToolCall({ function: { name: "write_file", arguments: '{"path":"../escape","content":"x"}' } }, context));
  assert.equal(unsafe.ok, false);

  const unknown = JSON.parse(await executeToolCall({ function: { name: "rm_rf", arguments: "{}" } }, context));
  assert.equal(unknown.ok, false);
});

test("chat parses a non-streaming completion", async () => {
  const fetchImpl = async () => jsonResponse({
    choices: [{ message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }],
    usage: { total_tokens: 5 },
    model: "test-model",
  });
  const result = await chat({
    fetchImpl, provider: getPreset("apisfreellm"), model: "free-ai",
    messages: [{ role: "user", content: "hi" }], stream: false,
  });
  assert.equal(result.content, "Hello");
  assert.equal(result.finishReason, "stop");
  assert.equal(result.toolCalls.length, 0);
});

test("chat consumes Server-Sent Events and reports HTTP errors", async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"role":"assistant","content":"Hel"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"list_files","arguments":"{}"}}]},"finish_reason":"tool_calls"}]}\n\n',
    'data: [DONE]\n\n',
  ];
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });
  const response = new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
  const deltas = [];
  const result = await chat({
    fetchImpl: async () => response,
    provider: getPreset("pollinations"),
    model: "openai",
    messages: [{ role: "user", content: "hi" }],
    stream: true,
    onDelta: (text) => deltas.push(text),
  });
  assert.equal(result.content, "Hello");
  assert.deepEqual(deltas, ["Hel", "lo"]);
  assert.equal(result.toolCalls[0].function.name, "list_files");

  const failing = async () => jsonResponse({ error: { message: "nope" } }, 401);
  await assert.rejects(
    () => chat({ fetchImpl: failing, provider: getPreset("openai"), apiKey: "bad", model: "gpt", messages: [{ role: "user", content: "x" }] }),
    (error) => /** @type {any} */ (error).status === 401,
  );
});

test("runAgent executes tools and feeds results back", async () => {
  const calls = [];
  const staged = [];
  const chatFn = async ({ messages }) => {
    calls.push(messages);
    if (calls.length === 1) {
      return { content: "", toolCalls: [{ id: "c1", type: "function", function: { name: "write_file", arguments: '{"path":"notes.md","content":"# Notes"}' } }] };
    }
    return { content: "Created notes.md", toolCalls: [] };
  };
  const context = {
    listFiles: async () => [],
    readFile: async () => ({}),
    writeFile: async ({ path, content }) => staged.push({ path, content }),
    deleteFile: async () => {},
    searchFiles: async () => [],
    repoInfo: async () => ({ owner: "o", name: "r", branch: "main", fileCount: 0 }),
  };
  const result = await runAgent({ chatFn, messages: [{ role: "user", content: "add notes" }], tools: TOOL_DEFINITIONS, toolContext: context });
  assert.equal(result.content, "Created notes.md");
  assert.equal(result.truncated, false);
  assert.deepEqual(staged, [{ path: "notes.md", content: "# Notes" }]);
  assert.equal(result.messages.at(-1).role, "assistant");
  assert.equal(result.messages.filter((message) => message.role === "tool").length, 1);
});

test("runAgent stops after the step budget", async () => {
  let steps = 0;
  const chatFn = async () => {
    steps += 1;
    return { content: "", toolCalls: [{ id: `c${steps}`, type: "function", function: { name: "repo_info", arguments: "{}" } }] };
  };
  const context = {
    listFiles: async () => [], readFile: async () => ({}), writeFile: async () => {},
    deleteFile: async () => {}, searchFiles: async () => [],
    repoInfo: async () => ({ owner: "o", name: "r", branch: "main", fileCount: 0 }),
  };
  const result = await runAgent({ chatFn, messages: [{ role: "user", content: "loop" }], tools: TOOL_DEFINITIONS, toolContext: context, maxSteps: 2 });
  assert.equal(result.truncated, true);
  assert.ok(steps <= 3);
});

test("testProvider reports live model and chat health", async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith("/models")) return jsonResponse({ data: [{ id: "free-ai" }] });
    return jsonResponse({ choices: [{ message: { content: "OK" }, finish_reason: "stop" }] });
  };
  const result = await testProvider({ fetchImpl, provider: getPreset("apisfreellm"), model: "free-ai" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.models, ["free-ai"]);
  assert.equal(result.chat, true);
  assert.ok(result.latencyMs >= 0);

  const failing = await testProvider({ fetchImpl: async () => jsonResponse({}, 500), provider: getPreset("apisfreellm") });
  assert.equal(failing.ok, false);
  assert.ok(failing.error);
});
