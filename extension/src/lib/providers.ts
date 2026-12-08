/**
 * AI provider presets and request builders.
 *
 * Every endpoint below was probed on 2026-12-07 from a clean network. The
 * `verified` block records what was actually observed so the UI and docs can
 * tell users what is known versus what is merely suggested. Free/anonymous
 * access is never guaranteed: providers can add keys, change model names or
 * rate limits at any time.
 */

import type { AuthPolicy, CustomProviderConfig, Provider, ToolDefinition } from "../types.js";

export const PROVIDER_PRESETS: readonly Provider[] = [
  {
    id: "pollinations",
    name: "Pollinations",
    badge: "Free tier",
    baseUrl: "https://text.pollinations.ai/openai",
    chatPath: "",
    modelsUrl: "https://text.pollinations.ai/models",
    auth: "none",
    models: ["openai"],
    defaultModel: "openai",
    docsUrl: "https://text.pollinations.ai/models",
    supports: { tools: true, streaming: true, images: true },
    imageEndpoint: "https://image.pollinations.ai/prompt/{prompt}",
    verified: {
      date: "2026-12-07",
      anonymousChat: true,
      modelsEndpoint: true,
      note: "Anonymous chat completions, tool calls, streaming and image generation all responded without an API key.",
    },
    notes: "Anonymous access is a best-effort free tier. Model names, quotas and availability can change without notice.",
  },
  {
    id: "kilo",
    name: "Kilo Gateway",
    badge: "Key required",
    baseUrl: "https://api.kilo.ai/api/gateway/v1",
    chatPath: "/chat/completions",
    modelsPath: "/models",
    auth: "required",
    models: ["openrouter/free", "kilo-auto/free"],
    defaultModel: "openrouter/free",
    docsUrl: "https://kilo.ai/docs",
    supports: { tools: true, streaming: true, images: false },
    verified: {
      date: "2026-12-07",
      anonymousChat: false,
      modelsEndpoint: true,
      note: "GET /models responded without a key, but a chat completion without a key did not return. Treat an API key as required.",
    },
    notes: "Free models are routed by Kilo and can change. The gateway is OpenAI-compatible.",
  },
  {
    id: "apisfreellm",
    name: "ApisFreeLLM",
    badge: "Free tier",
    baseUrl: "https://api.apisfreellm.com/v1",
    chatPath: "/chat/completions",
    modelsPath: "/models",
    auth: "optional",
    models: ["free-ai"],
    defaultModel: "free-ai",
    docsUrl: "https://api.apisfreellm.com/v1/models",
    supports: { tools: false, streaming: false, images: false },
    verified: {
      date: "2026-12-07",
      anonymousChat: true,
      modelsEndpoint: true,
      note: "The model list and a chat completion both responded without an API key.",
    },
    notes: "Tool calling and streaming are not advertised; keep them off for this provider.",
  },
  {
    id: "vlm",
    name: "VLM Gateway",
    badge: "Free tier",
    baseUrl: "https://gateway.vlm.run/v1/openai",
    chatPath: "/chat/completions",
    modelsPath: "/models",
    auth: "optional",
    models: ["google/diffusiongemma-26b-a4b-it", "qwen/qwen3.5-0.8b"],
    defaultModel: "google/diffusiongemma-26b-a4b-it",
    docsUrl: "https://vlm.run",
    supports: { tools: false, streaming: false, images: false },
    verified: {
      date: "2026-12-07",
      anonymousChat: true,
      modelsEndpoint: true,
      note: "Both suggested model IDs appear in /models and chat completions responded without an API key.",
    },
    notes: "The catalog is large and changes; use “Fetch models” to pick a currently listed model.",
  },
  {
    id: "ovh",
    name: "OVHcloud AI Endpoints",
    badge: "Free tier",
    baseUrl: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
    chatPath: "/chat/completions",
    modelsPath: "/models",
    auth: "optional",
    models: ["Qwen3.8-27B"],
    defaultModel: "Qwen3.8-27B",
    docsUrl: "https://www.ovhcloud.com/en/public-cloud/ai-endpoints/",
    supports: { tools: false, streaming: false, images: false },
    verified: {
      date: "2026-12-07",
      anonymousChat: true,
      modelsEndpoint: true,
      note: "Qwen3.8-27B is listed in /models and chat completions responded without an API key.",
    },
    notes: "Public endpoints are shared and rate limited; a key may be required later.",
  },
  {
    id: "openai",
    name: "OpenAI",
    badge: "Key required",
    baseUrl: "https://api.openai.com/v1",
    chatPath: "/chat/completions",
    modelsPath: "/models",
    auth: "required",
    models: [],
    defaultModel: "",
    docsUrl: "https://platform.openai.com/api-keys",
    supports: { tools: true, streaming: true, images: true },
    notes: "Bring your own OpenAI API key. Billing is handled by OpenAI.",
  },
  {
    id: "custom",
    name: "Custom endpoint",
    badge: "BYOK",
    baseUrl: "",
    chatPath: "/chat/completions",
    modelsPath: "/models",
    auth: "optional",
    models: [],
    defaultModel: "",
    docsUrl: "",
    supports: { tools: true, streaming: true, images: false },
    notes: "Any OpenAI-compatible chat completions endpoint. Add the origin to the extension's site access if the browser blocks it.",
  },
];

export const DEFAULT_PROVIDER_ID = "pollinations";

export function getPreset(providerId: string): Provider | null {
  return PROVIDER_PRESETS.find((provider) => provider.id === providerId) ?? null;
}

export interface ResolveProviderOptions {
  customProviders?: readonly Partial<CustomProviderConfig>[];
  overrides?: Partial<Provider>;
}

/** Merge a preset with user overrides (custom base URL, model, key header, …). */
export function resolveProvider(providerId: string, { customProviders = [], overrides = {} }: ResolveProviderOptions = {}): Provider {
  const custom = customProviders.find((provider) => provider.id === providerId);
  const base: Provider = custom
    ? {
      id: custom.id ?? providerId,
      name: custom.name || "Custom endpoint",
      baseUrl: custom.baseUrl || "",
      chatPath: custom.chatPath || "/chat/completions",
      modelsPath: custom.modelsPath || "/models",
      auth: custom.auth || "optional",
      keyHeader: custom.keyHeader || "Authorization",
      keyPrefix: custom.keyPrefix ?? "Bearer ",
      models: Array.isArray(custom.models) ? custom.models : [],
      defaultModel: custom.defaultModel || "",
      docsUrl: custom.docsUrl || "",
      notes: custom.notes || "",
      supports: { tools: true, streaming: true, images: false },
      verified: undefined,
      badge: "Custom",
    }
    : getPreset(providerId) ?? getPreset("custom")!;

  return {
    ...base,
    ...overrides,
    supports: { ...base.supports, ...(overrides.supports ?? {}) },
    verified: overrides.verified === undefined ? base.verified : overrides.verified,
  };
}

export function describeAuth(provider: Provider | null | undefined): string {
  if (!provider || provider.auth === "none") return "No API key needed";
  if (provider.auth === "required") return "API key required";
  return "API key optional";
}

const FORBIDDEN_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
  "keep-alive",
  "proxy-authorization",
  "proxy-connection",
  "cookie",
  "cookie2",
  "expect",
]);
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/;
const MAX_HEADER_COUNT = 20;

export interface HeaderParseResult {
  ok: boolean;
  headers: Record<string, string>;
  errors: string[];
}

/**
 * Parse user-supplied extra headers (JSON object). Rejects anything that could
 * corrupt the request or smuggle headers (CR/LF, reserved names, oversize).
 */
export function parseHeaderOverrides(text?: string): HeaderParseResult {
  if (!text || !String(text).trim()) return { ok: true, headers: {}, errors: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, headers: {}, errors: ["Headers must be a JSON object, e.g. {\"X-Title\": \"RepoSmith\"}."] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, headers: {}, errors: ["Headers must be a JSON object."] };
  }

  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length > MAX_HEADER_COUNT) {
    return { ok: false, headers: {}, errors: [`Use at most ${MAX_HEADER_COUNT} custom headers.`] };
  }

  const headers: Record<string, string> = {};
  const errors: string[] = [];
  for (const [rawName, rawValue] of entries) {
    const name = String(rawName).trim();
    const value = String(rawValue ?? "");
    if (!HEADER_NAME.test(name)) {
      errors.push(`Invalid header name: ${name || "(empty)"}`);
      continue;
    }
    if (FORBIDDEN_HEADERS.has(name.toLowerCase())) {
      errors.push(`Header "${name}" is not allowed.`);
      continue;
    }
    if (/[\r\n\0]/.test(name) || /[\r\n\0]/.test(value)) {
      errors.push(`Header "${name}" contains invalid line breaks.`);
      continue;
    }
    if (value.length > 2048) {
      errors.push(`Header "${name}" is too long.`);
      continue;
    }
    headers[name] = value;
  }
  return { ok: errors.length === 0, headers, errors };
}

export function hasHeader(headers: Record<string, string>, name: string): boolean {
  const target = String(name).toLowerCase();
  return Object.keys(headers || {}).some((key) => key.toLowerCase() === target);
}

export interface BuildHeadersOptions {
  provider?: Provider | null;
  apiKey?: string;
  extraHeaders?: Record<string, string>;
}

/** Merge base headers, user overrides and the provider's credential. */
export function buildHeaders({ provider, apiKey = "", extraHeaders = {} }: BuildHeadersOptions = {}): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  for (const [name, value] of Object.entries(extraHeaders || {})) {
    headers[name] = value;
  }

  const key = String(apiKey || "").trim();
  const authHeader = provider?.keyHeader || "Authorization";
  const prefix = provider?.keyPrefix ?? "Bearer ";
  const userSuppliedAuth = hasHeader(headers, authHeader) || hasHeader(headers, "Authorization") || hasHeader(headers, "x-api-key");
  if (key && provider?.auth !== "none" && !userSuppliedAuth) {
    headers[authHeader] = `${authHeader.toLowerCase() === "authorization" ? prefix : ""}${key}`;
  }
  return headers;
}

export function joinUrl(baseUrl: string, path?: string): string {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!base) throw new Error("The provider has no base URL.");
  if (!path) return base;
  if (/^https?:\/\//i.test(path)) return path;
  return `${base}/${String(path).replace(/^\/+/, "")}`;
}

export interface ChatRequestOptions {
  provider: Provider;
  apiKey?: string;
  model: string;
  messages: unknown[];
  tools?: readonly ToolDefinition[];
  stream?: boolean;
  temperature?: number;
  maxTokens?: number;
  extraHeaders?: Record<string, string>;
}

export interface ChatRequestBody {
  model: string;
  messages: unknown[];
  stream: boolean;
  tools?: readonly ToolDefinition[];
  temperature?: number;
  max_tokens?: number;
}

export function buildChatRequest({
  provider,
  apiKey = "",
  model,
  messages,
  tools = [],
  stream = false,
  temperature,
  maxTokens,
  extraHeaders = {},
}: ChatRequestOptions): { url: string; headers: Record<string, string>; body: ChatRequestBody } {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error("At least one message is required.");
  }
  if (!String(model || "").trim()) throw new Error("Choose a model before sending.");

  const body: ChatRequestBody = {
    model: String(model).trim(),
    messages,
    stream: Boolean(stream),
  };
  if (Array.isArray(tools) && tools.length > 0) body.tools = tools;
  if (typeof temperature === "number" && Number.isFinite(temperature)) body.temperature = Math.max(0, Math.min(2, temperature));
  if (typeof maxTokens === "number" && Number.isFinite(maxTokens) && maxTokens > 0) body.max_tokens = Math.round(maxTokens);

  return {
    url: joinUrl(provider.baseUrl, provider.chatPath ?? "/chat/completions"),
    headers: buildHeaders({ provider, apiKey, extraHeaders }),
    body,
  };
}

export function buildModelsRequest({ provider, apiKey = "", extraHeaders = {} }: BuildHeadersOptions & { provider: Provider }): { url: string; headers: Record<string, string> } {
  const url = provider.modelsUrl || joinUrl(provider.baseUrl, provider.modelsPath ?? "/models");
  return { url, headers: buildHeaders({ provider, apiKey, extraHeaders }) };
}

/** Normalise the many shapes an OpenAI-compatible /models endpoint may return. */
export function listModelIds(data: unknown): string[] {
  const record = data as { data?: unknown } | null;
  const items = Array.isArray(data) ? data : record?.data;
  if (!Array.isArray(items)) return [];
  return items
    .map((item: unknown) => {
      if (typeof item === "string") return item;
      const entry = item as { id?: unknown; name?: unknown } | null;
      return typeof entry?.id === "string" ? entry.id : typeof entry?.name === "string" ? entry.name : "";
    })
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim());
}

export interface ImageUrlOptions {
  prompt?: string;
  width?: number;
  height?: number;
  seed?: string | number;
  model?: string;
  safe?: boolean;
  nologo?: boolean;
  enhance?: boolean;
}

export function buildImageUrl({
  prompt,
  width = 1024,
  height = 1024,
  seed,
  model = "",
  safe = true,
  nologo = true,
  enhance = false,
}: ImageUrlOptions = {}): string {
  const text = String(prompt || "").trim();
  if (!text) throw new Error("Describe the image you want to generate.");
  const clampDimension = (value: number | undefined, fallback: number): number => {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return fallback;
    return Math.min(2048, Math.max(16, number));
  };
  const params = new URLSearchParams({
    width: String(clampDimension(width, 1024)),
    height: String(clampDimension(height, 1024)),
  });
  if (Number.isFinite(Number(seed)) && String(seed).trim() !== "") params.set("seed", String(Math.trunc(Number(seed))));
  if (model) params.set("model", model);
  params.set("nologo", nologo ? "true" : "false");
  params.set("safe", safe ? "true" : "false");
  if (enhance) params.set("enhance", "true");
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(text)}?${params.toString()}`;
}

/** Replace known secrets in a string before it is shown in logs or the UI. */
export function redactSecrets(text: unknown, secrets: readonly string[] = []): string {
  let output = String(text ?? "");
  for (const secret of secrets) {
    const value = String(secret || "").trim();
    if (value.length >= 4) output = output.split(value).join("••••••••");
  }
  return output;
}

export function summarizeProvider(provider: Provider | null | undefined): string {
  if (!provider) return "";
  const auth = describeAuth(provider);
  if (provider.verified?.date) return `${auth} · checked ${provider.verified.date}`;
  return auth;
}

export function normalizeAuth(value: unknown): AuthPolicy {
  return value === "none" || value === "required" || value === "optional" ? value : "optional";
}
