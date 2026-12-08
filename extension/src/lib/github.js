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

const DEFAULT_BASE_URL = "https://api.github.com";
const API_VERSION = "2022-11-28";

/**
 * @typedef {Object} GithubRequestOptions
 * @property {string} [method]
 * @property {unknown} [body]
 * @property {Record<string, string>} [headers]
 * @property {AbortSignal} [signal]
 */

/**
 * @typedef {Object} RepoSummary
 * @property {string} owner
 * @property {string} name
 * @property {string} fullName
 * @property {boolean} private
 * @property {string} defaultBranch
 * @property {string} description
 * @property {string} htmlUrl
 * @property {boolean} fork
 * @property {string|null} pushedAt
 * @property {number|null} stars
 */

/**
 * @typedef {Object} StagedChange
 * @property {string} path
 * @property {"added"|"modified"|"deleted"|string} status
 * @property {string} [content]
 * @property {string} [mode]
 */

export class GithubError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {{ status?: number|null, rateLimit?: any, docsUrl?: string|null, cause?: any }} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = "GithubError";
    this.code = code;
    this.status = details.status ?? null;
    this.rateLimit = details.rateLimit ?? null;
    this.docsUrl = details.docsUrl ?? null;
    this.cause = details.cause ?? undefined;
  }
}

/**
 * @param {any} response
 * @param {string} name
 * @returns {string|null}
 */
export function headerGet(response, name) {
  if (!response || !response.headers) return null;
  if (typeof response.headers.get === "function") return response.headers.get(name);
  return response.headers[name] ?? response.headers[name.toLowerCase()] ?? null;
}

export function encodePath(path) {
  return String(path)
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function encodeBranch(branch) {
  return String(branch)
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function joinUrl(baseUrl, path) {
  if (!path) return baseUrl.replace(/\/+$/, "");
  if (/^https?:\/\//i.test(path)) return path;
  return `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export function decodeBase64Utf8(base64) {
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

export function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return typeof btoa === "function" ? btoa(binary) : Buffer.from(binary, "binary").toString("base64");
}

/** Flatten a `git/trees` response (recursive or not) into a list of file entries. */
/**
 * @param {any} treeResponse
 */
export function flattenTree(treeResponse) {
  const items = Array.isArray(treeResponse?.tree) ? treeResponse.tree : [];
  return items
    .filter((item) => item.type === "blob")
    .map((item) => ({
      path: item.path,
      mode: item.mode || "100644",
      size: Number(item.size) || 0,
      sha: item.sha || null,
    }));
}

/** Shape staged changes into the `tree` payload expected by POST /git/trees. */
/**
 * @param {StagedChange[]} changes
 */
export function buildTreeEntries(changes) {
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

export function parseRateLimitHeaders(response) {
  const read = (name) => {
    const value = Number(headerGet(response, name));
    return Number.isFinite(value) ? value : null;
  };
  return {
    limit: read("x-ratelimit-limit"),
    remaining: read("x-ratelimit-remaining"),
    reset: read("x-ratelimit-reset"),
  };
}

export function parseScopesHeader(response) {
  const value = headerGet(response, "x-oauth-scopes");
  if (!value) return null;
  return String(value).split(",").map((scope) => scope.trim()).filter(Boolean);
}

/**
 * @param {number} status
 * @param {any} body
 * @param {any} [rateLimit]
 * @returns {GithubError}
 */
export function mapGithubError(status, body, rateLimit = null) {
  const message = body?.message || "GitHub returned an unexpected response.";
  const docsUrl = body?.documentation_url || null;
  const details = { status, rateLimit, docsUrl };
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

/**
 * @param {any} repo
 * @returns {RepoSummary}
 */
export function toRepoSummary(repo) {
  return {
    owner: repo.owner?.login ?? "",
    name: repo.name ?? "",
    fullName: repo.full_name ?? `${repo.owner?.login ?? ""}/${repo.name ?? ""}`,
    private: Boolean(repo.private),
    defaultBranch: repo.default_branch || "main",
    description: repo.description || "",
    htmlUrl: repo.html_url || "",
    fork: Boolean(repo.fork),
    pushedAt: repo.pushed_at || null,
    stars: repo.stargazers_count ?? null,
  };
}

export function validateRepoName(name) {
  const value = String(name ?? "").trim();
  if (!value) return { ok: false, error: "Repository name is required." };
  if (value === "." || value === "..") return { ok: false, error: "That repository name is not allowed." };
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(value)) {
    return { ok: false, error: "Use 1-100 letters, numbers, dots, hyphens or underscores." };
  }
  return { ok: true, value };
}

/**
 * @param {{ token?: string, baseUrl?: string, fetchImpl?: any }} [options]
 * @returns {GithubClient}
 */
export function createClient(options = {}) {
  return new GithubClient(options);
}

export class GithubClient {
  /**
   * @param {{ token?: string, baseUrl?: string, fetchImpl?: any }} [options]
   */
  constructor({ token = "", baseUrl = DEFAULT_BASE_URL, fetchImpl = null } = {}) {
    this.token = String(token || "");
    this.baseUrl = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.fetchImpl = fetchImpl || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    this.rateLimit = null;
    this.scopes = null;
    this.lastUser = null;
  }

  setToken(token) {
    this.token = String(token || "");
  }

  authHeaders() {
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": API_VERSION,
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    return headers;
  }

  /**
   * @param {string} path
   * @param {GithubRequestOptions} [options]
   * @returns {Promise<any>}
   */
  async request(path, { method = "GET", body, headers = {}, signal } = {}) {
    if (!this.fetchImpl) throw new GithubError("NETWORK", "No fetch implementation is available.");
    const url = /^https?:\/\//i.test(path) ? path : `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const init = {
      method,
      headers: { ...this.authHeaders(), ...headers },
      signal,
    };
    if (body !== undefined && body !== null && method !== "GET" && method !== "HEAD") {
      init.body = typeof body === "string" ? body : JSON.stringify(body);
      if (!init.headers["Content-Type"]) init.headers["Content-Type"] = "application/json";
    }

    let response;
    try {
      response = await this.fetchImpl(url, init);
    } catch (error) {
      const aborted = error?.name === "AbortError";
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
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      throw mapGithubError(response.status, data, rateLimit);
    }

    if (response.status === 204) return null;
    const contentType = headerGet(response, "content-type") || "";
    if (contentType.includes("json")) return response.json();
    return response.text();
  }

  // ---- Account ---------------------------------------------------------------

  async getAuthenticatedUser() {
    const user = await this.request("/user");
    this.lastUser = { login: user.login, name: user.name, avatarUrl: user.avatar_url, htmlUrl: user.html_url };
    return this.lastUser;
  }

  async getRateLimit() {
    const data = await this.request("/rate_limit");
    const pick = (resource) => ({
      limit: data?.resources?.[resource]?.limit ?? null,
      remaining: data?.resources?.[resource]?.remaining ?? null,
      reset: data?.resources?.[resource]?.reset ?? null,
    });
    return { core: pick("core"), search: pick("search") };
  }

  // ---- Repositories ---------------------------------------------------------

  /**
   * @param {{ perPage?: number, maxPages?: number, signal?: AbortSignal }} [options]
   * @returns {Promise<RepoSummary[]>}
   */
  async listRepos({ perPage = 100, maxPages = 5, signal } = {}) {
    const repos = [];
    for (let page = 1; page <= maxPages; page += 1) {
      const items = await this.request(
        `/user/repos?per_page=${perPage}&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`,
        { signal },
      );
      if (!Array.isArray(items)) break;
      repos.push(...items);
      if (items.length < perPage) break;
    }
    return repos.map(toRepoSummary);
  }

  /**
   * @param {string} query
   * @param {{ perPage?: number, signal?: AbortSignal }} [options]
   * @returns {Promise<RepoSummary[]>}
   */
  async searchRepos(query, { perPage = 20, signal } = {}) {
    const trimmed = String(query || "").trim();
    if (!trimmed) return [];
    const data = await this.request(
      `/search/repositories?q=${encodeURIComponent(trimmed)}&per_page=${perPage}&sort=stars&order=desc`,
      { signal },
    );
    return (data?.items || []).map(toRepoSummary);
  }

  /**
   * @param {string} owner
   * @param {string} repo
   * @returns {Promise<RepoSummary>}
   */
  async getRepo(owner, repo) {
    const data = await this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
    return toRepoSummary(data);
  }

  /**
   * @param {{ name: string, description?: string, isPrivate?: boolean, autoInit?: boolean }} options
   * @returns {Promise<RepoSummary>}
   */
  async createRepo({ name, description = "", isPrivate = false, autoInit = true }) {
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

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {{ signal?: AbortSignal }} [options]
   */
  async listBranches(owner, repo, { signal } = {}) {
    const data = await this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`, { signal });
    return (data || []).map((branch) => ({
      name: branch.name,
      sha: branch.commit?.sha ?? null,
      protected: Boolean(branch.protected),
    }));
  }

  // ---- Git data -------------------------------------------------------------

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {string} branch
   */
  async getRef(owner, repo, branch) {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeBranch(branch)}`);
  }

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {string} sha
   */
  async getCommit(owner, repo, sha) {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits/${encodeURIComponent(sha)}`);
  }

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {string} sha
   * @param {{ recursive?: boolean, signal?: AbortSignal }} [options]
   */
  async getTree(owner, repo, sha, { recursive = true, signal } = {}) {
    const suffix = recursive ? "?recursive=1" : "";
    const data = await this.request(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(sha)}${suffix}`,
      { signal },
    );
    return {
      sha: data.sha,
      truncated: Boolean(data.truncated),
      files: flattenTree(data),
    };
  }

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {{ name: string, sha: string }} options
   */
  async createBranch(owner, repo, { name, sha }) {
    const branch = String(name || "").trim();
    if (!branch || !/^[\w./-]+$/.test(branch) || branch.startsWith("/") || branch.endsWith("/")) {
      throw new GithubError("VALIDATION", "Use a valid branch name such as feature/my-change.");
    }
    await this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs`, {
      method: "POST",
      body: { ref: `refs/heads/${branch}`, sha },
    });
    return branch;
  }

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {{ content: string, encoding?: string }} options
   */
  async createBlob(owner, repo, { content, encoding = "utf-8" }) {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs`, {
      method: "POST",
      body: { content, encoding },
    });
  }

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {{ baseTree: string, tree: any[] }} options
   */
  async createTree(owner, repo, { baseTree, tree }) {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees`, {
      method: "POST",
      body: { base_tree: baseTree, tree },
    });
  }

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {{ message: string, tree: string, parents: string[], author?: { name: string, email: string }|null }} options
   */
  async createCommit(owner, repo, { message, tree, parents, author = null }) {
    const body = { message: String(message || ""), tree, parents };
    if (author?.name) body.author = { name: author.name, email: author.email };
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits`, {
      method: "POST",
      body,
    });
  }

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {string} branch
   * @param {string} sha
   */
  async updateRef(owner, repo, branch, sha) {
    return this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs/heads/${encodeBranch(branch)}`, {
      method: "PATCH",
      body: { sha, force: false },
    });
  }

  // ---- Files ----------------------------------------------------------------

  /**
   * @param {string} owner
   * @param {string} repo
   * @param {string} sha
   */
  async getBlobBase64(owner, repo, sha) {
    const data = await this.request(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${encodeURIComponent(sha)}`);
    return { content: data.content || "", encoding: data.encoding || "base64", size: data.size || 0 };
  }

  /**
   * Fetch a single file. Binary files keep their base64 payload for previewing;
   * text files are decoded to UTF-8. Falls back to the blob API for files larger
   * than the 1 MB contents-API limit.
   */
  /**
   * @param {string} owner
   * @param {string} repo
   * @param {{ path: string, ref?: string, signal?: AbortSignal }} options
   */
  async getFile(owner, repo, { path, ref, signal }) {
    const clean = String(path || "");
    if (!clean) throw new GithubError("VALIDATION", "A file path is required.");
    const query = ref ? `?ref=${encodeURIComponent(ref)}` : "";
    const data = await this.request(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodePath(clean)}${query}`,
      { signal },
    );
    if (data.type === "dir" || Array.isArray(data)) {
      throw new GithubError("VALIDATION", "That path is a folder, not a file.");
    }
    if (data.type !== "file") {
      throw new GithubError("NOT_FOUND", "That path is not a file.");
    }

    const binary = /\.(png|jpe?g|gif|webp|avif|bmp|ico|tiff?|woff2?|ttf|otf|eot|mp[34]|webm|ogg|wav|pdf|zip|gz|tgz|7z|rar|wasm)$/i.test(clean);
    let payload = data.content || "";
    let encoding = data.encoding || "";

    if ((!payload && data.size > 0) || encoding === "none") {
      const blob = await this.getBlobBase64(owner, repo, data.sha);
      payload = blob.content;
      encoding = blob.encoding;
    }

    if (binary) {
      return { path: clean, sha: data.sha, size: data.size || 0, content: payload.replace(/\s+/g, ""), encoding: "base64", binary: true };
    }

    try {
      return { path: clean, sha: data.sha, size: data.size || 0, content: decodeBase64Utf8(payload), encoding: "utf-8", binary: false };
    } catch (error) {
      throw new GithubError("DECODE", "GitHub returned file content that could not be decoded.", { cause: error });
    }
  }

  /**
   * Commit several staged changes atomically through the Git Data API.
   * `changes`: [{ path, status: "modified"|"added"|"deleted", content, mode }]
   */
  /**
   * @param {string} owner
   * @param {string} repo
   * @param {{ branch: string, message: string, changes: StagedChange[], newBranch?: string }} options
   */
  async commitChanges(owner, repo, { branch, message, changes, newBranch = "" }) {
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

    const tree = [];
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
