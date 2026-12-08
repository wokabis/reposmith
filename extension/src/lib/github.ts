/**
 * GitHub REST API client for RepoSmith.
 *
 * Design notes:
 *  - Pure helpers (URL building, base64, tree shaping, error mapping) are exported
 *    separately so they can be unit tested without a network.
 *  - The token is only ever attached to requests to api.github.com. Error objects
 *    never contain the token or the Authorization header.
 *  - Commits use the Git Data API so several files can be committed atomically.
 */

import type {
  BranchInfo, CommitResult, GithubUser, RateLimit, RepoFile, RepoFileEntry, RepoSummary,
  RepoTree, RequestOptions, StagedChange,
} from "../types.js";

const DEFAULT_BASE_URL = "https://api.github.com";
const API_VERSION = "2022-11-28";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

interface HeadersLike {
  get?: (name: string) => string | null;
  [key: string]: unknown;
}

export interface GithubErrorDetails {
  status?: number | null;
  rateLimit?: RateLimit | null;
  docsUrl?: string | null;
  cause?: unknown;
}

export class GithubError extends Error {
  readonly code: string;
  readonly status: number | null;
  readonly rateLimit: RateLimit | null;
  readonly docsUrl: string | null;
  override readonly cause: unknown;

  constructor(code: string, message: string, details: GithubErrorDetails = {}) {
    super(message);
    this.name = "GithubError";
    this.code = code;
    this.status = details.status ?? null;
    this.rateLimit = details.rateLimit ?? null;
    this.docsUrl = details.docsUrl ?? null;
    this.cause = details.cause;
  }
}

export function headerGet(response: unknown, name: string): string | null {
  const headers = (response as { headers?: HeadersLike } | null)?.headers;
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const direct = headers[name] ?? headers[name.toLowerCase()];
  return typeof direct === "string" ? direct : null;
}

export function encodePath(path: string): string {
  return String(path)
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function encodeBranch(branch: string): string {
  return String(branch)
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function joinUrl(baseUrl: string, path?: string): string {
  if (!path) return baseUrl.replace(/\/+$/, "");
  if (/^https?:\/\//i.test(path)) return path;
  return `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export function decodeBase64Utf8(base64: unknown): string {
  const cleaned = String(base64 ?? "").replace(/\s+/g, "");
  const binary = typeof atob === "function"
    ? atob(cleaned)
    : Buffer.from(cleaned, "base64").toString("binary");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeUtf8Base64(text: unknown): string {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return typeof btoa === "function" ? btoa(binary) : Buffer.from(binary, "binary").toString("base64");
}

/** Flatten a `git/trees` response (recursive or not) into a list of file entries. */
export function flattenTree(treeResponse: unknown): RepoFileEntry[] {
  const record = treeResponse as { tree?: unknown } | null;
  const items = Array.isArray(record?.tree) ? record.tree : [];
  return items
    .map((item) => item as { type?: string; path?: string; mode?: string; size?: number; sha?: string })
    .filter((item) => item.type === "blob" && typeof item.path === "string")
    .map((item) => ({
      path: item.path as string,
      mode: item.mode ?? "100644",
      size: Number(item.size) || 0,
      sha: item.sha ?? null,
    }));
}

/** Shape staged changes into the `tree` payload expected by POST /git/trees. */
export function buildTreeEntries(changes: readonly StagedChange[]): Array<Record<string, unknown>> {
  return changes.map((change) => {
    const path = String(change.path || "");
    if (!path) throw new GithubError("VALIDATION", "A staged change is missing a path.");
    if (change.status === "deleted") {
      return { path, mode: change.mode || "100644", type: "blob", sha: null };
    }
    if (typeof change.content !== "string") {
      throw new GithubError("VALIDATION", `Staged change for ${path} has no text content.`);
    }
    return { path, mode: change.mode || "100644", type: "blob", content: change.content, encoding: "utf-8" };
  });
}

export function parseRateLimitHeaders(response: unknown): RateLimit {
  const read = (name: string): number | null => {
    const value = Number(headerGet(response, name));
    return Number.isFinite(value) && value > 0 ? value : null;
  };
  return {
    limit: read("x-ratelimit-limit"),
    remaining: read("x-ratelimit-remaining"),
    reset: read("x-ratelimit-reset"),
  };
}

export function parseScopesHeader(response: unknown): string[] | null {
  const value = headerGet(response, "x-oauth-scopes");
  if (!value) return null;
  return String(value).split(",").map((scope) => scope.trim()).filter(Boolean);
}

export function mapGithubError(status: number, body: unknown, rateLimit: RateLimit | null = null): GithubError {
  const payload = body as { message?: string; documentation_url?: string } | null;
  const message = payload?.message || "GitHub returned an unexpected response.";
  const docsUrl = payload?.documentation_url ?? null;
  const details: GithubErrorDetails = { status, rateLimit, docsUrl };
  if (status === 401) {
    return new GithubError("AUTH", "GitHub rejected the request. Check that your personal access token is valid and has not expired.", details);
  }
  if (status === 403) {
    if (rateLimit && rateLimit.remaining === 0) {
      return new GithubError("RATE_LIMIT", "GitHub API rate limit reached. Wait for the limit to reset or use a token with a higher limit.", details);
    }
    return new GithubError("FORBIDDEN", message || "GitHub denied the request. Your token may be missing a required scope.", details);
  }
  if (status === 404) {
    return new GithubError("NOT_FOUND", "Not found. Check the repository, branch and path, and confirm your token can access them.", details);
  }
  if (status === 422) {
    return new GithubError("VALIDATION", message || "GitHub rejected the request as invalid.", details);
  }
  if (status === 451) {
    return new GithubError("FORBIDDEN", "GitHub blocked this request for legal reasons.", details);
  }
  if (status >= 500) {
    return new GithubError("SERVER", "GitHub is having trouble right now. Please try again in a moment.", details);
  }
  return new GithubError("UNKNOWN", message, details);
}

export function toRepoSummary(repo: unknown): RepoSummary {
  const data = (repo ?? {}) as {
    owner?: { login?: string };
    name?: string;
    full_name?: string;
    private?: boolean;
    default_branch?: string;
    description?: string | null;
    html_url?: string;
    fork?: boolean;
    pushed_at?: string | null;
    stargazers_count?: number;
  };
  return {
    owner: data.owner?.login ?? "",
    name: data.name ?? "",
    fullName: data.full_name ?? `${data.owner?.login ?? ""}/${data.name ?? ""}`,
    private: Boolean(data.private),
    defaultBranch: data.default_branch || "main",
    description: data.description || "",
    htmlUrl: data.html_url || "",
    fork: Boolean(data.fork),
    pushedAt: data.pushed_at ?? null,
    stars: data.stargazers_count ?? null,
  };
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function validateRepoName(name: unknown): ValidationResult<string> {
  const value = String(name ?? "").trim();
  if (!value) return { ok: false, error: "Repository name is required." };
  if (value === "." || value === "..") return { ok: false, error: "That repository name is not allowed." };
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(value)) {
    return { ok: false, error: "Use 1-100 letters, numbers, dots, hyphens or underscores." };
  }
  return { ok: true, value };
}

export function validateBranchName(name: unknown): ValidationResult<string> {
  const branch = String(name ?? "").trim();
  if (!branch || !/^[\w./-]+$/.test(branch) || branch.startsWith("/") || branch.endsWith("/")) {
    return { ok: false, error: "Use a valid branch name such as feature/my-change." };
  }
  return { ok: true, value: branch };
}

export interface ClientOptions {
  token?: string;
  baseUrl?: string;
  fetchImpl?: FetchLike | null;
}

export function createClient(options: ClientOptions = {}): GithubClient {
  return new GithubClient(options);
}

export class GithubClient {
  token: string;
  baseUrl: string;
  fetchImpl: FetchLike | null;
  rateLimit: RateLimit | null = null;
  scopes: string[] | null = null;
  lastUser: GithubUser | null = null;

  constructor({ token = "", baseUrl = DEFAULT_BASE_URL, fetchImpl = null }: ClientOptions = {}) {
    this.token = String(token || "");
    this.baseUrl = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.fetchImpl = fetchImpl ?? (typeof fetch === "function" ? fetch.bind(globalThis) : null);
  }

  setToken(token: string): void {
    this.token = String(token || "");
  }

  authHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": API_VERSION,
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    return headers;
  }

  async request<T = unknown>(path: string, { method = "GET", body, headers = {}, signal }: RequestOptions = {}): Promise<T> {
    if (!this.fetchImpl) throw new GithubError("NETWORK", "No fetch implementation is available.");
    const url = /^https?:\/\//i.test(path) ? path : `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const init: RequestInit = {
      method,
      headers: { ...this.authHeaders(), ...headers },
      signal,
    };
    if (body !== undefined && body !== null && method !== "GET" && method !== "HEAD") {
      init.body = typeof body === "string" ? body : JSON.stringify(body);
      const requestHeaders = init.headers as Record<string, string>;
      if (!requestHeaders["Content-Type"]) requestHeaders["Content-Type"] = "application/json";
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, init);
    } catch (error) {
      const aborted = (error as { name?: string } | null)?.name === "AbortError";
      throw new GithubError(
        aborted ? "ABORTED" : "NETWORK",
        aborted ? "The GitHub request was cancelled." : "Could not reach api.github.com. Check your connection and the extension's site access.",
        { cause: error },
      );
    }

    const rateLimit = parseRateLimitHeaders(response);
    if (rateLimit.limit !== null) this.rateLimit = rateLimit;
    const scopes = parseScopesHeader(response);
    if (scopes) this.scopes = scopes;

    if (!response.ok) {
      let data: unknown = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      throw mapGithubError(response.status, data, rateLimit);
    }

    if (response.status === 204) return null as T;
    const contentType = headerGet(response, "content-type") ?? "";
    if (contentType.includes("json")) return (await response.json()) as T;
    return (await response.text()) as T;
  }

  // ---- Account ---------------------------------------------------------------

  async getAuthenticatedUser(): Promise<GithubUser> {
    const user = await this.request<{ login: string; name?: string; avatar_url?: string; html_url?: string }>("/user");
    this.lastUser = { login: user.login, name: user.name, avatarUrl: user.avatar_url, htmlUrl: user.html_url };
    return this.lastUser;
  }

  async getRateLimit(): Promise<{ core: RateLimit; search: RateLimit }> {
    const data = await this.request<{ resources?: Record<string, RateLimit> }>("/rate_limit");
    const pick = (resource: string): RateLimit => ({
      limit: data?.resources?.[resource]?.limit ?? null,
      remaining: data?.resources?.[resource]?.remaining ?? null,
      reset: data?.resources?.[resource]?.reset ?? null,
    });
    return { core: pick("core"), search: pick("search") };
  }

  // ---- Repositories ---------------------------------------------------------

  async listRepos({ perPage = 100, maxPages = 5, signal }: { perPage?: number; maxPages?: number; signal?: AbortSignal } = {}): Promise<RepoSummary[]> {
    const repos: RepoSummary[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
      const items = await this.request<unknown[]>(
        `/user/repos?per_page=${perPage}&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`,
        { signal },
      );
      if (!Array.isArray(items)) break;
      repos.push(...items.map(toRepoSummary));
      if (items.length < perPage) break;
    }
    return repos;
  }

  async searchRepos(query: string, { perPage = 20, signal }: { perPage?: number; signal?: AbortSignal } = {}): Promise<RepoSummary[]> {
    const trimmed = String(query || "").trim();
    if (!trimmed) return [];
    const data = await this.request<{ items?: unknown[] }>(
      `/search/repositories?q=${encodeURIComponent(trimmed)}&per_page=${perPage}&sort=stars&order=desc`,
      { signal },
    );
    return (data?.items ?? []).map(toRepoSummary);
  }

  async getRepo(owner: string, repo: string): Promise<RepoSummary> {
    const data = await this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
    return toRepoSummary(data);
  }

  async createRepo({ name, description = "", isPrivate = false, autoInit = true }: { name: string; description?: string; isPrivate?: boolean; autoInit?: boolean }): Promise<RepoSummary> {
    const validation = validateRepoName(name);
    if (!validation.ok) throw new GithubError("VALIDATION", validation.error);
    const data = await this.request("/user/repos", {
      method: "POST",
      body: {
        name: validation.value,
        description: String(description || "").slice(0, 350),
        private: Boolean(isPrivate),
        auto_init: Boolean(autoInit),
      },
    });
    return toRepoSummary(data);
  }

  async listBranches(owner: string, repo: string, { signal }: { signal?: AbortSignal } = {}): Promise<BranchInfo[]> {
    const data = await this.request<Array<{ name: string; commit?: { sha?: string }; protected?: boolean }>>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`,
      { signal },
    );
    return (data ?? []).map((branch) => ({
      name: branch.name,
      sha: branch.commit?.sha ?? null,
      protected: Boolean(branch.protected),
    }));
  }

  // ---- Git data -------------------------------------------------------------

  async getRef(owner: string, repo: string, branch: string): Promise<{ object?: { sha?: string } }> {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeBranch(branch)}`);
  }

  async getCommit(owner: string, repo: string, sha: string): Promise<{ tree?: { sha?: string }; html_url?: string }> {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits/${encodeURIComponent(sha)}`);
  }

  async getTree(owner: string, repo: string, sha: string, { recursive = true, signal }: { recursive?: boolean; signal?: AbortSignal } = {}): Promise<RepoTree> {
    const suffix = recursive ? "?recursive=1" : "";
    const data = await this.request<{ sha?: string; truncated?: boolean; tree?: unknown[] }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(sha)}${suffix}`,
      { signal },
    );
    return {
      sha: data?.sha ?? null,
      truncated: Boolean(data?.truncated),
      files: flattenTree(data),
    };
  }

  async createBranch(owner: string, repo: string, { name, sha }: { name: string; sha: string }): Promise<string> {
    const validation = validateBranchName(name);
    if (!validation.ok) throw new GithubError("VALIDATION", validation.error);
    await this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs`, {
      method: "POST",
      body: { ref: `refs/heads/${validation.value}`, sha },
    });
    return validation.value;
  }

  async createBlob(owner: string, repo: string, { content, encoding = "utf-8" }: { content: string; encoding?: string }): Promise<{ sha: string }> {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs`, {
      method: "POST",
      body: { content, encoding },
    });
  }

  async createTree(owner: string, repo: string, { baseTree, tree }: { baseTree: string; tree: Array<Record<string, unknown>> }): Promise<{ sha: string }> {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees`, {
      method: "POST",
      body: { base_tree: baseTree, tree },
    });
  }

  async createCommit(owner: string, repo: string, { message, tree, parents, author = null }: { message: string; tree: string; parents: string[]; author?: { name: string; email: string } | null }): Promise<{ sha: string; html_url?: string }> {
    const body: Record<string, unknown> = { message: String(message || ""), tree, parents };
    if (author?.name) body.author = { name: author.name, email: author.email };
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits`, {
      method: "POST",
      body,
    });
  }

  async updateRef(owner: string, repo: string, branch: string, sha: string): Promise<unknown> {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs/heads/${encodeBranch(branch)}`, {
      method: "PATCH",
      body: { sha, force: false },
    });
  }

  // ---- Files ----------------------------------------------------------------

  async getBlobBase64(owner: string, repo: string, sha: string): Promise<{ content: string; encoding: string; size: number }> {
    const data = await this.request<{ content?: string; encoding?: string; size?: number }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${encodeURIComponent(sha)}`,
    );
    return { content: data.content || "", encoding: data.encoding || "base64", size: data.size || 0 };
  }

  /**
   * Fetch a single file. Binary files keep their base64 payload for previewing;
   * text files are decoded to UTF-8. Falls back to the blob API for files larger
   * than the 1 MB contents-API limit.
   */
  async getFile(owner: string, repo: string, { path, ref, signal }: { path: string; ref?: string; signal?: AbortSignal }): Promise<RepoFile> {
    const clean = String(path || "");
    if (!clean) throw new GithubError("VALIDATION", "A file path is required.");
    const query = ref ? `?ref=${encodeURIComponent(ref)}` : "";
    const data = await this.request<{
      type?: string; sha: string; size?: number; content?: string; encoding?: string;
    } | unknown[]>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodePath(clean)}${query}`,
      { signal },
    );
    if (Array.isArray(data) || (data as { type?: string }).type === "dir") {
      throw new GithubError("VALIDATION", "That path is a folder, not a file.");
    }
    const file = data as { type?: string; sha: string; size?: number; content?: string; encoding?: string };
    if (file.type !== "file") {
      throw new GithubError("NOT_FOUND", "That path is not a file.");
    }

    const binary = /\.(png|jpe?g|gif|webp|avif|bmp|ico|tiff?|woff2?|ttf|otf|eot|mp[34]|webm|ogg|wav|pdf|zip|gz|tgz|7z|rar|wasm)$/i.test(clean);
    let payload = file.content || "";
    let encoding = file.encoding || "";

    if ((!payload && (file.size ?? 0) > 0) || encoding === "none") {
      const blob = await this.getBlobBase64(owner, repo, file.sha);
      payload = blob.content;
      encoding = blob.encoding;
    }

    if (binary) {
      return { path: clean, sha: file.sha, size: file.size ?? 0, content: payload.replace(/\s+/g, ""), encoding: "base64", binary: true };
    }

    try {
      return { path: clean, sha: file.sha, size: file.size ?? 0, content: decodeBase64Utf8(payload), encoding: "utf-8", binary: false };
    } catch (error) {
      throw new GithubError("DECODE", "GitHub returned file content that could not be decoded.", { cause: error });
    }
  }

  /**
   * Commit several staged changes atomically through the Git Data API.
   */
  async commitChanges(owner: string, repo: string, { branch, message, changes, newBranch = "" }: { branch: string; message: string; changes: readonly StagedChange[]; newBranch?: string }): Promise<CommitResult> {
    const entries = Array.isArray(changes) ? changes : [];
    if (entries.length === 0) throw new GithubError("VALIDATION", "Nothing to commit.");
    const cleanMessage = String(message || "").trim();
    if (!cleanMessage) throw new GithubError("VALIDATION", "A commit message is required.");
    if (entries.length > 100) throw new GithubError("VALIDATION", "Commit at most 100 files at once.");

    const ref = await this.getRef(owner, repo, branch);
    const baseCommitSha = ref?.object?.sha;
    if (!baseCommitSha) throw new GithubError("NOT_FOUND", `Branch "${branch}" was not found.`);
    const baseCommit = await this.getCommit(owner, repo, baseCommitSha);
    const baseTreeSha = baseCommit?.tree?.sha;
    if (!baseTreeSha) throw new GithubError("UNKNOWN", "GitHub did not return the base tree.");

    const targetBranch = newBranch ? await this.createBranch(owner, repo, { name: newBranch, sha: baseCommitSha }) : branch;

    const tree: Array<Record<string, unknown>> = [];
    for (const change of entries) {
      if (!change.path) throw new GithubError("VALIDATION", "A staged change is missing a path.");
      if (change.status === "deleted") {
        tree.push({ path: change.path, mode: change.mode || "100644", type: "blob", sha: null });
        continue;
      }
      if (typeof change.content !== "string") {
        throw new GithubError("VALIDATION", `Staged change for ${change.path} has no content.`);
      }
      const blob = await this.createBlob(owner, repo, { content: change.content, encoding: "utf-8" });
      tree.push({ path: change.path, mode: change.mode || "100644", type: "blob", sha: blob.sha });
    }

    const createdTree = await this.createTree(owner, repo, { baseTree: baseTreeSha, tree });
    const commit = await this.createCommit(owner, repo, { message: cleanMessage, tree: createdTree.sha, parents: [baseCommitSha] });
    await this.updateRef(owner, repo, targetBranch, commit.sha);

    return {
      sha: commit.sha,
      branch: targetBranch,
      htmlUrl: commit.html_url || `https://github.com/${owner}/${repo}/commit/${commit.sha}`,
      files: entries.map((entry) => ({ path: entry.path, status: entry.status })),
    };
  }
}
