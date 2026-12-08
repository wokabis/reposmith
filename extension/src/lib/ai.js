/**
 * BYOK AI client: streaming chat, OpenAI-style tool calling, a bounded agent
 * loop, image generation and provider health checks.
 *
 * The module is transport-only. It never reads credentials from storage and it
 * never writes to GitHub — tool execution is delegated to a `toolContext` so
 * the editor can stage changes without committing them.
 */

import { buildChatRequest, buildImageUrl, buildModelsRequest, listModelIds, redactSecrets } from "./providers.js";
import { isSafeRepoPath } from "./paths.js";

/**
 * @typedef {import("./providers.js").Provider} Provider
 */

/**
 * @typedef {Object} ChatOptions
 * @property {any} fetchImpl
 * @property {Provider} provider
 * @property {string} [apiKey]
 * @property {string} model
 * @property {any[]} messages
 * @property {any[]} [tools]
 * @property {boolean} [stream]
 * @property {number} [temperature]
 * @property {number} [maxTokens]
 * @property {Record<string, string>} [extraHeaders]
 * @property {AbortSignal} [signal]
 * @property {((delta: string) => void)|null} [onDelta]
 * @property {string[]} [secrets]
 */

export class AiError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number|null, code?: string, cause?: any }} [options]
   */
  constructor(message, { status = null, code = "AI", cause = null } = {}) {
    super(message);
    this.name = "AiError";
    this.status = status;
    this.code = code;
    this.cause = cause ?? undefined;
  }
}

const MAX_TOOL_RESULT_CHARS = 200_000;

/** Merge streamed `tool_calls` deltas (keyed by index) into complete calls. */
/**
 * @param {any[]} deltas
 * @returns {any[]}
 */
export function accumulateToolCalls(deltas) {
  const byIndex = new Map();
  for (const delta of Array.isArray(deltas) ? deltas : []) {
    if (!delta) continue;
    const index = Number.isInteger(delta.index) ? delta.index : 0;
    const entry = byIndex.get(index) || { id: "", type: "function", name: "", arguments: "" };
    if (delta.id) entry.id = delta.id;
    if (delta.function?.name) entry.name = delta.function.name;
    if (typeof delta.function?.arguments === "string") entry.arguments += delta.function.arguments;
    byIndex.set(index, entry);
  }
  return [...byIndex.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, entry]) => ({
      id: entry.id || `call_${Math.random().toString(36).slice(2, 10)}`,
      type: "function",
      function: { name: entry.name, arguments: entry.arguments || "{}" },
    }));
}

/**
 * @param {string} [raw]
 * @returns {{ ok: boolean, value?: Record<string, any>, error?: string }}
 */
export function parseToolArguments(raw) {
  if (!raw) return { ok: true, value: {} };
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, error: "Tool arguments must be a JSON object." };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, error: "The model returned invalid JSON arguments." };
  }
}

/** Extract fenced code blocks from a Markdown answer, including optional filenames. */
/**
 * @param {string} [markdown]
 * @returns {{ lang: string, code: string, filename: string }[]}
 */
export function extractCodeBlocks(markdown) {
  const blocks = [];
  const pattern = /```([\w+-]*)[^\n]*\n([\s\S]*?)```/g;
  let match;
  while ((match = pattern.exec(String(markdown || ""))) !== null) {
    const info = match[0].split("\n")[0].replace(/^```/, "").trim();
    const lang = (match[1] || "").toLowerCase();
    const filenameMatch = info.match(/(?:title|file(?:name)?)\s*=\s*["']([^"']+)["']/i);
    const trailing = info.replace(match[1], "").trim();
    const filename = filenameMatch?.[1] || (/^[\w./-]+\.[\w]+$/.test(trailing) ? trailing : "") || "";
    const code = match[2].replace(/\n$/, "");
    if (code.trim()) blocks.push({ lang, code, filename });
  }
  return blocks;
}

/**
 * @param {any} content
 * @returns {string}
 */
function contentToText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("");
  }
  return content?.text ?? "";
}

/**
 * @param {string} chunk
 * @returns {string[]}
 */
function parseDataLines(chunk) {
  const lines = chunk.split(/\r?\n/);
  return lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
}

/**
 * Send a chat completion. Streams Server-Sent Events when requested and falls
 * back to a single JSON response when the provider ignores `stream`.
 */
/**
 * @param {ChatOptions} options
 * @returns {Promise<any>}
 */
export async function chat({
  fetchImpl,
  provider,
  apiKey = "",
  model,
  messages,
  tools = [],
  stream = false,
  temperature,
  maxTokens,
  extraHeaders = {},
  signal,
  onDelta = null,
  secrets = [],
}) {
  const request = buildChatRequest({
    provider, apiKey, model, messages, tools, stream, temperature, maxTokens, extraHeaders,
  });

  let response;
  try {
    response = await fetchImpl(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw new AiError("The request was cancelled.", { code: "ABORTED", cause: error });
    throw new AiError(
      `Could not reach ${provider?.name || "the AI provider"}. If this is a custom endpoint, allow the origin in the extension's site access.`,
      { code: "NETWORK", cause: error },
    );
  }

  if (!response.ok) {
    let detail = "";
    try {
      detail = await response.text();
    } catch {
      detail = "";
    }
    const snippet = redactSecrets(detail.replace(/\s+/g, " ").slice(0, 320), secrets);
    throw new AiError(
      `${provider?.name || "Provider"} returned HTTP ${response.status}.${snippet ? ` ${snippet}` : ""}`,
      { status: response.status },
    );
  }

  const contentType = response.headers?.get?.("content-type") || "";
  if (stream && response.body && contentType.includes("text/event-stream")) {
    return readStream(response, { onDelta, secrets });
  }

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new AiError(`The provider returned a non-JSON response (${text.slice(0, 160) || "empty body"}).`, { cause: error });
  }
  return normaliseCompletion(data);
}

/**
 * @param {any} data
 */
function normaliseCompletion(data) {
  const choice = data?.choices?.[0];
  if (!choice) throw new AiError("The provider returned no choices.", { code: "EMPTY" });
  const message = choice.message || {};
  const refusal = message.refusal || choice.refusal;
  if (refusal) throw new AiError(`The model declined: ${refusal}`, { code: "REFUSAL" });
  return {
    content: contentToText(message.content),
    toolCalls: Array.isArray(message.tool_calls) ? message.tool_calls : [],
    finishReason: choice.finish_reason || "stop",
    usage: data.usage || null,
    model: data.model || "",
    raw: data,
  };
}

/**
 * @param {any} response
 * @param {{ onDelta?: ((delta: string) => void)|null, secrets?: string[] }} options
 */
async function readStream(response, { onDelta, secrets }) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let finishReason = null;
  let usage = null;
  let model = "";
  const toolDeltas = [];

  const handleEvent = (payload) => {
    if (payload === "[DONE]") return;
    let event;
    try {
      event = JSON.parse(payload);
    } catch {
      return;
    }
    if (event.usage) usage = event.usage;
    if (event.model) model = event.model;
    const choice = event.choices?.[0];
    if (!choice) return;
    const delta = choice.delta || {};
    if (typeof delta.content === "string" && delta.content) {
      content += delta.content;
      onDelta?.(delta.content);
    }
    if (Array.isArray(delta.tool_calls)) toolDeltas.push(...delta.tool_calls);
    if (choice.finish_reason) finishReason = choice.finish_reason;
    if (delta.refusal) {
      throw new AiError(`The model declined: ${delta.refusal}`, { code: "REFUSAL" });
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let separator;
      while ((separator = buffer.indexOf("\n\n")) !== -1) {
        const chunk = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        for (const payload of parseDataLines(chunk)) handleEvent(payload);
      }
    }
    buffer += decoder.decode();
    for (const payload of parseDataLines(buffer)) handleEvent(payload);
  } catch (error) {
    if (error instanceof AiError) throw error;
    if (error?.name === "AbortError") throw new AiError("The request was cancelled.", { code: "ABORTED", cause: error });
    throw new AiError("The stream ended unexpectedly. Try again or disable streaming for this provider.", { code: "STREAM", cause: error });
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }

  return {
    content,
    toolCalls: accumulateToolCalls(toolDeltas),
    finishReason: finishReason || (toolDeltas.length ? "tool_calls" : "stop"),
    usage,
    model,
    raw: null,
  };
}

// ---- Tool calling -----------------------------------------------------------

export const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List files in the open GitHub repository. Optionally list a folder recursively.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Folder path, empty string for the repository root." },
          recursive: { type: "boolean", description: "Include nested files. Defaults to false." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a text file from the open repository. Binary files are not readable.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Repository-relative file path." } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create or overwrite a text file. The change is staged locally and must be committed by the user.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Repository-relative file path." },
          content: { type: "string", description: "Full text content of the file." },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Stage the deletion of a file. The deletion is committed only when the user commits.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Repository-relative file path." } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_files",
      description: "Search file contents and names in the locally cached repository files.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Case-insensitive text to find." },
          path: { type: "string", description: "Optional folder to restrict the search to." },
          maxResults: { type: "number", description: "Maximum matches, default 20." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repo_info",
      description: "Get the open repository name, owner, branch and file count.",
      parameters: { type: "object", properties: {} },
    },
  },
];

/**
 * @param {string[]} [names]
 */
export function selectToolDefinitions(names) {
  if (!Array.isArray(names) || names.length === 0) return TOOL_DEFINITIONS;
  const wanted = new Set(names);
  return TOOL_DEFINITIONS.filter((tool) => wanted.has(tool.function.name));
}

/** Run one tool call against the editor-provided context. Always returns JSON. */
/**
 * @param {any} call
 * @param {any} toolContext
 * @returns {Promise<string>}
 */
export async function executeToolCall(call, toolContext) {
  const name = call?.function?.name || "";
  const parsed = parseToolArguments(call?.function?.arguments);
  if (!parsed.ok) return JSON.stringify({ ok: false, error: parsed.error });
  const args = parsed.value || {};

  const guardPath = (value) => {
    if (typeof value !== "string" || !isSafeRepoPath(value)) {
      throw new Error(`"${value}" is not a safe repository path.`);
    }
    return value;
  };

  try {
    switch (name) {
      case "list_files": {
        const files = await toolContext.listFiles({
          path: args.path ? guardPath(args.path) : "",
          recursive: Boolean(args.recursive),
        });
        return JSON.stringify({ ok: true, files: files.slice(0, 500), total: files.length });
      }
      case "read_file": {
        const file = await toolContext.readFile({ path: guardPath(args.path) });
        if (file.binary) return JSON.stringify({ ok: false, error: "Binary files cannot be read as text." });
        const truncated = file.content.length > MAX_TOOL_RESULT_CHARS;
        return JSON.stringify({
          ok: true,
          path: file.path,
          sha: file.sha,
          truncated,
          content: truncated ? file.content.slice(0, MAX_TOOL_RESULT_CHARS) : file.content,
        });
      }
      case "write_file": {
        if (typeof args.content !== "string") throw new Error("write_file requires string content.");
        if (args.content.length > 500_000) throw new Error("write_file content exceeds the 500 KB limit.");
        const path = guardPath(args.path);
        await toolContext.writeFile({ path, content: args.content });
        return JSON.stringify({ ok: true, path, staged: true, note: "Staged locally. Commit to publish." });
      }
      case "delete_file": {
        const path = guardPath(args.path);
        await toolContext.deleteFile({ path });
        return JSON.stringify({ ok: true, path, staged: "deleted" });
      }
      case "search_files": {
        if (typeof args.query !== "string" || !args.query.trim()) throw new Error("search_files requires a query.");
        const results = await toolContext.searchFiles({
          query: args.query,
          path: args.path ? guardPath(args.path) : "",
          maxResults: Math.min(50, Math.max(1, Number(args.maxResults) || 20)),
        });
        return JSON.stringify({ ok: true, results });
      }
      case "repo_info": {
        const info = await toolContext.repoInfo();
        return JSON.stringify({ ok: true, ...info });
      }
      default:
        return JSON.stringify({ ok: false, error: `Unknown tool "${name}".` });
    }
  } catch (error) {
    return JSON.stringify({ ok: false, error: error?.message || "Tool execution failed." });
  }
}

/**
 * Bounded agent loop: call the model, execute any requested tools, feed the
 * results back, and stop after `maxSteps` rounds.
 */
/**
 * @param {{ chatFn: (options: any) => Promise<any>, messages: any[], tools?: any[], toolContext: any, maxSteps?: number, onStep?: ((step: any) => void)|null }} options
 */
export async function runAgent({ chatFn, messages, tools, toolContext, maxSteps = 4, onStep = null }) {
  const conversation = messages.map((message) => ({ ...message }));
  for (let step = 0; step <= maxSteps; step += 1) {
    const result = await chatFn({ messages: conversation, tools });
    const assistant = { role: "assistant", content: result.content || "" };
    if (result.toolCalls?.length) assistant.tool_calls = result.toolCalls;
    conversation.push(assistant);

    if (!result.toolCalls?.length) {
      return { content: result.content || "", messages: conversation, steps: step, truncated: false, usage: result.usage };
    }
    if (step === maxSteps) {
      return { content: result.content || "", messages: conversation, steps: step, truncated: true, usage: result.usage };
    }

    for (const call of result.toolCalls) {
      const output = await executeToolCall(call, toolContext);
      conversation.push({ role: "tool", tool_call_id: call.id, content: output });
      onStep?.({ call, output });
    }
  }
  return { content: "", messages: conversation, steps: maxSteps, truncated: true };
}

// ---- Models, images and health checks --------------------------------------

/**
 * @param {{ fetchImpl: any, provider: Provider, apiKey?: string, extraHeaders?: Record<string, string>, signal?: AbortSignal }} options
 * @returns {Promise<string[]>}
 */
export async function fetchModels({ fetchImpl, provider, apiKey = "", extraHeaders = {}, signal }) {
  const request = buildModelsRequest({ provider, apiKey, extraHeaders });
  let response;
  try {
    response = await fetchImpl(request.url, { method: "GET", headers: request.headers, signal });
  } catch (error) {
    if (error?.name === "AbortError") throw new AiError("The request was cancelled.", { code: "ABORTED", cause: error });
    throw new AiError(`Could not reach the model list at ${request.url}.`, { code: "NETWORK", cause: error });
  }
  if (!response.ok) {
    throw new AiError(`The model list returned HTTP ${response.status}.`, { status: response.status });
  }
  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new AiError("The model list was not valid JSON.", { cause: error });
  }
  return listModelIds(data);
}

/**
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read the generated image."));
    reader.readAsDataURL(blob);
  });
}

/**
 * @param {{ fetchImpl: any, prompt: string, width?: number, height?: number, seed?: string|number, model?: string, signal?: AbortSignal }} options
 */
export async function generateImage({ fetchImpl, prompt, width, height, seed, model = "", signal }) {
  const url = buildImageUrl({ prompt, width, height, seed, model });
  let response;
  try {
    response = await fetchImpl(url, { signal });
  } catch (error) {
    if (error?.name === "AbortError") throw new AiError("Image generation was cancelled.", { code: "ABORTED", cause: error });
    throw new AiError("Could not reach the image endpoint. Check your connection and site access.", { code: "NETWORK", cause: error });
  }
  if (!response.ok) throw new AiError(`Image generation returned HTTP ${response.status}.`, { status: response.status });
  const blob = await response.blob();
  if (!blob || blob.size === 0) throw new AiError("The image endpoint returned an empty file.");
  return { url, blob, dataUrl: await blobToDataUrl(blob), mimeType: blob.type || "image/jpeg", size: blob.size };
}

/** Live health check used by the “Test connection” button in settings. */
/**
 * @param {{ fetchImpl: any, provider: Provider, apiKey?: string, model?: string, extraHeaders?: Record<string, string>, signal?: AbortSignal }} options
 */
export async function testProvider({ fetchImpl, provider, apiKey = "", model = "", extraHeaders = {}, signal }) {
  const started = Date.now();
  const result = { ok: false, latencyMs: 0, models: [], chat: false, content: "", error: null, checkedAt: new Date().toISOString() };
  try {
    result.models = await fetchModels({ fetchImpl, provider, apiKey, extraHeaders, signal });
    const chosen = String(model || provider?.defaultModel || result.models[0] || "").trim();
    if (!chosen) throw new AiError("The provider listed no models.");
    const completion = await chat({
      fetchImpl, provider, apiKey, model: chosen, extraHeaders, signal,
      messages: [{ role: "user", content: "Reply with the single word OK." }],
      maxTokens: 8,
      stream: false,
    });
    result.chat = true;
    result.content = completion.content.slice(0, 80);
    result.ok = true;
  } catch (error) {
    result.error = error?.message || "Connection test failed.";
  }
  result.latencyMs = Date.now() - started;
  return result;
}
