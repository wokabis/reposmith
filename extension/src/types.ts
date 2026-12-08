/**
 * Shared domain types.
 *
 * These are the contracts between the GitHub client, the local workspace, the
 * AI transport and the UI. They are intentionally free of DOM and browser API
 * types so the same modules can run in the extension, in tests and in a worker.
 */

export type Theme = "dark" | "light" | "system";
export type Density = "comfortable" | "compact";
export type PreviewMode = "editor" | "split" | "preview";
export type AuthPolicy = "none" | "optional" | "required";
export type ChangeStatus = "added" | "modified" | "deleted";
export type FileEncoding = "utf-8" | "base64";

/** A user-defined OpenAI-compatible endpoint. */
export interface CustomProviderConfig {
  id: string;
  name: string;
  baseUrl: string;
  chatPath: string;
  modelsPath: string;
  auth: AuthPolicy;
  keyHeader: string;
  keyPrefix: string;
  models: string[];
  defaultModel: string;
  docsUrl: string;
  notes: string;
}

export interface Settings {
  schemaVersion: number;
  theme: Theme;
  density: Density;
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  autoCloseBrackets: boolean;
  previewMode: PreviewMode;
  wysiwygDefault: boolean;
  lastRepo: string;
  lastBranch: string;
  providerId: string;
  providerModel: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  toolsEnabled: boolean;
  streamEnabled: boolean;
  includeOpenFile: boolean;
  customProviders: CustomProviderConfig[];
  extraHeaders: string;
  imageWidth: number;
  imageHeight: number;
  imageSeed: string;
  confirmCommits: boolean;
  cacheMaxAgeMinutes: number;
  sidebarWidth: number;
  copilotWidth: number;
}

export interface Secrets {
  githubToken: string;
  providerKeys: Record<string, string>;
}

// ---- GitHub -----------------------------------------------------------------

export interface RepoSummary {
  owner: string;
  name: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  description: string;
  htmlUrl: string;
  fork: boolean;
  pushedAt: string | null;
  stars: number | null;
}

export interface RepoFileEntry {
  path: string;
  mode: string;
  size: number;
  sha: string | null;
}

export interface RepoTree {
  sha: string | null;
  truncated: boolean;
  files: RepoFileEntry[];
}

export interface RepoFile {
  path: string;
  sha: string | null;
  size: number;
  content: string;
  encoding: FileEncoding;
  binary: boolean;
}

export interface StagedChange {
  path: string;
  status: ChangeStatus;
  content?: string;
  mode?: string;
}

export interface CommitResult {
  sha: string;
  branch: string;
  htmlUrl: string;
  files: Array<{ path: string; status: string }>;
}

export interface RateLimit {
  limit: number | null;
  remaining: number | null;
  reset: number | null;
}

export interface GithubUser {
  login: string;
  name?: string | null;
  avatarUrl?: string | null;
  htmlUrl?: string | null;
}

export interface BranchInfo {
  name: string;
  sha: string | null;
  protected: boolean;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

// ---- Workspace --------------------------------------------------------------

export interface WorkspaceRecord {
  key: string;
  repo: string;
  owner: string;
  name: string;
  branch: string;
  private: boolean;
  defaultBranch: string;
  files: RepoFileEntry[];
  truncated: boolean;
  treeSha: string | null;
  cachedAt: number;
}

export interface WorkspaceState extends WorkspaceRecord {
  fullName: string;
  workspaceId: string;
  openedAt: number;
}

export interface WorkspaceSummary {
  owner: string;
  name: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  branch: string;
  fileCount: number;
  truncated: boolean;
  treeSha: string | null;
}

/** A staged change as persisted in IndexedDB. */
export interface StoredChange {
  key: string;
  workspace: string;
  repo: string;
  path: string;
  status: ChangeStatus;
  content: string;
  baseSha: string | null;
  mode: string;
  updatedAt: number;
}

export interface CachedFile {
  key: string;
  repo: string;
  branch: string;
  path: string;
  content: string;
  sha: string | null;
  size: number;
  encoding: FileEncoding;
  binary: boolean;
  language: string;
  staged?: boolean;
  cachedAt: number;
}

export interface LoadedFile extends CachedFile {
  fromCache: boolean;
}

export interface SearchResult {
  path: string;
  line: number | null;
  preview: string;
  match: "name" | "content";
}

// ---- AI ---------------------------------------------------------------------

export type ChatRole = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ChatMessage {
  role: ChatRole;
  content: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, { type: string; description: string }>;
      required?: string[];
    };
  };
}

export interface ToolUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface ChatCompletion {
  content: string;
  toolCalls: ToolCall[];
  finishReason: string;
  usage: ToolUsage | null;
  model: string;
  raw: unknown;
}

export interface AgentResult {
  content: string;
  messages: ChatMessage[];
  steps: number;
  truncated: boolean;
  usage?: ToolUsage | null;
}

export interface ToolContext {
  listFiles(options: { path: string; recursive: boolean }): Promise<string[]>;
  readFile(options: { path: string }): Promise<RepoFile>;
  writeFile(options: { path: string; content: string }): Promise<void>;
  deleteFile(options: { path: string }): Promise<void>;
  searchFiles(options: { query: string; path: string; maxResults: number }): Promise<SearchResult[]>;
  repoInfo(): Promise<WorkspaceSummary | null>;
}

export interface Provider {
  id: string;
  name: string;
  badge?: string;
  baseUrl: string;
  chatPath?: string;
  modelsUrl?: string;
  modelsPath?: string;
  auth?: AuthPolicy;
  models?: string[];
  defaultModel?: string;
  docsUrl?: string;
  supports?: { tools?: boolean; streaming?: boolean; images?: boolean };
  imageEndpoint?: string;
  verified?: { date?: string; anonymousChat?: boolean; modelsEndpoint?: boolean; note?: string };
  notes?: string;
  keyHeader?: string;
  keyPrefix?: string;
}
