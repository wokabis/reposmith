/**
 * Workspace: an in-browser clone of a GitHub repository.
 *
 * The tree is fetched once per branch and cached in IndexedDB. Files are
 * fetched lazily, staged edits are stored separately, and commits are sent as
 * one atomic Git Data API transaction (blobs → tree → commit → ref).
 */

import type {
  CachedFile, CommitResult, LoadedFile, RepoFileEntry, SearchResult, StoredChange,
  WorkspaceRecord, WorkspaceState, WorkspaceSummary,
} from "../types.js";
import type { GithubClient } from "./github.js";
import { STORES, dbClear, dbDelete, dbGet, dbGetAllByIndex, dbPut } from "./idb.js";
import { detectLanguage, isSafeRepoPath, normalizePath } from "./paths.js";

export function fileCacheKey(fullName: string, branch: string, path: string): string {
  return `${fullName}@${branch}:${normalizePath(path)}`;
}

export function workspaceId(owner: string, name: string, branch: string): string {
  return `${owner}/${name}@${branch}`;
}

export function changeKey(workspace: string, path: string): string {
  return `${workspace}:${normalizePath(path)}`;
}

export function determineStatus(existingPaths: ReadonlySet<string>, path: string): "added" | "modified" {
  return existingPaths.has(normalizePath(path)) ? "modified" : "added";
}

export interface WorkspaceOptions {
  client?: GithubClient;
  onChange?: ((state: WorkspaceState | null) => void) | null;
}

export class WorkspaceService {
  client: GithubClient | undefined;
  onChange: ((state: WorkspaceState | null) => void) | null;
  state: WorkspaceState | null = null;
  private readonly listeners = new Set<(state: WorkspaceState | null) => void>();

  constructor({ client, onChange = null }: WorkspaceOptions = {}) {
    this.client = client;
    this.onChange = onChange;
  }

  subscribe(listener: (state: WorkspaceState | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(): void {
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch {
        /* a broken listener must not break the workspace */
      }
    }
    this.onChange?.(this.state);
  }

  get isOpen(): boolean {
    return Boolean(this.state);
  }

  get paths(): string[] {
    return this.state?.files.map((file) => file.path) ?? [];
  }

  get existingPathSet(): Set<string> {
    return new Set(this.paths);
  }

  summary(): WorkspaceSummary | null {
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
  async openRepo({ owner, name, ref = "", force = false, cacheMaxAgeMinutes = 30 }: { owner: string; name: string; ref?: string; force?: boolean; cacheMaxAgeMinutes?: number }): Promise<WorkspaceSummary> {
    const client = this.client;
    if (!client) throw new Error("Connect GitHub first.");
    const repo = await client.getRepo(owner, name);
    const branch = ref || repo.defaultBranch;
    const id = workspaceId(repo.owner, repo.name, branch);
    const maxAge = Math.max(0, Number(cacheMaxAgeMinutes) || 0) * 60_000;

    let files: RepoFileEntry[] | null = null;
    let truncated = false;
    let treeSha: string | null = null;
    const cached = force ? null : await dbGet<WorkspaceRecord>(STORES.REPOS, id).catch(() => null);
    if (cached && maxAge > 0 && Date.now() - (cached.cachedAt || 0) < maxAge && Array.isArray(cached.files)) {
      files = cached.files;
      truncated = Boolean(cached.truncated);
      treeSha = cached.treeSha || null;
    } else {
      const refData = await client.getRef(repo.owner, repo.name, branch);
      const sha = refData?.object?.sha;
      if (!sha) throw new Error(`Branch "${branch}" has no commit history yet.`);
      const tree = await client.getTree(repo.owner, repo.name, sha, { recursive: true });
      files = tree.files;
      truncated = tree.truncated;
      treeSha = tree.sha;
    }

    const record: WorkspaceRecord = {
      key: id,
      repo: repo.fullName,
      owner: repo.owner,
      name: repo.name,
      branch,
      private: repo.private,
      defaultBranch: repo.defaultBranch,
      files: files ?? [],
      truncated,
      treeSha,
      cachedAt: Date.now(),
    };
    await dbPut(STORES.REPOS, record).catch(() => undefined);

    this.state = {
      ...record,
      fullName: repo.fullName,
      workspaceId: id,
      openedAt: Date.now(),
    };
    this.emit();
    return this.summary() as WorkspaceSummary;
  }

  async refreshTree(): Promise<WorkspaceSummary> {
    if (!this.state) throw new Error("No repository is open.");
    return this.openRepo({
      owner: this.state.owner,
      name: this.state.name,
      ref: this.state.branch,
      force: true,
    });
  }

  fileInfo(path: string): RepoFileEntry | null {
    const clean = normalizePath(path);
    return this.state?.files.find((file) => file.path === clean) ?? null;
  }

  fileExists(path: string): boolean {
    return Boolean(this.fileInfo(path));
  }

  async loadFile(path: string, { force = false, cacheMaxAgeMinutes = 30 }: { force?: boolean; cacheMaxAgeMinutes?: number } = {}): Promise<LoadedFile> {
    const state = this.state;
    const client = this.client;
    if (!state || !client) throw new Error("No repository is open.");
    const clean = normalizePath(path);
    if (!clean) throw new Error("That file path is not valid.");
    const key = fileCacheKey(state.fullName, state.branch, clean);
    const maxAge = Math.max(0, Number(cacheMaxAgeMinutes) || 0) * 60_000;

    if (!force) {
      const cached = await dbGet<CachedFile>(STORES.FILES, key).catch(() => null);
      if (cached && maxAge > 0 && Date.now() - (cached.cachedAt || 0) < maxAge && typeof cached.content === "string") {
        return { ...cached, fromCache: true };
      }
    }

    const file = await client.getFile(state.owner, state.name, { path: clean, ref: state.branch });
    const record: CachedFile = {
      key,
      repo: state.fullName,
      branch: state.branch,
      path: clean,
      content: file.content,
      sha: file.sha,
      size: file.size,
      encoding: file.encoding,
      binary: Boolean(file.binary),
      language: detectLanguage(clean),
      cachedAt: Date.now(),
    };
    await dbPut(STORES.FILES, record).catch(() => undefined);
    return { ...record, fromCache: false };
  }

  /** Stage a text file locally. Nothing is sent to GitHub until `commit()`. */
  async stageFile({ path, content, baseSha, mode }: { path: string; content: string; baseSha?: string | null; mode?: string }): Promise<StoredChange> {
    const state = this.state;
    if (!state) throw new Error("No repository is open.");
    const clean = normalizePath(path);
    if (!isSafeRepoPath(clean)) throw new Error("That file path is not allowed.");
    if (typeof content !== "string") throw new Error("File content must be text.");
    if (content.length > 2_000_000) throw new Error("Files larger than 2 MB cannot be staged in the browser.");

    const existing = this.fileInfo(clean);
    const status = determineStatus(this.existingPathSet, clean);
    const change: StoredChange = {
      key: changeKey(state.workspaceId, clean),
      workspace: state.workspaceId,
      repo: state.fullName,
      path: clean,
      status,
      content,
      baseSha: baseSha ?? existing?.sha ?? null,
      mode: mode ?? existing?.mode ?? "100644",
      updatedAt: Date.now(),
    };
    await dbPut(STORES.CHANGES, change);
    await dbPut<CachedFile>(STORES.FILES, {
      key: fileCacheKey(state.fullName, state.branch, clean),
      repo: state.fullName,
      branch: state.branch,
      path: clean,
      content,
      sha: change.baseSha,
      size: content.length,
      encoding: "utf-8",
      binary: false,
      language: detectLanguage(clean),
      staged: true,
      cachedAt: Date.now(),
    }).catch(() => undefined);
    this.emit();
    return change;
  }

  async stageDeletion(path: string): Promise<StoredChange> {
    const state = this.state;
    if (!state) throw new Error("No repository is open.");
    const clean = normalizePath(path);
    const existing = this.fileInfo(clean);
    if (!existing) throw new Error("That file is not in the repository tree.");
    const change: StoredChange = {
      key: changeKey(state.workspaceId, clean),
      workspace: state.workspaceId,
      repo: state.fullName,
      path: clean,
      status: "deleted",
      content: "",
      baseSha: existing.sha,
      mode: existing.mode,
      updatedAt: Date.now(),
    };
    await dbPut(STORES.CHANGES, change);
    await dbDelete(STORES.FILES, fileCacheKey(state.fullName, state.branch, clean)).catch(() => undefined);
    this.emit();
    return change;
  }

  async listChanges(): Promise<StoredChange[]> {
    if (!this.state) return [];
    const changes = await dbGetAllByIndex<StoredChange>(STORES.CHANGES, "byWorkspace", this.state.workspaceId).catch(() => []);
    return changes.sort((a, b) => a.path.localeCompare(b.path));
  }

  async getChange(path: string): Promise<StoredChange | null> {
    if (!this.state) return null;
    return dbGet<StoredChange>(STORES.CHANGES, changeKey(this.state.workspaceId, normalizePath(path))).catch(() => null);
  }

  async unstage(path: string): Promise<void> {
    const state = this.state;
    if (!state) return;
    const clean = normalizePath(path);
    await dbDelete(STORES.CHANGES, changeKey(state.workspaceId, clean)).catch(() => undefined);
    await dbDelete(STORES.FILES, fileCacheKey(state.fullName, state.branch, clean)).catch(() => undefined);
    this.emit();
  }

  async discardAll(): Promise<void> {
    const state = this.state;
    if (!state) return;
    const changes = await this.listChanges();
    for (const change of changes) {
      await dbDelete(STORES.CHANGES, change.key).catch(() => undefined);
      await dbDelete(STORES.FILES, fileCacheKey(state.fullName, state.branch, change.path)).catch(() => undefined);
    }
    this.emit();
  }

  /** Commit every staged change atomically, then refresh the tree. */
  async commit({ message, newBranch = "" }: { message: string; newBranch?: string }): Promise<CommitResult> {
    const state = this.state;
    const client = this.client;
    if (!state || !client) throw new Error("No repository is open.");
    const changes = await this.listChanges();
    if (changes.length === 0) throw new Error("There are no staged changes to commit.");
    const result = await client.commitChanges(state.owner, state.name, {
      branch: state.branch,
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
      await dbDelete(STORES.CHANGES, change.key).catch(() => undefined);
      await dbDelete(STORES.FILES, fileCacheKey(state.fullName, state.branch, change.path)).catch(() => undefined);
    }
    await this.openRepo({ owner: state.owner, name: state.name, ref: result.branch, force: true });
    return result;
  }

  /** Search file names and cached file contents. Never triggers network reads. */
  async search({ query, path = "", maxResults = 20 }: { query?: string; path?: string; maxResults?: number } = {}): Promise<SearchResult[]> {
    const state = this.state;
    if (!state) return [];
    const needle = String(query || "").trim().toLowerCase();
    if (!needle) return [];
    const prefix = normalizePath(path);
    const limit = Math.min(100, Math.max(1, Number(maxResults) || 20));
    const results: SearchResult[] = [];
    const candidates = state.files
      .filter((file) => !prefix || file.path.startsWith(`${prefix}/`))
      .slice(0, 500);

    for (const file of candidates) {
      if (results.length >= limit) break;
      if (file.path.toLowerCase().includes(needle)) {
        results.push({ path: file.path, line: null, preview: "", match: "name" });
        continue;
      }
      if (file.size > 400_000) continue;
      const cached = await dbGet<CachedFile>(STORES.FILES, fileCacheKey(state.fullName, state.branch, file.path)).catch(() => null);
      if (!cached || cached.binary || typeof cached.content !== "string") continue;
      const lines = cached.content.split("\n");
      let matchesInFile = 0;
      for (let index = 0; index < lines.length && matchesInFile < 2; index += 1) {
        const line = lines[index] ?? "";
        if (line.toLowerCase().includes(needle)) {
          results.push({
            path: file.path,
            line: index + 1,
            preview: line.trim().slice(0, 160),
            match: "content",
          });
          matchesInFile += 1;
        }
      }
    }
    return results.slice(0, limit);
  }

  async listCachedFiles(): Promise<CachedFile[]> {
    if (!this.state) return [];
    return dbGetAllByIndex<CachedFile>(STORES.FILES, "byRepo", this.state.fullName).catch(() => []);
  }

  info(): WorkspaceSummary | null {
    return this.summary();
  }

  close(): void {
    this.state = null;
    this.emit();
  }
}

export async function clearWorkspaceCache(): Promise<void> {
  await Promise.all([dbClear(STORES.REPOS), dbClear(STORES.FILES), dbClear(STORES.CHANGES)]);
}
