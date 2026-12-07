/**
 * Settings and credential storage.
 *
 * Credentials live in `chrome.storage.local` (never `sync`, never in a repo,
 * never in exported config). The extension talks to GitHub and AI providers
 * directly from the browser; there is no application backend.
 */

export const SETTINGS_KEY = "reposmith.settings.v1";
export const SECRETS_KEY = "reposmith.secrets.v1";
export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  theme: "dark",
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
});

export const DEFAULT_SECRETS = Object.freeze({ githubToken: "", providerKeys: {} });

function getArea() {
  const api = globalThis.chrome?.storage?.local || globalThis.browser?.storage?.local;
  return api || null;
}

function callArea(method, ...args) {
  const area = getArea();
  if (!area) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    try {
      const result = area[method]?.(...args);
      if (result && typeof result.then === "function") {
        result.then(resolve, reject);
        return;
      }
      // Callback-style fallback (older Firefox builds).
      const callback = args[args.length - 1];
      if (typeof callback === "function") return;
      resolve(null);
    } catch (error) {
      reject(error);
    }
  });
}

export async function readKey(key, fallback) {
  const area = getArea();
  if (!area) return fallback;
  const result = await callArea("get", key);
  return result && Object.prototype.hasOwnProperty.call(result, key) ? result[key] : fallback;
}

export async function writeKey(key, value) {
  await callArea("set", { [key]: value });
  return value;
}

export async function removeKey(key) {
  await callArea("remove", key);
}

export async function clearStorageArea() {
  await callArea("clear");
}

// ---- Validation ---------------------------------------------------------------

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/;

export function isAllowedEndpoint(url) {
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

export function sanitizeCustomProviders(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((provider) => provider && typeof provider === "object")
    .slice(0, 20)
    .map((provider, index) => {
      const baseUrl = String(provider.baseUrl || "").trim();
      const keyHeader = HEADER_NAME.test(String(provider.keyHeader || "")) ? String(provider.keyHeader) : "Authorization";
      return {
        id: String(provider.id || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 48) || `custom-${index + 1}`,
        name: String(provider.name || "Custom endpoint").slice(0, 60),
        baseUrl: isAllowedEndpoint(baseUrl) ? baseUrl.slice(0, 500) : "",
        chatPath: typeof provider.chatPath === "string" && provider.chatPath.startsWith("/") ? provider.chatPath.slice(0, 200) : "/chat/completions",
        modelsPath: typeof provider.modelsPath === "string" && provider.modelsPath.startsWith("/") ? provider.modelsPath.slice(0, 200) : "/models",
        auth: ["none", "optional", "required"].includes(provider.auth) ? provider.auth : "optional",
        keyHeader,
        keyPrefix: typeof provider.keyPrefix === "string" ? provider.keyPrefix.slice(0, 40) : "Bearer ",
        models: Array.isArray(provider.models) ? provider.models.filter((model) => typeof model === "string").slice(0, 200) : [],
        defaultModel: String(provider.defaultModel || "").slice(0, 120),
        docsUrl: /^https?:\/\//i.test(String(provider.docsUrl || "")) ? String(provider.docsUrl).slice(0, 300) : "",
        notes: String(provider.notes || "").slice(0, 500),
      };
    })
    .filter((provider) => provider.baseUrl);
}

export function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function mergeSettings(base, patch = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...(base || {}), ...(patch || {}) };
  merged.schemaVersion = SCHEMA_VERSION;
  merged.theme = merged.theme === "light" ? "light" : "dark";
  merged.fontSize = clampNumber(merged.fontSize, 10, 24, 13);
  merged.tabSize = clampNumber(merged.tabSize, 1, 8, 2);
  merged.previewMode = ["split", "editor", "preview"].includes(merged.previewMode) ? merged.previewMode : "split";
  merged.temperature = clampNumber(merged.temperature, 0, 2, 0.2);
  merged.maxTokens = clampNumber(merged.maxTokens, 1, 128000, 2048);
  merged.imageWidth = clampNumber(merged.imageWidth, 16, 2048, 1024);
  merged.imageHeight = clampNumber(merged.imageHeight, 16, 2048, 1024);
  merged.cacheMaxAgeMinutes = clampNumber(merged.cacheMaxAgeMinutes, 0, 1440, 30);
  merged.lastRepo = String(merged.lastRepo || "").slice(0, 200);
  merged.lastBranch = String(merged.lastBranch || "").slice(0, 200);
  merged.providerId = String(merged.providerId || "pollinations").slice(0, 60);
  merged.providerModel = String(merged.providerModel || "").slice(0, 120);
  merged.systemPrompt = String(merged.systemPrompt || "").slice(0, 8000);
  merged.imageSeed = String(merged.imageSeed || "").slice(0, 32);
  merged.customProviders = sanitizeCustomProviders(merged.customProviders);
  for (const key of ["wordWrap", "autoCloseBrackets", "wysiwygDefault", "toolsEnabled", "streamEnabled", "includeOpenFile", "confirmCommits"]) {
    merged[key] = Boolean(merged[key]);
  }
  return merged;
}

// ---- Public API ---------------------------------------------------------------

export async function loadSettings() {
  const stored = await readKey(SETTINGS_KEY, null);
  return mergeSettings(stored || {});
}

export async function saveSettings(patch) {
  const current = await loadSettings();
  const next = mergeSettings(current, patch);
  await writeKey(SETTINGS_KEY, next);
  return next;
}

export async function loadSecrets() {
  const stored = await readKey(SECRETS_KEY, null);
  return {
    githubToken: String(stored?.githubToken || ""),
    providerKeys: stored?.providerKeys && typeof stored.providerKeys === "object" ? { ...stored.providerKeys } : {},
  };
}

export async function saveSecrets(patch) {
  const current = await loadSecrets();
  const providerKeys = { ...current.providerKeys };
  if (patch?.providerKeys && typeof patch.providerKeys === "object") {
    for (const [providerId, value] of Object.entries(patch.providerKeys)) {
      const key = String(value || "").trim();
      if (key) providerKeys[providerId] = key;
      else delete providerKeys[providerId];
    }
  }
  const next = {
    githubToken: patch && Object.prototype.hasOwnProperty.call(patch, "githubToken")
      ? String(patch.githubToken || "").trim()
      : current.githubToken,
    providerKeys,
  };
  await writeKey(SECRETS_KEY, next);
  return next;
}

export async function clearSecrets() {
  await writeKey(SECRETS_KEY, { githubToken: "", providerKeys: {} });
}

export function maskSecret(value) {
  const text = String(value || "");
  if (!text) return "";
  if (text.length <= 4) return "••••";
  return `••••••••${text.slice(-4)}`;
}

/** Export settings without any credential material. */
export function exportConfig(settings) {
  const merged = mergeSettings(settings || {});
  const allowed = new Set([...Object.keys(DEFAULT_SETTINGS), "schemaVersion"]);
  const safe = {};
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

export function importConfig(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text || ""));
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  const source = parsed?.settings && typeof parsed.settings === "object" ? parsed.settings : parsed;
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return { ok: false, error: "That file does not contain RepoSmith settings." };
  }
  const cleaned = { ...source };
  delete cleaned.githubToken;
  delete cleaned.providerKeys;
  delete cleaned.secrets;
  return { ok: true, settings: mergeSettings({}, cleaned) };
}

export async function estimateStorage() {
  try {
    if (globalThis.navigator?.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      return { usage: estimate.usage || 0, quota: estimate.quota || 0 };
    }
  } catch {
    /* ignore */
  }
  return { usage: 0, quota: 0 };
}
