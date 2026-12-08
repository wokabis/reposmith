/**
 * Workspace: an in-browser clone of a GitHub repository.
 *
 * The tree is fetched once per branch and cached in IndexedDB. Files are
 * fetched lazily, staged edits are stored separately, and commits are sent as
 * one atomic Git Data API transaction (blobs → tree → commit → ref).
 */

import { STORES, dbDelete, dbGet, dbGetAllByIndex, dbPut } from "./idb.js";
import { detectLanguage, isSafeRepoPath, normalizePath } from "./paths.js";

export function fileCacheKey(fullName, branch, path) {
  return `${fullName}@${branch}:${normalizePath(path)}`;
}

export function workspaceId(owner, name, branch) {
  return `${owner}/${name}@${branch}`;
}

export function changeKey(workspace, path) {
  return `${workspace}:${normalizePath(path)}`;
}

export function determineStatus(existingPaths, path) {
  return existingPaths.has(normalizePath(path)) ? "modified" : "added";
}

export class WorkspaceService {
  /**
   * @param {{ client?: any, onChange?: ((state: any) => void)|null }} [options]
   */
  constructor({ client, onChange = null } = {}) {
    this.client = client;
    this.onChange = onChange;
    this.state = null;
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch {
        /* a broken listener must not break the workspace */
      }
    }
    this.onChange?.(this.state);
  }

  get isOpen() {
    return Boolean(this.state);
  }

  get paths() {
    return this.state?.files?.map((file) => file.path) ?? [];
  }

  get existingPathSet() {
    return new Set(this.paths);
  }

  summary() {
    if (!this.state) return null;
    return {
      owner: this.state.owner,
      name: this.state.name,
      fullName: this.state.fullName,
      private: this.state.private,
      defaultBranch: this.state.defaultBranch,
      branch: this.state.branch,
      fileCount: this.state.files.length,
      truncated: this.state.truncated,
      treeSha: this.state.treeSha,
    };
  }

  /**
   * "Clone" a repository into the browser: fetch metadata, the branch head and
   * the full recursive tree. Uses a recent cached tree unless `force` is set.
   */
  /**
   * @param {{ owner: string, name: string, ref?: string, force?: boolean, cacheMaxAgeMinutes?: number }} options
   */
  async openRepo({ owner, name, ref = "", force = false, cacheMaxAgeMinutes = 30 }) {
    if (!this.client) throw new Error("Connect GitHub first.");
    const repo = await this.client.getRepo(owner, name);
    const branch = ref || repo.defaultBranch;
    const id = workspaceId(repo.owner, repo.name, branch);
    const maxAge = Math.max(0, Number(cacheMaxAgeMinutes) || 0) * 60_000;

    let files = null;
    let truncated = false;
    let treeSha = null;
    const cached = force ? null : await dbGet(STORES.REPOS, id).catch(() => null);
    if (cached && maxAge > 0 && Date.now() - (cached.cachedAt || 0) < maxAge && Array.isArray(cached.files)) {
      files = cached.files;
      truncated = Boolean(cached.truncated);
      treeSha = cached.treeSha || null;
    } else {
      const refData = await this.client.getRef(repo.owner, repo.name, branch);
      const sha = refData?.object?.sha;
      if (!sha) throw new Error(`Branch "${branch}" has no commit history yet.`);
      const tree = await this.client.getTree(repo.owner, repo.name, sha, { recursive: true });
      files = tree.files;
      truncated = tree.truncated;
      treeSha = tree.sha;
    }

    const record = {
      key: id,
      repo: repo.fullName,
      owner: repo.owner,
      name: repo.name,
      branch,
      private: repo.private,
      defaultBranch: repo.defaultBranch,
      files,
      truncated,
      treeSha,
      cachedAt: Date.now(),
    };
    await dbPut(STORES.REPOS, record).catch(() => null);

    this.state = {
      ...record,
      fullName: repo.fullName,
      workspaceId: id,
      openedAt: Date.now(),
    };
    this.emit();
    return this.summary();
  }

  async refreshTree() {
    if (!this.state) throw new Error("No repository is open.");
    return this.openRepo({
      owner: this.state.owner,
      name: this.state.name,
      ref: this.state.branch,
      force: true,
    });
  }

  fileInfo(path) {
    const clean = normalizePath(path);
    return this.state?.files?.find((file) => file.path === clean) || null;
  }

  fileExists(path) {
    return Boolean(this.fileInfo(path));
  }

  async loadFile(path, { force = false, cacheMaxAgeMinutes = 30 } = {}) {
    if (!this.state) throw new Error("No repository is open.");
    const clean = normalizePath(path);
    if (!clean) throw new Error("That file path is not valid.");
    const key = fileCacheKey(this.state.fullName, this.state.branch, clean);
    const maxAge = Math.max(0, Number(cacheMaxAgeMinutes) || 0) * 60_000;

    if (!force) {
      const cached = await dbGet(STORES.FILES, key).catch(() => null);
      if (cached && maxAge > 0 && Date.now() - (cached.cachedAt || 0) < maxAge && typeof cached.content === "string") {
        return { ...cached, fromCache: true };
      }
    }

    const file = await this.client.getFile(this.state.owner, this.state.name, {
      path: clean,
      ref: this.state.branch,
    });
    const record = {
      key,
      repo: this.state.fullName,
      branch: this.state.branch,
      path: clean,
      content: file.content,
      sha: file.sha,
      size: file.size,
      encoding: file.encoding,
      binary: Boolean(file.binary),
      language: detectLanguage(clean),
      cachedAt: Date.now(),
    };
    await dbPut(STORES.FILES, record).catch(() => null);
    return { ...record, fromCache: false };
  }

  /** Stage a text file locally. Nothing is sent to GitHub until `commit()`. */
  async stageFile({ path, content, baseSha = undefined, mode = undefined }) {
    if (!this.state) throw new Error("No repository is open.");
    const clean = normalizePath(path);
    if (!isSafeRepoPath(clean)) throw new Error("That file path is not allowed.");
    if (typeof content !== "string") throw new Error("File content must be text.");
    if (content.length > 2_000_000) throw new Error("Files larger than 2 MB cannot be staged in the browser.");

    const existing = this.fileInfo(clean);
    const status = determineStatus(this.existingPathSet, clean);
    const change = {
      key: changeKey(this.state.workspaceId, clean),
      workspace: this.state.workspaceId,
      repo: this.state.fullName,
      path: clean,
      status,
      content,
      baseSha: baseSha ?? existing?.sha ?? null,
      mode: mode ?? existing?.mode ?? "100644",
      updatedAt: Date.now(),
    };
    await dbPut(STORES.CHANGES, change);
    await dbPut(STORES.FILES, {
      key: fileCacheKey(this.state.fullName, this.state.branch, clean),
      repo: this.state.fullName,
      branch: this.state.branch,
      path: clean,
      content,
      sha: change.baseSha,
      size: content.length,
      encoding: "utf-8",
      binary: false,
      language: detectLanguage(clean),
      staged: true,
      cachedAt: Date.now(),
    }).catch(() => null);
    this.emit();
    return change;
  }

  async stageDeletion(path) {
    if (!this.state) throw new Error("No repository is open.");
    const clean = normalizePath(path);
    const existing = this.fileInfo(clean);
    if (!existing) throw new Error("That file is not in the repository tree.");
    const change = {
      key: changeKey(this.state.workspaceId, clean),
      workspace: this.state.workspaceId,
      repo: this.state.fullName,
      path: clean,
      status: "deleted",
      content: "",
      baseSha: existing.sha,
      mode: existing.mode,
      updatedAt: Date.now(),
    };
    await dbPut(STORES.CHANGES, change);
    await dbDelete(STORES.FILES, fileCacheKey(this.state.fullName, this.state.branch, clean)).catch(() => null);
    this.emit();
    return change;
  }

  async listChanges() {
    if (!this.state) return [];
    const changes = await dbGetAllByIndex(STORES.CHANGES, "byWorkspace", this.state.workspaceId).catch(() => []);
    return (changes || []).sort((a, b) => a.path.localeCompare(b.path));
  }

  async getChange(path) {
    if (!this.state) return null;
    return dbGet(STORES.CHANGES, changeKey(this.state.workspaceId, normalizePath(path))).catch(() => null);
  }

  async unstage(path) {
    if (!this.state) return;
    const clean = normalizePath(path);
    await dbDelete(STORES.CHANGES, changeKey(this.state.workspaceId, clean)).catch(() => null);
    await dbDelete(STORES.FILES, fileCacheKey(this.state.fullName, this.state.branch, clean)).catch(() => null);
    this.emit();
  }

  async discardAll() {
    const changes = await this.listChanges();
    for (const change of changes) {
      await dbDelete(STORES.CHANGES, change.key).catch(() => null);
      await dbDelete(STORES.FILES, fileCacheKey(this.state.fullName, this.state.branch, change.path)).catch(() => null);
    }
    this.emit();
  }

  /** Commit every staged change atomically, then refresh the tree. */
  async commit({ message, newBranch = "" }) {
    if (!this.state) throw new Error("No repository is open.");
    const changes = await this.listChanges();
    if (changes.length === 0) throw new Error("There are no staged changes to commit.");
    const result = await this.client.commitChanges(this.state.owner, this.state.name, {
      branch: this.state.branch,
      message,
      newBranch: String(newBranch || "").trim(),
      changes: changes.map((change) => ({
        path: change.path,
        status: change.status,
        content: change.content,
        mode: change.mode,
      })),
    });

    for (const change of changes) {
      await dbDelete(STORES.CHANGES, change.key).catch(() => null);
      await dbDelete(STORES.FILES, fileCacheKey(this.state.fullName, this.state.branch, change.path)).catch(() => null);
    }
    await this.openRepo({ owner: this.state.owner, name: this.state.name, ref: result.branch, force: true });
    return result;
  }

  /** Search file names and cached file contents. Never triggers network reads. */
  /**
   * @param {{ query?: string, path?: string, maxResults?: number }} [options]
   */
  async search({ query, path = "", maxResults = 20 } = {}) {
    if (!this.state) return [];
    const needle = String(query || "").trim().toLowerCase();
    if (!needle) return [];
    const prefix = normalizePath(path);
    const limit = Math.min(100, Math.max(1, Number(maxResults) || 20));
    const results = [];
    const candidates = this.state.files
      .filter((file) => !prefix || file.path.startsWith(`${prefix}/`))
      .slice(0, 500);

    for (const file of candidates) {
      if (results.length >= limit) break;
      if (file.path.toLowerCase().includes(needle)) {
        results.push({ path: file.path, line: null, preview: "", match: "name" });
        continue;
      }
      if (file.size > 400_000) continue;
      const cached = await dbGet(STORES.FILES, fileCacheKey(this.state.fullName, this.state.branch, file.path)).catch(() => null);
      if (!cached || cached.binary || typeof cached.content !== "string") continue;
      const lines = cached.content.split("\n");
      let matchesInFile = 0;
      for (let index = 0; index < lines.length && matchesInFile < 2; index += 1) {
        if (lines[index].toLowerCase().includes(needle)) {
          results.push({
            path: file.path,
            line: index + 1,
            preview: lines[index].trim().slice(0, 160),
            match: "content",
          });
          matchesInFile += 1;
        }
      }
    }
    return results.slice(0, limit);
  }

  async listCachedFiles() {
    if (!this.state) return [];
    const records = await dbGetAllByIndex(STORES.FILES, "byRepo", this.state.fullName).catch(() => []);
    return records || [];
  }

  info() {
    return this.summary();
  }

  close() {
    this.state = null;
    this.emit();
  }
}

export async function clearWorkspaceCache() {
  const { dbClear } = await import("./idb.js");
  await Promise.all([dbClear(STORES.REPOS), dbClear(STORES.FILES), dbClear(STORES.CHANGES)]);
}
