/**
 * Settings and credential storage.
 *
 * Credentials live in `chrome.storage.local` (never `sync`, never in a repo,
 * never in exported config). The extension talks to GitHub and AI providers
 * directly from the browser; there is no application backend.
 */

import type { CustomProviderConfig, Secrets, Settings, Theme } from "../types.js";
import { invoke, storageArea } from "./chrome.js";
import { clamp } from "./paths.js";
import { normalizeAuth } from "./providers.js";

export const SETTINGS_KEY = "reposmith.settings.v1";
export const SECRETS_KEY = "reposmith.secrets.v1";
export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  theme: "dark",
  density: "comfortable",
  fontSize: 13,
  tabSize: 2,
  wordWrap: false,
  autoCloseBrackets: true,
  previewMode: "split",
  wysiwygDefault: false,
  lastRepo: "",
  lastBranch: "",
  providerId: "pollinations",
  providerModel: "",
  temperature: 0.2,
  maxTokens: 2048,
  systemPrompt:
    "You are a careful senior engineer working inside a browser-based GitHub editor. Be concise, prefer complete file contents when asked to write code, and never invent repository content you have not read.",
  toolsEnabled: true,
  streamEnabled: true,
  includeOpenFile: true,
  customProviders: [],
  extraHeaders: "{}",
  imageWidth: 1024,
  imageHeight: 1024,
  imageSeed: "",
  confirmCommits: true,
  cacheMaxAgeMinutes: 30,
  sidebarWidth: 268,
  copilotWidth: 372,
});

export const DEFAULT_SECRETS: Readonly<Secrets> = Object.freeze({ githubToken: "", providerKeys: {} });

function area(): ReturnType<typeof storageArea> {
  return storageArea();
}

export async function readKey(key: string): Promise<unknown> {
  const local = area();
  if (!local) return null;
  const result = await invoke<Record<string, unknown>>(local.get, local, key);
  return result && Object.prototype.hasOwnProperty.call(result, key) ? result[key] : null;
}

export async function writeKey(key: string, value: unknown): Promise<unknown> {
  const local = area();
  if (!local) return value;
  await invoke(local.set, local, { [key]: value });
  return value;
}

export async function removeKey(key: string): Promise<void> {
  const local = area();
  if (local) await invoke(local.remove, local, key);
}

export async function clearStorageArea(): Promise<void> {
  const local = area();
  if (local) await invoke(local.clear, local);
}

// ---- Validation ---------------------------------------------------------------

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/;

export function isAllowedEndpoint(url: string): boolean {
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol === "https:") return true;
    if (parsed.protocol === "http:") {
      return ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname);
    }
    return false;
  } catch {
    return false;
  }
}

export function sanitizeCustomProviders(list: unknown): CustomProviderConfig[] {
  if (!Array.isArray(list)) return [];
  return (list as Array<Partial<CustomProviderConfig> | null>)
    .filter((provider): provider is Partial<CustomProviderConfig> => Boolean(provider) && typeof provider === "object")
    .slice(0, 20)
    .map((provider, index) => {
      const baseUrl = String(provider.baseUrl ?? "").trim();
      const keyHeader = HEADER_NAME.test(String(provider.keyHeader ?? "")) ? String(provider.keyHeader) : "Authorization";
      return {
        id: String(provider.id ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 48) || `custom-${index + 1}`,
        name: String(provider.name ?? "Custom endpoint").slice(0, 60),
        baseUrl: isAllowedEndpoint(baseUrl) ? baseUrl.slice(0, 500) : "",
        chatPath: typeof provider.chatPath === "string" && provider.chatPath.startsWith("/") ? provider.chatPath.slice(0, 200) : "/chat/completions",
        modelsPath: typeof provider.modelsPath === "string" && provider.modelsPath.startsWith("/") ? provider.modelsPath.slice(0, 200) : "/models",
        auth: normalizeAuth(provider.auth),
        keyHeader,
        keyPrefix: typeof provider.keyPrefix === "string" ? provider.keyPrefix.slice(0, 40) : "Bearer ",
        models: Array.isArray(provider.models) ? provider.models.filter((model): model is string => typeof model === "string").slice(0, 200) : [],
        defaultModel: String(provider.defaultModel ?? "").slice(0, 120),
        docsUrl: /^https?:\/\//i.test(String(provider.docsUrl ?? "")) ? String(provider.docsUrl).slice(0, 300) : "",
        notes: String(provider.notes ?? "").slice(0, 500),
      };
    })
    .filter((provider) => Boolean(provider.baseUrl));
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return clamp(number, min, max);
}

function normalizeTheme(value: unknown): Theme {
  return value === "light" || value === "system" ? value : "dark";
}

export function mergeSettings(base: Partial<Settings> | null | undefined, patch: Partial<Settings> = {}): Settings {
  const merged: Settings = { ...DEFAULT_SETTINGS, ...(base ?? {}), ...(patch ?? {}) };
  merged.schemaVersion = SCHEMA_VERSION;
  merged.theme = normalizeTheme(merged.theme);
  merged.density = merged.density === "compact" ? "compact" : "comfortable";
  merged.fontSize = clampNumber(merged.fontSize, 10, 24, 13);
  merged.tabSize = clampNumber(merged.tabSize, 1, 8, 2);
  merged.previewMode = ["split", "editor", "preview"].includes(merged.previewMode) ? merged.previewMode : "split";
  merged.temperature = clampNumber(merged.temperature, 0, 2, 0.2);
  merged.maxTokens = clampNumber(merged.maxTokens, 1, 128000, 2048);
  merged.imageWidth = clampNumber(merged.imageWidth, 16, 2048, 1024);
  merged.imageHeight = clampNumber(merged.imageHeight, 16, 2048, 1024);
  merged.cacheMaxAgeMinutes = clampNumber(merged.cacheMaxAgeMinutes, 0, 1440, 30);
  merged.sidebarWidth = clampNumber(merged.sidebarWidth, 220, 420, 268);
  merged.copilotWidth = clampNumber(merged.copilotWidth, 300, 560, 372);
  merged.lastRepo = String(merged.lastRepo || "").slice(0, 200);
  merged.lastBranch = String(merged.lastBranch || "").slice(0, 200);
  merged.providerId = String(merged.providerId || "pollinations").slice(0, 60);
  merged.providerModel = String(merged.providerModel || "").slice(0, 120);
  merged.systemPrompt = String(merged.systemPrompt || "").slice(0, 8000);
  merged.imageSeed = String(merged.imageSeed || "").slice(0, 32);
  merged.extraHeaders = String(merged.extraHeaders || "{}").slice(0, 4000);
  merged.customProviders = sanitizeCustomProviders(merged.customProviders);
  for (const key of ["wordWrap", "autoCloseBrackets", "wysiwygDefault", "toolsEnabled", "streamEnabled", "includeOpenFile", "confirmCommits"] as const) {
    merged[key] = Boolean(merged[key]);
  }
  return merged;
}

// ---- Public API ---------------------------------------------------------------

export async function loadSettings(): Promise<Settings> {
  const stored = await readKey(SETTINGS_KEY);
  return mergeSettings(stored && typeof stored === "object" ? (stored as Partial<Settings>) : {});
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings();
  const next = mergeSettings(current, patch);
  await writeKey(SETTINGS_KEY, next);
  return next;
}

export async function loadSecrets(): Promise<Secrets> {
  const stored = await readKey(SECRETS_KEY);
  const record = stored && typeof stored === "object" ? (stored as Partial<Secrets>) : null;
  return {
    githubToken: String(record?.githubToken || ""),
    providerKeys: record?.providerKeys && typeof record.providerKeys === "object" ? { ...record.providerKeys } : {},
  };
}

export interface SecretsPatch {
  githubToken?: string;
  providerKeys?: Record<string, string>;
}

export async function saveSecrets(patch: SecretsPatch): Promise<Secrets> {
  const current = await loadSecrets();
  const providerKeys: Record<string, string> = { ...current.providerKeys };
  if (patch.providerKeys && typeof patch.providerKeys === "object") {
    for (const [providerId, value] of Object.entries(patch.providerKeys)) {
      const key = String(value || "").trim();
      if (key) providerKeys[providerId] = key;
      else delete providerKeys[providerId];
    }
  }
  const next: Secrets = {
    githubToken: Object.prototype.hasOwnProperty.call(patch, "githubToken")
      ? String(patch.githubToken || "").trim()
      : current.githubToken,
    providerKeys,
  };
  await writeKey(SECRETS_KEY, next);
  return next;
}

export async function clearSecrets(): Promise<void> {
  await writeKey(SECRETS_KEY, { githubToken: "", providerKeys: {} });
}

export function maskSecret(value: unknown): string {
  const text = String(value || "");
  if (!text) return "";
  if (text.length <= 4) return "••••";
  return `••••••••${text.slice(-4)}`;
}

/** Export settings without any credential material. */
export function exportConfig(settings: Partial<Settings>): string {
  const merged = mergeSettings(settings);
  const allowed = new Set<string>([...Object.keys(DEFAULT_SETTINGS), "schemaVersion"]);
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(merged)) {
    if (allowed.has(key)) safe[key] = value;
  }
  return JSON.stringify(
    {
      app: "RepoSmith",
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      settings: safe,
    },
    null,
    2,
  );
}

export type ImportResult = { ok: true; settings: Settings } | { ok: false; error: string };

export function importConfig(text: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(text || ""));
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  const record = parsed as { settings?: unknown } | null;
  const source = record && typeof record === "object" && record.settings && typeof record.settings === "object"
    ? record.settings
    : parsed;
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return { ok: false, error: "That file does not contain RepoSmith settings." };
  }
  const cleaned: Record<string, unknown> = { ...(source as Record<string, unknown>) };
  delete cleaned.githubToken;
  delete cleaned.providerKeys;
  delete cleaned.secrets;
  return { ok: true, settings: mergeSettings(cleaned as Partial<Settings>) };
}

export async function estimateStorage(): Promise<{ usage: number; quota: number }> {
  try {
    const estimate = navigator.storage?.estimate;
    if (typeof estimate === "function") {
      const result = await estimate.call(navigator.storage);
      return { usage: result.usage ?? 0, quota: result.quota ?? 0 };
    }
  } catch {
    /* storage estimates are best-effort */
  }
  return { usage: 0, quota: 0 };
}
